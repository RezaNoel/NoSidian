use crate::commands::{internal, CmdResult};

#[tauri::command]
pub async fn check_windows_exe(app: tauri::AppHandle) -> CmdResult<Option<String>> {
    #[cfg(windows)]
    return Ok(windows::check(&app).await?.map(|update| update.version));

    #[cfg(not(windows))]
    {
        let _ = app;
        Err(internal("Direct executable updates are available only on Windows."))
    }
}

#[tauri::command]
pub async fn install_windows_exe(app: tauri::AppHandle, version: String) -> CmdResult<()> {
    #[cfg(windows)]
    return windows::install(app, version).await;

    #[cfg(not(windows))]
    {
        let _ = (app, version);
        Err(internal("Direct executable updates are available only on Windows."))
    }
}

#[cfg(windows)]
pub use windows::{finish, wait_for_previous_process};

#[cfg(windows)]
mod windows {
    use super::*;
    use std::{
        env, fs, io::{self, Write}, path::{Path, PathBuf}, process::Command,
        sync::atomic::{AtomicBool, Ordering}, time::Duration,
    };
    use tauri_plugin_updater::{Update, UpdaterExt};

    const TARGET: &str = "windows-x86_64-exe";
    const RESTART_FLAG: &str = "--nosidian-finish-exe-update";
    static INSTALLING: AtomicBool = AtomicBool::new(false);

    pub async fn check(app: &tauri::AppHandle) -> CmdResult<Option<Update>> {
        app.updater_builder()
            .target(TARGET)
            .timeout(Duration::from_secs(60))
            .build().map_err(internal)?
            .check().await.map_err(internal)
    }

    pub async fn install(app: tauri::AppHandle, version: String) -> CmdResult<()> {
        if cfg!(debug_assertions) {
            return Err(internal("Install updates from a release build of NoSidian."));
        }
        if INSTALLING.swap(true, Ordering::AcqRel) {
            return Err(internal("An update is already in progress."));
        }
        let result = async {
            let update = check(&app).await?
                .filter(|update| update.version == version)
                .ok_or_else(|| internal("The release changed. Check for updates again."))?;
            // Tauri verifies the detached release signature against the configured
            // public key before returning any bytes. Never call Update::install.
            let bytes = update.download(|_, _| {}, || {}).await.map_err(internal)?;
            if !is_x64_executable(&bytes) {
                return Err(internal("The signed download is not a Windows x64 executable."));
            }
            tauri::async_runtime::spawn_blocking(move || replace(&bytes))
                .await.map_err(internal)?.map_err(internal)
        }.await;
        if result.is_ok() {
            app.exit(0);
        } else {
            INSTALLING.store(false, Ordering::Release);
        }
        result
    }

    fn is_x64_executable(bytes: &[u8]) -> bool {
        if !bytes.starts_with(b"MZ") { return false; }
        let Some(offset) = bytes.get(60..64).and_then(|b| b.try_into().ok()).map(u32::from_le_bytes) else {
            return false;
        };
        bytes.get(offset as usize..).is_some_and(|pe| pe.starts_with(b"PE\0\0\x64\x86"))
    }

    fn backup_path(exe: &Path, id: uuid::Uuid) -> PathBuf {
        exe.with_extension(format!("{id}.previous.exe"))
    }

    fn replace(bytes: &[u8]) -> io::Result<()> {
        let exe = env::current_exe()?;
        let id = uuid::Uuid::new_v4();
        swap(&exe, id, bytes, || {
            Command::new(&exe)
                .args([RESTART_FLAG, &std::process::id().to_string(), &id.to_string()])
                .spawn().map(|_| ())
        })
    }

    fn swap(
        exe: &Path,
        id: uuid::Uuid,
        bytes: &[u8],
        restart: impl FnOnce() -> io::Result<()>,
    ) -> io::Result<()> {
        let staged = exe.with_extension(format!("{id}.staged"));
        let backup = backup_path(exe, id);
        let result = (|| {
            let mut file = fs::OpenOptions::new().create_new(true).write(true).open(&staged)?;
            file.write_all(bytes)?;
            file.sync_all()?;
            drop(file);
            fs::rename(exe, &backup)?;
            let start = fs::rename(&staged, exe).and_then(|_| restart());
            if let Err(error) = start {
                fs::rename(&backup, exe).map_err(|rollback| {
                    io::Error::other(format!("{error}; could not restore {}: {rollback}", backup.display()))
                })?;
                return Err(error);
            }
            Ok(())
        })();
        if result.is_err() { let _ = fs::remove_file(staged); }
        result
    }

    fn restart_args() -> Option<(u32, uuid::Uuid)> {
        let mut args = env::args().skip(1);
        if args.next()?.as_str() != RESTART_FLAG { return None; }
        let pid = args.next()?.parse().ok()?;
        let id = uuid::Uuid::parse_str(&args.next()?).ok()?;
        Some((pid, id))
    }

    pub fn wait_for_previous_process() {
        let Some((pid, _)) = restart_args() else { return; };
        if pid == std::process::id() { return; }
        use std::ffi::c_void;
        #[link(name = "kernel32")]
        extern "system" {
            fn OpenProcess(access: u32, inherit: i32, pid: u32) -> *mut c_void;
            fn WaitForSingleObject(handle: *mut c_void, millis: u32) -> u32;
            fn CloseHandle(handle: *mut c_void) -> i32;
        }
        const SYNCHRONIZE: u32 = 0x00100000;
        // NoSidian runs as the same user on both sides of the restart.
        unsafe {
            let handle = OpenProcess(SYNCHRONIZE, 0, pid);
            if !handle.is_null() {
                WaitForSingleObject(handle, 15_000);
                CloseHandle(handle);
            }
        }
    }

    pub fn finish() {
        let (Some((_, id)), Ok(exe)) = (restart_args(), env::current_exe()) else { return; };
        let _ = fs::remove_file(backup_path(&exe, id));
    }

    #[cfg(test)]
    #[test]
    fn direct_update_restores_previous_executable_when_restart_fails() {
        let dir = tempfile::tempdir().unwrap();
        let exe = dir.path().join("nosidian.exe");
        fs::write(&exe, b"previous").unwrap();
        let result = swap(&exe, uuid::Uuid::new_v4(), b"new", || {
            assert_eq!(fs::read(&exe).unwrap(), b"new");
            Err(io::Error::other("restart failed"))
        });
        assert!(result.is_err());
        assert_eq!(fs::read(&exe).unwrap(), b"previous");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }
}
