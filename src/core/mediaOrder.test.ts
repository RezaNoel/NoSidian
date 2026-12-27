import { describe, expect, it } from 'vitest';
import { addNext, moveNext, openNeeds, startAgain, timesOf, toggleNeed, trackViews, withViews } from './mediaOrder';
import { joinTwins, maybeTwins, sameWork, titleKey, twinsOf } from './mediaUnique';
import type { BookEntry, CinemaEntry, MediaLibraryState } from './types';

const film = (id: string, title: string, x: Partial<CinemaEntry> = {}): CinemaEntry => ({ id, title, mediaType: 'movie', status: 'watchlist', director: '', year: '', genre: '', runtimeMin: 0, episodesWatched: 0, episodesTotal: 1, rating: 0, favoriteQuotes: [], notes: '', createdAt: Number(id.slice(1)), updatedAt: 1, ...x });
const book = (id: string, title: string, x: Partial<BookEntry> = {}): BookEntry => ({ id, title, author: '', status: 'to-read', currentPage: 0, totalPages: 100, genre: '', rating: 0, highlights: [], notes: '', createdAt: Number(id.slice(1)), updatedAt: 1, ...x });
const lib = (movies: CinemaEntry[], books: BookEntry[] = []): MediaLibraryState => ({ movies, books });

describe('one entry per work', () => {
  it('reads a title the way people write it', () => {
    expect(titleKey('Amélie (2001)')).toBe('amelie');
    expect(titleKey('كتاب‌ علي')).toBe(titleKey('کتاب علی'));
    expect(titleKey('Dune (conflict 2026-12-01 0910 Windows)')).toBe('dune');
    expect(titleKey('Se7en!')).toBe('se7en');
    expect(titleKey('1917')).toBe('1917');
  });
  it('tells remakes, series and books apart', () => {
    expect(sameWork(film('m1', 'Dune', { year: '1984' }), film('m2', 'dune', { year: '2021' }))).toBeNull();
    expect(sameWork(film('m1', 'Fargo'), film('m2', 'Fargo', { mediaType: 'series' }))).toBeNull();
    expect(sameWork(film('m1', 'Dune'), book('b1', 'Dune'))).toBeNull();
    expect(sameWork(film('m1', 'Dune'), film('m2', 'DUNE', { year: '2021' }))).toBe('same');
    expect(sameWork(book('b1', 'It', { author: 'A', notes: 'x' }), book('b2', 'It', { author: 'B' }))).toBeNull();
    expect(sameWork(book('b1', 'It', { author: 'A' }), book('b2', 'It', { rating: 3 }))).toBe('maybe');
  });
  it('joins twins and keeps what both know', () => {
    const l = lib([
      film('m2', 'dune', { status: 'watched', rating: 4, notes: 'big', year: '2021', linkedNotePath: 'Movies/dune 1.md' }),
      film('m1', 'Dune', { genre: 'Sci-Fi', linkedNotePath: 'Movies/Dune.md' }),
      film('m3', 'Arrival', { needs: ['m2'], related: ['m2', 'm1'] }),
    ]);
    l.nextMovies = ['m2', 'm1'];
    expect(joinTwins(l)).toEqual(['Dune']);
    expect(l.movies.map((m) => m.id).sort()).toEqual(['m1', 'm3']);
    const m = l.movies.find((x) => x.id === 'm1')!;
    expect([m.status, m.rating, m.genre, m.year, m.notes, m.linkedNotePath]).toEqual(['watched', 4, 'Sci-Fi', '2021', 'big', 'Movies/Dune.md']);
    expect(l.movies.find((x) => x.id === 'm3')).toMatchObject({ needs: ['m1'], related: ['m1'] });
    expect(l.nextMovies).toEqual(['m1']);
    expect(l.deletedItems).toMatchObject([{ id: 'm2', path: 'Movies/dune 1.md' }]);
  });
  it('leaves unsure pairs to the person', () => {
    const l = lib([], [book('b1', 'It', { author: 'A' }), book('b2', 'It', { rating: 3 })]);
    expect(joinTwins(l)).toEqual([]);
    expect(maybeTwins(l)).toHaveLength(1);
    l.notSame = ['b1|b2'];
    expect(maybeTwins(l)).toHaveLength(0);
    expect(twinsOf(l, book('b9', 'it'))).toHaveLength(2);
  });
});

describe('times, wanted again and order', () => {
  it('counts every finish', () => {
    const a = film('m1', 'A');
    const seen = trackViews(a, { ...a, status: 'watched', watchedDate: '2026-01-01' }, '2026-01-01');
    expect(timesOf(seen)).toBe(1);
    expect(timesOf(trackViews(seen, { ...seen, status: 'watchlist' }, '2026-01-01'))).toBe(0);
    const again = startAgain({ ...seen, again: true }, '2026-02-01');
    expect([again.status, again.again, timesOf(again)]).toEqual(['watching', undefined, 1]);
    const twice = trackViews(again, { ...again, status: 'watched', watchedDate: '2026-02-01' }, '2026-02-01');
    expect(twice.views).toEqual([{ date: '2026-01-01' }, { date: '2026-02-01' }]);
    expect(timesOf(film('m2', 'B', { status: 'watched', repeats: 2 }))).toBe(3);
    expect(withViews(twice, []).status).toBe('watchlist');
  });
  it('puts what comes first in front', () => {
    const l = lib([film('m1', 'One'), film('m2', 'Two', { needs: ['m1'] }), film('m3', 'Three', { needs: ['m2'] })]);
    expect(openNeeds(l, 'm3').map((e) => e.id)).toEqual(['m1', 'm2']);
    expect(addNext(l, 'm3').map((e) => e.id)).toEqual(['m1', 'm2']);
    expect(l.nextMovies).toEqual(['m1', 'm2', 'm3']);
    moveNext(l, 'm3', 0);
    expect(l.nextMovies).toEqual(['m1', 'm2', 'm3']);
    expect(toggleNeed(l, 'm1', 'm3')).toBe(false);
  });
});
