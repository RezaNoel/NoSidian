//! A single active plain-text buffer. Inactive tabs keep paths only.
use crate::{history, notes, config::now_ms};
use std::{fs, path::Path};

pub struct Document {
    pub path: String,
    original: String,
    crlf: bool,
}

impl Document {
    pub fn open(root: &Path, path: &str) -> Result<Self, String> {
        let file = notes::resolve(root, path).map_err(|e| e.to_string())?;
        if notes::EntryKind::from_path(&file) != Some(notes::EntryKind::Markdown)
            || file.canonicalize().map_err(|e| e.to_string())? != root.canonicalize().map_err(|e| e.to_string())?.join(path)
            || fs::metadata(file).map_err(|e| e.to_string())?.len() > 8 * 1024 * 1024 {
            return Err("Use Studio for this file.".into());
        }
        let original = notes::read_text(root, path).map_err(|e| e.to_string())?;
        let crlf = original.contains("\r\n");
        let rest = original.replace("\r\n", "");
        if original.contains('\0') || rest.contains('\r') || (crlf && rest.contains('\n')) {
            return Err("Mixed line endings or binary data. Open in Studio.".into());
        }
        Ok(Self { path: path.into(), original, crlf })
    }

    pub fn text(&self) -> &str { &self.original }

    pub fn save(&mut self, root: &Path, editor: &str) -> Result<(), String> {
        let body = editor.replace("\r\n", "\n").replace('\r', "\n");
        let next = if self.crlf { body.replace('\n', "\r\n") } else { body };
        if next == self.original { return Ok(()); }
        let current = Self::open(root, &self.path)?;
        if current.original != self.original {
            return Err("Changed on disk. Copy your edits to a safe location before reloading.".into());
        }
        history::snapshot(root, &self.path, &self.original, now_ms(), history::MAX_SNAPSHOTS)
            .map_err(|e| e.to_string())?;
        notes::write_text(root, &self.path, &next).map_err(|e| e.to_string())?;
        self.original = next;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preserves_metadata_and_rejects_stale_save() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let rel = "فارسی.md";
        let body = "\u{feff}---\r\nkey: value\r\n---\r\n[[پیوند]]";
        notes::create_note(root,rel,body).unwrap();
        let mut doc = Document::open(root,rel).unwrap();
        doc.save(root,&format!("{body}\rسلام")).unwrap();
        assert_eq!(notes::read_text(root,rel).unwrap(),format!("{body}\r\nسلام"));
        notes::write_text(root,rel,"external").unwrap();
        assert!(doc.save(root,"local").is_err());
        assert_eq!(notes::read_text(root,rel).unwrap(),"external");
        assert!(Document::open(root,"../escape.md").is_err());
    }
}
