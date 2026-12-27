import { describe, expect, it } from "vitest";
import { aliasMap, resolveHref, resolveLink } from "./markdown";
import { linkSpans } from "./noteLinks";
import { backlinks, linkMention, outgoing, unlinkedMentions } from "./links";
import { lookup, relinkCanvas, relinkText } from "./relink";

const set = (notes: string[], files: string[] = [], aliases = new Map<string, string>()) => lookup({ notes: [...notes].sort(), files, aliases });

describe("links in a note's source", () => {
  it("finds wikilinks, embeds and Markdown links with their file part", () => {
    const src = "---\nup: \"[[Hub#Top|hub]]\"\n---\n![[pic.png|200]] [a](Dir/My%20note.md#Part \"t\") [w](https://x.org/a.md) [b](<My b.md>) `[[no]]`\n| [[T\\|t]] |\n[ref]: Other.md\n[[#here]]";
    expect(linkSpans(src).map((s) => [s.kind, s.target, s.frag, src.slice(s.start, s.end)])).toEqual([
      ["wiki", "Hub", "Top", "Hub"], ["wiki", "pic.png", "", "pic.png"], ["md", "Dir/My note.md", "Part", "Dir/My%20note.md"],
      ["md", "My b.md", "", "My b.md"], ["wiki", "T", "", "T"], ["md", "Other.md", "", "Other.md"],
    ]);
  });
  it("opens a Markdown link beside the note first, then from the top", () => {
    const paths = ["A/Note.md", "Note.md", "B/Deep.md"];
    expect(resolveHref("Note.md", "A/x.md", paths)).toBe("A/Note.md");
    expect(resolveHref("../Note.md", "A/x.md", paths)).toBe("Note.md");
    expect(resolveHref("B/Deep", "A/x.md", paths)).toBe("B/Deep.md");
    expect(resolveHref("/Note.md", "A/x.md", paths)).toBe("Note.md");
  });
  it("knows a note's other names, after real titles", () => {
    const names = aliasMap([{ path: "P/Reza.md", aliases: ["RN", "Boss"] }]);
    const paths = ["P/Reza.md", "Boss.md"];
    expect(resolveLink("rn", paths, names)).toBe("P/Reza.md");
    expect(resolveLink("Boss", paths, names)).toBe("Boss.md");
    expect(resolveLink("rn", ["Boss.md"], names)).toBeNull();
  });
  it("counts Markdown, property and alias links as backlinks", () => {
    const c = { "A.md": "---\naliases: [Alpha one]\n---\n", "D/B.md": "[x](../A.md)", "C.md": "---\nup: \"[[A]]\"\n---\n", "E.md": "[[alpha one]]", "F.md": "about alpha one", "G.md": "[x](nothing) [y](gone.md)" };
    const paths = Object.keys(c);
    const names = aliasMap([{ path: "A.md", aliases: ["Alpha one"] }]);
    expect(backlinks("A.md", c, paths, names).map((m) => m.path)).toEqual(["D/B.md", "C.md", "E.md"]);
    expect(unlinkedMentions("A.md", c, paths, names).map((m) => m.path)).toEqual(["F.md"]);
    expect(outgoing("G.md", c, paths, names)).toEqual([{ target: "gone.md", path: null }]);
    expect(linkMention("about alpha one", 0, "A", ["Alpha one"])).toBe("about [[A|alpha one]]");
  });
});

describe("links after a rename or a move", () => {
  const rename = (from: string, to: string) => (p: string) => (p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p);
  const run = (src: string, at: string, notes: string[], from: string, to: string, files: string[] = [], aliases = new Map<string, string>()) => {
    const move = rename(from, to);
    return relinkText(src, at, move(at), set(notes, files, aliases), set(notes.map(move), files.map(move), new Map([...aliases].map(([k, p]) => [k, move(p)]))), move);
  };

  it("follows a new name and keeps headings, aliases, sizes and the rest", () => {
    const src = "---\nup: \"[[Old]]\"\n---\n[[Old]] [[old#Part|text]] ![[Old#^id]] [m](Old.md#Part) [[Other]] `[[Old]]` | [[Old\\|x]] |";
    expect(run(src, "x.md", ["Old.md", "Other.md", "x.md"], "Old.md", "New (1).md"))
      .toBe("---\nup: \"[[New (1)]]\"\n---\n[[New (1)]] [[New (1)#Part|text]] ![[New (1)#^id]] [m](New%20%281%29.md#Part) [[Other]] `[[Old]]` | [[New (1)\\|x]] |");
  });
  it("leaves a link by name alone when only the folder changes", () => {
    const src = "[[Note]] [[A/Note]] [[A/Note.md]] [r](A/Note.md)";
    expect(run(src, "x.md", ["A/Note.md", "x.md"], "A", "B/C")).toBe("[[Note]] [[B/C/Note]] [[B/C/Note.md]] [r](B/C/Note.md)");
  });
  it("spells out the folder when two notes share the name", () => {
    expect(run("[[One]] [[Two]]", "x.md", ["A/One.md", "B/Two.md", "x.md"], "B/Two.md", "B/One.md")).toBe("[[One]] [[B/One]]");
    // The new name would take over a link that meant another note.
    expect(run("[[One]]", "x.md", ["B/One.md", "C/Two.md", "x.md"], "C/Two.md", "A/One.md")).toBe("[[B/One]]");
  });
  it("mends the moved note's own relative links", () => {
    expect(run("[a](Other.md) ![p](img/p.png) [[Other]] [t](/Top.md)", "A/x.md", ["A/Other.md", "A/x.md", "Top.md"], "A/x.md", "B/x.md", ["A/img/p.png"]))
      .toBe("[a](../A/Other.md) ![p](../A/img/p.png) [[Other]] [t](/Top.md)");
  });
  it("follows pictures and leaves aliases and unknown links as they are", () => {
    expect(run("![[p.png|center]] [[RN]] [[nowhere]] [x](nowhere.md)", "x.md", ["Reza.md", "x.md"], "p.png", "q.png", ["p.png"], new Map([["rn", "Reza.md"]])))
      .toBe("![[q.png|center]] [[RN]] [[nowhere]] [x](nowhere.md)");
    expect(run("[[RN]]", "x.md", ["Reza.md", "x.md"], "Reza.md", "P/Noel.md", [], new Map([["rn", "Reza.md"]]))).toBe("[[RN]]");
  });
  it("updates canvases without touching the rest", () => {
    const src = JSON.stringify({ nodes: [{ id: "1", type: "file", file: "A/Old.md", extra: 1 }, { id: "2", type: "text", text: "see [[Old]]" }], edges: [] }, null, "\t");
    const move = rename("A/Old.md", "A/New.md");
    const out = relinkCanvas(src, "b.canvas", "b.canvas", set(["A/Old.md"]), set(["A/New.md"]), move);
    expect(out).toBe(src.replace("A/Old.md", "A/New.md").replace("[[Old]]", "[[New]]"));
  });
});
