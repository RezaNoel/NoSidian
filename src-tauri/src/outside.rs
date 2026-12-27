//! What other apps ask of this one: files opened with NoSidian and
//! `nosidian://` (and, when turned on, `obsidian://`) links.
//!
//! The window may not listen yet when a request comes in, so requests wait in
//! a queue; the window empties it at the start and after each `outside` event.

use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager, State};

use crate::commands::CmdResult;

#[derive(Default)]
pub struct Requests {
    waiting: Mutex<Vec<String>>,
    /// Everything asked so far: the only files outside the vault that may be read.
    handed: Mutex<Vec<String>>,
}

/// Links and files among a program's arguments; relative files start from `cwd`.
fn requests_in(args: &[String], cwd: &std::path::Path) -> Vec<String> {
    args.iter()
        .skip(1)
        .filter(|a| !a.starts_with('-'))
        .filter_map(|a| {
            if is_link(a) {
                return Some(a.clone());
            }
            let file = cwd.join(a);
            file.is_file().then(|| file.to_string_lossy().into_owned())
        })
        .collect()
}

fn is_link(a: &str) -> bool {
    let a = a.to_ascii_lowercase();
    a.starts_with("nosidian:") || a.starts_with("obsidian:")
}

fn push(app: &AppHandle, new: Vec<String>) {
    if new.is_empty() {
        return;
    }
    let state = app.state::<Requests>();
    if let Ok(mut handed) = state.handed.lock() {
        handed.extend(new.iter().cloned());
    }
    if let Ok(mut q) = state.waiting.lock() {
        q.extend(new);
    }
    let _ = app.emit_to("main", "outside", ());
}

/// The requests that came in since the last call.
#[tauri::command]
pub fn outside_requests(state: State<'_, Requests>) -> Vec<String> {
    state.waiting.lock().map(|mut q| std::mem::take(&mut *q)).unwrap_or_default()
}

/// The text of a file that was opened with NoSidian and lies outside the vault.
/// Only notes, and only through a path the system handed over.
#[tauri::command(async)]
pub fn outside_read(state: State<'_, Requests>, path: std::path::PathBuf) -> CmdResult<String> {
    let known = path.extension().and_then(|e| e.to_str()).is_some_and(|e| matches!(e.to_ascii_lowercase().as_str(), "md" | "markdown" | "txt" | "canvas"));
    let handed = state.handed.lock().is_ok_and(|h| h.iter().any(|p| path == std::path::Path::new(p)));
    if !known || !handed {
        return Err(crate::commands::internal("not a note"));
    }
    std::fs::read(&path).map(|b| String::from_utf8_lossy(&b).into_owned()).map_err(crate::commands::internal)
}

/// The text on the clipboard, for links that bring a long text that way. The
/// window itself may only read it after a click.
#[tauri::command(async)]
pub fn clipboard_text() -> CmdResult<String> {
    #[cfg(desktop)]
    return arboard::Clipboard::new().and_then(|mut c| c.get_text()).map_err(crate::commands::internal);
    #[cfg(mobile)]
    Err(crate::commands::internal("not here"))
}

/// Let NoSidian answer `obsidian://` links on this computer, or stop it.
#[tauri::command(async)]
pub fn outside_links(app: AppHandle, obsidian: bool) -> CmdResult<()> {
    #[cfg(any(windows, target_os = "linux"))]
    {
        use tauri_plugin_deep_link::DeepLinkExt;
        let link = app.deep_link();
        if obsidian {
            link.register("obsidian").map_err(crate::commands::internal)?;
        } else if link.is_registered("obsidian").unwrap_or(false) {
            link.unregister("obsidian").map_err(crate::commands::internal)?;
        }
    }
    #[cfg(not(any(windows, target_os = "linux")))]
    let _ = (app, obsidian);
    Ok(())
}

/// Requests this copy of the app was started with.
pub fn at_start(app: &AppHandle) {
    #[allow(unused_imports)] // Linux needs none of it at the start.
    use tauri_plugin_deep_link::DeepLinkExt;
    #[cfg(desktop)]
    {
        let cwd = std::env::current_dir().unwrap_or_default();
        push(app, requests_in(&std::env::args().collect::<Vec<_>>(), &cwd));
        // A copy without an installer has no entry for its links yet.
        #[cfg(all(windows, not(debug_assertions)))]
        let _ = app.deep_link().register("nosidian");
    }
    #[cfg(not(desktop))]
    if let Ok(Some(urls)) = app.deep_link().get_current() {
        push(app, urls.iter().map(ToString::to_string).collect());
    }
    // macOS and Android hand links to the running app; elsewhere they come as arguments.
    #[cfg(any(target_os = "macos", not(desktop)))]
    {
        let handle = app.clone();
        app.deep_link().on_open_url(move |e| push(&handle, e.urls().iter().map(ToString::to_string).collect()));
    }
}

/// The app was started again while it runs: take over what the new copy was asked.
#[cfg(desktop)]
pub fn second_start(app: &AppHandle, args: Vec<String>, cwd: String) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
    push(app, requests_in(&args, std::path::Path::new(&cwd)));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_links_and_files() {
        let dir = std::env::temp_dir().join(format!("nosidian-args-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("a.md"), "x").unwrap();
        let args = ["nosidian", "--flag", "a.md", "missing.md", "obsidian://open?vault=A"].map(String::from);
        let got = requests_in(&args, &dir);
        assert_eq!(got, [dir.join("a.md").to_string_lossy().into_owned(), "obsidian://open?vault=A".into()]);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
