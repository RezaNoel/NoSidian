// Search over the vault. Plain words go to the index (fast, forgives typos);
// anything more (OR, parentheses, /regex/, line:, [property]...) is read here
// over the notes' texts.
import { backend } from "../backend";
import { noteTitle } from "../lib/markdown";
import { isAdvanced, parseSearch, searchNote, type LineHit } from "../lib/query";
import { loadAllNotes } from "./corpus";
import { vaultDoc } from "./persist";
import { pref } from "./prefs";
import type { SearchHit } from "./types";
import { contents, ensureLoaded, markdownPaths, tree } from "./vault";

export type SortBy = "relevance" | "title" | "title-desc" | "modified" | "modified-asc" | "created" | "created-asc";
export const SORTS: SortBy[] = ["relevance", "title", "title-desc", "modified", "modified-asc", "created", "created-asc"];

/** Folders and files the person keeps out of search and suggestions; one path or /pattern/ per line. */
export function isExcluded(path: string): boolean {
  const key = pref("excluded");
  if (key !== rules.key) rules = { key, list: key.split("\n").map((x) => x.trim()).filter(Boolean).map(rule) };
  return rules.list.length > 0 && rules.list.some((r) => r(path));
}
let rules: { key: string; list: ((p: string) => boolean)[] } = { key: "", list: [] };
function rule(text: string): (p: string) => boolean {
  const re = /^\/(.+)\/$/.exec(text);
  if (re) { try { const x = new RegExp(re[1], "iu"); return (p) => x.test(p); } catch { return () => false; } }
  const at = text.replace(/^\.?\/+|\/+$/g, "").toLowerCase();
  return (p) => { const x = p.toLowerCase(); return x === at || x.startsWith(`${at}/`) || x === `${at}.md`; };
}

/** Is this search answered here rather than by the index? */
const readsTexts = (q: string, matchCase: boolean) => matchCase || isAdvanced(q);

export async function searchVault(q: string, opts: { sort?: SortBy; limit?: number; matchCase?: boolean } = {}): Promise<SearchHit[]> {
  const { sort = "relevance", limit = 100, matchCase = false } = opts;
  if (!q.trim()) return [];
  let hits: SearchHit[];
  if (readsTexts(q, matchCase)) {
    const node = parseSearch(q);
    if (!node) return [];
    await loadAllNotes();
    hits = [];
    for (const path of markdownPaths()) {
      const h = searchNote(node, path, contents[path] ?? "", matchCase);
      if (h) hits.push({ path, title: noteTitle(path), score: h.score, matches: h.lines.slice(0, 3).map((l) => ({ line: l.line, text: l.text.trim().slice(0, 160) })) });
    }
  } else {
    // The index sorts by relevance only up to its limit, so other orders need every hit.
    hits = await backend.search(q, "relevance", sort === "relevance" && !pref("excluded") ? limit : 1_000_000);
  }
  hits = hits.filter((h) => !isExcluded(h.path));
  const times = new Map(tree.notes.map((n) => [n.path, n]));
  const by = (key: "modified" | "created", dir: number) => (a: SearchHit, b: SearchHit) => dir * ((times.get(a.path)?.[key] ?? 0) - (times.get(b.path)?.[key] ?? 0));
  const name = (a: SearchHit, b: SearchHit) => a.title.localeCompare(b.title, undefined, { numeric: true });
  const order: Record<SortBy, (a: SearchHit, b: SearchHit) => number> = {
    relevance: (a, b) => b.score - a.score || name(a, b), title: name, "title-desc": (a, b) => name(b, a),
    modified: by("modified", -1), "modified-asc": by("modified", 1), created: by("created", -1), "created-asc": by("created", 1),
  };
  return hits.sort(order[sort]).slice(0, limit);
}

/** Every matching line of one note. */
export async function allMatches(q: string, path: string, matchCase = false): Promise<LineHit[]> {
  const node = parseSearch(q);
  if (!node) return [];
  await ensureLoaded(path);
  return searchNote(node, path, contents[path] ?? "", matchCase)?.lines ?? [];
}

/** Searches made lately, newest first. */
export const recentSearches = vaultDoc<{ list: string[] }>("recent-searches", () => ({ list: [] }));
export function rememberSearch(q: string): void {
  const v = q.trim();
  if (v.length < 2 || recentSearches.state.list[0] === v) return;
  recentSearches.update((s) => { s.list = [v, ...s.list.filter((x) => x !== v && !v.startsWith(x))].slice(0, 15); });
}
