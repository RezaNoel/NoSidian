//! Tauri entry point: wires the platform-independent core to the UI through
//! a small, audited set of commands. Shared by desktop (`main.rs`) and mobile.

mod commands;

use std::sync::Mutex;

use nosidian_core::{ConfigStore, FontStore, ModelStore};
use tauri::Manager;

pub struct AppState {
    pub config: Mutex<ConfigStore>,
    pub fonts: Mutex<FontStore>,
    pub models: Mutex<ModelStore>,
}

fn macos_user_fonts_dir(app: &tauri::App) -> Option<std::path::PathBuf> {
    #[cfg(target_os = "macos")]
    {
        app.path()
            .home_dir()
            .ok()
            .map(|h| h.join("Library").join("Fonts"))
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        None
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let config_dir = app.path().app_config_dir()?;
            let data_dir = app.path().app_data_dir()?;
            let mac_fonts = macos_user_fonts_dir(app);
            app.manage(AppState {
                config: Mutex::new(ConfigStore::new(config_dir)),
                fonts: Mutex::new(FontStore::new(data_dir.clone(), mac_fonts)),
                models: Mutex::new(ModelStore::new(data_dir)),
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
            commands::list_installed_fonts,
            commands::install_font,
            commands::remove_installed_font,
            commands::list_local_models,
            commands::remove_local_model,
            commands::agent_read_note,
            commands::agent_write_note,
        ])
        .run(tauri::generate_context!())
        .expect("error while running NoSidian");
}
