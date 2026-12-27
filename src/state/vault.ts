import {moveStudy} from "./videoStudy";
// Active vault: file tree, note contents, tabs and file operations.
import { batch, createEffect, createRoot, createSignal, on } from "solid-js";
import { createStore, produce, reconcile } from "solid-js/store";
import { backend } from "../backend";
import { announce } from "../a11y/announcer";
import { t } from "../i18n";
import { noteTitle } from "../lib/markdown";
import { loadProfile, profile, updateProfile } from "./workspace";
import { toast } from "./ui";
import type { Vault, VaultTree } from "./types";
import { loadVaultDocs } from "./persist";
import { onFlush } from "./flush";
import { pref } from "./prefs";
import { isAppView, tabTitle } from "./views";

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

/** Files changed on disk by sync: re-read the tree and the open notes, except
 * notes with edits that are not written yet (those win and sync next time). */
export async function reloadChanged(paths: string[]): Promise<void> {
  await refresh();
  for (const p of paths) {
    if (v.contents[p] === undefined || pendingText.has(p)) continue;
    const text = await backend.read(p).catch(() => null);
    if (text !== null && text !== v.contents[p]) v.setContents(p, text);
  }
  bumpTexts();
}

/** Load a note's text into memory (the editor, reader and outline use it). */
export async function ensureLoaded(path: string): Promise<void> {
  if (v.contents[path] !== undefined || !/\.(md|canvas)$/i.test(path)) return;
  const currentVault = vault();
  const text = await backend.read(path).catch(() => "");
  if (vault() === currentVault && v.contents[path] === undefined) { v.setContents(path, text); bumpTexts(); }
}

/** Load many notes' texts with one backend call and one store update. */
export async function ensureLoadedMany(paths: string[]): Promise<void> {
  const currentVault = vault();
  const need = paths.filter((p) => v.contents[p] === undefined && /\.(md|canvas)$/i.test(p));
  if (!need.length) return;
  const CHUNK = 400;
  for (let i = 0; i < need.length; i += CHUNK) {
    const part = need.slice(i, i + CHUNK);
    const got = backend.readMany
      ? await backend.readMany(part).catch(() => ({} as Record<string, string>))
      : Object.fromEntries(await Promise.all(part.map(async (p) => [p, await backend.read(p).catch(() => "")] as const)));
    if (vault() !== currentVault) return;
    v.setContents(produce((c) => { for (const p of part) if (c[p] === undefined) c[p] = got[p] ?? ""; }));
  }
  bumpTexts();
}

/** Leave the open vault (after its pending changes are written). */
export function leaveVault(): void {
  lastSnap.clear();
  failedSaves.clear();
  batch(() => {
    v.setVault(null);
    v.setContents(reconcile({}));
    v.setTree(reconcile({ notes: [], folders: [], files: [] }));
  });
  bumpTexts();
}

/** Switch to a vault: load its profile, files and last open tabs. */
export async function enterVault(next: Vault): Promise<void> {
  lastSnap.clear();
  failedSaves.clear();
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
    if (!p.activeTab && pref("keepTabs") && existing.has("Welcome to NoSidian.md")) {
      p.openTabs = ["Welcome to NoSidian.md"];
      p.activeTab = "Welcome to NoSidian.md";
    }
  });
  await ensureLoadedMany(lazyTabs ? (profile.activeTab ? [profile.activeTab] : []) : profile.openTabs);
}

// A workspace can restore dozens of large tabs. Keep paths for navigation
// while deferring reads until selection, including direct history/close changes.
const lazyTabs = (globalThis as typeof globalThis & { __nosidianLazyTabs?: boolean }).__nosidianLazyTabs;
if (lazyTabs) {
  createRoot(() => createEffect(on(activePath, path => {
    if (path && !isAppView(path) && tree.notes.some(n => n.path === path)) void ensureLoaded(path);
  }, { defer: true })));
}

export function openNote(path: string): void {
  if (!lazyTabs || activePath() === path) void ensureLoaded(path);
  updateProfile((p) => {
    if (!p.openTabs.includes(path)) p.openTabs.push(path);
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
  updateProfile((p) => {
    const i = p.openTabs.indexOf(path);
    if (i < 0) return;
    p.openTabs.splice(i, 1);
    if (p.activeTab === path) p.activeTab = p.openTabs[Math.min(i, p.openTabs.length - 1)] ?? null;
  });
}

const pendingText = new Map<string, string>();
/** Saves already sent to the disk and not finished yet. */
const writing = new Map<string, Promise<unknown>>();
const failedSaves = new Set<string>();

async function writeNow(path: string): Promise<void> {
  clearTimeout(v.timers.get(path));
  v.timers.delete(path);
  const text = pendingText.get(path);
  if (text === undefined) return;
  pendingText.delete(path);
  // Serialize writes per path so an older debounce cannot finish last.
  const previous = writing.get(path);
  const done = previous ? previous.then(() => backend.write(path, text)) : backend.write(path, text);
  const mine = done.catch(() => undefined);
  writing.set(path, mine);
  try {
    await done;
    failedSaves.delete(path);
    const now = Date.now();
    v.setTree("notes", (n) => n.path === path, "modified", now);
    bumpIndex(400);
    autoSnapshot(path, text, now);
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
const SNAP_EVERY_MS = 5 * 60_000;
function autoSnapshot(path: string, text: string, now: number) {
  if (!path.toLowerCase().endsWith(".md") || !pref("historyAuto")) return;
  if (now - (lastSnap.get(path) ?? 0) < SNAP_EVERY_MS) return;
  lastSnap.set(path, now);
  void backend.historySnapshot(path, text).catch(() => undefined);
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

/** Move or rename `from` to `to`, keeping tabs, stars and recents pointing at it. */
async function relocate(from: string, to: string): Promise<boolean> {
  if (to === from) return false;
  try {
    await flushUnder(from);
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
      bumpTexts();
      updateProfile((p) => {
        p.openTabs = p.openTabs.map(move);
        if (p.pinnedTabs) p.pinnedTabs = p.pinnedTabs.map(move);
        p.activeTab = p.activeTab && move(p.activeTab);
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

export async function trashEntry(path: string): Promise<void> {
  try {
    await flushUnder(path);
    await backend.trash(path);
    const gone = (p: string) => p === path || p.startsWith(path + "/");
    updateProfile((p) => {
      p.openTabs = p.openTabs.filter((x) => !gone(x));
      if (p.pinnedTabs) p.pinnedTabs = p.pinnedTabs.filter((x) => !gone(x));
      if (p.activeTab && gone(p.activeTab)) p.activeTab = p.openTabs[0] ?? null;
      p.starred = p.starred.filter((x) => !gone(x));
      p.recent = p.recent.filter((r) => !gone(r.path));
    });
    v.setContents(produce((c) => { for (const k of Object.keys(c)) if (gone(k)) delete c[k]; }));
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
