//! Least-privilege vault confinement for user-approved Local Agent actions.
//!
//! Arbitrary shell commands and file access outside the active vault are
//! unconditionally blocked at the core boundary.

use std::fs;
use std::path::{Component, Path, PathBuf};

use crate::error::{CoreError, CoreResult};
use crate::fsutil::write_bytes_atomic;
use crate::VAULT_DATA_DIR;

/// Resolve a relative note path strictly inside `vault_root`, rejecting
/// absolute paths, parent traversal (`..`), hidden `.nosidian` internals,
/// and non-Markdown extensions.
pub fn resolve_confined_note_path(vault_root: &Path, relative_path: &str) -> CoreResult<PathBuf> {
    let canonical_root = fs::canonicalize(vault_root).map_err(|e| CoreError::io(vault_root, e))?;
    let rel = Path::new(relative_path);
    if rel.is_absolute() || relative_path.trim().is_empty() {
        return Err(CoreError::PathOutsideBoundary);
    }

    let mut clean = PathBuf::new();
    for comp in rel.components() {
        match comp {
            Component::Normal(part) => {
                let s = part.to_string_lossy();
                if s == VAULT_DATA_DIR || s.starts_with('.') {
                    return Err(CoreError::PathOutsideBoundary);
                }
                clean.push(part);
            }
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(CoreError::PathOutsideBoundary);
            }
        }
    }

    let ext = clean
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase());
    if ext.as_deref() != Some("md") && ext.as_deref() != Some("txt") {
        return Err(CoreError::PathOutsideBoundary);
    }

    let candidate = canonical_root.join(&clean);
    if candidate.exists() {
        let canonical_target = fs::canonicalize(&candidate).map_err(|e| CoreError::io(&candidate, e))?;
        if !canonical_target.starts_with(&canonical_root) {
            return Err(CoreError::PathOutsideBoundary);
        }
        Ok(canonical_target)
    } else {
        if let Some(parent) = candidate.parent() {
            if parent.exists() {
                let canonical_parent = fs::canonicalize(parent).map_err(|e| CoreError::io(parent, e))?;
                if !canonical_parent.starts_with(&canonical_root) {
                    return Err(CoreError::PathOutsideBoundary);
                }
            }
        }
        Ok(candidate)
    }
}

pub fn read_vault_note(vault_root: &Path, relative_path: &str) -> CoreResult<String> {
    let target = resolve_confined_note_path(vault_root, relative_path)?;
    fs::read_to_string(&target).map_err(|e| CoreError::io(&target, e))
}

pub fn write_vault_note(
    vault_root: &Path,
    relative_path: &str,
    content: &str,
    explicit_confirmation: bool,
) -> CoreResult<PathBuf> {
    if !explicit_confirmation {
        return Err(CoreError::ConfirmationRequired);
    }
    let target = resolve_confined_note_path(vault_root, relative_path)?;
    write_bytes_atomic(&target, content.as_bytes())?;
    Ok(target)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_traversal_hidden_and_unconfirmed_writes() {
        let dir = tempfile::tempdir().unwrap();
        assert!(matches!(
            resolve_confined_note_path(dir.path(), "../secret.md"),
            Err(CoreError::PathOutsideBoundary)
        ));
        assert!(matches!(
            resolve_confined_note_path(dir.path(), ".nosidian/vault.json"),
            Err(CoreError::PathOutsideBoundary)
        ));
        assert!(matches!(
            resolve_confined_note_path(dir.path(), "script.sh"),
            Err(CoreError::PathOutsideBoundary)
        ));
        assert!(matches!(
            write_vault_note(dir.path(), "notes/plan.md", "# Plan", false),
            Err(CoreError::ConfirmationRequired)
        ));

        let saved = write_vault_note(dir.path(), "notes/plan.md", "# Plan", true).unwrap();
        assert!(saved.exists());
        assert_eq!(read_vault_note(dir.path(), "notes/plan.md").unwrap(), "# Plan");
    }
}
