//! Local language model registry, GGUF header verification, trusted download
//! source allowlist, and loopback-only local inference URL enforcement.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::{CoreError, CoreResult};
use crate::fsutil::{read_json_tolerant, sha256_hex, write_bytes_atomic, write_json_atomic, ReadOutcome};

pub const MODELS_MANIFEST_FILE: &str = "local-models.json";
pub const TRUSTED_MODEL_HOSTS: [&str; 2] = ["huggingface.co", "hf.co"];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledLocalModel {
    pub id: String,
    pub name: String,
    pub license: String,
    pub source_host: String,
    pub size_bytes: u64,
    pub sha256: String,
    pub verified: bool,
    pub file_path: PathBuf,
    pub installed_at: u64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct ModelManifest {
    models: Vec<InstalledLocalModel>,
}

/// Validate that a model download URL uses HTTPS and an explicitly trusted host.
pub fn validate_trusted_download_url(url: &str) -> CoreResult<String> {
    let rest = url
        .strip_prefix("https://")
        .ok_or_else(|| CoreError::UntrustedModelSource("download URL must use HTTPS".into()))?;
    let host = rest
        .split('/')
        .next()
        .unwrap_or("")
        .split(':')
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();

    let allowed = TRUSTED_MODEL_HOSTS
        .iter()
        .any(|h| host == *h || host.ends_with(&format!(".{h}")));
    if !allowed {
        return Err(CoreError::UntrustedModelSource(format!(
            "host '{host}' is not in the trusted model host allowlist"
        )));
    }
    Ok(host)
}

/// Ensure a local inference runtime endpoint strictly targets loopback (`127.0.0.1` or `localhost`)
/// so chat prompts cannot accidentally leave the user's device.
pub fn validate_loopback_runtime_url(url: &str) -> CoreResult<()> {
    let rest = url
        .strip_prefix("http://")
        .or_else(|| url.strip_prefix("https://"))
        .ok_or_else(|| CoreError::UntrustedModelSource("runtime URL must be http(s)".into()))?;
    let authority = rest.split('/').next().unwrap_or("");
    let host = if let Some(bracketed) = authority.strip_prefix('[') {
        bracketed.split(']').next().unwrap_or("")
    } else {
        authority.split(':').next().unwrap_or("")
    };

    if matches!(host, "127.0.0.1" | "localhost" | "::1") {
        Ok(())
    } else {
        Err(CoreError::UntrustedModelSource(
            "local inference runtime must use a loopback address (127.0.0.1 or localhost)".into(),
        ))
    }
}

/// Validate GGUF binary header (`GGUF` magic bytes + version 2 or 3).
pub fn validate_gguf_header(bytes: &[u8]) -> CoreResult<u32> {
    if bytes.len() < 8 || &bytes[0..4] != b"GGUF" {
        return Err(CoreError::UntrustedModelSource("invalid GGUF file header".into()));
    }
    let version = u32::from_le_bytes([bytes[4], bytes[5], bytes[6], bytes[7]]);
    if !(2..=3).contains(&version) {
        return Err(CoreError::UntrustedModelSource(format!(
            "unsupported GGUF version {version}"
        )));
    }
    Ok(version)
}

pub struct ModelStore {
    models_dir: PathBuf,
    manifest_path: PathBuf,
}

impl ModelStore {
    pub fn new(app_data_dir: impl Into<PathBuf>) -> Self {
        let base = app_data_dir.into();
        Self {
            models_dir: base.join("models"),
            manifest_path: base.join(MODELS_MANIFEST_FILE),
        }
    }

    pub fn list(&self) -> CoreResult<Vec<InstalledLocalModel>> {
        let m = match read_json_tolerant::<ModelManifest>(&self.manifest_path)? {
            ReadOutcome::Loaded(m) => m,
            _ => ModelManifest::default(),
        };
        Ok(m.models)
    }

    /// Stage and verify a GGUF payload atomically so failed integrity checks never
    /// overwrite or corrupt an existing installed model.
    pub fn import_verified_bytes(
        &self,
        id: &str,
        name: &str,
        license: &str,
        source_host: &str,
        bytes: &[u8],
        expected_sha256: Option<&str>,
        now_ms: u64,
    ) -> CoreResult<InstalledLocalModel> {
        validate_gguf_header(bytes)?;
        let actual = sha256_hex(bytes);
        let verified = match expected_sha256 {
            Some(expected) if !expected.is_empty() => {
                if !actual.eq_ignore_ascii_case(expected) {
                    return Err(CoreError::IntegrityMismatch);
                }
                true
            }
            _ => false,
        };

        let safe_id: String = id
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
            .collect();
        if safe_id.is_empty() {
            return Err(CoreError::UntrustedModelSource("invalid model id".into()));
        }

        let target = self.models_dir.join(format!("{safe_id}.gguf"));
        write_bytes_atomic(&target, bytes)?;

        let record = InstalledLocalModel {
            id: safe_id.clone(),
            name: name.trim().to_string(),
            license: license.trim().to_string(),
            source_host: source_host.trim().to_string(),
            size_bytes: bytes.len() as u64,
            sha256: actual,
            verified,
            file_path: target,
            installed_at: now_ms,
        };

        let mut manifest = match read_json_tolerant::<ModelManifest>(&self.manifest_path)? {
            ReadOutcome::Loaded(m) => m,
            _ => ModelManifest::default(),
        };
        manifest.models.retain(|m| m.id != safe_id);
        manifest.models.push(record.clone());
        write_json_atomic(&self.manifest_path, &manifest)?;
        Ok(record)
    }

    pub fn remove(&self, id: &str) -> CoreResult<()> {
        let mut manifest = match read_json_tolerant::<ModelManifest>(&self.manifest_path)? {
            ReadOutcome::Loaded(m) => m,
            _ => return Err(CoreError::NotFound(PathBuf::from(id))),
        };
        let pos = manifest
            .models
            .iter()
            .position(|m| m.id == id)
            .ok_or_else(|| CoreError::NotFound(PathBuf::from(id)))?;
        let removed = manifest.models.remove(pos);
        if removed.file_path.parent() == Some(Path::new(&self.models_dir)) && removed.file_path.exists() {
            std::fs::remove_file(&removed.file_path)
                .map_err(|e| CoreError::io(&removed.file_path, e))?;
        }
        write_json_atomic(&self.manifest_path, &manifest)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fake_gguf() -> Vec<u8> {
        let mut v = b"GGUF".to_vec();
        v.extend_from_slice(&3u32.to_le_bytes());
        v.extend_from_slice(b"model-payload");
        v
    }

    #[test]
    fn enforces_trusted_hosts_and_loopback_runtime() {
        assert_eq!(
            validate_trusted_download_url("https://huggingface.co/bartowski/gemma.gguf").unwrap(),
            "huggingface.co"
        );
        assert!(validate_trusted_download_url("http://huggingface.co/gemma.gguf").is_err());
        assert!(validate_trusted_download_url("https://evil.example/gemma.gguf").is_err());

        assert!(validate_loopback_runtime_url("http://127.0.0.1:8080/v1").is_ok());
        assert!(validate_loopback_runtime_url("http://localhost:11434").is_ok());
        assert!(validate_loopback_runtime_url("https://api.openai.com/v1").is_err());
    }

    #[test]
    fn checksum_mismatch_preserves_existing_model() {
        let dir = tempfile::tempdir().unwrap();
        let store = ModelStore::new(dir.path());
        let data = fake_gguf();
        let hash = sha256_hex(&data);

        let m = store
            .import_verified_bytes("gemma-3-1b", "Gemma 3 1B", "Gemma Terms", "huggingface.co", &data, Some(&hash), 1)
            .unwrap();
        assert!(m.verified);

        let err = store.import_verified_bytes(
            "gemma-3-1b",
            "Gemma 3 1B",
            "Gemma Terms",
            "huggingface.co",
            &data,
            Some("0000000000000000000000000000000000000000000000000000000000000000"),
            2,
        );
        assert!(matches!(err, Err(CoreError::IntegrityMismatch)));
        // Original verified file remains intact.
        assert_eq!(std::fs::read(&m.file_path).unwrap(), data);
    }
}
