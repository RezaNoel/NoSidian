// App updates.
// - Windows: verify a signed executable, replace the running binary and restart.
// - Other desktop platforms: the signed Tauri updater installs and restarts.
// - Android: the app asks GitHub for the newest release, downloads the APK for
//   this phone, checks its SHA-256 digest, and opens the system installer
//   (Android asks the user, and only accepts an APK signed like this one).
// Automatic checks are quiet: at most once a day, never while offline, and a
// version the user put off with "Later" is not offered again on its own.
// The "Check for updates" button in settings always asks right away.
import { createSignal } from "solid-js";
import { isAndroid } from "../lib/platformLinks";

type Pending =
  | { kind: "windows-exe"; version: string }
  | { kind: "desktop"; version: string; downloadAndInstall: () => Promise<void> }
  | { kind: "apk"; version: string; url: string; sha256: string }
  /** A newer release without an in-app install (no signed manifest yet): open its page. */
  | { kind: "page"; version: string; page: string };

interface ReleaseInfo { current: string; latest: string; newer: boolean; page: string; apk: { url: string; sha256: string; size: number } | null }

export type CheckState = "idle" | "checking" | "latest" | "available" | "offline";
export type UpdateError = "failed" | "permission" | null;

const [version, setVersion] = createSignal<string | null>(null);
const [busy, setBusy] = createSignal(false);
const [error, setError] = createSignal<UpdateError>(null);
const [check, setCheck] = createSignal<CheckState>("idle");
const [installed, setInstalled] = createSignal<string>("");
let pending: Pending | null = null;

/** The newer version waiting to be installed, or null. */
export const updateVersion = version;
export const updateBusy = busy;
export const updateError = error;
/** Result of the last check, for the settings row. */
export const updateCheckState = check;
/** The installed version, once known. */
export const installedVersion = installed;
/** True when the update opens its download page instead of installing in the app. */
export const updateOpensPage = () => pending?.kind === "page";

const LAST_CHECK = "nosidian.update.lastCheck";
const SKIPPED = "nosidian.update.skipped";
const DAY = 24 * 60 * 60 * 1000;
const store = {
  get(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

function inApp(): boolean {
  try { return "__TAURI_INTERNALS__" in window; } catch { return false; }
}
const onDesktop = () => inApp() && !/android|iphone|ipad/i.test(navigator.userAgent);
const onWindows = () => onDesktop() && /Windows/i.test(navigator.userAgent);
const onAndroid = () => inApp() && isAndroid();

/** Whether this build can check for updates at all (the app, not the browser preview). */
export const updatesSupported = () => onDesktop() || onAndroid();

async function latestRelease(): Promise<ReleaseInfo> {
  const { invoke } = await import("@tauri-apps/api/core");
  const info = await invoke<ReleaseInfo>("update_latest_release");
  setInstalled(info.current);
  return info;
}

async function loadInstalledVersion() {
  if (installed() || !inApp()) return;
  try {
    const { getVersion } = await import("@tauri-apps/api/app");
    setInstalled(await getVersion());
  } catch { /* shown without a number */ }
}

function offer(p: Pending, manual: boolean) {
  if (!manual && store.get(SKIPPED) === p.version) return;
  pending = p;
  setError(null);
  setVersion(p.version);
}

/**
 * Looks for a newer release. Automatic checks (manual = false) run at most once
 * a day and stay silent on any failure; the settings button passes manual = true.
 */
export async function checkForUpdate(manual = false): Promise<void> {
  if (!updatesSupported() || check() === "checking") return;
  void loadInstalledVersion();
  if (!manual) {
    const last = Number(store.get(LAST_CHECK) ?? 0);
    if (Date.now() - last < DAY && Date.now() >= last) return;
  }
  setCheck("checking");
  store.set(LAST_CHECK, String(Date.now()));
  try {
    if (onDesktop()) {
      try {
        if (onWindows()) {
          const { invoke } = await import("@tauri-apps/api/core");
          const version = await invoke<string | null>("check_windows_exe");
          if (version) offer({ kind: "windows-exe", version }, manual);
          setCheck(version ? "available" : "latest");
        } else {
          const { check: tauriCheck } = await import("@tauri-apps/plugin-updater");
          const update = await tauriCheck();
          if (update) offer({ kind: "desktop", version: update.version, downloadAndInstall: () => update.downloadAndInstall() }, manual);
          setCheck(update ? "available" : "latest");
        }
        return;
      } catch {
        // No signed manifest for the newest release: still say whether one exists.
        const info = await latestRelease();
        if (info.newer) { offer({ kind: "page", version: info.latest, page: info.page }, manual); setCheck("available"); }
        else setCheck("latest");
        return;
      }
    }
    const info = await latestRelease();
    if (!info.newer) { setCheck("latest"); return; }
    offer(info.apk ? { kind: "apk", version: info.latest, url: info.apk.url, sha256: info.apk.sha256 } : { kind: "page", version: info.latest, page: info.page }, manual);
    setCheck("available");
  } catch {
    setCheck(manual ? "offline" : "idle");
  }
}

/** Downloads and installs the waiting update. */
export async function installUpdate(): Promise<void> {
  const p = pending;
  if (!p || busy()) return;
  setBusy(true);
  setError(null);
  try {
    if (p.kind === "page") {
      const { backend } = await import("../backend");
      await backend.openUrl(p.page);
      setBusy(false);
      return;
    }
    if (p.kind === "windows-exe") {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("install_windows_exe", { version: p.version });
      return;
    }
    if (p.kind === "desktop") {
      await p.downloadAndInstall();
      const { relaunch } = await import("@tauri-apps/plugin-process");
      await relaunch();
      return;
    }
    const { invoke } = await import("@tauri-apps/api/core");
    const path = await invoke<string>("update_download_apk", { url: p.url, sha256: p.sha256 });
    try {
      await invoke("plugin:nosidian-device|install_apk", { path });
    } catch (e) {
      // Android first asks to allow installs from NoSidian; then tap again.
      if (String(e).includes("needs-permission")) { setError("permission"); setBusy(false); return; }
      throw e;
    }
    setBusy(false);
  } catch {
    setBusy(false);
    setError("failed");
  }
}

/** "Later": hide the card, and don't offer this version again on its own. */
export function dismissUpdate(): void {
  const v = version();
  if (v) store.set(SKIPPED, v);
  setVersion(null);
  setError(null);
  pending = null;
}
