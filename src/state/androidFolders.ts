// Picking a vault folder on Android. The dialog plugin can't pick folders on
// phones, so the device plugin opens the system folder picker and turns the
// chosen folder into a real path. Vaults are read with normal file calls, so
// the app first needs access to the phone's files ("All files access").
import { invoke } from "@tauri-apps/api/core";
import { t } from "../i18n";
import { askConfirm, toast } from "./ui";

export const isAndroid = () => typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

const storageGranted = async () => (await invoke<{ granted: boolean }>("plugin:nosidian-device|storage_access")).granted;

/** Resolves when the app is in front again (after the system settings page). */
const backInFront = () => new Promise<void>((resolve) => {
  const on = () => { if (document.visibilityState === "visible") { document.removeEventListener("visibilitychange", on); setTimeout(resolve, 300); } };
  document.addEventListener("visibilitychange", on);
});

async function ensureStorage(): Promise<boolean> {
  if (await storageGranted()) return true;
  if (!(await askConfirm(t("vault-android-access-title"), t("vault-android-access-body"), t("vault-android-access-allow"), false))) return false;
  const { granted } = await invoke<{ granted: boolean }>("plugin:nosidian-device|request_storage_access");
  if (granted) return true;
  await Promise.race([backInFront(), new Promise((r) => setTimeout(r, 120_000))]);
  if (await storageGranted()) return true;
  toast(t("vault-android-access-denied"), true);
  return false;
}

export async function pickAndroidFolder(): Promise<string | null> {
  try {
    if (!(await ensureStorage())) return null;
    const res = await invoke<{ path: string | null; uri?: string }>("plugin:nosidian-device|pick_folder");
    if (res.uri && !res.path) { toast(t("vault-android-unsupported"), true); return null; }
    return res.path ?? null;
  } catch (e) {
    toast(t("vault-android-unsupported"), true);
    console.warn("folder picker", e);
    return null;
  }
}
