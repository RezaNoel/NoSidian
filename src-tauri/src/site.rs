//! Publishing the personal site built from the vault (the pages themselves
//! are made by the web code, `src/core/site/build.ts`). This side writes the
//! built files to where the site lives: a folder, a GitHub Pages repository,
//! an FTP/FTPS host or a WebDAV server.
//!
//! Each target remembers what it last received (path -> git blob id) in
//! `.nosidian/site/<target>.json`, so a publish only sends files that changed
//! and removes pages that are no longer published. Nothing else on the
//! target is touched.

// ureq::Error is large; it only lives for one request.
#![allow(clippy::result_large_err)]

use std::collections::{BTreeMap, BTreeSet};
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use nosidian_core::fsutil::write_json_atomic;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha1::{Digest, Sha1};
use tauri::{AppHandle, Manager, State};

use crate::commands::{active_root, internal, CmdResult, CommandError};
use crate::AppState;
use crate::github::{github_api, Api, GitHub};
use crate::sync::{read_or_default, with_retry};

/// One file of the built site: text made by the builder, or a vault file.
#[derive(Deserialize)]
pub struct SiteFileIn {
    path: String,
    text: Option<String>,
    source: Option<String>,
    /// Bytes as base64: files the app encrypted for a site with a password.
    data: Option<String>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct SiteTarget {
    /// "folder", "github", "ftp" or "webdav".
    kind: String,
    folder: String,
    pub(crate) repo: String,
    pub(crate) branch: String,
    domain: String,
    host: String,
    port: u16,
    user: String,
    dir: String,
    secure: bool,
    url: String,
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PublishReport {
    sent: usize,
    removed: usize,
    unchanged: usize,
    /// Where the site can be seen, when known.
    url: Option<String>,
    /// GitHub only: what the setup check found (and fixed) before sending.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    issues: Vec<crate::site_check::SiteIssue>,
    /// GitHub only: the Pages build started by this publish, when seen.
    #[serde(skip_serializing_if = "Option::is_none")]
    run: Option<crate::site_check::RunInfo>,
}

pub(crate) fn err(code: &'static str, detail: impl ToString) -> CommandError {
    CommandError { code, detail: detail.to_string() }
}

fn blob_sha(bytes: &[u8]) -> String {
    let mut h = Sha1::new();
    h.update(format!("blob {}\0", bytes.len()).as_bytes());
    h.update(bytes);
    h.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

/// A site path must stay inside the site: no absolute paths, no `..`.
fn safe_rel(p: &str) -> Option<String> {
    let p = p.replace('\\', "/");
    if p.is_empty() || p.starts_with('/') || p.contains(':') {
        return None;
    }
    let parts: Vec<&str> = p.split('/').collect();
    if parts.iter().any(|s| s.is_empty() || *s == "." || *s == "..") {
        return None;
    }
    Some(p)
}

struct Built {
    path: String,
    bytes: Vec<u8>,
    sha: String,
}

fn load_files(root: &Path, files: Vec<SiteFileIn>) -> CmdResult<Vec<Built>> {
    let mut out = Vec::with_capacity(files.len());
    let mut seen = BTreeSet::new();
    for f in files {
        let path = safe_rel(&f.path).ok_or_else(|| err("site-bad-path", &f.path))?;
        if !seen.insert(path.clone()) {
            continue;
        }
        let bytes = match (f.text, f.data, f.source) {
            (Some(t), _, _) => t.into_bytes(),
            (None, Some(d), _) => STANDARD.decode(d).map_err(|e| err("site-bad-path", e))?,
            (None, None, Some(src)) => {
                let rel = safe_rel(&src).ok_or_else(|| err("site-bad-path", &src))?;
                match std::fs::read(root.join(&rel)) {
                    Ok(b) => b,
                    // A file deleted since the build: leave it out.
                    Err(_) => continue,
                }
            }
            (None, None, None) => continue,
        };
        let sha = blob_sha(&bytes);
        out.push(Built { path, bytes, sha });
    }
    Ok(out)
}

fn manifest_path(root: &Path, key: &str) -> PathBuf {
    let mut h = Sha1::new();
    h.update(key.as_bytes());
    let id: String = h.finalize().iter().take(8).map(|b| format!("{b:02x}")).collect();
    root.join(".nosidian").join("site").join(format!("published-{id}.json"))
}

#[derive(Serialize, Deserialize, Default)]
struct Manifest {
    files: BTreeMap<String, String>,
}

/// What to send and what to remove, given the last manifest.
fn plan<'a>(built: &'a [Built], last: &Manifest) -> (Vec<&'a Built>, Vec<String>, usize) {
    let now: BTreeSet<&str> = built.iter().map(|b| b.path.as_str()).collect();
    let send: Vec<&Built> = built.iter().filter(|b| last.files.get(&b.path) != Some(&b.sha)).collect();
    let remove: Vec<String> = last.files.keys().filter(|p| !now.contains(p.as_str())).cloned().collect();
    let unchanged = built.len() - send.len();
    (send, remove, unchanged)
}

fn save_manifest(path: &Path, built: &[Built]) -> CmdResult<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(internal)?;
    }
    let m = Manifest { files: built.iter().map(|b| (b.path.clone(), b.sha.clone())).collect() };
    write_json_atomic(path, &m)?;
    Ok(())
}

// ---------- Folder ----------

fn publish_folder(root: &Path, t: &SiteTarget, built: &[Built]) -> CmdResult<PublishReport> {
    let dir = PathBuf::from(t.folder.trim());
    if t.folder.trim().is_empty() || !dir.is_absolute() {
        return Err(err("site-no-folder", "choose a folder"));
    }
    // Never write the site into the vault's own notes.
    if dir.starts_with(root) && !dir.starts_with(root.join(".nosidian")) && dir != root.join("_site") && !dir.starts_with(root.join("_site")) {
        return Err(err("site-folder-in-vault", "choose a folder outside the vault"));
    }
    std::fs::create_dir_all(&dir).map_err(internal)?;
    let mpath = manifest_path(root, &format!("folder:{}", dir.display()));
    let last: Manifest = read_or_default(&mpath);
    let (send, remove, unchanged) = plan(built, &last);
    for b in &send {
        let p = dir.join(&b.path);
        if let Some(parent) = p.parent() {
            std::fs::create_dir_all(parent).map_err(internal)?;
        }
        std::fs::write(&p, &b.bytes).map_err(internal)?;
    }
    for r in &remove {
        let p = dir.join(r);
        let _ = std::fs::remove_file(&p);
        // Drop folders left empty.
        let mut parent = p.parent();
        while let Some(d) = parent {
            if d == dir || std::fs::remove_dir(d).is_err() {
                break;
            }
            parent = d.parent();
        }
    }
    save_manifest(&mpath, built)?;
    let url = dir.join("index.html").to_string_lossy().to_string();
    Ok(PublishReport { sent: send.len(), removed: remove.len(), unchanged, url: Some(url), ..Default::default() })
}

// ---------- GitHub Pages ----------

pub(crate) fn gh_err(e: ureq::Error) -> CommandError {
    match e {
        ureq::Error::Status(401, _) => err("sync-signed-out", "GitHub sign-in expired"),
        ureq::Error::Status(code, r) => {
            let body = r.into_string().unwrap_or_default();
            err("site-github-failed", format!("{code} {}", body.chars().take(240).collect::<String>()))
        }
        ureq::Error::Transport(t) => err("sync-offline", t),
    }
}

pub(crate) fn gh(api: &Api, method: &str, path: &str, body: Option<&Value>) -> Result<Value, ureq::Error> {
    let resp = with_retry(|| match body {
        Some(b) => api.req(method, path).send_json(b.clone()),
        None => api.req(method, path).call(),
    })?;
    Ok(resp.into_json::<Value>().unwrap_or(Value::Null))
}

fn publish_github(app: &AppHandle, ghs: &GitHub, t: &SiteTarget, built: &[Built]) -> CmdResult<PublishReport> {
    let (api, me, full, branch) = github_target(app, ghs, t)?;
    let login = me.get("login").and_then(|x| x.as_str()).unwrap_or("").to_string();
    let name = t.repo.trim().trim_matches('/');

    // Look at the repository's Pages and Actions setup first, and put right
    // what can be put right, so the build GitHub runs after the push is not
    // left waiting.
    let mut issues = crate::site_check::check(&api, &me, &full, &branch, true);
    if issues.iter().any(|i| i.code == "private-free") {
        return Err(err("site-private-free", full));
    }

    // The repository: made public on first publish (Pages on a free account needs that).
    let repo = match gh(&api, "GET", &format!("/repos/{full}"), None) {
        Ok(v) => v,
        Err(ureq::Error::Status(404, _)) => {
            let repo_name = full.split('/').nth(1).unwrap_or(name);
            let req = json!({ "name": repo_name, "private": false, "auto_init": true, "description": "Personal site published with NoSidian", "has_issues": false, "has_wiki": false, "has_projects": false });
            gh(&api, "POST", "/user/repos", Some(&req)).map_err(gh_err)?
        }
        Err(e) => return Err(gh_err(e)),
    };
    let default_branch = repo.get("default_branch").and_then(|x| x.as_str()).unwrap_or("main").to_string();

    // Current state of the branch, if it exists.
    let head = match gh(&api, "GET", &format!("/repos/{full}/git/ref/heads/{branch}"), None) {
        Ok(r) => r.pointer("/object/sha").and_then(|x| x.as_str()).map(str::to_string),
        Err(ureq::Error::Status(404, _)) | Err(ureq::Error::Status(409, _)) => None,
        Err(e) => return Err(gh_err(e)),
    };
    let mut remote: BTreeMap<String, String> = BTreeMap::new();
    if let Some(h) = &head {
        let c = gh(&api, "GET", &format!("/repos/{full}/git/commits/{h}"), None).map_err(gh_err)?;
        let tree = c.pointer("/tree/sha").and_then(|x| x.as_str()).unwrap_or("");
        let tr = gh(&api, "GET", &format!("/repos/{full}/git/trees/{tree}?recursive=1"), None).map_err(gh_err)?;
        for e in tr.get("tree").and_then(|x| x.as_array()).into_iter().flatten() {
            if e.get("type").and_then(|x| x.as_str()) == Some("blob") {
                let p = e.get("path").and_then(|x| x.as_str()).unwrap_or("").to_string();
                let s = e.get("sha").and_then(|x| x.as_str()).unwrap_or("").to_string();
                remote.insert(p, s);
            }
        }
    } else {
        // An empty repository has no git database yet: give it a first file.
        let probe = gh(&api, "GET", &format!("/repos/{full}/git/ref/heads/{default_branch}"), None);
        if matches!(probe, Err(ureq::Error::Status(409, _)) | Err(ureq::Error::Status(404, _))) {
            let req = json!({ "message": "Start site", "content": STANDARD.encode(b""), "branch": default_branch });
            gh(&api, "PUT", &format!("/repos/{full}/contents/.nojekyll"), Some(&req)).map_err(gh_err)?;
        }
    }

    // The whole site as one tree: unchanged files point at the blob GitHub
    // already has, so only new content travels; anything not listed is gone.
    let have: BTreeSet<&str> = remote.values().map(String::as_str).collect();
    let mut entries: Vec<Value> = Vec::with_capacity(built.len());
    let (mut sent, mut unchanged) = (0usize, 0usize);
    for b in built {
        if have.contains(b.sha.as_str()) {
            unchanged += 1;
            entries.push(json!({ "path": b.path, "mode": "100644", "type": "blob", "sha": b.sha }));
            continue;
        }
        sent += 1;
        match std::str::from_utf8(&b.bytes) {
            Ok(text) if b.bytes.len() < 512 * 1024 => entries.push(json!({ "path": b.path, "mode": "100644", "type": "blob", "content": text })),
            _ => {
                let v = gh(&api, "POST", &format!("/repos/{full}/git/blobs"), Some(&json!({ "content": STANDARD.encode(&b.bytes), "encoding": "base64" }))).map_err(gh_err)?;
                let sha = v.get("sha").and_then(|x| x.as_str()).unwrap_or(&b.sha).to_string();
                entries.push(json!({ "path": b.path, "mode": "100644", "type": "blob", "sha": sha }));
            }
        }
    }
    let now: BTreeSet<&str> = built.iter().map(|b| b.path.as_str()).collect();
    let removed = remote.keys().filter(|p| !now.contains(p.as_str())).count();

    if sent == 0 && removed == 0 && head.is_some() {
        let run = crate::site_check::latest_run(&api, &full);
        return Ok(PublishReport { sent, removed, unchanged, url: pages_url(&api, &full, &login, t), issues, run });
    }
    // Large sites: send the tree in parts, each building on the last.
    let mut tree_sha: Option<String> = None;
    let mut batch: Vec<Value> = Vec::new();
    let mut size = 0usize;
    let total = entries.len();
    for (i, e) in entries.into_iter().enumerate() {
        size += e.get("content").and_then(|c| c.as_str()).map_or(80, str::len);
        batch.push(e);
        if size > 6 * 1024 * 1024 || i + 1 == total {
            let mut req = json!({ "tree": std::mem::take(&mut batch) });
            if let Some(base) = &tree_sha {
                req["base_tree"] = json!(base);
            }
            let v = gh(&api, "POST", &format!("/repos/{full}/git/trees"), Some(&req)).map_err(gh_err)?;
            tree_sha = v.get("sha").and_then(|x| x.as_str()).map(str::to_string);
            size = 0;
        }
    }
    let tree_sha = tree_sha.ok_or_else(|| err("site-empty", "nothing to publish"))?;
    let mut commit = json!({ "message": "Publish site from NoSidian", "tree": tree_sha });
    if let Some(h) = &head {
        commit["parents"] = json!([h]);
    }
    let c = gh(&api, "POST", &format!("/repos/{full}/git/commits"), Some(&commit)).map_err(gh_err)?;
    let csha = c.get("sha").and_then(|x| x.as_str()).unwrap_or("").to_string();
    if head.is_some() {
        gh(&api, "PATCH", &format!("/repos/{full}/git/refs/heads/{branch}"), Some(&json!({ "sha": csha, "force": true }))).map_err(gh_err)?;
    } else {
        gh(&api, "POST", &format!("/repos/{full}/git/refs"), Some(&json!({ "ref": format!("refs/heads/{branch}"), "sha": csha }))).map_err(gh_err)?;
    }

    // Turn on Pages for the branch (or point it there), with the custom domain.
    let source = json!({ "build_type": "legacy", "source": { "branch": branch, "path": "/" } });
    match gh(&api, "POST", &format!("/repos/{full}/pages"), Some(&source)) {
        Ok(_) => {}
        Err(ureq::Error::Status(409, _)) | Err(ureq::Error::Status(422, _)) => {
            let _ = gh(&api, "PUT", &format!("/repos/{full}/pages"), Some(&source));
        }
        Err(e) => return Err(gh_err(e)),
    }
    let domain = t.domain.trim().trim_start_matches("https://").trim_start_matches("http://").trim_end_matches('/');
    let _ = gh(&api, "PUT", &format!("/repos/{full}/pages"), Some(&json!({ "cname": if domain.is_empty() { Value::Null } else { json!(domain) } })));
    // GitHub starts the build a moment after the push; give it a few seconds
    // so the app can show whether it is running or stuck in the queue.
    let run = crate::site_check::wait_for_run(&api, &full, &csha);
    crate::site_check::note_run(&mut issues, run.as_ref());
    Ok(PublishReport { sent, removed, unchanged, url: pages_url(&api, &full, &login, t), issues, run })
}

/// The signed-in account, the `owner/name` repository and the branch for a GitHub target.
pub(crate) fn github_target(app: &AppHandle, ghs: &GitHub, t: &SiteTarget) -> CmdResult<(Api, Value, String, String)> {
    let (api, me) = github_api(app, ghs)?;
    let login = me.get("login").and_then(|x| x.as_str()).unwrap_or("").to_string();
    let name = t.repo.trim().trim_matches('/');
    if name.is_empty() {
        return Err(err("site-no-repo", "choose a repository name"));
    }
    let full = if name.contains('/') { name.to_string() } else { format!("{login}/{name}") };
    let branch = if t.branch.trim().is_empty() { "gh-pages".to_string() } else { t.branch.trim().to_string() };
    Ok((api, me, full, branch))
}

fn pages_url(api: &Api, full: &str, login: &str, t: &SiteTarget) -> Option<String> {
    if let Ok(p) = gh(api, "GET", &format!("/repos/{full}/pages"), None) {
        if let Some(u) = p.get("html_url").and_then(|x| x.as_str()) {
            return Some(u.to_string());
        }
    }
    let domain = t.domain.trim();
    if !domain.is_empty() {
        return Some(format!("https://{}/", domain.trim_start_matches("https://").trim_end_matches('/')));
    }
    let repo = full.split('/').nth(1).unwrap_or("");
    let user = login.to_ascii_lowercase();
    Some(if repo.eq_ignore_ascii_case(&format!("{user}.github.io")) { format!("https://{user}.github.io/") } else { format!("https://{user}.github.io/{repo}/") })
}

// ---------- FTP / FTPS ----------

fn ftp_err(e: suppaftp::FtpError) -> CommandError {
    let s = e.to_string();
    if s.contains("530") {
        err("site-login-failed", s)
    } else {
        err("site-ftp-failed", s)
    }
}

fn publish_ftp(root: &Path, t: &SiteTarget, password: &str, built: &[Built]) -> CmdResult<PublishReport> {
    use suppaftp::types::FileType;
    use suppaftp::{RustlsConnector, RustlsFtpStream};
    let host = t.host.trim().trim_start_matches("ftp://").trim_start_matches("ftps://").trim_end_matches('/');
    if host.is_empty() {
        return Err(err("site-no-host", "enter the FTP host"));
    }
    let port = if t.port == 0 { 21 } else { t.port };
    let addr = format!("{host}:{port}");
    let sock = std::net::ToSocketAddrs::to_socket_addrs(&addr).map_err(|e| err("sync-offline", e))?.next().ok_or_else(|| err("sync-offline", "host not found"))?;
    let mut ftp = RustlsFtpStream::connect_timeout(sock, Duration::from_secs(20)).map_err(ftp_err)?;
    if t.secure {
        let roots = suppaftp::rustls::RootCertStore::from_iter(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
        let config = suppaftp::rustls::ClientConfig::builder().with_root_certificates(roots).with_no_client_auth();
        ftp = ftp.into_secure(RustlsConnector::from(Arc::new(config)), host).map_err(ftp_err)?;
    }
    ftp.login(t.user.trim(), password).map_err(ftp_err)?;
    ftp.transfer_type(FileType::Binary).map_err(ftp_err)?;
    let base = t.dir.trim().trim_end_matches('/').to_string();
    let mpath = manifest_path(root, &format!("ftp:{}@{addr}{base}", t.user.trim()));
    let last: Manifest = read_or_default(&mpath);
    let (send, remove, unchanged) = plan(built, &last);
    let mut made: BTreeSet<String> = BTreeSet::new();
    let full = |p: &str| if base.is_empty() { p.to_string() } else { format!("{base}/{p}") };
    if !base.is_empty() {
        let mut acc = String::new();
        for part in base.split('/') {
            if part.is_empty() {
                acc.push('/');
                continue;
            }
            if !acc.is_empty() && !acc.ends_with('/') {
                acc.push('/');
            }
            acc.push_str(part);
            let _ = ftp.mkdir(&acc);
        }
    }
    for b in &send {
        let parts: Vec<&str> = b.path.split('/').collect();
        for i in 1..parts.len() {
            let d = parts[..i].join("/");
            if made.insert(d.clone()) {
                // Fails harmlessly when the folder is already there.
                let _ = ftp.mkdir(full(&d));
            }
        }
        ftp.put_file(full(&b.path), &mut Cursor::new(&b.bytes)).map_err(ftp_err)?;
    }
    for r in &remove {
        let _ = ftp.rm(full(r));
    }
    let _ = ftp.quit();
    save_manifest(&mpath, built)?;
    Ok(PublishReport { sent: send.len(), removed: remove.len(), unchanged, url: None, ..Default::default() })
}

// ---------- WebDAV ----------

fn enc_path(p: &str) -> String {
    p.split('/')
        .map(|s| {
            s.bytes()
                .map(|b| if b.is_ascii_alphanumeric() || b"-._~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") })
                .collect::<String>()
        })
        .collect::<Vec<_>>()
        .join("/")
}

fn publish_webdav(root: &Path, t: &SiteTarget, password: &str, built: &[Built]) -> CmdResult<PublishReport> {
    let url = t.url.trim();
    if !url.starts_with("http") {
        return Err(err("site-no-host", "enter the WebDAV address"));
    }
    let base = format!("{}/{}", url.trim_end_matches('/'), enc_path(t.dir.trim().trim_matches('/'))).trim_end_matches('/').to_string() + "/";
    let auth = format!("Basic {}", STANDARD.encode(format!("{}:{}", t.user.trim(), password)));
    let req = |m: &str, u: &str| ureq::request(m, u).timeout(Duration::from_secs(120)).set("Authorization", &auth);
    let dav_err = |e: ureq::Error| match e {
        ureq::Error::Status(401, _) => err("site-login-failed", "401"),
        ureq::Error::Status(code, _) => err("site-webdav-failed", code),
        ureq::Error::Transport(t) => err("sync-offline", t),
    };
    let mkcol = |u: &str| match req("MKCOL", u).call() {
        Ok(_) | Err(ureq::Error::Status(405, _)) | Err(ureq::Error::Status(301, _)) => Ok(()),
        Err(e) => Err(dav_err(e)),
    };
    // The site folder and its parents.
    {
        let rest = t.dir.trim().trim_matches('/');
        let mut acc = url.trim_end_matches('/').to_string();
        for part in rest.split('/').filter(|s| !s.is_empty()) {
            acc = format!("{acc}/{}", enc_path(part));
            mkcol(&format!("{acc}/"))?;
        }
    }
    let mpath = manifest_path(root, &format!("webdav:{}@{base}", t.user.trim()));
    let last: Manifest = read_or_default(&mpath);
    let (send, remove, unchanged) = plan(built, &last);
    let mut made: BTreeSet<String> = BTreeSet::new();
    for b in &send {
        let parts: Vec<&str> = b.path.split('/').collect();
        for i in 1..parts.len() {
            let d = parts[..i].join("/");
            if made.insert(d.clone()) {
                mkcol(&format!("{base}{}/", enc_path(&d)))?;
            }
        }
        with_retry(|| req("PUT", &format!("{base}{}", enc_path(&b.path))).send_bytes(&b.bytes)).map_err(dav_err)?;
    }
    for r in &remove {
        let _ = req("DELETE", &format!("{base}{}", enc_path(r))).call();
    }
    save_manifest(&mpath, built)?;
    Ok(PublishReport { sent: send.len(), removed: remove.len(), unchanged, url: None, ..Default::default() })
}

// ---------- Command ----------

/// Every file under a vault folder, for the site's "own files" folder.
#[tauri::command(async)]
pub fn site_files(state: State<'_, AppState>, folder: String) -> CmdResult<Vec<String>> {
    let root = active_root(&state)?;
    Ok(nosidian_core::files::files_under(&root, folder.trim().trim_matches('/'))?)
}

/// Send the built site to its target. `password` is used for this run only
/// (FTP and WebDAV) and never stored.
#[tauri::command(async)]
pub fn site_publish(app: AppHandle, state: State<'_, AppState>, target: SiteTarget, files: Vec<SiteFileIn>, password: Option<String>) -> CmdResult<PublishReport> {
    let root = active_root(&state)?;
    let built = load_files(&root, files)?;
    if built.is_empty() {
        return Err(err("site-empty", "nothing to publish"));
    }
    let pw = password.unwrap_or_default();
    match target.kind.as_str() {
        "folder" => publish_folder(&root, &target, &built),
        "github" => publish_github(&app, &app.state::<GitHub>(), &target, &built),
        "ftp" => publish_ftp(&root, &target, &pw, &built),
        "webdav" => publish_webdav(&root, &target, &pw, &built),
        other => Err(err("site-bad-target", other)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn b(path: &str, body: &str) -> Built {
        Built { path: path.into(), bytes: body.as_bytes().to_vec(), sha: blob_sha(body.as_bytes()) }
    }

    #[test]
    fn rejects_paths_outside_the_site() {
        assert_eq!(safe_rel("a/b.html").as_deref(), Some("a/b.html"));
        assert!(safe_rel("../x").is_none());
        assert!(safe_rel("/etc/passwd").is_none());
        assert!(safe_rel("C:/x").is_none());
        assert!(safe_rel("a//b").is_none());
    }

    #[test]
    fn plans_only_changes() {
        let built = vec![b("index.html", "one"), b("a/index.html", "two")];
        let mut last = Manifest::default();
        last.files.insert("index.html".into(), blob_sha(b"one"));
        last.files.insert("old/index.html".into(), "x".into());
        let (send, remove, unchanged) = plan(&built, &last);
        assert_eq!(send.iter().map(|x| x.path.as_str()).collect::<Vec<_>>(), vec!["a/index.html"]);
        assert_eq!(remove, vec!["old/index.html".to_string()]);
        assert_eq!(unchanged, 1);
    }

    #[test]
    fn encodes_dav_paths() {
        assert_eq!(enc_path("یادداشت/a b.html"), "%DB%8C%D8%A7%D8%AF%D8%AF%D8%A7%D8%B4%D8%AA/a%20b.html");
    }

    #[test]
    fn folder_publish_writes_and_removes() {
        let vault = std::env::temp_dir().join(format!("nos-site-{}", std::process::id()));
        let out = std::env::temp_dir().join(format!("nos-site-out-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&vault);
        let _ = std::fs::remove_dir_all(&out);
        std::fs::create_dir_all(&vault).unwrap();
        let t = SiteTarget { kind: "folder".into(), folder: out.to_string_lossy().into(), ..Default::default() };
        let r = publish_folder(&vault, &t, &[b("index.html", "1"), b("x/index.html", "2")]).unwrap();
        assert_eq!(r.sent, 2);
        let r = publish_folder(&vault, &t, &[b("index.html", "1")]).unwrap();
        assert_eq!((r.sent, r.removed, r.unchanged), (0, 1, 1));
        assert!(!out.join("x").exists());
        let inside = SiteTarget { folder: vault.join("notes").to_string_lossy().into(), ..t };
        assert!(publish_folder(&vault, &inside, &[b("index.html", "1")]).is_err());
        let _ = std::fs::remove_dir_all(&vault);
        let _ = std::fs::remove_dir_all(&out);
    }
}
