import { describe, expect, it } from "vitest";
import { bookmarkFileName, bookmarkToNote, pageToMarkdown, parseMeta, readBookmark, urlsIn, writeBookmark } from "./bookmarks";

const html = `<html><head><title>Plain title</title>
<meta property="og:title" content="Good title"><meta name="description" content="About  the page">
<meta property="og:image" content="/img/cover.png"></head>
<body><nav>menu</nav><article><h1>Head</h1><p>Hello <a href="/x">link</a> and <b>bold</b>.</p><ul><li>one</li><li>two</li></ul><script>x()</script></article><footer>foot</footer></body></html>`;

describe("bookmarks", () => {
  it("reads page metadata", () => {
    expect(parseMeta(html, "https://www.example.com/a")).toEqual({
      url: "https://www.example.com/a", title: "Good title", description: "About the page", image: "https://www.example.com/img/cover.png", site: "example.com",
    });
  });
  it("keeps the readable part of a page", () => {
    expect(pageToMarkdown(html, "https://example.com/a")).toBe("## Head\n\nHello [link](https://example.com/x) and **bold**.\n\n- one\n- two");
  });
  it("round-trips a bookmark note", () => {
    const text = writeBookmark({ url: "https://a.io", title: "A: thing", tags: ["read", "ai"], favorite: true, archived: false, unread: true, saved: "2026-12-03 20:00", notes: "My note", pageText: "Saved text", description: undefined, image: undefined, site: "a.io" });
    const b = readBookmark("Bookmarks/A.md", text)!;
    expect(b).toMatchObject({ kind: "link", url: "https://a.io", title: "A: thing", tags: ["read", "ai"], favorite: true, archived: false, unread: true, notes: "My note", pageText: "Saved text" });
    expect(readBookmark("x.md", "# just a note")).toBeNull();
  });
  it("finds links in pasted text and makes safe names", () => {
    expect(urlsIn("see https://a.io/x, and (https://b.io) https://a.io/x")).toEqual(["https://a.io/x", "https://b.io"]);
    expect(bookmarkFileName("What: is/this?")).toBe("What is this");
  });
  it("turns a bookmark into a note with its source", () => {
    const b = readBookmark("B.md", writeBookmark({ url: "https://a.io", title: "T", tags: [], favorite: false, archived: false, unread: false, saved: "", notes: "idea", pageText: "", description: "desc", image: undefined, site: undefined }))!;
    expect(bookmarkToNote(b, "Source")).toBe("---\nsource: https://a.io\n---\n\nSource: [T](https://a.io)\n\n> desc\n\nidea\n");
  });
});
