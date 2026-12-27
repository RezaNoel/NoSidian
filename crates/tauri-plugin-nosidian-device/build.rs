// Commands the Kotlin side answers. Each gets an allow-* permission.
const COMMANDS: &[&str] = &["media_update", "media_stop", "install_apk", "storage_access", "request_storage_access", "pick_folder", "contacts_list", "contacts_add", "contacts_add_data", "contacts_photos", "widgets_update", "widgets_take", "share_take", "share_done", "register_listener", "remove_listener"];

fn main() {
    tauri_plugin::Builder::new(COMMANDS).android_path("android").build();
}
