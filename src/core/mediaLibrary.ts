import type {
  MediaCollection,
  MediaCredit,
  MediaCreditRole,
  BookEntry,
  BookHighlight,
  BookReadStatus,
  CinemaEntry,
  CinemaWatchStatus,
  MediaDeletedItem,
  MediaLibraryState
} from './types';

export function sanitizeMediaNoteSlug(title: string, fallback = 'Untitled'): string {
  const cleaned = title
    .trim()
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .slice(0, 72);
  return cleaned || fallback;
}

export function computeBookProgressPercent(book: Pick<BookEntry, 'currentPage' | 'totalPages' | 'status'>): number {
  if (book.status === 'finished') return 100;
  const total = Math.max(1, book.totalPages || 0);
  const current = Math.max(0, Math.min(total, book.currentPage || 0));
  return Math.round((current / total) * 100);
}

export function computeSeriesProgressPercent(
  entry: Pick<CinemaEntry, 'episodesWatched' | 'episodesTotal' | 'status' | 'mediaType'>
): number {
  if (entry.status === 'watched') return 100;
  if (entry.mediaType === 'movie') return entry.status === 'watching' ? 50 : 0;
  const total = Math.max(1, entry.episodesTotal || 1);
  const watched = Math.max(0, Math.min(total, entry.episodesWatched || 0));
  return Math.round((watched / total) * 100);
}

export function createDefaultMediaLibrary(now = Date.now()): MediaLibraryState {
  return {
    movies: [
      {
        id: 'mov-inception',
        title: 'Inception',
        mediaType: 'movie',
        status: 'watched',
        director: 'Christopher Nolan',
        year: '2010',
        genre: 'Sci-Fi · Thriller',
        runtimeMin: 148,
        episodesWatched: 1,
        episodesTotal: 1,
        rating: 5,
        watchedDate: '2026-10-12',
        favoriteQuotes: [
          'An idea is like a virus. Resilient. Highly contagious.'
        ],
        notes: 'Layered dream architecture and Hans Zimmer score make every rewatch reveal subtle visual clues.',
        createdAt: now - 86400_000 * 10,
        updatedAt: now - 86400_000 * 3
      },
      {
        id: 'mov-severance',
        title: 'Severance',
        mediaType: 'series',
        status: 'watching',
        director: 'Ben Stiller',
        year: '2022',
        genre: 'Mystery · Sci-Fi',
        runtimeMin: 50,
        episodesWatched: 6,
        episodesTotal: 9,
        rating: 5,
        favoriteQuotes: ['The work is mysterious and important.'],
        notes: 'Brutalist Lumon corridors amplify psychological tension and memory compartmentalization themes.',
        createdAt: now - 86400_000 * 5,
        updatedAt: now - 86400_000
      },
      {
        id: 'mov-past-lives',
        title: 'Past Lives',
        mediaType: 'movie',
        status: 'watchlist',
        director: 'Celine Song',
        year: '2023',
        genre: 'Drama · Romance',
        runtimeMin: 106,
        episodesWatched: 0,
        episodesTotal: 1,
        rating: 0,
        favoriteQuotes: [],
        notes: 'Queued for weekend cinema night — explore "In-Yun" dialogue themes.',
        createdAt: now - 86400_000 * 2,
        updatedAt: now - 86400_000 * 2
      }
    ],
    books: [
      {
        id: 'book-smart-notes',
        title: 'How to Take Smart Notes',
        author: 'Sönke Ahrens',
        status: 'reading',
        currentPage: 112,
        totalPages: 184,
        genre: 'PKM · Methodology',
        rating: 5,
        startedDate: '2026-10-28',
        highlights: [
          {
            id: 'hl-1',
            page: 47,
            quote: 'You should not write down ideas for the sake of collecting; write to think and connect.'
          },
          {
            id: 'hl-2',
            page: 89,
            quote: 'Permanent notes turn passive reading into an active lattice of arguments.'
          }
        ],
        notes: 'Core blueprint behind evergreen atomic notes and bidirectional wikilink synthesis.',
        createdAt: now - 86400_000 * 14,
        updatedAt: now - 86400_000
      },
      {
        id: 'book-dune',
        title: 'Dune',
        author: 'Frank Herbert',
        status: 'finished',
        currentPage: 688,
        totalPages: 688,
        genre: 'Sci-Fi Classic',
        rating: 5,
        startedDate: '2026-08-01',
        finishedDate: '2026-09-14',
        highlights: [
          {
            id: 'hl-3',
            page: 18,
            quote: 'I must not fear. Fear is the mind-killer.'
          }
        ],
        notes: 'Ecology, political statecraft, and prescience themes linked with worldbuilding notes.',
        createdAt: now - 86400_000 * 60,
        updatedAt: now - 86400_000 * 20
      },
      {
        id: 'book-clean-arch',
        title: 'Designing Data-Intensive Applications',
        author: 'Martin Kleppmann',
        status: 'to-read',
        currentPage: 0,
        totalPages: 611,
        genre: 'Software Engineering',
        rating: 0,
        highlights: [],
        notes: 'Planned deep technical read for distributed sync & CRDT patterns.',
        createdAt: now - 86400_000 * 4,
        updatedAt: now - 86400_000 * 4
      }
    ]
  };
}

export function normalizeMediaLibrary(raw?: Partial<MediaLibraryState> | null): MediaLibraryState {
  if (!raw) return createDefaultMediaLibrary();
  const deletedItems = deletedOf(raw);
  const gone = new Set(deletedItems.map((x) => x.id));
  const movies = (Array.isArray(raw.movies) ? raw.movies : []).filter((e) => !gone.has(e.id));
  const books = (Array.isArray(raw.books) ? raw.books : []).filter((e) => !gone.has(e.id));
  const ids = (list: unknown, from: { id: string }[]) =>
    Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string' && from.some((e) => e.id === x)) : [];
  return {
    movies,
    books,
    ...(typeof raw.readingGoal === 'number' ? { readingGoal: raw.readingGoal } : {}),
    bestBooks: ids(raw.bestBooks, books),
    bestMovies: ids(raw.bestMovies, movies),
    collections: Array.isArray(raw.collections)
      ? raw.collections.filter((c) => c && typeof c.id === 'string').map((c) => ({ id: c.id, name: String(c.name ?? ''), ids: ids(c.ids, [...books, ...movies]) }))
      : [],
    nextBooks: ids(raw.nextBooks, books),
    nextMovies: ids(raw.nextMovies, movies),
    ...(Array.isArray(raw.notSame) && raw.notSame.length ? { notSame: raw.notSame.filter((x) => typeof x === 'string') } : {}),
    ...(deletedItems.length ? { deletedItems } : {})
  };
}

/** The valid tombstones of a library. */
export function deletedOf(raw: Partial<MediaLibraryState>): MediaDeletedItem[] {
  return Array.isArray(raw.deletedItems)
    ? raw.deletedItems.filter((x) => x && typeof x.id === 'string' && typeof x.at === 'number')
    : [];
}

export function updateMovieProgress(
  entry: CinemaEntry,
  deltaEpisodes: number,
  now = Date.now()
): CinemaEntry {
  const maxEp = Math.max(1, entry.episodesTotal || 1);
  const nextEp = Math.max(0, Math.min(maxEp, entry.episodesWatched + deltaEpisodes));
  let nextStatus: CinemaWatchStatus = entry.status;
  if (nextEp >= maxEp) nextStatus = 'watched';
  else if (nextEp > 0) nextStatus = 'watching';
  return {
    ...entry,
    episodesWatched: nextEp,
    status: nextStatus,
    updatedAt: now
  };
}

/** Episodes per season. A series without seasons counts as one season. */
export function seasonCounts(entry: Pick<CinemaEntry, 'seasons' | 'episodesTotal' | 'mediaType'>): number[] {
  if (entry.mediaType === 'series' && Array.isArray(entry.seasons) && entry.seasons.length) {
    return entry.seasons.map((n) => Math.max(1, Math.round(Number(n) || 1)));
  }
  return [Math.max(1, entry.episodesTotal || 1)];
}

export interface SeasonPosition {
  /** 1-based season you are in (the one holding your next episode). */
  season: number;
  /** Episodes watched within that season. */
  episode: number;
  /** Episodes in that season. */
  total: number;
  /** Number of seasons. */
  seasons: number;
}

/** Where you are in a series: the season of your next episode and how far into it you are. */
export function seasonPosition(entry: Pick<CinemaEntry, 'seasons' | 'episodesTotal' | 'episodesWatched' | 'mediaType'>): SeasonPosition {
  const counts = seasonCounts(entry);
  let left = Math.max(0, entry.episodesWatched || 0);
  for (let i = 0; i < counts.length; i++) {
    if (left < counts[i]) return { season: i + 1, episode: left, total: counts[i], seasons: counts.length };
    left -= counts[i];
  }
  const last = counts.length - 1;
  return { season: last + 1, episode: counts[last], total: counts[last], seasons: counts.length };
}

/** Episodes watched within one season (1-based). */
export function seasonWatched(entry: Pick<CinemaEntry, 'seasons' | 'episodesTotal' | 'episodesWatched' | 'mediaType'>, season: number): number {
  const counts = seasonCounts(entry);
  const before = counts.slice(0, season - 1).reduce((n, x) => n + x, 0);
  return Math.max(0, Math.min(counts[season - 1] ?? 0, (entry.episodesWatched || 0) - before));
}

/** Set the episodes of each season; the total follows and progress is kept inside it. */
export function withSeasons(entry: CinemaEntry, counts: number[], now = Date.now()): CinemaEntry {
  const clean = counts.map((n) => Math.max(1, Math.min(999, Math.round(Number(n) || 1)))).slice(0, 99);
  if (!clean.length) clean.push(1);
  const total = clean.reduce((n, x) => n + x, 0);
  const watched = Math.min(total, Math.max(0, entry.episodesWatched || 0));
  let status = entry.status;
  if (status === 'watched' && watched < total) status = watched > 0 ? 'watching' : 'watchlist';
  return { ...entry, seasons: clean, episodesTotal: total, episodesWatched: watched, status, updatedAt: now };
}

/** Jump to "watched up to episode N of season S" (episode 0: the season is not started). */
export function setSeasonEpisode(entry: CinemaEntry, season: number, episode: number, now = Date.now()): CinemaEntry {
  const counts = seasonCounts(entry);
  const s = Math.max(1, Math.min(counts.length, Math.round(season)));
  const e = Math.max(0, Math.min(counts[s - 1], Math.round(episode)));
  const target = counts.slice(0, s - 1).reduce((n, x) => n + x, 0) + e;
  const next = updateMovieProgress(entry, target - (entry.episodesWatched || 0), now);
  if (target === 0 && next.status === 'watched') next.status = 'watching';
  return next;
}

/** Link two titles both ways. Mutates the library (use inside an update). */
export function linkEntries(lib: MediaLibraryState, a: string, b: string): void {
  if (a === b) return;
  const all: (CinemaEntry | BookEntry)[] = [...lib.movies, ...lib.books];
  const ea = all.find((x) => x.id === a), eb = all.find((x) => x.id === b);
  if (!ea || !eb) return;
  if (!(ea.related ?? []).includes(b)) ea.related = [...(ea.related ?? []), b];
  if (!(eb.related ?? []).includes(a)) eb.related = [...(eb.related ?? []), a];
}

/** Remove a link on both sides. Mutates the library. */
export function unlinkEntries(lib: MediaLibraryState, a: string, b: string): void {
  for (const e of [...lib.movies, ...lib.books] as (CinemaEntry | BookEntry)[]) {
    if (e.id === a && e.related) e.related = e.related.filter((x) => x !== b);
    if (e.id === b && e.related) e.related = e.related.filter((x) => x !== a);
  }
}

/** Delete a title and every link and ranking that points at it. Mutates the library. */
/** Tombstones kept per vault; the oldest go first past this. */
const MAX_DELETED = 500;

export function removeEntry(lib: MediaLibraryState, id: string, now = Date.now()): void {
  const gone = [...lib.movies, ...lib.books].find((x) => x.id === id) as CinemaEntry | BookEntry | undefined;
  if (gone) {
    const item: MediaDeletedItem = { id, at: now, ...(gone.linkedNotePath ? { path: gone.linkedNotePath } : {}) };
    lib.deletedItems = [...(lib.deletedItems ?? []).filter((x) => x.id !== id), item].slice(-MAX_DELETED);
  }
  lib.movies = lib.movies.filter((x) => x.id !== id);
  lib.books = lib.books.filter((x) => x.id !== id);
  for (const e of [...lib.movies, ...lib.books] as (CinemaEntry | BookEntry)[]) {
    if (e.related?.includes(id)) e.related = e.related.filter((x) => x !== id);
  }
  if (lib.collections) for (const c of lib.collections) c.ids = c.ids.filter((x) => x !== id);
  if (lib.bestBooks) lib.bestBooks = lib.bestBooks.filter((x) => x !== id);
  if (lib.bestMovies) lib.bestMovies = lib.bestMovies.filter((x) => x !== id);
  if (lib.nextBooks) lib.nextBooks = lib.nextBooks.filter((x) => x !== id);
  if (lib.nextMovies) lib.nextMovies = lib.nextMovies.filter((x) => x !== id);
  for (const e of [...lib.movies, ...lib.books]) if (e.needs?.includes(id)) e.needs = e.needs.filter((x) => x !== id);
}

export function updateBookReadingPage(
  book: BookEntry,
  nextPageRaw: number,
  now = Date.now()
): BookEntry {
  const total = Math.max(1, book.totalPages || 1);
  const nextPage = Math.max(0, Math.min(total, Math.round(nextPageRaw)));
  let nextStatus: BookReadStatus = book.status;
  if (nextPage >= total) nextStatus = 'finished';
  else if (nextPage > 0) nextStatus = 'reading';
  else if (book.status === 'finished') nextStatus = 'reading';
  return {
    ...book,
    currentPage: nextPage,
    status: nextStatus,
    finishedDate:
      nextStatus === 'finished' ? book.finishedDate || new Date(now).toISOString().slice(0, 10) : book.finishedDate,
    updatedAt: now
  };
}

export function addBookHighlight(
  book: BookEntry,
  quote: string,
  page?: number,
  note?: string,
  now = Date.now()
): BookEntry {
  const cleanQuote = quote.trim();
  if (!cleanQuote) return book;
  const item: BookHighlight = {
    id: `hl-${now.toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    quote: cleanQuote,
    ...(page !== undefined && Number.isFinite(page) && page > 0 ? { page: Math.round(page) } : {}),
    ...(note?.trim() ? { note: note.trim() } : {})
  };
  return {
    ...book,
    highlights: [item, ...book.highlights],
    updatedAt: now
  };
}

function creditLines(e: CinemaEntry | BookEntry, roles: [MediaCreditRole, string][]): string {
  const cs = creditsOf(e);
  return roles
    .map(([r, label]) => {
      const xs = cs.filter((c) => c.role === r).map((c) => (c.path ? `[[${c.path.replace(/\.md$/i, '')}|${c.name}]]` : c.name));
      return xs.length ? `- **${label}**: ${xs.join(', ')}\n` : '';
    })
    .join('');
}

export function generateMovieNoteMarkdown(entry: CinemaEntry, related: string[] = []): string {
  const stars = entry.rating > 0 ? `${'★'.repeat(entry.rating)}${'☆'.repeat(5 - entry.rating)} (${entry.rating}/5)` : 'Unrated';
  const quotesBlock = entry.favoriteQuotes.length
    ? entry.favoriteQuotes.map(q => `> "${q}"`).join('\n\n')
    : '> "Add memorable dialogue or scene quote here..."';

  return `---
type: ${entry.mediaType}
status: ${entry.status}
director: ${entry.director || 'Unknown'}
year: ${entry.year || ''}
${entry.mediaType === 'series' && entry.yearEnd ? `year_end: ${entry.yearEnd}\n` : ''}genre: ${entry.genre || ''}
rating: ${entry.rating}
runtime_min: ${entry.runtimeMin || 0}
tags: [cinema, ${entry.mediaType}]
---

# ${entry.title}

- **Type**: ${entry.mediaType === 'series' ? 'TV Series' : 'Feature Film'} · **Status**: \`${entry.status}\`
- **Director / Creator**: ${entry.director || '—'} · **Year**: ${yearText(entry) || '—'}
- **Personal Rating**: ${stars}
${creditLines(entry, [['cast', 'Cast'], ['writer', 'Writers'], ['studio', 'Studio']])}${entry.mediaType === 'series' ? `- **Episodes**: ${entry.episodesWatched} / ${entry.episodesTotal}${entry.seasons?.length ? ` · **Seasons**: ${entry.seasons.length}` : ''}\n` : ''}
## Takeaways & Review
${entry.notes || 'Write your spoiler-free reflections, cinematography notes, and key themes here.'}

## Favorite Quotes & Scenes
${quotesBlock}

## Connections
${related.length ? related.map((r) => `- [[${r}]]`).join('\n') : '- '}
`;
}

export function generateBookNoteMarkdown(book: BookEntry, related: string[] = []): string {
  const pct = computeBookProgressPercent(book);
  const stars = book.rating > 0 ? `${'★'.repeat(book.rating)}${'☆'.repeat(5 - book.rating)} (${book.rating}/5)` : 'Unrated';
  const highlightsBlock = book.highlights.length
    ? book.highlights
        .map(h => `> ${h.quote}${h.page ? `\n> — *p. ${h.page}*` : ''}${h.note ? `\n\n- Note: ${h.note}` : ''}`)
        .join('\n\n')
    : '> Capture your favorite passages and vocabulary highlights here.';

  return `---
type: book
status: ${book.status}
author: ${book.author || 'Unknown'}
genre: ${book.genre || ''}
progress: ${book.currentPage}/${book.totalPages} (${pct}%)
rating: ${book.rating}
tags: [books, reading]
---

# ${book.title}

- **Author**: ${book.author || '—'} · **Genre**: ${book.genre || '—'}
- **Progress**: ${book.currentPage} / ${book.totalPages} pages (${pct}%) · **Status**: \`${book.status}\`
- **Rating**: ${stars}
${creditLines(book, [['translator', 'Translator'], ['publisher', 'Publisher']])}
## Core Synthesis & Summary
${book.notes || 'Summarize the central thesis, actionable ideas, and chapter takeaways.'}

## Highlights & Quotes
${highlightsBlock}

## Flashcard Candidates
Core insight from ${book.title} :: Summarize the main takeaway in one clear sentence.
${related.length ? `\n## Connections\n${related.map((r) => `- [[${r}]]`).join('\n')}\n` : ''}`;
}

export function buildMediaNotePath(kind: 'movie' | 'book', title: string, folderOverride?: string): string {
  const folder = (folderOverride ?? '').replace(/^\/+|\/+$/g, '') || (kind === 'movie' ? 'Movies' : 'Books');
  return `${folder}/${sanitizeMediaNoteSlug(title)}.md`;
}

// ---------- People and companies ----------

export const BOOK_ROLES: MediaCreditRole[] = ['author', 'translator', 'publisher'];
export const CINEMA_ROLES: MediaCreditRole[] = ['director', 'cast', 'writer', 'studio'];
/** Roles that are usually companies, not people. */
export const COMPANY_ROLES: MediaCreditRole[] = ['studio', 'publisher'];

const splitNames = (s: string) => s.split(/\s*[,،;]\s*/).map((x) => x.trim()).filter(Boolean);

/** Credits of an entry; older entries only have the author or director text. */
export function creditsOf(e: CinemaEntry | BookEntry): MediaCredit[] {
  if (Array.isArray(e.credits)) return e.credits;
  if ('author' in e) return splitNames(e.author || '').map((name) => ({ role: 'author' as const, name }));
  return splitNames(e.director || '').map((name) => ({ role: 'director' as const, name }));
}

/** Set the credits and keep the author or director text in step. */
export function withCredits<T extends CinemaEntry | BookEntry>(e: T, credits: MediaCredit[], now = Date.now()): T {
  const clean = credits.filter((c) => c.name.trim()).map((c) => ({ role: c.role, name: c.name.trim(), ...(c.path ? { path: c.path } : {}) }));
  const names = (r: MediaCreditRole) => clean.filter((c) => c.role === r).map((c) => c.name).join(', ');
  return 'author' in e
    ? { ...e, credits: clean, author: names('author'), updatedAt: now }
    : { ...e, credits: clean, director: names('director'), updatedAt: now };
}

// ---------- Years ----------

/** "2022" for a film, "2022–2024" for a series that ran over several years. */
export function yearText(e: Pick<CinemaEntry, 'year' | 'yearEnd' | 'mediaType'>): string {
  const a = (e.year ?? '').trim();
  const b = e.mediaType === 'series' ? (e.yearEnd ?? '').trim() : '';
  if (!b || b === a) return a;
  return a ? `${a}\u2013${b}` : b;
}

/** Reads "2022-2024" (any dash) typed into one field as a start and an end year. */
export function splitYearRange(s: string): { year: string; yearEnd?: string } {
  const m = s.trim().match(/^(\S+?)\s*[-\u2013\u2014\u2212]\s*(\S+)$/);
  return m ? { year: m[1], yearEnd: m[2] } : { year: s.trim() };
}

// ---------- Genres ----------

export function genresOf(genre: string): string[] {
  const out: string[] = [];
  for (const g of (genre || '').split(/\s*[,،·|/]\s*/)) {
    const x = g.trim();
    if (x && !out.some((y) => y.toLowerCase() === x.toLowerCase())) out.push(x);
  }
  return out;
}
export const joinGenres = (list: string[]) => list.map((x) => x.trim()).filter(Boolean).join(', ');

// ---------- Episodes and chapters ----------

export const episodeKey = (season: number, episode: number) => `${season}-${episode}`;

// ---------- Collections (book and film series) ----------

export function collectionsOf(lib: MediaLibraryState, id: string): MediaCollection[] {
  return (lib.collections ?? []).filter((c) => c.ids.includes(id));
}

/** Make a new collection. Mutates the library; returns its id. */
export function createCollection(lib: MediaLibraryState, name: string, ids: string[] = [], now = Date.now()): string {
  const id = `col-${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  lib.collections = [...(lib.collections ?? []), { id, name: name.trim(), ids: [...new Set(ids)] }];
  return id;
}

/** Add to or take out of a collection. Mutates the library. */
export function toggleInCollection(lib: MediaLibraryState, colId: string, id: string): void {
  const c = lib.collections?.find((x) => x.id === colId);
  if (!c) return;
  c.ids = c.ids.includes(id) ? c.ids.filter((x) => x !== id) : [...c.ids, id];
}

/** Move a title one place earlier or later in its collection. Mutates the library. */
export function moveInCollection(lib: MediaLibraryState, colId: string, id: string, by: number): void {
  const c = lib.collections?.find((x) => x.id === colId);
  if (!c) return;
  const i = c.ids.indexOf(id), j = i + by;
  if (i < 0 || j < 0 || j >= c.ids.length) return;
  const ids = [...c.ids];
  [ids[i], ids[j]] = [ids[j], ids[i]];
  c.ids = ids;
}
