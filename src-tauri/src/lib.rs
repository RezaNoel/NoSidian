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
mod cli;
mod commands;
mod video;
mod google;
mod outside;
mod updates;
mod windows_update;
mod github;
mod sync;
mod site;
mod site_check;
mod watch;
mod web_viewer;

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
    let builder = tauri::Builder::default();
    // One copy of the app at a time. This plugin has to come first.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(outside::second_start));
    let builder = builder.plugin(tauri_plugin_deep_link::init()).plugin(tauri_plugin_dialog::init()).plugin(tauri_plugin_opener::init()).plugin(tauri_plugin_notification::init());
    #[cfg(target_os = "android")]
    let builder = builder.plugin(tauri_plugin_sharekit::init()).plugin(tauri_plugin_nosidian_device::init());
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build()).plugin(tauri_plugin_process::init());
    builder
        .manage(bridge::McpBridge::default())
        .manage(cli::CliBridge::default())
        .manage(outside::Requests::default())
        .manage(google::Google::default())
        .manage(watch::VaultWatch::default())
        .manage(sync::SyncRunner::default())
        .manage(github::GitHub::default())
        .setup(|app| {
            let dir = app.path().app_config_dir()?;
            app.manage(AppState {
                config: Mutex::new(ConfigStore::new(dir)),
                index: Mutex::new(None),
            });
            open_main_window(app)?;
            outside::at_start(app.handle());
            #[cfg(windows)]
            windows_update::finish();
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            studio_memory,
            open_note_window,
            outside::outside_requests,
            outside::outside_read,
            outside::outside_links,
            outside::clipboard_text,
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
            commands::trash_list,
            commands::trash_read,
            commands::trash_restore,
            commands::trash_purge,
            commands::open_sample_vault,
            commands::asset_write,
            commands::asset_read,
            commands::asset_delete,
            commands::index_rebuild,
            commands::index_touch,
            commands::index_aliases,
            commands::index_unresolved,
            watch::vault_watch,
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
            commands::history_clear,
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
            sync::sync_seal,
            sync::sync_unseal,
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
            github::github_sharing,
            github::github_invite,
            github::github_uninvite,
            github::github_invitations,
            github::github_answer,
            commands::vault_backup,
            commands::reveal_in_os,
            commands::files_move_in,
            commands::open_external_file,
            commands::youtube_info,
            commands::page_fetch,
            commands::web_request,
            commands::translate_fetch,
            commands::stream_resolve,
            updates::update_latest_release,
            updates::update_download_apk,
            windows_update::check_windows_exe,
            windows_update::install_windows_exe,
            commands::share_temp_file,
            commands::entry_abs_path,
            web_viewer::web_view_show,
            web_viewer::web_view_hide,
            web_viewer::web_view_do,
            web_viewer::web_view_url,
            web_viewer::web_view_html,
            bridge::terminal_exec,
            bridge::mcp_start,
            bridge::mcp_stop,
            bridge::mcp_respond,
            cli::cli_start,
            cli::cli_stop,
            cli::cli_respond,
            cli::cli_place,
            cli::cli_install,
        ])
        .run(context)
        .expect("error while running NoSidian");
}

/// The main window is built here rather than from the config alone, so that
/// links an embedded player opens in a new window (YouTube's "Watch on
/// YouTube", Spotify's "Open app") go to the system browser or app instead of
/// being dropped.
fn open_main_window(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    open_window(app.handle(), None)
}

/// A window with one note in it. Windows need the command to be async: a
/// window built on the main thread's turn never finishes there.
#[cfg(desktop)]
#[tauri::command(async)]
fn open_note_window(app: tauri::AppHandle, path: String, title: String) -> Result<(), String> {
    open_window(&app, Some((path, title))).map_err(|e| e.to_string())
}
#[cfg(not(desktop))]
#[tauri::command(async)]
fn open_note_window(path: String, title: String) -> Result<(), String> {
    let _ = (path, title);
    Err("one window only on this device".into())
}

/// The main window, or with `note` (path and title) a window of its own for a note.
fn open_window(app: &tauri::AppHandle, note: Option<(String, String)>) -> Result<(), Box<dyn std::error::Error>> {
    #[allow(unused_mut)]
    let mut config = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == "main")
        .cloned()
        .ok_or("the main window is missing from tauri.conf.json")?;
    #[cfg(desktop)]
    if let Some((path, title)) = &note {
        let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
        config.label = format!("note-{stamp}");
        config.title = title.clone();
        config.width = 900.0;
        config.height = 760.0;
        config.min_width = Some(360.0);
        config.min_height = Some(320.0);
        config.url = tauri::WebviewUrl::App(format!("index.html?pop={}", encode(path)).into());
    }
    let _ = &note;
    #[cfg(windows)]
    if std::env::var("NOSIDIAN_SOFTWARE_RENDERING").as_deref() == Ok("1") {
        config.additional_browser_args.get_or_insert_default().push_str(" --disable-gpu");
    }
    let builder = tauri::WebviewWindowBuilder::from_config(app, &config)?;
    #[cfg(windows)]
    let builder = match std::env::var("NOSIDIAN_NATIVE_IDLE_MS").ok().filter(|_| note.is_none()).and_then(|s| s.parse::<u32>().ok()) {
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
        let handle = app.clone();
        builder.on_new_window(move |url, _features| {
            if matches!(url.scheme(), "http" | "https" | "mailto" | "tel") {
                use tauri_plugin_opener::OpenerExt;
                let _ = handle.opener().open_url(url.as_str(), None::<&str>);
            }
            tauri::webview::NewWindowResponse::Deny
        })
    };
    let window = builder.build()?;
    #[cfg(windows)]
    native_memory::use_low_memory_target(&window);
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

/// Percent-encode a path for a query string.
#[cfg(desktop)]
fn encode(text: &str) -> String {
    text.bytes().fold(String::new(), |mut out, b| {
        if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { out.push(b as char) } else { out.push_str(&format!("%{b:02X}")) }
        out
    })
}
