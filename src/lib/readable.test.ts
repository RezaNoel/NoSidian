// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { clipping, readArticle } from "./readable";

const para = "This sentence is long enough, with a comma or two, for the page to count as an article worth reading. ".repeat(6);
const page = `<!doctype html><html><head><title>Tea</title><meta name="author" content="A Writer"></head><body>
<nav><a href="/x">Menu</a></nav><article><h1>Tea</h1><p>${para}<a href="/green">green</a></p><p>${para}</p>
<img data-src="/leaf.png" src="data:image/gif;base64,R0" alt="leaf"><script>window.bad = 1</script><p onclick="bad()">${para}</p>
<table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table></article></body></html>`;

describe("saving a page as a note", () => {
  const art = readArticle(page, "https://example.org/tea/")!;
  it("keeps the article with full addresses and no scripts", () => {
    expect(art.title).toBe("Tea");
    expect(art.html).toContain("https://example.org/green");
    expect(art.html).toContain("https://example.org/leaf.png");
    expect(art.html).not.toMatch(/script|onclick/);
  });
  it("writes the source in the properties and the text as Markdown", () => {
    const note = clipping(art, new Date(2026, 0, 2));
    expect(note).toMatch(/^---\ntitle: "?Tea"?\nsource: "?https:\/\/example\.org\/tea\/"?/);
    expect(note).toContain("created: 2026-01-02");
    expect(note).toContain("[green](https://example.org/green)");
    expect(note).toMatch(/\| A +\|\n\| -+ \|/);
  });
  it("finds no article on an empty page", () => { expect(readArticle("<p></p>", "https://example.org")).toBeNull(); });
});
