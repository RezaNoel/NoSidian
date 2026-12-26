// The vault as Obsidian's plugins see it: TFile and TFolder objects over this
// app's file list, reading and writing through the app, and the metadata cache.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { createEffect, createRoot, on, untrack } from "solid-js";
import { backend } from "../backend";
import { attachmentList, blobUrl, forgetBlob, reloadAttachments, resolveAttachment } from "../lib/attachments";
import { bytesTo64 } from "../lib/base64";
import { resolveLink } from "../lib/markdown";
import { attachFolder } from "../state/dropFiles";
import { linkTo } from "../state/linkText";
import { newNoteFolder } from "../state/pkm";
import { contents, createFolder, createNote, ensureLoaded, freeName, markdownPaths, refresh, relocate, setContent, textRev, trashEntry, tree, vault as openVault } from "../state/vault";
import { Events, getFrontMatterInfo, normalizePath, parseYaml, stringifyYaml, type Any } from "./base";
import { parseCache, type Cache } from "./cache";

/** Obsidian's own folder is only read. What plugins write there goes to this one, and is read from here first. */
const CONFIG = ".obsidian", OURS = ".nosidian/obsidian";
const inConfig = (p: string) => p === CONFIG || p.startsWith(`${CONFIG}/`);
export const ourPath = (p: string): string => (inConfig(p) ? OURS + p.slice(CONFIG.length) : p);
const folderOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
const isText = (p: string) => /\.(md|markdown|canvas)$/i.test(p);
const buffer = (u: Uint8Array): ArrayBuffer => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
const decode = (u: Uint8Array) => new TextDecoder().decode(u);
const encode = (s: string) => bytesTo64(new TextEncoder().encode(s));

export class TAbstractFile {
  vault: Any = null; path = ""; name = ""; parent: TFolder | null = null; deleted = false;
  getNewPathAfterRename(name: string): string { const f = folderOf(this.path); return f ? `${f}/${name}` : name; }
}
export class TFile extends TAbstractFile { stat = { ctime: 0, mtime: 0, size: 0 }; basename = ""; extension = ""; saving = false; }
export class TFolder extends TAbstractFile {
  children: TAbstractFile[] = [];
  isRoot(): boolean { return this.path === "/"; }
  getFileCount(): number { return this.children.reduce((n, c) => n + (c instanceof TFolder ? c.getFileCount() : 1), 0); }
}
export class TExternalFile extends TFile { getRealPath(): string { return this.path; } }

const hiddenFiles = async (folder: string) => {
  const [mine, theirs] = await Promise.all([ourPath(folder), folder].map((f) => (f === OURS ? Promise.all(["plugins", "themes", "snippets"].map((x) => backend.filesUnder(`${OURS}/${x}`).catch(() => []))).then((x) => x.flat()) : backend.filesUnder(f).catch(() => [] as string[]))));
  return [...new Set([...mine.map((p) => (p.startsWith(OURS) ? CONFIG + p.slice(OURS.length) : p)), ...theirs])];
};

/** Reading a file from the config folder: what this app wrote wins over what Obsidian wrote. */
async function readRaw(path: string): Promise<Uint8Array> {
  if (inConfig(path)) { try { return await backend.fileRead(ourPath(path)); } catch { /* then Obsidian's */ } }
  return backend.fileRead(path);
}

export class DataAdapter {
  constructor(private vault: Vault) {}
  private known(p: string): TAbstractFile | null { return this.vault.getAbstractFileByPath(p); }
  getName(): string { return this.vault.getName(); }
  getBasePath(): string { return openVault()?.root ?? ""; }
  getFullPath(p: string): string { return `${this.getBasePath()}/${normalizePath(p)}`; }
  getFilePath(p: string): string { return `file:///${this.getFullPath(p).replace(/^\//, "")}`; }
  getResourcePath(p: string): string { return `app://nosidian/${encodeURI(normalizePath(p))}`; }
  async exists(path: string): Promise<boolean> {
    const p = normalizePath(path);
    if (p === "/" || this.known(p)) return true;
    if (await readRaw(p).then(() => true, () => false)) return true;
    return p.startsWith(".") && (p === CONFIG || (await hiddenFiles(p)).length > 0);
  }
  async stat(path: string): Promise<Any> {
    const p = normalizePath(path), f = this.known(p);
    if (f instanceof TFile) return { type: "file", ...f.stat };
    if (f) return { type: "folder", ctime: 0, mtime: 0, size: 0 };
    const bytes = await readRaw(p).catch(() => null);
    return bytes ? { type: "file", ctime: 0, mtime: 0, size: bytes.length } : (await this.exists(p)) ? { type: "folder", ctime: 0, mtime: 0, size: 0 } : null;
  }
  async list(path: string): Promise<{ files: string[]; folders: string[] }> {
    const p = normalizePath(path), f = p === "/" ? this.vault.getRoot() : this.known(p);
    if (f instanceof TFolder) return { files: f.children.filter((c) => c instanceof TFile).map((c) => c.path), folders: f.children.filter((c) => c instanceof TFolder).map((c) => c.path) };
    const files: string[] = [], folders = new Set<string>();
    for (const x of await hiddenFiles(p)) { const rest = x.slice(p.length + 1); const i = rest.indexOf("/"); if (i < 0) files.push(x); else folders.add(`${p}/${rest.slice(0, i)}`); }
    return { files, folders: [...folders] };
  }
  async read(path: string): Promise<string> {
    const p = normalizePath(path), f = this.known(p);
    return f instanceof TFile ? this.vault.read(f) : decode(await readRaw(p));
  }
  async readBinary(path: string): Promise<ArrayBuffer> { return buffer(await readRaw(normalizePath(path))); }
  async write(path: string, data: string): Promise<void> {
    const p = normalizePath(path), f = this.known(p);
    if (f instanceof TFile) return this.vault.modify(f, data);
    if (!p.startsWith(".")) { await this.vault.create(p, data); return; }
    await backend.fileWrite(ourPath(p), encode(data));
  }
  async writeBinary(path: string, data: ArrayBuffer): Promise<void> {
    const p = normalizePath(path);
    await backend.fileWrite(ourPath(p), bytesTo64(new Uint8Array(data)));
    if (!p.startsWith(".")) { forgetBlob(p); await refresh(); await reloadAttachments(); }
  }
  async append(path: string, data: string): Promise<void> { await this.write(path, (await this.read(path).catch(() => "")) + data); }
  async appendBinary(path: string, data: ArrayBuffer): Promise<void> {
    const old = new Uint8Array(await this.readBinary(path).catch(() => new ArrayBuffer(0))), add = new Uint8Array(data), all = new Uint8Array(old.length + add.length);
    all.set(old); all.set(add, old.length);
    await this.writeBinary(path, all.buffer);
  }
  async process(path: string, fn: (s: string) => string): Promise<string> { const next = fn(await this.read(path)); await this.write(path, next); return next; }
  async mkdir(path: string): Promise<void> { const p = normalizePath(path); if (!p.startsWith(".") && !this.known(p)) await this.vault.createFolder(p); }
  async remove(path: string): Promise<void> {
    const p = normalizePath(path);
    if (this.known(p)) await trashEntry(p); else if (inConfig(p)) await backend.trash(ourPath(p)).catch(() => undefined);
  }
  async trashSystem(path: string): Promise<boolean> { await this.remove(path); return true; }
  async trashLocal(path: string): Promise<void> { await this.remove(path); }
  async rmdir(path: string, recursive: boolean): Promise<void> {
    const l = await this.list(path);
    if (!recursive && l.files.length + l.folders.length) throw new Error("Folder is not empty");
    await this.remove(path);
  }
  async rename(a: string, b: string): Promise<void> {
    const from = normalizePath(a), to = normalizePath(b);
    if (this.known(from)) { await relocate(from, to); return; }
    await this.writeBinary(to, await this.readBinary(from));
    await this.remove(from);
  }
  async copy(a: string, b: string): Promise<void> { if (isText(a)) await this.write(b, await this.read(a)); else await this.writeBinary(b, await this.readBinary(a)); }
}
export class FileSystemAdapter extends DataAdapter {}
export class CapacitorAdapter extends DataAdapter {}

export class Vault extends Events {
  adapter: DataAdapter = new FileSystemAdapter(this); configDir = CONFIG;
  fileMap: Record<string, TAbstractFile> = {}; root = new TFolder();
  config: Record<string, unknown> = {};
  constructor() { super(); Object.assign(this.root, { vault: this, path: "/", name: "" }); this.fileMap["/"] = this.root; }

  /** Take over the app's file list; with `tell`, plugins hear what came, changed and went. */
  sync(tell: boolean): void {
    const now = new Map<string, { size: number; modified: number; created: number } | null>();
    for (const f of tree.folders) now.set(f, null);
    for (const f of [...tree.notes, ...(tree.files ?? [])]) now.set(f.path, f);
    for (const p of attachmentList()) if (!now.has(p)) now.set(p, { size: 0, modified: 0, created: 0 });
    const gone = Object.values(this.fileMap).filter((f) => f !== this.root && !now.has(f.path));
    const made: TAbstractFile[] = [], changed: TFile[] = [];
    const folder = (p: string): TFolder => {
      if (!p) return this.root;
      const have = this.fileMap[p];
      if (have instanceof TFolder) return have;
      return this.place(new TFolder(), p, folder(folderOf(p)), made) as TFolder;
    };
    for (const [p, m] of [...now].sort((a, b) => a[0].length - b[0].length)) {
      if (!m) { folder(p); continue; }
      const have = this.fileMap[p];
      if (have instanceof TFile) {
        if (m.modified && have.stat.mtime !== m.modified) { if (have.stat.mtime) changed.push(have); have.stat = { ctime: m.created, mtime: m.modified, size: m.size }; }
        continue;
      }
      const f = new TFile();
      f.stat = { ctime: m.created, mtime: m.modified, size: m.size };
      this.place(f, p, folder(folderOf(p)), made);
    }
    for (const f of gone) { if (f.parent) f.parent.children = f.parent.children.filter((c) => c !== f); if (this.fileMap[f.path] === f) delete this.fileMap[f.path]; f.deleted = true; }
    if (!tell) return;
    for (const f of gone) this.trigger("delete", f);
    for (const f of made) this.trigger("create", f);
    for (const f of changed) this.trigger("modify", f);
  }
  private place(f: TAbstractFile, path: string, parent: TFolder, made?: TAbstractFile[]): TAbstractFile {
    this.name(f, path);
    f.vault = this;
    f.parent = parent;
    parent.children.push(f);
    this.fileMap[path] = f;
    made?.push(f);
    return f;
  }
  private name(f: TAbstractFile, path: string): void {
    f.path = path;
    f.name = path.split("/").pop()!;
    if (f instanceof TFile) { const i = f.name.lastIndexOf("."); f.extension = i > 0 ? f.name.slice(i + 1).toLowerCase() : ""; f.basename = i > 0 ? f.name.slice(0, i) : f.name; }
  }
  /** A rename keeps the same objects, which plugins hold on to. */
  moved(from: string, to: string): void {
    const list = Object.values(this.fileMap).filter((f) => f.path === from || f.path.startsWith(`${from}/`)).sort((a, b) => a.path.length - b.path.length);
    const was = list.map((f) => f.path);
    for (const f of list) {
      delete this.fileMap[f.path];
      if (f.parent) f.parent.children = f.parent.children.filter((c) => c !== f);
      this.name(f, to + f.path.slice(from.length));
    }
    for (const f of list) {
      const p = folderOf(f.path);
      let parent = p ? this.fileMap[p] : this.root;
      if (!(parent instanceof TFolder)) parent = this.place(new TFolder(), p, this.root);
      const dup = this.fileMap[f.path];
      if (dup && dup !== f) (parent as TFolder).children = (parent as TFolder).children.filter((c) => c !== dup);
      f.parent = parent as TFolder;
      f.parent.children.push(f);
      this.fileMap[f.path] = f;
    }
    list.forEach((f, i) => this.trigger("rename", f, was[i]));
  }

  getName(): string { return openVault()?.meta.name ?? ""; }
  getConfig(k: string): unknown { return this.config[k]; }
  setConfig(k: string, v: unknown): void { this.config[k] = v; }
  getAbstractFileByPath(p: string): TAbstractFile | null { return this.fileMap[p === "" ? "/" : p] ?? null; }
  getAbstractFileByPathInsensitive(p: string): TAbstractFile | null { const k = Object.keys(this.fileMap).find((x) => x.toLowerCase() === p.toLowerCase()); return k ? this.fileMap[k] : null; }
  getFileByPath(p: string): TFile | null { const f = this.fileMap[p]; return f instanceof TFile ? f : null; }
  getFolderByPath(p: string): TFolder | null { const f = this.getAbstractFileByPath(p); return f instanceof TFolder ? f : null; }
  getRoot(): TFolder { return this.root; }
  getAllLoadedFiles(): TAbstractFile[] { return Object.values(this.fileMap); }
  getAllFolders(root = false): TFolder[] { return this.getAllLoadedFiles().filter((f): f is TFolder => f instanceof TFolder && (root || f !== this.root)); }
  getFiles(): TFile[] { return this.getAllLoadedFiles().filter((f): f is TFile => f instanceof TFile); }
  getMarkdownFiles(): TFile[] { return this.getFiles().filter((f) => f.extension === "md"); }
  getResourcePath(f: TFile): string { return this.adapter.getResourcePath(f.path); }
  static recurseChildren(root: TFolder, cb: (f: TAbstractFile) => unknown): void { const go = (f: TAbstractFile) => { cb(f); if (f instanceof TFolder) f.children.forEach(go); }; go(root); }

  async read(f: TFile): Promise<string> {
    if (!f) throw new Error("No file");
    if (!isText(f.path)) return decode(await backend.fileRead(f.path));
    await ensureLoaded(f.path);
    return untrack(() => contents[f.path]) ?? (await backend.read(f.path));
  }
  cachedRead(f: TFile): Promise<string> { return this.read(f); }
  async readBinary(f: TFile): Promise<ArrayBuffer> { return isText(f.path) ? buffer(new TextEncoder().encode(await this.read(f))) : buffer(await backend.fileRead(f.path)); }
  async create(path: string, data = ""): Promise<TFile> {
    const p = normalizePath(path);
    if (this.fileMap[p]) throw new Error("File already exists.");
    if (/\.md$/i.test(p)) { if (!(await createNote(p.split("/").pop()!, folderOf(p) || undefined, data, false))) throw new Error("File could not be created."); }
    else { await backend.fileWrite(p, encode(data)); await refresh(); await reloadAttachments(); }
    this.sync(true);
    return (this.getFileByPath(p) ?? this.place(new TFile(), p, this.root)) as TFile;
  }
  async createBinary(path: string, data: ArrayBuffer): Promise<TFile> {
    const p = normalizePath(path);
    if (this.fileMap[p]) throw new Error("File already exists.");
    await this.adapter.writeBinary(p, data);
    this.sync(true);
    return (this.getFileByPath(p) ?? this.place(new TFile(), p, this.root)) as TFile;
  }
  async createFolder(path: string): Promise<TFolder> {
    const p = normalizePath(path);
    if (this.fileMap[p]) throw new Error("Folder already exists.");
    await createFolder(p.split("/").pop()!, folderOf(p) || undefined);
    this.sync(true);
    return this.getFolderByPath(p) as TFolder;
  }
  async modify(f: TFile, data: string): Promise<void> {
    if (isText(f.path)) { await ensureLoaded(f.path); if (untrack(() => contents[f.path]) !== data) setContent(f.path, data); }
    else { await backend.fileWrite(f.path, encode(data)); forgetBlob(f.path); await refresh(); }
  }
  async modifyBinary(f: TFile, data: ArrayBuffer): Promise<void> { await this.adapter.writeBinary(f.path, data); }
  async append(f: TFile, data: string): Promise<void> { await this.modify(f, (await this.read(f)) + data); }
  async appendBinary(f: TFile, data: ArrayBuffer): Promise<void> { await this.adapter.appendBinary(f.path, data); }
  async process(f: TFile, fn: (s: string) => string): Promise<string> { const next = fn(await this.read(f)); await this.modify(f, next); return next; }
  async copy(f: TAbstractFile, path: string): Promise<TAbstractFile> { return f instanceof TFile ? (isText(f.path) ? this.create(path, await this.read(f)) : this.createBinary(path, await this.readBinary(f))) : this.createFolder(path); }
  async rename(f: TAbstractFile, path: string): Promise<void> { await relocate(f.path, normalizePath(path)); }
  /** Deleting goes where the person set deleted files to go, so nothing a plugin removes is lost by surprise. */
  async delete(f: TAbstractFile): Promise<void> { await trashEntry(f.path); this.sync(true); }
  async trash(f: TAbstractFile): Promise<void> { await this.delete(f); }
}

export class MetadataCache extends Events {
  private made = new Map<string, { text: string; cache: Cache }>();
  private links: { rev: string; ok: Record<string, Record<string, number>>; missing: Record<string, Record<string, number>> } | null = null;
  initialized = true; rev = 0;
  constructor(private vault: Vault) { super(); }
  getCache(path: string): Cache | null {
    const text = untrack(() => contents[path]);
    if (text === undefined || !/\.(md|markdown)$/i.test(path)) return null;
    const have = this.made.get(path);
    if (have?.text === text) return have.cache;
    const cache = parseCache(text, parseYaml);
    this.made.set(path, { text, cache });
    return cache;
  }
  getFileCache(f: TFile): Cache | null { return f ? this.getCache(f.path) : null; }
  getFirstLinkpathDest(link: string, from: string): TFile | null {
    const p = link.split("#")[0];
    if (!p) return this.vault.getFileByPath(from);
    const path = resolveLink(p, markdownPaths()) ?? resolveAttachment(p, from) ?? null;
    return (path && this.vault.getFileByPath(path)) || this.vault.getFileByPath(p) || null;
  }
  getLinkpathDest(link: string, from: string): TFile[] { const f = this.getFirstLinkpathDest(link, from); return f ? [f] : []; }
  fileToLinktext(f: TFile, _from: string, omit = true): string {
    const same = this.vault.getFiles().filter((x) => x.name.toLowerCase() === f.name.toLowerCase()).length > 1;
    const p = same ? f.path : f.name;
    return omit && f.extension === "md" ? p.slice(0, -3) : p;
  }
  private count() {
    const rev = `${this.rev}`;
    if (this.links?.rev === rev) return this.links;
    const ok: Record<string, Record<string, number>> = {}, missing: Record<string, Record<string, number>> = {};
    for (const f of this.vault.getMarkdownFiles()) {
      const c = this.getFileCache(f);
      ok[f.path] = {}; missing[f.path] = {};
      for (const l of [...(c?.links ?? []), ...(c?.embeds ?? []), ...(c?.frontmatterLinks ?? [])]) {
        const to = this.getFirstLinkpathDest(l.link, f.path);
        const [map, key] = to ? [ok[f.path], to.path] : [missing[f.path], l.link.split("#")[0]];
        if (key) map[key] = (map[key] ?? 0) + 1;
      }
    }
    return (this.links = { rev, ok, missing });
  }
  get resolvedLinks() { return this.count().ok; }
  get unresolvedLinks() { return this.count().missing; }
  getBacklinksForFile(f: TFile): Any {
    const data = new Map<string, Any[]>();
    for (const [from, to] of Object.entries(this.resolvedLinks)) if (to[f.path]) data.set(from, [...(this.getCache(from)?.links ?? []), ...(this.getCache(from)?.embeds ?? [])].filter((l) => this.getFirstLinkpathDest(l.link, from) === f));
    return { data, keys: () => [...data.keys()], get: (k: string) => data.get(k), count: () => data.size };
  }
  getTags(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const f of this.vault.getMarkdownFiles()) { const c = this.getFileCache(f); const fm = c?.frontmatter?.tags; for (const t of [...(c?.tags ?? []).map((x) => x.tag), ...(Array.isArray(fm) ? fm.map((x) => `#${x}`) : [])]) out[t] = (out[t] ?? 0) + 1; }
    return out;
  }
  getCachedFiles(): string[] { return this.vault.getMarkdownFiles().map((f) => f.path); }
  isUserIgnored(): boolean { return false; }
  tell(path: string): void {
    this.rev++;
    const f = this.vault.getFileByPath(path);
    if (!f) return;
    this.trigger("changed", f, untrack(() => contents[path]) ?? "", this.getFileCache(f));
    this.trigger("resolve", f);
    this.trigger("resolved");
  }
  forget(path: string): void { this.rev++; const c = this.made.get(path)?.cache ?? null; this.made.delete(path); this.trigger("deleted", Object.assign(new TFile(), { path }), c); }
}

export class FileManager {
  constructor(private app: Any) {}
  getNewFileParent(from: string): TFolder { const v = this.app.vault as Vault; return v.getFolderByPath(newNoteFolder() || (from ? "" : "")) ?? v.getRoot(); }
  async createNewNote(o: Any = {}): Promise<TFile> {
    const parent = o.parent?.path && o.parent.path !== "/" ? o.parent.path : newNoteFolder() || undefined;
    const name = freeName(parent, (o.name ?? "Untitled").replace(/\.md$/i, ""), ".md");
    return this.app.vault.create(`${parent ? `${parent}/` : ""}${name}.md`, "");
  }
  createNewMarkdownFile(parent: TFolder, name?: string, text = ""): Promise<TFile> { return this.createNewNote({ parent, name }).then(async (f) => { if (text) await this.app.vault.modify(f, text); return f; }); }
  async renameFile(f: TAbstractFile, path: string): Promise<void> { await relocate(f.path, normalizePath(path)); }
  async trashFile(f: TAbstractFile): Promise<boolean> { await this.app.vault.delete(f); return true; }
  async promptForDeletion(f: TAbstractFile): Promise<boolean> { (await import("../components/noteActions")).confirmTrash([f.path]); return true; }
  generateMarkdownLink(f: TFile, from: string, sub = "", alias = ""): string { return linkTo(f.path, from, { frag: sub.replace(/^#/, "") || undefined, label: alias || undefined, embed: !/^(md|canvas|pdf|base)$/.test(f.extension) }); }
  async processFrontMatter(f: TFile, fn: (fm: Any) => void): Promise<void> {
    await this.app.vault.process(f, (src: string) => {
      const info = getFrontMatterInfo(src);
      const fm = (info.exists ? parseYaml(info.frontmatter) : null) ?? {};
      fn(fm);
      const rest = src.slice(info.contentStart);
      return Object.keys(fm).length ? `---\n${stringifyYaml(fm)}---\n${rest}` : rest;
    });
  }
  async getAvailablePathForAttachment(name: string, from = ""): Promise<string> {
    const i = name.lastIndexOf("."), folder = attachFolder(from);
    const [stem, ext] = i > 0 ? [name.slice(0, i), name.slice(i)] : [name, ""];
    return `${folder ? `${folder}/` : ""}${freeName(folder || undefined, stem, ext)}${ext}`;
  }
}

/** Follow the app: files that come and go, renames, and text that changes. Returns how to stop. */
export function follow(vault: Vault, meta: MetadataCache): () => void {
  vault.sync(false);
  const onMoved = (e: Event) => { const d = (e as CustomEvent<{ from: string; to: string }>).detail; if (d) { vault.moved(d.from, d.to); meta.rev++; } };
  window.addEventListener("nosidian:moved", onMoved);
  const onDelete = vault.on("delete", (f: TAbstractFile) => meta.forget(f.path));
  const known = new Map<string, string>();
  const look = (quiet: boolean) => {
    for (const p of untrack(markdownPaths)) {
      const text = untrack(() => contents[p]);
      if (text === undefined || known.get(p) === text) continue;
      const first = !known.has(p);
      known.set(p, text);
      if (!quiet) { const f = vault.getFileByPath(p); if (f && !first) f.stat = { ...f.stat, size: text.length }; meta.tell(p); }
    }
  };
  look(true);
  const stop = createRoot((dispose) => {
    createEffect(on(() => [tree.notes.map((n) => `${n.path}:${n.modified}`).join("|"), tree.folders.length, tree.files?.length, attachmentList()], () => queueMicrotask(() => { vault.sync(true); look(false); }), { defer: true }));
    // Text settles first, or each key would make plugins read the note again.
    createEffect(on(textRev, () => queueMicrotask(() => look(false)), { defer: true }));
    return dispose;
  });
  // Pictures that plugins show by address.
  const swap = (el: Element) => { for (const x of [el, ...el.querySelectorAll('[src^="app://nosidian/"]')]) { const src = x.getAttribute?.("src"); if (src?.startsWith("app://nosidian/")) void blobUrl(decodeURI(src.slice(15).split("?")[0])).then((u) => x.setAttribute("src", u)).catch(() => undefined); } };
  const seen = new MutationObserver((list) => { for (const m of list) { if (m.type === "attributes") swap(m.target as Element); else for (const n of m.addedNodes) if (n instanceof Element) swap(n); } });
  seen.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"] });
  return () => { stop(); seen.disconnect(); window.removeEventListener("nosidian:moved", onMoved); vault.offref(onDelete); };
}
