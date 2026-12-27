// Vault sync between devices (Google Drive, WebDAV or a private GitHub repository). The desktop/phone app
// does the work (src-tauri sync.rs, decisions in nosidian-core sync.rs); this
// file keeps the settings, runs it at the right moments and reloads what
// changed on disk.
//
// When it runs: when a vault opens, a minute after edits stop, every few
// minutes, and when the app comes back to the front. Offline is normal: the
// run fails quietly and local edits go up on the next one.
import { createEffect, createRoot, createSignal, on } from "solid-js";
import { locale, t } from "../i18n";
import { backend } from "../backend";
import { inTauri } from "./backend";
import { isWeb } from "../web/env";

/** Browser version: the vault already is the Drive folder; a run fetches what other devices changed. */
const web = isWeb;
const canSync = () => inTauri() || web();
import { flushAll } from "./flush";
import { appDoc, loadVaultDocs } from "./persist";
import { askConfirm, askText, isMobile, toast } from "./ui";
import { indexRev, reloadChanged, vault } from "./vault";

export type SyncProvider = "" | "drive" | "webdav" | "github";

export interface SyncConfig {
  provider: SyncProvider;
  driveFolderId: string | null;
  driveFolderName: string | null;
  webdavFolder: string | null;
  /** "owner/name" of the linked GitHub repository. */
  githubRepo: string | null;
  maxMb: number;
  /** Carry deletions between devices. Off (default): sync only adds and updates. */
  syncDeletes?: boolean;
  /** End-to-end encryption: the cloud folder holds only sealed files. */
  sealed?: boolean;
}

export interface SyncInfo {
  config: SyncConfig;
  vaultName: string;
  lastSyncMs: number;
  tracked: number;
  webdavUrl: string | null;
  webdavUser: string | null;
}

export interface SyncReport {
  uploaded: number;
  downloaded: number;
  removedLocal: number;
  removedRemote: number;
  conflicts: string[];
  changed: string[];
  skipped: string[];
  errors: string[];
  /** Stopped with the cancel button before every file was handled. */
  cancelled?: boolean;
}

export interface RemoteVault { id: string; name: string; detail: string }
interface GoogleStatus { configured: boolean; connected: boolean; account: string | null }
export interface GithubStatus { configured: boolean; connected: boolean; login: string | null }
/** What the person types on GitHub's device page. */
export interface GithubCode { userCode: string; verificationUri: string }

/** Per-device choices: whether to sync by itself and how often. */
export const syncPrefs = appDoc<{ auto: boolean; minutes: number }>("sync-prefs", () => ({ auto: true, minutes: 5 }));

export type SyncPhase = "idle" | "syncing" | "offline" | "error";

/** Progress of the sync that is running, as the engine reports it. */
interface SyncProgressEvent { stage: "scan" | "list" | "seal" | "files" | "finish"; done: number; total: number; path: string }
export interface SyncProgressView { percent: number; label: string; done: number; total: number; path: string }

/**
 * Turn an engine report into a percentage: reading this device and the cloud
 * is the first 10%, the files 10-95%, and the cloud's final write the rest.
 */
export function progressView(p: SyncProgressEvent): SyncProgressView {
  const files = p.total ? p.done / p.total : 1;
  const percent = p.stage === "scan" ? 2 : p.stage === "list" ? 6 : p.stage === "files" || p.stage === "seal" ? 10 + Math.round(files * 85) : 96;
  const label = p.stage === "seal" ? t("sync-progress-seal", { done: p.done + 1, total: p.total }) : p.stage === "files" ? t("sync-progress-files", { done: p.done + 1, total: p.total }) : t(`sync-progress-${p.stage}`);
  return { percent: Math.min(100, Math.max(0, percent)), label, done: p.done, total: p.total, path: p.path };
}

const s = createRoot(() => {
  const [info, setInfo] = createSignal<SyncInfo | null>(null);
  const [drive, setDrive] = createSignal<GoogleStatus>({ configured: false, connected: false, account: null });
  const [phase, setPhase] = createSignal<SyncPhase>("idle");
  const [message, setMessage] = createSignal("");
  const [busy, setBusy] = createSignal<"" | "connect" | "webdav" | "github" | "seal">("");
  const [github, setGithub] = createSignal<GithubStatus>({ configured: false, connected: false, login: null });
  const [ghCode, setGhCode] = createSignal<GithubCode | null>(null);
  const [authUrl, setAuthUrl] = createSignal("");
  const [last, setLast] = createSignal<SyncReport | null>(null);
  const [locked, setLocked] = createSignal(false);
  const [progress, setProgress] = createSignal<SyncProgressView | null>(null);
  return { locked, setLocked, progress, setProgress, info, setInfo, drive, setDrive, phase, setPhase, message, setMessage, busy, setBusy, authUrl, setAuthUrl, last, setLast, github, setGithub, ghCode, setGhCode };
});

export const syncInfo = s.info;
export const driveStatus = s.drive;
export const syncPhase = s.phase;
/** Why the last run stopped (translated), empty when it went fine. */
export const syncMessage = s.message;
export const syncBusy = s.busy;
export const driveAuthUrl = s.authUrl;
export const lastReport = s.last;
/** Progress of the running sync (null when none runs). */
export const syncProgress = s.progress;

/** "Last synced …" or "Not synced yet". */
export function lastSyncText(): string {
  const ms = s.info()?.lastSyncMs ?? 0;
  return ms ? t("cal-google-last", { time: new Date(ms).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" }) }) : t("sync-never");
}
export const githubStatus = s.github;
/** The sign-in code while a GitHub sign-in waits, else null. */
export const githubCode = s.ghCode;

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

const KNOWN = ["sync-offline", "sync-signed-out", "sync-quota", "sync-not-configured", "sync-busy", "sync-bad-url", "sync-io", "sync-mass-delete", "sync-sealed", "sync-bad-password", "sync-weak-password", "github-no-person",
  "google-not-configured", "google-signed-out", "google-offline", "google-timeout", "google-denied", "google-busy",
  "github-not-configured", "github-offline", "github-denied", "github-expired", "github-failed"];

export function syncErrorText(e: unknown): string {
  const code = (e as { code?: string })?.code ?? "";
  const detail = String((e as { detail?: string })?.detail ?? (typeof e === "string" ? e : "")).slice(0, 160);
  const key = (KNOWN.includes(code) ? `err-${code}` : "err-sync-failed") as "err-sync-failed";
  return code === "sync-failed" || !KNOWN.includes(code) ? `${t(key)}${detail ? ` (${detail})` : ""}` : t(key);
}

export async function refreshSyncInfo(): Promise<void> {
  if (web()) return refreshWebInfo();
  if (!inTauri() || !vault()) return;
  try { s.setInfo(await call<SyncInfo>("sync_info")); } catch { /* keep the last known */ }
  try { s.setDrive(await call<GoogleStatus>("google_status", { service: "drive" })); } catch { /* keep */ }
  try { s.setGithub(await call<GithubStatus>("github_status")); } catch { /* keep */ }
}

export async function configureSync(patch: Partial<SyncConfig>): Promise<void> {
  const cur = s.info()?.config ?? { provider: "", driveFolderId: null, driveFolderName: null, webdavFolder: null, githubRepo: null, maxMb: 50 };
  try {
    const config = await call<SyncConfig>("sync_configure", { config: { ...cur, ...patch } });
    s.setInfo((i) => (i ? { ...i, config, lastSyncMs: 0 } : i));
    await refreshSyncInfo();
  } catch (e) { toast(syncErrorText(e), true); }
}

export async function connectDrive(): Promise<void> {
  if (s.busy()) return;
  if (web()) {
    s.setBusy("connect");
    try {
      const g = await import("../web/google");
      await g.signIn();
      await refreshWebInfo();
      void syncNow(false);
    } catch (e) { toast(syncErrorText(e), true); } finally { s.setBusy(""); }
    return;
  }
  s.setBusy("connect");
  const { listen } = await import("@tauri-apps/api/event");
  const stop = await listen<string>("google-auth-url", (ev) => {
    s.setAuthUrl(ev.payload);
    // Phones have no default-browser call in the Rust side: open the page here.
    if (/Android|iPhone|iPad/i.test(navigator.userAgent)) void backend.openUrl(ev.payload);
  }).catch(() => () => undefined);
  try {
    s.setDrive(await call<GoogleStatus>("google_connect", { doneText: t("cal-google-done"), service: "drive" }));
    toast(t("sync-drive-connected"));
    void syncNow(false);
  } catch (e) { toast(syncErrorText(e), true); } finally { s.setBusy(""); s.setAuthUrl(""); stop(); }
}

export async function cancelDriveSignIn(): Promise<void> {
  try { await call("google_cancel"); } catch { /* nothing open */ }
}

export async function disconnectDrive(): Promise<void> {
  if (web()) { await (await import("../web/google")).signOut(); await refreshWebInfo(); return; }
  try { s.setDrive(await call<GoogleStatus>("google_disconnect", { service: "drive" })); } catch (e) { toast(syncErrorText(e), true); }
}

export async function connectWebdav(url: string, user: string, password: string): Promise<boolean> {
  s.setBusy("webdav");
  try {
    await call("webdav_connect", { url, user, password });
    await refreshSyncInfo();
    toast(t("sync-webdav-connected"));
    void syncNow(false);
    return true;
  } catch (e) { toast(syncErrorText(e), true); return false; } finally { s.setBusy(""); }
}

export async function disconnectWebdav(): Promise<void> {
  try { await call("webdav_disconnect"); await refreshSyncInfo(); } catch (e) { toast(syncErrorText(e), true); }
}

/** Step one of GitHub sign-in: get the code. Shows it through `githubCode()`. */
export async function startGithubSignIn(): Promise<GithubCode | null> {
  try {
    const code = await call<GithubCode>("github_start");
    s.setGhCode(code);
    return code;
  } catch (e) { toast(syncErrorText(e), true); return null; }
}

export async function cancelGithubSignIn(): Promise<void> {
  if (web()) { (await import("../web/github")).cancelGithubSignIn(); return; }
  try { await call("github_cancel"); } catch { /* nothing waiting */ }
}

/**
 * Sign in to GitHub: get a code, open GitHub's page (the code is also copied),
 * and wait until the person presses Authorize there. True when signed in.
 */
export async function connectGithub(): Promise<boolean> {
  if (s.busy()) return false;
  s.setBusy("github");
  if (web()) {
    const gh = await import("../web/github");
    const stop = createRoot((dispose) => { createEffect(() => { const c = gh.githubSignInCode(); s.setGhCode(c ? { userCode: c.userCode, verificationUri: c.uri } as GithubCode : null); }); return dispose; });
    try {
      await gh.signInGithub();
      toast(t("sync-github-connected"));
      await refreshWebInfo();
      return true;
    } catch (e) {
      if ((e as { code?: string })?.code !== "github-denied") toast(syncErrorText(e), true);
      return false;
    } finally { stop(); s.setBusy(""); s.setGhCode(null); }
  }
  try {
    const code = await startGithubSignIn();
    if (!code) return false;
    void navigator.clipboard?.writeText(code.userCode).catch(() => undefined);
    void backend.openUrl(code.verificationUri);
    s.setGithub(await call<GithubStatus>("github_wait"));
    toast(t("sync-github-connected"));
    await refreshSyncInfo();
    void syncNow(false);
    return true;
  } catch (e) {
    if ((e as { code?: string })?.code !== "github-denied") toast(syncErrorText(e), true);
    return false;
  } finally { s.setBusy(""); s.setGhCode(null); }
}

export async function disconnectGithub(): Promise<void> {
  if (web()) { (await import("../web/github")).signOutGithub(); await refreshWebInfo(); return; }
  try { s.setGithub(await call<GithubStatus>("github_disconnect")); } catch (e) { toast(syncErrorText(e), true); }
}

/** Put back the files the last sync moved to the vault's trash. */
export async function restoreSyncTrash(): Promise<void> {
  try {
    const n = await call<number>("sync_restore_trash");
    if (!n) { toast(t("sync-restore-none")); return; }
    toast(t("sync-restore-done", { count: n }));
    await reloadChanged([]);
    await loadVaultDocs();
  } catch (e) { toast(syncErrorText(e), true); }
}

export async function remoteVaults(provider: SyncProvider): Promise<RemoteVault[]> {
  try { return await call<RemoteVault[]>("sync_remote_vaults", { provider }); } catch (e) { toast(syncErrorText(e), true); return []; }
}

/** The cloud folder is encrypted and this device does not have its key yet. */
export const syncLocked = s.locked;

/**
 * Turn encryption on, open a folder that another device encrypted, or
 * (`change`) give it another password. True when it worked.
 */
export async function sealSync(password: string, change = false): Promise<boolean> {
  if (s.busy()) return false;
  // Changes go up first, so that sealing finds the same files on both sides.
  if (!change && !s.locked()) await syncNow(false);
  s.setBusy("seal");
  try {
    const done = await call<"created" | "unlocked" | "changed">("sync_seal", { password, change });
    s.setLocked(false);
    toast(t(done === "changed" ? "sync-seal-changed" : done === "unlocked" ? "sync-seal-unlocked" : "sync-seal-created"));
    await refreshSyncInfo();
    if (done !== "changed") void syncNow(false);
    return true;
  } catch (e) { toast(syncErrorText(e), true); return false; } finally { s.setBusy(""); }
}

/** Go on without encryption, in a new cloud folder. */
export async function unsealSync(): Promise<void> {
  if (!(await askConfirm(t("sync-seal-off"), t("sync-seal-off-body"), t("sync-seal-off"), true))) return;
  try { await call("sync_unseal"); await refreshSyncInfo(); void syncNow(false); } catch (e) { toast(syncErrorText(e), true); }
}

// ---------- A vault for several people (GitHub) ----------

export interface Sharing { repo: string; canInvite: boolean; members: { login: string; role: "owner" | "member" | "invited" }[]; activity: { login: string; message: string; at: number }[] }
export interface Invitation { id: number; repo: string; from: string }
export const githubSharing = (repo: string): Promise<Sharing> => call<Sharing>("github_sharing", { repo });
export const inviteToVault = (repo: string, login: string): Promise<void> => call("github_invite", { repo, login });
export const removeFromVault = (repo: string, login: string): Promise<void> => call("github_uninvite", { repo, login });
export const vaultInvitations = (): Promise<Invitation[]> => call<Invitation[]>("github_invitations").catch(() => []);
export const answerInvitation = (id: number, accept: boolean): Promise<void> => call("github_answer", { id, accept });

/** Open a shared vault as a vault of its own, so that nothing of the open one is sent there. */
export async function joinVault(i: Invitation): Promise<void> {
  await answerInvitation(i.id, true);
  const { createVault } = await import("./session");
  const name = i.repo.split("/")[1].replace(/^nosidian-/, "") || i.repo;
  if (!(await createVault(await backend.defaultVaultParent(), name))) throw { code: "sync-failed", detail: name };
  await refreshSyncInfo();
  await configureSync({ provider: "github", githubRepo: i.repo });
  void syncNow(false);
}

/** Ready to run: a provider is chosen and its account is connected. */
export function syncReady(): boolean {
  const i = s.info();
  if (!i) return false;
  if (i.config.provider === "drive") return s.drive().connected;
  if (i.config.provider === "webdav") return !!i.webdavUrl;
  if (i.config.provider === "github") return s.github().connected;
  return false;
}

const pad = (n: number) => String(n).padStart(2, "0");
function deviceName(): string {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  if (/Android/i.test(ua)) return "Android";
  if (/iPhone|iPad/i.test(ua)) return "iOS";
  if (/Windows/i.test(ua)) return "Windows";
  if (/Mac/i.test(ua)) return "Mac";
  return isMobile() ? "Phone" : "Desktop";
}
/** Used in conflict copy names: "2026-11-28 2040 Android". */
function conflictLabel(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())} ${deviceName()}`;
}

let running: Promise<void> | null = null;
const [stopping, setStopping] = createSignal(false);
/** True from the cancel press until the run ends. */
export const syncStopping = stopping;

/** Stop the running sync after the file in hand; files already sent or fetched stay done. */
export async function cancelSync(): Promise<void> {
  if (!running || stopping()) return;
  setStopping(true);
  const p = syncProgress();
  if (p) s.setProgress({ ...p, label: t("sync-stopping") });
  try { await call("sync_cancel"); } catch { /* the run already ended */ }
}
let lastFinished = 0;

/** Sync the open vault. `manual` shows the outcome; automatic runs stay quiet unless something needs attention. */
export function syncNow(manual = true): Promise<void> {
  if (running) return running;
  running = run(manual).finally(() => { running = null; lastFinished = Date.now(); setStopping(false); });
  return running;
}

async function run(manual: boolean, allowMassDelete = false): Promise<void> {
  if (web()) return runWeb(manual);
  if (!inTauri() || !vault()) return;
  if (!s.info()) await refreshSyncInfo();
  if (!syncReady()) {
    if (manual) toast(t("err-sync-not-configured"), true);
    return;
  }
  s.setPhase("syncing");
  s.setProgress({ percent: 0, label: t("sync-progress-scan"), done: 0, total: 0, path: "" });
  const { listen } = await import("@tauri-apps/api/event");
  const stopListen = await listen<SyncProgressEvent>("sync-progress", (ev) => s.setProgress(progressView(ev.payload))).catch(() => () => undefined);
  await flushAll();
  try {
    const report = await call<SyncReport>("sync_run", { label: conflictLabel(), allowMassDelete }).finally(() => { stopListen(); s.setProgress(null); });
    s.setLast(report);
    s.setLocked(false);
    s.setPhase("idle");
    s.setMessage(report.errors.length ? t("sync-some-failed", { count: report.errors.length }) : "");
    s.setInfo((i) => (i ? { ...i, lastSyncMs: Date.now() } : i));
    if (report.changed.length) {
      await reloadChanged(report.changed);
      if (report.changed.some((p) => p.startsWith(".nosidian/"))) await loadVaultDocs();
    }
    if (report.cancelled) toast(t("sync-cancelled"));
    else if (report.conflicts.length) toast(t("sync-conflicts", { count: report.conflicts.length }));
    else if (manual) toast(summary(report));
  } catch (e) {
    const code = (e as { code?: string })?.code ?? "";
    if (code === "sync-mass-delete") {
      s.setPhase("idle");
      let info = { count: 0, local: 0, sample: [] as string[] };
      try { info = { ...info, ...JSON.parse((e as { detail?: string }).detail ?? "") }; } catch { info.count = Number((e as { detail?: string }).detail) || 0; }
      const { count, local, sample } = info;
      const items = sample.length < count ? [...sample, t("sync-mass-more", { count: count - sample.length })] : sample;
      const ok = await askConfirm(t("sync-mass-title", { count }), t("sync-mass-body", { local, remote: count - local }), t("sync-mass-confirm", { count }), true, items);
      if (ok) return run(manual, true);
      s.setMessage(t("sync-mass-stopped"));
      return;
    }
    if (code === "sync-sealed") s.setLocked(true);
    if (code === "sync-busy") { s.setPhase("idle"); return; }
    s.setPhase(code === "sync-offline" ? "offline" : "error");
    s.setMessage(syncErrorText(e));
    if (manual || code === "sync-signed-out" || code === "sync-quota" || code === "sync-sealed") toast(syncErrorText(e), true);
    if (code === "sync-signed-out") void refreshSyncInfo();
  }
}

function summary(r: SyncReport): string {
  const up = r.uploaded + r.removedRemote;
  const down = r.downloaded + r.removedLocal;
  return up || down ? t("sync-done-counts", { up, down }) : t("sync-done-nothing");
}

// ---------- Automatic runs ----------

let started = false;
let editTimer: ReturnType<typeof setTimeout> | undefined;
let tick: ReturnType<typeof setInterval> | undefined;

const autoOn = () => syncPrefs.state.auto && syncReady();

function schedule(): void {
  clearInterval(tick);
  tick = setInterval(() => { if (autoOn() && document.visibilityState === "visible") void syncNow(false); }, Math.max(1, syncPrefs.state.minutes) * 60_000);
}

/** Call once the workspace is open. Re-reads settings when the vault changes. */
export function startVaultSync(): void {
  if (started || typeof window === "undefined" || !canSync()) return;
  started = true;
  // Browser version: an encrypted vault asks for its password once.
  if (web()) void import("../web/sealed").then((m) => m.onVaultPassword((wrong) => askText(t(wrong ? "err-sync-bad-password" : "sync-seal-enter"), "", t("sync-seal-unlock"), { label: t("sync-seal-password"), secret: true })));
  createRoot(() => {
    // A vault opened: learn its sync settings, then run.
    createEffect(on(() => vault()?.root, (path) => {
      s.setInfo(null);
      s.setMessage("");
      s.setPhase("idle");
      if (!path) return;
      void refreshSyncInfo().then(() => { if (autoOn()) setTimeout(() => void syncNow(false), 2000); });
    }));
    // Edits: one run a minute after they stop. Our own reloads also bump the
    // index, so ignore bumps right after a run.
    createEffect(on(indexRev, () => {
      // Browser version: edits wait for the regular run (every few minutes).
      if (web() || !autoOn() || Date.now() - lastFinished < 5000) return;
      clearTimeout(editTimer);
      editTimer = setTimeout(() => void syncNow(false), 60_000);
    }, { defer: true }));
    createEffect(on(() => syncPrefs.state.minutes, schedule));
  });
  const wake = () => { if (autoOn() && Date.now() - lastFinished > 2 * 60_000) void syncNow(false); };
  window.addEventListener("focus", wake);
  // Phones: the app coming back from the background.
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") wake(); });
  window.addEventListener("online", wake);
}

// ---------- Browser version ----------

async function refreshWebInfo(): Promise<void> {
  const [g, gh, c] = await Promise.all([import("../web/google"), import("../web/github"), import("../backend/cloud")]);
  const open = vault() ? c.openCloudVault() : null;
  const account = g.googleAccount();
  s.setDrive({ configured: g.googleConfigured(), connected: !!account, account: account ? account.email || account.name : null });
  s.setGithub({ configured: gh.githubConfigured(), connected: !!gh.githubAccount(), login: gh.githubAccount() });
  s.setInfo(open ? {
    config: {
      provider: open.kind, driveFolderId: open.kind === "drive" ? open.id : null, driveFolderName: open.kind === "drive" ? open.name : null,
      webdavFolder: null, githubRepo: open.kind === "github" ? open.id : null, maxMb: 50,
    },
    vaultName: open.name, lastSyncMs: open.lastSync, tracked: 0, webdavUrl: null, webdavUser: null,
  } : null);
}

async function runWeb(manual: boolean): Promise<void> {
  if (!vault()) return;
  const [g, c] = await Promise.all([import("../web/google"), import("../backend/cloud")]);
  const open = c.openCloudVault();
  if (!open) return;
  s.setPhase("syncing");
  await flushAll();
  try {
    // Drive tokens last an hour: renew (a click may open Google's window).
    if (open.kind === "drive") await g.getToken(manual);
    const { uploaded, changed } = await c.syncCloudVault();
    s.setPhase("idle");
    s.setMessage("");
    s.setInfo((i) => (i ? { ...i, lastSyncMs: Date.now() } : i));
    const report: SyncReport = { uploaded, downloaded: changed.length, removedLocal: 0, removedRemote: 0, conflicts: [], changed, skipped: [], errors: [] };
    s.setLast(report);
    if (changed.length) {
      await reloadChanged(changed);
      if (changed.some((p) => p.startsWith(".nosidian/"))) await loadVaultDocs();
    }
    if (manual) toast(summary(report));
  } catch (e) {
    const code = (e as { code?: string })?.code ?? "";
    s.setPhase(code === "google-offline" || code === "sync-offline" ? "offline" : "error");
    s.setMessage(syncErrorText(e));
    if (manual) toast(syncErrorText(e), true);
  }
}
