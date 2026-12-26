import { describe, expect, it } from "vitest";
import { fillComposerTemplate, joinNotes, nameFor } from "./compose";

describe("joining two notes", () => {
  it("adds the text at the end or the start, below the properties", () => {
    expect(joinNotes("---\na: 1\n---\nOne\n", "Two", "end")).toBe("---\na: 1\n---\nOne\n\nTwo\n");
    expect(joinNotes("---\na: 1\n---\nOne\n", "Two", "start")).toBe("---\na: 1\n---\nTwo\n\nOne\n");
    expect(joinNotes("", "Two", "end")).toBe("Two\n");
  });
  it("joins lists, takes over new properties and keeps values that are set", () => {
    const out = joinNotes("---\ntags:\n  - a\nstatus: open\n---\nOne", "---\ntags:\n  - b\n  - a\nstatus: done\nnested:\n  x: 1\n---\nTwo", "end");
    expect(out).toContain("status: open");
    expect(out).not.toContain("status: done");
    expect(out).toContain("nested:\n  x: 1");
    expect(out.match(/\ba\b/g)).toHaveLength(1);
    expect(out).toMatch(/\bb\b/);
    expect(out.endsWith("---\nOne\n\nTwo\n")).toBe(true);
  });
  it("renumbers footnotes that clash", () => {
    const out = joinNotes("A[^1]\n\n[^1]: first", "B[^1]\n\n[^1]: second", "end");
    expect(out).toBe("A[^1]\n\n[^1]: first\n\nB[^2]\n\n[^2]: second\n");
  });
});

describe("the template for moved text", () => {
  const v = { content: "text with {{newTitle}} and $&", fromTitle: "Old", newTitle: "New", date: (f: string) => `<${f}>` };
  it("fills the placeholders and leaves the text itself alone", () => {
    expect(fillComposerTemplate("# {{newTitle}} from {{fromTitle}} {{date:YYYY}}\n{{content}}", v)).toBe("# New from Old <YYYY>\ntext with {{newTitle}} and $&");
  });
  it("never loses the text when the template has no place for it", () => {
    expect(fillComposerTemplate("Header\n", v)).toBe("Header\n\ntext with {{newTitle}} and $&");
  });
});

it("names a new note after the first line of the text", () => {
  expect(nameFor("\n## A [[Note|link]]: *big* one\nmore")).toBe("A link big one");
  expect(nameFor("- [ ] Buy milk")).toBe("Buy milk");
});
