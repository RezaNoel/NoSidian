import { describe, expect, it } from "vitest";
import { addManualLink, fieldValues, readFieldLinks, removeManualLink, renameInLinks, sharedValues } from "./graphEntities";

const notes = [
  { path: "Movies/Inception.md", content: "---\ntype: movie\ndirector: Christopher Nolan\ngenre: Sci-fi, Thriller\nyear: 2010\n---\n# Inception" },
  { path: "Movies/Interstellar.md", content: "---\ntype: movie\ndirector: Christopher Nolan\ngenre: Sci-fi\nrecommended_by: \"[[People/Sara]]\"\n---\n" },
  { path: "Books/Dune.md", content: "---\nauthor: Frank Herbert\ngenre:\n  - Sci-fi\n  - Classic\n---\n" },
  { path: "People/Sara.md", content: "---\nwork: Acme\nrelated: [[[People/Ali]]]\n---\n" },
  { path: "People/Ali.md", content: "---\nwork: Acme\ncity: Unknown\n---\n" },
];
const resolve = (v: string) => notes.find((n) => n.path.toLowerCase() === `${v.toLowerCase()}.md` || n.path.split("/").pop()!.toLowerCase() === `${v.toLowerCase()}.md`)?.path ?? null;

describe("graph links from properties", () => {
  it("splits values and skips numbers, links and placeholders", () => {
    expect(fieldValues("A, B; C")).toEqual(["A", "B", "C"]);
    expect(fieldValues(["\"[[People/Sara|Sara]]\"", "2010", "https://x.y", "Unknown"])).toEqual(["People/Sara"]);
    expect(fieldValues(["[People/Ali]"])).toEqual(["People/Ali"]);
  });

  it("links notes that share a value and resolves values that are notes", () => {
    const links = readFieldLinks(notes, ["director", "genre", "recommended_by", "related", "work", "city", "author"], resolve);
    expect(links.filter((l) => l.note)).toEqual([
      { from: "Movies/Interstellar.md", field: "recommended_by", value: "Sara", note: "People/Sara.md" },
      { from: "People/Sara.md", field: "related", value: "Ali", note: "People/Ali.md" },
    ]);
    const shared = sharedValues(links);
    expect(shared.map((s) => [s.label, s.notes.length])).toEqual([["Sci-fi", 3], ["Acme", 2], ["Christopher Nolan", 2]]);
    expect(shared.find((s) => s.label === "Acme")!.notes).toEqual(["People/Ali.md", "People/Sara.md"]);
    expect(sharedValues(links, 1).some((s) => s.label === "Frank Herbert")).toBe(true);
  });

  it("keeps manual links unique and follows renames", () => {
    let l = addManualLink([], "a.md", "b.md");
    l = addManualLink(l, "b.md", "a.md");
    l = addManualLink(l, "a.md", "a.md");
    expect(l).toEqual([{ a: "a.md", b: "b.md" }]);
    expect(renameInLinks(l, "a.md", "c.md")).toEqual([{ a: "c.md", b: "b.md" }]);
    expect(renameInLinks(l, "a.md", null)).toEqual([]);
    expect(removeManualLink(l, "b.md", "a.md")).toEqual([]);
  });
});

import { addRelated, hasRelated, removeRelated } from "./graphEntities";
describe("related links written by the graph", () => {
  it("adds to a new and an existing list, without doubles", () => {
    const a = addRelated("# A\n", "B");
    expect(a).toContain('related: ["[[B]]"]');
    expect(hasRelated(a, "B")).toBe(true);
    const b = addRelated(a, "Folder/C");
    expect(hasRelated(b, "C")).toBe(true);
    expect(addRelated(b, "B")).toBe(b);
  });
  it("removes and drops the empty property", () => {
    const a = addRelated("---\ntitle: x\n---\n# A\n", "B");
    const r = removeRelated(a, "B");
    expect(r).not.toContain("related");
    expect(r).toContain("title: x");
  });
});

import { noteKind } from "./graphEntities";
describe("node kinds", () => {
  it("reads the type property and the people folder", () => {
    expect(noteKind("---\ntype: series\nstatus: watching\n---\n# X", "Movies/X.md")).toBe("film");
    expect(noteKind("---\ntitle: a\ntype: book\n---\n", "Books/A.md")).toBe("book");
    expect(noteKind("# Ana", "People/Ana.md")).toBe("person");
    expect(noteKind("# Plain", "Notes/Plain.md")).toBe("note");
  });
});
