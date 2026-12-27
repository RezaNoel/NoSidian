// What other apps ask for: a file opened with NoSidian, and nosidian:// or
// obsidian:// links from a browser, a script or another note.
import { backend } from "../backend";
import { inTauri } from "./backend";
import { hooks } from "../obsidian/hooks";
import { t } from "../i18n";
import { addToNote } from "../lib/addText";
import { isOn, parseAppUri, vaultOfPath, type AppUri } from "../lib/appUri";
import { splitTarget } from "../lib/anchors";
import { noteTitle, resolveLink } from "../lib/markdown";
import { openDailyNote } from "./daily";
import { newNoteFolder, newZettel, zettelId } from "./pkm";
import { pref, setPref } from "./prefs";
import { openVaultAt } from "./session";
import { settings } from "./settings";
import { askChoice, setOverlay, toast } from "./ui";
import { contents, createNote, ensureLoaded, markdownPaths, openNote, setContent, tree, vault } from "./vault";

const invoke = async <T>(cmd: string, args?: Record<string, unknown>) => (await import("@tauri-apps/api/core")).invoke<T>(cmd, args);
const roots = () => settings.recentVaults.map((v) => v.path);
const folderOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : undefined);

/** Go to a vault by its name or folder; false when it is not known here. */
async function toVault(want: string): Promise<boolean> {
  const open = vault();
  if (open && (open.root === want || open.meta.name.toLowerCase() === want.toLowerCase())) return true;
  const known = settings.recentVaults.find((v) => v.path === want) ?? settings.recentVaults.find((v) => v.name.toLowerCase() === want.toLowerCase());
  if (!known) { toast(t("uri-no-vault", { name: want }), true); return false; }
  return !!(await openVaultAt(known.path));
}

/** The text a link brings, or null when it is on the clipboard and that cannot be read. */
async function clip(p: Record<string, string>): Promise<string | null> {
  if (!isOn(p.clipboard)) return p.content ?? "";
  const text = await (inTauri() ? invoke<string>("clipboard_text").catch(() => navigator.clipboard.readText()) : navigator.clipboard.readText()).catch(() => null);
  return text || p.content || null;
}
const wayOf = (p: Record<string, string>) => (p.paneType === "tab" ? "tab" : p.paneType === "split" ? "beside" : p.paneType === "window" ? "window" : undefined);

async function show(path: string, p: Record<string, string>, frag = ""): Promise<void> {
  openNote(path, wayOf(p));
  if (frag && p.paneType !== "window") await (await import("../components/Reader")).showAnchor(path, frag);
}

/** Write what a link brings to a note that is there already. */
async function change(path: string, text: string, p: Record<string, string>): Promise<boolean> {
  await ensureLoaded(path);
  const old = contents[path] ?? "";
  const add = isOn(p.append) || isOn(p.prepend);
  if (!add && !isOn(p.overwrite)) return false;
  // The text a link replaces stays in the note's history.
  if (!add && old.trim()) await backend.historySnapshot(path, old, pref("historyKeep")).catch(() => null);
  const spacing = p.spacing === "newline" || p.spacing === "inline" ? p.spacing : "auto";
  setContent(path, add ? addToNote(old, text, { where: isOn(p.append) ? "append" : "prepend", heading: p.heading, spacing }) : text);
  return true;
}

export async function runUri({ action, params: p }: AppUri): Promise<void> {
  if (action === "choose-vault") { setOverlay("vaults"); return; }
  if (p.path) {
    const at = vaultOfPath(p.path, [...roots(), ...(vault() ? [vault()!.root] : [])]);
    if (!at) { toast(t("uri-no-vault", { name: p.path }), true); return; }
    if (!(await toVault(at.root))) return;
    p.file = at.file;
  } else if (p.vault && !(await toVault(p.vault))) return;
  if (!vault()) return;

  if (action === "search") { window.dispatchEvent(new CustomEvent("nosidian:search", { detail: p.query ?? "" })); return; }
  if (action === "open") {
    if (!p.file) return;
    const { name, frag } = splitTarget(p.file);
    const files = [...tree.notes.map((n) => n.path), ...(tree.files ?? []).map((f) => f.path)];
    const path = files.find((f) => f === name || f === `${name}.md`) ?? resolveLink(name, markdownPaths()) ?? files.find((f) => f.split("/").pop() === name);
    if (path) await show(path, p, frag); else toast(t("uri-no-note", { name }), true);
    return;
  }
  const text = await clip(p);
  if (text === null) { toast(t("uri-no-clipboard"), true); return; }
  if (action === "unique") {
    if (pref("pkmMethod") === "zettel" && !text) { await newZettel(""); return; }
    await createNote(zettelId(), newNoteFolder(), text, true, true);
    return;
  }
  if (action === "daily") {
    const path = await openDailyNote(new Date(), !isOn(p.silent));
    if (path && text) await change(path, text, { append: "true", ...p });
    return;
  }
  // new: `file` is a place in the vault, `name` goes where new notes go.
  const want = (p.file ?? "").replace(/^\/+/, "").replace(/\.md$/i, "");
  const name = (want ? want.split("/").pop()! : p.name ?? "").replace(/\.md$/i, "").replace(/[\\/:*?"<>|#^[\]]/g, " ").trim() || t("untitled-note");
  const folder = want ? folderOf(want) : newNoteFolder();
  const path = `${folder ? `${folder}/` : ""}${name}.md`;
  const there = markdownPaths().find((x) => x.toLowerCase() === path.toLowerCase());
  if (there && (await change(there, text, p))) {
    if (!isOn(p.silent)) await show(there, p); else toast(t("uri-saved", { name: noteTitle(there) }));
    return;
  }
  const made = await createNote(name, folder, text, false, true);
  if (!made) return;
  if (isOn(p.silent)) toast(t("uri-saved", { name: noteTitle(made) })); else await show(made, p);
}

/** A file from the file manager: opened in its vault, or taken in when it is in none. */
export async function openFile(path: string): Promise<void> {
  const at = vaultOfPath(path, [...(vault() ? [vault()!.root] : []), ...roots()]);
  if (at && (await toVault(at.root))) { openNote(at.file); return; }
  const file = path.split(/[\\/]/).pop()!;
  const pick = await askChoice(t("outside-title", { name: file }), t("outside-body"), t("outside-copy"), t("outside-folder"));
  if (pick === "other") {
    const folder = path.slice(0, path.length - file.length - 1);
    if (await openVaultAt(folder)) openNote(file);
  } else if (pick) {
    const text = await invoke<string>("outside_read", { path }).catch(() => null);
    if (text === null) { toast(t("menu-failed"), true); return; }
    await createNote(file.replace(/\.(md|markdown|txt)$/i, ""), newNoteFolder(), text, true, true);
  }
}

let busy: Promise<void> = Promise.resolve();
export function runRequest(request: string): Promise<void> {
  const other = parseAppUri(request, true);
  if (other && hooks.protocol?.(other.action, other.params)) return busy;
  const uri = parseAppUri(request);
  busy = busy.then(() => (uri ? runUri(uri) : /^[a-z]+:\/\//i.test(request) ? undefined : openFile(request))).catch(() => toast(t("menu-failed"), true));
  return busy;
}

let started = false;
/** Take requests from now on, the ones that wait already first. */
export async function startOutside(): Promise<void> {
  if (started) return;
  started = true;
  // Links written in notes come here too, so they need no other app.
  window.addEventListener("nosidian:uri", (e) => void runRequest((e as CustomEvent<string>).detail));
  if (!inTauri()) return;
  const take = async () => { for (const r of await invoke<string[]>("outside_requests").catch(() => [])) void runRequest(r); };
  const { listen } = await import("@tauri-apps/api/event");
  await listen("outside", () => void take());
  await take();
}

/** Let obsidian:// links open this app, or give them back. */
export async function setObsidianLinks(on: boolean): Promise<void> {
  try { await invoke("outside_links", { obsidian: on }); setPref("obsidianLinks", on); } catch { toast(t("menu-failed"), true); }
}

/** Save the browser extension, which comes with the app, where the person wants it. */
export async function saveClipper(): Promise<void> {
  try {
    const zip = await fetch(`${import.meta.env.BASE_URL}nosidian-web-clipper.zip`);
    if (!zip.ok) throw new Error(String(zip.status));
    if (await backend.saveBytes("nosidian-web-clipper.zip", new Uint8Array(await zip.arrayBuffer()), "zip")) toast(t("clip-saved"));
  } catch { toast(t("menu-failed"), true); }
}
