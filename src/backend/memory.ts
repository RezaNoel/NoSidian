// Browser-only vault kept in localStorage. Used for UI development, tests and
// screenshots; the real app always uses the Rust backend.
import { defaultProfile, type Vault, type VaultTree, type WorkspaceProfile } from "../state/types";
import type { VaultBackend } from "./index";
import { memoryAliases, memoryLinks, memorySearch, memorySummaries, memoryTags, memoryUnresolved } from "./memoryIndex";

const samples = import.meta.glob("../../sample-vault/**/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const KEY = "nosidian.memvault";
interface Stored { name: string; files: Record<string, { content: string; created: number; modified: number }>; folders: string[]; profile: WorkspaceProfile; trash?: { batch: string; path: string; content: string }[] }

function load(): Stored | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Stored) : null;
  } catch {
    return null;
  }
}
let state: Stored | null = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
}
function need(): Stored {
  if (!state) throw { code: "no-vault", detail: "no vault" };
  return state;
}
function validate(path: string) {
  if (!path || path.startsWith("/") || path.split("/").some((s) => s === ".." || s === "" || s === ".nosidian"))
    throw { code: "invalid-path", detail: path };
}
function parentsOf(path: string): string[] {
  const parts = path.split("/").slice(0, -1);
  return parts.map((_, i) => parts.slice(0, i + 1).join("/"));
}

function fresh(name: string, seed: boolean): Stored {
  const now = Date.now();
  const files: Stored["files"] = {};
  const folders = new Set<string>();
  if (seed) {
    let i = 0;
    for (const [k, content] of Object.entries(samples)) {
      const path = k.replace("../../sample-vault/", "");
      files[path] = { content, created: now - 3600_000 * (8 - i), modified: now - 600_000 * i++ };
      parentsOf(path).forEach((f) => folders.add(f));
    }
  }
  return { name, files, folders: [...folders], profile: { ...defaultProfile(), starred: seed ? ["Welcome to NoSidian.md", "Markdown, Math & Mermaid Showcase.md"] : [] } };
}

function vaultOf(s: Stored): Vault {
  return { root: `memory://${s.name}`, meta: { id: "memory", name: s.name, createdAt: 0, formatVersion: 1 } };
}

export const memoryBackend: VaultBackend = {
  async openSampleVault() {
    state = fresh("NoSidian Demo Vault", true);
    save();
    return vaultOf(state);
  },
  async createVault(_parent, name) {
    if (!name.trim()) throw { code: "invalid-vault-name", detail: name };
    state = fresh(name.trim(), false);
    save();
    return vaultOf(state);
  },
  async openVault() {
    return vaultOf(need());
  },
  async defaultVaultParent() {
    return "Documents";
  },
  async pickFolder() {
    return null;
  },
  async scan(): Promise<VaultTree> {
    const s = need();
    const notes = Object.entries(s.files)
      .map(([path, f]) => ({ path, kind: path.endsWith(".pdf") ? ("pdf" as const) : path.endsWith(".canvas") ? ("canvas" as const) : path.endsWith(".base") ? ("base" as const) : ("markdown" as const), size: f.content.length, modified: f.modified, created: f.created }))
      .sort((a, b) => a.path.localeCompare(b.path));
    const files = [...bins].filter(([p]) => !s.files[p] && !p.startsWith(".")).map(([path, b]) => ({ path, size: b.length, modified: 0, created: 0 })).sort((a, b) => a.path.localeCompare(b.path));
    return { notes, folders: [...s.folders].sort(), files };
  },
  async read(path) {
    const f = need().files[path];
    if (!f) throw { code: "not-found", detail: path };
    return f.content;
  },
  async readMany(paths) {
    const files = need().files;
    return Object.fromEntries(paths.filter((p) => files[p]).map((p) => [p, files[p].content]));
  },
  async write(path, content) {
    validate(path);
    const s = need();
    const now = Date.now();
    s.files[path] = { content, created: s.files[path]?.created ?? now, modified: now };
    parentsOf(path).forEach((f) => { if (!s.folders.includes(f)) s.folders.push(f); });
    save();
  },
  async createNote(path, content) {
    if (need().files[path]) throw { code: "already-exists", detail: path };
    await this.write(path, content);
  },
  async createFolder(path) {
    validate(path);
    const s = need();
    if (s.folders.includes(path)) throw { code: "already-exists", detail: path };
    [...parentsOf(path + "/x")].forEach((f) => { if (!s.folders.includes(f)) s.folders.push(f); });
    save();
  },
  async rename(from, to) {
    validate(to);
    const s = need();
    if (s.files[to] || s.folders.includes(to)) throw { code: "already-exists", detail: to };
    if (s.files[from]) {
      s.files[to] = s.files[from];
      delete s.files[from];
    } else if (s.folders.includes(from)) {
      for (const p of Object.keys(s.files)) if (p.startsWith(from + "/")) { s.files[to + p.slice(from.length)] = s.files[p]; delete s.files[p]; }
      s.folders = s.folders.map((f) => (f === from || f.startsWith(from + "/") ? to + f.slice(from.length) : f));
    } else if (bins.has(from)) {
      bins.set(to, bins.get(from)!);
      bins.delete(from);
    } else throw { code: "not-found", detail: from };
    moveHistory(from, to);
    parentsOf(to).forEach((f) => { if (!s.folders.includes(f)) s.folders.push(f); });
    save();
  },
  async trash(path, to = "vault") {
    const s = need();
    const batch = String(Date.now());
    for (const p of Object.keys(s.files)) {
      if (p !== path && !p.startsWith(path + "/")) continue;
      if (to === "vault") (s.trash ??= []).unshift({ batch, path: p, content: s.files[p].content });
      delete s.files[p];
    }
    bins.delete(path);
    s.folders = s.folders.filter((f) => f !== path && !f.startsWith(path + "/"));
    save();
    return `.nosidian/trash/${Date.now()}/${path}`;
  },
  async trashList() {
    return (need().trash ?? []).map((x) => ({ batch: x.batch, path: x.path, at: Number(x.batch), size: x.content.length }));
  },
  async trashRead(batch, path) {
    return new TextEncoder().encode(need().trash?.find((x) => x.batch === batch && x.path === path)?.content ?? "");
  },
  async trashRestore(batch, path) {
    const s = need();
    const x = s.trash?.find((y) => y.batch === batch && y.path === path);
    if (!x) throw { code: "not-found", detail: path };
    let to = path;
    for (let i = 1; s.files[to]; i++) to = path.replace(/(\.[^./]+)?$/, ` ${i}$1`);
    await this.write(to, x.content);
    await this.trashPurge!(batch, path);
    return to;
  },
  async trashPurge(batch, path) {
    const s = need();
    s.trash = s.trash?.filter((x) => x.batch !== batch || x.path !== path);
    save();
  },
  async loadProfile() {
    const d = defaultProfile();
    const p = need().profile;
    return { ...d, ...p, banner: { ...d.banner, ...p.banner } };
  },
  async saveProfile(p) {
    need().profile = p;
    save();
    return p;
  },
  async assetWrite(name, data) {
    const mime = name.endsWith(".png") ? "image/png" : name.endsWith(".webp") ? "image/webp" : "image/jpeg";
    try { localStorage.setItem(`${KEY}.asset.${name}`, `data:${mime};base64,${data}`); } catch { throw { code: "io", detail: name }; }
  },
  async assetRead(name) {
    const v = localStorage.getItem(`${KEY}.asset.${name}`);
    if (!v) throw { code: "not-found", detail: name };
    return v;
  },
  async assetDelete(name) {
    localStorage.removeItem(`${KEY}.asset.${name}`);
  },
  async search(query, sort, limit) {
    return memorySearch(need().files, query, sort, limit);
  },
  async tags() {
    return memoryTags(need().files);
  },
  async links(path) {
    return memoryLinks(need().files, path);
  },
  async summaries() {
    return memorySummaries(need().files);
  },
  async aliases() {
    return memoryAliases(need().files);
  },
  async unresolved() { return memoryUnresolved(need().files); },
  async rebuildIndex() {
    return Object.keys(need().files).length;
  },
  async storeRead<T>(name: string) {
    try { const v = localStorage.getItem(`${KEY}.store.${name}`); return v ? (JSON.parse(v) as T) : null; } catch { return null; }
  },
  async storeWrite(name, value) {
    try { localStorage.setItem(`${KEY}.store.${name}`, JSON.stringify(value)); } catch (e) { if (name === "video-study") throw e; }
  },
  async appStoreRead<T>(name: string) {
    try { const v = localStorage.getItem(`nosidian.app.${name}`); return v ? (JSON.parse(v) as T) : null; } catch { return null; }
  },
  async appStoreWrite(name, value) {
    try { localStorage.setItem(`nosidian.app.${name}`, JSON.stringify(value)); } catch { /* ignore */ }
  },
  async historyList(path) {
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
    return [...bins.keys()].filter((p) => !p.startsWith("."));
  },
  async fileRead(path) {
    const b = bins.get(path);
    if (b) return b;
    const f = need().files[path];
    if (!f) throw { code: "not-found", detail: path };
    return new TextEncoder().encode(f.content);
  },
  async fileWrite(path, data) {
    need();
    bins.set(path, Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
  },
  async filesUnder(folder) { return [...new Set([...bins.keys(), ...Object.keys(need().files)])].filter((p) => p.startsWith(`${folder}/`)); },
  /** The browser asks by itself, so sites that do not allow it stay out of reach. */
  async webRequest(req) {
    const r = await fetch(req.url, { method: req.method, headers: req.headers, body: req.body === undefined ? undefined : Uint8Array.from(atob(req.body), (c) => c.charCodeAt(0)) });
    const { bytesTo64 } = await import("../lib/base64");
    return { status: r.status, headers: Object.fromEntries(r.headers), body: bytesTo64(new Uint8Array(await r.arrayBuffer())) };
  },
  async fileAdd(folder, name, data) {
    need();
    const clean = name.replace(/[/\\:*?"<>|]/g, "").trim() || "file";
    const dot = clean.lastIndexOf(".");
    const [stem, ext] = dot > 0 ? [clean.slice(0, dot), clean.slice(dot)] : [clean, ""];
    let rel = "";
    for (let i = 0; ; i++) {
      rel = `${folder ? `${folder}/` : ""}${i ? `${stem} ${i}` : stem}${ext}`;
      if (!bins.has(rel)) break;
    }
    bins.set(rel, Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
    return rel;
  },
  async importFiles() {
    return [];
  },
  async attachFiles() {
    return null;
  },
  async openExternalFile() {},
  async openUrl(url) { window.open(url, "_blank", "noopener"); },
  async translateFetch(req) {
    // Google's endpoints send CORS headers; DeepL does not, so it only works in the desktop and phone apps.
    const res = await fetch(req.url, req.body
      ? { method: "POST", body: req.body, headers: { "Content-Type": "application/json", ...(req.auth ? { Authorization: req.auth } : {}) } }
      : undefined);
    const text = await res.text();
    if (!res.ok) throw new Error(`${res.status} ${text.slice(0, 200)}`);
    return text;
  },
  async fetchPage(url) {
    // Most sites send no CORS headers, so this works only for a few.
    try {
      const res = await fetch(url);
      return res.ok ? { url: res.url || url, html: await res.text() } : null;
    } catch { return null; }
  },
  async streamResolve(url) {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) return null;
      const text = await res.text();
      for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim().replace(/^file\d*=/i, "");
        if (/^https?:\/\//i.test(line)) return line;
      }
      return null;
    } catch { return null; }
  },
  async youtubeInfo(id: string) {
    try {
      const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`);
      const j = (await r.json()) as { title?: string; author_name?: string };
      return j.title ? { title: j.title, author: j.author_name ?? "" } : null;
    } catch { return null; }
  },
  async saveText(name, content) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type: "text/plain" }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return true;
  },
  async saveBytes(name, bytes) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([bytes as BlobPart]));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return true;
  },
  async revealInOs() {},
  async absPath(path: string) { return path; },
  async vaultBackup() {
    const s = need();
    return JSON.stringify({ format: "nosidian-backup-1", createdAt: Date.now(), folders: s.folders, notes: Object.entries(s.files).map(([path, f]) => ({ path, content: f.content, modified: f.modified })) }, null, 2);
  },
  async terminalExec() {
    throw { code: "shell-disabled", detail: "the system shell needs the desktop app" };
  },
  async mcpStart() {
    throw { code: "unknown", detail: "the MCP bridge needs the desktop app" };
  },
  async mcpStop() {},
  async mcpRespond() {},
};

/** Binary files added in this session (attachments dropped into notes). */
const bins = new Map<string, Uint8Array>();
const history = new Map<string, { ts: number; content: string }[]>();
function moveHistory(from: string, to: string): void {
  for (const [p, list] of [...history]) if (p === from || p.startsWith(from + "/")) { history.delete(p); history.set(to + p.slice(from.length), list); }
}
