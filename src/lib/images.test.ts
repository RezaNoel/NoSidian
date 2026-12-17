import { describe, expect, it } from "vitest";
import { coverOf, formatImgSpec, parseImgSpec, rewriteImage } from "./images";

describe("image options", () => {
  it("reads size, alignment and text in any order", () => {
    expect(parseImgSpec("center|300")).toEqual({ align: "center", width: "300", text: [] });
    expect(parseImgSpec("300x200|right")).toEqual({ width: "300", height: "200", align: "right", text: [] });
    expect(parseImgSpec("A cat|50%")).toEqual({ width: "50%", text: ["A cat"] });
    expect(parseImgSpec("")).toEqual({ text: [] });
  });
  it("writes text, alignment, then size", () => {
    expect(formatImgSpec({ text: ["cap"], align: "left", width: "250" })).toBe("cap|left|250");
    expect(formatImgSpec({ text: [], width: "40%", height: "100" })).toBe("40%");
  });
  it("rewrites the n-th image of a file in both syntaxes", () => {
    const note = "![[a.png]]\ntext ![[a.png|200]]\n![cap|100](a.png)";
    expect(rewriteImage(note, "a.png", (s) => ({ ...s, align: "center" }), 1)).toBe("![[a.png]]\ntext ![[a.png|center|200]]\n![cap|100](a.png)");
    expect(rewriteImage(note, "a.png", (s) => ({ ...s, width: "300" }), 2)).toBe("![[a.png]]\ntext ![[a.png|200]]\n![cap|300](a.png)");
    expect(rewriteImage("![[my pic.png]]", "my pic.png", (s) => ({ ...s, align: "right" }))).toBe("![[my pic.png|right]]");
    expect(rewriteImage("![](my%20pic.png)", "my pic.png", (s) => ({ ...s, width: "50%" }))).toBe("![50%](my%20pic.png)");
  });
  it("finds a note's picture in its properties", () => {
    expect(coverOf('title: A\nphoto: "[[img/me.jpg|120]]"\ncover: [[art/c.png]]')).toBe("art/c.png");
    expect(coverOf("source: https://x.org\npic: https://x.org/a.webp?w=2")).toBe("https://x.org/a.webp?w=2");
    expect(coverOf("tags:\n  - cover.png\nlink: [[Note]]")).toBeUndefined();
  });
});
