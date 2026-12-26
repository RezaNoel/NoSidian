//! What was deleted: listing, putting back and removing for good.
//!
//! The app moves deleted entries to `.nosidian/trash/<unix-ms>/<path>`, sync
//! to `.nosidian/trash/sync-<unix-ms>/<path>`, and Obsidian to `.trash/<path>`.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use serde::Serialize;

use crate::error::{CoreError, CoreResult};
use crate::files::free_path;
use crate::notes::resolve;
use crate::VAULT_DATA_DIR;

/// The batch name for files in Obsidian's own `.trash` folder.
const OBSIDIAN: &str = "obsidian";

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Trashed {
    /// Files deleted together share this.
    pub batch: String,
    /// Where the file was in the vault.
    pub path: String,
    /// Unix ms of the deletion (the file's own time for Obsidian's trash).
    pub at: u64,
    pub size: u64,
}

fn batch_dir(root: &Path, batch: &str) -> CoreResult<PathBuf> {
    if batch == OBSIDIAN {
        return Ok(root.join(".trash"));
    }
    let digits = batch.strip_prefix("sync-").unwrap_or(batch);
    if digits.is_empty() || !digits.bytes().all(|b| b.is_ascii_digit()) {
        return Err(CoreError::InvalidPath(batch.to_string()));
    }
    Ok(root.join(VAULT_DATA_DIR).join("trash").join(batch))
}

fn files_in(dir: &Path) -> Vec<(String, fs::Metadata)> {
    let mut out = Vec::new();
    let mut stack = vec![dir.to_path_buf()];
    while let Some(d) = stack.pop() {
        let Ok(entries) = fs::read_dir(&d) else { continue };
        for e in entries.flatten() {
            let Ok(meta) = e.metadata() else { continue };
            if meta.is_dir() {
                stack.push(e.path());
            } else if let Ok(rel) = e.path().strip_prefix(dir) {
                out.push((rel.components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect::<Vec<_>>().join("/"), meta));
            }
        }
    }
    out
}

/// Every deleted file, newest first.
pub fn list(root: &Path) -> CoreResult<Vec<Trashed>> {
    let mut batches = vec![OBSIDIAN.to_string()];
    if let Ok(entries) = fs::read_dir(root.join(VAULT_DATA_DIR).join("trash")) {
        batches.extend(entries.flatten().map(|e| e.file_name().to_string_lossy().into_owned()));
    }
    let mut out = Vec::new();
    for batch in batches {
        let Ok(dir) = batch_dir(root, &batch) else { continue };
        let at: Option<u64> = batch.strip_prefix("sync-").unwrap_or(&batch).parse().ok();
        for (path, meta) in files_in(&dir) {
            let own = meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64);
            out.push(Trashed { batch: batch.clone(), path, at: at.unwrap_or(own), size: meta.len() });
        }
    }
    out.sort_by(|a, b| b.at.cmp(&a.at).then_with(|| a.path.cmp(&b.path)));
    Ok(out)
}

fn file_of(root: &Path, batch: &str, path: &str) -> CoreResult<PathBuf> {
    // The same rules as for a path in the vault: nothing outside the batch.
    let dir = batch_dir(root, batch)?;
    let file = resolve(&dir, path)?;
    if file.is_file() { Ok(file) } else { Err(CoreError::NotFound(file)) }
}

pub fn read(root: &Path, batch: &str, path: &str) -> CoreResult<Vec<u8>> {
    let file = file_of(root, batch, path)?;
    fs::read(&file).map_err(|e| CoreError::io(&file, e))
}

/// Put a deleted file back where it was, under a free name when the place is
/// taken. Returns its path in the vault.
pub fn restore(root: &Path, batch: &str, path: &str) -> CoreResult<String> {
    let file = file_of(root, batch, path)?;
    let (folder, name) = path.rsplit_once('/').unwrap_or(("", path));
    let rel = free_path(root, folder, name)?;
    let dest = resolve(root, &rel)?;
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| CoreError::io(parent, e))?;
    }
    fs::rename(&file, &dest).map_err(|e| CoreError::io(&file, e))?;
    drop_empty(&batch_dir(root, batch)?, &file);
    Ok(rel)
}

/// Remove one deleted file for good.
pub fn purge(root: &Path, batch: &str, path: &str) -> CoreResult<()> {
    let file = file_of(root, batch, path)?;
    fs::remove_file(&file).map_err(|e| CoreError::io(&file, e))?;
    drop_empty(&batch_dir(root, batch)?, &file);
    Ok(())
}

/// Remove the folders above `file` that ran empty, `top` included.
fn drop_empty(top: &Path, file: &Path) {
    let mut dir = file.parent();
    while let Some(d) = dir {
        // `remove_dir` refuses a folder that still holds something.
        if !d.starts_with(top) || fs::remove_dir(d).is_err() {
            break;
        }
        dir = d.parent();
    }
}

/// Delete a note, file or folder of the vault without a way back.
pub fn delete_now(root: &Path, rel: &str) -> CoreResult<()> {
    let p = resolve(root, rel)?;
    let meta = fs::symlink_metadata(&p).map_err(|_| CoreError::NotFound(p.clone()))?;
    if meta.is_dir() { fs::remove_dir_all(&p) } else { fs::remove_file(&p) }.map_err(|e| CoreError::io(&p, e))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::notes::trash;

    #[test]
    fn list_restore_purge() {
        let d = tempfile::tempdir().unwrap();
        let r = d.path();
        fs::create_dir_all(r.join("Box/In")).unwrap();
        fs::write(r.join("Box/a.md"), "a").unwrap();
        fs::write(r.join("Box/In/b.md"), "bb").unwrap();
        trash(r, "Box", 50).unwrap();
        fs::create_dir_all(r.join(".trash")).unwrap();
        fs::write(r.join(".trash/old.md"), "o").unwrap();
        let all = list(r).unwrap();
        assert_eq!(all.iter().map(|t| t.path.as_str()).collect::<Vec<_>>(), ["old.md", "Box/In/b.md", "Box/a.md"]);
        assert_eq!(read(r, "50", "Box/a.md").unwrap(), b"a");
        fs::create_dir_all(r.join("Box")).unwrap();
        fs::write(r.join("Box/a.md"), "new").unwrap();
        assert_eq!(restore(r, "50", "Box/a.md").unwrap(), "Box/a 1.md");
        purge(r, "50", "Box/In/b.md").unwrap();
        assert!(!r.join(".nosidian/trash/50").exists());
        assert_eq!(restore(r, "obsidian", "old.md").unwrap(), "old.md");
        assert!(read(r, "50", "../../x").is_err());
        assert!(read(r, "../..", "a.md").is_err());
        delete_now(r, "Box").unwrap();
        assert!(!r.join("Box").exists());
        assert!(delete_now(r, ".nosidian").is_err());
    }
}
