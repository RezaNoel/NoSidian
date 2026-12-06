import { describe, expect, it } from "vitest";
import { buildSite, isPublished, slugSegment } from "./build";
import { defaultSite, normalizeSite } from "./config";

const notes: Record<string, string> = {
  "index.md": "---\npublish: true\ntitle: Welcome\n---\n# Hi\nSee [[Blog/First post]] and [[Secret]] and ![[cat.png]].",
  "Blog/First post.md": "---\npublish: true\ntags: [writing]\ndate: 2026-01-02\n---\n## Part one\nText with #idea and a [link](Second.md).\n\n![[Blog/Second]]",
  "Blog/Second.md": "---\npublish: true\n---\nSecond body [[index|home]].",
  "Secret.md": "private stuff",
  "private/Diary.md": "---\npublish: true\n---\nnever",
  "Blog/Draft.md": "---\npublish: true\ndraft: true\n---\nwip",
};
const cfg = () => ({ ...defaultSite("Test"), language: "en" });
const text = (b: ReturnType<typeof buildSite>, path: string) => {
  const f = b.files.find((x) => x.path === path);
  if (!f || !("text" in f)) throw new Error("missing " + path);
  return f.text;
};

describe("site builder", () => {
  it("publishes only marked notes outside ignored folders", () => {
    const c = cfg();
    expect(isPublished("index.md", notes["index.md"], c)).toBe(true);
    expect(isPublished("Secret.md", notes["Secret.md"], c)).toBe(false);
    expect(isPublished("private/Diary.md", notes["private/Diary.md"], c)).toBe(false);
    expect(isPublished("Blog/Draft.md", notes["Blog/Draft.md"], c)).toBe(false);
    expect(isPublished("Secret.md", notes["Secret.md"], { ...c, selection: { ...c.selection, mode: "all" } })).toBe(true);
  });

  it("makes pages with relative links, tags, backlinks and assets", () => {
    const b = buildSite({ notes, files: ["cat.png"], config: cfg(), now: 0 });
    const paths = b.files.map((f) => f.path);
    expect(paths).toContain("index.html");
    expect(paths).toContain("blog/first-post/index.html");
    expect(paths).toContain("blog/index.html");
    expect(paths).toContain("tags/writing/index.html");
    expect(paths).toContain("tags/idea/index.html");
    expect(paths).not.toContain("secret/index.html");
    expect(b.files).toContainEqual({ path: "cat.png", source: "cat.png" });
    const home = text(b, "index.html");
    expect(home).toContain('href="./blog/first-post/"');
    expect(home).toContain('<span class="broken">Secret</span>');
    expect(home).toContain('src="./cat.png"');
    const post = text(b, "blog/first-post/index.html");
    expect(post).toContain('href="../../blog/second/"');
    expect(post).toContain('class="transclude"');
    expect(post).toContain('href="../../tags/idea/"');
    expect(post).toContain("../../static/site.css");
    const second = text(b, "blog/second/index.html");
    expect(second).toContain("First post"); // backlink
    const idx = JSON.parse(text(b, "static/content-index.json"));
    expect(idx.pages["blog/first-post"].l).toEqual(expect.arrayContaining(["blog/second"]));
    expect(text(b, "404.html")).toContain('href="/static/site.css"');
  });

  it("uses a folder as the site root", () => {
    const c = cfg();
    c.selection = { ...c.selection, mode: "folder", folder: "Blog" };
    const b = buildSite({ notes, files: [], config: c, now: 0 });
    const paths = b.files.map((f) => f.path);
    expect(paths).toContain("first-post/index.html");
    expect(paths).not.toContain("blog/first-post/index.html");
    expect(paths).not.toContain("draft/index.html");
  });

  it("writes CNAME and sitemap when the address is known", () => {
    const c = cfg();
    c.baseUrl = "https://notes.example.com";
    c.deploy.target = "github";
    c.deploy.github.domain = "notes.example.com";
    const b = buildSite({ notes, files: [], config: c, now: 0 });
    expect(text(b, "CNAME")).toBe("notes.example.com\n");
    expect(text(b, "sitemap.xml")).toContain("https://notes.example.com/blog/first-post/");
    expect(text(b, "404.html")).toContain('href="/static/site.css"');
  });

  it("keeps Persian names and right-to-left direction", () => {
    const c = cfg();
    c.language = "fa";
    const b = buildSite({ notes: { "یادداشت من.md": "---\npublish: true\n---\nسلام" }, files: [], config: c, now: 0 });
    expect(slugSegment("یادداشت من")).toBe("یادداشت-من");
    expect(text(b, "یادداشت-من/index.html")).toContain('dir="rtl"');
  });

  it("fills missing settings from defaults", () => {
    const s = normalizeSite({ title: "X", layout: { left: ["explorer", "bogus"] }, theme: { fontSize: 99 } });
    expect(s.title).toBe("X");
    expect(s.layout.left).toEqual(["explorer"]);
    expect(s.theme.fontSize).toBe(24);
    expect(s.deploy.github.branch).toBe("gh-pages");
  });
});
