//! Vault sync between devices through Google Drive, any WebDAV server
//! (Nextcloud, Koofr, a NAS, ...) or a private GitHub repository (`github.rs`).
//! The decisions are made by `nosidian_core::sync`; this file only talks to
//! the services.
//!
//! Per-vault settings live in `.nosidian/sync/config.json` and the last-sync
//! state in `.nosidian/sync/state.json`. Neither file syncs. WebDAV passwords
//! are kept in the app config folder (`auth/webdav.json`), never in the vault.
//!
//! Google Drive layout: a visible `NoSidian` folder in My Drive, one folder
//! per vault inside it, and the vault's folders and files below that. Every
//! item NoSidian creates carries the app property `nsv=<vault folder id>`, so
//! one paged query lists a whole vault. With the `drive.file` scope NoSidian
//! cannot see any other file in the person's Drive.

// ureq::Error is large; it only lives for one request.
#![allow(clippy::result_large_err)]

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use nosidian_core::config::now_ms;
use nosidian_core::fsutil::{read_json_tolerant, write_json_atomic, ReadOutcome};
use nosidian_core::sealed::{Sealed, VaultKey, KEY_FILE, SEALED_DIR};
use nosidian_core::sync::{self as engine, md5_hex, Remote, RemoteError, RemoteFile, SyncOptions, SyncReport, SyncState};
use nosidian_core::VAULT_DATA_DIR;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::commands::{active_root, internal, CmdResult, CommandError};
use crate::github::{GitHub, GitHubRemote};
use crate::google::{drive_token, Google};
use crate::AppState;

const DRIVE: &str = "https://www.googleapis.com/drive/v3/files";
const DRIVE_UPLOAD: &str = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER: &str = "application/vnd.google-apps.folder";
const FILE_FIELDS: &str = "id,name,mimeType,parents,md5Checksum,modifiedTime,size,version";
/// Above this, uploads use a resumable session instead of one multipart request.
const MULTIPART_LIMIT: usize = 5 * 1024 * 1024;

#[derive(Default)]
pub struct SyncRunner {
    busy: AtomicBool,
    cancel: std::sync::Arc<AtomicBool>,
}

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct SyncConfig {
    /// "", "drive", "webdav" or "github".
    pub provider: String,
    /// Drive folder of this vault and its name, once linked.
    pub drive_folder_id: Option<String>,
    pub drive_folder_name: Option<String>,
    /// WebDAV folder name under `NoSidian/`, once linked.
    pub webdav_folder: Option<String>,
    /// GitHub repository ("owner/name"), once linked.
    pub github_repo: Option<String>,
    /// Files above this size (MB) stay on this device.
    pub max_mb: u64,
    /// Carry deletions between devices. Off: sync only adds and updates.
    pub sync_deletes: bool,
    /// End-to-end encryption: the cloud folder holds only sealed files.
    pub sealed: bool,
}

impl SyncConfig {
    /// Names the linked cloud folder; the sync state belongs to it.
    fn remote_id(&self) -> String {
        match self.provider.as_str() {
            "drive" => format!("drive:{}", self.drive_folder_id.as_deref().unwrap_or("")),
            "webdav" => format!("webdav:{}", self.webdav_folder.as_deref().unwrap_or("")),
            "github" => format!("github:{}", self.github_repo.as_deref().unwrap_or("")),
            _ => String::new(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Default)]
struct WebDavAccount {
    url: String,
    user: String,
    password: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncInfo {
    config: SyncConfig,
    vault_name: String,
    last_sync_ms: u64,
    tracked: usize,
    webdav_url: Option<String>,
    webdav_user: Option<String>,
}

#[derive(Serialize)]
pub struct RemoteVault {
    pub(crate) id: String,
    pub(crate) name: String,
    /// Device that made the folder, or when it was made, to tell folders with the same name apart.
    pub(crate) detail: String,
}

fn err(code: &'static str, detail: impl ToString) -> CommandError {
    CommandError { code, detail: detail.to_string() }
}

pub(crate) fn from_remote(e: RemoteError) -> CommandError {
    CommandError { code: remote_code(e.code), detail: e.detail }
}

fn remote_code(code: &str) -> &'static str {
    match code {
        "offline" => "sync-offline",
        "signed-out" => "sync-signed-out",
        "quota" => "sync-quota",
        "not-configured" => "sync-not-configured",
        "sealed" => "sync-sealed",
        "bad-password" => "sync-bad-password",
        _ => "sync-failed",
    }
}

fn sync_dir(root: &Path) -> PathBuf {
    root.join(VAULT_DATA_DIR).join("sync")
}

pub(crate) fn read_or_default<T: for<'de> Deserialize<'de> + Default>(path: &Path) -> T {
    match read_json_tolerant::<T>(path) {
        Ok(ReadOutcome::Loaded(v)) => v,
        _ => T::default(),
    }
}

fn load_config(root: &Path) -> SyncConfig {
    let mut c: SyncConfig = read_or_default(&sync_dir(root).join("config.json"));
    if c.max_mb == 0 {
        c.max_mb = 50;
    }
    c
}

pub(crate) fn vault_name(root: &Path) -> String {
    root.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "Vault".into())
}

fn webdav_file(app: &AppHandle) -> CmdResult<PathBuf> {
    Ok(app.path().app_config_dir().map_err(internal)?.join("auth").join("webdav.json"))
}

fn load_webdav(app: &AppHandle) -> Option<WebDavAccount> {
    let a: WebDavAccount = read_or_default(&webdav_file(app).ok()?);
    (!a.url.is_empty()).then_some(a)
}

// ---------- Commands ----------

#[tauri::command]
pub fn sync_info(app: AppHandle, state: State<'_, AppState>) -> CmdResult<SyncInfo> {
    let root = active_root(&state)?;
    let st: SyncState = read_or_default(&sync_dir(&root).join("state.json"));
    let dav = load_webdav(&app);
    Ok(SyncInfo {
        config: load_config(&root),
        vault_name: vault_name(&root),
        last_sync_ms: st.last_sync_ms,
        tracked: st.files.len(),
        webdav_url: dav.as_ref().map(|d| d.url.clone()),
        webdav_user: dav.map(|d| d.user),
    })
}

/// Change the provider or the linked folder. Linking a different folder (or
/// provider) forgets the last-sync state, so the next run merges both sides
/// without deleting anything.
#[tauri::command]
pub fn sync_configure(state: State<'_, AppState>, config: SyncConfig) -> CmdResult<SyncConfig> {
    let root = active_root(&state)?;
    let old = load_config(&root);
    let mut next = config;
    next.max_mb = next.max_mb.clamp(1, 2000);
    let relinked = old.remote_id() != next.remote_id() || old.provider != next.provider || old.drive_folder_id != next.drive_folder_id || old.webdav_folder != next.webdav_folder || old.github_repo != next.github_repo;
    let dir = sync_dir(&root);
    if relinked {
        // Another folder: found out on its first sync, or turned on for it.
        next.sealed = false;
    }
    write_json_atomic(&dir.join("config.json"), &next)?;
    if relinked {
        let _ = std::fs::remove_file(dir.join("state.json"));
    }
    Ok(next)
}

/// Save a WebDAV account after checking that the server answers.
#[tauri::command(async)]
pub fn webdav_connect(app: AppHandle, url: String, user: String, password: String) -> CmdResult<()> {
    let url = url.trim().to_string();
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err(err("sync-bad-url", url));
    }
    let account = WebDavAccount { url: if url.ends_with('/') { url } else { format!("{url}/") }, user: user.trim().to_string(), password };
    let dav = Dav::new(&account, "");
    dav.propfind(&account.url, "0").map_err(from_remote)?;
    write_json_atomic(&webdav_file(&app)?, &account)?;
    Ok(())
}

#[tauri::command]
pub fn webdav_disconnect(app: AppHandle) -> CmdResult<()> {
    let _ = std::fs::remove_file(webdav_file(&app)?);
    Ok(())
}

/// Vault folders already in the cloud, to link this device to one of them.
#[tauri::command(async)]
pub fn sync_remote_vaults(app: AppHandle, g: State<'_, Google>, gh: State<'_, GitHub>, provider: String) -> CmdResult<Vec<RemoteVault>> {
    match provider.as_str() {
        "github" => crate::github::list_vaults(&app, &gh),
        "drive" => {
            let mut d = DriveClient { app: &app, g: &g, token: None };
            let Some(root) = d.find_root().map_err(from_remote)? else { return Ok(vec![]) };
            let q = format!("'{root}' in parents and mimeType='{FOLDER}' and trashed=false and appProperties has {{ key='nosidian' and value='vault' }}");
            let files = d.list_query(&q, "id,name,appProperties,createdTime").map_err(from_remote)?;
            Ok(files
                .into_iter()
                .filter_map(|f| {
                    let device = f.pointer("/appProperties/device").and_then(|x| x.as_str()).unwrap_or("");
                    let created = f.get("createdTime").and_then(|x| x.as_str()).unwrap_or("");
                    let detail = match (device, created.get(..10)) {
                        ("", Some(day)) => day.to_string(),
                        (dev, Some(day)) => format!("{dev} · {day}"),
                        (dev, None) => dev.to_string(),
                    };
                    Some(RemoteVault { id: f.get("id")?.as_str()?.to_string(), name: f.get("name")?.as_str()?.to_string(), detail })
                })
                .collect())
        }
        "webdav" => {
            let account = load_webdav(&app).ok_or_else(|| err("sync-not-configured", "no WebDAV account"))?;
            let dav = Dav::new(&account, "");
            let base = format!("{}NoSidian/", account.url);
            let entries = match dav.propfind(&base, "1") {
                Ok(e) => e,
                Err(e) if e.code == "missing" => return Ok(vec![]),
                Err(e) => return Err(from_remote(e)),
            };
            let base_path = url_path(&base);
            Ok(entries
                .into_iter()
                .filter(|e| e.collection)
                .filter_map(|e| {
                    let name = e.path.strip_prefix(&base_path)?.trim_matches('/').to_string();
                    (!name.is_empty() && !name.contains('/')).then(|| RemoteVault { id: name.clone(), name, detail: String::new() })
                })
                .collect())
        }
        _ => Err(err("sync-not-configured", provider)),
    }
}

/// Put back the files the last sync moved to `.nosidian/trash/sync-<time>/`.
/// A file that exists again is left in the trash. Returns how many came back.
#[tauri::command(async)]
pub fn sync_restore_trash(state: State<'_, AppState>) -> CmdResult<usize> {
    let root = active_root(&state)?;
    engine::restore_last_trash(&root).map_err(internal)
}

/// Stop the running sync after the file in hand.
#[tauri::command]
pub fn sync_cancel(runner: State<'_, SyncRunner>) {
    runner.cancel.store(true, Ordering::SeqCst);
}

/// One use of the linked cloud folder. The folder is made on first use, and
/// its name or id is then kept in `config` and on disk.
struct Session<'a> {
    app: &'a AppHandle,
    g: &'a Google,
    gh: &'a GitHub,
    root: &'a Path,
    device: &'a str,
}

impl Session<'_> {
    /// Calls `job` with the folder, whether it had to be made again (the last
    /// sync state then no longer counts) and the name the state belongs to.
    fn with<R>(&self, config: &mut SyncConfig, job: impl FnOnce(&mut dyn Remote, bool, String, &SyncConfig) -> CmdResult<R>) -> CmdResult<R> {
        let file = sync_dir(self.root).join("config.json");
        match config.provider.as_str() {
            "drive" => {
                let client = DriveClient { app: self.app, g: self.g, token: None };
                let (mut remote, reset) = DriveRemote::open(client, config, self.root, self.device).map_err(from_remote)?;
                write_json_atomic(&file, &config)?;
                job(&mut remote, reset, config.remote_id(), config)
            }
            "webdav" => {
                let account = load_webdav(self.app).ok_or_else(|| err("sync-not-configured", "no WebDAV account"))?;
                let folder = config.webdav_folder.clone().unwrap_or_else(|| vault_name(self.root));
                if config.webdav_folder.is_none() {
                    config.webdav_folder = Some(folder.clone());
                    write_json_atomic(&file, &config)?;
                }
                let mut remote = Dav::new(&account, &folder);
                remote.ensure_base().map_err(from_remote)?;
                job(&mut remote, false, format!("{}{}", config.remote_id(), account.url), config)
            }
            "github" => {
                let (mut remote, reset) = GitHubRemote::open(self.app, self.gh, config, self.root, self.device).map_err(from_remote)?;
                write_json_atomic(&file, &config)?;
                job(&mut remote, reset, config.remote_id(), config)
            }
            _ => Err(err("sync-not-configured", "sync is off")),
        }
    }
}

// ---------- End-to-end encryption ----------

/// Vault keys of this device, by cloud folder. Outside the vault, so that a
/// copied or shared vault folder does not carry its key.
fn keys_file(app: &AppHandle) -> CmdResult<PathBuf> {
    Ok(app.path().app_config_dir().map_err(internal)?.join("auth").join("sync-keys.json"))
}

fn load_key(app: &AppHandle, remote_id: &str) -> Option<VaultKey> {
    let keys: HashMap<String, String> = read_or_default(&keys_file(app).ok()?);
    VaultKey::from_text(keys.get(remote_id)?)
}

fn save_key(app: &AppHandle, remote_id: &str, key: &VaultKey) -> CmdResult<()> {
    let file = keys_file(app)?;
    let mut keys: HashMap<String, String> = read_or_default(&file);
    keys.insert(remote_id.to_string(), key.to_text());
    write_json_atomic(&file, &keys)?;
    Ok(())
}

/// Turn encryption on for the linked cloud folder, unlock one that another
/// device encrypted, or (`change`) give it a new password. The next sync
/// seals whatever is still readable there. Returns "created", "unlocked" or
/// "changed".
#[tauri::command(async)]
pub fn sync_seal(app: AppHandle, state: State<'_, AppState>, g: State<'_, Google>, gh: State<'_, GitHub>, runner: State<'_, SyncRunner>, password: String, change: bool) -> CmdResult<&'static str> {
    if password.chars().count() < 8 && change {
        return Err(err("sync-weak-password", ""));
    }
    if runner.busy.swap(true, Ordering::SeqCst) {
        return Err(err("sync-busy", "a sync is already running"));
    }
    let result = (|| {
        let root = active_root(&state)?;
        let mut config = load_config(&root);
        let session = Session { app: &app, g: &g, gh: &gh, root: &root, device: "NoSidian" };
        let done = session.with(&mut config, |remote, _, id, _| {
            let existing = remote.list().map_err(from_remote)?.into_iter().find(|f| f.path == KEY_FILE);
            let key = match (&existing, change) {
                (Some(f), false) => {
                    let key = VaultKey::unwrap(&remote.download(f).map_err(from_remote)?, &password).map_err(from_remote)?;
                    save_key(&app, &id, &key)?;
                    return Ok("unlocked");
                }
                (Some(_), true) => load_key(&app, &id).ok_or_else(|| err("sync-sealed", ""))?,
                (None, _) if password.chars().count() < 8 => return Err(err("sync-weak-password", "")),
                // A key this device already has opens files that may be there.
                (None, _) => load_key(&app, &id).map_or_else(VaultKey::generate, Ok).map_err(from_remote)?,
            };
            let file = key.wrap(&password).map_err(from_remote)?;
            remote.upload(KEY_FILE, &file, existing.as_ref()).map_err(from_remote)?;
            remote.finish().map_err(from_remote)?;
            save_key(&app, &id, &key)?;
            Ok(if existing.is_some() { "changed" } else { "created" })
        })?;
        config.sealed = true;
        write_json_atomic(&sync_dir(&root).join("config.json"), &config)?;
        Ok(done)
    })();
    runner.busy.store(false, Ordering::SeqCst);
    result
}

/// Stop encrypting: the vault gets a new, readable cloud folder with the next
/// sync. The encrypted one stays as it is.
#[tauri::command]
pub fn sync_unseal(state: State<'_, AppState>) -> CmdResult<SyncConfig> {
    let root = active_root(&state)?;
    let mut config = load_config(&root);
    config.sealed = false;
    config.drive_folder_id = None;
    config.drive_folder_name = None;
    config.github_repo = None;
    config.webdav_folder = Some(format!("{}-2", config.webdav_folder.unwrap_or_else(|| vault_name(&root))));
    let dir = sync_dir(&root);
    write_json_atomic(&dir.join("config.json"), &config)?;
    let _ = std::fs::remove_file(dir.join("state.json"));
    Ok(config)
}

/// Sync the open vault now. `label` names conflict copies ("2026-11-28 2040 Phone").
#[tauri::command(async)]
pub fn sync_run(app: AppHandle, state: State<'_, AppState>, g: State<'_, Google>, gh: State<'_, GitHub>, runner: State<'_, SyncRunner>, label: String, allow_mass_delete: bool) -> CmdResult<SyncReport> {
    if runner.busy.swap(true, Ordering::SeqCst) {
        return Err(err("sync-busy", "a sync is already running"));
    }
    let result = (|| {
        let root = active_root(&state)?;
        let mut config = load_config(&root);
        let state_path = sync_dir(&root).join("state.json");
        let mut st: SyncState = read_or_default(&state_path);
        let device = label.rsplit(' ').next().unwrap_or("").chars().take(40).collect::<String>();
        runner.cancel.store(false, Ordering::SeqCst);
        let mut opts = SyncOptions {
            conflict_label: label,
            max_bytes: config.max_mb * 1024 * 1024,
            allow_mass_delete,
            now_ms: now_ms(),
            cancel: Some(runner.cancel.clone()),
            remote_id: String::new(),
            sync_deletes: config.sync_deletes,
        };
        // Progress for the UI's bar: every stage change, and files at most ~8 times a second.
        let mut last_emit = std::time::Instant::now() - std::time::Duration::from_secs(1);
        let mut last_stage = "";
        let mut progress = |p: engine::SyncProgress| {
            let now = std::time::Instant::now();
            if p.stage != last_stage || p.done + 1 >= p.total || now.duration_since(last_emit).as_millis() >= 120 {
                last_stage = p.stage;
                last_emit = now;
                let _ = app.emit("sync-progress", &p);
            }
        };
        let session = Session { app: &app, g: &g, gh: &gh, root: &root, device: &device };
        let outcome = session.with(&mut config, |remote, reset, id, config| {
            if reset {
                st = SyncState::default();
            }
            if !config.sealed {
                opts.remote_id = id;
                return Ok(engine::sync_with_progress(&root, &mut Readable(remote), &mut st, &opts, &mut progress));
            }
            let key = load_key(&app, &id).ok_or_else(|| err("sync-sealed", "no key on this device"))?;
            // Files that were synced as readable ones are compared again, not deleted.
            opts.remote_id = format!("{id}:sealed");
            let sealing = Box::new(|done: usize, total: usize, path: &str| {
                let _ = app.emit("sync-progress", engine::SyncProgress { stage: "seal", done, total, path: path.to_string() });
            });
            let mut sealed = Sealed::new(remote, key, &opts.conflict_label, opts.cancel.clone(), sealing);
            Ok(engine::sync_with_progress(&root, &mut sealed, &mut st, &opts, &mut progress))
        })?;
        // Keep what was done even when the run stopped half way, unless the
        // person linked another folder (or provider) while it ran: that state
        // belongs to the old folder and must not be used with the new one.
        if load_config(&root).remote_id() == config.remote_id() {
            write_json_atomic(&state_path, &st)?;
        } else {
            let _ = std::fs::remove_file(&state_path);
        }
        match outcome {
            Err(_) if runner.cancel.load(Ordering::SeqCst) => Ok(SyncReport { cancelled: true, ..SyncReport::default() }),
            other => other.map_err(|e| CommandError { code: leak(e.code()), detail: e.detail() }),
        }
    })();
    runner.busy.store(false, Ordering::SeqCst);
    result
}

/// A folder synced without encryption. One that another device encrypted must
/// not get readable files: the run stops and the app asks for the password.
struct Readable<'a>(&'a mut dyn Remote);

impl Remote for Readable<'_> {
    fn list(&mut self) -> Result<Vec<RemoteFile>, RemoteError> {
        let files = self.0.list()?;
        if files.iter().any(|f| f.path == KEY_FILE) {
            return Err(RemoteError::new("sealed", ""));
        }
        Ok(files)
    }
    fn download(&mut self, file: &RemoteFile) -> Result<Vec<u8>, RemoteError> {
        self.0.download(file)
    }
    fn upload(&mut self, path: &str, bytes: &[u8], existing: Option<&RemoteFile>) -> Result<RemoteFile, RemoteError> {
        self.0.upload(path, bytes, existing)
    }
    fn remove(&mut self, file: &RemoteFile) -> Result<(), RemoteError> {
        self.0.remove(file)
    }
    fn finish(&mut self) -> Result<(), RemoteError> {
        self.0.finish()
    }
}

fn leak(code: String) -> &'static str {
    match code.as_str() {
        "sync-offline" => "sync-offline",
        "sync-signed-out" => "sync-signed-out",
        "sync-quota" => "sync-quota",
        "sync-not-configured" => "sync-not-configured",
        "sync-mass-delete" => "sync-mass-delete",
        "sync-io" => "sync-io",
        "sync-sealed" => "sync-sealed",
        _ => "sync-failed",
    }
}

// ---------- HTTP helpers ----------

pub(crate) fn transport(e: ureq::Error) -> RemoteError {
    match e {
        ureq::Error::Status(code, r) => {
            let body = r.into_string().unwrap_or_default();
            status_error(code, &body)
        }
        ureq::Error::Transport(t) => RemoteError::new("offline", t),
    }
}

pub(crate) fn status_error(code: u16, body: &str) -> RemoteError {
    let short: String = body.chars().take(200).collect();
    match code {
        401 => RemoteError::new("signed-out", format!("401 {short}")),
        403 if body.contains("storageQuotaExceeded") || body.contains("quotaExceeded\"") => RemoteError::new("quota", format!("403 {short}")),
        404 | 410 => RemoteError::new("missing", format!("{code}")),
        507 => RemoteError::new("quota", "507"),
        _ => RemoteError::new("failed", format!("{code} {short}")),
    }
}

fn retryable(e: &ureq::Error) -> bool {
    match e {
        ureq::Error::Status(code, _) => matches!(code, 429 | 500 | 502 | 503 | 504),
        ureq::Error::Transport(_) => false,
    }
}

/// Run a request, retrying rate limits and server errors with a short backoff.
pub(crate) fn with_retry(mut send: impl FnMut() -> Result<ureq::Response, ureq::Error>) -> Result<ureq::Response, ureq::Error> {
    let mut wait = 500;
    for attempt in 0..4 {
        match send() {
            Err(e) if attempt < 3 && retryable(&e) => {
                std::thread::sleep(Duration::from_millis(wait));
                wait *= 3;
            }
            other => return other,
        }
    }
    unreachable!()
}

/// Seconds-precision parse of RFC 3339 (`2026-11-28T20:00:49.123Z`) to ms.
pub(crate) fn parse_rfc3339(s: &str) -> u64 {
    let n = |a: usize, b: usize| s.get(a..b).and_then(|x| x.parse::<i64>().ok());
    let (Some(y), Some(mo), Some(d), Some(h), Some(mi), Some(se)) = (n(0, 4), n(5, 7), n(8, 10), n(11, 13), n(14, 16), n(17, 19)) else { return 0 };
    let ms = s.get(20..23).filter(|_| s.as_bytes().get(19) == Some(&b'.')).and_then(|x| x.parse::<i64>().ok()).unwrap_or(0);
    let secs = days_from_civil(y, mo, d) * 86_400 + h * 3600 + mi * 60 + se;
    (secs * 1000 + ms).max(0) as u64
}

/// `Sat, 28 Nov 2026 20:00:49 GMT` to ms.
fn parse_http_date(s: &str) -> u64 {
    let parts: Vec<&str> = s.split_whitespace().collect();
    if parts.len() < 5 {
        return 0;
    }
    const MONTHS: [&str; 12] = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    let (Ok(d), Some(mo), Ok(y)) = (parts[1].parse::<i64>(), MONTHS.iter().position(|m| *m == parts[2]), parts[3].parse::<i64>()) else { return 0 };
    let t: Vec<i64> = parts[4].split(':').filter_map(|x| x.parse().ok()).collect();
    if t.len() != 3 {
        return 0;
    }
    ((days_from_civil(y, mo as i64 + 1, d) * 86_400 + t[0] * 3600 + t[1] * 60 + t[2]) * 1000).max(0) as u64
}

fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

// ---------- Google Drive ----------

struct DriveClient<'a> {
    app: &'a AppHandle,
    g: &'a Google,
    token: Option<String>,
}

impl DriveClient<'_> {
    fn token(&mut self, force: bool) -> Result<String, RemoteError> {
        if force || self.token.is_none() {
            let t = drive_token(self.app, self.g, force).map_err(|e| match e.code {
                "google-signed-out" => RemoteError::new("signed-out", e.detail),
                "google-offline" => RemoteError::new("offline", e.detail),
                "google-not-configured" => RemoteError::new("not-configured", e.detail),
                _ => RemoteError::new("failed", e.detail),
            })?;
            self.token = Some(t);
        }
        Ok(self.token.clone().unwrap_or_default())
    }

    /// Send with the bearer token; a 401 refreshes the token once.
    fn send(&mut self, build: &dyn Fn(&str) -> Result<ureq::Response, ureq::Error>) -> Result<ureq::Response, RemoteError> {
        let token = self.token(false)?;
        match with_retry(|| build(&token)) {
            Err(ureq::Error::Status(401, _)) => {
                let token = self.token(true)?;
                with_retry(|| build(&token)).map_err(transport)
            }
            other => other.map_err(transport),
        }
    }

    fn json(&mut self, build: &dyn Fn(&str) -> Result<ureq::Response, ureq::Error>) -> Result<Value, RemoteError> {
        self.send(build)?.into_json::<Value>().map_err(|e| RemoteError::new("failed", e))
    }

    fn list_query(&mut self, q: &str, fields: &str) -> Result<Vec<Value>, RemoteError> {
        let mut out = Vec::new();
        let mut page = String::new();
        loop {
            let fields = format!("nextPageToken,files({fields})");
            let v = self.json(&|t| {
                let mut r = ureq::get(DRIVE)
                    .timeout(Duration::from_secs(60))
                    .set("Authorization", &format!("Bearer {t}"))
                    .query("q", q)
                    .query("fields", &fields)
                    .query("pageSize", "1000")
                    .query("spaces", "drive");
                if !page.is_empty() {
                    r = r.query("pageToken", &page);
                }
                r.call()
            })?;
            if let Some(files) = v.get("files").and_then(|f| f.as_array()) {
                out.extend(files.iter().cloned());
            }
            match v.get("nextPageToken").and_then(|p| p.as_str()) {
                Some(p) if !p.is_empty() => page = p.to_string(),
                _ => return Ok(out),
            }
        }
    }

    /// False when the folder is gone or in the Drive bin.
    fn folder_alive(&mut self, id: &str) -> Result<bool, RemoteError> {
        let url = format!("{DRIVE}/{id}");
        match self.json(&|t| ureq::get(&url).timeout(Duration::from_secs(30)).set("Authorization", &format!("Bearer {t}")).query("fields", "trashed").call()) {
            Ok(v) => Ok(!v.get("trashed").and_then(|x| x.as_bool()).unwrap_or(false)),
            Err(e) if e.code == "missing" => Ok(false),
            Err(e) => Err(e),
        }
    }

    fn find_root(&mut self) -> Result<Option<String>, RemoteError> {
        let q = format!("mimeType='{FOLDER}' and trashed=false and appProperties has {{ key='nosidian' and value='root' }}");
        Ok(self.list_query(&q, "id").ok().unwrap_or_default().first().and_then(|f| f.get("id")?.as_str().map(str::to_string)))
    }

    fn create_folder(&mut self, name: &str, parent: Option<&str>, props: Value) -> Result<String, RemoteError> {
        let mut meta = json!({ "name": name, "mimeType": FOLDER, "appProperties": props });
        if let Some(p) = parent {
            meta["parents"] = json!([p]);
        }
        let v = self.json(&|t| {
            ureq::post(DRIVE)
                .timeout(Duration::from_secs(30))
                .set("Authorization", &format!("Bearer {t}"))
                .query("fields", "id")
                .send_json(meta.clone())
        })?;
        v.get("id").and_then(|x| x.as_str()).map(str::to_string).ok_or_else(|| RemoteError::new("failed", "no folder id"))
    }
}

struct DriveRemote<'a> {
    client: DriveClient<'a>,
    vault_id: String,
    /// Vault-relative folder path ("" for the vault itself) to Drive id.
    folders: HashMap<String, String>,
}

impl<'a> DriveRemote<'a> {
    /// Find or create the vault folder (and the `NoSidian` folder above it).
    /// Returns the remote and whether the vault folder had to be made again
    /// (it was deleted or trashed in Drive). The caller then forgets the last
    /// sync state, so every local file is uploaded again and nothing local is
    /// moved to the trash.
    fn open(mut client: DriveClient<'a>, config: &mut SyncConfig, root: &Path, device: &str) -> Result<(Self, bool), RemoteError> {
        let alive = match config.drive_folder_id.as_deref() {
            Some(id) => client.folder_alive(id)?,
            None => false,
        };
        let reset = config.drive_folder_id.is_some() && !alive;
        let vault_id = if alive {
            config.drive_folder_id.clone().unwrap_or_default()
        } else {
            let top = match client.find_root()? {
                Some(id) => id,
                None => client.create_folder("NoSidian", None, json!({ "nosidian": "root" }))?,
            };
            let name = vault_name(root);
            let id = client.create_folder(&name, Some(&top), json!({ "nosidian": "vault", "device": device }))?;
            config.drive_folder_id = Some(id.clone());
            config.drive_folder_name = Some(name);
            id
        };
        let mut folders = HashMap::new();
        folders.insert(String::new(), vault_id.clone());
        Ok((DriveRemote { client, vault_id, folders }, reset))
    }

    fn ensure_folder(&mut self, dir: &str) -> Result<String, RemoteError> {
        if let Some(id) = self.folders.get(dir) {
            return Ok(id.clone());
        }
        let (parent, name) = dir.rsplit_once('/').unwrap_or(("", dir));
        let parent_id = self.ensure_folder(parent)?;
        let id = self.client.create_folder(name, Some(&parent_id), json!({ "nsv": self.vault_id }))?;
        self.folders.insert(dir.to_string(), id.clone());
        Ok(id)
    }

    fn to_remote(path: &str, v: &Value) -> RemoteFile {
        let md5 = v.get("md5Checksum").and_then(|x| x.as_str()).map(str::to_string);
        RemoteFile {
            path: path.to_string(),
            rev: md5.clone().unwrap_or_else(|| v.get("version").and_then(|x| x.as_str()).unwrap_or("").to_string()),
            md5,
            size: v.get("size").and_then(|x| x.as_str()).and_then(|x| x.parse().ok()).unwrap_or(0),
            modified_ms: v.get("modifiedTime").and_then(|x| x.as_str()).map(parse_rfc3339).unwrap_or(0),
            id: v.get("id").and_then(|x| x.as_str()).unwrap_or("").to_string(),
        }
    }

    fn upload_bytes(&mut self, existing: Option<&RemoteFile>, meta: Value, bytes: &[u8]) -> Result<Value, RemoteError> {
        let (method, url) = match existing {
            Some(e) => ("PATCH", format!("{DRIVE_UPLOAD}/{}", e.id)),
            None => ("POST", DRIVE_UPLOAD.to_string()),
        };
        if bytes.len() <= MULTIPART_LIMIT {
            let boundary = format!("nosidian{}", uuid::Uuid::new_v4().simple());
            let mut body = format!("--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{meta}\r\n--{boundary}\r\nContent-Type: application/octet-stream\r\n\r\n").into_bytes();
            body.extend_from_slice(bytes);
            body.extend_from_slice(format!("\r\n--{boundary}--").as_bytes());
            return self.client.json(&|t| {
                ureq::request(method, &url)
                    .timeout(Duration::from_secs(120))
                    .set("Authorization", &format!("Bearer {t}"))
                    .set("Content-Type", &format!("multipart/related; boundary={boundary}"))
                    .query("uploadType", "multipart")
                    .query("fields", FILE_FIELDS)
                    .send_bytes(&body)
            });
        }
        // Large file: open a resumable session, then send the bytes in one go.
        let session = self.client.send(&|t| {
            ureq::request(method, &url)
                .timeout(Duration::from_secs(60))
                .set("Authorization", &format!("Bearer {t}"))
                .set("X-Upload-Content-Length", &bytes.len().to_string())
                .query("uploadType", "resumable")
                .query("fields", FILE_FIELDS)
                .send_json(meta.clone())
        })?;
        let location = session.header("Location").ok_or_else(|| RemoteError::new("failed", "no upload session"))?.to_string();
        with_retry(|| ureq::put(&location).timeout(Duration::from_secs(1800)).send_bytes(bytes))
            .map_err(transport)?
            .into_json::<Value>()
            .map_err(|e| RemoteError::new("failed", e))
    }
}

impl Remote for DriveRemote<'_> {
    fn list(&mut self) -> Result<Vec<RemoteFile>, RemoteError> {
        let q = format!("appProperties has {{ key='nsv' and value='{}' }} and trashed=false", self.vault_id);
        let items = self.client.list_query(&q, FILE_FIELDS)?;
        // Folder id -> (name, parent id); then walk up to the vault folder.
        let mut folder_of: HashMap<String, (String, String)> = HashMap::new();
        for v in &items {
            if v.get("mimeType").and_then(|x| x.as_str()) == Some(FOLDER) {
                let id = v.get("id").and_then(|x| x.as_str()).unwrap_or("").to_string();
                let name = v.get("name").and_then(|x| x.as_str()).unwrap_or("").to_string();
                let parent = v.pointer("/parents/0").and_then(|x| x.as_str()).unwrap_or("").to_string();
                folder_of.insert(id, (name, parent));
            }
        }
        let vault = self.vault_id.clone();
        let path_of = |mut id: String| -> Option<String> {
            let mut parts = Vec::new();
            for _ in 0..64 {
                if id == vault {
                    parts.reverse();
                    return Some(parts.join("/"));
                }
                let (name, parent) = folder_of.get(&id)?;
                parts.push(name.clone());
                id = parent.clone();
            }
            None
        };
        for id in folder_of.keys() {
            if let Some(p) = path_of(id.clone()) {
                self.folders.entry(p).or_insert_with(|| id.clone());
            }
        }
        let mut files: HashMap<String, RemoteFile> = HashMap::new();
        for v in &items {
            let mime = v.get("mimeType").and_then(|x| x.as_str()).unwrap_or("");
            if mime == FOLDER || mime.starts_with("application/vnd.google-apps.") {
                continue;
            }
            let Some(parent) = v.pointer("/parents/0").and_then(|x| x.as_str()) else { continue };
            let Some(dir) = path_of(parent.to_string()) else { continue };
            let name = v.get("name").and_then(|x| x.as_str()).unwrap_or("");
            let path = if dir.is_empty() { name.to_string() } else { format!("{dir}/{name}") };
            let f = Self::to_remote(&path, v);
            // Two uploads of a new file at once can leave duplicates: keep the newest.
            match files.get(&path) {
                Some(old) if old.modified_ms >= f.modified_ms => {}
                _ => {
                    files.insert(path, f);
                }
            }
        }
        Ok(files.into_values().collect())
    }

    fn download(&mut self, file: &RemoteFile) -> Result<Vec<u8>, RemoteError> {
        let url = format!("{DRIVE}/{}", file.id);
        let res = self.client.send(&|t| ureq::get(&url).timeout(Duration::from_secs(600)).set("Authorization", &format!("Bearer {t}")).query("alt", "media").call())?;
        let mut out = Vec::new();
        std::io::Read::read_to_end(&mut res.into_reader(), &mut out).map_err(|e| RemoteError::new("offline", e))?;
        Ok(out)
    }

    fn upload(&mut self, path: &str, bytes: &[u8], existing: Option<&RemoteFile>) -> Result<RemoteFile, RemoteError> {
        let v = match existing {
            Some(e) => self.upload_bytes(Some(e), json!({}), bytes)?,
            None => {
                let (dir, name) = path.rsplit_once('/').unwrap_or(("", path));
                let parent = self.ensure_folder(dir)?;
                let meta = json!({ "name": name, "parents": [parent], "appProperties": { "nsv": self.vault_id } });
                self.upload_bytes(None, meta, bytes)?
            }
        };
        let mut f = Self::to_remote(path, &v);
        if f.md5.is_none() {
            // Fall back to our own hash so the next run sees no change.
            f.md5 = Some(md5_hex(bytes));
            f.rev = f.md5.clone().unwrap_or_default();
        }
        Ok(f)
    }

    fn remove(&mut self, file: &RemoteFile) -> Result<(), RemoteError> {
        let url = format!("{DRIVE}/{}", file.id);
        // Into Drive's bin, where it stays for 30 days.
        match self.client.send(&|t| ureq::request("PATCH", &url).timeout(Duration::from_secs(30)).set("Authorization", &format!("Bearer {t}")).send_json(json!({ "trashed": true }))) {
            Ok(_) => Ok(()),
            Err(e) if e.code == "missing" => Ok(()),
            Err(e) => Err(e),
        }
    }
}

// ---------- WebDAV ----------

struct Dav {
    auth: String,
    /// Server root, e.g. `https://cloud.example.com/remote.php/dav/files/me/`.
    base: String,
    /// `<base>NoSidian/<folder>/`.
    vault_url: String,
}

#[derive(Debug)]
struct DavEntry {
    /// Decoded URL path (no host).
    path: String,
    collection: bool,
    etag: Option<String>,
    size: u64,
    modified_ms: u64,
}

fn url_path(url: &str) -> String {
    let after_scheme = url.split_once("://").map(|(_, r)| r).unwrap_or(url);
    let path = after_scheme.find('/').map(|i| &after_scheme[i..]).unwrap_or("/");
    percent_decode(path)
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(std::str::from_utf8(&b[i + 1..i + 3]).unwrap_or("zz"), 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn percent_encode_path(p: &str) -> String {
    p.split('/')
        .map(|seg| {
            seg.bytes()
                .map(|b| match b {
                    b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
                    _ => format!("%{b:02X}"),
                })
                .collect::<String>()
        })
        .collect::<Vec<_>>()
        .join("/")
}

fn xml_unescape(s: &str) -> String {
    s.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&amp;", "&")
}

/// Inner text of every element with this local name, ignoring namespace prefixes.
fn xml_elements<'a>(xml: &'a str, local: &str) -> Vec<&'a str> {
    let mut out = Vec::new();
    let lower = xml.to_ascii_lowercase();
    let local = local.to_ascii_lowercase();
    let mut pos = 0;
    while let Some(off) = lower[pos..].find('<') {
        let start = pos + off;
        let Some(end) = lower[start..].find('>').map(|e| start + e) else { break };
        let tag = &lower[start + 1..end];
        pos = end + 1;
        if tag.starts_with('/') || tag.starts_with('?') || tag.starts_with('!') {
            continue;
        }
        let name = tag.split(|c: char| c.is_whitespace() || c == '/').next().unwrap_or("");
        let name_local = name.rsplit(':').next().unwrap_or(name);
        if name_local != local {
            continue;
        }
        if tag.ends_with('/') {
            out.push("");
            continue;
        }
        // Find the matching close tag `</prefix:local>` or `</local>`.
        let close = format!("</{name}>");
        if let Some(c) = lower[pos..].find(&close) {
            out.push(&xml[pos..pos + c]);
            pos += c + close.len();
        }
    }
    out
}

impl Dav {
    fn new(a: &WebDavAccount, folder: &str) -> Dav {
        let auth = format!("Basic {}", STANDARD.encode(format!("{}:{}", a.user, a.password)));
        let vault_url = format!("{}NoSidian/{}/", a.url, percent_encode_path(folder));
        Dav { auth, base: a.url.clone(), vault_url }
    }

    fn req(&self, method: &str, url: &str) -> ureq::Request {
        ureq::request(method, url).timeout(Duration::from_secs(120)).set("Authorization", &self.auth)
    }

    fn propfind(&self, url: &str, depth: &str) -> Result<Vec<DavEntry>, RemoteError> {
        let body = r#"<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getetag/><d:getcontentlength/><d:getlastmodified/></d:prop></d:propfind>"#;
        let res = with_retry(|| self.req("PROPFIND", url).set("Depth", depth).set("Content-Type", "application/xml; charset=utf-8").send_string(body)).map_err(transport)?;
        let text = res.into_string().map_err(|e| RemoteError::new("offline", e))?;
        Ok(xml_elements(&text, "response")
            .into_iter()
            .filter_map(|r| {
                let href = xml_elements(r, "href").first().map(|h| xml_unescape(h.trim()))?;
                let path = if href.contains("://") { url_path(&href) } else { percent_decode(&href) };
                let rtype = xml_elements(r, "resourcetype").first().map(|x| x.to_ascii_lowercase()).unwrap_or_default();
                Some(DavEntry {
                    path,
                    collection: rtype.contains("collection"),
                    etag: xml_elements(r, "getetag").first().map(|e| xml_unescape(e.trim()).trim_matches('"').to_string()).filter(|e| !e.is_empty()),
                    size: xml_elements(r, "getcontentlength").first().and_then(|s| s.trim().parse().ok()).unwrap_or(0),
                    modified_ms: xml_elements(r, "getlastmodified").first().map(|s| parse_http_date(s.trim())).unwrap_or(0),
                })
            })
            .collect())
    }

    fn mkcol(&self, url: &str) -> Result<(), RemoteError> {
        match self.req("MKCOL", url).call() {
            Ok(_) => Ok(()),
            // 405: already there.
            Err(ureq::Error::Status(405, _)) => Ok(()),
            Err(e) => Err(transport(e)),
        }
    }

    fn ensure_base(&self) -> Result<(), RemoteError> {
        self.mkcol(&format!("{}NoSidian/", self.base))?;
        self.mkcol(&self.vault_url)
    }

    fn file_url(&self, rel: &str) -> String {
        format!("{}{}", self.vault_url, percent_encode_path(rel))
    }

    fn entry_to_file(&self, e: &DavEntry, rel: String) -> RemoteFile {
        RemoteFile {
            rev: e.etag.clone().unwrap_or_else(|| format!("{}-{}", e.size, e.modified_ms)),
            path: rel.clone(),
            md5: None,
            size: e.size,
            modified_ms: e.modified_ms,
            id: rel,
        }
    }
}

impl Remote for Dav {
    fn list(&mut self) -> Result<Vec<RemoteFile>, RemoteError> {
        let base_path = url_path(&self.vault_url);
        let mut out = Vec::new();
        let mut queue = vec![self.vault_url.clone()];
        let mut seen = 0;
        while let Some(url) = queue.pop() {
            seen += 1;
            if seen > 20_000 {
                break;
            }
            let this_path = url_path(&url);
            for e in self.propfind(&url, "1")? {
                let Some(rel) = e.path.strip_prefix(&base_path) else { continue };
                let rel = rel.trim_end_matches('/').to_string();
                if rel.is_empty() || e.path.trim_end_matches('/') == this_path.trim_end_matches('/') {
                    continue;
                }
                if e.collection {
                    // Skip folders that cannot hold synced files.
                    if engine::is_synced_path(&format!("{rel}/x.json")) || engine::is_synced_path(&format!("{rel}/assets/x")) || rel == ".nosidian/assets" || rel == SEALED_DIR || rel.starts_with(".sealed/") {
                        queue.push(format!("{}/", self.file_url(&rel)));
                    }
                } else {
                    out.push(self.entry_to_file(&e, rel));
                }
            }
        }
        Ok(out)
    }

    fn download(&mut self, file: &RemoteFile) -> Result<Vec<u8>, RemoteError> {
        let res = with_retry(|| self.req("GET", &self.file_url(&file.path)).call()).map_err(transport)?;
        let mut out = Vec::new();
        std::io::Read::read_to_end(&mut res.into_reader(), &mut out).map_err(|e| RemoteError::new("offline", e))?;
        Ok(out)
    }

    fn upload(&mut self, path: &str, bytes: &[u8], _existing: Option<&RemoteFile>) -> Result<RemoteFile, RemoteError> {
        // Make the parent folders, outermost first.
        let mut dir = String::new();
        let parts: Vec<&str> = path.split('/').collect();
        for seg in &parts[..parts.len() - 1] {
            dir = if dir.is_empty() { (*seg).to_string() } else { format!("{dir}/{seg}") };
            self.mkcol(&format!("{}/", self.file_url(&dir)))?;
        }
        let url = self.file_url(path);
        let res = with_retry(|| self.req("PUT", &url).set("Content-Type", "application/octet-stream").send_bytes(bytes)).map_err(transport)?;
        let etag = res.header("ETag").map(|e| e.trim_matches('"').trim_start_matches("W/").trim_matches('"').to_string());
        let entry = match etag {
            Some(_) => None,
            None => self.propfind(&url, "0").ok().and_then(|mut v| v.pop()),
        };
        let mut f = match entry {
            Some(e) => self.entry_to_file(&e, path.to_string()),
            None => RemoteFile { path: path.into(), rev: etag.clone().unwrap_or_default(), md5: None, size: bytes.len() as u64, modified_ms: now_ms(), id: path.into() },
        };
        if let Some(e) = etag {
            f.rev = e;
        }
        Ok(f)
    }

    /// Never a hard delete: the file moves to `.nosidian-trash/<day>/` in the
    /// vault folder (dot folders do not sync), where it can be taken back.
    fn remove(&mut self, file: &RemoteFile) -> Result<(), RemoteError> {
        let day = now_ms() / 86_400_000;
        let mut dir = format!("{}.nosidian-trash/", self.vault_url);
        self.mkcol(&dir)?;
        dir.push_str(&format!("{day}/"));
        self.mkcol(&dir)?;
        let parts: Vec<&str> = file.path.split('/').collect();
        for p in &parts[..parts.len() - 1] {
            dir.push_str(&percent_encode_path(p));
            dir.push('/');
            self.mkcol(&dir)?;
        }
        let dest = format!("{dir}{}", percent_encode_path(parts[parts.len() - 1]));
        match self.req("MOVE", &self.file_url(&file.path)).set("Destination", &dest).set("Overwrite", "T").call() {
            Ok(_) | Err(ureq::Error::Status(404, _)) => Ok(()),
            Err(e) => Err(transport(e)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates() {
        assert_eq!(parse_rfc3339("1970-01-01T00:00:01.500Z"), 1500);
        assert_eq!(parse_rfc3339("2026-11-28T20:00:49Z"), 1_795_896_049_000);
        assert_eq!(parse_http_date("Sat, 28 Nov 2026 20:00:49 GMT"), 1_795_896_049_000);
        assert_eq!(parse_rfc3339("garbage"), 0);
    }

    #[test]
    fn webdav_xml() {
        let xml = r#"<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"><d:response><d:href>/dav/NoSidian/V/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response><D:response><D:href>/dav/NoSidian/V/My%20note%20%26%20more.md</D:href><D:propstat><D:prop><D:resourcetype/><D:getetag>"abc"</D:getetag><D:getcontentlength>12</D:getcontentlength><D:getlastmodified>Sat, 28 Nov 2026 20:00:49 GMT</D:getlastmodified></D:prop></D:propstat></D:response></d:multistatus>"#;
        let rs = xml_elements(xml, "response");
        assert_eq!(rs.len(), 2);
        assert_eq!(xml_elements(rs[1], "getetag"), vec!["\"abc\""]);
        assert!(xml_elements(rs[0], "resourcetype")[0].contains("collection"));
        assert_eq!(percent_decode("/dav/NoSidian/V/My%20note%20%26%20more.md"), "/dav/NoSidian/V/My note & more.md");
        assert_eq!(percent_encode_path("a b/c&d.md"), "a%20b/c%26d.md");
        assert_eq!(url_path("https://h.example/dav/x%20y/"), "/dav/x y/");
    }

    /// Two devices on a real WebDAV server. Run by hand:
    /// `NOSIDIAN_DAV=http://localhost:8098/ cargo test -p nosidian sealed_webdav -- --ignored`
    #[test]
    #[ignore = "needs a WebDAV server"]
    fn sealed_webdav() {
        let account = WebDavAccount { url: std::env::var("NOSIDIAN_DAV").unwrap(), user: "u".into(), password: "p".into() };
        let base = std::env::temp_dir().join(format!("nosidian-dav-{}", std::process::id()));
        let (a, b) = (base.join("a"), base.join("b"));
        for d in [&a, &b] {
            std::fs::create_dir_all(d.join("پوشه")).unwrap();
        }
        let key = VaultKey::generate().unwrap();
        let mut remote = Dav::new(&account, "گنجینه");
        remote.ensure_base().unwrap();
        let mut now = 1_800_000_000_000u64;
        let mut run = |root: &Path, st: &mut SyncState, key: Option<&VaultKey>| {
            now += 60_000;
            let opts = SyncOptions { conflict_label: "x".into(), max_bytes: 1 << 20, allow_mass_delete: false, now_ms: now, cancel: None, remote_id: if key.is_some() { "s".into() } else { "r".into() }, sync_deletes: false };
            let report = match key {
                Some(k) => engine::sync(root, &mut Sealed::new(&mut remote, k.clone(), "x", None, Box::new(|_, _, _| {})), st, &opts),
                None => engine::sync(root, &mut Readable(&mut remote), st, &opts),
            };
            report.map(|r| assert!(r.errors.is_empty(), "{:?}", r.errors))
        };
        let (mut sa, mut sb) = (SyncState::default(), SyncState::default());
        std::fs::write(a.join("پوشه/secret-name.md"), "secret-text").unwrap();
        std::fs::write(a.join("two.md"), "one").unwrap();
        run(&a, &mut sa, None).unwrap();
        // Turned on: what was readable is sealed.
        Dav::new(&account, "گنجینه").upload(KEY_FILE, &key.wrap("password 1").unwrap(), None).unwrap();
        run(&a, &mut sa, Some(&key)).unwrap();
        assert!(run(&b, &mut SyncState::default(), None).is_err(), "a device without the key must stop");
        run(&b, &mut sb, Some(&key)).unwrap();
        assert_eq!(std::fs::read_to_string(b.join("پوشه/secret-name.md")).unwrap(), "secret-text");
        std::fs::write(b.join("two.md"), "secret-text two").unwrap();
        run(&b, &mut sb, Some(&key)).unwrap();
        run(&a, &mut sa, Some(&key)).unwrap();
        assert_eq!(std::fs::read_to_string(a.join("two.md")).unwrap(), "secret-text two");
        std::fs::remove_dir_all(&base).unwrap();
    }
}
