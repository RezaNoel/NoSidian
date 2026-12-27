//! Note snapshots for the History panel, stored in
//! `.nosidian/history/<key>/<unix-ms>.md` where `<key>` is a stable hash of
//! the note path. A `path.txt` beside them records which note they belong to.

use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::error::{CoreError, CoreResult};
use crate::notes::resolve;
use crate::VAULT_DATA_DIR;

/// How many snapshots a note keeps when the settings do not say.
pub const MAX_SNAPSHOTS: usize = 60;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub ts: u64,
    pub size: u64,
}

fn fnv(s: &str) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in s.as_bytes() {
        h ^= u64::from(*b);
        h = h.wrapping_mul(0x0100_0000_01b3);
    }
    h
}

fn dir_for(root: &Path, rel: &str) -> CoreResult<PathBuf> {
    resolve(root, rel)?;
    Ok(root.join(VAULT_DATA_DIR).join("history").join(format!("{:016x}", fnv(rel))))
}

pub fn list(root: &Path, rel: &str) -> CoreResult<Vec<Snapshot>> {
    let dir = dir_for(root, rel)?;
    let mut out = Vec::new();
    let Ok(entries) = fs::read_dir(&dir) else { return Ok(out) };
    for e in entries.flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        let Some(ts) = name.strip_suffix(".md").and_then(|s| s.parse::<u64>().ok()) else { continue };
        let size = e.metadata().map(|m| m.len()).unwrap_or(0);
        out.push(Snapshot { ts, size });
    }
    out.sort_by_key(|s| std::cmp::Reverse(s.ts));
    Ok(out)
}

/// Save `content` as a snapshot unless it equals the latest one. The oldest
/// ones beyond `keep` go.
pub fn snapshot(root: &Path, rel: &str, content: &str, now_ms: u64, keep: usize) -> CoreResult<Option<Snapshot>> {
    let dir = dir_for(root, rel)?;
    let existing = list(root, rel)?;
    if let Some(last) = existing.first() {
        if fs::read_to_string(dir.join(format!("{}.md", last.ts))).ok().as_deref() == Some(content) {
            return Ok(None);
        }
    }
    fs::create_dir_all(&dir).map_err(|e| CoreError::io(&dir, e))?;
    let _ = fs::write(dir.join("path.txt"), rel);
    let ts = existing.first().map_or(now_ms, |l| now_ms.max(l.ts + 1));
    let file = dir.join(format!("{ts}.md"));
    fs::write(&file, content).map_err(|e| CoreError::io(&file, e))?;
    for old in existing.iter().skip(keep.max(1) - 1) {
        let _ = fs::remove_file(dir.join(format!("{}.md", old.ts)));
    }
    Ok(Some(Snapshot { ts, size: content.len() as u64 }))
}

pub fn read(root: &Path, rel: &str, ts: u64) -> CoreResult<String> {
    let file = dir_for(root, rel)?.join(format!("{ts}.md"));
    fs::read_to_string(&file).map_err(|e| match e.kind() {
        std::io::ErrorKind::NotFound => CoreError::NotFound(file),
        _ => CoreError::io(&file, e),
    })
}

/// Forget the snapshots of one note, or of every note.
pub fn clear(root: &Path, rel: Option<&str>) -> CoreResult<()> {
    let dir = match rel {
        Some(rel) => dir_for(root, rel)?,
        None => root.join(VAULT_DATA_DIR).join("history"),
    };
    match fs::remove_dir_all(&dir) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(CoreError::io(&dir, e)),
        _ => Ok(()),
    }
}

/// A note or folder has a new path: its snapshots go along.
pub fn moved(root: &Path, from: &str, to: &str) -> CoreResult<()> {
    let from = from.trim_matches('/');
    let to = to.trim_matches('/');
    let Ok(entries) = fs::read_dir(root.join(VAULT_DATA_DIR).join("history")) else { return Ok(()) };
    for e in entries.flatten() {
        let Ok(was) = fs::read_to_string(e.path().join("path.txt")) else { continue };
        let now = if was == from {
            to.to_string()
        } else if let Some(rest) = was.strip_prefix(from).filter(|r| r.starts_with('/')) {
            format!("{to}{rest}")
        } else {
            continue;
        };
        let dest = dir_for(root, &now)?;
        if dest == e.path() {
            continue;
        }
        // A note that had this path before may have left snapshots there: keep both.
        fs::create_dir_all(&dest).map_err(|err| CoreError::io(&dest, err))?;
        for snap in fs::read_dir(e.path()).into_iter().flatten().flatten() {
            let target = dest.join(snap.file_name());
            if !target.exists() {
                let _ = fs::rename(snap.path(), target);
            }
        }
        let _ = fs::write(dest.join("path.txt"), &now);
        let _ = fs::remove_dir_all(e.path());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn snapshots_dedupe_and_order() {
        let d = tempfile::tempdir().unwrap();
        let r = d.path();
        assert!(snapshot(r, "a.md", "one", 10, 60).unwrap().is_some());
        assert!(snapshot(r, "a.md", "one", 20, 60).unwrap().is_none());
        snapshot(r, "a.md", "two", 30, 60).unwrap();
        let l = list(r, "a.md").unwrap();
        assert_eq!(l.iter().map(|s| s.ts).collect::<Vec<_>>(), [30, 10]);
        assert_eq!(read(r, "a.md", 10).unwrap(), "one");
        assert!(list(r, "../x.md").is_err());
        moved(r, "a.md", "Box/b.md").unwrap();
        assert!(list(r, "a.md").unwrap().is_empty());
        moved(r, "Box", "Bin").unwrap();
        assert_eq!(read(r, "Bin/b.md", 30).unwrap(), "two");
        snapshot(r, "Bin/b.md", "three", 40, 2).unwrap();
        assert_eq!(list(r, "Bin/b.md").unwrap().len(), 2);
        clear(r, Some("Bin/b.md")).unwrap();
        assert!(list(r, "Bin/b.md").unwrap().is_empty());
        clear(r, None).unwrap();
    }
}
