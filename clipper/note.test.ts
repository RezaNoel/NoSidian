import { describe, expect, it } from "vitest";
import { address, draft, DEFAULTS, fileName, FIRST, frontMatter, pickTemplate, type Page } from "./note";

const page: Page = { title: 'What: a "title"?', url: "https://www.example.com/a", site: "Example", author: "", published: "2026-01-02", description: "Two\nlines", image: "", content: "Article", selection: "", highlights: [] };
const now = new Date(2026, 11, 26, 9, 5);

describe("clipped notes", () => {
  it("fills the first template", () => {
    const d = draft(FIRST, page, DEFAULTS, now);
    expect(d.text).toBe('---\ntitle: "What: a \\"title\\"?"\nsource: "https://www.example.com/a"\npublished: 2026-01-02\ncreated: 2026-12-26\ndescription: "Two lines"\ntags:\n  - "clippings"\n---\nArticle');
    expect(address(d).url).toMatch(/^nosidian:\/\/new\?file=Clippings%2FWhat%20a%20title&content=---/);
  });
  it("prefers what is selected, then what is marked", () => {
    const body = (p: Partial<Page>) => draft({ ...FIRST, props: "" }, { ...page, ...p }, DEFAULTS).text;
    expect(body({ selection: "S", highlights: ["H"] })).toBe("S");
    expect(body({ highlights: ["H", "I"] })).toBe("H\n\n---\n\nI");
  });
  it("sends a long note by the clipboard", () => {
    const d = draft(FIRST, { ...page, content: "x".repeat(5000) }, { ...DEFAULTS, vault: "My vault" });
    const a = address(d);
    expect(a.url).toBe("nosidian://new?vault=My%20vault&file=Clippings%2FWhat%20a%20title&clipboard=true");
    expect(a.clipboard).toBe(d.text);
  });
  it("adds to the daily note without properties", () => {
    expect(address(draft({ ...FIRST, to: "daily", body: "- [{{title}}]({{url}})" }, { ...page, title: "T" }, DEFAULTS)).url).toBe(`nosidian://daily?append=true&content=${encodeURIComponent("- [T](https://www.example.com/a)")}`);
  });
  it("picks a template by the address", () => {
    const yt = { ...FIRST, name: "Video", match: "https://youtube.com/watch\nyoutu.be/" };
    expect(pickTemplate([FIRST, yt], "https://www.youtube.com/watch?v=1").name).toBe("Video");
    expect(pickTemplate([yt, FIRST], "https://example.com").name).toBe("");
  });
  it("keeps names and values safe", () => {
    expect(fileName("  a/b: c?\n#d. ")).toBe("a b c d");
    expect(frontMatter([["my key", "yes"], ["n", "3"], ["empty", ""]])).toBe('---\n"my key": "yes"\nn: 3\n---\n');
  });
});
