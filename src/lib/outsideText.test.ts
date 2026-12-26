import { describe, expect, it } from "vitest";
import { addToNote, mergeProps } from "./addText";
import { parseAppUri, vaultOfPath } from "./appUri";

describe("text added to a note", () => {
  it("goes to the end, the top or a section", () => {
    const src = "---\na: 1\n---\n# T\n\n## Log\n\none\n\n## Next\n\nx\n";
    expect(addToNote(src, "two", { where: "append" })).toBe(`${src.trimEnd()}\n\ntwo\n`);
    expect(addToNote(src, "two", { where: "prepend" })).toBe("---\na: 1\n---\ntwo\n\n# T\n\n## Log\n\none\n\n## Next\n\nx\n");
    expect(addToNote(src, "two", { where: "append", heading: "log", spacing: "newline" })).toBe("---\na: 1\n---\n# T\n\n## Log\n\none\ntwo\n\n## Next\n\nx\n");
    expect(addToNote("# T\n", "two", { where: "append", heading: "Log" })).toBe("# T\n\n## Log\n\ntwo\n");
    expect(addToNote("", "two", { where: "append" })).toBe("two\n");
  });
  it("puts properties together and keeps what the note says", () => {
    const src = "---\ntags: [a]\nstatus: done\nempty:\n---\nbody\n";
    expect(mergeProps(src, "---\ntags:\n  - b\n  - a\nstatus: new\nempty: x\nmore:\n  deep: 1\n---\n")).toBe("---\ntags: [a, b]\nstatus: done\nempty: x\nmore:\n  deep: 1\n---\nbody\n");
    expect(mergeProps("body", "---\na: 1\n---\n")).toBe("---\na: 1\n---\nbody");
  });
});

describe("app addresses", () => {
  it("reads actions, parameters and short forms", () => {
    expect(parseAppUri("obsidian://open?vault=my%20vault&file=a%2Fb%23H")).toEqual({ action: "open", params: { vault: "my vault", file: "a/b#H" } });
    expect(parseAppUri("nosidian://new?file=x&append&content=1%2B1")).toEqual({ action: "new", params: { file: "x", append: "true", content: "1+1" } });
    expect(parseAppUri("obsidian://vault/my%20vault/a/b")).toEqual({ action: "open", params: { vault: "my vault", file: "a/b" } });
    expect(parseAppUri("obsidian:///home/u/v/n")).toEqual({ action: "open", params: { path: "/home/u/v/n" } });
    expect(parseAppUri("obsidian:///C:/v/n")?.params.path).toBe("C:/v/n");
    expect(parseAppUri("https://x")).toBeNull();
    expect(parseAppUri("obsidian://hook-get-address")).toBeNull();
  });
  it("finds the vault of a file", () => {
    expect(vaultOfPath("C:\\Notes\\in\\a.md", ["c:/notes", "C:\\Notes\\in"])).toEqual({ root: "C:\\Notes\\in", file: "a.md" });
    expect(vaultOfPath("/x/a.md", ["/xy"])).toBeNull();
  });
});
