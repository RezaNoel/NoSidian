import { describe, expect, it } from "vitest";
import { addChild, addSibling, mapToMarkdown, moveNode, parseMap, removeNode, renameNode, toggleTask } from "./mindmapDoc";

const NOTE = `---
tags: [x]
---

# Plan

Intro text.

- Alpha
  - A1
  - A2
- Beta

## Later

- [ ] Gamma
`;

describe("mind map document", () => {
  it("parses headings and nested lists with line ranges", () => {
    const d = parseMap(NOTE, "Plan note");
    expect(d.bodyStart).toBe(3);
    const plan = d.root.children[0];
    expect(plan.text).toBe("Plan");
    expect(plan.children.map((c) => c.text)).toEqual(["Alpha", "Beta", "Later"]);
    const alpha = plan.children[0];
    expect(alpha.children.map((c) => c.text)).toEqual(["A1", "A2"]);
    expect(d.lines[alpha.end]).toBe("  - A2");
    const later = plan.children[2];
    expect(later.children[0].task).toBe(true);
  });

  it("renames, adds and removes without touching other lines", () => {
    let d = parseMap(NOTE, "n");
    const alpha = d.root.children[0].children[0];
    const renamed = renameNode(d, alpha.id, "Alpha **bold**")!;
    expect(renamed).toContain("- Alpha **bold**\n  - A1");
    d = parseMap(renamed, "n");
    const child = addChild(d, d.root.children[0].children[0].id, "A3")!;
    expect(child.content).toContain("  - A2\n  - A3\n- Beta");
    d = parseMap(child.content, "n");
    const sib = addSibling(d, d.root.children[0].children[1].id, "Between")!;
    expect(sib.content).toContain("- Beta\n- Between\n\n## Later");
    d = parseMap(sib.content, "n");
    const later = d.root.children[0].children.find((c) => c.text === "Later")!;
    const kid = addChild(d, later.id, "Delta")!;
    expect(kid.content).toContain("- [ ] Gamma\n- [ ] Delta");
    d = parseMap(kid.content, "n");
    const removed = removeNode(d, d.root.children[0].children[0].id)!;
    expect(removed).not.toContain("A1");
    expect(removed).toContain("Intro text.\n\n- Beta");
  });

  it("adds a child under a heading that has sub-headings before them", () => {
    const d = parseMap(NOTE, "n");
    const r = addChild(d, d.root.children[0].id, "New")!;
    expect(r.content).toContain("- Beta\n- New\n\n## Later");
  });

  it("adds a first child to an empty note and to a heading with no list", () => {
    let d = parseMap("", "Empty");
    let r = addChild(d, "root", "First")!;
    expect(parseMap(r.content, "Empty").root.children[0].text).toBe("First");
    d = parseMap("# Head\n\nSome text\n", "x");
    r = addChild(d, d.root.children[0].id, "Kid")!;
    expect(parseMap(r.content, "x").root.children[0].children[0].text).toBe("Kid");
  });

  it("moves a branch with its children and re-indents them", () => {
    const d = parseMap(NOTE, "n");
    const alpha = d.root.children[0].children[0];
    const beta = d.root.children[0].children[1];
    const r = moveNode(d, alpha.id, beta.id, "child", "n")!;
    expect(r.content).toContain("- Beta\n  - Alpha\n    - A1\n    - A2");
    const d2 = parseMap(NOTE, "n");
    const a2 = d2.root.children[0].children[0].children[1];
    const r2 = moveNode(d2, a2.id, d2.root.children[0].children[0].id, "before", "n")!;
    expect(r2.content).toContain("- A2\n- Alpha\n  - A1");
    expect(moveNode(d, alpha.id, alpha.children[0].id, "child", "n")).toBeNull();
  });

  it("toggles tasks and exports an outline", () => {
    const d = parseMap(NOTE, "n");
    const g = d.root.children[0].children[2].children[0];
    expect(toggleTask(d, g.id)).toContain("- [x] Gamma");
    expect(mapToMarkdown(d.root)).toContain("# n\n\n- Plan\n  - Alpha\n    - A1");
  });

  it("ignores lists inside code fences", () => {
    const d = parseMap("- a\n```\n- not\n```\n- b\n", "n");
    expect(d.root.children.map((c) => c.text)).toEqual(["a", "b"]);
  });
});
