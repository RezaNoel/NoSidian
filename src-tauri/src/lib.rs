//! Tauri entry point: wires the platform-independent core to the UI through
//! a small set of commands. Shared by desktop (`main.rs`) and mobile.

pub mod bridge;
#[cfg(windows)]
mod native_memory;

#[tauri::command]
async fn studio_memory(window: tauri::WebviewWindow) -> Result<String, String> {
    #[cfg(windows)]
    return native_memory::report(window).await;
    #[cfg(not(windows))]
    {
        let _ = window;
        Err("Windows only".into())
    }
}
mod commands;
mod video;
mod google;
mod updates;
mod windows_update;
mod github;
mod sync;
mod site;
mod site_check;

use std::sync::Mutex;

use std::path::PathBuf;

use nosidian_core::index::VaultIndex;
use nosidian_core::ConfigStore;
use tauri::Manager;

pub struct AppState {
    pub config: Mutex<ConfigStore>,
    /// Search/link index of the active vault, built on first use.
    pub index: Mutex<Option<(PathBuf, VaultIndex)>>,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let context = tauri::generate_context!();
    #[cfg(all(windows, feature = "native-benchmark"))]
    let context = if isolated_probe() {
        let mut isolated = context;
        isolated.config_mut().identifier = format!("app.nosidian.bench.p{}", std::process::id());
        isolated
    } else { context };
    #[cfg(windows)]
    windows_update::wait_for_previous_process();
    let builder = tauri::Builder::default().plugin(tauri_plugin_dialog::init()).plugin(tauri_plugin_opener::init()).plugin(tauri_plugin_notification::init());
    #[cfg(target_os = "android")]
    let builder = builder.plugin(tauri_plugin_sharekit::init()).plugin(tauri_plugin_nosidian_device::init());
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build()).plugin(tauri_plugin_process::init());
    builder
        .manage(bridge::McpBridge::default())
        .manage(google::Google::default())
        .manage(sync::SyncRunner::default())
        .manage(github::GitHub::default())
        .setup(|app| {
            let dir = app.path().app_config_dir()?;
            app.manage(AppState {
                config: Mutex::new(ConfigStore::new(dir)),
                index: Mutex::new(None),
            });
            open_main_window(app)?;
            #[cfg(windows)]
            windows_update::finish();
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            studio_memory,
            video::video_origin,
            commands::get_config,
            commands::save_config,
            commands::enabled_modules,
            commands::default_vault_parent,
            commands::create_vault,
            commands::open_vault,
            commands::load_profile,
            commands::save_profile,
            commands::vault_scan,
            commands::note_read,
            commands::notes_read_many,
            commands::note_write,
            commands::note_create,
            commands::folder_create,
            commands::entry_rename,
            commands::entry_trash,
            commands::open_sample_vault,
            commands::asset_write,
            commands::asset_read,
            commands::asset_delete,
            commands::index_rebuild,
            commands::index_search,
            commands::index_tags,
            commands::index_links,
            commands::index_summaries,
            commands::store_read,
            commands::store_write,
            commands::app_store_read,
            commands::app_store_write,
            commands::history_list,
            commands::history_snapshot,
            commands::history_read,
            commands::attachments_list,
            commands::file_read,
            commands::file_write,
            commands::files_import,
            commands::file_add,
            commands::export_text,
            commands::export_bytes,
            google::google_status,
            google::google_connect,
            google::google_cancel,
            google::google_paste_redirect,
            google::google_disconnect,
            google::google_request,
            sync::sync_info,
            sync::sync_configure,
            sync::sync_run,
            sync::sync_remote_vaults,
            sync::webdav_connect,
            sync::webdav_disconnect,
            site::site_publish,
            site::site_files,
            site_check::site_github_check,
            site_check::site_github_fix,
            site_check::site_github_run,
            github::github_status,
            github::github_start,
            github::github_wait,
            github::github_cancel,
            sync::sync_cancel,
            sync::sync_restore_trash,
            github::github_disconnect,
            commands::vault_backup,
            commands::reveal_in_os,
            commands::files_move_in,
            commands::open_external_file,
            commands::youtube_info,
            commands::page_fetch,
            commands::translate_fetch,
            commands::stream_resolve,
            updates::update_latest_release,
            updates::update_download_apk,
            windows_update::check_windows_exe,
            windows_update::install_windows_exe,
            commands::share_temp_file,
            commands::entry_abs_path,
            bridge::terminal_exec,
            bridge::mcp_start,
            bridge::mcp_stop,
            bridge::mcp_respond,
        ])
        .run(context)
        .expect("error while running NoSidian");
}

/// The main window is built here rather than from the config alone, so that
/// links an embedded player opens in a new window (YouTube's "Watch on
/// YouTube", Spotify's "Open app") go to the system browser or app instead of
/// being dropped.
fn open_main_window(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == "main")
        .cloned()
        .ok_or("the main window is missing from tauri.conf.json")?;
    #[cfg(windows)]
    let mut config = config;
    #[cfg(windows)]
    if std::env::var("NOSIDIAN_SOFTWARE_RENDERING").as_deref() == Ok("1") {
        config.additional_browser_args.get_or_insert_default().push_str(" --disable-gpu");
    }
    let builder = tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?;
    #[cfg(windows)]
    let builder = match std::env::var("NOSIDIAN_NATIVE_IDLE_MS").ok().and_then(|s| s.parse::<u32>().ok()) {
        Some(ms) => {
            let motion = std::env::var("NOSIDIAN_NO_MOTION").as_deref() == Ok("1");
            let effects = std::env::var("NOSIDIAN_NO_EFFECTS").as_deref() == Ok("1");
            let lazy = std::env::var("NOSIDIAN_LAZY_TABS").as_deref() == Ok("1");
            let diagnostics = std::env::var("NOSIDIAN_SHOW_MEMORY").as_deref() == Ok("1");
            builder.initialization_script(format!(
                "window.__nosidianReturn = {ms}; window.__nosidianAppearance = {{motion: {motion}, effects: {effects}}};
                 window.__nosidianLazyTabs = {lazy}; window.__nosidianMetrics = {diagnostics};"
            ))
        }
        None => builder,
    };
    #[cfg(desktop)]
    let builder = {
        let handle = app.handle().clone();
        builder.on_new_window(move |url, _features| {
            if matches!(url.scheme(), "http" | "https" | "mailto" | "tel") {
                use tauri_plugin_opener::OpenerExt;
                let _ = handle.opener().open_url(url.as_str(), None::<&str>);
            }
            tauri::webview::NewWindowResponse::Deny
        })
    };
    let window = builder.build()?;
    #[cfg(all(windows, feature = "native-benchmark"))]
    if isolated_probe() {
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_secs(12));
            let _ = window.close();
        });
    }
    #[cfg(not(all(windows, feature = "native-benchmark")))]
    let _ = window;
    Ok(())
}

#[cfg(all(windows, feature = "native-benchmark"))]
fn isolated_probe() -> bool {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.file_name().map(|name| name.eq_ignore_ascii_case("StudioBench.exe")))
        .unwrap_or(false)
}
