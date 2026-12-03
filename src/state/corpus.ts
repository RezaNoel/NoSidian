// The whole vault as `Note[]` for vault-wide features (flashcards, graph,
// dashboard, projects, MCP). Loads every Markdown note into memory once.
//
// Speed matters here: a vault of hundreds of notes with thousands of cards
// must not redo vault-wide work for every note that loads or every key typed.
// So the corpus follows `textRev` (bumped once per batch load, and after a
// pause in typing), reuses the same Note object for a note that did not
// change, and keeps the previous array when nothing changed at all. Per-note
// results (cards, word counts) can then be cached by Note object.
import { createMemo, createRoot, untrack } from "solid-js";
import type { Note } from "../core/types";
import { computeNoteStats } from "../core/markdown";
import { contents, ensureLoadedMany, markdownPaths, textRev, tree } from "./vault";
import { profile } from "./workspace";

let loading: Promise<void> | null = null;
let loadedFor = "";

/** Make sure every Markdown note's text is in memory (one backend call). */
export function loadAllNotes(): Promise<void> {
  const paths = markdownPaths();
  const key = paths.join("\n");
  if (loading && key === loadedFor) return loading;
  loadedFor = key;
  loading = ensureLoadedMany(paths).catch(() => { loadedFor = ""; });
  return loading;
}

const reuse = new Map<string, Note>();

const c = createRoot(() =>
  createMemo<Note[]>(
    () => {
      textRev();
      const starred = new Set(profile.starred);
      const metas = tree.notes.filter((n) => n.kind === "markdown").map((n) => ({ path: n.path, created: n.created, modified: n.modified }));
      return untrack(() => {
        const seen = new Set<string>();
        const out = metas.map((m) => {
          seen.add(m.path);
          const content = contents[m.path] ?? "";
          const star = starred.has(m.path);
          const old = reuse.get(m.path);
          if (old && old.content === content && old.starred === star && old.createdAt === m.created && old.updatedAt === m.modified) return old;
          const note: Note = { path: m.path, content, starred: star, createdAt: m.created, updatedAt: m.modified, snapshots: [] };
          reuse.set(m.path, note);
          return note;
        });
        for (const k of reuse.keys()) if (!seen.has(k)) reuse.delete(k);
        return out;
      });
    },
    [],
    { equals: (a, b) => a.length === b.length && a.every((x, i) => x === b[i]) },
  ),
);

/** Reactive list of every Markdown note with its loaded text. */
export const corpus = c;

const words = new WeakMap<Note, number>();
/** Word count of a corpus note, cached until its text changes. */
export function noteWords(n: Note): number {
  let w = words.get(n);
  if (w === undefined) { w = computeNoteStats(n.content).words; words.set(n, w); }
  return w;
}

const total = createRoot(() => createMemo(() => corpus().reduce((s, n) => s + noteWords(n), 0)));
/** Words in the whole vault. */
export const vaultWords = total;
