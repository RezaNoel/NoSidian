//! Two-way vault sync, independent of the cloud service.
//!
//! A [`Remote`] (Google Drive, WebDAV, a test double) lists, downloads,
//! uploads and removes files by vault-relative path. [`sync`] compares three
//! things for every path: the local file, the remote file and what both looked
//! like at the end of the last sync ([`SyncState`]). From that it decides:
//!
//! * changed on one side only: copy it to the other side;
//! * deleted on one side and untouched on the other: delete it there too
//!   (locally into `.nosidian/trash/`, remotely into the service's own bin);
//! * edited on one side, deleted on the other: the edit wins;
//! * changed on both sides: notes keep the local text and the other version
//!   is saved next to it as `Name (conflict <date> <device>).md`, which then
//!   syncs too, so nothing is lost. App data files in `.nosidian/` take the
//!   newer version and keep the older one in `.nosidian/sync/conflicts/`.
//!
//! The state stores each file's hash, size and modification time, so files
//! that did not change are not read again. Offline is not an error state of
//! the vault: local edits are found on the next run by comparing with the
//! state.

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use md5::{Digest, Md5};
use serde::{Deserialize, Serialize};

use crate::VAULT_DATA_DIR;

/// A file on the remote side.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RemoteFile {
    /// Vault-relative path with `/` separators.
    pub path: String,
    /// Changes whenever the content changes (Drive md5 or version, WebDAV ETag).
    pub rev: String,
    /// MD5 of the content when the service reports it, to skip downloads.
    pub md5: Option<String>,
    pub size: u64,
    pub modified_ms: u64,
    /// Service-specific handle (Drive file id, WebDAV href).
    pub id: String,
}

/// Why a remote call failed. `offline` and `signed-out` stop the run; other
/// codes are recorded for the file and the run continues.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RemoteError {
    pub code: &'static str,
    pub detail: String,
}

impl RemoteError {
    pub fn new(code: &'static str, detail: impl ToString) -> Self {
        RemoteError { code, detail: detail.to_string() }
    }
    fn stops_run(&self) -> bool {
        matches!(self.code, "offline" | "signed-out" | "quota" | "not-configured")
    }
}

pub trait Remote {
    fn list(&mut self) -> Result<Vec<RemoteFile>, RemoteError>;
    fn download(&mut self, file: &RemoteFile) -> Result<Vec<u8>, RemoteError>;
    /// Create `path`, or replace `existing` with new content.
    fn upload(&mut self, path: &str, bytes: &[u8], existing: Option<&RemoteFile>) -> Result<RemoteFile, RemoteError>;
    fn remove(&mut self, file: &RemoteFile) -> Result<(), RemoteError>;
    /// Called once after every change was sent. Services that collect the
    /// changes into one batch (GitHub: one commit per run) apply it here.
    fn finish(&mut self) -> Result<(), RemoteError> {
        Ok(())
    }
}

/// What a path looked like on both sides after it was last in sync.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BaseEntry {
    pub hash: String,
    pub rev: String,
    /// Local size and modification time, to reuse `hash` without reading.
    pub size: u64,
    pub mtime_ms: u64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct SyncState {
    #[serde(default)]
    pub files: BTreeMap<String, BaseEntry>,
    #[serde(default)]
    pub last_sync_ms: u64,
}

#[derive(Debug, Clone)]
pub struct SyncOptions {
    /// Added to conflict copies, e.g. "2026-11-28 2040 Android".
    pub conflict_label: String,
    /// Larger files are skipped (and listed in the report).
    pub max_bytes: u64,
    /// Run even when it would delete many files (after the person confirmed).
    pub allow_mass_delete: bool,
    pub now_ms: u64,
    /// Set from another thread to stop the run after the file in hand. Files
    /// already handled stay recorded, so the next run picks up the rest.
    pub cancel: Option<std::sync::Arc<std::sync::atomic::AtomicBool>>,
}

impl SyncOptions {
    fn cancelled(&self) -> bool {
        self.cancel.as_ref().map(|c| c.load(std::sync::atomic::Ordering::SeqCst)).unwrap_or(false)
    }
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncReport {
    pub uploaded: u32,
    pub downloaded: u32,
    pub removed_local: u32,
    pub removed_remote: u32,
    /// Paths of conflict copies that were made.
    pub conflicts: Vec<String>,
    /// Local paths whose content changed on disk (the UI reloads them).
    pub changed: Vec<String>,
    pub skipped: Vec<String>,
    pub errors: Vec<String>,
    /// The person stopped the run before every file was handled.
    pub cancelled: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SyncError {
    Remote(RemoteError),
    /// The run would delete `count` files; ask before doing it.
    MassDelete { count: usize },
    Io(String),
}

impl From<RemoteError> for SyncError {
    fn from(e: RemoteError) -> Self {
        SyncError::Remote(e)
    }
}

impl SyncError {
    pub fn code(&self) -> String {
        match self {
            SyncError::Remote(e) => format!("sync-{}", e.code),
            SyncError::MassDelete { .. } => "sync-mass-delete".into(),
            SyncError::Io(_) => "sync-io".into(),
        }
    }
    pub fn detail(&self) -> String {
        match self {
            SyncError::Remote(e) => e.detail.clone(),
            SyncError::MassDelete { count } => count.to_string(),
            SyncError::Io(d) => d.clone(),
        }
    }
}

// ---------- Which files sync ----------

const SKIP_NAMES: &[&str] = &["node_modules", "Thumbs.db", "desktop.ini", "$RECYCLE.BIN"];
/// Per-device files inside `.nosidian/`.
const LOCAL_ONLY_DOCS: &[&str] = &["vault.json", "workspace.json"];

/// True for vault-relative paths that travel between devices: every visible
/// file, the app data documents `.nosidian/<name>.json` and `.nosidian/assets/`.
/// Never history, trash, sync state, open tabs, dot folders or temp files.
pub fn is_synced_path(rel: &str) -> bool {
    if rel.is_empty() || rel.starts_with('/') || rel.contains('\\') || rel.contains('\0') {
        return false;
    }
    let parts: Vec<&str> = rel.split('/').collect();
    if parts.iter().any(|p| p.is_empty() || *p == "." || *p == "..") {
        return false;
    }
    let name = parts[parts.len() - 1];
    if name.ends_with('~') || name.ends_with(".tmp") || name.ends_with(".part") || name.starts_with("~$") {
        return false;
    }
    if parts.iter().any(|p| SKIP_NAMES.contains(p)) {
        return false;
    }
    if parts[0] == VAULT_DATA_DIR {
        return match parts.len() {
            2 => name.ends_with(".json") && !name.starts_with('.') && !LOCAL_ONLY_DOCS.contains(&name),
            n if n >= 3 => parts[1] == "assets" && !parts[2..].iter().any(|p| p.starts_with('.')),
            _ => false,
        };
    }
    !parts.iter().any(|p| p.starts_with('.'))
}

/// App data document: whole-file "newer wins" instead of conflict copies.
fn is_app_doc(rel: &str) -> bool {
    rel.starts_with(".nosidian/") && rel.matches('/').count() == 1
}

/// Absolute path for a synced relative path; refuses anything that could leave
/// the vault or that Windows cannot store.
pub fn local_path(root: &Path, rel: &str) -> Option<PathBuf> {
    if !is_synced_path(rel) {
        return None;
    }
    for part in rel.split('/') {
        if part.ends_with(' ') || part.ends_with('.') || part.chars().any(|c| matches!(c, '<' | '>' | ':' | '"' | '|' | '?' | '*') || c.is_control()) {
            return None;
        }
    }
    Some(root.join(rel))
}

// ---------- Local side ----------

#[derive(Debug, Clone)]
struct LocalFile {
    size: u64,
    mtime_ms: u64,
}

fn mtime_ms(meta: &fs::Metadata) -> u64 {
    meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn scan_local(root: &Path) -> Result<BTreeMap<String, LocalFile>, SyncError> {
    let mut out = BTreeMap::new();
    let mut stack = vec![(root.to_path_buf(), String::new())];
    while let Some((dir, prefix)) = stack.pop() {
        let entries = match fs::read_dir(&dir) {
            Ok(e) => e,
            Err(e) if prefix.is_empty() => return Err(SyncError::Io(format!("{}: {e}", dir.display()))),
            Err(_) => continue,
        };
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            let rel = if prefix.is_empty() { name.clone() } else { format!("{prefix}/{name}") };
            let Ok(ft) = entry.file_type() else { continue };
            if ft.is_symlink() {
                continue;
            }
            if ft.is_dir() {
                // Descend only where something can sync.
                let probe = format!("{rel}/x.json");
                let assets = format!("{rel}/assets/x");
                if is_synced_path(&probe) || is_synced_path(&assets) || rel == format!("{VAULT_DATA_DIR}/assets") {
                    stack.push((entry.path(), rel));
                }
            } else if ft.is_file() && is_synced_path(&rel) {
                if let Ok(meta) = entry.metadata() {
                    out.insert(rel, LocalFile { size: meta.len(), mtime_ms: mtime_ms(&meta) });
                }
            }
        }
    }
    Ok(out)
}

pub fn md5_hex(bytes: &[u8]) -> String {
    let d = Md5::digest(bytes);
    d.iter().map(|b| format!("{b:02x}")).collect()
}

fn write_local(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp = path.with_file_name(format!(".{}.sync.tmp", path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()));
    fs::write(&tmp, bytes)?;
    fs::rename(&tmp, path).inspect_err(|_| {
        let _ = fs::remove_file(&tmp);
    })
}

/// Move a file into `.nosidian/trash/<now>/` (never a hard delete).
fn trash_local(root: &Path, rel: &str, now_ms: u64) -> std::io::Result<()> {
    let src = root.join(rel);
    let dest = root.join(VAULT_DATA_DIR).join("trash").join(format!("sync-{now_ms}")).join(rel);
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::rename(&src, &dest)
}

fn conflict_name(rel: &str, label: &str, taken: &dyn Fn(&str) -> bool) -> String {
    let (dir, name) = match rel.rsplit_once('/') {
        Some((d, n)) => (format!("{d}/"), n),
        None => (String::new(), rel),
    };
    let (stem, ext) = match name.rsplit_once('.') {
        Some((s, e)) if !s.is_empty() => (s, format!(".{e}")),
        _ => (name, String::new()),
    };
    let label: String = label.chars().map(|c| if matches!(c, '<' | '>' | ':' | '"' | '|' | '?' | '*' | '/' | '\\') { '-' } else { c }).collect();
    let mut n = 1;
    loop {
        let suffix = if n == 1 { String::new() } else { format!(" {n}") };
        let candidate = format!("{dir}{stem} (conflict {}{suffix}){ext}", label.trim());
        if !taken(&candidate) {
            return candidate;
        }
        n += 1;
    }
}

// ---------- The run ----------

#[derive(Debug, Clone, PartialEq, Eq)]
enum Plan {
    /// Same content on both sides; remember it.
    Record,
    Upload,
    Download,
    /// Changed on both sides (or never synced): fetch and compare.
    Compare,
    RemoveLocal,
    RemoveRemote,
    Forget,
}

struct Ctx<'a> {
    root: &'a Path,
    opts: &'a SyncOptions,
    report: SyncReport,
    local: BTreeMap<String, LocalFile>,
    remote: BTreeMap<String, RemoteFile>,
}

impl Ctx<'_> {
    fn local_hash(&self, rel: &str, base: Option<&BaseEntry>) -> std::io::Result<Option<String>> {
        let Some(l) = self.local.get(rel) else { return Ok(None) };
        if let Some(b) = base {
            if b.size == l.size && b.mtime_ms == l.mtime_ms && l.mtime_ms != 0 {
                return Ok(Some(b.hash.clone()));
            }
        }
        Ok(Some(md5_hex(&fs::read(self.root.join(rel))?)))
    }

    fn record(&self, state: &mut SyncState, rel: &str, hash: String, remote: &RemoteFile) {
        let path = self.root.join(rel);
        let (size, mtime) = fs::metadata(&path).map(|m| (m.len(), mtime_ms(&m))).unwrap_or((0, 0));
        state.files.insert(rel.to_string(), BaseEntry { hash, rev: remote.rev.clone(), size, mtime_ms: mtime });
    }
}

/// Where a sync run is, for a progress bar.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncProgress {
    /// "scan" (reading this device), "list" (reading the cloud), "files"
    /// (sending and fetching) or "finish" (the cloud applies the batch).
    pub stage: &'static str,
    /// Files handled so far and in all, during "files".
    pub done: usize,
    pub total: usize,
    /// The file being handled, during "files".
    pub path: String,
}

impl SyncProgress {
    fn stage(stage: &'static str) -> Self {
        Self { stage, done: 0, total: 0, path: String::new() }
    }
}

/// Sync the vault at `root` with `remote`. `state` is updated as files are
/// handled, so the caller should save it even when this returns an error.
pub fn sync(root: &Path, remote: &mut dyn Remote, state: &mut SyncState, opts: &SyncOptions) -> Result<SyncReport, SyncError> {
    sync_with_progress(root, remote, state, opts, &mut |_| {})
}

/// [`sync`], telling `progress` how far it got.
pub fn sync_with_progress(
    root: &Path,
    remote: &mut dyn Remote,
    state: &mut SyncState,
    opts: &SyncOptions,
    progress: &mut dyn FnMut(SyncProgress),
) -> Result<SyncReport, SyncError> {
    progress(SyncProgress::stage("scan"));
    let local = scan_local(root)?;
    if opts.cancelled() {
        return Ok(SyncReport { cancelled: true, ..SyncReport::default() });
    }
    progress(SyncProgress::stage("list"));
    let remote_list = remote.list()?;
    if opts.cancelled() {
        return Ok(SyncReport { cancelled: true, ..SyncReport::default() });
    }
    let mut remote_map = BTreeMap::new();
    for f in remote_list {
        if is_synced_path(&f.path) {
            remote_map.insert(f.path.clone(), f);
        }
    }
    let mut ctx = Ctx { root, opts, report: SyncReport::default(), local, remote: remote_map };

    let paths: BTreeSet<String> = ctx.local.keys().chain(ctx.remote.keys()).chain(state.files.keys()).cloned().collect();

    // Plan everything first, so a run that would delete a lot can be stopped.
    let mut plans: Vec<(String, Plan, Option<String>)> = Vec::new();
    for rel in &paths {
        let base = state.files.get(rel);
        let lhash = match ctx.local_hash(rel, base) {
            Ok(h) => h,
            Err(e) => {
                ctx.report.errors.push(format!("{rel}: {e}"));
                continue;
            }
        };
        let r = ctx.remote.get(rel);
        let plan = match (&lhash, r) {
            (Some(h), Some(r)) => {
                if r.md5.as_deref() == Some(h.as_str()) {
                    if base.map(|b| &b.hash == h && b.rev == r.rev).unwrap_or(false) {
                        continue;
                    }
                    Plan::Record
                } else {
                    let l_changed = !matches!(base, Some(b) if &b.hash == h);
                    let r_changed = !matches!(base, Some(b) if b.rev == r.rev);
                    match (l_changed, r_changed) {
                        (false, false) => continue,
                        (true, false) => Plan::Upload,
                        (false, true) => Plan::Download,
                        (true, true) => Plan::Compare,
                    }
                }
            }
            (Some(h), None) => match base {
                Some(b) if &b.hash == h => Plan::RemoveLocal,
                _ => Plan::Upload,
            },
            (None, Some(r)) => match base {
                Some(b) if b.rev == r.rev => Plan::RemoveRemote,
                _ => Plan::Download,
            },
            (None, None) => Plan::Forget,
        };
        plans.push((rel.clone(), plan, lhash));
    }

    let removals = plans.iter().filter(|(_, p, _)| matches!(p, Plan::RemoveLocal | Plan::RemoveRemote)).count();
    if !opts.allow_mass_delete && removals > 10 && removals * 2 > state.files.len().max(1) {
        return Err(SyncError::MassDelete { count: removals });
    }

    // What the remote side looked like before this run, to undo the record
    // of remote writes when the service fails to apply its batch.
    let before = state.files.clone();
    let mut remote_writes: Vec<String> = Vec::new();
    let total = plans.len();
    for (i, (rel, plan, lhash)) in plans.into_iter().enumerate() {
        if opts.cancelled() {
            ctx.report.cancelled = true;
            break;
        }
        progress(SyncProgress { stage: "files", done: i, total, path: rel.clone() });
        let (writes, copies) = (ctx.report.uploaded + ctx.report.removed_remote, ctx.report.conflicts.len());
        let result = run_one(&mut ctx, state, remote, &rel, plan, lhash);
        if ctx.report.uploaded + ctx.report.removed_remote != writes || ctx.report.conflicts.len() != copies {
            remote_writes.push(rel.clone());
            remote_writes.extend(ctx.report.conflicts[copies..].iter().cloned());
        }
        match result {
            Ok(()) => {}
            Err(SyncError::Remote(e)) if !e.stops_run() => ctx.report.errors.push(format!("{rel}: {}", e.detail)),
            Err(SyncError::Io(d)) => ctx.report.errors.push(format!("{rel}: {d}")),
            Err(e) => return Err(e),
        }
    }
    progress(SyncProgress { stage: "finish", done: total, total, path: String::new() });
    if let Err(e) = remote.finish() {
        for rel in remote_writes {
            match before.get(&rel) {
                Some(b) => state.files.insert(rel, b.clone()),
                None => state.files.remove(&rel),
            };
        }
        ctx.report.uploaded = 0;
        ctx.report.removed_remote = 0;
        // Files already written here still have to be reloaded, so only a
        // run that changed nothing on this device reports a plain failure.
        if e.stops_run() && ctx.report.changed.is_empty() {
            return Err(SyncError::Remote(e));
        }
        ctx.report.errors.push(e.detail);
    }
    state.last_sync_ms = opts.now_ms;
    Ok(ctx.report)
}

fn io(e: std::io::Error) -> SyncError {
    SyncError::Io(e.to_string())
}

fn too_big(ctx: &mut Ctx, rel: &str, size: u64) -> bool {
    if size > ctx.opts.max_bytes {
        ctx.report.skipped.push(rel.to_string());
        return true;
    }
    false
}

fn upload(ctx: &mut Ctx, state: &mut SyncState, remote: &mut dyn Remote, rel: &str) -> Result<(), SyncError> {
    let bytes = fs::read(ctx.root.join(rel)).map_err(io)?;
    let existing = ctx.remote.get(rel).cloned();
    let up = remote.upload(rel, &bytes, existing.as_ref())?;
    ctx.record(state, rel, md5_hex(&bytes), &up);
    ctx.remote.insert(rel.to_string(), up);
    ctx.report.uploaded += 1;
    Ok(())
}

fn run_one(ctx: &mut Ctx, state: &mut SyncState, remote: &mut dyn Remote, rel: &str, plan: Plan, lhash: Option<String>) -> Result<(), SyncError> {
    let local_size = ctx.local.get(rel).map(|l| l.size).unwrap_or(0);
    let remote_file = ctx.remote.get(rel).cloned();
    match plan {
        Plan::Forget => {
            state.files.remove(rel);
        }
        Plan::Record => {
            if let (Some(h), Some(r)) = (lhash, remote_file) {
                ctx.record(state, rel, h, &r);
            }
        }
        Plan::Upload => {
            if !too_big(ctx, rel, local_size) {
                upload(ctx, state, remote, rel)?;
            }
        }
        Plan::RemoveLocal => {
            trash_local(ctx.root, rel, ctx.opts.now_ms).map_err(io)?;
            state.files.remove(rel);
            ctx.report.removed_local += 1;
            ctx.report.changed.push(rel.to_string());
        }
        Plan::RemoveRemote => {
            if let Some(r) = remote_file {
                remote.remove(&r)?;
                ctx.remote.remove(rel);
            }
            state.files.remove(rel);
            ctx.report.removed_remote += 1;
        }
        Plan::Download | Plan::Compare => {
            let Some(r) = remote_file else { return Ok(()) };
            if too_big(ctx, rel, r.size) {
                return Ok(());
            }
            let Some(path) = local_path(ctx.root, rel) else {
                ctx.report.skipped.push(rel.to_string());
                return Ok(());
            };
            let bytes = remote.download(&r)?;
            let rhash = md5_hex(&bytes);
            // The file may have been edited since the scan: then it is a conflict.
            let now_local = match fs::metadata(&path) {
                Ok(m) => Some((m.len(), mtime_ms(&m))),
                Err(_) => None,
            };
            let scanned = ctx.local.get(rel).map(|l| (l.size, l.mtime_ms));
            let compare = plan == Plan::Compare || now_local != scanned;
            if !compare || now_local.is_none() {
                write_local(&path, &bytes).map_err(io)?;
                ctx.record(state, rel, rhash, &r);
                ctx.report.downloaded += 1;
                ctx.report.changed.push(rel.to_string());
                return Ok(());
            }
            let local_bytes = fs::read(&path).map_err(io)?;
            let local_hash = md5_hex(&local_bytes);
            if local_hash == rhash {
                ctx.record(state, rel, rhash, &r);
                return Ok(());
            }
            resolve_conflict(ctx, state, remote, rel, &path, &r, bytes)?;
        }
    }
    Ok(())
}

fn resolve_conflict(ctx: &mut Ctx, state: &mut SyncState, remote: &mut dyn Remote, rel: &str, path: &Path, r: &RemoteFile, remote_bytes: Vec<u8>) -> Result<(), SyncError> {
    if is_app_doc(rel) {
        // Newer wins; the other copy is kept on this device only.
        let local_mtime = fs::metadata(path).map(|m| mtime_ms(&m)).unwrap_or(0);
        let keep = ctx.root.join(VAULT_DATA_DIR).join("sync").join("conflicts").join(ctx.opts.now_ms.to_string());
        fs::create_dir_all(&keep).map_err(io)?;
        let name = rel.rsplit('/').next().unwrap_or(rel);
        if r.modified_ms > local_mtime {
            fs::copy(path, keep.join(name)).map_err(io)?;
            write_local(path, &remote_bytes).map_err(io)?;
            ctx.record(state, rel, md5_hex(&remote_bytes), r);
            ctx.report.downloaded += 1;
            ctx.report.changed.push(rel.to_string());
        } else {
            fs::write(keep.join(name), &remote_bytes).map_err(io)?;
            upload(ctx, state, remote, rel)?;
        }
        ctx.report.conflicts.push(rel.to_string());
        return Ok(());
    }
    // Notes and attachments: keep this device's file, save the other next to it.
    let root = ctx.root.to_path_buf();
    let taken = |c: &str| root.join(c).exists() || ctx.remote.contains_key(c);
    let copy = conflict_name(rel, &ctx.opts.conflict_label, &taken);
    let copy_path = local_path(ctx.root, &copy).ok_or_else(|| SyncError::Io(format!("bad conflict name {copy}")))?;
    write_local(&copy_path, &remote_bytes).map_err(io)?;
    ctx.report.conflicts.push(copy.clone());
    ctx.report.changed.push(copy.clone());
    // Upload both: the conflict copy as a new file, this device's text over the original.
    let up = remote.upload(&copy, &remote_bytes, None)?;
    ctx.record(state, &copy, md5_hex(&remote_bytes), &up);
    ctx.remote.insert(copy, up);
    upload(ctx, state, remote, rel)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    /// Remote kept in memory, with a revision counter like a real service.
    #[derive(Default)]
    struct Mem {
        files: HashMap<String, (Vec<u8>, u64, u64)>,
        next: u64,
        offline: bool,
        uploads: u32,
        /// Behave like a batching service whose final commit fails: every
        /// change of the run is dropped.
        fail_finish: bool,
        at_list: HashMap<String, (Vec<u8>, u64, u64)>,
    }

    impl Mem {
        fn put(&mut self, path: &str, body: &str) {
            self.next += 1;
            self.files.insert(path.into(), (body.as_bytes().to_vec(), self.next, self.next * 1000));
        }
        fn get(&self, path: &str) -> Option<String> {
            self.files.get(path).map(|f| String::from_utf8_lossy(&f.0).into_owned())
        }
    }

    impl Remote for Mem {
        fn list(&mut self) -> Result<Vec<RemoteFile>, RemoteError> {
            if self.offline {
                return Err(RemoteError::new("offline", "no network"));
            }
            self.at_list = self.files.clone();
            Ok(self
                .files
                .iter()
                .map(|(p, (b, rev, m))| RemoteFile { path: p.clone(), rev: rev.to_string(), md5: None, size: b.len() as u64, modified_ms: *m, id: p.clone() })
                .collect())
        }
        fn download(&mut self, f: &RemoteFile) -> Result<Vec<u8>, RemoteError> {
            self.files.get(&f.path).map(|x| x.0.clone()).ok_or_else(|| RemoteError::new("failed", "gone"))
        }
        fn upload(&mut self, path: &str, bytes: &[u8], _e: Option<&RemoteFile>) -> Result<RemoteFile, RemoteError> {
            self.uploads += 1;
            self.next += 1;
            self.files.insert(path.into(), (bytes.to_vec(), self.next, self.next * 1000));
            Ok(RemoteFile { path: path.into(), rev: self.next.to_string(), md5: None, size: bytes.len() as u64, modified_ms: self.next * 1000, id: path.into() })
        }
        fn remove(&mut self, f: &RemoteFile) -> Result<(), RemoteError> {
            self.files.remove(&f.path);
            Ok(())
        }
        fn finish(&mut self) -> Result<(), RemoteError> {
            if self.fail_finish {
                self.files = std::mem::take(&mut self.at_list);
                return Err(RemoteError::new("failed", "commit refused"));
            }
            Ok(())
        }
    }

    fn opts() -> SyncOptions {
        SyncOptions { conflict_label: "2026-11-28 2040 Phone".into(), max_bytes: 1 << 20, allow_mass_delete: false, now_ms: 1, cancel: None }
    }

    fn write(root: &Path, rel: &str, body: &str) {
        let p = root.join(rel);
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, body).unwrap();
    }

    fn read(root: &Path, rel: &str) -> Option<String> {
        fs::read_to_string(root.join(rel)).ok()
    }

    /// Make sure a rewrite changes size or mtime so the cache sees it.
    fn touch_later(root: &Path, rel: &str) {
        let f = fs::File::options().write(true).open(root.join(rel)).unwrap();
        f.set_modified(std::time::SystemTime::now() + std::time::Duration::from_secs(5)).unwrap();
    }

    #[test]
    fn synced_paths() {
        assert!(is_synced_path("Notes/a.md"));
        assert!(is_synced_path("img/p.png"));
        assert!(is_synced_path(".nosidian/srs.json"));
        assert!(is_synced_path(".nosidian/assets/banner.png"));
        assert!(!is_synced_path(".nosidian/workspace.json"));
        assert!(!is_synced_path(".nosidian/vault.json"));
        assert!(!is_synced_path(".nosidian/history/x/1.md"));
        assert!(!is_synced_path(".nosidian/trash/1/a.md"));
        assert!(!is_synced_path(".nosidian/sync/state.json"));
        assert!(!is_synced_path(".git/config"));
        assert!(!is_synced_path(".obsidian/app.json"));
        assert!(!is_synced_path("a/../b.md"));
        assert!(!is_synced_path("/etc/passwd"));
        assert!(!is_synced_path("a\\b.md"));
        assert!(!is_synced_path("x.md.tmp"));
        assert!(!is_synced_path("node_modules/x.js"));
        assert!(local_path(Path::new("/v"), "a:b.md").is_none());
    }

    #[test]
    fn two_devices_converge() {
        let a = tempfile::tempdir().unwrap();
        let b = tempfile::tempdir().unwrap();
        let mut remote = Mem::default();
        let (mut sa, mut sb) = (SyncState::default(), SyncState::default());
        write(a.path(), "Notes/one.md", "# One");
        write(a.path(), ".nosidian/srs.json", "{}");
        write(a.path(), ".nosidian/workspace.json", "{\"tabs\":1}");
        let r = sync(a.path(), &mut remote, &mut sa, &opts()).unwrap();
        assert_eq!(r.uploaded, 2);
        assert!(remote.get(".nosidian/workspace.json").is_none());

        let r = sync(b.path(), &mut remote, &mut sb, &opts()).unwrap();
        assert_eq!(r.downloaded, 2);
        assert_eq!(read(b.path(), "Notes/one.md").as_deref(), Some("# One"));

        // Nothing changed: nothing moves.
        let r = sync(b.path(), &mut remote, &mut sb, &opts()).unwrap();
        assert_eq!((r.uploaded, r.downloaded), (0, 0));

        // Edit on B, sync B then A.
        write(b.path(), "Notes/one.md", "# One, edited on B");
        touch_later(b.path(), "Notes/one.md");
        assert_eq!(sync(b.path(), &mut remote, &mut sb, &opts()).unwrap().uploaded, 1);
        let r = sync(a.path(), &mut remote, &mut sa, &opts()).unwrap();
        assert_eq!(r.downloaded, 1);
        assert_eq!(r.changed, vec!["Notes/one.md".to_string()]);
        assert_eq!(read(a.path(), "Notes/one.md").as_deref(), Some("# One, edited on B"));
    }

    #[test]
    fn reports_progress() {
        let a = tempfile::tempdir().unwrap();
        let mut remote = Mem::default();
        let mut sa = SyncState::default();
        write(a.path(), "one.md", "1");
        write(a.path(), "two.md", "2");
        let mut seen = Vec::new();
        sync_with_progress(a.path(), &mut remote, &mut sa, &opts(), &mut |p| seen.push((p.stage, p.done, p.total))).unwrap();
        assert_eq!(seen, vec![("scan", 0, 0), ("list", 0, 0), ("files", 0, 2), ("files", 1, 2), ("finish", 2, 2)]);
    }

    #[test]
    fn failed_batch_is_sent_again() {
        let a = tempfile::tempdir().unwrap();
        let mut remote = Mem::default();
        let mut sa = SyncState::default();
        write(a.path(), "one.md", "1");
        sync(a.path(), &mut remote, &mut sa, &opts()).unwrap();
        write(a.path(), "two.md", "2");
        fs::remove_file(a.path().join("one.md")).unwrap();
        remote.fail_finish = true;
        let r = sync(a.path(), &mut remote, &mut sa, &opts()).unwrap();
        assert_eq!((r.uploaded, r.removed_remote, r.errors.len()), (0, 0, 1));
        assert_eq!(remote.get("one.md").as_deref(), Some("1"));
        assert!(remote.get("two.md").is_none());
        remote.fail_finish = false;
        let r = sync(a.path(), &mut remote, &mut sa, &opts()).unwrap();
        assert_eq!((r.uploaded, r.removed_remote), (1, 1));
        assert!(remote.get("one.md").is_none());
        assert_eq!(remote.get("two.md").as_deref(), Some("2"));
    }

    #[test]
    fn deletes_travel_and_go_to_trash() {
        let a = tempfile::tempdir().unwrap();
        let b = tempfile::tempdir().unwrap();
        let mut remote = Mem::default();
        let (mut sa, mut sb) = (SyncState::default(), SyncState::default());
        write(a.path(), "x.md", "x");
        write(a.path(), "y.md", "y");
        sync(a.path(), &mut remote, &mut sa, &opts()).unwrap();
        sync(b.path(), &mut remote, &mut sb, &opts()).unwrap();

        fs::remove_file(a.path().join("x.md")).unwrap();
        assert_eq!(sync(a.path(), &mut remote, &mut sa, &opts()).unwrap().removed_remote, 1);
        assert!(remote.get("x.md").is_none());

        let r = sync(b.path(), &mut remote, &mut sb, &opts()).unwrap();
        assert_eq!(r.removed_local, 1);
        assert!(!b.path().join("x.md").exists());
        assert_eq!(read(b.path(), ".nosidian/trash/sync-1/x.md").as_deref(), Some("x"));
        assert!(b.path().join("y.md").exists());
    }

    #[test]
    fn edit_beats_delete() {
        let a = tempfile::tempdir().unwrap();
        let b = tempfile::tempdir().unwrap();
        let mut remote = Mem::default();
        let (mut sa, mut sb) = (SyncState::default(), SyncState::default());
        write(a.path(), "x.md", "x");
        sync(a.path(), &mut remote, &mut sa, &opts()).unwrap();
        sync(b.path(), &mut remote, &mut sb, &opts()).unwrap();
        fs::remove_file(a.path().join("x.md")).unwrap();
        write(b.path(), "x.md", "x edited");
        touch_later(b.path(), "x.md");
        sync(a.path(), &mut remote, &mut sa, &opts()).unwrap(); // removes remote
        let r = sync(b.path(), &mut remote, &mut sb, &opts()).unwrap();
        assert_eq!(r.uploaded, 1);
        assert_eq!(remote.get("x.md").as_deref(), Some("x edited"));
        sync(a.path(), &mut remote, &mut sa, &opts()).unwrap();
        assert_eq!(read(a.path(), "x.md").as_deref(), Some("x edited"));
    }

    #[test]
    fn conflict_keeps_both_versions() {
        let a = tempfile::tempdir().unwrap();
        let b = tempfile::tempdir().unwrap();
        let mut remote = Mem::default();
        let (mut sa, mut sb) = (SyncState::default(), SyncState::default());
        write(a.path(), "Plan.md", "base");
        sync(a.path(), &mut remote, &mut sa, &opts()).unwrap();
        sync(b.path(), &mut remote, &mut sb, &opts()).unwrap();
        write(a.path(), "Plan.md", "from A");
        touch_later(a.path(), "Plan.md");
        write(b.path(), "Plan.md", "from B!");
        touch_later(b.path(), "Plan.md");
        sync(a.path(), &mut remote, &mut sa, &opts()).unwrap();
        let r = sync(b.path(), &mut remote, &mut sb, &opts()).unwrap();
        let copy = "Plan (conflict 2026-11-28 2040 Phone).md";
        assert_eq!(r.conflicts, vec![copy.to_string()]);
        assert_eq!(read(b.path(), "Plan.md").as_deref(), Some("from B!"));
        assert_eq!(read(b.path(), copy).as_deref(), Some("from A"));
        // A gets both after its next run.
        sync(a.path(), &mut remote, &mut sa, &opts()).unwrap();
        assert_eq!(read(a.path(), "Plan.md").as_deref(), Some("from B!"));
        assert_eq!(read(a.path(), copy).as_deref(), Some("from A"));
    }

    #[test]
    fn same_file_on_both_sides_is_not_a_conflict() {
        let a = tempfile::tempdir().unwrap();
        let mut remote = Mem::default();
        remote.put("same.md", "hello");
        write(a.path(), "same.md", "hello");
        let mut s = SyncState::default();
        let r = sync(a.path(), &mut remote, &mut s, &opts()).unwrap();
        assert!(r.conflicts.is_empty());
        assert_eq!((r.uploaded, r.downloaded), (0, 0));
        assert!(s.files.contains_key("same.md"));
    }

    #[test]
    fn app_docs_newer_wins() {
        let a = tempfile::tempdir().unwrap();
        let mut remote = Mem::default();
        write(a.path(), ".nosidian/srs.json", "{\"local\":1}");
        let mut s = SyncState::default();
        // Remote is "newer" than the local file only if its time is later; make it far later.
        remote.next = u64::MAX / 2000;
        remote.put(".nosidian/srs.json", "{\"remote\":1}");
        let r = sync(a.path(), &mut remote, &mut s, &opts()).unwrap();
        assert_eq!(r.conflicts, vec![".nosidian/srs.json".to_string()]);
        assert_eq!(read(a.path(), ".nosidian/srs.json").as_deref(), Some("{\"remote\":1}"));
        assert_eq!(read(a.path(), ".nosidian/sync/conflicts/1/srs.json").as_deref(), Some("{\"local\":1}"));
    }

    #[test]
    fn offline_stops_and_mass_delete_asks() {
        let a = tempfile::tempdir().unwrap();
        let mut remote = Mem::default();
        let mut s = SyncState::default();
        for i in 0..20 {
            write(a.path(), &format!("n{i}.md"), "x");
        }
        sync(a.path(), &mut remote, &mut s, &opts()).unwrap();
        remote.offline = true;
        assert!(matches!(sync(a.path(), &mut remote, &mut s, &opts()), Err(SyncError::Remote(e)) if e.code == "offline"));
        remote.offline = false;
        remote.files.clear(); // someone emptied the cloud folder
        assert!(matches!(sync(a.path(), &mut remote, &mut s, &opts()), Err(SyncError::MassDelete { count: 20 })));
        assert!(a.path().join("n0.md").exists());
        let mut o = opts();
        o.allow_mass_delete = true;
        assert_eq!(sync(a.path(), &mut remote, &mut s, &o).unwrap().removed_local, 20);
    }

    #[test]
    fn big_files_are_skipped() {
        let a = tempfile::tempdir().unwrap();
        let mut remote = Mem::default();
        write(a.path(), "big.pdf", &"x".repeat(2 << 20));
        let mut s = SyncState::default();
        let r = sync(a.path(), &mut remote, &mut s, &opts()).unwrap();
        assert_eq!(r.skipped, vec!["big.pdf".to_string()]);
        assert_eq!(remote.uploads, 0);
    }

    #[test]
    fn remote_paths_cannot_escape() {
        let a = tempfile::tempdir().unwrap();
        let mut remote = Mem::default();
        remote.put("../evil.md", "x");
        remote.put("ok.md", "y");
        let mut s = SyncState::default();
        let r = sync(a.path(), &mut remote, &mut s, &opts()).unwrap();
        assert_eq!(r.downloaded, 1);
        assert!(!a.path().parent().unwrap().join("evil.md").exists());
    }
}
