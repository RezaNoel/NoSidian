//! Asks GitHub which NoSidian release is the newest, and (on Android)
//! downloads its APK for the system installer.
//!
//! Safety:
//! - Only this repository's releases are read, over HTTPS.
//! - The APK must come from this repository's release download address and
//!   must match the SHA-256 digest GitHub lists for it; anything else is
//!   refused before it reaches the installer.
//! - Android itself installs an update only when it is signed with the same
//!   key as the installed app, and always asks the user first.

use serde::Serialize;

use crate::commands::{internal, CmdResult, CommandError};

const REPO: &str = "RezaNoel/NoSidian";
const MAX_APK_BYTES: u64 = 300 * 1024 * 1024;

#[derive(Debug, Serialize)]
pub struct ReleaseInfo {
    /// The installed version, for example "1.2.0".
    current: String,
    /// The newest published version.
    latest: String,
    newer: bool,
    /// The release page, for people who prefer to download by hand.
    page: String,
    /// The APK for this phone (Android only).
    apk: Option<ApkAsset>,
}

#[derive(Debug, Serialize)]
pub struct ApkAsset {
    url: String,
    sha256: String,
    size: u64,
}

fn parse_version(v: &str) -> Option<(u64, u64, u64)> {
    let v = v.trim().trim_start_matches('v');
    let core = v.split(['-', '+']).next()?;
    let mut it = core.split('.').map(|p| p.parse::<u64>().ok());
    let out = (it.next()??, it.next()??, it.next().unwrap_or(Some(0))?);
    if it.next().is_some() {
        return None;
    }
    Some(out)
}

fn is_newer(latest: &str, current: &str) -> bool {
    match (parse_version(latest), parse_version(current)) {
        (Some(a), Some(b)) => a > b,
        _ => false,
    }
}

/// The APK built for this phone's processor.
fn apk_name() -> &'static str {
    if cfg!(target_arch = "arm") {
        "NoSidian-android-old.apk"
    } else {
        "NoSidian-android.apk"
    }
}

fn download_prefix() -> String {
    format!("https://github.com/{REPO}/releases/download/")
}

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout_connect(std::time::Duration::from_secs(15))
        .timeout_read(std::time::Duration::from_secs(60))
        .redirects(5)
        .user_agent("NoSidian-updater")
        .build()
}

/// The newest published release, compared with the installed version.
#[tauri::command]
pub async fn update_latest_release(app: tauri::AppHandle) -> CmdResult<ReleaseInfo> {
    let current = app.package_info().version.to_string();
    tauri::async_runtime::spawn_blocking(move || {
        let body: serde_json::Value = agent()
            .get(&format!("https://api.github.com/repos/{REPO}/releases/latest"))
            .set("Accept", "application/vnd.github+json")
            .call()
            .map_err(|e| CommandError { code: "network", detail: e.to_string() })?
            .into_json()
            .map_err(internal)?;
        let tag = body["tag_name"].as_str().unwrap_or_default();
        let latest = tag.trim_start_matches('v').to_string();
        if parse_version(&latest).is_none() {
            return Err(CommandError { code: "unknown", detail: format!("unexpected release tag {tag:?}") });
        }
        let page = body["html_url"]
            .as_str()
            .filter(|u| u.starts_with(&format!("https://github.com/{REPO}/releases/")))
            .map(str::to_string)
            .unwrap_or_else(|| format!("https://github.com/{REPO}/releases/latest"));
        let apk = if cfg!(target_os = "android") {
            body["assets"].as_array().and_then(|assets| {
                assets.iter().find(|a| a["name"].as_str() == Some(apk_name())).and_then(|a| {
                    let url = a["browser_download_url"].as_str()?;
                    let sha256 = a["digest"].as_str()?.strip_prefix("sha256:")?;
                    (url.starts_with(&download_prefix()) && sha256.len() == 64 && sha256.bytes().all(|b| b.is_ascii_hexdigit())).then(|| ApkAsset {
                        url: url.to_string(),
                        sha256: sha256.to_ascii_lowercase(),
                        size: a["size"].as_u64().unwrap_or(0),
                    })
                })
            })
        } else {
            None
        };
        Ok(ReleaseInfo { newer: is_newer(&latest, &current), current, latest, page, apk })
    })
    .await
    .map_err(internal)?
}

/// Downloads a release APK into the app's cache and checks its digest.
/// Returns the file path, which the Android installer command then opens.
#[tauri::command]
pub async fn update_download_apk(app: tauri::AppHandle, url: String, sha256: String) -> CmdResult<String> {
    use sha2::{Digest, Sha256};
    use std::io::{Read, Write};
    use tauri::Manager;

    let sha256 = sha256.to_ascii_lowercase();
    if !url.starts_with(&download_prefix()) || !url.ends_with(".apk") || url.contains("..") || sha256.len() != 64 || !sha256.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(CommandError { code: "invalid-path", detail: url });
    }
    let dir = app.path().app_cache_dir().map_err(internal)?.join("updates");
    tauri::async_runtime::spawn_blocking(move || {
        // Only one update file is kept.
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).map_err(internal)?;
        let part = dir.join("NoSidian-update.part");
        let done = dir.join("NoSidian-update.apk");

        let res = agent().get(&url).call().map_err(|e| CommandError { code: "network", detail: e.to_string() })?;
        let mut reader = res.into_reader().take(MAX_APK_BYTES + 1);
        let mut file = std::fs::File::create(&part).map_err(internal)?;
        let mut hasher = Sha256::new();
        let mut buf = vec![0u8; 64 * 1024];
        let mut total: u64 = 0;
        loop {
            let n = reader.read(&mut buf).map_err(|e| CommandError { code: "network", detail: e.to_string() })?;
            if n == 0 {
                break;
            }
            total += n as u64;
            if total > MAX_APK_BYTES {
                let _ = std::fs::remove_file(&part);
                return Err(CommandError { code: "unknown", detail: "the download is too large".into() });
            }
            hasher.update(&buf[..n]);
            file.write_all(&buf[..n]).map_err(internal)?;
        }
        file.sync_all().map_err(internal)?;
        drop(file);
        let got: String = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect();
        if got != sha256 {
            let _ = std::fs::remove_file(&part);
            return Err(CommandError { code: "update-mismatch", detail: "the downloaded file does not match the release".into() });
        }
        std::fs::rename(&part, &done).map_err(internal)?;
        Ok(done.to_string_lossy().into_owned())
    })
    .await
    .map_err(internal)?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_versions() {
        assert!(is_newer("1.3.0", "1.2.0"));
        assert!(is_newer("v1.10.0", "1.9.9"));
        assert!(!is_newer("1.2.0", "1.2.0"));
        assert!(!is_newer("1.1.9", "1.2.0"));
        assert!(!is_newer("garbage", "1.2.0"));
        assert_eq!(parse_version("2.0"), Some((2, 0, 0)));
        assert_eq!(parse_version("1.2.3-beta"), Some((1, 2, 3)));
    }
}
