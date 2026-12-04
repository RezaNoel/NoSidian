// The whole vault as `Note[]` for vault-wide features (flashcards, graph,
// dashboard, projects, MCP). Loads every Markdown note into memory once.
//
// Speed matters here: a vault of hundreds of notes with thousands of cards
// must not redo vault-wide work for every note that loads or every key typed.
// So the corpus follows `textRev` (bumped once per batch load, and after a
// pause in typing), reuses the same Note object for a note that did not
// change, and keeps the previous array when nothing changed at all. Per-note
// results (cards, word counts) can then be cached by Note object.
import { createEffect, createMemo, createRoot, on, untrack } from "solid-js";
import type { Note } from "../core/types";
import { computeNoteStats } from "../core/markdown";
import { contents, ensureLoadedMany, markdownPaths, textRev, tree, vault } from "./vault";
import { profile } from "./workspace";

let loading: Promise<void> | null = null;
let loadedFor = "";
/** Set once a vault-wide view asked for every note; later vaults then load too. */
let wanted = false;

/** Make sure every Markdown note's text is in memory (one backend call). */
export function loadAllNotes(): Promise<void> {
  wanted = true;
  const paths = markdownPaths();
  // The vault is part of the key: switching away and back must load again,
  // because leaving a vault drops its texts.
  const key = `${vault()?.root ?? ""}\n${paths.join("\n")}`;
  if (loading && key === loadedFor) return loading;
  loadedFor = key;
  loading = ensureLoadedMany(paths).catch(() => { loadedFor = ""; });
  return loading;
}

// A view that stays open (flashcards, dashboard, graph) does not mount again
// when another vault opens, so load the new vault's notes here once its file
// list arrives. Before this, cards stayed empty until a note was opened.
createRoot(() => {
  createEffect(on(() => `${vault()?.root ?? ""}|${tree.notes.length}`, () => {
    if (wanted && vault() && tree.notes.length) void loadAllNotes();
  }, { defer: true }));
});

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
