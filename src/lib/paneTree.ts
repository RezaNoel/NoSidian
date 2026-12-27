// The layout of the note area: a tree of rows and columns with panes at its
// leaves. Each pane has its own tabs. Pure functions; state/panes.ts keeps it.
export interface PaneLeaf { id: string; tabs: string[]; active: string | null; pins?: string[]; stacked?: boolean }
export interface PaneSplit { dir: "row" | "col"; sizes: number[]; kids: PaneNode[] }
export type PaneNode = PaneLeaf | PaneSplit;
export type Side = "left" | "right" | "top" | "bottom";

export const isSplit = (n: PaneNode): n is PaneSplit => "kids" in n;

export function leavesOf(n: PaneNode): PaneLeaf[] {
  return isSplit(n) ? n.kids.flatMap(leavesOf) : [n];
}

const even = (n: number) => Array.from({ length: n }, () => 1 / n);

/** Put `leaf` beside the pane `at`; the two share its place. */
export function splitAt(n: PaneNode, at: string, side: Side, leaf: PaneLeaf): PaneNode {
  const dir = side === "left" || side === "right" ? "row" : "col";
  const first = side === "left" || side === "top";
  if (!isSplit(n)) return n.id === at ? { dir, sizes: even(2), kids: first ? [leaf, n] : [n, leaf] } : n;
  const i = n.kids.findIndex((k) => !isSplit(k) && k.id === at);
  if (i >= 0 && n.dir === dir) {
    const kids = [...n.kids], sizes = [...n.sizes];
    const half = sizes[i] / 2;
    kids.splice(first ? i : i + 1, 0, leaf);
    sizes.splice(i, 1, half, half);
    return { dir, sizes, kids };
  }
  return { ...n, kids: n.kids.map((k) => splitAt(k, at, side, leaf)) };
}

/** Take a pane out; its neighbours grow into the space. Null when it was the last. */
export function without(n: PaneNode, id: string): PaneNode | null {
  if (!isSplit(n)) return n.id === id ? null : n;
  const kids: PaneNode[] = [], sizes: number[] = [];
  n.kids.forEach((k, i) => {
    const next = without(k, id);
    if (!next) return;
    // A row left with one row inside it becomes that row's parts.
    if (isSplit(next) && next.dir === n.dir) next.kids.forEach((x, j) => { kids.push(x); sizes.push(n.sizes[i] * next.sizes[j]); });
    else { kids.push(next); sizes.push(n.sizes[i]); }
  });
  if (!kids.length) return null;
  if (kids.length === 1) return kids[0];
  const sum = sizes.reduce((a, b) => a + b, 0) || 1;
  return { dir: n.dir, kids, sizes: sizes.map((s) => s / sum) };
}

export function mapLeaves(n: PaneNode, fn: (l: PaneLeaf) => PaneLeaf): PaneNode {
  return isSplit(n) ? { ...n, kids: n.kids.map((k) => mapLeaves(k, fn)) } : fn(n);
}

export interface Rect { x: number; y: number; w: number; h: number }
/** Places of the panes and of the lines between them, as fractions of the area. */
export function placesOf(root: PaneNode): { panes: Map<string, Rect>; lines: { key: string; path: number[]; at: number; dir: "row" | "col"; rect: Rect; span: number }[] } {
  const panes = new Map<string, Rect>();
  const lines: ReturnType<typeof placesOf>["lines"] = [];
  const walk = (n: PaneNode, r: Rect, path: number[]) => {
    if (!isSplit(n)) { panes.set(n.id, r); return; }
    let off = 0;
    n.kids.forEach((k, i) => {
      const s = n.sizes[i] ?? 1 / n.kids.length;
      walk(k, n.dir === "row" ? { x: r.x + off * r.w, y: r.y, w: s * r.w, h: r.h } : { x: r.x, y: r.y + off * r.h, w: r.w, h: s * r.h }, [...path, i]);
      off += s;
      if (i < n.kids.length - 1) lines.push({
        key: [...path, i].join("."), path, at: i, dir: n.dir, span: n.dir === "row" ? r.w : r.h,
        rect: n.dir === "row" ? { x: r.x + off * r.w, y: r.y, w: 0, h: r.h } : { x: r.x, y: r.y + off * r.h, w: r.w, h: 0 },
      });
    });
  };
  walk(root, { x: 0, y: 0, w: 1, h: 1 }, []);
  return { panes, lines };
}

const LEAST = 0.12;
/** Move the line after part `at` of the split at `path` by a fraction of that split. */
export function resizeAt(n: PaneNode, path: number[], at: number, by: number): PaneNode {
  if (!isSplit(n)) return n;
  if (path.length) return { ...n, kids: n.kids.map((k, i) => (i === path[0] ? resizeAt(k, path.slice(1), at, by) : k)) };
  const sizes = [...n.sizes];
  const both = sizes[at] + sizes[at + 1];
  const least = Math.min(LEAST, both / 2);
  sizes[at] = Math.max(least, Math.min(both - least, sizes[at] + by));
  sizes[at + 1] = both - sizes[at];
  return { ...n, sizes };
}
