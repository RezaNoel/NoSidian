// One entry per work: finds titles that are on the shelf twice (typed twice,
// read from two notes, or added on two devices) and joins them without losing
// anything either of them holds.
import { creditsOf, genresOf, joinGenres, removeEntry } from './mediaLibrary';
import { sortViews } from './mediaOrder';
import type { BookEntry, CinemaEntry, MediaLibraryState } from './types';

type Entry = BookEntry | CinemaEntry;
/** Every field either kind has, to fill one from the other. */
type Any = Omit<BookEntry, 'status'> & Omit<CinemaEntry, 'status'> & { status: string };
type Facts = Pick<Entry, 'title'> & Partial<Any>;

const isBook = (e: Facts) => 'author' in e;

/** A title without the things people write differently: case, accents, punctuation, Arabic letter forms, "(2010)" and conflict copies. */
export function titleKey(title: string): string {
  return title
    .replace(/\s*\(conflict [^)]*\)/gi, '')
    .replace(/\s*[([](?:1[89]|20|1[34])\d{2}[)\]]\s*$/, '')
    .normalize('NFKD').replace(/[\u0300-\u036f\u064b-\u065f]/g, '')
    .toLowerCase()
    .replace(/ي|ى/g, 'ی').replace(/ك/g, 'ک').replace(/ة/g, 'ه').replace(/[أإآ]/g, 'ا')
    .replace(/&/g, ' and ')
    .replace(/[\u200c\u200f\u200e]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const makers = (e: Facts) => {
  const role = isBook(e) ? 'author' : 'director';
  const list = creditsOf(e as unknown as Entry).filter((c) => c.role === role).map((c) => titleKey(c.name)).filter(Boolean);
  return new Set(list);
};
const yearOf = (e: Facts) => (isBook(e) ? '' : (e.year ?? '').match(/\d{4}/)?.[0] ?? '');
/** Nothing but a title: no year, no maker, nothing written about it. */
const bare = (e: Facts) => !yearOf(e) && !makers(e).size && !(e.notes ?? '').trim() && !e.rating && !e.score && !e.link;

/** Are these two the same work? "maybe" is for the person to decide. */
export function sameWork(a: Facts, b: Facts): 'same' | 'maybe' | null {
  if (isBook(a) !== isBook(b)) return null;
  if (a.linkedNotePath && a.linkedNotePath === b.linkedNotePath) return 'same';
  if (!isBook(a) && a.mediaType !== b.mediaType) return null;
  const key = titleKey(a.title);
  if (!key || key !== titleKey(b.title)) return null;
  const ya = yearOf(a), yb = yearOf(b);
  if (ya && yb && ya !== yb) return null;
  const ma = makers(a), mb = makers(b);
  const shared = [...ma].some((x) => mb.has(x));
  if (shared || bare(a) || bare(b)) return 'same';
  if (ma.size && mb.size) return ya && ya === yb ? 'maybe' : null;
  return ya && ya === yb ? 'same' : 'maybe';
}

const RANK: Record<string, number> = { watchlist: 0, 'to-read': 0, watching: 1, reading: 1, watched: 2, finished: 2 };
const empty = (v: unknown) => v === undefined || v === null || v === '' || v === 0 || (Array.isArray(v) && !v.length);
const joined = <T,>(a: T[] | undefined, b: T[] | undefined, key: (x: T) => string): T[] => {
  const seen = new Set<string>();
  return [...(a ?? []), ...(b ?? [])].filter((x) => { const k = key(x); if (seen.has(k)) return false; seen.add(k); return true; });
};

/** Everything both entries know, on `keep`: its own values win, gaps are filled, lists are put together. */
export function mergeEntries<T extends Entry>(keep: T, other: T, now = Date.now()): T {
  const out = { ...other, ...keep } as Record<string, unknown>;
  for (const [k, v] of Object.entries(other)) if (empty((keep as unknown as Record<string, unknown>)[k]) && !empty(v)) out[k] = v;
  const e = out as unknown as Any;
  const a = keep as unknown as Any, b = other as unknown as Any;
  // The one that got further says where the person is.
  const far = RANK[b.status] > RANK[a.status] || (b.status === a.status && ((b.currentPage ?? 0) > (a.currentPage ?? 0) || (b.episodesWatched ?? 0) > (a.episodesWatched ?? 0))) ? b : a;
  e.status = far.status;
  if ('author' in keep) {
    e.totalPages = Math.max(a.totalPages || 0, b.totalPages || 0);
    e.currentPage = Math.min(e.totalPages || far.currentPage, far.currentPage);
    e.highlights = joined(a.highlights, b.highlights, (h) => h.quote.trim());
    e.chapters = joined(a.chapters, b.chapters, (c) => titleKey(c.title));
    if (!e.chapters.length) delete e.chapters;
  } else {
    if ((b.episodesTotal || 0) > (a.episodesTotal || 0)) { e.episodesTotal = b.episodesTotal; e.seasons = b.seasons; if (!e.seasons) delete e.seasons; }
    e.episodesWatched = Math.min(e.episodesTotal, far.episodesWatched);
    e.favoriteQuotes = joined(a.favoriteQuotes, b.favoriteQuotes, (q) => q.trim());
    if (a.episodeNotes || b.episodeNotes) e.episodeNotes = { ...b.episodeNotes, ...a.episodeNotes };
  }
  e.genre = joinGenres(genresOf([a.genre, b.genre].filter(Boolean).join(', ')));
  const na = (a.notes ?? '').trim(), nb = (b.notes ?? '').trim();
  e.notes = !nb || na.includes(nb) ? na : !na || nb.includes(na) ? nb : `${na}\n\n${nb}`;
  if (a.credits || b.credits) e.credits = joined(creditsOf(keep), creditsOf(other), (c) => `${c.role} ${titleKey(c.name)}`);
  for (const k of ['tags', 'related', 'needs'] as const) {
    const list = joined<string>(a[k], b[k], (x) => x).filter((x) => x !== keep.id && x !== other.id);
    if (list.length) e[k] = list; else delete e[k];
  }
  const views = sortViews(joined(a.views, b.views, (v) => v.date ?? JSON.stringify(v)));
  if (views.length) e.views = views; else delete e.views;
  e.id = keep.id;
  e.createdAt = Math.min(a.createdAt || now, b.createdAt || now);
  e.updatedAt = now;
  return out as unknown as T;
}

/** Join `dropId` into `keepId`: every list and link that named it now names the kept one. Mutates the library. */
export function joinInto(lib: MediaLibraryState, keepId: string, dropId: string, now = Date.now()): void {
  const list = (lib.books.some((x) => x.id === keepId) ? lib.books : lib.movies) as Entry[];
  const i = list.findIndex((x) => x.id === keepId);
  const other = list.find((x) => x.id === dropId);
  if (i < 0 || !other || keepId === dropId) return;
  const merged = mergeEntries(list[i], other, now);
  const swap = (ids?: string[]) => ids && [...new Set(ids.map((x) => (x === dropId ? keepId : x)))];
  for (const e of [...lib.books, ...lib.movies] as Entry[]) {
    if (e.related?.includes(dropId)) e.related = swap(e.related)!.filter((x) => x !== e.id);
    if (e.needs?.includes(dropId)) e.needs = swap(e.needs)!.filter((x) => x !== e.id);
  }
  for (const c of lib.collections ?? []) if (c.ids.includes(dropId)) c.ids = swap(c.ids)!;
  for (const k of ['bestBooks', 'bestMovies', 'nextBooks', 'nextMovies'] as const) if (lib[k]?.includes(dropId)) lib[k] = swap(lib[k]);
  const samePath = other.linkedNotePath === merged.linkedNotePath;
  list[i] = merged;
  // The tombstone keeps other devices, and the second note, from bringing it back.
  removeEntry(lib, dropId, now);
  const stone = lib.deletedItems?.find((d) => d.id === dropId);
  if (stone && samePath) delete stone.path;
}

/** Every device keeps the same one: the older entry, then the smaller id. */
const older = (a: Entry, b: Entry) => (a.createdAt || 0) - (b.createdAt || 0) || (a.id < b.id ? -1 : 1);
export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function pairs(lib: MediaLibraryState, want: 'same' | 'maybe'): [Entry, Entry][] {
  const not = new Set(lib.notSame ?? []);
  const out: [Entry, Entry][] = [];
  for (const list of [lib.books, lib.movies] as Entry[][]) {
    const by = new Map<string, Entry[]>();
    const add = (k: string, e: Entry) => { const g = by.get(k); if (g) { if (!g.includes(e)) g.push(e); } else by.set(k, [e]); };
    for (const e of list) { add(`t ${titleKey(e.title)}`, e); if (e.linkedNotePath) add(`p ${e.linkedNotePath}`, e); }
    for (const g of by.values()) {
      if (g.length < 2) continue;
      const s = [...g].sort(older);
      for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) {
        if (!not.has(pairKey(s[i].id, s[j].id)) && sameWork(s[i], s[j]) === want) out.push([s[i], s[j]]);
      }
    }
  }
  return out;
}

export const hasTwins = (lib: MediaLibraryState): boolean => pairs(lib, 'same').length > 0;
/** Titles that may be the same work: the person decides. */
export const maybeTwins = (lib: MediaLibraryState): [Entry, Entry][] => pairs(lib, 'maybe');

/** Join every title that is on the shelf twice. Mutates the library; returns the titles joined. */
export function joinTwins(lib: MediaLibraryState, now = Date.now()): string[] {
  const done: string[] = [];
  for (let next = pairs(lib, 'same')[0]; next; next = pairs(lib, 'same')[0]) {
    done.push(next[0].title);
    joinInto(lib, next[0].id, next[1].id, now);
  }
  return done;
}

/** Titles already on the shelf that a new one would repeat. */
export function twinsOf(lib: MediaLibraryState, e: Facts): { entry: Entry; sure: boolean }[] {
  const list = (isBook(e) ? lib.books : lib.movies) as Entry[];
  return list.flatMap((x) => { const r = sameWork(e, x); return r ? [{ entry: x, sure: r === 'same' }] : []; });
}
