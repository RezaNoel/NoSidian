// How many times a title was read or seen, whether it is wanted again, the
// order things are to be read or watched in, and what has to come first.
import type { BookEntry, CinemaEntry, MediaLibraryState, MediaView } from './types';

type Entry = BookEntry | CinemaEntry;
export const isDone = (e: Pick<Entry, 'status'>) => e.status === 'finished' || e.status === 'watched';
const doneDate = (e: Entry) => ('author' in e ? e.finishedDate : e.watchedDate);

/** Oldest first; undated ones first of all. */
export const sortViews = (views: MediaView[]) => [...views].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));

/** Every time it was finished. Titles from before views were kept count from their status. */
export function viewsOf(e: Entry): MediaView[] {
  if (e.views) return e.views;
  if (!isDone(e) && !e.repeats) return [];
  const last: MediaView = doneDate(e) ? { date: doneDate(e) } : {};
  return [...Array.from({ length: e.repeats ?? 0 }, () => ({})), last];
}
export const timesOf = (e: Entry) => viewsOf(e).length;

/** After any change of status: finishing adds a view, taking a finish back the same day removes it. */
export function trackViews<T extends Entry>(prev: Entry | undefined, next: T, today: string): T {
  const was = !!prev && isDone(prev), is = isDone(next);
  if (was === is) return next;
  const views = viewsOf(prev ?? { ...next, status: 'author' in next ? 'to-read' : 'watchlist' } as Entry);
  if (is) {
    const date = doneDate(next) || today;
    const at = views.some((v) => v.date === date) && !next.repeating ? views : sortViews([...views, { date }]);
    const out = { ...next, views: at };
    delete out.again; delete out.repeating;
    return out;
  }
  if (next.repeating) return { ...next, views };
  const last = views[views.length - 1];
  return { ...next, views: last?.date === today ? views.slice(0, -1) : views };
}

/** Start it over: what was finished stays counted. */
export function startAgain<T extends Entry>(e: T, today: string, now = Date.now()): T {
  const out = { ...e, views: viewsOf(e), repeating: true, updatedAt: now } as T;
  delete out.again;
  if ('author' in out) { out.status = 'reading'; out.currentPage = 0; out.startedDate = today; delete out.finishedDate; }
  else { const m = out as CinemaEntry; m.status = 'watching'; m.episodesWatched = 0; delete m.watchedDate; }
  return out;
}

/** Set the views by hand; the last date is also the finished date. */
export function withViews<T extends Entry>(e: T, views: MediaView[], now = Date.now()): T {
  const list = sortViews(views);
  const out = { ...e, views: list, updatedAt: now } as T;
  delete out.repeats;
  const last = list[list.length - 1]?.date;
  if (isDone(out)) {
    if (!list.length) {
      if ('author' in out) { out.status = 'to-read'; out.currentPage = 0; delete out.finishedDate; }
      else { const m = out as CinemaEntry; m.status = 'watchlist'; m.episodesWatched = 0; delete m.watchedDate; }
    } else if ('author' in out) out.finishedDate = last; else (out as CinemaEntry).watchedDate = last;
  }
  return out;
}

// ---------- What comes next ----------

const all = (lib: MediaLibraryState): Entry[] => [...lib.books, ...lib.movies];
const nextKey = (lib: MediaLibraryState, id: string) => (lib.books.some((b) => b.id === id) ? 'nextBooks' : 'nextMovies') as 'nextBooks' | 'nextMovies';

/** The titles to finish first that are still open, deepest first (each one's own come before it). */
export function openNeeds(lib: MediaLibraryState, id: string): Entry[] {
  const by = new Map(all(lib).map((e) => [e.id, e]));
  const out: Entry[] = [], seen = new Set([id]);
  const walk = (x: string) => {
    for (const n of by.get(x)?.needs ?? []) {
      const e = by.get(n);
      if (!e || seen.has(n)) continue;
      seen.add(n);
      walk(n);
      if (!timesOf(e)) out.push(e);
    }
  };
  walk(id);
  return out;
}

/** Would `id` end up waiting for itself if it needed `other`? */
export function makesLoop(lib: MediaLibraryState, id: string, other: string): boolean {
  const by = new Map(all(lib).map((e) => [e.id, e]));
  const seen = new Set<string>();
  const reach = (x: string): boolean => x === id || (!seen.has(x) && (seen.add(x), (by.get(x)?.needs ?? []).some(reach)));
  return reach(other);
}

/** Say that `other` comes before `id`, or take that back. Mutates the library. */
export function toggleNeed(lib: MediaLibraryState, id: string, other: string): boolean {
  const e = all(lib).find((x) => x.id === id);
  if (!e) return false;
  if (e.needs?.includes(other)) { e.needs = e.needs.filter((x) => x !== other); return true; }
  if (makesLoop(lib, id, other)) return false;
  e.needs = [...(e.needs ?? []), other];
  e.updatedAt = Date.now();
  sortNext(lib);
  return true;
}

/** Put a title in the list, with the open ones it needs before it. Mutates; returns the titles added on the way. */
export function addNext(lib: MediaLibraryState, id: string): Entry[] {
  const extra: Entry[] = [];
  for (const e of openNeeds(lib, id)) {
    const k = nextKey(lib, e.id);
    if (!lib[k]?.includes(e.id)) { lib[k] = [...(lib[k] ?? []), e.id]; extra.push(e); }
  }
  const k = nextKey(lib, id);
  if (!lib[k]?.includes(id)) lib[k] = [...(lib[k] ?? []), id];
  sortNext(lib);
  return extra;
}
export function dropNext(lib: MediaLibraryState, id: string): void {
  for (const k of ['nextBooks', 'nextMovies'] as const) if (lib[k]?.includes(id)) lib[k] = lib[k]!.filter((x) => x !== id);
}

/** Keep the person's order, but bring what a title needs in front of it. Mutates the library. */
export function sortNext(lib: MediaLibraryState): void {
  const by = new Map(all(lib).map((e) => [e.id, e]));
  for (const k of ['nextBooks', 'nextMovies'] as const) {
    const ids = lib[k];
    if (!ids || ids.length < 2) continue;
    const inList = new Set(ids), out: string[] = [], seen = new Set<string>();
    const put = (id: string) => {
      if (seen.has(id)) return;
      seen.add(id);
      for (const n of by.get(id)?.needs ?? []) put(n);
      if (inList.has(id)) out.push(id);
    };
    ids.forEach(put);
    if (out.some((x, i) => x !== ids[i])) lib[k] = out;
  }
}

/** Move a title in its list to a new place (its needs stay before it). Mutates the library. */
export function moveNext(lib: MediaLibraryState, id: string, to: number): void {
  const k = nextKey(lib, id);
  const ids = (lib[k] ?? []).filter((x) => x !== id);
  if (ids.length === (lib[k] ?? []).length) return;
  ids.splice(Math.max(0, Math.min(ids.length, to)), 0, id);
  lib[k] = ids;
  sortNext(lib);
}
