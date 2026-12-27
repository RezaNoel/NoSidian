import { describe, expect, it } from "vitest";
import { findAnchor, sectionOf, splitTarget } from "./anchors";
import { headings, linkName, renderMarkdown, taskLines, toggleTask } from "./markdown";
import { withoutComments } from "./noteParts";
import { findTables } from "./tables";

const note = `---
a: 1
---
# Guide
Intro text ^intro

## What's new? (v1.2)
- one
- two ^two
  - under two
- three

### Q&A: more
Text

## Chapter
### Part
second part

| a | b |
|---|---|
| 1 | 2 |

^table

\`\`\`
code

^notid
\`\`\`
^code

## [[Books/Dune|Dune]] notes
last`;

describe("headings and blocks a link points to", () => {
  it("splits a target", () => {
    expect(splitTarget("Note#A#B")).toEqual({ name: "Note", frag: "A#B" });
    expect(splitTarget("#^x")).toEqual({ name: "", frag: "^x" });
    expect(linkName("#Plan")).toBe("Plan");
    expect(linkName("Dir/Note#A#^b")).toBe("Note › A › b");
  });
  it("finds headings with punctuation however the link writes them", () => {
    for (const f of ["What's new? (v1.2)", "what's new v1.2", "whats-new-v12", "What's new? (v1 2)"]) expect(findAnchor(note, f)?.line, f).toBe(6);
    expect(findAnchor(note, "Q&A more")?.line).toBe(12);
    expect(findAnchor(note, "Chapter#Part")?.line).toBe(16);
    expect(findAnchor(note, "Dune notes")).toMatchObject({ id: "h-dune-notes" });
    expect(findAnchor(note, "Nope")).toBeNull();
  });
  it("gives each heading the id it has on the page", () => {
    const html = renderMarkdown(note);
    for (const h of headings(note)) expect(html).toContain(`id="h-${h.slug}"`);
  });
  it("cuts out a section or a block", () => {
    expect(sectionOf(note, "Q&A: more")).toBe("### Q&A: more\nText\n");
    expect(sectionOf(note, "^intro")).toBe("Intro text ^intro");
    expect(sectionOf(note, "^two")).toBe("- two ^two\n  - under two");
    expect(sectionOf(note, "^TABLE")).toBe("| a | b |\n|---|---|\n| 1 | 2 |");
    expect(sectionOf(note, "^code")).toBe("```\ncode\n\n^notid\n```");
    expect(sectionOf(note, "^notid")).toBeNull();
    expect(sectionOf(note, "")).toBe(note);
  });
});

describe("what the reading view leaves out", () => {
  it("hides block ids and keeps a place to scroll to", () => {
    const html = renderMarkdown(note);
    const text = html.replace(/<[^>]+>/g, "");
    for (const id of ["^intro", "^two", "^table", "^code"]) expect(text).not.toContain(id);
    for (const id of ["b-intro", "b-two", "b-table", "b-code"]) expect(html).toContain(`id="${id}"`);
    expect(text).toContain("^notid");
    expect(html).toContain("<table>");
  });
  it("leaves powers and other carets alone", () => {
    for (const s of ["x^2 and 3 ^2 more", "a ^b\nstill the same paragraph", "`x ^2`", "| 10 ^2 |\n|---|"]) expect(renderMarkdown(s)).toContain("^");
  });
  it("hides %%comments%%, not code", () => {
    expect(renderMarkdown("one %%secret%% two")).toContain("one  two");
    expect(renderMarkdown("a\n\n%%\nsecret\n\n- [ ] x\n%%\n\nb")).not.toMatch(/secret|checkbox|%%/);
    expect(renderMarkdown("`%%kept%%`")).toContain("%%kept%%");
    expect(renderMarkdown("```mermaid\n%% kept\ngraph TD\n```\n\n%% open")).toContain("%% open");
    expect(withoutComments("- a\n%% x %%\n- b")).toBe("- a\n- b");
  });
  it("ticks the right task and table after a comment", () => {
    const src = "%%\n- [ ] hidden\n| a |\n|---|\n%%\n- [ ] shown\n\n| b |\n|---|\n";
    expect(taskLines(src)).toEqual([5]);
    expect(toggleTask(src, 0, true)).toContain("- [x] shown");
    expect(findTables(src).map((t) => t.header)).toEqual([["b"]]);
  });
});
