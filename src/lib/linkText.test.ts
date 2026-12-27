import { describe, expect, it } from "vitest";
import { blocksOf, findAnchor, idInsert, sectionOf } from "./anchors";
import { fromTop, headingFrag, linkPath, writeLink } from "./linkText";
import { renderMarkdown } from "./markdown";
import { lookup, relinkText } from "./relink";

const files = ["A/Plan.md", "B/Plan.md", "B/Sub/One.md", "Home.md", "pics/a b.png"];

describe("links in the form the person chose", () => {
  it("shortens a name only while it is clear", () => {
    expect(linkPath("B/Sub/One.md", "Home.md", "shortest", files)).toBe("One.md");
    expect(linkPath("B/Plan.md", "Home.md", "shortest", files)).toBe("B/Plan.md");
    expect(linkPath("B/Sub/One.md", "Home.md", "absolute", files)).toBe("B/Sub/One.md");
  });
  it("writes paths from the note's folder that lead back to the file", () => {
    for (const [to, from, want] of [["B/Plan.md", "A/Plan.md", "../B/Plan.md"], ["B/Sub/One.md", "B/Plan.md", "./Sub/One.md"], ["B/Plan.md", "B/Two.md", "./Plan.md"], ["B/Plan.md", "Home.md", "B/Plan.md"]]) {
      expect(linkPath(to, from, "relative", files)).toBe(want);
      expect(fromTop(want, from)).toBe(to);
    }
  });
  it("writes wikilinks and Markdown links", () => {
    expect(writeLink({ path: "B/Plan.md", frag: "One", label: "x", wiki: true })).toBe("[[B/Plan#One|x]]");
    expect(writeLink({ path: "a b.png", embed: true, wiki: true })).toBe("![[a b.png]]");
    expect(writeLink({ path: "A/My (note).md", frag: "One two", wiki: false })).toBe("[My (note) › One two](A/My%20%28note%29.md#One%20two)");
    expect(writeLink({ path: "a b.png", embed: true, wiki: false })).toBe("![](a%20b.png)");
    expect(headingFrag("What [[X|y]]: a #b ^c?")).toBe("What y: a b c?");
  });
  it("keeps relative wikilinks relative when either end moves", () => {
    const aliases = new Map<string, string>();
    const before = lookup({ notes: files.filter((f) => f.endsWith(".md")), files: [], aliases });
    const mv = (p: string) => (p === "B/Plan.md" ? "C/D/Plan.md" : p);
    const after = lookup({ notes: before.notes.map(mv), files: [], aliases });
    expect(relinkText("[[../B/Plan#x|p]]", "A/Plan.md", "A/Plan.md", before, after, mv)).toBe("[[../C/D/Plan#x|p]]");
    expect(relinkText("[[./Sub/One]]", "B/Plan.md", "C/D/Plan.md", before, after, mv)).toBe("[[../../B/Sub/One]]");
  });
});

describe("blocks", () => {
  const src = "---\na: 1\n---\n# Head\nfirst line\nsecond ^p1\n\n- one\n- two\n  more\n\n| a |\n|---|\n| 1 |\n\n^tab\n\n> quote\n> on\n\n```js\nx\n\ny\n```\nlast";
  it("lists headings, paragraphs, items, tables, quotes and code", () => {
    expect(blocksOf(src).map((b) => [b.line, b.end, b.id])).toEqual([[3, 4, undefined], [4, 6, "p1"], [7, 8, undefined], [8, 10, undefined], [11, 14, "tab"], [17, 19, undefined], [20, 25, undefined], [25, 26, undefined]]);
    expect(blocksOf(src)[1].text).toBe("first line second");
  });
  it("adds an id that leads back to the same block", () => {
    for (const b of blocksOf(src).filter((x) => !x.id)) {
      const at = idInsert(src, b, "abc123");
      const next = src.slice(0, at.at) + at.text + src.slice(at.at);
      expect(findAnchor(next, "^abc123")?.line).toBe(b.line);
      expect(sectionOf(next, "^abc123")).toContain(src.split("\n")[b.line].trim());
      expect(blocksOf(next).length).toBe(blocksOf(src).length);
    }
  });
});

describe("web embeds in rendered notes", () => {
  it("turns players written as pictures into links to swap, and keeps pictures", () => {
    expect(renderMarkdown("![](https://youtu.be/dQw4w9WgXcQ)")).toContain('class="url-embed" href="https://youtu.be/dQw4w9WgXcQ"');
    expect(renderMarkdown("![x](https://x.com/a/status/123)")).toContain("url-embed");
    expect(renderMarkdown("![x](https://a.org/b.png)")).toContain("<img");
  });
  it("keeps the place of an iframe with a web address, and drops others", () => {
    const html = renderMarkdown('<iframe src="https://a.org/x?a=1&amp;b=2" width="300" height="50%"></iframe>');
    expect(html).toContain('data-src="https://a.org/x?a=1&amp;b=2"');
    expect(html).toContain('data-width="300"');
    expect(html).not.toContain("<iframe");
    for (const bad of ["javascript:alert(1)", "http://a.org", "https://tauri.localhost/", "https://127.0.0.1/", "/index.html"]) expect(renderMarkdown(`<iframe src="${bad}"></iframe>`)).not.toContain("web-embed");
    expect(renderMarkdown("`<iframe src=\"https://a.org\"></iframe>`")).not.toContain("web-embed");
  });
  it("marks query blocks", () => expect(renderMarkdown("```query\ntag:a b\n```")).toContain('data-query="tag%3Aa%20b"'));
});
