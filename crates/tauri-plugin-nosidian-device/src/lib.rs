//! NoSidian's Android pieces, written in Kotlin (see `android/`):
//! - music keeps playing with the screen off, with a media notification,
//!   lock-screen controls and the pull-down panel player;
//! - installing a downloaded update through the system installer.
//!
//! The UI calls the Kotlin commands directly (`plugin:nosidian-device|...`).
//! On other platforms the plugin registers nothing.

use tauri::{
    plugin::{Builder, TauriPlugin},
    Runtime,
};

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("nosidian-device")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            _api.register_android_plugin("app.nosidian.device", "DevicePlugin")?;
            Ok(())
        })
        .build()
}
