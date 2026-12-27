//! Watches the open vault's folder, so changes other apps make (Obsidian, git,
//! a sync client) reach the index and the UI at once. Desktop only: on phones
//! the UI looks at the folder again when the app comes back to the front.

use std::path::PathBuf;
use std::sync::Mutex;

use tauri::State;

use crate::commands::{active_root, internal, CmdResult};
use crate::AppState;

/// The running watcher and the vault it watches. Dropping it stops it.
#[derive(Default)]
pub struct VaultWatch(Mutex<Option<(PathBuf, imp::Watch)>>);

/// Watch the active vault; false where the system cannot do it.
#[tauri::command(async)]
pub fn vault_watch(app: tauri::AppHandle, state: State<'_, AppState>, watch: State<'_, VaultWatch>) -> CmdResult<bool> {
    let root = active_root(&state)?;
    let mut guard = watch.0.lock().map_err(internal)?;
    if guard.as_ref().is_some_and(|(r, _)| r == &root) {
        return Ok(true);
    }
    *guard = imp::start(app, root.clone()).map(|w| (root, w));
    Ok(guard.is_some())
}

#[cfg(any(target_os = "android", target_os = "ios"))]
mod imp {
    pub struct Watch;
    pub fn start(_app: tauri::AppHandle, _root: std::path::PathBuf) -> Option<Watch> {
        None
    }
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
mod imp {
    use std::collections::BTreeSet;
    use std::path::{Path, PathBuf};
    use std::sync::mpsc::{channel, Receiver, RecvTimeoutError};
    use std::time::{Duration, Instant};

    use nosidian_core::notes::visible_rel;
    use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
    use serde::Serialize;
    use tauri::{Emitter, Manager};

    use crate::commands::touch_index;
    use crate::AppState;

    pub type Watch = RecommendedWatcher;

    /// Wait for this much quiet before telling the UI, but never longer than `LONGEST`.
    const QUIET: Duration = Duration::from_millis(300);
    const LONGEST: Duration = Duration::from_secs(2);
    /// Above this many paths the UI looks at the whole folder instead.
    const MANY: usize = 500;

    #[derive(Debug, Clone, PartialEq, Eq, Serialize)]
    pub struct Change {
        path: String,
        exists: bool,
    }

    #[derive(Clone, Serialize)]
    struct Changes {
        root: PathBuf,
        changes: Vec<Change>,
        many: bool,
    }

    /// Paths changed in one burst of events; `None` when no more events can come.
    fn next_burst(root: &Path, events: &Receiver<notify::Result<Event>>) -> Option<(Vec<Change>, bool)> {
        let mut paths = BTreeSet::new();
        let mut missed = false;
        let mut until: Option<Instant> = None;
        while until.is_none_or(|t| Instant::now() < t) {
            let event = match until {
                None => events.recv().ok()?,
                Some(t) => match events.recv_timeout(QUIET.min(t.saturating_duration_since(Instant::now()))) {
                    Ok(e) => e,
                    Err(RecvTimeoutError::Timeout) => break,
                    Err(RecvTimeoutError::Disconnected) => return None,
                },
            };
            let before = paths.len();
            match event {
                // Reading a file is no change.
                Ok(e) if e.kind.is_access() => continue,
                Ok(e) => {
                    missed |= e.need_rescan();
                    paths.extend(e.paths.iter().filter_map(|p| visible_rel(root, p)));
                }
                Err(_) => missed = true,
            }
            if until.is_none() && (missed || paths.len() > before) {
                until = Some(Instant::now() + LONGEST);
            }
        }
        Some((paths.into_iter().map(|path| Change { exists: root.join(&path).exists(), path }).collect(), missed))
    }

    pub fn start(app: tauri::AppHandle, root: PathBuf) -> Option<Watch> {
        let (send, events) = channel();
        let mut watcher = notify::recommended_watcher(send).ok()?;
        watcher.watch(&root, RecursiveMode::Recursive).ok()?;
        std::thread::spawn(move || {
            while let Some((changes, missed)) = next_burst(&root, &events) {
                let many = missed || changes.len() > MANY;
                if !many {
                    let state = app.state::<AppState>();
                    touch_index(&state, &root, &changes.iter().map(|c| c.path.as_str()).collect::<Vec<_>>());
                }
                let _ = app.emit("vault-changed", Changes { root: root.clone(), changes: if many { Vec::new() } else { changes }, many });
            }
        });
        Some(watcher)
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn reports_other_apps_changes_and_not_reads() {
            let root = std::env::temp_dir().join(format!("nosidian-watch-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(root.join(".nosidian")).unwrap();
            // macOS reports real paths; the temp folder can be behind a link there.
            let root = root.canonicalize().unwrap();
            std::fs::write(root.join("Old.md"), "a").unwrap();
            let (send, events) = channel();
            let mut watcher = notify::recommended_watcher(send).unwrap();
            watcher.watch(&root, RecursiveMode::Recursive).unwrap();
            std::fs::read(root.join("Old.md")).unwrap();
            std::fs::write(root.join(".nosidian/state.json"), "{}").unwrap();
            std::fs::write(root.join("New note.md"), "b").unwrap();
            std::fs::remove_file(root.join("Old.md")).unwrap();
            let (changes, missed) = next_burst(&root, &events).unwrap();
            assert!(!missed);
            let has = |path: &str, exists: bool| changes.contains(&Change { path: path.into(), exists });
            assert!(has("New note.md", true) && has("Old.md", false), "{changes:?}");
            assert!(!changes.iter().any(|c| c.path.starts_with('.')));
            drop(watcher);
            assert!(next_burst(&root, &events).is_none());
            let _ = std::fs::remove_dir_all(&root);
        }
    }
}
