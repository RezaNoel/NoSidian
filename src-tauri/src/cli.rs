//! The app's side of the command line program (`nosidian-cli`).
//!
//! While the person has it turned on, the app listens on a free port of
//! 127.0.0.1 and writes the port and a random key to `cli.json` in its config
//! folder, which only this user can read. The program sends its words there
//! and the window answers from the open vault.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::Serialize;
use tauri::{Emitter, Manager, State};

use crate::bridge::{Forward, McpBridge, McpRequest};
use crate::commands::{internal, CmdResult, CommandError};

#[derive(Default)]
pub struct CliBridge(McpBridge);

fn door(app: &tauri::AppHandle) -> CmdResult<PathBuf> {
    Ok(app.path().app_config_dir().map_err(internal)?.join("cli.json"))
}

/// Write a file that only this user can read.
fn write_private(path: &Path, text: &str) -> std::io::Result<()> {
    use std::io::Write;
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let _ = std::fs::remove_file(path);
    let mut open = std::fs::OpenOptions::new();
    open.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        open.mode(0o600);
    }
    open.open(path)?.write_all(text.as_bytes())
}

#[tauri::command(async)]
pub fn cli_start(app: tauri::AppHandle, bridge: State<'_, CliBridge>) -> CmdResult<()> {
    let to = app.clone();
    let forward: Forward = Arc::new(move |req: McpRequest| {
        let _ = to.emit_to("main", "cli-request", req);
    });
    let token = format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple());
    bridge.0.stop();
    let port = bridge.0.start(0, token.clone(), forward).map_err(|detail| CommandError { code: "cli-port", detail })?;
    write_private(&door(&app)?, &serde_json::json!({ "port": port, "token": token }).to_string()).map_err(internal)
}

#[tauri::command(async)]
pub fn cli_stop(app: tauri::AppHandle, bridge: State<'_, CliBridge>) -> CmdResult<()> {
    bridge.0.stop();
    let _ = std::fs::remove_file(door(&app)?);
    Ok(())
}

#[tauri::command]
pub fn cli_respond(bridge: State<'_, CliBridge>, id: u64, body: String) -> CmdResult<()> {
    bridge.0.respond(id, body);
    Ok(())
}

#[derive(Serialize)]
pub struct CliPlace {
    /// The program that came with the app; null when this copy has none.
    program: Option<PathBuf>,
    /// A terminal finds it by its name.
    ready: bool,
}

const NAME: &str = if cfg!(windows) { "nosidian-cli.exe" } else { "nosidian-cli" };

fn program() -> Option<PathBuf> {
    let p = std::env::current_exe().ok()?.parent()?.join(NAME);
    p.is_file().then_some(p)
}

/// Where the program goes so that a terminal finds it, on systems other than Windows.
#[cfg(not(windows))]
fn bin_dir() -> CmdResult<PathBuf> {
    std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/bin")).ok_or_else(|| internal("no home folder"))
}

#[cfg(windows)]
fn user_path(set: Option<&str>) -> CmdResult<String> {
    use std::os::windows::process::CommandExt;
    let mut c = std::process::Command::new("powershell");
    c.args(["-NoLogo", "-NoProfile", "-NonInteractive", "-Command"]).creation_flags(0x0800_0000);
    match set {
        // The folder goes in through the environment, so no quoting is needed.
        Some(dir) => c.env("NOSIDIAN_DIR", dir).arg("$p = [Environment]::GetEnvironmentVariable('Path', 'User'); [Environment]::SetEnvironmentVariable('Path', (@($p -split ';' | Where-Object { $_ }) + $env:NOSIDIAN_DIR) -join ';', 'User')"),
        None => c.arg("[Environment]::GetEnvironmentVariable('Path', 'User')"),
    };
    let out = c.output().map_err(internal)?;
    if !out.status.success() {
        return Err(internal(String::from_utf8_lossy(&out.stderr)));
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

fn is_ready(program: &Path) -> bool {
    #[cfg(windows)]
    {
        let dir = program.parent().map(|d| d.to_string_lossy().trim_end_matches('\\').to_lowercase()).unwrap_or_default();
        user_path(None).is_ok_and(|p| p.split(';').any(|x| x.trim_end_matches('\\').to_lowercase() == dir))
    }
    #[cfg(not(windows))]
    {
        // A package may have put it on the path already.
        let found = |dir: PathBuf| dir.join(NAME).is_file();
        program.starts_with("/usr/bin") || bin_dir().is_ok_and(found)
    }
}

#[tauri::command(async)]
pub fn cli_place() -> CliPlace {
    let program = program();
    CliPlace { ready: program.as_deref().is_some_and(is_ready), program }
}

/// Let terminals find the program: its folder joins the user's path on
/// Windows; elsewhere the program is copied to `~/.local/bin`.
#[tauri::command(async)]
pub fn cli_install() -> CmdResult<CliPlace> {
    let from = program().ok_or_else(|| internal("the program is not part of this copy"))?;
    #[cfg(windows)]
    if !is_ready(&from) {
        user_path(from.parent().map(|d| d.to_string_lossy().into_owned()).as_deref())?;
    }
    #[cfg(not(windows))]
    if !from.starts_with("/usr/bin") {
        let dir = bin_dir()?;
        std::fs::create_dir_all(&dir).map_err(internal)?;
        std::fs::copy(&from, dir.join(NAME)).map_err(internal)?;
    }
    Ok(cli_place())
}
