// Keeps the media shelf and the notes in the book and film folders in step:
// - every note in those folders (and their subfolders) shows on the shelf,
//   read from its frontmatter, as soon as the vault opens;
// - every change on the shelf is written back to the entry's note frontmatter.
import { createEffect, createRoot, on } from "solid-js";
import { t } from "../i18n";
import { askConfirm, toast } from "./ui";
import { buildFrontmatter, parseFrontmatter } from "../core/markdown";
import { parseProps } from "../lib/frontmatter";
import type { BookEntry, BookReadStatus, CinemaEntry, CinemaWatchStatus, MediaCredit, MediaCreditRole } from "../core/types";
import { backend } from "../backend";
import { findMediaEntry, media } from "./media";
import { creditsOf, deletedOf, removeEntry } from "../core/mediaLibrary";
import { timesOf, trackViews, viewsOf, withViews } from "../core/mediaOrder";
import { hasTwins, joinTwins } from "../core/mediaUnique";
import { parseConflictPath } from "../core/merge";
import { forgetDeletions, markDeletedOnPurpose } from "./deletions";
import { pref } from "./prefs";
import { isPersonPath } from "./people";
import { contents, createNote, ensureLoaded, markdownPaths, onTrashed, setContent, tree, vault } from "./vault";

export type MediaKind = "book" | "movie";

const clean = (f: string) => f.trim().replace(/^\/+|\/+$/g, "");
export const mediaFolder = (kind: MediaKind) => clean(kind === "book" ? pref("mediaBooksFolder") : pref("mediaMoviesFolder")) || (kind === "book" ? "Books" : "Movies");
const inFolder = (path: string, folder: string) => path.toLowerCase().startsWith(`${folder.toLowerCase()}/`);

const str = (v: string | string[] | undefined) => (Array.isArray(v) ? v.join(", ") : (v ?? "")).trim();
const num = (v: string | string[] | undefined, d = 0) => { const n = parseFloat(str(v)); return Number.isFinite(n) ? n : d; };
const list = (v: string | string[] | undefined) => (Array.isArray(v) ? v : str(v).split(",")).map((x) => x.trim()).filter(Boolean);
const titleOf = (path: string, body: string) => body.match(/^#\s+(.+)$/m)?.[1]?.trim() || path.split("/").pop()!.replace(/\.md$/i, "");
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const opt = (v: string) => v || undefined;
/** "[[People/Ana]]" or "Ana" -> "People/Ana.md" (what the shelf stores). */
const notePathOf = (v: string) => { const x = v.replace(/^["']|["']$/g, "").replace(/^\[\[|\]\]$/g, "").split("|")[0].trim(); return x ? (/\.md$/i.test(x) ? x : `${x}.md`) : undefined; };

// Extra credit roles kept in the frontmatter as lists (author and director stay plain text).
const CREDIT_KEYS: Record<"book" | "movie", [MediaCreditRole, string][]> = {
  book: [["translator", "translator"], ["publisher", "publisher"]],
  movie: [["cast", "cast"], ["writer", "writers"], ["studio", "studio"]],
};
const creditValue = (c: MediaCredit) => {
  if (!c.path) return /[,\[\]"]/.test(c.name) ? `"${c.name.replace(/"/g, "'")}"` : c.name;
  const p = c.path.replace(/\.md$/i, "");
  return `"[[${p}${p.split("/").pop() !== c.name ? `|${c.name}` : ""}]]"`;
};
function creditFrom(role: MediaCreditRole, raw: string): MediaCredit | null {
  const v = raw.trim().replace(/^["']|["']$/g, "").trim();
  if (!v) return null;
  const m = v.match(/^\[\[(.+)\]\]$/);
  if (!m) return { role, name: v };
  const [target, alias] = m[1].split("|");
  const path = notePathOf(target);
  return { role, name: (alias ?? target.split("/").pop() ?? target).trim(), ...(path ? { path } : {}) };
}
function creditsFromProps(kind: "book" | "movie", props: Record<string, string | string[]>, main: string): MediaCredit[] {
  const mainRole: MediaCreditRole = kind === "book" ? "author" : "director";
  const out: MediaCredit[] = main.split(/\s*[,،;]\s*/).filter(Boolean).map((name) => ({ role: mainRole, name }));
  for (const [role, key] of CREDIT_KEYS[kind]) for (const v of list(props[key])) { const c = creditFrom(role, v); if (c) out.push(c); }
  return out;
}
/** Keep note links the shelf knew for names the note lists as plain text. */
const keepPaths = (next: MediaCredit[], old: MediaCredit[]) =>
  next.map((c) => (c.path ? c : { ...c, ...(old.find((o) => o.role === c.role && o.name === c.name && o.path) ? { path: old.find((o) => o.role === c.role && o.name === c.name)!.path } : {}) }));

/** "[[Biography]]" or "[[People/Ana|Ana]]" -> "Biography" / "Ana". */
const linkText = (v: string) => { const x = v.trim().replace(/^["']|["']$/g, "").trim(); const m = x.match(/^\[\[(.+)\]\]$/); return m ? (m[1].split("|")[1] ?? m[1].split("|")[0].split("/").pop() ?? m[1]).trim() : x; };
/** A person link from another vault ("[[Ana]]") points at the People note with that name when there is one. */
function personLink(raw: string): string {
  const m = raw.trim().replace(/^["']|["']$/g, "").match(/^\[\[([^|\]]+)(\|[^\]]*)?\]\]$/);
  if (!m || m[1].includes("/")) return raw;
  const hit = markdownPaths().find((p) => isPersonPath(p) && p.split("/").pop()!.replace(/\.md$/i, "").toLowerCase() === m[1].trim().toLowerCase());
  return hit ? `[[${hit.replace(/\.md$/i, "")}${m[2] ?? `|${m[1].trim()}`}]]` : raw;
}

/**
 * Field names other film and book note layouts use (Obsidian movie databases,
 * Dataview templates...), read as the shelf's own names when those are missing:
 * release_date -> year, actors -> cast, genres -> genre, poster -> cover,
 * duration_minutes -> runtime_min, watched: true -> status... Lists of
 * "[[links]]" become names.
 */
export function withAliases(kind: MediaKind, raw: Record<string, string | string[]>): Record<string, string | string[]> {
  const p: Record<string, string | string[]> = { ...raw };
  const has = (k: string) => p[k] !== undefined && str(p[k]) !== "";
  const take = (to: string, from: string[], map: (v: string | string[]) => string | string[] = (v) => v) => {
    if (has(to)) return;
    const k = from.find(has);
    if (k) p[to] = map(p[k]);
  };
  const names = (v: string | string[]) => list(v).map(linkText).join(", ");
  const people = (v: string | string[]) => list(v).map(personLink);
  const year = (v: string | string[]) => str(v).match(/\d{4}/)?.[0] ?? "";
  const digits = (v: string | string[]) => str(v).match(/\d+/)?.[0] ?? "";
  take("title", ["name"]);
  take("genre", ["genres", "category", "categories"], names);
  if (has("genre")) p.genre = names(p.genre);
  take("cover", ["poster", "image", "cover_url", "coverUrl", "thumbnail", "banner"], (v) => str(v));
  take("link", ["url", "imdb", "imdb_url", "goodreads"], (v) => str(v));
  // A yes/no "watched" or "read" is the status, never a date.
  const flag = (k: string) => (/^(true|yes|false|no)$/i.test(str(p[k])) ? /^(true|yes)$/i.test(str(p[k])) : null);
  if (kind === "movie") {
    take("year", ["release_date", "release_year", "production_year", "released", "date"], year);
    take("runtime_min", ["duration_minutes", "runtime", "duration", "length"], digits);
    take("cast", ["actors", "stars", "starring", "actor"], people);
    take("writers", ["writer", "screenwriter", "screenplay"], people);
    take("platform", ["network", "channel", "service"], (v) => str(v));
    if (has("director")) p.director = names(p.director);
    if (has("cast")) p.cast = people(p.cast);
    if (has("writers")) p.writers = people(p.writers);
    if (["tv", "show", "tv series", "tvseries", "series"].includes(str(p.type).toLowerCase())) p.type = "series";
    const w = flag("watched");
    if (w !== null) { delete p.watched; if (!has("status")) p.status = w ? "watched" : "watchlist"; }
  } else {
    take("author", ["authors", "writer", "by"], names);
    if (has("author")) p.author = names(p.author);
    take("pages", ["page_count", "pagecount", "total_pages", "length"], digits);
    take("translator", ["translators"], people);
    take("publisher", ["publishers"], people);
    take("started", ["start_date", "date_started"], (v) => str(v));
    take("finished", ["end_date", "date_finished", "date_read"], (v) => str(v));
    const r = flag("read");
    if (r !== null && !has("status")) p.status = r ? "finished" : "to-read";
  }
  return p;
}

const BOOK_STATUS: BookReadStatus[] = ["to-read", "reading", "finished"];
const MOVIE_STATUS: CinemaWatchStatus[] = ["watchlist", "watching", "watched"];

function bookFromNote(path: string, text: string, known?: Record<string, string | string[]>): BookEntry {
  const { body } = parseFrontmatter(text);
  const props = withAliases("book", known ?? propsOf(text) ?? {});
  const progress = str(props.progress).match(/(\d+)\s*\/\s*(\d+)/);
  const status = str(props.status) as BookReadStatus;
  const now = Date.now();
  return {
    id: uid(), title: str(props.title) || titleOf(path, body), author: str(props.author).replace(/^Unknown$/, ""),
    credits: creditsFromProps("book", props, str(props.author).replace(/^Unknown$/, "")),
    status: BOOK_STATUS.includes(status) ? status : "to-read",
    currentPage: num(props.page, progress ? Number(progress[1]) : 0), totalPages: num(props.pages, progress ? Number(progress[2]) : 0),
    genre: str(props.genre), rating: Math.max(0, Math.min(5, Math.round(num(props.rating)))), score: num(props.score) || undefined,
    format: (["paper", "ebook", "audio"] as const).find((f) => f === str(props.format)),
    cover: opt(str(props.cover)), startedDate: opt(str(props.started)), finishedDate: opt(str(props.finished)),
    recommendedBy: notePathOf(str(props.recommended_by)), link: opt(str(props.link)), tags: list(props.tags).filter((x) => x !== "books" && x !== "reading"),
    highlights: parseQuotes(readSection(body, QUOTE_HEADS.book) ?? "").map((q, i) => ({ id: `${uid()}${i}`, ...q })),
    notes: readSection(body, NOTE_HEADS.book) ?? "", linkedNotePath: path, createdAt: now, updatedAt: now,
  };
}

function movieFromNote(path: string, text: string, known?: Record<string, string | string[]>): CinemaEntry {
  const { body } = parseFrontmatter(text);
  const props = withAliases("movie", known ?? propsOf(text) ?? {});
  const status = str(props.status) as CinemaWatchStatus;
  const now = Date.now();
  return {
    id: uid(), title: str(props.title) || titleOf(path, body), mediaType: str(props.type) === "series" ? "series" : "movie",
    status: MOVIE_STATUS.includes(status) ? status : "watchlist",
    director: str(props.director).replace(/^Unknown$/, ""), year: str(props.year), yearEnd: opt(str(props.year_end)), genre: str(props.genre),
    credits: creditsFromProps("movie", props, str(props.director).replace(/^Unknown$/, "")),
    runtimeMin: num(props.runtime_min), episodesWatched: num(props.episodes), episodesTotal: num(props.episodes_total), seasons: seasonsOf(props.seasons, num(props.episodes_total)),
    rating: Math.max(0, Math.min(5, Math.round(num(props.rating)))), score: num(props.score) || undefined,
    cover: opt(str(props.cover)), watchedDate: opt(str(props.watched)), platform: opt(str(props.platform)),
    recommendedBy: notePathOf(str(props.recommended_by)), link: opt(str(props.link)), tags: list(props.tags).filter((x) => x !== "cinema" && x !== "movie" && x !== "series"),
    favoriteQuotes: parseQuotes(readSection(body, QUOTE_HEADS.movie) ?? "").map((q) => q.quote),
    notes: readSection(body, NOTE_HEADS.movie) ?? "", linkedNotePath: path, createdAt: now, updatedAt: now,
  };
}

/** "10, 8, 8" -> [10, 8, 8], kept only when it adds up to the episode total. */
function seasonsOf(v: string | string[] | undefined, total: number): number[] | undefined {
  const xs = list(v).map((x) => Math.round(Number(x))).filter((x) => Number.isFinite(x) && x > 0);
  return xs.length && (!total || xs.reduce((n, x) => n + x, 0) === total) ? xs : undefined;
}

/** The frontmatter fields the shelf owns for one entry ("" removes a field). */
function fieldsOf(kind: MediaKind, e: BookEntry | CinemaEntry): Record<string, string | string[]> {
  const cs = creditsOf(e);
  const credits = Object.fromEntries(CREDIT_KEYS[kind].map(([role, key]) => [key, cs.filter((c) => c.role === role).map(creditValue)]));
  const dates = viewsOf(e).map((v) => v.date).filter((d): d is string => !!d);
  const first = (e.needs ?? []).map((id) => findMediaEntry(id)?.e).filter((x) => !!x).map((x) => (x!.linkedNotePath ? `"[[${x!.linkedNotePath.replace(/\.md$/i, "")}]]"` : x!.title.replace(/[,\[\]"]/g, " ")));
  const common = {
    ...credits, times: timesOf(e) > 1 ? String(timesOf(e)) : "", dates: dates.length > 1 ? dates : "", again: e.again ? "true" : "", first,
    title: e.title, genre: e.genre, rating: String(e.rating), score: e.score ? String(e.score) : "",
    cover: e.cover ?? "", recommended_by: e.recommendedBy ? `"[[${e.recommendedBy.replace(/\.md$/i, "")}]]"` : "", link: e.link ?? "",
  };
  if (kind === "book") {
    const b = e as BookEntry;
    return { type: "book", ...common, author: b.author, status: b.status, page: String(b.currentPage), pages: String(b.totalPages),
      started: b.startedDate ?? "", finished: b.finishedDate ?? "", format: b.format ?? "", tags: ["books", ...(b.tags ?? [])] };
  }
  const m = e as CinemaEntry;
  return { type: m.mediaType, ...common, director: m.director, year: m.year, year_end: m.mediaType === "series" ? m.yearEnd ?? "" : "", status: m.status, runtime_min: m.runtimeMin ? String(m.runtimeMin) : "",
    episodes: m.mediaType === "series" ? String(m.episodesWatched) : "", episodes_total: m.mediaType === "series" ? String(m.episodesTotal) : "",
    seasons: m.mediaType === "series" && m.seasons && m.seasons.length > 1 ? m.seasons.map(String) : "",
    watched: m.watchedDate ?? "", platform: m.platform ?? "", tags: ["cinema", m.mediaType, ...(m.tags ?? [])] };
}


// The notes and quotes live in the note body, under these headings. The first
// name is the one written for new sections; the rest are also read.
const NOTE_HEADS = { book: ["Core Synthesis & Summary", "Summary", "Notes"], movie: ["Takeaways & Review", "Review", "Notes"] };
const QUOTE_HEADS = { book: ["Highlights & Quotes", "Highlights", "Quotes"], movie: ["Favorite Quotes & Scenes", "Favourite quotes", "Quotes"] };
// Placeholder text from a fresh note counts as empty.
const PLACEHOLDERS = [
  "Summarize the central thesis, actionable ideas, and chapter takeaways.",
  "Write your spoiler-free reflections, cinematography notes, and key themes here.",
  "> Capture your favorite passages and vocabulary highlights here.",
  '> "Add memorable dialogue or scene quote here..."',
];

/** Line range [from, to) of the body under the first matching "## " heading. */
function sectionRange(lines: string[], heads: string[]): [number, number] | null {
  const want = heads.map((h) => h.toLowerCase());
  const at = lines.findIndex((l) => /^##\s+/.test(l) && want.includes(l.replace(/^##\s+/, "").trim().toLowerCase()));
  if (at < 0) return null;
  let end = at + 1;
  while (end < lines.length && !/^#{1,2}\s+/.test(lines[end])) end++;
  return [at + 1, end];
}
function readSection(body: string, heads: string[]): string | null {
  const lines = body.split("\n");
  const r = sectionRange(lines, heads);
  if (!r) return null;
  const text = lines.slice(r[0], r[1]).join("\n").trim();
  return PLACEHOLDERS.includes(text) ? "" : text;
}
function writeSection(body: string, heads: string[], text: string): string {
  const lines = body.split("\n");
  const r = sectionRange(lines, heads);
  const block = text ? ["", text, ""] : [""];
  if (r) { lines.splice(r[0], r[1] - r[0], ...block); return lines.join("\n"); }
  if (!text) return body;
  return `${body.replace(/\s*$/, "")}\n\n## ${heads[0]}\n\n${text}\n`;
}

function quotesText(kind: MediaKind, e: BookEntry | CinemaEntry): string {
  if (kind === "movie") return (e as CinemaEntry).favoriteQuotes.map((q) => `> ${q}`).join("\n\n");
  return (e as BookEntry).highlights.map((h) => `> ${h.quote.replace(/\n/g, "\n> ")}${h.page ? `\n> — *p. ${h.page}*` : ""}${h.note ? `\n\n- Note: ${h.note}` : ""}`).join("\n\n");
}
/** Quote blocks: "> " lines, an optional "> — *p. N*" line and "- Note:" lines after. */
function parseQuotes(text: string): { quote: string; page?: number; note?: string }[] {
  type Cur = { lines: string[]; page?: number; note?: string; gap?: boolean };
  const out: { quote: string; page?: number; note?: string }[] = [];
  let cur: Cur | null = null;
  const flush = () => { if (cur && cur.lines.length) out.push({ quote: cur.lines.join("\n").trim(), page: cur.page, note: cur.note }); cur = null; };
  for (const raw of text.split("\n")) {
    const l = raw.trim();
    if (l.startsWith(">")) {
      const v = l.replace(/^>\s?/, "");
      const pg = v.match(/^[—-]\s*\*?p\.\s*(\d+)\*?$/);
      if (cur && pg && !cur.gap) { cur.page = Number(pg[1]); continue; }
      if (cur && (cur.gap || cur.note !== undefined)) flush();
      const c: Cur = cur ?? { lines: [] };
      c.lines.push(v.replace(/^"(.*)"$/, "$1"));
      cur = c;
    } else if (/^-\s*Note:\s*/i.test(l) && cur) {
      (cur as Cur).note = l.replace(/^-\s*Note:\s*/i, "");
    } else if (l === "") {
      if (cur) (cur as Cur).gap = true;
    } else {
      flush();
    }
  }
  flush();
  return out.filter((q) => q.quote);
}

const pendingWrites = new Map<string, ReturnType<typeof setTimeout>>();

/** Write the shelf's fields into the entry's note (keeps everything else in the note). */
export function syncEntryToNote(kind: MediaKind, entry: BookEntry | CinemaEntry): void {
  const path = entry.linkedNotePath;
  if (!path || !markdownPaths().includes(path)) return;
  clearTimeout(pendingWrites.get(path));
  pendingWrites.set(path, setTimeout(async () => {
    pendingWrites.delete(path);
    await ensureLoaded(path);
    const text = contents[path] ?? "";
    const { body } = parseFrontmatter(text);
    // Only the shelf's own fields are rewritten; the note's other properties keep their lines.
    const next: Record<string, string | string[]> = { ...parseFrontmatter(text).props };
    for (const [k, v] of Object.entries(fieldsOf(kind, entry))) {
      if (v === "" || (Array.isArray(v) && !v.length)) delete next[k];
      else next[k] = v;
    }
    let nextBody = writeSection(body, NOTE_HEADS[kind], entry.notes.trim());
    nextBody = writeSection(nextBody, QUOTE_HEADS[kind], quotesText(kind, entry));
    const out = buildFrontmatter(next, nextBody.startsWith("\n") ? nextBody : `\n${nextBody}`, text);
    if (out !== text) setContent(path, out);
  }, 500));
}

// Entries just updated from their note: their next change must not be written back.
const fromNote = new Set<string>();

/** The note's frontmatter as fields (inline and "- item" lists), or null when the note has none at its top. */
function propsOf(text: string): Record<string, string | string[]> | null {
  if (!/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.test(text)) return null;
  const out: Record<string, string | string[]> = {};
  for (const p of parseProps(text)) out[p.key] = p.value;
  return out;
}

// Shelf field -> frontmatter key. A field is copied from the note only when the
// note has that key with a value: a missing, empty or unreadable field never
// clears what the shelf knows (watched episodes, people, cover...).
const BOOK_KEYS: [keyof BookEntry, string[]][] = [
  ["title", ["title"]], ["author", ["author"]], ["status", ["status"]], ["currentPage", ["page", "progress"]], ["totalPages", ["pages", "progress"]],
  ["genre", ["genre"]], ["rating", ["rating"]], ["score", ["score"]], ["format", ["format"]], ["cover", ["cover"]], ["startedDate", ["started"]],
  ["finishedDate", ["finished"]], ["recommendedBy", ["recommended_by"]], ["link", ["link"]], ["tags", ["tags"]],
];
const MOVIE_KEYS: [keyof CinemaEntry, string[]][] = [
  ["title", ["title"]], ["mediaType", ["type"]], ["status", ["status"]], ["director", ["director"]], ["year", ["year"]], ["yearEnd", ["year_end"]],
  ["genre", ["genre"]], ["runtimeMin", ["runtime_min"]], ["episodesWatched", ["episodes"]], ["episodesTotal", ["episodes_total"]], ["seasons", ["seasons"]],
  ["rating", ["rating"]], ["score", ["score"]], ["cover", ["cover"]], ["watchedDate", ["watched"]], ["platform", ["platform"]],
  ["recommendedBy", ["recommended_by"]], ["link", ["link"]], ["tags", ["tags"]],
];
const CREDIT_ROLE_KEYS: Record<MediaKind, [MediaCreditRole, string][]> = {
  book: [["author", "author"], ...CREDIT_KEYS.book],
  movie: [["director", "director"], ...CREDIT_KEYS.movie],
};

/**
 * Copy onto `e` what the note says, field by field. Only fields the note
 * really has are taken; anything else on the shelf stays as it is. Returns
 * false when the note has no frontmatter at its top (nothing is touched then,
 * except the notes and quotes sections).
 */
function mergeNoteFields(kind: MediaKind, e: BookEntry | CinemaEntry, path: string, text: string): boolean {
  const own = propsOf(text);
  const props = own ? withAliases(kind, own) : null;
  const body = parseFrontmatter(text).body;
  const notesSec = readSection(props ? body : text, NOTE_HEADS[kind]);
  const quotesSec = readSection(props ? body : text, QUOTE_HEADS[kind]);
  if (notesSec !== null) e.notes = notesSec;
  if (quotesSec !== null) {
    if (kind === "book") {
      const old = (e as BookEntry).highlights;
      (e as BookEntry).highlights = parseQuotes(quotesSec).map((q, i) => ({ id: old.find((h) => h.quote === q.quote)?.id ?? `${uid()}${i}`, ...q }));
    } else (e as CinemaEntry).favoriteQuotes = parseQuotes(quotesSec).map((q) => q.quote);
  }
  if (!props) return false;
  const has = (k: string) => props[k] !== undefined && str(props[k]) !== "";
  const n: Record<string, unknown> = kind === "book" ? { ...bookFromNote(path, text, props) } : { ...movieFromNote(path, text, props) };
  const target = e as unknown as Record<string, unknown>;
  for (const [field, keys] of kind === "book" ? BOOK_KEYS : MOVIE_KEYS) {
    if (!keys.some(has)) continue;
    const v = n[field as string];
    if (v === undefined || (typeof v === "string" && !v)) continue;
    // A number the note does not really hold (text, quotes) never becomes 0 on the shelf.
    if (typeof v === "number" && !keys.some((k) => /\d/.test(str(props[k])))) continue;
    if (field === "mediaType" && !["movie", "series"].includes(str(props.type))) continue;
    if (field === "status" && !(kind === "book" ? BOOK_STATUS : MOVIE_STATUS).includes(str(props.status) as never)) continue;
    target[field as string] = v;
  }
  if (kind === "movie") {
    const mv = e as CinemaEntry;
    // Seasons that no longer add up to the episode total are dropped, never the episode count.
    if (mv.seasons && mv.seasons.reduce((a, x) => a + x, 0) !== mv.episodesTotal) mv.seasons = undefined;
    if (mv.mediaType === "series" && mv.episodesWatched > mv.episodesTotal && mv.episodesTotal > 0) mv.episodesWatched = mv.episodesTotal;
  }
  // People: only the roles the note lists are read from it; the other roles keep their names and links.
  const roles = CREDIT_ROLE_KEYS[kind].filter(([, key]) => has(key));
  if (roles.length) {
    const fromNote = (n.credits as MediaCredit[] | undefined) ?? [];
    const old = creditsOf(e);
    const listed = new Set(roles.map(([r]) => r));
    const next = [...old.filter((c) => !listed.has(c.role)), ...keepPaths(fromNote.filter((c) => listed.has(c.role)), old)];
    const order = CREDIT_ROLE_KEYS[kind].map(([r]) => r);
    e.credits = next.sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
  }
  if (props.again !== undefined) { if (/^(true|yes)$/i.test(str(props.again))) e.again = true; else delete e.again; }
  // Dates written in the note are the times it was finished; what the shelf knows about each stays.
  const dates = list(props.dates).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  if (dates.length && dates.join() !== viewsOf(e).map((v) => v.date).filter(Boolean).join()) {
    const known = viewsOf(e);
    Object.assign(e, withViews({ ...e }, [...known.filter((v) => !v.date), ...dates.map((date) => known.find((v) => v.date === date) ?? { date })]));
  }
  return true;
}

/** Read a linked note and copy what changed in it onto its shelf entry. */
function pullFromNote(path: string): void {
  const text = contents[path];
  if (text === undefined) return;
  media.update((m) => {
    const b = m.books.find((x) => x.linkedNotePath === path);
    const mv = b ? undefined : m.movies.find((x) => x.linkedNotePath === path);
    const e = b ?? mv;
    if (!e) return;
    const kind: MediaKind = b ? "book" : "movie";
    const before = JSON.stringify([fieldsOf(kind, e), e.notes, quotesText(kind, e)]);
    const was = { ...e };
    mergeNoteFields(kind, e, path, text);
    if (was.status !== e.status) {
      const next = trackViews(was, { ...e }, new Date().toISOString().slice(0, 10));
      Object.assign(e, next);
      if (!next.again) delete e.again;
      if (!next.repeating) delete e.repeating;
    }
    if (JSON.stringify([fieldsOf(kind, e), e.notes, quotesText(kind, e)]) !== before) {
      e.updatedAt = Date.now();
      fromNote.add(`${kind}:${e.id}`);
    }
  });
}

let scanning = false;
/** Add every note in the book and film folders that is not on the shelf yet. */
export async function scanMediaFolders(): Promise<void> {
  if (scanning || !vault() || !media.ready()) return;
  scanning = true;
  try {
    const linked = new Set([...media.state.books, ...media.state.movies].map((e) => e.linkedNotePath).filter(Boolean) as string[]);
    // Notes of titles taken off the shelf stay off it (sync may bring the note back).
    for (const d of deletedOf(media.state)) if (d.path) linked.add(d.path);
    const books = mediaFolder("book"), movies = mediaFolder("movie");
    const fresh = markdownPaths().filter((p) => !linked.has(p) && (inFolder(p, books) || inFolder(p, movies)) && !parseConflictPath(p));
    if (!fresh.length) return;
    const newBooks: BookEntry[] = [], newMovies: CinemaEntry[] = [];
    for (const p of fresh) {
      const text = contents[p] ?? (await backend.read(p).catch(() => ""));
      const type = str(parseFrontmatter(text).props.type);
      const asMovie = inFolder(p, movies) && !(type === "book");
      if (asMovie || type === "movie" || type === "series") newMovies.push(movieFromNote(p, text));
      else newBooks.push(bookFromNote(p, text));
    }
    media.update((m) => {
      const have = new Set([...m.books, ...m.movies].map((e) => e.linkedNotePath));
      m.books.push(...newBooks.filter((e) => !have.has(e.linkedNotePath)));
      m.movies.push(...newMovies.filter((e) => !have.has(e.linkedNotePath)));
    });
  } finally {
    scanning = false;
  }
}

/** Join titles that stand on the shelf twice (two notes, two devices, typed again); nothing either one holds is lost. */
export function joinSameTitles(): void {
  if (!media.ready() || !hasTwins(media.state)) return;
  let names: string[] = [];
  media.update((m) => { names = joinTwins(m); });
  if (names.length) toast(t("media-joined", { name: [...new Set(names)].slice(0, 3).join("، ") }));
}

/** Drop titles another device took off the shelf (when its copy was merged in by an older sync). */
function dropDeletedEntries(): void {
  const gone = new Set(deletedOf(media.state).map((d) => d.id));
  if (!gone.size || ![...media.state.books, ...media.state.movies].some((e) => gone.has(e.id))) return;
  media.update((m) => {
    m.books = m.books.filter((e) => !gone.has(e.id));
    m.movies = m.movies.filter((e) => !gone.has(e.id));
  });
}

/**
 * Bring film or book notes from elsewhere (a file, or a whole folder from
 * another vault) onto the shelf: each Markdown file is copied, as it is, into
 * the films or books folder and read from its frontmatter (other layouts'
 * field names too, see withAliases). Files whose name is taken there are left
 * out. Returns how many were added and left out.
 */
export async function importMediaNotes(files: File[], kind: MediaKind): Promise<{ added: number; skipped: number }> {
  let added = 0, skipped = 0;
  const md = files.filter((f) => /\.md$/i.test(f.name));
  skipped += files.length - md.length;
  const paths: string[] = [];
  for (const f of md) {
    const text = await f.text().catch(() => null);
    if (text === null) { skipped++; continue; }
    const type = str(propsOf(text)?.type).toLowerCase();
    const k: MediaKind = type === "book" ? "book" : ["movie", "series", "tv", "show", "film"].includes(type) ? "movie" : kind;
    // Keep the subfolders the files had inside the picked folder.
    const rel = ((f as File & { webkitRelativePath?: string }).webkitRelativePath ?? "").split("/").slice(1, -1).filter((x) => x && !x.startsWith("."));
    const folder = [mediaFolder(k), ...rel].join("/");
    const name = f.name.replace(/\.md$/i, "");
    const path = `${folder}/${name}.md`;
    if (markdownPaths().includes(path)) { skipped++; continue; }
    const made = await createNote(name, folder, text, false);
    if (!made) { skipped++; continue; }
    paths.push(made);
    added++;
  }
  if (paths.length) {
    // An imported note is wanted on the shelf, even where a removed title's note was.
    forgetDeletions(paths);
    const set = new Set(paths);
    if (deletedOf(media.state).some((d) => d.path && set.has(d.path))) media.update((m) => { m.deletedItems = (m.deletedItems ?? []).filter((d) => !d.path || !set.has(d.path)); });
    while (scanning) await new Promise((r) => setTimeout(r, 100));
    await scanMediaFolders();
    joinSameTitles();
  }
  return { added, skipped };
}

/** Follow notes that were renamed or moved, so entries keep their note. */
function dropMissingLinks(): void {
  const paths = new Set(markdownPaths());
  if (!paths.size) return;
  const stale = [...media.state.books, ...media.state.movies].some((e) => e.linkedNotePath && !paths.has(e.linkedNotePath));
  if (!stale) return;
  media.update((m) => {
    for (const e of [...m.books, ...m.movies]) if (e.linkedNotePath && !paths.has(e.linkedNotePath)) e.linkedNotePath = undefined;
  });
}

createRoot(() => {
  // Write any changed entry back to its note, whatever changed it (shelf, cover, best list...).
  let seen = new Map<string, string>();
  createEffect(on(() => (media.ready() ? JSON.stringify([media.state.books, media.state.movies]) : ""), (json, prevJson) => {
    if (!json) { seen = new Map(); return; }
    const books = media.state.books, movies = media.state.movies;
    const next = new Map<string, string>();
    const visit = (kind: MediaKind, e: BookEntry | CinemaEntry) => {
      const key = `${kind}:${e.id}`;
      const sig = JSON.stringify([fieldsOf(kind, e), e.notes, quotesText(kind, e)]);
      next.set(key, sig);
      const changed = prevJson && seen.has(key) && seen.get(key) !== sig;
      if (fromNote.delete(key)) return;
      if (changed) syncEntryToNote(kind, e);
    };
    books.forEach((e) => visit("book", e));
    movies.forEach((e) => visit("movie", e));
    seen = next;
  }));

  let timer: ReturnType<typeof setTimeout> | undefined;
  createEffect(on(
    () => [vault()?.root, tree.notes.length, media.ready(), media.state.books.length, media.state.movies.length, pref("mediaBooksFolder"), pref("mediaMoviesFolder")],
    () => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (!media.ready()) return; if (!tree.notes.length) joinSameTitles(); else { dropDeletedEntries(); dropMissingLinks(); void scanMediaFolders().then(joinSameTitles); } }, 300);
    },
  ));

  // A linked note changed (typed in the editor or edited outside the app): copy it to the shelf.
  const pullTimers = new Map<string, ReturnType<typeof setTimeout>>();
  let lastText = new Map<string, string>();
  createEffect(() => {
    if (!media.ready()) return;
    const paths = [...media.state.books, ...media.state.movies].map((e) => e.linkedNotePath).filter(Boolean) as string[];
    const now = new Map<string, string>();
    for (const p of paths) {
      const text = contents[p];
      if (text === undefined) continue;
      now.set(p, text);
      const prev = lastText.get(p);
      if (prev !== undefined && prev !== text && !pendingWrites.has(p)) {
        clearTimeout(pullTimers.get(p));
        pullTimers.set(p, setTimeout(() => { pullTimers.delete(p); pullFromNote(p); }, 600));
      }
    }
    lastText = now;
  });
});

// A book or film note went to the trash: offer to take it off the shelf too.
onTrashed(async (gone) => {
  if (!media.ready()) return;
  const hit = [...media.state.books, ...media.state.movies].filter((e) => e.linkedNotePath && gone(e.linkedNotePath));
  if (!hit.length) return;
  const names = hit.map((e) => e.title).join("، ");
  const yes = await askConfirm(t("media-delete-also-title"), t("media-delete-also-body", { name: names }), t("action-delete"));
  const ids = new Set(hit.map((e) => e.id));
  // Note and title both deleted on purpose: the note must not come back from the cloud either.
  if (yes) markDeletedOnPurpose(hit.map((e) => e.linkedNotePath!));
  media.update((m) => {
    if (yes) { for (const id of ids) removeEntry(m, id); return; }
    for (const e of [...m.books, ...m.movies]) if (ids.has(e.id)) e.linkedNotePath = undefined;
  });
});

export const __test = { parseQuotes, readSection, writeSection, quotesText, mergeNoteFields, fieldsOf };
