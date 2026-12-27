// Vault backend of the browser version. The vault lives in the cloud the
// desktop and phone apps sync to: a Google Drive folder or a private GitHub
// repository. A full copy is kept in this browser (IndexedDB), so the app
// opens at once and works offline; every change is saved here first and
// `syncCloudVault()` sends it and fetches what other devices changed (every
// few minutes, when the tab comes back, or with the sync button). Same file
// rules as the app's sync engine (`isSyncedPath`).
import { defaultProfile, type Vault, type VaultTree, type WorkspaceProfile } from "../state/types";
import type { Snapshot, VaultBackend } from "./index";
import { memoryAliases, memoryLinks, memorySearch, memorySummaries, memoryTags, memoryUnresolved, type Doc } from "./memoryIndex";
import { memoryBackend } from "./memory";
import * as drive from "../web/drive";
import { driveRemote } from "../web/driveRemote";
import { createGithubVault, githubRemote, hasGithubToken } from "../web/github";
import { sealedRemote } from "../web/sealed";
import { hasToken } from "../web/google";
import { isSyncedPath, mimeOf, type Put, type Remote, type RemoteEntry } from "../web/remote";
import { cacheGet, cachePut, vaultGet, vaultPut } from "../web/textCache";

export type CloudKind = "drive" | "github";
export const DEVICE = "Web";

const PREFIX: Record<CloudKind, string> = { drive: "gdrive:", github: "github:" };
export const cloudRoot = (kind: CloudKind, id: string) => `${PREFIX[kind]}${id}`;
function parseRoot(root: string): { kind: CloudKind; id: string } {
  if (root.startsWith(PREFIX.github)) return { kind: "github", id: root.slice(PREFIX.github.length) };
  if (root.startsWith(PREFIX.drive)) return { kind: "drive", id: root.slice(PREFIX.drive.length) };
  return { kind: "drive", id: root };
}

interface Rec { rev?: string; ref?: string; size: number; created: number; modified: number; text?: string; bytes?: Uint8Array }

interface Open {
  kind: CloudKind;
  id: string;
  name: string;
  created: number;
  files: Map<string, Rec>;
  /** Folders known here (empty ones too; the cloud only keeps files). */
  folders: Set<string>;
  /** Saved here, not yet in the cloud. */
  dirty: Set<string>;
  /** Removed here, still to remove in the cloud. */
  removed: Map<string, RemoteEntry>;
  lastSync: number;
}

interface CopyV2 { v: 2; kind: CloudKind; id: string; name: string; created: number; files: [string, Rec][]; folders: string[]; dirty: string[]; removed: [string, RemoteEntry][]; lastSync: number }
interface CopyV1 { v: 1; id: string; name: string; created: number; files: [string, { id: string; md5?: string; size: number; created: number; modified: number; text?: string }][]; folders: [string, string][]; dirty: string[] }

let cur: Open | null = null;
const remotes = new Map<string, Remote>();

const enc = new TextEncoder();
const dec = new TextDecoder();

function need(): Open {
  if (!cur) throw { code: "no-vault", detail: "no vault" };
  return cur;
}

function remoteOf(v: Open): Remote {
  const key = `${v.kind}:${v.id}`;
  let r = remotes.get(key);
  if (!r) {
    r = sealedRemote(v.kind === "github" ? githubRemote(v.id, v.name, DEVICE) : driveRemote(v.id), key);
    remotes.set(key, r);
  }
  return r;
}

const isText = (path: string) => /\.(md|markdown|canvas|base|txt|csv)$/i.test(path) || /^\.nosidian\/[^/]+\.json$/.test(path);
const hidden = (path: string) => path.split("/").some((p) => p.startsWith("."));
const kindOf = (path: string) => (/\.(md|markdown)$/i.test(path) ? ("markdown" as const) : /\.pdf$/i.test(path) ? ("pdf" as const) : /\.canvas$/i.test(path) ? ("canvas" as const) : /\.base$/i.test(path) ? ("base" as const) : null);
const parentOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");

function validate(path: string) {
  if (!path || path.startsWith("/") || path.split("/").some((s) => s === ".." || s === "" || s === ".") || /[\\:*?"<>|]/.test(path))
    throw { code: "invalid-path", detail: path };
}

// ---------- Local copy ----------

function toCopy(v: Open): CopyV2 {
  // Binary content is kept only while it still has to go up.
  const files = [...v.files].map(([p, r]) => [p, { rev: r.rev, ref: r.ref, size: r.size, created: r.created, modified: r.modified, text: r.text, bytes: v.dirty.has(p) ? r.bytes : undefined }] as [string, Rec]);
  return { v: 2, kind: v.kind, id: v.id, name: v.name, created: v.created, files, folders: [...v.folders], dirty: [...v.dirty], removed: [...v.removed], lastSync: v.lastSync };
}
function fromCopy(c: CopyV2 | CopyV1): Open {
  if (c.v === 2) return { kind: c.kind, id: c.id, name: c.name, created: c.created, files: new Map(c.files), folders: new Set(c.folders), dirty: new Set(c.dirty), removed: new Map(c.removed), lastSync: c.lastSync };
  // First web versions kept Drive ids and checksums under other names.
  const files = new Map<string, Rec>(c.files.map(([p, r]) => [p, { rev: r.md5, ref: r.id || undefined, size: r.size, created: r.created, modified: r.modified, text: r.text }]));
  return { kind: "drive", id: c.id, name: c.name, created: c.created, files, folders: new Set(c.folders.map(([p]) => p).filter(Boolean)), dirty: new Set(c.dirty), removed: new Map(), lastSync: 0 };
}
const copyKey = (kind: CloudKind, id: string) => (kind === "drive" ? id : `github:${id}`);

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function persist(v: Open, now = false): Promise<void> {
  clearTimeout(saveTimer);
  if (now) return vaultPut(copyKey(v.kind, v.id), toCopy(v));
  saveTimer = setTimeout(() => void vaultPut(copyKey(v.kind, v.id), toCopy(v)), 300);
  return Promise.resolve();
}
if (typeof window !== "undefined") window.addEventListener("pagehide", () => { if (cur) void persist(cur, true); });

function vaultOf(v: Open): Vault {
  return { root: cloudRoot(v.kind, v.id), meta: { id: v.id, name: v.name, createdAt: v.created, formatVersion: 1 } };
}

/** Save text or bytes at `path`; it goes to the cloud with the next sync. */
function put(v: Open, path: string, data: string | Uint8Array): Promise<void> {
  const now = Date.now();
  const old = v.files.get(path);
  const rec: Rec = { ...(old ?? { size: 0, created: now }), modified: now };
  if (typeof data === "string") { rec.text = data; rec.bytes = undefined; rec.size = enc.encode(data).length; }
  else { rec.bytes = data; rec.text = undefined; rec.size = data.length; }
  v.files.set(path, rec);
  for (let d = parentOf(path); d; d = parentOf(d)) v.folders.add(d);
  v.dirty.add(path);
  v.removed.delete(path);
  return persist(v);
}

function remove(v: Open, path: string) {
  const r = v.files.get(path);
  if (r?.rev && r.ref) v.removed.set(path, { path, rev: r.rev, ref: r.ref, size: r.size, modified: r.modified, created: r.created });
  v.files.delete(path);
  v.dirty.delete(path);
}

async function textOf(v: Open, e: { ref: string; rev: string }): Promise<string> {
  const hit = await cacheGet(e.ref, e.rev);
  if (hit !== null) return hit;
  const text = dec.decode(await remoteOf(v).download(e));
  void cachePut(e.ref, e.rev, text);
  return text;
}

async function bytesOf(v: Open, path: string): Promise<Uint8Array> {
  const r = v.files.get(path);
  if (!r) throw { code: "not-found", detail: path };
  if (r.bytes) return r.bytes;
  if (r.text !== undefined) return enc.encode(r.text);
  if (!r.ref) throw { code: "not-found", detail: path };
  const b = await remoteOf(v).download({ ref: r.ref, size: r.size });
  // Keep small files for this session; big ones are fetched again when needed.
  if (b.length < 20 * 1024 * 1024) r.bytes = b;
  return b;
}

async function pool<T>(items: T[], n: number, job: (x: T) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await job(items[i++]); }));
}

// ---------- Sync ----------

let running: Promise<{ uploaded: number; changed: string[] }> | null = null;

/** Fetch what changed elsewhere, then send what changed here. */
export function syncCloudVault(): Promise<{ uploaded: number; changed: string[] }> {
  if (running) return running;
  const v = cur;
  if (!v) return Promise.resolve({ uploaded: 0, changed: [] });
  running = runSync(v).finally(() => { running = null; });
  return running;
}

async function runSync(v: Open): Promise<{ uploaded: number; changed: string[] }> {
  const remote = remoteOf(v);
  const { files: theirs, folders } = await remote.list();
  if (cur !== v) return { uploaded: 0, changed: [] };
  const changed: string[] = [];
  const texts: [string, RemoteEntry][] = [];
  for (const f of folders) if (isSyncedPath(`${f}/x.md`) || f.startsWith(".nosidian")) v.folders.add(f);
  for (const [path, e] of theirs) {
    if (!isSyncedPath(path)) continue;
    const gone = v.removed.get(path);
    if (gone) {
      if (gone.rev === e.rev) continue; // still to remove there
      v.removed.delete(path); // changed elsewhere: that edit wins
    }
    const mine = v.files.get(path);
    if (v.dirty.has(path)) {
      // Edited here too: this edit wins and replaces theirs.
      if (mine) mine.ref = e.ref;
      continue;
    }
    if (mine && mine.rev === e.rev) continue;
    v.files.set(path, { rev: e.rev, ref: e.ref, size: e.size, created: mine?.created ?? e.created, modified: e.modified, text: mine?.text });
    if (isText(path)) texts.push([path, e]);
    for (let d = parentOf(path); d; d = parentOf(d)) v.folders.add(d);
    changed.push(path);
  }
  // Removed elsewhere (and not edited here since).
  for (const [path, r] of [...v.files]) {
    if (r.rev && !theirs.has(path) && !v.dirty.has(path) && isSyncedPath(path)) { v.files.delete(path); changed.push(path); }
  }
  for (const path of [...v.removed.keys()]) if (!theirs.has(path)) v.removed.delete(path);
  await pool(texts, 8, async ([path, e]) => {
    const r = v.files.get(path);
    if (r) r.text = await textOf(v, e).catch(() => r.text ?? "");
  });

  // Send.
  const puts: Put[] = [];
  const sent = new Map<string, string | Uint8Array>();
  for (const path of v.dirty) {
    const r = v.files.get(path);
    if (!r) continue;
    if (!isSyncedPath(path)) continue;
    const data = r.text ?? r.bytes;
    if (data === undefined) continue;
    sent.set(path, data);
    puts.push({ path, bytes: typeof data === "string" ? enc.encode(data) : data, text: typeof data === "string", prev: theirs.get(path) });
  }
  const dels = [...v.removed.values()].filter((d) => theirs.has(d.path));
  let uploaded = 0;
  if (puts.length || dels.length) {
    const back = await remote.push(puts, dels);
    for (const e of back) {
      const r = v.files.get(e.path);
      if (!r) continue;
      r.rev = e.rev;
      r.ref = e.ref;
      // Edited again while it went up: stays marked for the next run.
      const now = r.text ?? r.bytes;
      if (now === sent.get(e.path)) { v.dirty.delete(e.path); if (r.text === undefined) r.bytes = r.bytes && r.bytes.length < 20 * 1024 * 1024 ? r.bytes : undefined; }
      if (r.text !== undefined) void cachePut(e.ref, e.rev, r.text);
    }
    for (const d of dels) v.removed.delete(d.path);
    uploaded = puts.length + dels.length;
  }
  // Changes here that never need to go up (local-only files).
  for (const path of [...v.dirty]) if (!isSyncedPath(path)) v.dirty.delete(path);
  v.lastSync = Date.now();
  await persist(v, true);
  return { uploaded, changed };
}

/** The open cloud vault. */
export function openCloudVault(): { kind: CloudKind; id: string; name: string; lastSync: number; pending: number } | null {
  return cur ? { kind: cur.kind, id: cur.id, name: cur.name, lastSync: cur.lastSync, pending: cur.dirty.size + cur.removed.size } : null;
}

function signedIn(kind: CloudKind): boolean {
  return kind === "github" ? hasGithubToken() : hasToken();
}

// ---------- Backend ----------

function docs(v: Open): Record<string, Doc> {
  const out: Record<string, Doc> = {};
  for (const [p, r] of v.files) if (r.text !== undefined && !hidden(p) && /\.(md|markdown)$/i.test(p)) out[p] = { content: r.text, modified: r.modified };
  return out;
}

const PROFILE_KEY = "nosidian.web.profile.";
const history = new Map<string, { ts: number; content: string }[]>();

function toBytes(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}
function toB64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function freeName(v: Open, folder: string, name: string): string {
  const clean = name.replace(/[/\\:*?"<>|]/g, "").trim() || "file";
  const dot = clean.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [clean.slice(0, dot), clean.slice(dot)] : [clean, ""];
  for (let i = 0; ; i++) {
    const rel = `${folder ? `${folder}/` : ""}${i ? `${stem} ${i}` : stem}${ext}`;
    if (!v.files.has(rel)) return rel;
  }
}

/** Ask for files with the browser's file dialog. */
function pickFiles(accept = ""): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    if (accept) input.accept = accept;
    input.style.display = "none";
    let done = false;
    const finish = (files: File[]) => { if (done) return; done = true; input.remove(); resolve(files); };
    input.addEventListener("change", () => finish([...(input.files ?? [])]));
    input.addEventListener("cancel", () => finish([]));
    document.body.appendChild(input);
    input.click();
  });
}

function downloadBlob(name: string, blob: Blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function addFiles(folder: string, files: File[]): Promise<string[]> {
  const v = need();
  const out: string[] = [];
  for (const f of files) {
    const rel = freeName(v, folder, f.name);
    await put(v, rel, new Uint8Array(await f.arrayBuffer()));
    out.push(rel);
  }
  return out;
}

let newKind: CloudKind = "drive";
/** Where the next `createVault` makes the vault (the picker's choice). */
export function setNewVaultKind(k: CloudKind): void { newKind = k; }

/** Make a new vault in the cloud (Drive folder or GitHub repository). */
export async function createCloudVault(kind: CloudKind, name: string): Promise<Vault> {
  const n = name.trim();
  if (!n || /[/\\:*?"<>|]/.test(n)) throw { code: "invalid-vault-name", detail: name };
  const info = kind === "github" ? await createGithubVault(n, DEVICE) : await drive.createVaultFolder(n, DEVICE);
  cur = { kind, id: info.id, name: kind === "github" ? n : info.name, created: info.created, files: new Map(), folders: new Set(), dirty: new Set(), removed: new Map(), lastSync: Date.now() };
  history.clear();
  await persist(cur, true);
  return vaultOf(cur);
}

export const cloudBackend: VaultBackend = {
  async openSampleVault() {
    throw { code: "unknown", detail: "sample vault" };
  },
  async createVault(_parent, name) {
    return createCloudVault(newKind, name);
  },
  async openVault(path) {
    const { kind, id } = parseRoot(path);
    if (cur && cur.kind === kind && cur.id === id) return vaultOf(cur);
    const copy = await vaultGet<CopyV2 | CopyV1>(copyKey(kind, id));
    if (copy && (copy.v === 1 || copy.v === 2)) cur = fromCopy(copy);
    else {
      // No copy here yet: fetch it now, but only with a sign-in at hand (never
      // wait on a sign-in window at startup; the vault list asks instead).
      if (!signedIn(kind)) throw { code: kind === "github" ? "sync-signed-out" : "google-signed-out", detail: "" };
      const name = kind === "github" ? id.split("/").pop() ?? id : (await drive.getItem(id)).name;
      cur = { kind, id, name, created: Date.now(), files: new Map(), folders: new Set(), dirty: new Set(), removed: new Map(), lastSync: 0 };
      await syncCloudVault();
    }
    history.clear();
    return vaultOf(cur);
  },
  async defaultVaultParent() { return ""; },
  async pickFolder() { return null; },
  async scan(): Promise<VaultTree> {
    const v = need();
    const notes = [];
    const files = [];
    for (const [path, r] of v.files) {
      if (hidden(path)) continue;
      const kind = kindOf(path);
      if (kind) notes.push({ path, kind, size: r.size, modified: r.modified, created: r.created });
      else files.push({ path, size: r.size, modified: r.modified, created: r.created });
    }
    notes.sort((a, b) => a.path.localeCompare(b.path));
    files.sort((a, b) => a.path.localeCompare(b.path));
    const folders = new Set<string>();
    for (const k of v.folders) if (k && !hidden(k)) folders.add(k);
    for (const p of v.files.keys()) if (!hidden(p)) for (let d = parentOf(p); d; d = parentOf(d)) folders.add(d);
    return { notes, folders: [...folders].sort(), files };
  },
  async read(path) {
    const r = need().files.get(path);
    if (!r) throw { code: "not-found", detail: path };
    if (r.text !== undefined) return r.text;
    return dec.decode(await bytesOf(need(), path));
  },
  async write(path, content) {
    validate(path);
    await put(need(), path, content);
  },
  async createNote(path, content) {
    validate(path);
    if (need().files.has(path)) throw { code: "already-exists", detail: path };
    await put(need(), path, content);
  },
  async createFolder(path) {
    validate(path);
    const v = need();
    if (v.folders.has(path)) throw { code: "already-exists", detail: path };
    for (let d = path; d; d = parentOf(d)) v.folders.add(d);
    await persist(v);
  },
  async rename(from, to) {
    validate(to);
    const v = need();
    if (v.files.has(to) || v.folders.has(to)) throw { code: "already-exists", detail: to };
    const under = (p: string) => p === from || p.startsWith(`${from}/`);
    const moving = [...v.files.keys()].filter(under);
    if (!moving.length && !v.folders.has(from)) throw { code: "not-found", detail: from };
    const dest = (p: string) => (p === from ? to : to + p.slice(from.length));
    // In the cloud a move is a new file plus a removal (one commit on GitHub).
    for (const p of moving) {
      const r = v.files.get(p)!;
      const data = r.text ?? (await bytesOf(v, p));
      remove(v, p);
      const nr: Rec = { size: r.size, created: r.created, modified: r.modified };
      if (typeof data === "string") nr.text = data; else nr.bytes = data;
      v.files.set(dest(p), nr);
      v.dirty.add(dest(p));
      v.removed.delete(dest(p));
    }
    for (const f of [...v.folders].filter(under)) { v.folders.delete(f); v.folders.add(dest(f)); }
    for (const [p, list] of [...history]) if (under(p)) { history.delete(p); history.set(dest(p), list); }
    for (let d = parentOf(to); d; d = parentOf(d)) v.folders.add(d);
    await persist(v);
  },
  async trash(path) {
    const v = need();
    const under = (p: string) => p === path || p.startsWith(`${path}/`);
    for (const p of [...v.files.keys()].filter(under)) remove(v, p);
    for (const f of [...v.folders].filter(under)) v.folders.delete(f);
    await persist(v);
    return v.kind === "github" ? `GitHub history/${path}` : `Google Drive bin/${path}`;
  },
  async loadProfile() {
    const d = defaultProfile();
    try {
      const raw = localStorage.getItem(PROFILE_KEY + need().id);
      const p = raw ? (JSON.parse(raw) as Partial<WorkspaceProfile>) : {};
      return { ...d, ...p, banner: { ...d.banner, ...p.banner } };
    } catch { return d; }
  },
  async saveProfile(p) {
    try { localStorage.setItem(PROFILE_KEY + need().id, JSON.stringify(p)); } catch { /* full */ }
    return p;
  },
  async assetWrite(name, data) {
    await put(need(), `.nosidian/assets/${name}`, toBytes(data));
  },
  async assetRead(name) {
    const path = `.nosidian/assets/${name}`;
    return `data:${mimeOf(path)};base64,${toB64(await bytesOf(need(), path))}`;
  },
  async assetDelete(name) {
    const v = need();
    remove(v, `.nosidian/assets/${name}`);
    await persist(v);
  },
  async search(query, sort, limit) { return memorySearch(docs(need()), query, sort, limit); },
  async tags() { return memoryTags(docs(need())); },
  async links(path) { return memoryLinks(docs(need()), path); },
  async summaries() { return memorySummaries(docs(need())); },
  async aliases() { return memoryAliases(docs(need())); },
  async unresolved() { return memoryUnresolved(docs(need())); },
  async rebuildIndex() { return Object.keys(docs(need())).length; },
  async storeRead<T>(name: string) {
    const r = cur?.files.get(`.nosidian/${name}.json`);
    if (!r?.text) return null;
    try { return JSON.parse(r.text) as T; } catch { return null; }
  },
  async storeWrite(name, value) {
    const v = need();
    const path = `.nosidian/${name}.json`;
    const text = JSON.stringify(value, null, 2);
    if (v.files.get(path)?.text === text) return;
    await put(v, path, text);
  },
  async appStoreRead<T>(name: string) {
    try { const v = localStorage.getItem(`nosidian.app.${name}`); return v ? (JSON.parse(v) as T) : null; } catch { return null; }
  },
  async appStoreWrite(name, value) {
    try { localStorage.setItem(`nosidian.app.${name}`, JSON.stringify(value)); } catch { /* full */ }
  },
  async historyList(path): Promise<Snapshot[]> {
    return (history.get(path) ?? []).map((h) => ({ ts: h.ts, size: h.content.length })).reverse();
  },
  async historySnapshot(path, content, keep = 60) {
    const list = history.get(path) ?? [];
    if (list[list.length - 1]?.content === content) return null;
    const ts = Math.max(Date.now(), (list[list.length - 1]?.ts ?? 0) + 1);
    list.push({ ts, content });
    history.set(path, list.slice(-keep));
    return { ts, size: content.length };
  },
  async historyRead(path, ts) {
    const h = history.get(path)?.find((x) => x.ts === ts);
    if (!h) throw { code: "not-found", detail: path };
    return h.content;
  },
  async historyClear(path) {
    if (path === undefined) history.clear(); else history.delete(path);
  },
  async attachments() {
    return [...need().files.keys()].filter((p) => !hidden(p) && !/\.(md|markdown)$/i.test(p)).sort();
  },
  async filesUnder(folder) { return [...need().files.keys()].filter((p) => p.startsWith(`${folder}/`)); },
  /** The browser asks by itself, so sites that do not allow it stay out of reach. */
  async webRequest(req) {
    const r = await fetch(req.url, { method: req.method, headers: req.headers, body: req.body === undefined ? undefined : Uint8Array.from(atob(req.body), (c) => c.charCodeAt(0)) });
    const { bytesTo64 } = await import("../lib/base64");
    return { status: r.status, headers: Object.fromEntries(r.headers), body: bytesTo64(new Uint8Array(await r.arrayBuffer())) };
  },
  async fileRead(path) { return bytesOf(need(), path); },
  async fileWrite(path, data) {
    validate(path);
    await put(need(), path, toBytes(data));
  },
  async fileAdd(folder, name, data) {
    const v = need();
    const rel = freeName(v, folder, name);
    await put(v, rel, toBytes(data));
    return rel;
  },
  async importFiles(folder) {
    return addFiles(folder, await pickFiles(".md,.markdown,.pdf,.png,.jpg,.jpeg,.gif,.webp,.svg,.mp3,.wav,.ogg,.m4a,.mp4,.webm"));
  },
  async attachFiles(folder) {
    const files = await pickFiles();
    if (!files.length) return null;
    return { vault: await addFiles(folder, files), outside: [] };
  },
  async openExternalFile(path) {
    window.open(path, "_blank", "noopener");
  },
  async openUrl(url) { window.open(url, "_blank", "noopener"); },
  fetchPage: (url) => memoryBackend.fetchPage(url),
  translateFetch: (req) => memoryBackend.translateFetch(req),
  streamResolve: (url) => memoryBackend.streamResolve(url),
  async youtubeInfo(id: string) {
    try {
      const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`);
      const j = (await r.json()) as { title?: string; author_name?: string };
      return j.title ? { title: j.title, author: j.author_name ?? "" } : null;
    } catch { return null; }
  },
  async saveText(name, content) {
    downloadBlob(name, new Blob([content], { type: "text/plain" }));
    return true;
  },
  async saveBytes(name, bytes) {
    downloadBlob(name, new Blob([bytes as BlobPart]));
    return true;
  },
  async vaultBackup() {
    const v = need();
    const notes = [...v.files].filter(([p, r]) => r.text !== undefined && !hidden(p)).map(([path, r]) => ({ path, content: r.text, modified: r.modified }));
    return JSON.stringify({ format: "nosidian-backup-1", createdAt: Date.now(), folders: [...v.folders], notes }, null, 2);
  },
  async revealInOs() {},
  async absPath(path) { return path; },
  async terminalExec() { throw { code: "shell-disabled", detail: "the system shell needs the desktop app" }; },
  async mcpStart() { throw { code: "unknown", detail: "the MCP bridge needs the desktop app" }; },
  async mcpStop() {},
  async mcpRespond() {},
};
