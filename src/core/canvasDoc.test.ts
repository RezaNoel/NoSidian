import { describe, expect, it } from "vitest";
import { anchor, arrange, boardToMarkdown, outlineToBoard, parseBoard, serializeBoard, simplify } from "./canvasDoc";

const OBSIDIAN = JSON.stringify({
  nodes: [
    { id: "g", type: "group", x: -20, y: -20, width: 600, height: 400, label: "Ideas" },
    { id: "a", type: "text", x: 0, y: 0, width: 200, height: 60, text: "# Root idea\nmore" },
    { id: "b", type: "text", x: 300, y: 0, width: 200, height: 60, text: "Child", color: "4" },
    { id: "c", type: "file", x: 300, y: 120, width: 200, height: 60, file: "Notes/Plan.md" },
    { id: "d", type: "link", x: 900, y: 0, width: 200, height: 60, url: "https://example.com" },
    { id: "z", type: "weird", x: 0, y: 0, width: 1, height: 1 },
  ],
  edges: [
    { id: "e1", fromNode: "a", fromSide: "right", toNode: "b", toSide: "left" },
    { id: "e2", fromNode: "a", toNode: "c", label: "see" },
    { id: "e3", fromNode: "a", toNode: "missing" },
  ],
});

describe("JSON Canvas boards", () => {
  it("reads Obsidian canvas files and drops broken parts", () => {
    const b = parseBoard(OBSIDIAN);
    expect(b.nodes.map((n) => n.id)).toEqual(["g", "a", "b", "c", "d"]);
    expect(b.edges.map((e) => e.id)).toEqual(["e1", "e2"]);
    expect(parseBoard("not json")).toEqual({ nodes: [], edges: [] });
    expect(parseBoard("")).toEqual({ nodes: [], edges: [] });
  });

  it("writes standard nodes and keeps drawings in the extra key", () => {
    const b = parseBoard(OBSIDIAN);
    b.nodes.push({ id: "p", type: "pen", x: 5, y: 5, width: 10, height: 10, points: [0, 0, 10, 10], stroke: 3, color: "#ff0000" });
    b.edges.push({ id: "e9", fromNode: "a", toNode: "p" }, { id: "e10", x1: 0, y1: 0, x2: 50, y2: 50 });
    const text = serializeBoard(b);
    const raw = JSON.parse(text);
    expect(raw.nodes.map((n: { id: string }) => n.id)).toEqual(["g", "a", "b", "c", "d"]);
    expect(raw.edges.map((e: { id: string }) => e.id)).toEqual(["e1", "e2"]);
    expect(raw.nosidian.nodes[0].id).toBe("p");
    expect(raw.nosidian.edges.map((e: { id: string }) => e.id)).toEqual(["e9", "e10"]);
    const again = parseBoard(text);
    expect(again.nodes).toHaveLength(6);
    expect(again.edges).toHaveLength(4);
    expect(again.nodes.find((n) => n.id === "p")?.points).toEqual([0, 0, 10, 10]);
  });

  it("turns a board into a Markdown outline", () => {
    const md = boardToMarkdown(parseBoard(OBSIDIAN), "My board");
    expect(md).toBe("# My board\n\n- https://example.com\n\n## Ideas\n\n- Root idea\n  more\n  - Child\n  - [[Notes/Plan]]\n");
  });

  it("lays out an outline as linked cards", () => {
    const b = outlineToBoard({ text: "Root", children: [{ text: "A", children: [{ text: "A1", children: [] }] }, { text: "B", children: [] }] });
    expect(b.nodes).toHaveLength(4);
    expect(b.edges).toHaveLength(3);
    const md = boardToMarkdown(b, "x");
    expect(md).toContain("- Root\n  - A\n    - A1\n  - B");
  });

  it("anchors arrows on the facing side and thins pen strokes", () => {
    expect(anchor({ x: 0, y: 0, width: 100, height: 50 }, undefined, { x: 500, y: 20 })).toMatchObject({ x: 100, y: 25, side: "right" });
    expect(anchor({ x: 0, y: 0, width: 100, height: 50 }, "top", { x: 500, y: 20 })).toMatchObject({ x: 50, y: 0 });
    expect(simplify([0, 0, 0.1, 0.1, 0.2, 0.2, 5, 5, 10, 10])).toEqual([0, 0, 5, 5, 10, 10]);
  });
});

describe("arrange", () => {
  const box = (id: string, x: number, y: number, width = 100, height = 50) => ({ id, x, y, width, height });
  it("lines up, spreads and stacks", () => {
    const b = [box("a", 0, 0), box("b", 130, 40, 50), box("c", 400, 10)];
    expect([...arrange(b, "right").values()].map((p) => p.x)).toEqual([400, 450, 400]);
    expect([...arrange(b, "space-x").values()].map((p) => p.x)).toEqual([0, 225, 400]);
    expect([...arrange(b, "column").values()].map((p) => [p.x, p.y])).toEqual([[0, 0], [0, 180], [0, 90]]);
    expect([...arrange(b, "grid").values()].map((p) => [p.x, p.y])).toEqual([[0, 0], [0, 90], [140, 0]]);
  });
});

it("keeps what it does not know, backgrounds and the lock", () => {
  const src = { nodes: [{ id: "g", type: "group", x: 0, y: 0, width: 10, height: 10, label: "G", background: "a.png", backgroundStyle: "repeat", styleAttributes: { x: 1 } }], edges: [], metadata: { v: 2 }, nosidian: { version: 1, nodes: [], edges: [], locked: true } };
  const b = parseBoard(JSON.stringify(src));
  expect(b.locked).toBe(true);
  expect(JSON.parse(serializeBoard(b))).toEqual(src);
});
