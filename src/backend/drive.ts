// Vault backend of the browser version: the vault is a NoSidian folder in
// Google Drive (the same folder the desktop and phone apps sync to). A full
// copy is kept in this browser (IndexedDB), so a reload opens at once and
// needs no sign-in. Note edits are saved here first and sent to Drive by
// `syncDrive()`, which also fetches what other devices changed (every few
// minutes, on focus, or with the sync button).
import { defaultProfile, type Vault, type VaultTree, type WorkspaceProfile } from "../state/types";
import type { Snapshot, VaultBackend } from "./index";
import { memoryLinks, memorySearch, memorySummaries, memoryTags, type Doc } from "./memoryIndex";
import * as drive from "../web/drive";
import { hasToken } from "../web/google";
import { cacheDelete, cacheGet, cachePut, vaultGet, vaultPut } from "../web/textCache";

const ROOT_PREFIX = "gdrive:";
export const DEVICE = "Web";

interface Rec { id: string; md5?: string; size: number; created: number; modified: number; text?: string; bytes?: Uint8Array }

interface Open { id: string; name: string; created: number; files: Map<string, Rec>; folders: Map<string, string>; dirty: Set<string> }

interface VaultCopy { v: 1; id: string; name: string; created: number; files: [string, Rec][]; folders: [string, string][]; dirty: string[] }

function toSnapshot(v: Open): VaultCopy {
  // Binary content is not kept (fetched again when needed).
  const files = [...v.files].map(([p, r]) => [p, { id: r.id, md5: r.md5, size: r.size, created: r.created, modified: r.modified, text: r.text }] as [string, Rec]);
  return { v: 1, id: v.id, name: v.name, created: v.created, files, folders: [...v.folders], dirty: [...v.dirty] };
}
function fromSnapshot(s: VaultCopy): Open {
  return { id: s.id, name: s.name, created: s.created, files: new Map(s.files), folders: new Map(s.folders), dirty: new Set(s.dirty) };
}
let saveTimer: ReturnType<typeof setTimeout> | undefined;
function persist(v: Open, now = false): Promise<void> {
  clearTimeout(saveTimer);
  if (now) return vaultPut(v.id, toSnapshot(v));
  saveTimer = setTimeout(() => void vaultPut(v.id, toSnapshot(v)), 300);
  return Promise.resolve();
}
if (typeof window !== "undefined") window.addEventListener("pagehide", () => { if (cur) void persist(cur, true); });

let cur: Open | null = null;

const enc = new TextEncoder();
const dec = new TextDecoder();

function need(): Open {
  if (!cur) throw { code: "no-vault", detail: "no vault" };
  return cur;
}

export const driveRoot = (id: string) => `${ROOT_PREFIX}${id}`;
export const isDriveRoot = (root: string) => root.startsWith(ROOT_PREFIX);
const idOf = (root: string) => (isDriveRoot(root) ? root.slice(ROOT_PREFIX.length) : root);

const isText = (path: string) => /\.(md|markdown)$/i.test(path) || /^\.nosidian\/[^/]+\.json$/.test(path);
const hidden = (path: string) => path.split("/").some((p) => p.startsWith("."));
const kindOf = (path: string) => (/\.(md|markdown)$/i.test(path) ? ("markdown" as const) : /\.pdf$/i.test(path) ? ("pdf" as const) : null);
const parentOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

const MIME: Record<string, string> = {
  md: "text/markdown", markdown: "text/markdown", json: "application/json", pdf: "application/pdf", png: "image/png", jpg: "image/jpeg",
  jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg",
  m4a: "audio/mp4", mp4: "video/mp4", webm: "video/webm", txt: "text/plain", canvas: "application/json",
};
const mimeOf = (path: string) => MIME[path.slice(path.lastIndexOf(".") + 1).toLowerCase()] ?? "application/octet-stream";

function validate(path: string) {
  if (!path || path.startsWith("/") || path.split("/").some((s) => s === ".." || s === "" || s === "." ) || /[\\:*?"<>|]/.test(path))
    throw { code: "invalid-path", detail: path };
}

// Drive changes go one at a time, so a folder is never made twice and a
// later save never lands before an earlier one.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

async function ensureFolder(v: Open, dir: string): Promise<string> {
  const known = v.folders.get(dir);
  if (known) return known;
  const parent = await ensureFolder(v, parentOf(dir));
  const f = await drive.createFolder(baseName(dir), parent, { nsv: v.id });
  v.folders.set(dir, f.id);
  return f.id;
}

const stamp = (s?: string) => Date.parse(s ?? "") || Date.now();

/** Turn the flat Drive listing into vault paths. */
function layout(vaultId: string, items: drive.DriveItem[]) {
  const folderOf = new Map<string, { name: string; parent: string }>();
  for (const it of items) if (it.mimeType === drive.FOLDER_MIME) folderOf.set(it.id, { name: it.name, parent: it.parents?.[0] ?? "" });
  const memo = new Map<string, string | null>([[vaultId, ""]]);
  const pathOf = (id: string): string | null => {
    if (memo.has(id)) return memo.get(id)!;
    const parts: string[] = [];
    let at = id;
    for (let i = 0; i < 64; i++) {
      if (memo.has(at)) {
        const base = memo.get(at);
        const p = base === null ? null : [base, ...parts.reverse()].filter(Boolean).join("/");
        memo.set(id, p);
        return p;
      }
      const f = folderOf.get(at);
      if (!f) break;
      parts.push(f.name);
      at = f.parent;
    }
    memo.set(id, null);
    return null;
  };
  const folders = new Map<string, string>([["", vaultId]]);
  for (const id of folderOf.keys()) {
    const p = pathOf(id);
    if (p !== null && !folders.has(p)) folders.set(p, id);
  }
  const files = new Map<string, drive.DriveItem>();
  for (const it of items) {
    if (it.mimeType === drive.FOLDER_MIME || it.mimeType.startsWith("application/vnd.google-apps.")) continue;
    const dir = pathOf(it.parents?.[0] ?? "");
    if (dir === null) continue;
    const path = dir ? `${dir}/${it.name}` : it.name;
    // Two devices adding the same new file at once: keep the newest.
    const old = files.get(path);
    if (!old || stamp(old.modifiedTime) < stamp(it.modifiedTime)) files.set(path, it);
  }
  return { folders, files };
}

async function pool<T>(items: T[], n: number, job: (x: T) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await job(items[i++]); }));
}

async function textOf(it: drive.DriveItem): Promise<string> {
  const hit = await cacheGet(it.id, it.md5Checksum);
  if (hit !== null) return hit;
  const text = dec.decode(await drive.download(it.id));
  void cachePut(it.id, it.md5Checksum, text);
  return text;
}

function recOf(it: drive.DriveItem): Rec {
  return { id: it.id, md5: it.md5Checksum, size: Number(it.size ?? 0), created: stamp(it.createdTime), modified: stamp(it.modifiedTime) };
}

async function load(id: string): Promise<Open> {
  const meta = await drive.getItem(id);
  if ((meta as { trashed?: boolean }).trashed) throw { code: "not-found", detail: id };
  const { folders, files } = layout(id, await drive.listVaultItems(id));
  const v: Open = { id, name: meta.name, created: stamp(meta.createdTime), files: new Map(), folders, dirty: new Set() };
  const texts: [string, drive.DriveItem][] = [];
  for (const [path, it] of files) {
    v.files.set(path, recOf(it));
    if (isText(path)) texts.push([path, it]);
  }
  await pool(texts, 8, async ([path, it]) => {
    const r = v.files.get(path);
    if (r) r.text = await textOf(it).catch(() => "");
  });
  return v;
}

function vaultOf(v: Open): Vault {
  return { root: driveRoot(v.id), meta: { id: v.id, name: v.name, createdAt: v.created, formatVersion: 1 } };
}

/** Write text or bytes to `path` (new file or new content). */
function put(v: Open, path: string, data: string | Uint8Array): Promise<void> {
  const now = Date.now();
  const old = v.files.get(path);
  const rec: Rec = { ...(old ?? { id: "", size: 0, created: now }), modified: now };
  if (typeof data === "string") { rec.text = data; rec.bytes = undefined; rec.size = enc.encode(data).length; }
  else { rec.bytes = data; rec.text = undefined; rec.size = data.length; }
  v.files.set(path, rec);
  for (let d = parentOf(path); d && !v.folders.has(d); d = parentOf(d)) v.folders.set(d, "");
  if (typeof data === "string") {
    // Text is saved here and goes up with the next sync.
    v.dirty.add(path);
    return persist(v);
  }
  return serial(async () => {
    if (cur !== v) return;
    const bytes = typeof data === "string" ? enc.encode(data) : data;
    const live = v.files.get(path);
    if (!live) return;
    let it: drive.DriveItem;
    if (live.id) it = await drive.upload(live.id, {}, bytes, mimeOf(path));
    else {
      // Folders added locally have no id yet (""); ensureFolder makes them.
      const parent = await ensureFolder(v, parentOf(path));
      it = await drive.upload(null, { name: baseName(path), parents: [parent], appProperties: { nsv: v.id } }, bytes, mimeOf(path));
    }
    const after = v.files.get(path);
    if (after) { after.id = it.id; after.md5 = it.md5Checksum; }
    if (typeof data === "string") void cachePut(it.id, it.md5Checksum, data);
  });
}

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

async function bytesOf(v: Open, path: string): Promise<Uint8Array> {
  const r = v.files.get(path);
  if (!r) throw { code: "not-found", detail: path };
  if (r.bytes) return r.bytes;
  if (r.text !== undefined) return enc.encode(r.text);
  if (!r.id) throw { code: "not-found", detail: path };
  const b = await drive.download(r.id);
  // Keep small files for this session; big ones are fetched again when needed.
  if (b.length < 20 * 1024 * 1024) r.bytes = b;
  return b;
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

export const driveBackend: VaultBackend = {
  async openSampleVault() {
    throw { code: "unknown", detail: "sample vault" };
  },
  async createVault(_parent, name) {
    const n = name.trim();
    if (!n || /[/\\:*?"<>|]/.test(n)) throw { code: "invalid-vault-name", detail: name };
    const info = await drive.createVaultFolder(n, DEVICE);
    cur = { id: info.id, name: info.name, created: info.created, files: new Map(), folders: new Map([["", info.id]]), dirty: new Set() };
    await persist(cur, true);
    return vaultOf(cur);
  },
  async openVault(path) {
    const id = idOf(path);
    if (cur?.id === id) return vaultOf(cur);
    const snap = await vaultGet<VaultCopy>(id);
    if (snap?.v === 1) cur = fromSnapshot(snap);
    else {
      // No copy here yet: only fetch with a token at hand, never wait on a
      // Google window at startup (the vault list asks to sign in instead).
      if (!hasToken()) throw { code: "google-signed-out", detail: "" };
      cur = await load(id);
      await persist(cur, true);
    }
    history.clear();
    return vaultOf(cur);
  },
  async defaultVaultParent() { return ""; },
  async pickFolder() { return null; },
  async scan(): Promise<VaultTree> {
    const v = need();
    const notes = [];
    for (const [path, r] of v.files) {
      const kind = kindOf(path);
      if (!kind || hidden(path)) continue;
      notes.push({ path, kind, size: r.size, modified: r.modified, created: r.created });
    }
    notes.sort((a, b) => a.path.localeCompare(b.path));
    const folders = new Set<string>();
    for (const k of v.folders.keys()) if (k && !hidden(k)) folders.add(k);
    for (const p of v.files.keys()) if (!hidden(p)) for (let d = parentOf(p); d; d = parentOf(d)) folders.add(d);
    return { notes, folders: [...folders].sort() };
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
    if (v.folders.get(path)) throw { code: "already-exists", detail: path };
    v.folders.set(path, "");
    void persist(v);
    await serial(() => (cur === v ? ensureFolder(v, path).then(() => undefined) : Promise.resolve()));
  },
  async rename(from, to) {
    validate(to);
    const v = need();
    if (v.files.has(to) || v.folders.get(to)) throw { code: "already-exists", detail: to };
    const file = v.files.get(from);
    const isFolder = !file && v.folders.has(from);
    if (!file && !isFolder) throw { code: "not-found", detail: from };
    await serial(async () => {
      const id = file ? file.id : await ensureFolder(v, from);
      const oldParent = await ensureFolder(v, parentOf(from));
      const newParent = await ensureFolder(v, parentOf(to));
      if (id) await drive.move(id, baseName(from) !== baseName(to) ? baseName(to) : null, newParent, oldParent);
    });
    const move = (p: string) => (p === from ? to : to + p.slice(from.length));
    const under = (p: string) => p === from || p.startsWith(`${from}/`);
    for (const p of [...v.files.keys()].filter(under)) { v.files.set(move(p), v.files.get(p)!); v.files.delete(p); }
    for (const p of [...v.folders.keys()].filter(under)) { v.folders.set(move(p), v.folders.get(p)!); v.folders.delete(p); }
    for (const p of [...v.dirty].filter(under)) { v.dirty.delete(p); v.dirty.add(move(p)); }
    await persist(v);
  },
  async trash(path) {
    const v = need();
    const under = (p: string) => p === path || p.startsWith(`${path}/`);
    const file = v.files.get(path);
    const folderId = v.folders.get(path);
    await serial(async () => {
      if (file?.id) await drive.trash(file.id);
      else if (folderId) await drive.trash(folderId);
    });
    for (const p of [...v.files.keys()].filter(under)) { const r = v.files.get(p); if (r?.id) void cacheDelete(r.id); v.files.delete(p); }
    for (const p of [...v.folders.keys()].filter(under)) v.folders.delete(p);
    for (const p of [...v.dirty].filter(under)) v.dirty.delete(p);
    await persist(v);
    return `Google Drive bin/${path}`;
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
    const r = v.files.get(`.nosidian/assets/${name}`);
    v.files.delete(`.nosidian/assets/${name}`);
    if (r?.id) await serial(() => drive.trash(r.id));
  },
  async search(query, sort, limit) { return memorySearch(docs(need()), query, sort, limit); },
  async tags() { return memoryTags(docs(need())); },
  async links(path) { return memoryLinks(docs(need()), path); },
  async summaries() { return memorySummaries(docs(need())); },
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
  async historySnapshot(path, content) {
    const list = history.get(path) ?? [];
    if (list[list.length - 1]?.content === content) return null;
    const ts = Math.max(Date.now(), (list[list.length - 1]?.ts ?? 0) + 1);
    list.push({ ts, content });
    history.set(path, list.slice(-60));
    return { ts, size: content.length };
  },
  async historyRead(path, ts) {
    const h = history.get(path)?.find((x) => x.ts === ts);
    if (!h) throw { code: "not-found", detail: path };
    return h.content;
  },
  async attachments() {
    return [...need().files.keys()].filter((p) => !hidden(p) && !/\.(md|markdown)$/i.test(p)).sort();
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
    return JSON.stringify({ format: "nosidian-backup-1", createdAt: Date.now(), folders: [...v.folders.keys()].filter(Boolean), notes }, null, 2);
  },
  async revealInOs() {},
  async absPath(path) { return path; },
  async terminalExec() { throw { code: "shell-disabled", detail: "the system shell needs the desktop app" }; },
  async mcpStart() { throw { code: "unknown", detail: "the MCP bridge needs the desktop app" }; },
  async mcpStop() {},
  async mcpRespond() {},
};

/** Name and id of the open Drive vault. */
export function openDriveVault(): { id: string; name: string } | null {
  return cur ? { id: cur.id, name: cur.name } : null;
}

/**
 * Fetch what other devices changed since the vault opened. Returns the
 * vault paths whose content or presence changed. Files with a local save
 * still on its way up are left alone (the local edit wins).
 */
export async function pullFromDrive(): Promise<string[]> {
  const v = cur;
  if (!v) return [];
  await queue;
  const { folders, files } = layout(v.id, await drive.listVaultItems(v.id));
  if (cur !== v) return [];
  const changed: string[] = [];
  for (const [p, id] of folders) if (!v.folders.get(p)) v.folders.set(p, id);
  const texts: [string, drive.DriveItem][] = [];
  for (const [path, it] of files) {
    const r = v.files.get(path);
    if (r && r.id === it.id && r.md5 === it.md5Checksum) continue;
    if (r && (!r.id || v.dirty.has(path))) continue; // edited here: the local edit wins and goes up
    v.files.set(path, { ...recOf(it), text: r?.text });
    if (isText(path)) texts.push([path, it]);
    changed.push(path);
  }
  for (const [path, r] of [...v.files]) {
    if (!files.has(path) && r.id && !v.dirty.has(path)) { v.files.delete(path); changed.push(path); }
  }
  await pool(texts, 6, async ([path, it]) => {
    const r = v.files.get(path);
    if (r) r.text = await textOf(it).catch(() => r.text ?? "");
  });
  await persist(v, true);
  return changed;
}

/** Send the notes edited here since the last sync. Returns how many went up. */
export async function pushToDrive(): Promise<number> {
  const v = cur;
  if (!v || !v.dirty.size) return 0;
  let sent = 0;
  for (const path of [...v.dirty]) {
    const r = v.files.get(path);
    if (!r || r.text === undefined) { v.dirty.delete(path); continue; }
    const text = r.text;
    await serial(async () => {
      let it: drive.DriveItem;
      if (r.id) it = await drive.upload(r.id, {}, enc.encode(text), mimeOf(path));
      else {
        const parent = await ensureFolder(v, parentOf(path));
        it = await drive.upload(null, { name: baseName(path), parents: [parent], appProperties: { nsv: v.id } }, enc.encode(text), mimeOf(path));
      }
      const now = v.files.get(path);
      if (now) { now.id = it.id; now.md5 = it.md5Checksum; }
      // Edited again while it went up: stays marked for the next sync.
      if (now?.text === text) v.dirty.delete(path);
      void cachePut(it.id, it.md5Checksum, text);
    });
    sent++;
  }
  await persist(v, true);
  return sent;
}

/** Notes edited here and not yet in Drive. */
export function pendingCount(): number {
  return cur?.dirty.size ?? 0;
}
