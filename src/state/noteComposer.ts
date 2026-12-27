// Note composer: merge one note into another and move a piece of a note to
// another note, with every link still pointing at the right place.
import { batch, createRoot, createSignal } from "solid-js";
import { backend } from "../backend";
import { internalLink, replaceInEditor, selectedText } from "../components/Editor";
import { t } from "../i18n";
import { findAnchor } from "../lib/anchors";
import { fillComposerTemplate, joinNotes, nameFor } from "../lib/compose";
import { formatDailyName } from "../lib/dates";
import { folderOf, headings, noteTitle } from "../lib/markdown";
import { lookup, relinkCanvas, relinkText, type FileSet } from "../lib/relink";
import { isModuleOn } from "./modules";
import { newNoteFolder } from "./pkm";
import { pref } from "./prefs";
import { fileSet } from "./relink";
import { settings } from "./settings";
import { toast } from "./ui";
import { activePath, contents, createNote, ensureLoaded, ensureLoadedMany, markdownPaths, openNote, reportError, setContent, trashEntry, vault } from "./vault";

export const composerOn = () => isModuleOn("note-composer", settings);

export type Place = "start" | "end";
/** What the note picker is open for. */
export type ComposerAsk =
  | { kind: "merge"; from: string }
  | { kind: "extract"; from: string; text: string; at: { from: number; to: number } | null };

const [ask, setAsk] = createRoot(() => createSignal<ComposerAsk | null>(null));
export { ask as composerAsk, setAsk as setComposerAsk };

const isNote = (p: string | null | undefined): p is string => !!p && /\.md$/i.test(p);
export const canCompose = () => composerOn() && isNote(activePath());

export function askMerge(from = activePath()): void {
  if (isNote(from)) setAsk({ kind: "merge", from });
}

/** Move the selected text of the open note to another note. */
export function askExtract(): void {
  const sel = selectedText();
  if (!sel || !sel.text.trim()) { toast(t("composer-select-first")); return; }
  setAsk({ kind: "extract", from: sel.path, text: sel.text, at: { from: sel.from, to: sel.to } });
}

/** Move the section the cursor is in (its heading and what is under it). */
export function askExtractHeading(): void {
  const sel = selectedText();
  const src = sel ? contents[sel.path] ?? "" : "";
  const line = sel ? src.slice(0, sel.from).split("\n").length - 1 : 0;
  const h = headings(src).filter((x) => x.line <= line).pop();
  const section = h && findAnchor(src, h.text);
  // Two headings with the same text: the lines are worked out from this one.
  const next = h && headings(src).find((x) => x.line > h.line && x.level <= h.level);
  if (!sel || !h || !section) { toast(t("composer-no-heading")); return; }
  const lines = src.split("\n");
  const text = lines.slice(h.line, next ? next.line : lines.length).join("\n").trimEnd();
  const from = lines.slice(0, h.line).join("\n").length + (h.line ? 1 : 0);
  setAsk({ kind: "extract", from: sel.path, text, at: { from, to: from + text.length } });
}

/** The text to add, put in the template from the settings when there is one. */
async function shaped(content: string, from: string, to: string): Promise<string> {
  const path = pref("composerTemplate");
  if (!path || !markdownPaths().includes(path)) return content;
  await ensureLoaded(path);
  return fillComposerTemplate(contents[path] ?? "", { content, fromTitle: noteTitle(from), newTitle: noteTitle(to), date: (f) => formatDailyName(new Date(), f) });
}

const identity = (p: string) => p;
/** `text` written in the note at `from`, as it has to read in the note at `to`. */
function carried(text: string, from: string, to: string, before: FileSet, after: FileSet, move = identity): string {
  return relinkText(text, from, to, lookup(before), lookup(after), move);
}

const splitFm = (s: string): [string, string] => {
  const m = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(s);
  return m ? [m[0], s.slice(m[0].length)] : ["", s];
};

/** Merge the note at `from` into the note at `to`: its text goes in, links to it follow, and it goes to the trash. */
export async function mergeNote(from: string, to: string, at: Place): Promise<boolean> {
  if (from === to) return false;
  const root = vault()?.root;
  try {
    const was = fileSet();
    const files = was.files.filter((p) => /\.canvas$/i.test(p));
    await ensureLoadedMany([...was.notes, ...files]);
    if (vault()?.root !== root) return false;
    // Both versions stay in the note history, whatever happens next.
    await Promise.all([from, to].map((p) => backend.historySnapshot(p, contents[p] ?? "").catch(() => null)));
    const move = (p: string) => (p === from ? to : p);
    const now: FileSet = { notes: was.notes.filter((p) => p !== from), files: was.files, aliases: new Map([...was.aliases].map(([n, p]) => [n, move(p)])) };
    const before = lookup(was);
    const after = lookup(now);
    const [fm, body] = splitFm(contents[from] ?? "");
    const piece = carried(fm + (await shaped(body.trim(), from, to)), from, to, was, now, move);
    let count = 0;
    batch(() => {
      for (const p of [...now.notes, ...files]) {
        const src = contents[p] ?? "";
        let next = (/\.canvas$/i.test(p) ? relinkCanvas : relinkText)(src, p, p, before, after, move);
        if (next !== src && p !== to) count++;
        if (p === to) next = joinNotes(next, piece, at);
        if (next !== src) setContent(p, next);
      }
    });
    await trashEntry(from);
    openNote(to);
    toast(count ? t("composer-merged-links", { name: noteTitle(to), count }) : t("composer-merged", { name: noteTitle(to) }));
    return true;
  } catch (e) {
    reportError(e);
    return false;
  }
}

/** Put both notes together in a new note and keep them as they are. */
export async function mergeIntoNew(from: string, to: string, at: Place): Promise<void> {
  await ensureLoadedMany([from, to]);
  const files = fileSet();
  const folder = folderOf(to);
  const name = `${noteTitle(to)} + ${noteTitle(from)}`;
  const target = `${folder ? `${folder}/` : ""}${name}.md`;
  const [fm, body] = splitFm(contents[from] ?? "");
  const piece = carried(fm + (await shaped(body.trim(), from, target)), from, target, files, files);
  await createNote(name, folder || undefined, joinNotes(contents[to] ?? "", piece, at), true, true);
}

/** What stays behind where the text was. */
function leftover(from: string, to: string): string {
  const keep = pref("composerLeave");
  if (keep === "none") return "";
  const link = internalLink(to, from);
  return keep === "embed" ? `!${link}` : link;
}

/** Move the picked text to the note at `to`, or to a new note called `name`. */
export async function extractText(req: Extract<ComposerAsk, { kind: "extract" }>, target: { path: string; at: Place } | { name: string }): Promise<void> {
  if (!req.at) return;
  const files = fileSet();
  let to: string | null;
  if ("path" in target) {
    to = target.path;
    if (to === req.from) return;
    await ensureLoaded(to);
    await backend.historySnapshot(to, contents[to] ?? "").catch(() => null);
    const piece = await shaped(carried(req.text, req.from, to, files, files), req.from, to);
    setContent(to, joinNotes(contents[to] ?? "", piece, target.at));
  } else {
    const folder = newNoteFolder() ?? folderOf(req.from);
    const name = target.name.replace(/[\\/:"<>|?*#^[\]]/g, " ").replace(/\s+/g, " ").trim() || nameFor(req.text) || t("untitled-note");
    const path = `${folder ? `${folder}/` : ""}${name}.md`;
    const piece = await shaped(carried(req.text, req.from, path, files, files), req.from, path);
    to = await createNote(name, folder || undefined, `${piece.trim()}\n`, false, true);
  }
  if (!to) return;
  // Only now does the text leave its note: it is already safe in the other one.
  if (!replaceInEditor(req.from, req.at, req.text, leftover(req.from, to))) toast(t("composer-kept-source"), true);
  else toast(t("composer-extracted", { name: noteTitle(to) }));
}
