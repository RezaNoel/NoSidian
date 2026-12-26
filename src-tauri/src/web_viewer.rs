//! Web viewer: a web page shown in a tab beside the notes (desktop only).
//!
//! Each page is a native web view laid over the tab's area. It is made with
//! `wry` directly rather than as a Tauri webview, so a page never gets
//! Tauri's IPC: nothing a site runs can reach the vault or the app's
//! commands. Pages keep their cookies in a folder of their own.

use serde::Deserialize;

use crate::commands::{CmdResult, CommandError};

/// Where the page goes, in physical pixels of the main window.
#[derive(Debug, Clone, Copy, Deserialize)]
pub struct Area {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

/// Something to do with an open page.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "kebab-case", tag = "do")]
pub enum Action {
    Go { url: String },
    Back,
    Forward,
    Reload,
    Stop,
    Zoom { factor: f64 },
    Focus,
    Close,
}

fn unavailable(detail: impl ToString) -> CommandError {
    CommandError { code: "web-viewer".into(), detail: detail.to_string() }
}

/// Only web pages are opened: never files, the app itself or scripts.
fn is_web(url: &str) -> bool {
    let u = url.trim_start().to_ascii_lowercase();
    u.starts_with("https://") || u.starts_with("http://")
}

/// Show page `id` in `area`, opening it at `url` the first time. The other pages are hidden.
/// `block_ads` only counts when the page is opened.
#[tauri::command]
pub async fn web_view_show(app: tauri::AppHandle, id: String, url: String, area: Area, block_ads: bool) -> CmdResult<()> {
    if !is_web(&url) {
        return Err(unavailable("not a web address"));
    }
    imp::on_main(&app, move |app| imp::show(app, id, url, area, block_ads)).await
}

/// Hide every page (another tab, or a menu over the page).
#[tauri::command]
pub async fn web_view_hide(app: tauri::AppHandle) -> CmdResult<()> {
    imp::on_main(&app, |_| imp::hide()).await
}

#[tauri::command]
pub async fn web_view_do(app: tauri::AppHandle, id: String, action: Action) -> CmdResult<()> {
    if matches!(&action, Action::Go { url } if !is_web(url)) {
        return Err(unavailable("not a web address"));
    }
    imp::on_main(&app, move |_| imp::act(&id, action)).await
}

/// The address the page is at now.
#[tauri::command]
pub async fn web_view_url(app: tauri::AppHandle, id: String) -> CmdResult<String> {
    imp::on_main(&app, move |_| imp::url(&id)).await
}

/// The page's HTML as it stands, for the reading view and for saving it as a note.
#[tauri::command]
pub async fn web_view_html(app: tauri::AppHandle, id: String) -> CmdResult<String> {
    let (tx, rx) = std::sync::mpsc::channel::<String>();
    imp::on_main(&app, move |_| imp::html(&id, tx)).await?;
    tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(std::time::Duration::from_secs(10)))
        .await
        .map_err(unavailable)?
        .map_err(unavailable)
        // The script's result comes as JSON.
        .and_then(|json| serde_json::from_str::<String>(&json).map_err(unavailable))
}

#[cfg(any(target_os = "android", target_os = "ios"))]
mod imp {
    use super::*;
    pub async fn on_main<T: Send + 'static>(_app: &tauri::AppHandle, _f: impl FnOnce(&tauri::AppHandle) -> CmdResult<T> + Send + 'static) -> CmdResult<T> {
        Err(unavailable("not on phones"))
    }
    pub fn show(_: &tauri::AppHandle, _: String, _: String, _: Area, _: bool) -> CmdResult<()> { Ok(()) }
    pub fn hide() -> CmdResult<()> { Ok(()) }
    pub fn act(_: &str, _: Action) -> CmdResult<()> { Ok(()) }
    pub fn url(_: &str) -> CmdResult<String> { Ok(String::new()) }
    pub fn html(_: &str, _: std::sync::mpsc::Sender<String>) -> CmdResult<()> { Ok(()) }
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
mod imp {
    use std::cell::RefCell;
    use std::collections::HashMap;
    use std::sync::mpsc::Sender;

    use serde::Serialize;
    use tauri::{Emitter, Manager};
    use wry::dpi::{PhysicalPosition, PhysicalSize};
    use wry::{NewWindowResponse, PageLoadEvent, Rect, WebContext, WebView, WebViewBuilder};

    use super::*;

    #[derive(Default)]
    struct Pages {
        open: HashMap<String, WebView>,
        shown: Option<String>,
        context: Option<WebContext>,
    }

    thread_local! {
        /// Web views live on the main thread only.
        static PAGES: RefCell<Pages> = RefCell::default();
    }

    /// Told to the UI: `kind` is "url", "title", "loading", "loaded" or "open" (a link for a new tab).
    #[derive(Clone, Serialize)]
    struct PageEvent<'a> {
        id: &'a str,
        kind: &'a str,
        value: String,
    }

    pub async fn on_main<T: Send + 'static>(app: &tauri::AppHandle, f: impl FnOnce(&tauri::AppHandle) -> CmdResult<T> + Send + 'static) -> CmdResult<T> {
        let (tx, rx) = std::sync::mpsc::channel();
        let handle = app.clone();
        app.run_on_main_thread(move || {
            let _ = tx.send(f(&handle));
        })
        .map_err(unavailable)?;
        tauri::async_runtime::spawn_blocking(move || rx.recv()).await.map_err(unavailable)?.map_err(unavailable)?
    }

    fn rect(a: Area) -> Rect {
        Rect {
            position: PhysicalPosition::new(a.x, a.y).into(),
            size: PhysicalSize::new(a.width.max(1), a.height.max(1)).into(),
        }
    }

    pub fn show(app: &tauri::AppHandle, id: String, url: String, area: Area, block_ads: bool) -> CmdResult<()> {
        let known = PAGES.with_borrow(|p| p.open.contains_key(&id));
        if !known {
            // Not inside a borrow: making a web view can run other events first.
            let mut context = PAGES
                .with_borrow_mut(|p| p.context.take())
                .unwrap_or_else(|| WebContext::new(app.path().app_local_data_dir().ok().map(|d| d.join("web-viewer"))));
            let made = open(app, &mut context, &id, &url, area, block_ads);
            PAGES.with_borrow_mut(|p| p.context = Some(context));
            let view = made?;
            PAGES.with_borrow_mut(|p| p.open.insert(id.clone(), view));
        }
        PAGES.with_borrow_mut(|p| {
            if p.shown.as_deref() != Some(&id) {
                if let Some(old) = p.shown.take().and_then(|o| p.open.get(&o)) {
                    let _ = old.set_visible(false);
                }
            }
            if let Some(view) = p.open.get(&id) {
                view.set_bounds(rect(area)).map_err(unavailable)?;
                if p.shown.is_none() {
                    view.set_visible(true).map_err(unavailable)?;
                    p.shown = Some(id);
                }
            }
            Ok(())
        })
    }

    fn open(app: &tauri::AppHandle, context: &mut WebContext, id: &str, url: &str, area: Area, block_ads: bool) -> CmdResult<WebView> {
        let window = app.get_webview_window("main").ok_or_else(|| unavailable("no window"))?;
        let tell = |kind: &'static str| {
            let (app, id) = (app.clone(), id.to_string());
            move |value: String| {
                let _ = app.emit_to("main", "web-viewer", PageEvent { id: &id, kind, value });
            }
        };
        let (on_url, on_title, on_loading, on_loaded, on_open) = (tell("url"), tell("title"), tell("loading"), tell("loaded"), tell("open"));
        let mut builder = WebViewBuilder::new_with_web_context(context)
            .with_url(url)
            .with_bounds(rect(area))
            .with_visible(false)
            .with_focused(false)
            .with_devtools(false)
            .with_clipboard(true)
            .with_hotkeys_zoom(true)
            .with_back_forward_navigation_gestures(true)
            .with_navigation_handler(|to| is_web(&to) || to.starts_with("about:") || to.starts_with("blob:"))
            .with_document_title_changed_handler(on_title)
            .with_on_page_load_handler(move |event, at| match event {
                PageLoadEvent::Started => {
                    on_loading(String::new());
                    if is_web(&at) {
                        on_url(at);
                    }
                }
                PageLoadEvent::Finished => on_loaded(at),
            })
            .with_new_window_req_handler(move |to, _| {
                if is_web(&to) {
                    on_open(to);
                }
                NewWindowResponse::Deny
            });
        if block_ads {
            builder = builder.with_initialization_script(include_str!("web_viewer_ads.js"));
        }
        builder.build_as_child(&window).map_err(unavailable)
    }

    pub fn hide() -> CmdResult<()> {
        PAGES.with_borrow_mut(|p| match p.shown.take().and_then(|id| p.open.get(&id)) {
            Some(view) => view.set_visible(false).map_err(unavailable),
            None => Ok(()),
        })
    }

    pub fn act(id: &str, action: Action) -> CmdResult<()> {
        if matches!(action, Action::Close) {
            // Dropped outside the borrow, since closing can run other events.
            let gone = PAGES.with_borrow_mut(|p| {
                if p.shown.as_deref() == Some(id) {
                    p.shown = None;
                }
                p.open.remove(id)
            });
            drop(gone);
            return Ok(());
        }
        PAGES.with_borrow(|p| {
            let Some(view) = p.open.get(id) else { return Ok(()) };
            match action {
                Action::Go { url } => view.load_url(&url),
                Action::Back => view.go_back(),
                Action::Forward => view.go_forward(),
                Action::Reload => view.reload(),
                Action::Stop => view.evaluate_script("window.stop()"),
                Action::Zoom { factor } => view.zoom(factor.clamp(0.3, 4.0)),
                Action::Focus => view.focus(),
                Action::Close => Ok(()),
            }
            .map_err(unavailable)
        })
    }

    pub fn url(id: &str) -> CmdResult<String> {
        PAGES.with_borrow(|p| p.open.get(id).ok_or_else(|| unavailable("no page")).and_then(|v| v.url().map_err(unavailable)))
    }

    pub fn html(id: &str, tx: Sender<String>) -> CmdResult<()> {
        PAGES.with_borrow(|p| {
            let view = p.open.get(id).ok_or_else(|| unavailable("no page"))?;
            view.evaluate_script_with_callback("document.documentElement.outerHTML", move |json| {
                let _ = tx.send(json);
            })
            .map_err(unavailable)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_web_addresses_open() {
        assert!(is_web("https://example.com/a?b"));
        assert!(is_web("HTTP://example.com"));
        for bad in ["file:///etc/passwd", "tauri://localhost", "javascript:alert(1)", "data:text/html,x", "example.com", ""] {
            assert!(!is_web(bad), "{bad}");
        }
    }
}
