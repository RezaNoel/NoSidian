//! Commands callable from the UI. Errors are returned as a language-neutral
//! `{ code, detail }` so the UI shows a translated message without leaking
//! raw local filesystem paths.

use std::path::PathBuf;

use nosidian_core::agent::{read_vault_note, write_vault_note};
use nosidian_core::config::now_ms;
use nosidian_core::{
    AppConfig, CoreError, FontScope, InstalledFont, InstalledLocalModel, ModuleId, Vault,
    VaultWorkspaceProfile,
};
use serde::Serialize;
use tauri::{Manager, State};

use crate::AppState;

#[derive(Debug, Serialize)]
pub struct CommandError {
    code: &'static str,
    detail: String,
}

impl From<CoreError> for CommandError {
    fn from(e: CoreError) -> Self {
        // Return a stable code and sanitized detail so OS paths are not leaked to the webview.
        let detail = match &e {
            CoreError::Io { .. } => "filesystem operation failed".into(),
            CoreError::Json { .. } => "invalid json payload".into(),
            CoreError::AlreadyExists(_) => "target already exists".into(),
            CoreError::NotFound(_) => "target not found".into(),
            CoreError::NotADirectory(_) => "target is not a directory".into(),
            other => other.to_string(),
        };
        CommandError {
            code: e.code(),
            detail,
        }
    }
}

fn internal(_detail: impl ToString) -> CommandError {
    CommandError {
        code: "unknown",
        detail: "internal operation failed".into(),
    }
}

type CmdResult<T> = Result<T, CommandError>;

/// Verify that `vault_root` matches a registered vault in the user's config so
/// an arbitrary path cannot be read or written via profile/agent commands.
fn ensure_registered_vault(state: &State<'_, AppState>, vault_root: &PathBuf) -> CmdResult<PathBuf> {
    let canonical = std::fs::canonicalize(vault_root).map_err(|_| CommandError {
        code: "not-found",
        detail: "vault path not found".into(),
    })?;
    let store = state.config.lock().map_err(internal)?;
    let cfg = store.load()?;
    let registered = cfg.recent_vaults.iter().any(|v| {
        std::fs::canonicalize(&v.path)
            .map(|p| p == canonical)
            .unwrap_or(false)
    }) || cfg
        .active_vault
        .as_ref()
        .and_then(|p| std::fs::canonicalize(p).ok())
        .map(|p| p == canonical)
        .unwrap_or(false);

    if !registered {
        return Err(CoreError::PathOutsideBoundary.into());
    }
    Ok(canonical)
}

#[tauri::command]
pub fn get_config(state: State<'_, AppState>) -> CmdResult<AppConfig> {
    let store = state.config.lock().map_err(internal)?;
    Ok(store.load()?)
}

#[tauri::command]
pub fn save_config(state: State<'_, AppState>, config: AppConfig) -> CmdResult<AppConfig> {
    let store = state.config.lock().map_err(internal)?;
    Ok(store.save(&config)?)
}

#[tauri::command]
pub fn enabled_modules(state: State<'_, AppState>) -> CmdResult<Vec<ModuleId>> {
    let store = state.config.lock().map_err(internal)?;
    Ok(store.load()?.enabled_modules().into_iter().collect())
}

/// Suggested parent folder for new vaults (the user's Documents folder).
#[tauri::command]
pub fn default_vault_parent(app: tauri::AppHandle) -> CmdResult<PathBuf> {
    app.path()
        .document_dir()
        .or_else(|_| app.path().app_data_dir())
        .map_err(internal)
}

fn remember_vault(state: &State<'_, AppState>, vault: &Vault) -> CmdResult<()> {
    let store = state.config.lock().map_err(internal)?;
    let mut cfg = store.load()?;
    cfg.touch_vault(&vault.root, &vault.meta.name, now_ms());
    store.save(&cfg)?;
    Ok(())
}

#[tauri::command]
pub fn create_vault(state: State<'_, AppState>, parent: PathBuf, name: String) -> CmdResult<Vault> {
    let canonical_parent = std::fs::canonicalize(&parent).map_err(|_| CommandError {
        code: "not-found",
        detail: "parent directory not found".into(),
    })?;
    let vault = Vault::create(&canonical_parent, &name, now_ms())?;
    remember_vault(&state, &vault)?;
    Ok(vault)
}

#[tauri::command]
pub fn open_vault(state: State<'_, AppState>, path: PathBuf) -> CmdResult<Vault> {
    let canonical = std::fs::canonicalize(&path).map_err(|_| CommandError {
        code: "not-found",
        detail: "vault folder not found".into(),
    })?;
    let vault = Vault::open(&canonical, now_ms())?;
    remember_vault(&state, &vault)?;
    Ok(vault)
}

#[tauri::command]
pub fn load_profile(state: State<'_, AppState>, vault_root: PathBuf) -> CmdResult<VaultWorkspaceProfile> {
    let verified = ensure_registered_vault(&state, &vault_root)?;
    Ok(VaultWorkspaceProfile::load(&verified)?)
}

#[tauri::command]
pub fn save_profile(
    state: State<'_, AppState>,
    vault_root: PathBuf,
    profile: VaultWorkspaceProfile,
) -> CmdResult<VaultWorkspaceProfile> {
    let verified = ensure_registered_vault(&state, &vault_root)?;
    Ok(profile.save(&verified)?)
}

// ---------- Font Manager commands ----------

#[tauri::command]
pub fn list_installed_fonts(state: State<'_, AppState>) -> CmdResult<Vec<InstalledFont>> {
    let store = state.fonts.lock().map_err(internal)?;
    Ok(store.list()?)
}

#[tauri::command]
pub fn install_font(
    state: State<'_, AppState>,
    file_name: String,
    family_name: String,
    bytes: Vec<u8>,
    scope: FontScope,
    explicit_confirmation: bool,
) -> CmdResult<InstalledFont> {
    let store = state.fonts.lock().map_err(internal)?;
    Ok(store.install(
        &file_name,
        &family_name,
        &bytes,
        scope,
        explicit_confirmation,
        now_ms(),
    )?)
}

#[tauri::command]
pub fn remove_installed_font(
    state: State<'_, AppState>,
    id: String,
    scope: FontScope,
) -> CmdResult<()> {
    let store = state.fonts.lock().map_err(internal)?;
    Ok(store.remove(&id, scope)?)
}

// ---------- Local Model commands ----------

#[tauri::command]
pub fn list_local_models(state: State<'_, AppState>) -> CmdResult<Vec<InstalledLocalModel>> {
    let store = state.models.lock().map_err(internal)?;
    Ok(store.list()?)
}

#[tauri::command]
pub fn remove_local_model(state: State<'_, AppState>, id: String) -> CmdResult<()> {
    let store = state.models.lock().map_err(internal)?;
    Ok(store.remove(&id)?)
}

// ---------- Vault-confined Local Agent commands ----------

#[tauri::command]
pub fn agent_read_note(
    state: State<'_, AppState>,
    vault_root: PathBuf,
    relative_path: String,
) -> CmdResult<String> {
    let verified = ensure_registered_vault(&state, &vault_root)?;
    Ok(read_vault_note(&verified, &relative_path)?)
}

#[tauri::command]
pub fn agent_write_note(
    state: State<'_, AppState>,
    vault_root: PathBuf,
    relative_path: String,
    content: String,
    explicit_confirmation: bool,
) -> CmdResult<String> {
    let verified = ensure_registered_vault(&state, &vault_root)?;
    let _saved = write_vault_note(&verified, &relative_path, &content, explicit_confirmation)?;
    Ok(relative_path)
}
