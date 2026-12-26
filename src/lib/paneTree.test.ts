import { expect, it } from "vitest";
import { leavesOf, placesOf, resizeAt, splitAt, without, type PaneLeaf, type PaneNode } from "./paneTree";

const leaf = (id: string): PaneLeaf => ({ id, tabs: [], active: null });
const ids = (n: PaneNode) => leavesOf(n).map((l) => l.id).join("");

it("splits, resizes and closes panes", () => {
  let t: PaneNode = splitAt(leaf("a"), "a", "right", leaf("b"));
  t = splitAt(t, "b", "bottom", leaf("c"));
  t = splitAt(t, "a", "left", leaf("d"));
  expect(ids(t)).toBe("dabc");
  const p = placesOf(t);
  expect(p.panes.get("d")).toEqual({ x: 0, y: 0, w: 0.25, h: 1 });
  expect(p.panes.get("c")).toEqual({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 });
  expect(p.lines.map((l) => l.dir)).toEqual(["row", "row", "col"]);
  t = resizeAt(t, [2], 0, 0.25);
  expect(placesOf(t).panes.get("b")!.h).toBe(0.75);
  t = without(t, "b")!;
  expect(ids(t)).toBe("dac");
  expect(placesOf(t).panes.get("c")).toEqual({ x: 0.5, y: 0, w: 0.5, h: 1 });
  t = without(without(t, "d")!, "c")!;
  expect(t).toEqual(leaf("a"));
  expect(without(t, "a")).toBeNull();
});
