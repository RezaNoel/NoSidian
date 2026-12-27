//! Commands callable from the UI. Errors are returned as a language-neutral
//! `{ code, detail }` so the UI shows a translated message.

use std::path::PathBuf;

use nosidian_core::config::now_ms;
use nosidian_core::{AppConfig, CoreError, ModuleId, Vault, VaultWorkspaceProfile};
use serde::Serialize;
use tauri::{Manager, State};

use crate::AppState;

#[derive(Debug, Serialize)]
pub struct CommandError {
    pub(crate) code: &'static str,
    pub(crate) detail: String,
}

impl From<CoreError> for CommandError {
    fn from(e: CoreError) -> Self {
        CommandError {
            code: e.code(),
            detail: e.to_string(),
        }
    }
}

pub(crate) fn internal(detail: impl ToString) -> CommandError {
    CommandError {
        code: "unknown",
        detail: detail.to_string(),
    }
}

pub(crate) type CmdResult<T> = Result<T, CommandError>;

#[tauri::command]
pub fn get_config(state: State<'_, AppState>) -> CmdResult<AppConfig> {
    let store = state.config.lock().map_err(internal)?;
    Ok(store.load()?)
}

#[tauri::command]
pub fn save_config(state: State<'_, AppState>, config: AppConfig) -> CmdResult<AppConfig> {
    let store = state.config.lock().map_err(internal)?;
    Ok(store.save(&config)?)
}

#[tauri::command]
pub fn enabled_modules(state: State<'_, AppState>) -> CmdResult<Vec<ModuleId>> {
    let store = state.config.lock().map_err(internal)?;
    Ok(store.load()?.enabled_modules().into_iter().collect())
}

/// Suggested parent folder for new vaults (the user's Documents folder).
#[tauri::command]
pub fn default_vault_parent(app: tauri::AppHandle) -> CmdResult<PathBuf> {
    app.path()
        .document_dir()
        .or_else(|_| app.path().app_data_dir())
        .map_err(internal)
}

fn remember_vault(state: &State<'_, AppState>, vault: &Vault) -> CmdResult<()> {
    let store = state.config.lock().map_err(internal)?;
    let mut cfg = store.load()?;
    cfg.touch_vault(&vault.root, &vault.meta.name, now_ms());
    store.save(&cfg)?;
    Ok(())
}

#[tauri::command]
pub fn create_vault(state: State<'_, AppState>, parent: PathBuf, name: String) -> CmdResult<Vault> {
    let vault = Vault::create(&parent, &name, now_ms())?;
    remember_vault(&state, &vault)?;
    Ok(vault)
}

/// iOS gives the app's folder another path with every update: find the vault
/// at the same place under the documents folder of now.
#[cfg(target_os = "ios")]
fn moved_with_app(app: &tauri::AppHandle, path: PathBuf) -> PathBuf {
    if path.is_dir() {
        return path;
    }
    let text = path.to_string_lossy();
    match (text.split_once("/Documents/"), app.path().document_dir()) {
        (Some((_, rest)), Ok(docs)) if docs.join(rest).is_dir() => docs.join(rest),
        _ => path,
    }
}

#[tauri::command]
pub fn open_vault(app: tauri::AppHandle, state: State<'_, AppState>, path: PathBuf) -> CmdResult<Vault> {
    #[cfg(target_os = "ios")]
    let path = moved_with_app(&app, path);
    let vault = Vault::open(&path, now_ms())?;
    remember_vault(&state, &vault)?;
    warm_index(app, vault.root.clone());
    Ok(vault)
}

/// Build the search index in the background so the first search, tag list
/// or backlinks panel does not wait for every note to be read.
fn warm_index(app: tauri::AppHandle, root: PathBuf) {
    std::thread::spawn(move || {
        let state = app.state::<AppState>();
        let Ok(mut guard) = state.index.lock() else { return };
        if guard.as_ref().map(|(r, _)| r == &root).unwrap_or(false) {
            return;
        }
        if let Ok(idx) = VaultIndex::build(&root) {
            *guard = Some((root, idx));
        }
    });
}

#[tauri::command(async)]
pub fn load_profile(state: State<'_, AppState>) -> CmdResult<VaultWorkspaceProfile> {
    Ok(VaultWorkspaceProfile::load(&active_root(&state)?)?)
}

#[tauri::command(async)]
pub fn save_profile(
    state: State<'_, AppState>,
    profile: VaultWorkspaceProfile,
) -> CmdResult<VaultWorkspaceProfile> {
    Ok(profile.save(&active_root(&state)?)?)
}

// ---------- Notes inside the active vault ----------
// The vault root always comes from the saved config, never from the UI, so
// the webview can only reach files inside the vault the user opened.

use nosidian_core::notes::{self, VaultTree};

pub(crate) fn active_root(state: &State<'_, AppState>) -> CmdResult<PathBuf> {
    let store = state.config.lock().map_err(internal)?;
    store
        .load()?
        .active_vault
        .ok_or_else(|| CommandError { code: "no-vault", detail: "no active vault".into() })
}

#[tauri::command(async)]
pub fn vault_scan(state: State<'_, AppState>) -> CmdResult<VaultTree> {
    Ok(notes::scan(&active_root(&state)?)?)
}

#[tauri::command(async)]
pub fn note_read(state: State<'_, AppState>, path: String) -> CmdResult<String> {
    Ok(notes::read_text(&active_root(&state)?, &path)?)
}

/// Read many notes in one call (vault-wide features load every note once).
/// Notes that cannot be read are left out. Runs off the UI thread.
#[tauri::command]
pub async fn notes_read_many(state: State<'_, AppState>, paths: Vec<String>) -> CmdResult<std::collections::HashMap<String, String>> {
    let root = active_root(&state)?;
    tauri::async_runtime::spawn_blocking(move || notes::read_many_texts(&root, &paths))
        .await
        .map_err(internal)
}

#[tauri::command(async)]
pub fn note_write(state: State<'_, AppState>, path: String, content: String) -> CmdResult<()> {
    let root = active_root(&state)?;
    notes::write_text(&root, &path, &content)?;
    touch_index(&state, &root, &[&path]);
    Ok(())
}

#[tauri::command(async)]
pub fn note_create(state: State<'_, AppState>, path: String, content: String) -> CmdResult<()> {
    let root = active_root(&state)?;
    notes::create_note(&root, &path, &content)?;
    touch_index(&state, &root, &[&path]);
    Ok(())
}

#[tauri::command(async)]
pub fn folder_create(state: State<'_, AppState>, path: String) -> CmdResult<()> {
    Ok(notes::create_folder(&active_root(&state)?, &path)?)
}

#[tauri::command(async)]
pub fn entry_rename(state: State<'_, AppState>, from: String, to: String) -> CmdResult<()> {
    let root = active_root(&state)?;
    notes::rename(&root, &from, &to)?;
    // The file has moved whatever happens to its old versions.
    let _ = history::moved(&root, &from, &to);
    touch_index(&state, &root, &[&from, &to]);
    Ok(())
}

#[tauri::command(async)]
pub fn entry_trash(state: State<'_, AppState>, path: String, to: Option<String>) -> CmdResult<String> {
    let root = active_root(&state)?;
    let moved = match to.as_deref() {
        Some("permanent") => {
            trash::delete_now(&root, &path)?;
            String::new()
        }
        // The vault's own trash catches what the system refuses (a network drive, a phone).
        Some("system") if system_trash(&notes::resolve(&root, &path)?) => String::new(),
        _ => notes::trash(&root, &path, now_ms())?,
    };
    touch_index(&state, &root, &[&path]);
    Ok(moved)
}

#[cfg(desktop)]
fn system_trash(path: &std::path::Path) -> bool {
    ::trash::delete(path).is_ok()
}
#[cfg(not(desktop))]
fn system_trash(_path: &std::path::Path) -> bool {
    false
}

#[tauri::command(async)]
pub fn trash_list(state: State<'_, AppState>) -> CmdResult<Vec<trash::Trashed>> {
    Ok(trash::list(&active_root(&state)?)?)
}

#[tauri::command(async)]
pub fn trash_read(state: State<'_, AppState>, batch: String, path: String) -> CmdResult<tauri::ipc::Response> {
    Ok(tauri::ipc::Response::new(trash::read(&active_root(&state)?, &batch, &path)?))
}

#[tauri::command(async)]
pub fn trash_restore(state: State<'_, AppState>, batch: String, path: String) -> CmdResult<String> {
    let root = active_root(&state)?;
    let back = trash::restore(&root, &batch, &path)?;
    touch_index(&state, &root, &[&back]);
    Ok(back)
}

#[tauri::command(async)]
pub fn trash_purge(state: State<'_, AppState>, batch: String, path: String) -> CmdResult<()> {
    Ok(trash::purge(&active_root(&state)?, &batch, &path)?)
}

/// Create (or reopen) the sample vault in the Documents folder and fill it
/// with the demo notes.
#[tauri::command]
pub fn open_sample_vault(app: tauri::AppHandle, state: State<'_, AppState>) -> CmdResult<Vault> {
    let parent = default_vault_parent(app)?;
    std::fs::create_dir_all(&parent).map_err(internal)?;
    let root = parent.join("NoSidian Demo Vault");
    let vault = if root.exists() {
        Vault::open(&root, now_ms())?
    } else {
        Vault::create(&parent, "NoSidian Demo Vault", now_ms())?
    };
    notes::seed_sample(&vault.root)?;
    remember_vault(&state, &vault)?;
    Ok(vault)
}

// ---------- Vault assets (banner images) ----------

#[tauri::command(async)]
pub fn asset_write(state: State<'_, AppState>, name: String, data: String) -> CmdResult<()> {
    Ok(nosidian_core::assets::write_asset(&active_root(&state)?, &name, &data)?)
}

#[tauri::command(async)]
pub fn asset_read(state: State<'_, AppState>, name: String) -> CmdResult<String> {
    Ok(nosidian_core::assets::read_asset_data_url(&active_root(&state)?, &name)?)
}

#[tauri::command(async)]
pub fn asset_delete(state: State<'_, AppState>, name: String) -> CmdResult<()> {
    Ok(nosidian_core::assets::delete_asset(&active_root(&state)?, &name)?)
}

// ---------- Index: search, tags, links ----------

use nosidian_core::index::{NoteAliases, NoteLinks, NoteSummary, SearchHit, SearchSort, TagCount, VaultIndex};

/// Run `f` on the active vault's index, building it first if needed.
fn with_index<T>(state: &State<'_, AppState>, f: impl FnOnce(&VaultIndex) -> T) -> CmdResult<T> {
    let root = active_root(state)?;
    let mut guard = state.index.lock().map_err(internal)?;
    if guard.as_ref().map(|(r, _)| r != &root).unwrap_or(true) {
        *guard = Some((root.clone(), VaultIndex::build(&root)?));
    }
    Ok(f(&guard.as_ref().expect("index just built").1))
}

/// Update the index for changed paths (no-op if it hasn't been built yet).
pub(crate) fn touch_index(state: &State<'_, AppState>, root: &std::path::Path, paths: &[&str]) {
    if let Ok(mut guard) = state.index.lock() {
        if let Some((r, idx)) = guard.as_mut() {
            if r == root {
                // Many at once (a branch switch, an unpacked archive): one full read is cheaper.
                if paths.len() > 200 {
                    if let Ok(fresh) = VaultIndex::build(root) {
                        *idx = fresh;
                    }
                    return;
                }
                for p in paths {
                    idx.refresh_path(root, p);
                }
            }
        }
    }
}

#[tauri::command(async)]
pub fn index_rebuild(state: State<'_, AppState>) -> CmdResult<usize> {
    let root = active_root(&state)?;
    let idx = VaultIndex::build(&root)?;
    let n = idx.len();
    *state.index.lock().map_err(internal)? = Some((root, idx));
    Ok(n)
}

/// Read again files that changed without the app.
#[tauri::command(async)]
pub fn index_touch(state: State<'_, AppState>, paths: Vec<String>) -> CmdResult<()> {
    let root = active_root(&state)?;
    touch_index(&state, &root, &paths.iter().map(String::as_str).collect::<Vec<_>>());
    Ok(())
}

#[tauri::command(async)]
pub fn index_aliases(state: State<'_, AppState>) -> CmdResult<Vec<NoteAliases>> {
    with_index(&state, |i| i.aliases())
}

#[tauri::command(async)]
pub fn index_unresolved(state: State<'_, AppState>) -> CmdResult<Vec<String>> {
    with_index(&state, |i| i.unresolved())
}

#[tauri::command(async)]
pub fn index_search(state: State<'_, AppState>, query: String, sort: Option<SearchSort>, limit: Option<usize>) -> CmdResult<Vec<SearchHit>> {
    with_index(&state, |i| i.search(&query, sort.unwrap_or_default(), limit.unwrap_or(100)))
}

#[tauri::command(async)]
pub fn index_tags(state: State<'_, AppState>) -> CmdResult<Vec<TagCount>> {
    with_index(&state, |i| i.tags())
}

#[tauri::command(async)]
pub fn index_links(state: State<'_, AppState>, path: String) -> CmdResult<NoteLinks> {
    with_index(&state, |i| i.links(&path))
}

#[tauri::command(async)]
pub fn index_summaries(state: State<'_, AppState>) -> CmdResult<Vec<NoteSummary>> {
    with_index(&state, |i| i.summaries())
}

// ---------- Feature data stores ----------

use nosidian_core::{files, history, store, trash};

/// Read a vault document (`.nosidian/<name>.json`); `null` when missing.
#[tauri::command(async)]
pub fn store_read(state: State<'_, AppState>, name: String) -> CmdResult<serde_json::Value> {
    Ok(store::read_doc(&store::vault_dir(&active_root(&state)?), &name)?)
}

#[tauri::command(async)]
pub fn store_write(state: State<'_, AppState>, name: String, value: serde_json::Value) -> CmdResult<()> {
    Ok(store::write_doc(&store::vault_dir(&active_root(&state)?), &name, &value)?)
}

/// App-wide documents (the companion pet, plugins) in the OS config folder.
#[tauri::command]
pub fn app_store_read(app: tauri::AppHandle, name: String) -> CmdResult<serde_json::Value> {
    let dir = app.path().app_config_dir().map_err(internal)?;
    Ok(store::read_doc(&dir, &name)?)
}

#[tauri::command]
pub fn app_store_write(app: tauri::AppHandle, name: String, value: serde_json::Value) -> CmdResult<()> {
    let dir = app.path().app_config_dir().map_err(internal)?;
    Ok(store::write_doc(&dir, &name, &value)?)
}

// ---------- Note history ----------

#[tauri::command(async)]
pub fn history_list(state: State<'_, AppState>, path: String) -> CmdResult<Vec<history::Snapshot>> {
    Ok(history::list(&active_root(&state)?, &path)?)
}

#[tauri::command(async)]
pub fn history_snapshot(state: State<'_, AppState>, path: String, content: String, keep: Option<usize>) -> CmdResult<Option<history::Snapshot>> {
    Ok(history::snapshot(&active_root(&state)?, &path, &content, now_ms(), keep.unwrap_or(history::MAX_SNAPSHOTS))?)
}

#[tauri::command(async)]
pub fn history_clear(state: State<'_, AppState>, path: Option<String>) -> CmdResult<()> {
    Ok(history::clear(&active_root(&state)?, path.as_deref())?)
}

#[tauri::command(async)]
pub fn history_read(state: State<'_, AppState>, path: String, ts: u64) -> CmdResult<String> {
    Ok(history::read(&active_root(&state)?, &path, ts)?)
}

// ---------- Attachments, import and export ----------

#[tauri::command(async)]
pub fn attachments_list(state: State<'_, AppState>) -> CmdResult<Vec<String>> {
    Ok(files::attachments(&active_root(&state)?)?)
}

/// Raw bytes of a vault file (images, audio, PDFs), sent as binary.
#[tauri::command(async)]
pub fn file_read(state: State<'_, AppState>, path: String) -> CmdResult<tauri::ipc::Response> {
    Ok(tauri::ipc::Response::new(files::read_file(&active_root(&state)?, &path)?))
}

/// Write base64 data into the vault (pasted images, uploaded 3D models).
#[tauri::command(async)]
pub fn file_write(state: State<'_, AppState>, path: String, data: String) -> CmdResult<()> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD.decode(data.trim()).map_err(|_| CommandError { code: "invalid-path", detail: path.clone() })?;
    Ok(files::write_file(&active_root(&state)?, &path, &bytes)?)
}

/// A file dropped from outside the app, saved under a free name in `folder`.
#[tauri::command(async)]
pub fn file_add(state: State<'_, AppState>, folder: String, name: String, data: String) -> CmdResult<String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD.decode(data.trim()).map_err(|_| CommandError { code: "invalid-path", detail: name.clone() })?;
    let root = active_root(&state)?;
    let rel = files::add_file(&root, &folder, &name, &bytes)?;
    touch_index(&state, &root, &[rel.as_str()]);
    Ok(rel)
}

#[tauri::command(async)]
pub fn files_import(state: State<'_, AppState>, sources: Vec<PathBuf>, folder: String) -> CmdResult<Vec<String>> {
    let root = active_root(&state)?;
    let added = files::import(&root, &sources, &folder)?;
    let refs: Vec<&str> = added.iter().map(String::as_str).collect();
    touch_index(&state, &root, &refs);
    Ok(added)
}

/// Write text to a path the user picked in a save dialog.
#[tauri::command]
pub fn export_text(path: PathBuf, content: String) -> CmdResult<()> {
    std::fs::write(&path, content).map_err(|e| CoreError::Io { path, source: e }.into())
}

/// Write binary data (an image, for example) to a path the user picked.
#[tauri::command]
pub fn export_bytes(path: PathBuf, bytes: Vec<u8>) -> CmdResult<()> {
    std::fs::write(&path, bytes).map_err(|e| CoreError::Io { path, source: e }.into())
}

#[tauri::command]
pub fn vault_backup(state: State<'_, AppState>) -> CmdResult<String> {
    let b = files::backup(&active_root(&state)?, now_ms())?;
    serde_json::to_string_pretty(&b).map_err(internal)
}

/// Show a vault entry (or the vault itself when `path` is empty) in the
/// system file manager, with the entry selected where the OS supports it.
#[tauri::command]
pub fn reveal_in_os(state: State<'_, AppState>, path: String) -> CmdResult<()> {
    let root = active_root(&state)?;
    let target = if path.trim().is_empty() { root } else { notes::resolve(&root, &path)? };
    #[cfg(target_os = "windows")]
    let r = {
        // Explorer needs the path quoted exactly as one raw argument (paths with spaces
        // otherwise open the parent folder without selecting the file), and no \\?\ prefix.
        use std::os::windows::process::CommandExt;
        let clean = target.to_string_lossy().replace("/", "\\");
        let clean = clean.strip_prefix("\\\\?\\").unwrap_or(&clean).to_string();
        std::process::Command::new("explorer").raw_arg(format!("/select,\"{clean}\"")).spawn()
    };
    #[cfg(target_os = "macos")]
    let r = std::process::Command::new("open").arg("-R").arg(&target).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let r = std::process::Command::new("xdg-open").arg(target.parent().unwrap_or(&target)).spawn();
    r.map(|_| ()).map_err(internal)
}

/// Move files from outside the vault into `folder` (copy, then remove the original).
#[tauri::command(async)]
pub fn files_move_in(state: State<'_, AppState>, sources: Vec<PathBuf>, folder: String) -> CmdResult<Vec<String>> {
    let root = active_root(&state)?;
    let added = files::import(&root, &sources, &folder)?;
    // Only remove an original once its copy exists inside the vault.
    for (src, rel) in sources.iter().zip(added.iter()) {
        if notes::resolve(&root, rel).map(|p| p.exists()).unwrap_or(false) {
            let _ = std::fs::remove_file(src);
        }
    }
    let refs: Vec<&str> = added.iter().map(String::as_str).collect();
    touch_index(&state, &root, &refs);
    Ok(added)
}

/// Open a file outside the vault (a linked attachment) with its default app.
#[tauri::command]
pub fn open_external_file(path: PathBuf) -> CmdResult<()> {
    if !path.is_absolute() || !path.exists() {
        return Err(CommandError { code: "not-found", detail: path.to_string_lossy().into_owned() });
    }
    #[cfg(target_os = "windows")]
    let r = {
        use std::os::windows::process::CommandExt;
        let clean = path.to_string_lossy().replace("/", "\\");
        std::process::Command::new("explorer").raw_arg(format!("\"{clean}\"")).spawn()
    };
    #[cfg(target_os = "macos")]
    let r = std::process::Command::new("open").arg(&path).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let r = std::process::Command::new("xdg-open").arg(&path).spawn();
    r.map(|_| ()).map_err(internal)
}

/// Title and channel of a YouTube video (oEmbed JSON), for video cards in notes.
/// Only YouTube video ids are accepted, so this can't be used to fetch anything else.
#[tauri::command]
pub async fn youtube_info(id: String) -> CmdResult<String> {
    if id.len() != 11 || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
        return Err(CommandError { code: "invalid-path", detail: id });
    }
    tauri::async_runtime::spawn_blocking(move || {
        let url = format!("https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3D{id}");
        ureq::get(&url)
            .timeout(std::time::Duration::from_secs(12))
            .call()
            .map_err(internal)?
            .into_string()
            .map_err(internal)
    })
    .await
    .map_err(internal)?
}

/// A web page's HTML (at most 1.5 MB) and the address it ended up at, for
/// bookmark previews and saved page text. The page cannot fetch other sites
/// itself (no CORS), so the app does it.
#[tauri::command]
pub async fn page_fetch(url: String) -> CmdResult<(String, String)> {
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err(CommandError { code: "invalid-path", detail: url });
    }
    tauri::async_runtime::spawn_blocking(move || {
        use std::io::Read;
        let res = ureq::get(&url)
            .set("User-Agent", "Mozilla/5.0 (compatible; NoSidian bookmarks)")
            .set("Accept", "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5")
            .timeout(std::time::Duration::from_secs(15))
            .call()
            .map_err(internal)?;
        let at = res.get_url().to_string();
        let mut bytes = Vec::new();
        res.into_reader().take(1_500_000).read_to_end(&mut bytes).map_err(internal)?;
        Ok((at, String::from_utf8_lossy(&bytes).into_owned()))
    })
    .await
    .map_err(internal)?
}

/// What a site answered to `web_request`; the body is base64.
#[derive(serde::Serialize)]
pub struct WebAnswer {
    status: u16,
    headers: std::collections::BTreeMap<String, String>,
    body: String,
}

/// A request that a plugin made for Obsidian, or the list of plugins and
/// themes, sends to a site. Answers over 64 MB are cut off as an error.
#[tauri::command]
pub async fn web_request(url: String, method: String, headers: std::collections::BTreeMap<String, String>, body: Option<String>) -> CmdResult<WebAnswer> {
    use base64::Engine;
    const MAX: u64 = 64 * 1024 * 1024;
    let b64 = base64::engine::general_purpose::STANDARD;
    if !(url.starts_with("http://") || url.starts_with("https://")) || method.is_empty() || !method.chars().all(|c| c.is_ascii_alphabetic()) {
        return Err(CommandError { code: "invalid-path", detail: url });
    }
    let bytes = match body {
        Some(b) => Some(b64.decode(b.trim()).map_err(|_| CommandError { code: "invalid-path", detail: url.clone() })?),
        None => None,
    };
    tauri::async_runtime::spawn_blocking(move || {
        use std::io::Read;
        let mut req = ureq::request(&method.to_ascii_uppercase(), &url).timeout(std::time::Duration::from_secs(60));
        if !headers.keys().any(|k| k.eq_ignore_ascii_case("user-agent")) {
            req = req.set("User-Agent", "NoSidian");
        }
        for (k, v) in &headers {
            // The length is the library's to say.
            if !k.eq_ignore_ascii_case("content-length") {
                req = req.set(k, v);
            }
        }
        let sent = match bytes.as_deref() {
            Some(b) => req.send_bytes(b),
            None => req.call(),
        };
        let res = match sent {
            Ok(r) | Err(ureq::Error::Status(_, r)) => r,
            Err(e) => return Err(internal(e)),
        };
        let status = res.status();
        let headers = res.headers_names().into_iter().filter_map(|n| res.header(&n).map(|v| (n.to_ascii_lowercase(), v.to_string()))).collect();
        let mut out = Vec::new();
        res.into_reader().take(MAX + 1).read_to_end(&mut out).map_err(internal)?;
        if out.len() as u64 > MAX {
            return Err(internal("too large"));
        }
        Ok(WebAnswer { status, headers, body: b64.encode(out) })
    })
    .await
    .map_err(internal)?
}

/// Hosts `translate_fetch` will call: the translation services in core/translate.ts.
const TRANSLATE_HOSTS: [&str; 4] = ["translate.googleapis.com", "translation.googleapis.com", "api-free.deepl.com", "api.deepl.com"];

fn translate_host_ok(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("https://") else { return false };
    let host = rest.split(['/', '?']).next().unwrap_or("");
    TRANSLATE_HOSTS.contains(&host)
}

/// One request to a translation service (GET, or POST with a JSON body and an
/// optional Authorization header) for flashcards made from selected text.
/// DeepL sends no CORS headers, so the page can't call it itself. Only the
/// known translation hosts are allowed. A service error comes back as
/// "status: body" so the page can show why.
#[tauri::command]
pub async fn translate_fetch(url: String, body: Option<String>, auth: Option<String>) -> CmdResult<String> {
    if !translate_host_ok(&url) {
        return Err(CommandError { code: "invalid-path", detail: url });
    }
    tauri::async_runtime::spawn_blocking(move || {
        let req = ureq::request(if body.is_some() { "POST" } else { "GET" }, &url)
            .set("User-Agent", "Mozilla/5.0 (compatible; NoSidian)")
            .timeout(std::time::Duration::from_secs(15));
        let req = match &auth { Some(a) => req.set("Authorization", a), None => req };
        let res = match &body {
            Some(b) => req.set("Content-Type", "application/json").send_string(b),
            None => req.call(),
        };
        match res {
            Ok(r) => r.into_string().map_err(internal),
            Err(ureq::Error::Status(code, r)) => {
                let text = r.into_string().unwrap_or_default();
                Err(internal(format!("{code}: {}", text.chars().take(300).collect::<String>())))
            }
            Err(e) => Err(internal(e)),
        }
    })
    .await
    .map_err(internal)?
}

#[cfg(test)]
mod translate_tests {
    use super::translate_host_ok;
    #[test]
    fn only_translation_hosts() {
        assert!(translate_host_ok("https://translate.googleapis.com/translate_a/single?q=x"));
        assert!(translate_host_ok("https://api-free.deepl.com/v2/translate"));
        assert!(!translate_host_ok("http://api.deepl.com/v2/translate"));
        assert!(!translate_host_ok("https://api.deepl.com.evil.example/v2"));
        assert!(!translate_host_ok("https://evil.example/?h=translate.googleapis.com"));
    }
}

/// Write a generated image to the app's cache so the system share sheet can send it.
#[tauri::command]
pub fn share_temp_file(app: tauri::AppHandle, name: String, data: String) -> CmdResult<String> {
    use base64::Engine;
    use tauri::Manager;
    let bytes = base64::engine::general_purpose::STANDARD.decode(data.trim()).map_err(|_| CommandError { code: "invalid-path", detail: name.clone() })?;
    let safe: String = name.chars().map(|c| if c.is_alphanumeric() || c == '.' || c == '-' || c == '_' || c == ' ' { c } else { '_' }).collect();
    let dir = app.path().app_cache_dir().map_err(internal)?.join("share");
    std::fs::create_dir_all(&dir).map_err(internal)?;
    let path = dir.join(if safe.trim().is_empty() { "share.png".to_string() } else { safe });
    std::fs::write(&path, bytes).map_err(internal)?;
    Ok(path.to_string_lossy().into_owned())
}

/// Absolute filesystem path of a vault entry, for "copy location".
#[tauri::command]
pub fn entry_abs_path(state: State<'_, AppState>, path: String) -> CmdResult<String> {
    let root = active_root(&state)?;
    let target = if path.trim().is_empty() { root } else { notes::resolve(&root, &path)? };
    Ok(target.to_string_lossy().into_owned())
}

/// Radio playlists (.m3u, .pls) are small text files that list the real stream
/// address. The page cannot read them itself (most radio servers send no CORS
/// headers), so the app reads them and returns the first stream address.
#[tauri::command]
pub async fn stream_resolve(url: String) -> CmdResult<Option<String>> {
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err(CommandError { code: "invalid-path", detail: url });
    }
    tauri::async_runtime::spawn_blocking(move || {
        let mut text = String::new();
        use std::io::Read;
        ureq::get(&url)
            .timeout(std::time::Duration::from_secs(12))
            .call()
            .map_err(internal)?
            .into_reader()
            .take(64 * 1024)
            .read_to_string(&mut text)
            .map_err(internal)?;
        Ok(first_stream(&text))
    })
    .await
    .map_err(internal)?
}

/// The first http(s) address in an .m3u or .pls playlist.
fn first_stream(text: &str) -> Option<String> {
    text.lines()
        .map(|l| l.trim())
        .map(|l| match l.split_once('=') {
            // .pls: File1=http://...
            Some((k, v)) if k.to_ascii_lowercase().starts_with("file") => v.trim(),
            _ => l,
        })
        .find(|l| l.starts_with("http://") || l.starts_with("https://"))
        .map(str::to_string)
}

#[cfg(test)]
mod stream_tests {
    use super::first_stream;

    #[test]
    fn reads_m3u_and_pls() {
        assert_eq!(first_stream("#EXTM3U\n#EXTINF:-1,Faaz\nhttp://a.example:8000/live\n").as_deref(), Some("http://a.example:8000/live"));
        assert_eq!(first_stream("[playlist]\nNumberOfEntries=1\nFile1=https://b.example/s.mp3\n").as_deref(), Some("https://b.example/s.mp3"));
        assert_eq!(first_stream("nothing here"), None);
    }
}
