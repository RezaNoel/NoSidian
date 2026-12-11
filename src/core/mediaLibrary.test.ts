import { describe, expect, it } from "vitest";
import {
  createCollection, creditsOf, genresOf, joinGenres, linkEntries, moveInCollection, normalizeMediaLibrary, removeEntry, seasonCounts,
  seasonPosition, seasonWatched, setSeasonEpisode, toggleInCollection, unlinkEntries, withCredits, withSeasons,
  splitYearRange, yearText,
} from "./mediaLibrary";
import type { BookEntry, CinemaEntry, MediaLibraryState } from "./types";

const series = (over: Partial<CinemaEntry> = {}): CinemaEntry => ({
  id: "s", title: "Show", mediaType: "series", status: "watchlist", director: "", year: "", genre: "", runtimeMin: 0,
  episodesWatched: 0, episodesTotal: 19, seasons: [9, 10], rating: 0, favoriteQuotes: [], notes: "", createdAt: 0, updatedAt: 0, ...over,
});
const book = (id: string, over: Partial<BookEntry> = {}): BookEntry => ({
  id, title: id, author: "", status: "to-read", currentPage: 0, totalPages: 100, genre: "", rating: 0, highlights: [], notes: "", createdAt: 0, updatedAt: 0, ...over,
});

describe("seasons", () => {
  it("finds the season and episode you are in", () => {
    expect(seasonPosition(series({ episodesWatched: 0 }))).toEqual({ season: 1, episode: 0, total: 9, seasons: 2 });
    expect(seasonPosition(series({ episodesWatched: 12 }))).toEqual({ season: 2, episode: 3, total: 10, seasons: 2 });
    expect(seasonPosition(series({ episodesWatched: 19 }))).toEqual({ season: 2, episode: 10, total: 10, seasons: 2 });
    expect(seasonWatched(series({ episodesWatched: 12 }), 1)).toBe(9);
    expect(seasonWatched(series({ episodesWatched: 12 }), 2)).toBe(3);
  });
  it("treats a series without seasons as one season", () => {
    expect(seasonCounts(series({ seasons: undefined, episodesTotal: 8 }))).toEqual([8]);
  });
  it("jumps to an episode and updates the status", () => {
    const s = setSeasonEpisode(series(), 2, 4);
    expect(s.episodesWatched).toBe(13);
    expect(s.status).toBe("watching");
    expect(setSeasonEpisode(series(), 2, 10).status).toBe("watched");
  });
  it("keeps progress inside new season sizes", () => {
    const s = withSeasons(series({ episodesWatched: 19, status: "watched" }), [9, 10, 8]);
    expect(s.episodesTotal).toBe(27);
    expect(s.status).toBe("watching");
    expect(withSeasons(series({ episodesWatched: 15 }), [5]).episodesWatched).toBe(5);
  });
});

describe("links, collections and credits", () => {
  const lib = (): MediaLibraryState => ({ movies: [series()], books: [book("a"), book("b")], collections: [] });
  it("links both ways and unlinks both ways", () => {
    const l = lib();
    linkEntries(l, "a", "s");
    expect(l.books[0].related).toEqual(["s"]);
    expect(l.movies[0].related).toEqual(["a"]);
    unlinkEntries(l, "s", "a");
    expect(l.books[0].related).toEqual([]);
    expect(l.movies[0].related).toEqual([]);
  });
  it("orders collections and cleans up on delete", () => {
    const l = lib();
    const id = createCollection(l, "Saga", ["a", "b"]);
    moveInCollection(l, id, "b", -1);
    expect(l.collections![0].ids).toEqual(["b", "a"]);
    toggleInCollection(l, id, "s");
    linkEntries(l, "a", "b");
    removeEntry(l, "b");
    expect(l.collections![0].ids).toEqual(["a", "s"]);
    // A removed title leaves a tombstone, so a merged copy from another device can't bring it back.
    expect(l.deletedItems?.map((d) => d.id)).toEqual(["b"]);
    expect(normalizeMediaLibrary({ ...l, books: [...l.books, book("b")] }).books.map((x) => x.id)).not.toContain("b");
    expect(l.books[0].related).toEqual([]);
    expect(normalizeMediaLibrary({ ...l, collections: [{ id: "x", name: "X", ids: ["a", "gone"] }] }).collections).toEqual([{ id: "x", name: "X", ids: ["a"] }]);
  });
  it("reads old author text as credits and keeps it in step", () => {
    expect(creditsOf(book("a", { author: "Ana, Bo" }))).toEqual([{ role: "author", name: "Ana" }, { role: "author", name: "Bo" }]);
    const b = withCredits(book("a"), [{ role: "author", name: "Cy" }, { role: "translator", name: "Di", path: "People/Di.md" }, { role: "author", name: " " }]);
    expect(b.author).toBe("Cy");
    expect(b.credits).toHaveLength(2);
  });
  it("splits and joins genres", () => {
    expect(genresOf("Sci-Fi · Thriller, sci-fi")).toEqual(["Sci-Fi", "Thriller"]);
    expect(joinGenres(["Drama", " ", "Crime"])).toBe("Drama, Crime");
  });
  it("shows a series' years as a range", () => {
    expect(yearText(series({ year: "2022", yearEnd: "2024" }))).toBe("2022\u20132024");
    expect(yearText(series({ year: "2022", yearEnd: "2022" }))).toBe("2022");
    expect(yearText({ mediaType: "movie", year: "2010", yearEnd: "2012" })).toBe("2010");
    expect(splitYearRange("2022 - 2024")).toEqual({ year: "2022", yearEnd: "2024" });
    expect(splitYearRange("2019")).toEqual({ year: "2019" });
  });
});
