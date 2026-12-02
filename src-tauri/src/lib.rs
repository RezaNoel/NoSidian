//! Tauri entry point: wires the platform-independent core to the UI through
//! a small set of commands. Shared by desktop (`main.rs`) and mobile.

pub mod bridge;
mod commands;
mod google;
mod github;
mod sync;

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
    let builder = tauri::Builder::default().plugin(tauri_plugin_dialog::init()).plugin(tauri_plugin_opener::init());
    #[cfg(target_os = "android")]
    let builder = builder.plugin(tauri_plugin_sharekit::init());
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
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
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
            github::github_status,
            github::github_start,
            github::github_wait,
            github::github_cancel,
            github::github_disconnect,
            commands::vault_backup,
            commands::reveal_in_os,
            commands::files_move_in,
            commands::open_external_file,
            commands::youtube_info,
            commands::share_temp_file,
            commands::entry_abs_path,
            bridge::terminal_exec,
            bridge::mcp_start,
            bridge::mcp_stop,
            bridge::mcp_respond,
        ])
        .run(tauri::generate_context!())
        .expect("error while running NoSidian");
}
