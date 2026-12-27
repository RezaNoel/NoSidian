import {moveStudy} from "./videoStudy";
// Active vault: file tree, note contents, tabs and file operations.
import { batch, createEffect, createRoot, createSignal, on } from "solid-js";
import { createStore, produce, reconcile } from "solid-js/store";
import { backend } from "../backend";
import { announce } from "../a11y/announcer";
import { t, tPlain } from "../i18n";
import { noteTitle } from "../lib/markdown";
import { loadProfile, profile, updateProfile } from "./workspace";
import { isMobile, toast } from "./ui";
import { clickWay, type Way } from "./openWay";
import { dropPaneTab, everyTab, focusedPane, mapPanePaths, paneActive, paneIds, splitPane } from "./panes";
import { mapSideNotes } from "./sidePanels";
import { canPopOut, onWindowNews, openInWindow, popPath, tellWindows } from "./windows";
import type { Vault, VaultTree, WorkspaceProfile } from "./types";
import { loadVaultDocs } from "./persist";
import { pruneWebTabs } from "./webTabs";
import { onFlush } from "./flush";
import { pref } from "./prefs";
import { isAppView, tabTitle } from "./views";
import { merge3 } from "../core/merge";

const SAVE_DELAY_MS = 500;

const v = createRoot(() => {
  const [vault, setVault] = createSignal<Vault | null>(null);
  const [tree, setTree] = createStore<VaultTree>({ notes: [], folders: [], files: [] });
  const [contents, setContents] = createStore<Record<string, string>>({});
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  // Bumped after every change on disk so index-backed views refetch.
  const [rev, setRev] = createSignal(0);
  // Bumped when note texts change, so vault-wide views (flashcards, graph,
  // dashboard, projects) recompute once per batch, not once per note or key.
  const [textRev, setTextRev] = createSignal(0);
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  return { vault, setVault, tree, setTree, contents, setContents, saving, setSaving, error, setError, timers, rev, setRev, textRev, setTextRev };
});

export const vault = v.vault;
export const tree = v.tree;
export const contents = v.contents;
export const saving = v.saving;
export const vaultError = v.error;
/** Index revision: read it inside a resource source to refetch after edits. */
export const indexRev = v.rev;
let revTimer: ReturnType<typeof setTimeout> | undefined;
export function bumpIndex(delay = 0) {
  clearTimeout(revTimer);
  revTimer = setTimeout(() => v.setRev((n) => n + 1), delay);
}

/** Note text revision: vault-wide features read texts untracked and follow this. */
export const textRev = v.textRev;
let textTimer: ReturnType<typeof setTimeout> | undefined;
let textDue = Infinity;
/** Tell vault-wide views that note texts changed (coalesced; typing waits for a pause). */
export function bumpTexts(delay = 0) {
  const at = Date.now() + delay;
  if (textTimer !== undefined && at >= textDue && delay === 0) return;
  clearTimeout(textTimer);
  textDue = at;
  textTimer = setTimeout(() => { textTimer = undefined; textDue = Infinity; v.setTextRev((n) => n + 1); }, delay);
}
const TYPING_SETTLE_MS = 700;

export const activePath = () => profile.activeTab;
export const markdownPaths = () => tree.notes.filter((n) => n.kind === "markdown").map((n) => n.path);

function reportError(e: unknown) {
  const code = (e as { code?: string })?.code ?? "unknown";
  const key = `error-${code}`;
  const msg = ["error-io", "error-corrupt-data", "error-invalid-vault-name", "error-already-exists", "error-not-found", "error-not-a-folder", "error-invalid-path", "error-no-vault"].includes(key)
    ? t(key as "error-io")
    : t("error-unknown", { detail: String((e as { detail?: string })?.detail ?? e) });
  v.setError(msg);
  toast(msg, true);
  setTimeout(() => v.setError(null), 5000);
}

export async function refresh(): Promise<void> {
  const next = await backend.scan();
  v.setTree(reconcile({ ...next, files: next.files ?? [] }));
  bumpIndex();
}

/** Each loaded note's text as it was last read from or written to the disk. A
 * file that says something else has been changed by another app since. */
const onDisk = new Map<string, string>();

/** Read loaded notes again and return those that changed. Notes with edits that
 * are not written yet are left: their save joins both versions (see `save`). */
async function reread(paths: string[]): Promise<string[]> {
  const changed: string[] = [];
  for (const p of paths) {
    if (v.contents[p] === undefined || pendingText.has(p) || writing.has(p)) continue;
    const before = v.contents[p];
    const text = await backend.read(p).catch(() => null);
    if (text === null || pendingText.has(p) || writing.has(p) || v.contents[p] !== before) continue;
    onDisk.set(p, text);
    if (text !== before) { v.setContents(p, text); changed.push(p); }
  }
  if (changed.length) bumpTexts();
  return changed;
}

/** Files changed on disk by sync: re-read the tree and the open notes. */
export async function reloadChanged(paths: string[]): Promise<void> {
  await refresh();
  await reread(paths);
}

/** Forget notes that another app deleted or moved away, and close their tabs. */
function dropGone(gone: (p: string) => boolean): void {
  const lost = (p: string) => gone(p) && !pendingText.has(p) && !writing.has(p);
  if (everyTab().some(lost) || profile.sideNotes?.some(lost)) updateProfile((p) => {
    p.openTabs = p.openTabs.filter((x) => !lost(x));
    if (p.pinnedTabs) p.pinnedTabs = p.pinnedTabs.filter((x) => !lost(x));
    if (p.activeTab && lost(p.activeTab)) p.activeTab = p.openTabs[0] ?? null;
    mapPanePaths(p, (x) => (lost(x) ? null : x));
    mapSideNotes(p, (x) => (lost(x) ? null : x));
  });
  v.setContents(produce((c) => { for (const k of Object.keys(c)) if (lost(k)) { delete c[k]; onDisk.delete(k); } }));
  bumpTexts();
}

/** Something in the vault folder changed; `exists` is false when it is gone now. */
export interface OutsideChange { path: string; exists: boolean }

/** Take in changes reported by the folder watcher. Our own saves are reported
 * too; they match what is already known and cost one small read. */
export async function noticeChanges(changes: OutsideChange[]): Promise<void> {
  // A rename or move of our own is settled first, so it is not taken for someone else's.
  await moving;
  const root = vault()?.root;
  if (!root) return;
  const known = new Set([...tree.notes, ...(tree.files ?? [])].map((n) => n.path).concat(tree.folders));
  const files = changes.filter((c) => c.exists).map((c) => c.path);
  if (changes.some((c) => c.exists !== known.has(c.path))) {
    await refresh();
    if (vault()?.root !== root) return;
    const now = new Set([...tree.notes, ...(tree.files ?? [])].map((n) => n.path));
    const gone = changes.filter((c) => !c.exists).map((c) => c.path);
    dropGone((p) => !now.has(p) && gone.some((g) => p === g || p.startsWith(`${g}/`)));
    await reread(files);
  } else if ((await reread(files)).length || files.some((p) => v.contents[p] === undefined)) bumpIndex(300);
}

/** Compare the whole vault folder with what is known: for phones, and for changes the watcher could not see. */
export async function rescanVault(): Promise<void> {
  await moving;
  const root = vault()?.root;
  if (!root) return;
  const old = new Map([...tree.notes, ...(tree.files ?? [])].map((n) => [n.path, n]));
  const next = await backend.scan().catch(() => null);
  if (!next || vault()?.root !== root) return;
  const all = [...next.notes, ...(next.files ?? [])];
  const now = new Set(all.map((n) => n.path));
  const added = all.filter((n) => !old.has(n.path)).map((n) => n.path);
  const touched = all.filter((n) => { const o = old.get(n.path); return o && (o.modified !== n.modified || o.size !== n.size); }).map((n) => n.path);
  const gone = [...old.keys()].filter((p) => !now.has(p));
  if (!added.length && !touched.length && !gone.length && next.folders.length === tree.folders.length) return;
  v.setTree(reconcile({ ...next, files: next.files ?? [] }));
  if (gone.length) { const lost = new Set(gone); dropGone((p) => lost.has(p)); }
  // Our own saves have a new time too, but their text is the one already known.
  const loaded = new Set(touched.filter((p) => v.contents[p] !== undefined));
  const news = [...added, ...gone, ...touched.filter((p) => !loaded.has(p)), ...(await reread([...loaded]))];
  if (news.length) await backend.touchIndex?.(news).catch(() => undefined);
  bumpIndex();
}

/** Load a note's text into memory (the editor, reader and outline use it). */
export async function ensureLoaded(path: string): Promise<void> {
  if (v.contents[path] !== undefined || !/\.(md|canvas|base)$/i.test(path)) return;
  const currentVault = vault();
  const text = await backend.read(path).catch(() => "");
  if (vault() === currentVault && v.contents[path] === undefined) { onDisk.set(path, text); v.setContents(path, text); bumpTexts(); }
}

/** Load many notes' texts with one backend call and one store update. */
export async function ensureLoadedMany(paths: string[]): Promise<void> {
  const currentVault = vault();
  const need = paths.filter((p) => v.contents[p] === undefined && /\.(md|canvas|base)$/i.test(p));
  if (!need.length) return;
  const CHUNK = 400;
  for (let i = 0; i < need.length; i += CHUNK) {
    const part = need.slice(i, i + CHUNK);
    const got = backend.readMany
      ? await backend.readMany(part).catch(() => ({} as Record<string, string>))
      : Object.fromEntries(await Promise.all(part.map(async (p) => [p, await backend.read(p).catch(() => "")] as const)));
    if (vault() !== currentVault) return;
    v.setContents(produce((c) => { for (const p of part) if (c[p] === undefined) { c[p] = got[p] ?? ""; onDisk.set(p, c[p]); } }));
  }
  bumpTexts();
}

/** Leave the open vault (after its pending changes are written). */
export function leaveVault(): void {
  lastSnap.clear();
  failedSaves.clear();
  onDisk.clear();
  batch(() => {
    v.setVault(null);
    v.setContents(reconcile({}));
    v.setTree(reconcile({ notes: [], folders: [], files: [] }));
  });
  bumpTexts();
}

/** Leave out notes that are no longer in the vault from every pane and from the sidebars. */
export function dropMissingTabs(p: WorkspaceProfile): void {
  const existing = new Set(tree.notes.map((n) => n.path));
  const keep = (x: string) => (existing.has(x) || isAppView(x) ? x : null);
  mapPanePaths(p, keep);
  mapSideNotes(p, keep);
}

/** Switch to a vault: load its profile, files and last open tabs. */
export async function enterVault(next: Vault): Promise<void> {
  lastSnap.clear();
  failedSaves.clear();
  onDisk.clear();
  batch(() => {
    v.setVault(next);
    v.setContents(reconcile({}));
  });
  bumpTexts();
  await Promise.all([loadProfile(), loadVaultDocs()]);
  await refresh();
  const existing = new Set(tree.notes.map((n) => n.path));
  updateProfile((p) => {
    const ok = (x: string) => existing.has(x) || isAppView(x);
    p.pinnedTabs = (p.pinnedTabs ?? []).filter(ok);
    // "Keep tabs" off: start with only the pinned tabs.
    if (!pref("keepTabs") && !("__nosidianReturn" in globalThis)) {
      p.openTabs = [...p.pinnedTabs];
      if (!p.activeTab || !p.pinnedTabs.includes(p.activeTab)) p.activeTab = p.pinnedTabs[0] ?? null;
    }
    p.openTabs = [...p.pinnedTabs, ...p.openTabs.filter((x) => ok(x) && !p.pinnedTabs!.includes(x))];
    if (!p.activeTab || !(existing.has(p.activeTab) || isAppView(p.activeTab))) p.activeTab = p.openTabs[0] ?? null;
    if (!pref("keepTabs")) { p.layout = undefined; p.pane = undefined; }
    dropMissingTabs(p);
    if (!p.activeTab && pref("keepTabs") && existing.has("Welcome to NoSidian.md")) {
      p.openTabs = ["Welcome to NoSidian.md"];
      p.activeTab = "Welcome to NoSidian.md";
    }
  });
  // A note's own window knows only that note, not the tabs of the main one.
  if (!popPath) pruneWebTabs(everyTab());
  const restored = lazyTabs ? visibleNotes() : everyTab();
  await ensureLoadedMany([...restored, ...(profile.sideNotes ?? [])]);
}

// A workspace can restore dozens of large tabs. Keep paths for navigation
// while deferring reads until selection, including direct history/close changes.
const lazyTabs = (globalThis as typeof globalThis & { __nosidianLazyTabs?: boolean }).__nosidianLazyTabs
  ?? (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window && /Windows/i.test(navigator.userAgent));

function visibleNotes(): string[] {
  const paths = popPath ? [popPath] : [profile.activeTab, ...paneIds().map(paneActive)];
  return [...new Set(paths.filter((p): p is string => !!p && !isAppView(p)))];
}

if (lazyTabs) {
  createRoot(() => createEffect(on(visibleNotes, paths => {
    if (vault()) void ensureLoadedMany(paths);
  }, { defer: true })));
}

/** Tabs closed lately, newest last, for "reopen". */
const closed: string[] = [];
export function rememberClosed(paths: string[]): void {
  for (const x of paths) { const i = closed.indexOf(x); if (i >= 0) closed.splice(i, 1); closed.push(x); }
  closed.splice(0, closed.length - 40);
}
export function reopenTab(): boolean {
  for (;;) {
    const path = closed.pop();
    if (!path) return false;
    if (profile.openTabs.includes(path)) continue;
    if (isAppView(path) || tree.notes.some((n) => n.path === path) || tree.files?.some((f) => f.path === path)) { openNote(path, "tab"); return true; }
  }
}

/** Can the open tab give its place to another note? Pinned tabs and full-page views stay. */
const givesWay = (tab: string | null): tab is string => !!tab && !isPinned(tab) && (!isAppView(tab) || tab === "app:start");

/** Open a note, file or view: in the open tab, or where the click asks for (see openWay.ts). */
export function openNote(path: string, how?: Way): void {
  const way = how ?? clickWay();
  if (way === "window" && !isAppView(path) && canPopOut()) { void openInWindow(path).catch(reportError); return; }
  if (!lazyTabs || activePath() === path || popPath) void ensureLoaded(path);
  if (way === "beside" && !isMobile()) splitPane("right", path);
  updateProfile((p) => {
    const at = p.openTabs.indexOf(p.activeTab ?? "");
    if (!p.openTabs.includes(path)) {
      if (way === "here" && givesWay(p.activeTab) && (p.activeTab === "app:start" || (pref("sameTab") && !isAppView(path)))) p.openTabs.splice(at, 1, path);
      else p.openTabs.splice(at < 0 ? p.openTabs.length : Math.max(at + 1, (p.pinnedTabs ?? []).length), 0, path);
    }
    p.activeTab = path;
    if (!isAppView(path)) p.recent = [{ path, openedAt: Date.now() }, ...p.recent.filter((r) => r.path !== path)].slice(0, 50);
  });
  announce(t("announce-opened", { name: tabTitle(path) }));
}

/** Pin or unpin a tab; pinned tabs sit first and stay when others close. */
export function togglePinTab(path: string): void {
  updateProfile((p) => {
    const pins = p.pinnedTabs ?? [];
    p.pinnedTabs = pins.includes(path) ? pins.filter((x) => x !== path) : [...pins, path];
    if (!p.openTabs.includes(path)) p.openTabs.push(path);
    p.openTabs = [...p.pinnedTabs, ...p.openTabs.filter((x) => !p.pinnedTabs!.includes(x))];
  });
}
export const isPinned = (path: string) => (profile.pinnedTabs ?? []).includes(path);

export function closeTab(path: string): void {
  if (isPinned(path)) return;
  if (!profile.openTabs.includes(path)) return;
  rememberClosed([path]);
  dropPaneTab(path, focusedPane());
}

const pendingText = new Map<string, string>();
/** Saves already sent to the disk and not finished yet. */
const writing = new Map<string, Promise<unknown>>();
const failedSaves = new Set<string>();

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Keep the version another app wrote as a file of its own, where the conflicts page finds it. */
async function keepOther(path: string, text: string): Promise<void> {
  const d = new Date();
  const ext = path.match(/\.[^./]+$/)?.[0] ?? "";
  const stem = path.slice(0, path.length - ext.length);
  const when = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}${pad2(d.getMinutes())}`;
  for (let i = 1; ; i++) {
    try {
      await backend.createNote(`${stem} (conflict ${when} ${tPlain("outside-app")}${i > 1 ? ` ${i}` : ""})${ext}`, text);
      break;
    } catch (e) {
      // Without a copy the other version would be lost, so the save must not go on.
      if ((e as { code?: string })?.code !== "already-exists" || i > 50) throw e;
    }
  }
  toast(t("outside-conflict", { name: noteTitle(path) }), true);
  void refresh();
}

/** Write `text`, taking in what another app wrote to the file since it was read. */
async function save(path: string, text: string): Promise<string> {
  const base = onDisk.get(path);
  const disk = base === undefined ? null : await backend.read(path).catch(() => null);
  let out = text;
  if (disk !== null && disk !== base && disk !== text) {
    // A canvas is one JSON document: joining its lines could break it.
    const joined = /\.md$/i.test(path) ? merge3(base!, text, disk) : null;
    // Words typed since this save began have to fit the joined text too.
    const typed = v.contents[path] ?? text;
    const shown = joined === null ? null : merge3(text, typed, joined);
    if (joined === null || shown === null) await keepOther(path, disk);
    else {
      out = joined;
      if (shown !== typed) v.setContents(path, shown);
      if (pendingText.has(path)) pendingText.set(path, shown);
      bumpTexts();
    }
  }
  await backend.write(path, out);
  onDisk.set(path, out);
  return out;
}

async function writeNow(path: string): Promise<void> {
  clearTimeout(v.timers.get(path));
  v.timers.delete(path);
  const text = pendingText.get(path);
  if (text === undefined) return;
  pendingText.delete(path);
  // One save of a file at a time: each compares the disk with what the last one wrote.
  const before = writing.get(path);
  const done = (before ?? Promise.resolve()).then(() => save(path, text));
  const mine = done.catch(() => undefined);
  writing.set(path, mine);
  try {
    const written = await done;
    failedSaves.delete(path);
    const now = Date.now();
    v.setTree("notes", (n) => n.path === path, "modified", now);
    bumpIndex(400);
    tellWindows({ note: path });
    autoSnapshot(path, written, now);
  } catch (e) {
    failedSaves.add(path);
    reportError(e);
  } finally {
    if (writing.get(path) === mine) writing.delete(path);
    if (v.timers.size === 0 && writing.size === 0) v.setSaving(false);
  }
}
onFlush(async () => {
  await Promise.all([...pendingText.keys()].map(writeNow));
  await Promise.all(writing.values());
}, () => !failedSaves.size && !pendingText.size && !writing.size);

/** Write now any edits still waiting for `path` (or for notes inside it, when it is a folder).
 * A rename or a trash must do this first: a save that fires later would write the
 * old path again and bring the note back as a second copy. */
async function flushUnder(path: string): Promise<void> {
  const under = (p: string) => p === path || p.startsWith(path + "/");
  await Promise.all([...pendingText.keys()].filter(under).map(writeNow));
  await Promise.all([...writing.entries()].filter(([p]) => under(p)).map(([, w]) => w));
}

export function setContent(path: string, text: string): void {
  v.setContents(path, text);
  bumpTexts(TYPING_SETTLE_MS);
  v.setSaving(true);
  pendingText.set(path, text);
  clearTimeout(v.timers.get(path));
  v.timers.set(path, setTimeout(() => void writeNow(path), SAVE_DELAY_MS));
}

const lastSnap = new Map<string, number>();
function autoSnapshot(path: string, text: string, now: number) {
  if (!/\.(md|canvas)$/i.test(path) || !pref("historyAuto")) return;
  if (now - (lastSnap.get(path) ?? 0) < pref("historyEvery") * 60_000) return;
  lastSnap.set(path, now);
  void backend.historySnapshot(path, text, pref("historyKeep")).catch(() => undefined);
}

const joinPath = (folder: string | undefined, name: string) => (folder ? `${folder}/${name}` : name);

/** A free name in `folder`: `stem`, else `stem 2`, `stem 3`... (files and folders both count as taken). */
export function freeName(folder: string | undefined, stem: string, ext = ""): string {
  const taken = new Set([...tree.notes.map((n) => n.path.toLowerCase()), ...(tree.files ?? []).map((f) => f.path.toLowerCase()), ...tree.folders.map((f) => f.toLowerCase())]);
  const full = (n: string) => joinPath(folder || undefined, `${n}${ext}`).toLowerCase();
  let name = stem;
  for (let i = 2; taken.has(full(name)); i++) name = `${stem} ${i}`;
  return name;
}

/**
 * Create a note and open it. With `unique`, a taken name gets a number
 * ("Idea 2") instead of failing, so people never have to think of a new name.
 */
export async function createNote(name: string, folder?: string, body?: string, open = true, unique = false): Promise<string | null> {
  let clean = name.trim().replace(/\.md$/i, "");
  if (!clean) return null;
  if (unique) {
    const free = freeName(folder, clean, ".md");
    // A default "# Title" heading follows the new name.
    if (free !== clean && body === undefined) body = `# ${free}\n\n`;
    clean = free;
  }
  const path = joinPath(folder, `${clean}.md`);
  const text = body ?? `# ${clean}\n\n`;
  try {
    if (folder && !tree.folders.includes(folder)) await backend.createFolder(folder).catch(() => undefined);
    await backend.createNote(path, text);
    onDisk.set(path, text);
    v.setContents(path, text);
    bumpTexts();
    await refresh();
    if (open) openNote(path);
    window.dispatchEvent(new CustomEvent("nosidian:activity", { detail: "create-note" }));
    return path;
  } catch (e) {
    reportError(e);
    return null;
  }
}

export async function createFolder(name: string, parent?: string): Promise<void> {
  const raw = name.trim();
  if (!raw) return;
  // A taken name gets a number instead of failing.
  const clean = freeName(parent, raw);
  try {
    await backend.createFolder(joinPath(parent, clean));
    await refresh();
    window.dispatchEvent(new CustomEvent("nosidian:talk", { detail: "folder" }));
  } catch (e) {
    reportError(e);
  }
}

/** The rename or move that runs now; the next one waits for it and for its link updates. */
let moving: Promise<unknown> = Promise.resolve();

/** Move or rename `from` to `to`, keeping tabs, stars, recents and links pointing at it. */
export function relocate(from: string, to: string): Promise<boolean> {
  const done = moving.then(() => relocateNow(from, to));
  moving = done;
  return done;
}

async function relocateNow(from: string, to: string): Promise<boolean> {
  if (to === from) return false;
  try {
    const { fileSet, relinkVault } = await import("./relink");
    await flushUnder(from);
    const was = fileSet();
    await backend.rename(from, to);
    const move = (p: string) => (p === from ? to : p.startsWith(from + "/") ? to + p.slice(from.length) : p);
    moveStudy(move);
    // An edit made while the rename ran belongs to the new path.
    const late: [string, string][] = [];
    for (const p of [...pendingText.keys()]) {
      if (move(p) === p) continue;
      late.push([move(p), pendingText.get(p)!]);
      clearTimeout(v.timers.get(p));
      v.timers.delete(p);
      pendingText.delete(p);
    }
    batch(() => {
      v.setContents(produce((c) => {
        for (const k of Object.keys(c)) if (move(k) !== k) { c[move(k)] = c[k]; delete c[k]; }
      }));
      for (const [k, text] of [...onDisk]) if (move(k) !== k) { onDisk.set(move(k), text); onDisk.delete(k); }
      bumpTexts();
      updateProfile((p) => {
        p.openTabs = p.openTabs.map(move);
        if (p.pinnedTabs) p.pinnedTabs = p.pinnedTabs.map(move);
        p.activeTab = p.activeTab && move(p.activeTab);
        mapPanePaths(p, move);
        mapSideNotes(p, move);
        p.starred = p.starred.map(move);
        p.recent = p.recent.map((r) => ({ ...r, path: move(r.path) }));
        p.collapsedFolders = p.collapsedFolders.map(move);
        p.noteModes = Object.fromEntries(Object.entries(p.noteModes).map(([k, m]) => [move(k), m]));
        p.fileStyles = Object.fromEntries(Object.entries(p.fileStyles ?? {}).map(([k, m]) => [move(k), m]));
      });
    });
    for (const [p, text] of late) setContent(p, text);
    await refresh();
    window.dispatchEvent(new CustomEvent("nosidian:moved", { detail: { from, to } }));
    // The file has moved whatever happens to the links.
    await relinkVault(was, move).catch(reportError);
    return true;
  } catch (e) {
    reportError(e);
    return false;
  }
}

/** Rename a note or folder in place. */
export async function renameEntry(from: string, newName: string): Promise<void> {
  const isNote = tree.notes.some((n) => n.path === from) || !!tree.files?.some((f) => f.path === from);
  const parent = from.includes("/") ? from.slice(0, from.lastIndexOf("/")) : undefined;
  const ext = isNote ? (from.match(/\.[^./]+$/)?.[0] ?? "") : "";
  const clean = newName.trim().replace(new RegExp(`${ext.replace(".", "\\.")}$`, "i"), "");
  if (!clean) return;
  const target = joinPath(parent, clean + ext);
  // Renaming onto a taken name (other than a case change of itself) gets a number.
  const free = target.toLowerCase() === from.toLowerCase() ? clean : freeName(parent, clean, ext);
  await relocate(from, joinPath(parent, free + ext));
}

/** Can `from` be moved into `folder` ("" is the vault root)? */
export function canMoveInto(from: string, folder: string): boolean {
  const parent = from.includes("/") ? from.slice(0, from.lastIndexOf("/")) : "";
  return parent !== folder && folder !== from && !folder.startsWith(from + "/");
}

/** Move a note or folder into another folder ("" is the vault root). */
export async function moveEntry(from: string, folder: string): Promise<void> {
  if (!canMoveInto(from, folder)) return;
  const name = from.slice(from.lastIndexOf("/") + 1);
  // A file or folder with the same name already there: keep both, the moved one gets a number.
  const isNote = tree.notes.some((n) => n.path === from) || !!tree.files?.some((f) => f.path === from);
  const ext = isNote ? (name.match(/\.[^./]+$/)?.[0] ?? "") : "";
  const free = freeName(folder || undefined, ext ? name.slice(0, -ext.length) : name, ext) + ext;
  if (await relocate(from, joinPath(folder || undefined, free))) {
    announce(t("announce-moved", { name: noteTitle(name), path: folder || "/" }));
  }
}

type TrashListener = (gone: (p: string) => boolean) => void | Promise<void>;
const trashListeners: TrashListener[] = [];
/** Run after a file or folder went to the trash, with a test for the removed paths. */
export function onTrashed(fn: TrashListener): void { trashListeners.push(fn); }

export async function trashEntry(path: string, to = pref("deleteTo")): Promise<void> {
  try {
    await flushUnder(path);
    await backend.trash(path, to);
    const gone = (p: string) => p === path || p.startsWith(path + "/");
    updateProfile((p) => {
      p.openTabs = p.openTabs.filter((x) => !gone(x));
      if (p.pinnedTabs) p.pinnedTabs = p.pinnedTabs.filter((x) => !gone(x));
      if (p.activeTab && gone(p.activeTab)) p.activeTab = p.openTabs[0] ?? null;
      mapPanePaths(p, (x) => (gone(x) ? null : x));
      mapSideNotes(p, (x) => (gone(x) ? null : x));
      p.starred = p.starred.filter((x) => !gone(x));
      p.recent = p.recent.filter((r) => !gone(r.path));
    });
    v.setContents(produce((c) => { for (const k of Object.keys(c)) if (gone(k)) { delete c[k]; onDisk.delete(k); } }));
    bumpTexts();
    await refresh();
    for (const fn of trashListeners) void fn(gone);
  } catch (e) {
    reportError(e);
  }
}

export function toggleStar(path: string): void {
  updateProfile((p) => {
    p.starred = p.starred.includes(path) ? p.starred.filter((x) => x !== path) : [...p.starred, path];
  });
}

export { reportError };

/** Append a block of text to a note, creating the note when it doesn't exist. */
export async function appendToNote(path: string, block: string): Promise<void> {
  if (!markdownPaths().includes(path)) {
    const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : undefined;
    await createNote(path.split("/").pop()!.replace(/\.md$/i, ""), folder, `${block}\n`, false);
    return;
  }
  await ensureLoaded(path);
  const cur = v.contents[path] ?? "";
  setContent(path, `${cur}${cur && !cur.endsWith("\n") ? "\n" : ""}\n${block}\n`);
}

// Another window of this app saved a note: read it again.
onWindowNews((n) => { if ("note" in n) void noticeChanges([{ path: n.note, exists: true }]).catch(() => undefined); });
