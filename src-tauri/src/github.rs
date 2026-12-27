//! GitHub as a sync service: each vault is one private repository in the
//! person's own account (`nosidian-<vault>`, topic `nosidian-vault`), and each
//! sync run that changed something becomes one commit.
//!
//! Sign-in uses GitHub's device flow, so the person only opens github.com,
//! types an eight-letter code and presses Authorize. No secret is needed: the
//! OAuth App client id is compiled in from `NOSIDIAN_GITHUB_CLIENT_ID` and
//! the token is kept in the app config folder (`auth/github.json`).
//!
//! Text files travel inside the tree request (one request for many notes);
//! other files are sent as blobs first. GitHub limits how many "content
//! creating" requests an account may make per minute, so this keeps a first
//! upload of a big vault from being throttled.

// ureq::Error is large; it only lives for one request.
#![allow(clippy::result_large_err)]

use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use nosidian_core::fsutil::write_json_atomic;
use nosidian_core::sync::{Remote, RemoteError, RemoteFile};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha1::{Digest, Sha1};
use tauri::{AppHandle, Manager, State};

use crate::commands::{internal, CmdResult, CommandError};
use crate::sync::{parse_rfc3339, read_or_default, status_error, transport, vault_name, with_retry, RemoteVault, SyncConfig};

const CLIENT_ID: Option<&str> = option_env!("NOSIDIAN_GITHUB_CLIENT_ID");
const API: &str = "https://api.github.com";
const DEVICE_CODE_URL: &str = "https://github.com/login/device/code";
const TOKEN_URL: &str = "https://github.com/login/oauth/access_token";
/// Private repositories need the `repo` scope for OAuth Apps.
const SCOPE: &str = "repo";
const TOPIC: &str = "nosidian-vault";
/// Marks the repository as a NoSidian vault and gives an empty repository its
/// first commit. Starts with a dot, so it never syncs into the vault.
const MARKER: &str = ".nosidian-vault";
/// Inline text per tree request, to keep each request a sane size.
const TREE_BATCH_BYTES: usize = 8 * 1024 * 1024;

#[derive(Serialize, Deserialize, Clone, Default)]
struct Account {
    token: String,
    login: String,
    /// Set when the OAuth App gives expiring tokens (eight hours): the
    /// refresh token gets a new pair without asking the person again.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    refresh: String,
    /// Unix seconds when `token` stops working; 0 when it does not expire.
    #[serde(default, skip_serializing_if = "is_zero")]
    expires_at: u64,
}

fn is_zero(n: &u64) -> bool {
    *n == 0
}

fn now_secs() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

/// Access token, refresh token and expiry from a token answer.
fn token_answer(v: &Value) -> Option<(String, String, u64)> {
    let token = v.get("access_token").and_then(|x| x.as_str()).filter(|t| !t.is_empty())?.to_string();
    let refresh = v.get("refresh_token").and_then(|x| x.as_str()).unwrap_or("").to_string();
    let expires_at = v.get("expires_in").and_then(|x| x.as_u64()).filter(|n| *n > 0).map_or(0, |n| now_secs() + n);
    Some((token, refresh, expires_at))
}

/// Refresh this long before the token runs out, so a publish or sync that
/// starts just before is not cut off half way.
const REFRESH_MARGIN_SECS: u64 = 15 * 60;

struct Pending {
    device_code: String,
    interval: u64,
    expires: Instant,
}

#[derive(Default)]
pub struct GitHub {
    account: Mutex<Option<Account>>,
    loaded: AtomicBool,
    pending: Mutex<Option<Pending>>,
    cancel: AtomicBool,
}

#[derive(Serialize)]
pub struct GitHubStatus {
    configured: bool,
    connected: bool,
    login: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceCode {
    user_code: String,
    verification_uri: String,
    expires_in: u64,
}

fn err(code: &'static str, detail: impl ToString) -> CommandError {
    CommandError { code, detail: detail.to_string() }
}

fn auth_file(app: &AppHandle) -> CmdResult<PathBuf> {
    Ok(app.path().app_config_dir().map_err(internal)?.join("auth").join("github.json"))
}

fn load(app: &AppHandle, gh: &GitHub) {
    if gh.loaded.swap(true, Ordering::SeqCst) {
        return;
    }
    if let Ok(path) = auth_file(app) {
        let a: Account = read_or_default(&path);
        if !a.token.is_empty() {
            if let Ok(mut slot) = gh.account.lock() {
                *slot = Some(a);
            }
        }
    }
}

fn save(app: &AppHandle, account: Option<&Account>) -> CmdResult<()> {
    let path = auth_file(app)?;
    match account {
        Some(a) => {
            if let Some(dir) = path.parent() {
                std::fs::create_dir_all(dir).map_err(internal)?;
            }
            write_json_atomic(&path, a)?;
        }
        None => {
            let _ = std::fs::remove_file(&path);
        }
    }
    Ok(())
}

/// The signed-in token, renewed first when it is about to run out.
pub(crate) fn github_token(app: &AppHandle, gh: &GitHub) -> Option<String> {
    load(app, gh);
    let mut slot = gh.account.lock().ok()?;
    let a = slot.as_mut()?;
    if a.expires_at != 0 && now_secs() + REFRESH_MARGIN_SECS >= a.expires_at && !a.refresh.is_empty() {
        // A failed refresh here is not final (offline, say): keep the old
        // token and let the request say what is wrong.
        let _ = refresh_locked(app, a);
    }
    Some(a.token.clone())
}

/// What a refresh came to.
enum Renew {
    Done,
    /// GitHub no longer accepts the sign-in: a new one is needed.
    Gone,
    /// Could not ask (offline, GitHub down): try again later.
    Later,
}

/// Swap the refresh token for a new pair and save it. The account lock is
/// held by the caller, so two requests never use the same (single use)
/// refresh token.
fn refresh_locked(app: &AppHandle, a: &mut Account) -> Renew {
    let Some(client) = CLIENT_ID.filter(|c| !c.is_empty()) else { return Renew::Later };
    if a.refresh.is_empty() {
        return Renew::Gone;
    }
    // Device flow tokens refresh without the client secret.
    let v = match form_post(TOKEN_URL, &[("client_id", client), ("grant_type", "refresh_token"), ("refresh_token", &a.refresh)]) {
        Ok(v) => v,
        Err(_) => return Renew::Later,
    };
    match token_answer(&v) {
        Some((token, refresh, expires_at)) => {
            a.token = token;
            if !refresh.is_empty() {
                a.refresh = refresh;
            }
            a.expires_at = expires_at;
            let _ = save(app, Some(a));
            Renew::Done
        }
        None => match v.get("error").and_then(|x| x.as_str()).unwrap_or("") {
            "bad_refresh_token" | "unauthorized_client" | "incorrect_client_credentials" => Renew::Gone,
            _ => Renew::Later,
        },
    }
}

/// Forget the sign-in, so the app shows "signed out" instead of a sign-in
/// GitHub no longer takes.
fn forget(app: &AppHandle, gh: &GitHub) {
    if let Ok(mut slot) = gh.account.lock() {
        *slot = None;
    }
    let _ = save(app, None);
}

/// A working API client and the signed-in user. When GitHub turns the token
/// down (it ran out, or was replaced), the token is renewed once and the
/// request tried again; if that cannot work, the sign-in is forgotten and
/// `sync-signed-out` returned, so the app asks to sign in for real.
pub(crate) fn github_api(app: &AppHandle, gh: &GitHub) -> CmdResult<(Api, Value)> {
    let signed_out = || err("sync-signed-out", "sign in to GitHub first");
    let token = github_token(app, gh).ok_or_else(signed_out)?;
    let user = |t: &str| Api { token: t.to_string() }.req("GET", "/user").call();
    let e = match user(&token) {
        Ok(r) => return Ok((Api { token }, r.into_json::<Value>().unwrap_or(Value::Null))),
        Err(e) => e,
    };
    match e {
        ureq::Error::Status(401, _) => {}
        ureq::Error::Status(code, r) => {
            let body = r.into_string().unwrap_or_default();
            return Err(err("site-github-failed", format!("{code} {}", body.chars().take(240).collect::<String>())));
        }
        ureq::Error::Transport(t) => return Err(err("sync-offline", t)),
    }
    // Turned down: renew, unless another request already did.
    let renewed = {
        let mut slot = gh.account.lock().map_err(internal)?;
        match slot.as_mut() {
            None => None,
            Some(a) if a.token != token => Some(a.token.clone()),
            Some(a) => match refresh_locked(app, a) {
                Renew::Done => Some(a.token.clone()),
                Renew::Later => return Err(err("sync-offline", "could not renew the GitHub sign-in")),
                Renew::Gone => None,
            },
        }
    };
    if let Some(t) = renewed {
        match user(&t) {
            Ok(r) => return Ok((Api { token: t }, r.into_json::<Value>().unwrap_or(Value::Null))),
            Err(ureq::Error::Status(401, _)) => {}
            Err(ureq::Error::Transport(e)) => return Err(err("sync-offline", e)),
            Err(ureq::Error::Status(code, _)) => return Err(err("site-github-failed", code)),
        }
    }
    forget(app, gh);
    Err(signed_out())
}

fn status(app: &AppHandle, gh: &GitHub) -> GitHubStatus {
    load(app, gh);
    let login = gh.account.lock().ok().and_then(|a| a.as_ref().map(|a| a.login.clone()));
    GitHubStatus { configured: CLIENT_ID.is_some_and(|c| !c.is_empty()), connected: login.is_some(), login }
}

fn form_post(url: &str, form: &[(&str, &str)]) -> CmdResult<Value> {
    let resp = ureq::post(url)
        .timeout(Duration::from_secs(20))
        .set("Accept", "application/json")
        .set("User-Agent", "NoSidian")
        .send_form(form)
        .map_err(|e| match e {
            ureq::Error::Transport(t) => err("github-offline", t),
            ureq::Error::Status(code, _) => err("github-failed", code),
        })?;
    resp.into_json::<Value>().map_err(|e| err("github-failed", e))
}

// ---------- Commands ----------

#[tauri::command]
pub fn github_status(app: AppHandle, gh: State<'_, GitHub>) -> GitHubStatus {
    status(&app, &gh)
}

/// Step one of sign-in: get the code the person types on github.com/login/device.
#[tauri::command(async)]
pub fn github_start(gh: State<'_, GitHub>) -> CmdResult<DeviceCode> {
    let client = CLIENT_ID.filter(|c| !c.is_empty()).ok_or_else(|| err("github-not-configured", "no client id in this build"))?;
    let v = form_post(DEVICE_CODE_URL, &[("client_id", client), ("scope", SCOPE)])?;
    let s = |k: &str| v.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string();
    let n = |k: &str, d: u64| v.get(k).and_then(|x| x.as_u64()).unwrap_or(d);
    if s("device_code").is_empty() {
        return Err(err("github-failed", s("error_description")));
    }
    *gh.pending.lock().map_err(internal)? = Some(Pending { device_code: s("device_code"), interval: n("interval", 5).max(1), expires: Instant::now() + Duration::from_secs(n("expires_in", 900)) });
    gh.cancel.store(false, Ordering::SeqCst);
    Ok(DeviceCode { user_code: s("user_code"), verification_uri: s("verification_uri"), expires_in: n("expires_in", 900) })
}

/// Step two: wait until the person pressed Authorize on GitHub (or gave up).
#[tauri::command(async)]
pub fn github_wait(app: AppHandle, gh: State<'_, GitHub>) -> CmdResult<GitHubStatus> {
    let client = CLIENT_ID.filter(|c| !c.is_empty()).ok_or_else(|| err("github-not-configured", "no client id in this build"))?;
    let (code, mut interval, expires) = {
        let p = gh.pending.lock().map_err(internal)?;
        let p = p.as_ref().ok_or_else(|| err("github-failed", "no sign-in is waiting"))?;
        (p.device_code.clone(), p.interval, p.expires)
    };
    let token = loop {
        // Sleep in small steps so Cancel answers quickly.
        let until = Instant::now() + Duration::from_secs(interval);
        while Instant::now() < until {
            if gh.cancel.swap(false, Ordering::SeqCst) {
                *gh.pending.lock().map_err(internal)? = None;
                return Err(err("github-denied", "cancelled"));
            }
            std::thread::sleep(Duration::from_millis(250));
        }
        if Instant::now() > expires {
            return Err(err("github-expired", "code expired"));
        }
        let v = match form_post(TOKEN_URL, &[("client_id", client), ("device_code", &code), ("grant_type", "urn:ietf:params:oauth:grant-type:device_code")]) {
            Ok(v) => v,
            // A dropped connection while waiting: keep waiting.
            Err(e) if e.code == "github-offline" => continue,
            Err(e) => return Err(e),
        };
        if let Some(t) = token_answer(&v) {
            break t;
        }
        match v.get("error").and_then(|x| x.as_str()).unwrap_or("") {
            "authorization_pending" => {}
            "slow_down" => interval = v.get("interval").and_then(|x| x.as_u64()).unwrap_or(interval + 5),
            "expired_token" => return Err(err("github-expired", "code expired")),
            "access_denied" => return Err(err("github-denied", "denied")),
            other => return Err(err("github-failed", other)),
        }
    };
    *gh.pending.lock().map_err(internal)? = None;
    let (token, refresh, expires_at) = token;
    let api = Api { token: token.clone() };
    let login = api.json("GET", "/user", None).ok().and_then(|u| u.get("login").and_then(|x| x.as_str()).map(str::to_string)).unwrap_or_default();
    let account = Account { token, login, refresh, expires_at };
    save(&app, Some(&account))?;
    *gh.account.lock().map_err(internal)? = Some(account);
    gh.loaded.store(true, Ordering::SeqCst);
    Ok(status(&app, &gh))
}

#[tauri::command]
pub fn github_cancel(gh: State<'_, GitHub>) {
    gh.cancel.store(true, Ordering::SeqCst);
}

/// Forget the token on this device. (Revoking an OAuth App token needs the
/// client secret, which the app does not have; the person can revoke it in
/// GitHub's settings, Applications.)
#[tauri::command]
pub fn github_disconnect(app: AppHandle, gh: State<'_, GitHub>) -> CmdResult<GitHubStatus> {
    load(&app, &gh);
    *gh.account.lock().map_err(internal)? = None;
    save(&app, None)?;
    Ok(status(&app, &gh))
}

// ---------- REST ----------

pub(crate) struct Api {
    pub(crate) token: String,
}

impl Api {
    pub(crate) fn req(&self, method: &str, path: &str) -> ureq::Request {
        let url = if path.starts_with("https://") { path.to_string() } else { format!("{API}{path}") };
        ureq::request(method, &url)
            .timeout(Duration::from_secs(120))
            .set("Authorization", &format!("Bearer {}", self.token))
            .set("Accept", "application/vnd.github+json")
            .set("X-GitHub-Api-Version", "2022-11-28")
            .set("User-Agent", "NoSidian")
    }

    fn send(&self, method: &str, path: &str, body: Option<&Value>) -> Result<ureq::Response, RemoteError> {
        with_retry(|| match body {
            Some(b) => self.req(method, path).send_json(b.clone()),
            None => self.req(method, path).call(),
        })
        .map_err(gh_error)
    }

    fn json(&self, method: &str, path: &str, body: Option<&Value>) -> Result<Value, RemoteError> {
        self.send(method, path, body)?.into_json().map_err(|e| RemoteError::new("offline", e))
    }
}

/// GitHub answers 403 both for "token lost access" and for rate limits.
fn gh_error(e: ureq::Error) -> RemoteError {
    match e {
        ureq::Error::Status(403, r) => {
            let body = r.into_string().unwrap_or_default();
            if body.contains("rate limit") {
                RemoteError::new("failed", "GitHub rate limit, try again later")
            } else {
                RemoteError::new("signed-out", format!("403 {}", body.chars().take(200).collect::<String>()))
            }
        }
        ureq::Error::Status(code, r) if code != 401 && code != 404 => {
            let body = r.into_string().unwrap_or_default();
            if code == 422 && body.contains("Update is not a fast forward") {
                return RemoteError::new("failed", "another device synced at the same time; it will be sent on the next run");
            }
            status_error(code, &body)
        }
        other => transport(other),
    }
}

/// Repository name from the vault name. Letters outside ASCII (a Persian
/// vault name, say) are dropped; the real name goes in the description.
fn repo_slug(vault: &str) -> String {
    let mut s = String::new();
    for c in vault.chars() {
        if c.is_ascii_alphanumeric() || c == '.' || c == '_' {
            s.push(c.to_ascii_lowercase());
        } else if !s.ends_with('-') {
            s.push('-');
        }
    }
    let s = s.trim_matches(|c| c == '-' || c == '.').chars().take(60).collect::<String>();
    if s.is_empty() {
        "nosidian-vault".into()
    } else {
        format!("nosidian-{s}")
    }
}

/// Git's id for a file's content, so a file's revision is known without
/// asking GitHub.
fn blob_sha(bytes: &[u8]) -> String {
    let mut h = Sha1::new();
    h.update(format!("blob {}\0", bytes.len()).as_bytes());
    h.update(bytes);
    h.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

/// NoSidian vault repositories in the signed-in account, for "use the vault
/// from another device".
pub(crate) fn list_vaults(app: &AppHandle, gh: &GitHub) -> CmdResult<Vec<RemoteVault>> {
    let (api, _) = github_api(app, gh)?;
    let mut out = Vec::new();
    for page in 1..=5 {
        let list = api.json("GET", &format!("/user/repos?affiliation=owner,collaborator,organization_member&per_page=100&sort=updated&page={page}"), None).map_err(crate::sync::from_remote)?;
        let Some(items) = list.as_array() else { break };
        for r in items {
            let has_topic = r.get("topics").and_then(|t| t.as_array()).is_some_and(|t| t.iter().any(|x| x.as_str() == Some(TOPIC)));
            if !has_topic {
                continue;
            }
            let full = r.get("full_name").and_then(|x| x.as_str()).unwrap_or("").to_string();
            let name = r.get("name").and_then(|x| x.as_str()).unwrap_or("").to_string();
            let desc = r.get("description").and_then(|x| x.as_str()).unwrap_or("");
            let day = r.get("created_at").and_then(|x| x.as_str()).and_then(|d| d.get(..10)).unwrap_or("");
            let detail = match desc.strip_prefix("NoSidian vault: ") {
                Some(rest) if !day.is_empty() => format!("{rest} · {day}"),
                Some(rest) => rest.to_string(),
                None => day.to_string(),
            };
            out.push(RemoteVault { id: full, name, detail });
        }
        if items.len() < 100 {
            break;
        }
    }
    Ok(out)
}

// ---------- A vault for several people ----------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Member {
    login: String,
    /// "owner", "member" or "invited".
    role: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultChange {
    login: String,
    message: String,
    at: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sharing {
    repo: String,
    /// The signed-in person may invite others.
    can_invite: bool,
    members: Vec<Member>,
    activity: Vec<VaultChange>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Invitation {
    id: u64,
    repo: String,
    from: String,
}

fn text(v: &Value, at: &str) -> String {
    v.pointer(at).and_then(|x| x.as_str()).unwrap_or("").to_string()
}

/// "owner/name" as GitHub allows it, so nothing else can end up in the address.
fn safe_repo(repo: &str) -> CmdResult<&str> {
    let part = |p: &str| !p.is_empty() && !p.starts_with('.') && p.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'));
    match repo.split_once('/') {
        Some((a, b)) if part(a) && part(b) => Ok(repo),
        _ => Err(CommandError { code: "github-failed", detail: repo.into() }),
    }
}

fn safe_login(login: &str) -> CmdResult<&str> {
    let l = login.trim().trim_start_matches('@');
    if !l.is_empty() && l.len() <= 39 && l.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
        Ok(l)
    } else {
        Err(CommandError { code: "github-no-person", detail: login.into() })
    }
}

/// Who can open the shared vault, and what they last sent.
#[tauri::command(async)]
pub fn github_sharing(app: AppHandle, gh: State<'_, GitHub>, repo: String) -> CmdResult<Sharing> {
    let repo = safe_repo(&repo)?;
    let (api, _) = github_api(&app, &gh)?;
    let info = api.json("GET", &format!("/repos/{repo}"), None).map_err(crate::sync::from_remote)?;
    let owner = text(&info, "/owner/login");
    let can_invite = info.pointer("/permissions/admin").and_then(|x| x.as_bool()).unwrap_or(false);
    let list = |path: &str| api.json("GET", path, None).ok().and_then(|v| v.as_array().cloned()).unwrap_or_default();
    let mut members = vec![Member { login: owner.clone(), role: "owner" }];
    for m in list(&format!("/repos/{repo}/collaborators?per_page=100")) {
        let login = text(&m, "/login");
        if login != owner && !login.is_empty() {
            members.push(Member { login, role: "member" });
        }
    }
    if can_invite {
        members.extend(list(&format!("/repos/{repo}/invitations?per_page=100")).iter().map(|m| Member { login: text(m, "/invitee/login"), role: "invited" }));
    }
    let activity = list(&format!("/repos/{repo}/commits?per_page=20"))
        .iter()
        .map(|c| VaultChange {
            login: Some(text(c, "/author/login")).filter(|l| !l.is_empty()).unwrap_or_else(|| text(c, "/commit/author/name")),
            message: text(c, "/commit/message").lines().next().unwrap_or("").to_string(),
            at: parse_rfc3339(&text(c, "/commit/author/date")),
        })
        .collect();
    Ok(Sharing { repo: repo.to_string(), can_invite, members, activity })
}

#[tauri::command(async)]
pub fn github_invite(app: AppHandle, gh: State<'_, GitHub>, repo: String, login: String) -> CmdResult<()> {
    let (repo, login) = (safe_repo(&repo)?, safe_login(&login)?);
    let (api, _) = github_api(&app, &gh)?;
    match api.send("PUT", &format!("/repos/{repo}/collaborators/{login}"), Some(&json!({ "permission": "push" }))) {
        Ok(_) => Ok(()),
        Err(e) if e.code == "missing" || e.detail.starts_with("422") => Err(CommandError { code: "github-no-person", detail: login.into() }),
        Err(e) => Err(crate::sync::from_remote(e)),
    }
}

/// Take a person's access away, or take an invitation back.
#[tauri::command(async)]
pub fn github_uninvite(app: AppHandle, gh: State<'_, GitHub>, repo: String, login: String) -> CmdResult<()> {
    let (repo, login) = (safe_repo(&repo)?, safe_login(&login)?);
    let (api, _) = github_api(&app, &gh)?;
    let waiting = api.json("GET", &format!("/repos/{repo}/invitations?per_page=100"), None).map_err(crate::sync::from_remote)?;
    let id = waiting.as_array().into_iter().flatten().find(|i| text(i, "/invitee/login").eq_ignore_ascii_case(login)).and_then(|i| i.get("id")?.as_u64());
    let path = match id {
        Some(id) => format!("/repos/{repo}/invitations/{id}"),
        None => format!("/repos/{repo}/collaborators/{login}"),
    };
    api.send("DELETE", &path, None).map(|_| ()).map_err(crate::sync::from_remote)
}

/// Vaults that others shared with the signed-in person and wait for a yes.
#[tauri::command(async)]
pub fn github_invitations(app: AppHandle, gh: State<'_, GitHub>) -> CmdResult<Vec<Invitation>> {
    let (api, _) = github_api(&app, &gh)?;
    let v = api.json("GET", "/user/repository_invitations?per_page=100", None).map_err(crate::sync::from_remote)?;
    Ok(v.as_array()
        .into_iter()
        .flatten()
        .filter(|i| text(i, "/repository/name").starts_with("nosidian-"))
        .filter_map(|i| Some(Invitation { id: i.get("id")?.as_u64()?, repo: text(i, "/repository/full_name"), from: text(i, "/inviter/login") }))
        .collect())
}

#[tauri::command(async)]
pub fn github_answer(app: AppHandle, gh: State<'_, GitHub>, id: u64, accept: bool) -> CmdResult<()> {
    let (api, _) = github_api(&app, &gh)?;
    api.send(if accept { "PATCH" } else { "DELETE" }, &format!("/user/repository_invitations/{id}"), None).map(|_| ()).map_err(crate::sync::from_remote)
}

// ---------- Sync remote ----------

enum Change {
    /// Text content, sent inline in the tree request.
    Text(String, String),
    /// Blob already on GitHub.
    Blob(String, String),
    Delete(String),
}

pub(crate) struct GitHubRemote {
    api: Api,
    repo: String,
    branch: String,
    head: String,
    head_tree: String,
    head_ms: u64,
    device: String,
    changes: Vec<Change>,
}

impl GitHubRemote {
    /// Find the linked repository, or make a new private one. Returns whether
    /// it had to be made again (it was deleted on GitHub): the caller then
    /// forgets the last sync state, so nothing local is moved to the trash.
    pub(crate) fn open(app: &AppHandle, gh: &GitHub, config: &mut SyncConfig, root: &Path, device: &str) -> Result<(Self, bool), RemoteError> {
        let (api, _) = github_api(app, gh).map_err(|e| match e.code {
            "sync-offline" => RemoteError::new("offline", e.detail),
            "sync-signed-out" => RemoteError::new("signed-out", e.detail),
            _ => RemoteError::new("failed", e.detail),
        })?;
        let existing = match config.github_repo.as_deref() {
            Some(full) => match api.json("GET", &format!("/repos/{full}"), None) {
                Ok(v) => Some(v),
                Err(e) if e.code == "missing" => None,
                Err(e) => return Err(e),
            },
            None => None,
        };
        let reset = config.github_repo.is_some() && existing.is_none();
        let repo = match existing {
            Some(v) => v,
            None => {
                let v = create_repo(&api, &vault_name(root), device)?;
                config.github_repo = v.get("full_name").and_then(|x| x.as_str()).map(str::to_string);
                v
            }
        };
        let full = repo.get("full_name").and_then(|x| x.as_str()).unwrap_or("").to_string();
        let branch = repo.get("default_branch").and_then(|x| x.as_str()).unwrap_or("main").to_string();
        let mut remote = GitHubRemote { api, repo: full, branch, head: String::new(), head_tree: String::new(), head_ms: 0, device: device.to_string(), changes: Vec::new() };
        if !remote.read_head()? {
            // An empty repository (made by hand, or its first commit failed).
            remote.write_marker(&vault_name(root))?;
            if !remote.read_head()? {
                return Err(RemoteError::new("failed", "the repository has no branch"));
            }
        }
        Ok((remote, reset))
    }

    /// Latest commit of the branch; false when the repository is empty.
    fn read_head(&mut self) -> Result<bool, RemoteError> {
        let r = match self.api.json("GET", &format!("/repos/{}/git/ref/heads/{}", self.repo, self.branch), None) {
            Ok(r) => r,
            Err(e) if e.code == "missing" || e.detail.starts_with("409") => return Ok(false),
            Err(e) => return Err(e),
        };
        self.head = r.pointer("/object/sha").and_then(|x| x.as_str()).unwrap_or("").to_string();
        let c = self.api.json("GET", &format!("/repos/{}/git/commits/{}", self.repo, self.head), None)?;
        self.head_tree = c.pointer("/tree/sha").and_then(|x| x.as_str()).unwrap_or("").to_string();
        self.head_ms = c.pointer("/committer/date").and_then(|x| x.as_str()).map(parse_rfc3339).unwrap_or(0);
        Ok(!self.head.is_empty())
    }

    fn write_marker(&self, vault: &str) -> Result<(), RemoteError> {
        let body = format!("{{\n  \"app\": \"NoSidian\",\n  \"vault\": {},\n  \"device\": {}\n}}\n", json!(vault), json!(self.device));
        let req = json!({ "message": "Start NoSidian vault", "content": STANDARD.encode(body), "branch": self.branch });
        self.api.json("PUT", &format!("/repos/{}/contents/{MARKER}", self.repo), Some(&req)).map(|_| ())
    }

    fn file(&self, path: &str, sha: String, size: u64) -> RemoteFile {
        RemoteFile { path: path.to_string(), rev: sha.clone(), md5: None, size, modified_ms: self.head_ms, id: sha }
    }
}

fn create_repo(api: &Api, vault: &str, device: &str) -> Result<Value, RemoteError> {
    let base = repo_slug(vault);
    let description = format!("NoSidian vault: {vault} ({device})");
    for n in 1..=20 {
        let name = if n == 1 { base.clone() } else { format!("{base}-{n}") };
        let req = json!({ "name": name, "private": true, "description": description, "has_issues": false, "has_wiki": false, "has_projects": false, "auto_init": false });
        match api.json("POST", "/user/repos", Some(&req)) {
            Ok(v) => {
                let full = v.get("full_name").and_then(|x| x.as_str()).unwrap_or("").to_string();
                let _ = api.json("PUT", &format!("/repos/{full}/topics"), Some(&json!({ "names": [TOPIC] })));
                return Ok(v);
            }
            // 422: the name is taken in this account.
            Err(e) if e.detail.starts_with("422") => continue,
            Err(e) => return Err(e),
        }
    }
    Err(RemoteError::new("failed", "could not find a free repository name"))
}

impl Remote for GitHubRemote {
    fn list(&mut self) -> Result<Vec<RemoteFile>, RemoteError> {
        let t = self.api.json("GET", &format!("/repos/{}/git/trees/{}?recursive=1", self.repo, self.head_tree), None)?;
        if t.get("truncated").and_then(|x| x.as_bool()) == Some(true) {
            return Err(RemoteError::new("failed", "the repository has too many files for GitHub to list"));
        }
        let mut out = Vec::new();
        for e in t.get("tree").and_then(|x| x.as_array()).into_iter().flatten() {
            let s = |k: &str| e.get(k).and_then(|x| x.as_str()).unwrap_or("");
            // Plain files only: no folders, links or submodules.
            if s("type") != "blob" || s("mode") == "120000" {
                continue;
            }
            out.push(self.file(s("path"), s("sha").to_string(), e.get("size").and_then(|x| x.as_u64()).unwrap_or(0)));
        }
        Ok(out)
    }

    fn download(&mut self, file: &RemoteFile) -> Result<Vec<u8>, RemoteError> {
        let resp = with_retry(|| self.api.req("GET", &format!("/repos/{}/git/blobs/{}", self.repo, file.id)).set("Accept", "application/vnd.github.raw+json").call()).map_err(gh_error)?;
        let mut bytes = Vec::with_capacity(file.size as usize);
        resp.into_reader().read_to_end(&mut bytes).map_err(|e| RemoteError::new("offline", e))?;
        if blob_sha(&bytes) != file.id {
            return Err(RemoteError::new("failed", "download was cut short"));
        }
        Ok(bytes)
    }

    fn upload(&mut self, path: &str, bytes: &[u8], _existing: Option<&RemoteFile>) -> Result<RemoteFile, RemoteError> {
        let sha = blob_sha(bytes);
        match std::str::from_utf8(bytes) {
            Ok(text) => self.changes.push(Change::Text(path.to_string(), text.to_string())),
            Err(_) => {
                let req = json!({ "content": STANDARD.encode(bytes), "encoding": "base64" });
                let v = self.api.json("POST", &format!("/repos/{}/git/blobs", self.repo), Some(&req))?;
                let got = v.get("sha").and_then(|x| x.as_str()).unwrap_or("");
                if got != sha {
                    return Err(RemoteError::new("failed", "GitHub stored a different file"));
                }
                self.changes.push(Change::Blob(path.to_string(), sha.clone()));
            }
        }
        Ok(self.file(path, sha, bytes.len() as u64))
    }

    fn remove(&mut self, file: &RemoteFile) -> Result<(), RemoteError> {
        self.changes.push(Change::Delete(file.path.clone()));
        Ok(())
    }

    /// One commit for the whole run.
    fn finish(&mut self) -> Result<(), RemoteError> {
        if self.changes.is_empty() {
            return Ok(());
        }
        let (mut sent, mut removed) = (0usize, 0usize);
        let mut tree = self.head_tree.clone();
        let mut batch: Vec<Value> = Vec::new();
        let mut batch_bytes = 0usize;
        let changes = std::mem::take(&mut self.changes);
        let last = changes.len() - 1;
        for (i, c) in changes.into_iter().enumerate() {
            let entry = match c {
                Change::Text(path, text) => {
                    sent += 1;
                    batch_bytes += text.len();
                    json!({ "path": path, "mode": "100644", "type": "blob", "content": text })
                }
                Change::Blob(path, sha) => {
                    sent += 1;
                    json!({ "path": path, "mode": "100644", "type": "blob", "sha": sha })
                }
                Change::Delete(path) => {
                    removed += 1;
                    json!({ "path": path, "mode": "100644", "type": "blob", "sha": Value::Null })
                }
            };
            batch.push(entry);
            if batch_bytes >= TREE_BATCH_BYTES || i == last {
                let req = json!({ "base_tree": tree, "tree": batch });
                let v = self.api.json("POST", &format!("/repos/{}/git/trees", self.repo), Some(&req))?;
                tree = v.get("sha").and_then(|x| x.as_str()).unwrap_or("").to_string();
                batch = Vec::new();
                batch_bytes = 0;
            }
        }
        if tree.is_empty() || tree == self.head_tree {
            return Ok(());
        }
        let message = match (sent, removed) {
            (s, 0) => format!("Sync from {}: {s} updated", self.device),
            (0, r) => format!("Sync from {}: {r} removed", self.device),
            (s, r) => format!("Sync from {}: {s} updated, {r} removed", self.device),
        };
        let c = self.api.json("POST", &format!("/repos/{}/git/commits", self.repo), Some(&json!({ "message": message, "tree": tree, "parents": [self.head] })))?;
        let sha = c.get("sha").and_then(|x| x.as_str()).unwrap_or("").to_string();
        self.api.json("PATCH", &format!("/repos/{}/git/refs/heads/{}", self.repo, self.branch), Some(&json!({ "sha": sha, "force": false })))?;
        self.head = sha;
        self.head_tree = tree;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_for_addresses() {
        assert!(safe_repo("reza/nosidian-notes").is_ok());
        assert!(safe_repo("reza/../x").is_err() && safe_repo("reza").is_err() && safe_repo("a/b?x=1").is_err());
        assert_eq!(safe_login(" @reza-n ").unwrap(), "reza-n");
        assert!(safe_login("a/b").is_err() && safe_login("").is_err());
    }

    #[test]
    fn slugs() {
        assert_eq!(repo_slug("My Notes"), "nosidian-my-notes");
        assert_eq!(repo_slug("یادداشت‌ها"), "nosidian-vault");
        assert_eq!(repo_slug("Work (2026)"), "nosidian-work-2026");
    }

    #[test]
    fn reads_expiring_and_lasting_tokens() {
        let (t, r, at) = token_answer(&json!({ "access_token": "a", "refresh_token": "r", "expires_in": 28800 })).unwrap();
        assert_eq!((t.as_str(), r.as_str()), ("a", "r"));
        assert!(at >= now_secs() + 28_000);
        assert_eq!(token_answer(&json!({ "access_token": "a" })).unwrap().2, 0);
        assert!(token_answer(&json!({ "error": "authorization_pending" })).is_none());
        // Files saved before refresh tokens still load.
        let a: Account = serde_json::from_str(r#"{"token":"t","login":"me"}"#).unwrap();
        assert_eq!((a.refresh.as_str(), a.expires_at), ("", 0));
    }

    #[test]
    fn git_blob_ids() {
        // `git hash-object` of "hello\n".
        assert_eq!(blob_sha(b"hello\n"), "ce013625030ba8dba906f756967f9e9ca394464a");
        assert_eq!(blob_sha(b""), "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391");
    }
}
