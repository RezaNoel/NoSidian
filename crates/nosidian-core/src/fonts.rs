//! Font validation and installation manifest for app-local and macOS user fonts.
//!
//! Security properties:
//! - Magic-byte verification for TTF, OTF, WOFF, and WOFF2 prevents masqueraded binaries.
//! - File sizes are strictly bounded (64 bytes ..= 25 MiB).
//! - macOS user-level installation (`~/Library/Fonts`) accepts TTF/OTF only, requires
//!   explicit user confirmation, and records every installed file in a manifest so
//!   removal only ever deletes files installed by NoSidian.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::{CoreError, CoreResult};
use crate::fsutil::{read_json_tolerant, sha256_hex, write_bytes_atomic, write_json_atomic, ReadOutcome};

pub const MIN_FONT_BYTES: usize = 64;
pub const MAX_FONT_BYTES: usize = 25 * 1024 * 1024;
pub const FONTS_MANIFEST_FILE: &str = "installed-fonts.json";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FontFormat {
    Ttf,
    Otf,
    Woff,
    Woff2,
}

impl FontFormat {
    pub fn extension(self) -> &'static str {
        match self {
            FontFormat::Ttf => "ttf",
            FontFormat::Otf => "otf",
            FontFormat::Woff => "woff",
            FontFormat::Woff2 => "woff2",
        }
    }

    /// macOS `~/Library/Fonts` supports desktop TrueType and OpenType formats only.
    pub fn supports_macos_system(self) -> bool {
        matches!(self, FontFormat::Ttf | FontFormat::Otf)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum FontScope {
    App,
    MacosUser,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledFont {
    pub id: String,
    pub family_name: String,
    pub file_name: String,
    pub format: FontFormat,
    pub scope: FontScope,
    pub size_bytes: usize,
    pub sha256: String,
    pub installed_at: u64,
    pub path: PathBuf,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct FontManifest {
    fonts: Vec<InstalledFont>,
}

/// Sanitize a font family label so it cannot inject CSS syntax or path separators.
pub fn sanitize_font_family(raw: &str) -> CoreResult<String> {
    let cleaned: String = raw
        .trim()
        .chars()
        .filter(|c| {
            !c.is_control()
                && !matches!(
                    c,
                    ';' | '{' | '}' | '(' | ')' | '\'' | '"' | '\\' | '<' | '>' | '/' | ':' | '*' | '?' | '|'
                )
        })
        .collect();
    let cleaned = cleaned.trim().to_string();
    if cleaned.is_empty() || cleaned.chars().count() > 80 {
        return Err(CoreError::InvalidFont("invalid family name".into()));
    }
    Ok(cleaned)
}

/// Detect and verify font binary magic bytes against the claimed file extension.
pub fn validate_font_bytes(file_name: &str, bytes: &[u8]) -> CoreResult<FontFormat> {
    if bytes.len() < MIN_FONT_BYTES || bytes.len() > MAX_FONT_BYTES {
        return Err(CoreError::InvalidFont("file size out of bounds".into()));
    }
    let ext = Path::new(file_name)
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .ok_or_else(|| CoreError::InvalidFont("missing font extension".into()))?;

    let magic = &bytes[0..4];
    let detected = match magic {
        [0x00, 0x01, 0x00, 0x00] | b"true" => FontFormat::Ttf,
        b"OTTO" => FontFormat::Otf,
        b"wOFF" => FontFormat::Woff,
        b"wOF2" => FontFormat::Woff2,
        _ => return Err(CoreError::InvalidFont("unrecognized font header".into())),
    };

    if detected.extension() != ext {
        return Err(CoreError::InvalidFont("extension does not match font header".into()));
    }
    Ok(detected)
}

pub struct FontStore {
    app_fonts_dir: PathBuf,
    manifest_path: PathBuf,
    macos_user_fonts_dir: Option<PathBuf>,
}

impl FontStore {
    pub fn new(app_data_dir: impl Into<PathBuf>, macos_user_fonts_dir: Option<PathBuf>) -> Self {
        let base = app_data_dir.into();
        Self {
            app_fonts_dir: base.join("fonts"),
            manifest_path: base.join(FONTS_MANIFEST_FILE),
            macos_user_fonts_dir,
        }
    }

    pub fn list(&self) -> CoreResult<Vec<InstalledFont>> {
        let manifest = match read_json_tolerant::<FontManifest>(&self.manifest_path)? {
            ReadOutcome::Loaded(m) => m,
            ReadOutcome::Missing | ReadOutcome::Recovered { .. } => FontManifest::default(),
        };
        Ok(manifest.fonts)
    }

    pub fn install(
        &self,
        file_name: &str,
        family_name: &str,
        bytes: &[u8],
        scope: FontScope,
        explicit_confirmation: bool,
        now_ms: u64,
    ) -> CoreResult<InstalledFont> {
        let format = validate_font_bytes(file_name, bytes)?;
        let safe_family = sanitize_font_family(family_name)?;
        if scope == FontScope::MacosUser {
            if !explicit_confirmation {
                return Err(CoreError::ConfirmationRequired);
            }
            if !format.supports_macos_system() {
                return Err(CoreError::InvalidFont(
                    "macOS user fonts require TTF or OTF format".into(),
                ));
            }
        }

        let target_dir = match scope {
            FontScope::App => self.app_fonts_dir.clone(),
            FontScope::MacosUser => self
                .macos_user_fonts_dir
                .clone()
                .ok_or_else(|| CoreError::NotFound(PathBuf::from("~/Library/Fonts")))?,
        };

        let sha256 = sha256_hex(bytes);
        let id = format!("font-{}", &sha256[..16]);
        let slug: String = safe_family
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
            .collect();
        let stored_file = format!("NoSidian-{slug}-{}.{}", &sha256[..8], format.extension());
        let target_path = target_dir.join(&stored_file);

        write_bytes_atomic(&target_path, bytes)?;

        let record = InstalledFont {
            id: id.clone(),
            family_name: safe_family,
            file_name: stored_file,
            format,
            scope,
            size_bytes: bytes.len(),
            sha256,
            installed_at: now_ms,
            path: target_path,
        };

        let mut manifest = match read_json_tolerant::<FontManifest>(&self.manifest_path)? {
            ReadOutcome::Loaded(m) => m,
            _ => FontManifest::default(),
        };
        manifest.fonts.retain(|f| !(f.id == id && f.scope == scope));
        manifest.fonts.push(record.clone());
        write_json_atomic(&self.manifest_path, &manifest)?;
        Ok(record)
    }

    /// Remove only a font tracked in NoSidian's manifest; refuses unmanaged files.
    pub fn remove(&self, id: &str, scope: FontScope) -> CoreResult<()> {
        let mut manifest = match read_json_tolerant::<FontManifest>(&self.manifest_path)? {
            ReadOutcome::Loaded(m) => m,
            _ => return Err(CoreError::FontNotManaged),
        };
        let pos = manifest
            .fonts
            .iter()
            .position(|f| f.id == id && f.scope == scope)
            .ok_or(CoreError::FontNotManaged)?;
        let entry = manifest.fonts.remove(pos);

        // Verify the file stays inside its expected managed directory before removal.
        let allowed_dir = match entry.scope {
            FontScope::App => &self.app_fonts_dir,
            FontScope::MacosUser => self
                .macos_user_fonts_dir
                .as_ref()
                .ok_or(CoreError::FontNotManaged)?,
        };
        if entry.path.parent() != Some(allowed_dir.as_path()) {
            return Err(CoreError::PathOutsideBoundary);
        }
        if entry.path.exists() {
            fs::remove_file(&entry.path).map_err(|e| CoreError::io(&entry.path, e))?;
        }
        write_json_atomic(&self.manifest_path, &manifest)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fake_ttf() -> Vec<u8> {
        let mut v = vec![0x00, 0x01, 0x00, 0x00];
        v.resize(128, 0x42);
        v
    }

    fn fake_woff2() -> Vec<u8> {
        let mut v = b"wOF2".to_vec();
        v.resize(128, 0x24);
        v
    }

    #[test]
    fn validates_magic_bytes_and_rejects_spoofed_files() {
        assert_eq!(validate_font_bytes("Vazir.ttf", &fake_ttf()).unwrap(), FontFormat::Ttf);
        assert!(validate_font_bytes("fake.ttf", &fake_woff2()).is_err());
        assert!(validate_font_bytes("tiny.ttf", &[0, 1, 0, 0]).is_err());
        assert!(validate_font_bytes("malware.exe", &fake_ttf()).is_err());
    }

    #[test]
    fn enforces_macos_confirmation_and_managed_removal() {
        let app_dir = tempfile::tempdir().unwrap();
        let mac_dir = tempfile::tempdir().unwrap();
        let store = FontStore::new(app_dir.path(), Some(mac_dir.path().to_path_buf()));

        // Requires explicit confirmation for macOS user fonts.
        assert!(matches!(
            store.install("Vazir.ttf", "Vazirmatn", &fake_ttf(), FontScope::MacosUser, false, 1),
            Err(CoreError::ConfirmationRequired)
        ));

        // Rejects woff2 for macOS user fonts.
        assert!(matches!(
            store.install("Vazir.woff2", "Vazirmatn", &fake_woff2(), FontScope::MacosUser, true, 1),
            Err(CoreError::InvalidFont(_))
        ));

        // Installs and removes cleanly once confirmed.
        let installed = store
            .install("Vazir.ttf", "Vazirmatn", &fake_ttf(), FontScope::MacosUser, true, 10)
            .unwrap();
        assert!(installed.path.exists());
        assert_eq!(store.list().unwrap().len(), 1);

        store.remove(&installed.id, FontScope::MacosUser).unwrap();
        assert!(!installed.path.exists());
        assert!(store.list().unwrap().is_empty());

        // Refuses to remove unmanaged ids.
        assert!(matches!(
            store.remove("font-unknown", FontScope::MacosUser),
            Err(CoreError::FontNotManaged)
        ));
    }
}
