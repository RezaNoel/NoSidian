// Backend interface for vault files. In the app it calls Rust; in a plain
// browser (dev server, tests, screenshots) it uses an in-memory vault seeded
// with the sample notes and kept in localStorage.
import { inTauri } from "../state/backend";
import {
  defaultProfile,
  type NoteAliases,
  type NoteLinks,
  type NoteSummary,
  type SearchHit,
  type SearchSort,
  type TagCount,
  type Vault,
  type VaultTree,
  type WorkspaceProfile,
} from "../state/types";
import { memoryBackend } from "./memory";
import { cloudBackend } from "./cloud";
import { isIos } from "../lib/platformLinks";
import { isWeb } from "../web/env";

export interface VaultBackend {
  openSampleVault(): Promise<Vault>;
  createVault(parent: string, name: string): Promise<Vault>;
  openVault(path: string): Promise<Vault>;
  defaultVaultParent(): Promise<string>;
  pickFolder(): Promise<string | null>;
  scan(): Promise<VaultTree>;
  read(path: string): Promise<string>;
  /** Read many notes in one call; unreadable ones are left out. */
  readMany?(paths: string[]): Promise<Record<string, string>>;
  write(path: string, content: string): Promise<void>;
  createNote(path: string, content: string): Promise<void>;
  createFolder(path: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  /** Delete: to the vault's trash (the default), the system's, or for good. */
  trash(path: string, to?: DeleteTo): Promise<string>;
  /** Deleted files that can come back, newest first. Missing where the storage keeps its own bin (Google Drive, GitHub). */
  trashList?(): Promise<Trashed[]>;
  trashRead?(batch: string, path: string): Promise<Uint8Array>;
  /** Put a deleted file back; gives its path (a free name when the old one is taken). */
  trashRestore?(batch: string, path: string): Promise<string>;
  trashPurge?(batch: string, path: string): Promise<void>;
  loadProfile(): Promise<WorkspaceProfile>;
  saveProfile(p: WorkspaceProfile): Promise<WorkspaceProfile>;
  /** Vault-owned binary assets (banner images), base64 in, data: URL out. */
  assetWrite(name: string, base64: string): Promise<void>;
  assetRead(name: string): Promise<string>;
  assetDelete(name: string): Promise<void>;
  /** Vault index (built in Rust). */
  search(query: string, sort?: SearchSort, limit?: number): Promise<SearchHit[]>;
  tags(): Promise<TagCount[]>;
  links(path: string): Promise<NoteLinks>;
  summaries(): Promise<NoteSummary[]>;
  /** Notes that have other names, with those names. */
  aliases(): Promise<NoteAliases[]>;
  /** Names that links use for notes that do not exist yet. */
  unresolved(): Promise<string[]>;
  rebuildIndex(): Promise<number>;
  /** Read files again that changed without the app (index only). */
  touchIndex?(paths: string[]): Promise<void>;
  /** Watch the open vault for changes by other apps; false where that is not possible. */
  watchVault?(onChange: (e: OutsideEvent) => void): Promise<boolean>;
  /** Feature documents in `.nosidian/<name>.json` (null when missing). */
  storeRead<T = unknown>(name: string): Promise<T | null>;
  storeWrite(name: string, value: unknown): Promise<void>;
  /** App-wide documents (pet, plugins) outside any vault. */
  appStoreRead<T = unknown>(name: string): Promise<T | null>;
  appStoreWrite(name: string, value: unknown): Promise<void>;
  historyList(path: string): Promise<Snapshot[]>;
  historySnapshot(path: string, content: string, keep?: number): Promise<Snapshot | null>;
  historyRead(path: string, ts: number): Promise<string>;
  /** Forget the versions of one note, or of all notes. */
  historyClear(path?: string): Promise<void>;
  attachments(): Promise<string[]>;
  /** Every file below a folder, also one that Files does not show, like `.obsidian`. */
  filesUnder(folder: string): Promise<string[]>;
  /** A request to any site, which a page itself may not send; rejects when the platform cannot. */
  webRequest(req: { url: string; method: string; headers: Record<string, string>; body?: string }): Promise<{ status: number; headers: Record<string, string>; body: string }>;
  fileRead(path: string): Promise<Uint8Array>;
  fileWrite(path: string, base64: string): Promise<void>;
  /** Save a dropped file under a free name in `folder`; returns its path. */
  fileAdd(folder: string, name: string, base64: string): Promise<string>;
  /** Ask for files on disk and copy them into `folder`. */
  importFiles(folder: string): Promise<string[]>;
  /**
   * Ask for any files on disk to attach to a note: copy or move them into
   * `folder` (vault paths back), or keep them where they are (absolute paths back).
   * Null when the person cancelled or the platform has no file dialog.
   */
  attachFiles(folder: string, mode: "copy" | "move" | "link"): Promise<{ vault: string[]; outside: string[] } | null>;
  /** Open a file outside the vault with its default app. */
  openExternalFile(path: string): Promise<void>;
  /** Open a web, mail or phone link in the system browser or app. */
  openUrl(url: string): Promise<void>;
  /** The first stream address in a radio playlist (.m3u, .pls), or null. */
  streamResolve(url: string): Promise<string | null>;
  /** A web page's HTML and final address, or null when it cannot be read. */
  fetchPage(url: string): Promise<{ url: string; html: string } | null>;
  /** Send a translation request (see core/translate.ts) and return the answer's text; rejects with the service's error. */
  translateFetch(req: { url: string; body?: string; auth?: string }): Promise<string>;
  /** Title and channel of a YouTube video, or null when offline. */
  youtubeInfo(id: string): Promise<{ title: string; author: string } | null>;
  /** Ask where to save and write text there. Returns false if cancelled. */
  saveText(defaultName: string, content: string, ext: string): Promise<boolean>;
  /** Ask where to save and write binary data there. Returns false if cancelled. */
  saveBytes(defaultName: string, bytes: Uint8Array, ext: string): Promise<boolean>;
  vaultBackup(): Promise<string>;
  /** Show an entry in the system file manager (desktop only). */
  revealInOs(path: string): Promise<void>;
  /** Absolute path of an entry on disk (desktop) or its vault path (browser). */
  absPath(path: string): Promise<string>;
  /** System shell (only when enabled in settings; the Rust side checks too). */
  terminalExec(command: string, shell: string, cwd: string): Promise<{ stdout: string; stderr: string; code: number }>;
  mcpStart(port: number, token: string): Promise<number>;
  mcpStop(): Promise<void>;
  mcpRespond(id: number, body: string): Promise<void>;
}

/** Paths that changed in the vault at `root`, or `many` when there are too many to list. */
export interface OutsideEvent { root: string; changes: { path: string; exists: boolean }[]; many: boolean }

export type DeleteTo = "vault" | "system" | "permanent";
export interface Trashed { batch: string; path: string; at: number; size: number }
export interface Snapshot { ts: number; size: number }

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

const bytes = (buf: ArrayBuffer | number[]) => (buf instanceof ArrayBuffer ? new Uint8Array(buf) : Uint8Array.from(buf));

let stopWatching: (() => void) | undefined;

const tauriBackend: VaultBackend = {
  openSampleVault: () => invoke("open_sample_vault"),
  createVault: (parent, name) => invoke("create_vault", { parent, name }),
  openVault: (path) => invoke("open_vault", { path }),
  defaultVaultParent: () => invoke("default_vault_parent"),
  async pickFolder() {
    const android = await import("../state/androidFolders");
    if (android.isAndroid()) return android.pickAndroidFolder();
    // An iPhone app works in its own folder, which the Files app shows.
    if (isIos()) return invoke("default_vault_parent");
    const { open } = await import("@tauri-apps/plugin-dialog");
    const res = await open({ directory: true, multiple: false });
    return typeof res === "string" ? res : null;
  },
  scan: () => invoke("vault_scan"),
  read: (path) => invoke("note_read", { path }),
  readMany: (paths) => invoke("notes_read_many", { paths }),
  write: (path, content) => invoke("note_write", { path, content }),
  createNote: (path, content) => invoke("note_create", { path, content }),
  createFolder: (path) => invoke("folder_create", { path }),
  rename: (from, to) => invoke("entry_rename", { from, to }),
  trash: (path, to) => invoke("entry_trash", { path, to: to ?? null }),
  trashList: () => invoke("trash_list"),
  trashRead: (batch, path) => invoke<ArrayBuffer | number[]>("trash_read", { batch, path }).then(bytes),
  trashRestore: (batch, path) => invoke("trash_restore", { batch, path }),
  trashPurge: (batch, path) => invoke("trash_purge", { batch, path }),
  async loadProfile() {
    const p = await invoke<Partial<WorkspaceProfile>>("load_profile");
    const d = defaultProfile();
    return { ...d, ...p, banner: { ...d.banner, ...p.banner } };
  },
  saveProfile: (profile) => invoke("save_profile", { profile }),
  assetWrite: (name, data) => invoke("asset_write", { name, data }),
  assetRead: (name) => invoke("asset_read", { name }),
  assetDelete: (name) => invoke("asset_delete", { name }),
  search: (query, sort = "relevance", limit = 100) => invoke("index_search", { query, sort, limit }),
  tags: () => invoke("index_tags"),
  links: (path) => invoke("index_links", { path }),
  summaries: () => invoke("index_summaries"),
  aliases: () => invoke("index_aliases"),
  unresolved: () => invoke("index_unresolved"),
  rebuildIndex: () => invoke("index_rebuild"),
  touchIndex: (paths) => invoke("index_touch", { paths }),
  async watchVault(onChange) {
    const { listen } = await import("@tauri-apps/api/event");
    stopWatching?.();
    stopWatching = await listen<OutsideEvent>("vault-changed", (e) => onChange(e.payload));
    return invoke<boolean>("vault_watch");
  },
  storeRead: (name) => invoke("store_read", { name }),
  storeWrite: (name, value) => invoke("store_write", { name, value }),
  appStoreRead: (name) => invoke("app_store_read", { name }),
  appStoreWrite: (name, value) => invoke("app_store_write", { name, value }),
  historyList: (path) => invoke("history_list", { path }),
  historySnapshot: (path, content, keep) => invoke("history_snapshot", { path, content, keep: keep ?? null }),
  historyClear: (path) => invoke("history_clear", { path: path ?? null }),
  historyRead: (path, ts) => invoke("history_read", { path, ts }),
  attachments: () => invoke("attachments_list"),
  fileRead: (path) => invoke<ArrayBuffer | number[]>("file_read", { path }).then(bytes),
  fileWrite: (path, data) => invoke("file_write", { path, data }),
  fileAdd: (folder, name, data) => invoke("file_add", { folder, name, data }),
  async importFiles(folder) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const res = await open({ multiple: true, filters: [{ name: "Markdown / PDF / media", extensions: ["md", "markdown", "pdf", "png", "jpg", "jpeg", "gif", "webp", "svg", "mp3", "wav", "ogg", "m4a", "mp4", "webm"] }] });
    const sources = Array.isArray(res) ? res : res ? [res] : [];
    return sources.length ? invoke("files_import", { sources, folder }) : [];
  },
  async attachFiles(folder, mode) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const res = await open({ multiple: true });
    const sources = Array.isArray(res) ? res : res ? [res] : [];
    if (!sources.length) return null;
    if (mode === "link") return { vault: [], outside: sources };
    return { vault: await invoke<string[]>(mode === "move" ? "files_move_in" : "files_import", { sources, folder }), outside: [] };
  },
  openExternalFile: (path) => invoke("open_external_file", { path }),
  openUrl: (url) => invoke("plugin:opener|open_url", { url }),
  streamResolve: (url) => invoke<string | null>("stream_resolve", { url }).catch(() => null),
  filesUnder: (folder) => invoke<string[]>("site_files", { folder }),
  webRequest: (req) => invoke("web_request", { ...req, body: req.body ?? null }),
  fetchPage: (url) => invoke<[string, string]>("page_fetch", { url }).then(([at, html]) => ({ url: at, html })).catch(() => null),
  translateFetch: (req) => invoke<string>("translate_fetch", { url: req.url, body: req.body ?? null, auth: req.auth ?? null }),
  async youtubeInfo(id) {
    try {
      const j = JSON.parse(await invoke<string>("youtube_info", { id })) as { title?: string; author_name?: string };
      return j.title ? { title: j.title, author: j.author_name ?? "" } : null;
    } catch { return null; }
  },
  async saveText(defaultName, content, ext) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const path = await save({ defaultPath: defaultName, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
    if (!path) return false;
    await invoke("export_text", { path, content });
    return true;
  },
  async saveBytes(defaultName, bytes, ext) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const path = await save({ defaultPath: defaultName, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
    if (!path) return false;
    await invoke("export_bytes", { path, bytes: Array.from(bytes) });
    return true;
  },
  vaultBackup: () => invoke("vault_backup"),
  revealInOs: (path) => invoke("reveal_in_os", { path }),
  absPath: (path) => invoke("entry_abs_path", { path }),
  terminalExec: (command, shell, cwd) => invoke("terminal_exec", { command, shell, cwd }),
  mcpStart: (port, token) => invoke("mcp_start", { port, token }),
  mcpStop: () => invoke("mcp_stop"),
  mcpRespond: (id, body) => invoke("mcp_respond", { id, body }),
};

// Desktop/phone app: Rust. Browser version (PWA): Google Drive or GitHub. Dev server and tests: memory.
export const backend: VaultBackend = inTauri() ? tauriBackend : isWeb() ? cloudBackend : memoryBackend;
