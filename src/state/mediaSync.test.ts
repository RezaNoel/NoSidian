import { describe, expect, it } from "vitest";
import { __test } from "./mediaSync";
import type { CinemaEntry } from "../core/types";
const { parseQuotes, readSection, writeSection, quotesText } = __test;

describe("media note sections", () => {
  it("round-trips book highlights", () => {
    const e = { highlights: [{ id: "a", quote: "One", page: 4, note: "n" }, { id: "b", quote: "Two" }] } as never;
    const text = quotesText("book", e);
    expect(parseQuotes(text)).toEqual([{ quote: "One", page: 4, note: "n" }, { quote: "Two", page: undefined, note: undefined }]);
  });
  it("reads and replaces a section, ignoring placeholders", () => {
    const body = "# T\n\n## Takeaways & Review\nWrite your spoiler-free reflections, cinematography notes, and key themes here.\n\n## Connections\n- x";
    expect(readSection(body, ["Takeaways & Review"])).toBe("");
    const next = writeSection(body, ["Takeaways & Review"], "Great film");
    expect(readSection(next, ["Takeaways & Review"])).toBe("Great film");
    expect(next).toContain("## Connections\n- x");
    expect(writeSection("# T", ["Notes"], "hi")).toBe("# T\n\n## Notes\n\nhi\n");
  });
  it("splits quotes on blank lines", () => {
    expect(parseQuotes('> "A"\n\n> "B"').map((q) => q.quote)).toEqual(["A", "B"]);
  });
});

describe("pulling a series note onto the shelf never wipes it", () => {
  const { mergeNoteFields } = __test;
  const series = (): CinemaEntry => ({
    id: "s1", title: "Dark", mediaType: "series", status: "watching", director: "Baran bo Odar", year: "2017", yearEnd: "2020", genre: "Sci-fi",
    runtimeMin: 55, episodesWatched: 14, episodesTotal: 26, seasons: [10, 8, 8], rating: 5, cover: "attachments/covers/dark.jpg",
    credits: [{ role: "director", name: "Baran bo Odar" }, { role: "cast", name: "Louis Hofmann", path: "People/Louis Hofmann.md" }],
    favoriteQuotes: [], notes: "", linkedNotePath: "Movies/Dark.md", episodeNotes: { "1-1": { rating: 5 } }, createdAt: 1, updatedAt: 1,
  });
  const note = `---\ntype: series\ntitle: Dark\nstatus: watching\nepisodes: 14\nepisodes_total: 26\nseasons: [10, 8, 8]\ncover: attachments/covers/dark.jpg\ncast: ["[[People/Louis Hofmann|Louis Hofmann]]"]\ndirector: Baran bo Odar\n---\n\n# Dark\n`;

  it("keeps everything when text is typed above the frontmatter", () => {
    const e = series();
    expect(mergeNoteFields("movie", e, "Movies/Dark.md", `I watched it with [[People/Ana]]\n${note}`)).toBe(false);
    expect(e).toMatchObject({ episodesWatched: 14, seasons: [10, 8, 8], cover: "attachments/covers/dark.jpg", status: "watching" });
    expect(e.credits).toHaveLength(2);
  });

  it("keeps fields the note does not list, and takes the ones it changes", () => {
    const e = series();
    mergeNoteFields("movie", e, "Movies/Dark.md", `---\ntype: series\ntitle: Dark\nepisodes: 15\n---\n\nGreat with [[People/Ana]].\n`);
    expect(e).toMatchObject({ episodesWatched: 15, episodesTotal: 26, cover: "attachments/covers/dark.jpg", status: "watching", runtimeMin: 55, rating: 5 });
    expect(e.credits?.map((c) => c.name)).toEqual(["Baran bo Odar", "Louis Hofmann"]);
    expect(e.episodeNotes).toEqual({ "1-1": { rating: 5 } });
  });

  it("reads people written as a list under the key", () => {
    const e = series();
    mergeNoteFields("movie", e, "Movies/Dark.md", note.replace(`cast: ["[[People/Louis Hofmann|Louis Hofmann]]"]`, `cast:\n  - "[[People/Louis Hofmann|Louis Hofmann]]"\n  - Lisa Vicari`));
    expect(e.credits?.filter((c) => c.role === "cast").map((c) => [c.name, c.path])).toEqual([["Louis Hofmann", "People/Louis Hofmann.md"], ["Lisa Vicari", undefined]]);
    expect(e.episodesWatched).toBe(14);
  });
});

describe("notes from other film layouts", () => {
  const { mergeNoteFields } = __test;
  const sample = "---\ntitle: Catch Me If You Can\ntype: movie\nrelease_date: \"2002\"\nproduction_year: \"2002\"\nimdb_score: \"8.1\"\ndirector:\n  - \"[[Steven Spielberg]]\"\nactors:\n  - \"[[Leonardo DiCaprio]]\"\n  - \"[[Tom Hanks]]\"\n  - \"[[Christopher Walken]]\"\ngenres:\n  - \"[[Biography]]\"\n  - \"[[Crime]]\"\n  - \"[[Drama]]\"\nwatched: true\npriority:\n  - high\n  - low\n  - medium\nduration_minutes: \"141\"\ncountry:\n  - United States\n  - Canada\nposter: https://m.media-amazon.com/images/M/MV5BMTY5MzYzNjc5NV5BMl5BanBnXkFtZTYwNTUyNTc2._V1_QL75_UX380_CR0, 0, 380, 562_.jpg\n---\n\n# Catch Me If You Can\n\n## \u062e\u0644\u0627\u0635\u0647 \u062f\u0627\u0633\u062a\u0627\u0646\nBarely 17 yet, Frank is a skilled forger who has passed as a doctor, lawyer and pilot. FBI agent Carl becomes obsessed with tracking down the con man, who only revels in the pursuit.\n\n---\n\n##  \u0646\u06a9\u0627\u062a \u0648 \u062a\u062d\u0644\u06cc\u0644 \u0634\u062e\u0635\u06cc\n- **\u0646\u06a9\u0627\u062a \u0628\u0631\u062c\u0633\u062a\u0647:** \n- **\u062f\u0644\u06cc\u0644 \u0627\u0647\u0645\u06cc\u062a \u062a\u0645\u0627\u0634\u0627:**";
  it("reads release date, actors, genres, poster and watched", () => {
    const e = { id: "x", title: "", mediaType: "movie", status: "watchlist", director: "", year: "", genre: "", runtimeMin: 0, episodesWatched: 0, episodesTotal: 0,
      rating: 0, favoriteQuotes: [], notes: "", createdAt: 1, updatedAt: 1 } as CinemaEntry;
    expect(mergeNoteFields("movie", e, "Movies/Catch Me If You Can.md", sample)).toBe(true);
    expect(e).toMatchObject({ title: "Catch Me If You Can", year: "2002", runtimeMin: 141, status: "watched", director: "Steven Spielberg", genre: "Biography, Crime, Drama" });
    expect(e.cover).toMatch(/^https:\/\/m\.media-amazon\.com/);
    expect(e.watchedDate).toBeUndefined();
    expect(e.credits?.filter((c) => c.role === "cast").map((c) => c.name)).toEqual(["Leonardo DiCaprio", "Tom Hanks", "Christopher Walken"]);
  });
});
