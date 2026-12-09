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
