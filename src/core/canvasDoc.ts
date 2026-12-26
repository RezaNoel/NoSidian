// Boards: Obsidian-compatible JSON Canvas files (.canvas) plus a drawing
// layer. Cards, notes, links, groups and the arrows between them are written
// as standard JSON Canvas `nodes` and `edges`, so Obsidian and other canvas
// apps open the same file. Hand drawing, shapes and free text live in an
// extra `nosidian` key that other apps ignore.
//
// Spec: https://jsoncanvas.org/spec/1.0/

export type CardType = "text" | "file" | "link" | "group";
export type ShapeType = "rect" | "ellipse" | "diamond" | "label" | "pen";
export type Side = "top" | "right" | "bottom" | "left";

export interface BoardNode {
  id: string;
  type: CardType | ShapeType;
  x: number;
  y: number;
  width: number;
  height: number;
  /** JSON Canvas colour: "1"-"6" or "#rrggbb". */
  color?: string;
  text?: string;
  file?: string;
  subpath?: string;
  url?: string;
  label?: string;
  /** Pen: points relative to x/y, flattened [x0, y0, x1, y1, ...]. */
  points?: number[];
  /** Stroke width for shapes and pen lines. */
  stroke?: number;
  /** Shapes: filled with a soft tint of the colour. */
  fill?: boolean;
  /** Free text: font size in px. */
  size?: number;
  /** Groups: a picture from the vault behind the cards, and how it fills the group. */
  background?: string;
  backgroundStyle?: "cover" | "ratio" | "repeat";
  /** What other apps wrote here; kept as it is. */
  more?: Record<string, unknown>;
}

export interface BoardEdge {
  id: string;
  fromNode?: string;
  fromSide?: Side;
  toNode?: string;
  toSide?: Side;
  /** Free ends when the arrow is not tied to a node. */
  x1?: number; y1?: number; x2?: number; y2?: number;
  fromEnd?: "none" | "arrow";
  toEnd?: "none" | "arrow";
  color?: string;
  label?: string;
  stroke?: number;
  more?: Record<string, unknown>;
}

export interface Board {
  nodes: BoardNode[];
  edges: BoardEdge[];
  /** Nothing on the board can be changed until it is unlocked. */
  locked?: boolean;
  more?: Record<string, unknown>;
}

export const CARD_TYPES: readonly string[] = ["text", "file", "link", "group"];
export const isCard = (n: BoardNode) => CARD_TYPES.includes(n.type);

/** JSON Canvas preset colours (red, orange, yellow, green, cyan, purple). */
export const PRESET_COLORS: Record<string, string> = { "1": "#e5484d", "2": "#f08c3a", "3": "#e2b53e", "4": "#45a557", "5": "#3fa8c4", "6": "#8b6fd6" };
export const colorValue = (c: string | undefined, fallback: string) => (c ? PRESET_COLORS[c] ?? c : fallback);

let seq = 0;
export const newId = () => `${Date.now().toString(16)}${(seq++ % 4096).toString(16).padStart(3, "0")}${Math.random().toString(16).slice(2, 6)}`;

const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const str = (v: unknown) => (typeof v === "string" ? v : undefined);
const SIDES: Side[] = ["top", "right", "bottom", "left"];
const side = (v: unknown) => (SIDES.includes(v as Side) ? (v as Side) : undefined);
const end = (v: unknown) => (v === "arrow" || v === "none" ? v : undefined);

const NODE_KEYS = ["id", "type", "x", "y", "width", "height", "color", "text", "file", "subpath", "url", "label", "points", "stroke", "fill", "size", "background", "backgroundStyle"];
const EDGE_KEYS = ["id", "fromNode", "fromSide", "toNode", "toSide", "x1", "y1", "x2", "y2", "fromEnd", "toEnd", "color", "label", "stroke"];
/** Keys this app does not know. */
const others = (o: Record<string, unknown>, known: string[]): { more?: Record<string, unknown> } => {
  const list = Object.entries(o).filter(([k]) => !known.includes(k));
  return list.length ? { more: Object.fromEntries(list) } : {};
};

function readNode(o: Record<string, unknown>): BoardNode | null {
  const type = str(o.type);
  if (!type || !["text", "file", "link", "group", "rect", "ellipse", "diamond", "label", "pen"].includes(type)) return null;
  const n: BoardNode = { id: str(o.id) || newId(), type: type as BoardNode["type"], x: num(o.x), y: num(o.y), width: Math.max(1, num(o.width, 240)), height: Math.max(1, num(o.height, 120)), ...others(o, NODE_KEYS) };
  for (const k of ["color", "text", "file", "subpath", "url", "label", "background"] as const) { const v = str(o[k]); if (v !== undefined) n[k] = v; }
  if (Array.isArray(o.points)) n.points = o.points.filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  if (typeof o.stroke === "number") n.stroke = o.stroke;
  if (typeof o.fill === "boolean") n.fill = o.fill;
  if (typeof o.size === "number") n.size = o.size;
  if (o.backgroundStyle === "cover" || o.backgroundStyle === "ratio" || o.backgroundStyle === "repeat") n.backgroundStyle = o.backgroundStyle;
  if (n.type === "text" && n.text === undefined) n.text = "";
  return n;
}

function readEdge(o: Record<string, unknown>): BoardEdge {
  const e: BoardEdge = { id: str(o.id) || newId(), ...others(o, EDGE_KEYS) };
  const fn = str(o.fromNode), tn = str(o.toNode);
  if (fn) e.fromNode = fn;
  if (tn) e.toNode = tn;
  const fs = side(o.fromSide), ts = side(o.toSide);
  if (fs) e.fromSide = fs;
  if (ts) e.toSide = ts;
  for (const k of ["x1", "y1", "x2", "y2", "stroke"] as const) if (typeof o[k] === "number") e[k] = o[k] as number;
  const fe = end(o.fromEnd), te = end(o.toEnd);
  if (fe) e.fromEnd = fe;
  if (te) e.toEnd = te;
  const c = str(o.color), l = str(o.label);
  if (c) e.color = c;
  if (l) e.label = l;
  return e;
}

/** Read a .canvas file. Bad or empty input gives an empty board. */
export function parseBoard(text: string): Board {
  let raw: Record<string, unknown> = {};
  try { const v = JSON.parse(text || "{}"); if (v && typeof v === "object") raw = v; } catch { /* empty board */ }
  const extra = (raw.nosidian && typeof raw.nosidian === "object" ? raw.nosidian : {}) as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") as Record<string, unknown>[] : []);
  const nodes = [...list(raw.nodes), ...list(extra.nodes)].map(readNode).filter((n): n is BoardNode => !!n);
  const ids = new Set(nodes.map((n) => n.id));
  const edges = [...list(raw.edges), ...list(extra.edges)].map(readEdge)
    .filter((e) => (e.fromNode ? ids.has(e.fromNode) : e.x1 !== undefined) && (e.toNode ? ids.has(e.toNode) : e.x2 !== undefined));
  return { nodes, edges, ...(extra.locked === true ? { locked: true } : {}), ...others(raw, ["nodes", "edges", "nosidian"]) };
}

const round = (v: number) => Math.round(v);

/** Write a board as JSON Canvas (tab-indented, like Obsidian). */
export function serializeBoard(b: Board): string {
  const cardIds = new Set(b.nodes.filter(isCard).map((n) => n.id));
  const nodes: Record<string, unknown>[] = [];
  const extraNodes: Record<string, unknown>[] = [];
  // Groups first so they sit under the cards they hold.
  const ordered = [...b.nodes.filter((n) => n.type === "group"), ...b.nodes.filter((n) => n.type !== "group")];
  for (const n of ordered) {
    const o: Record<string, unknown> = { ...n.more, id: n.id, type: n.type, x: round(n.x), y: round(n.y), width: round(n.width), height: round(n.height) };
    if (n.color) o.color = n.color;
    if (n.type === "text") o.text = n.text ?? "";
    if (n.type === "file") { o.file = n.file ?? ""; if (n.subpath) o.subpath = n.subpath; }
    if (n.type === "link") o.url = n.url ?? "";
    if (n.type === "group") {
      if (n.label) o.label = n.label;
      if (n.background) { o.background = n.background; if (n.backgroundStyle) o.backgroundStyle = n.backgroundStyle; }
    }
    if (!isCard(n)) {
      if (n.text) o.text = n.text;
      if (n.points) o.points = n.points.map((v) => Math.round(v * 10) / 10);
      if (n.stroke) o.stroke = n.stroke;
      if (n.fill) o.fill = true;
      if (n.size) o.size = n.size;
      extraNodes.push(o);
    } else nodes.push(o);
  }
  const edges: Record<string, unknown>[] = [];
  const extraEdges: Record<string, unknown>[] = [];
  for (const e of b.edges) {
    const o: Record<string, unknown> = { ...e.more, id: e.id };
    if (e.fromNode) { o.fromNode = e.fromNode; if (e.fromSide) o.fromSide = e.fromSide; } else { o.x1 = round(e.x1 ?? 0); o.y1 = round(e.y1 ?? 0); }
    if (e.fromEnd && e.fromEnd !== "none") o.fromEnd = e.fromEnd;
    if (e.toNode) { o.toNode = e.toNode; if (e.toSide) o.toSide = e.toSide; } else { o.x2 = round(e.x2 ?? 0); o.y2 = round(e.y2 ?? 0); }
    if (e.toEnd === "none") o.toEnd = "none";
    if (e.color) o.color = e.color;
    if (e.label) o.label = e.label;
    if (e.stroke) o.stroke = e.stroke;
    const standard = !!e.fromNode && !!e.toNode && cardIds.has(e.fromNode) && cardIds.has(e.toNode);
    (standard ? edges : extraEdges).push(o);
  }
  const out: Record<string, unknown> = { ...b.more, nodes, edges };
  if (extraNodes.length || extraEdges.length || b.locked) out.nosidian = { version: 1, nodes: extraNodes, edges: extraEdges, ...(b.locked ? { locked: true } : {}) };
  return JSON.stringify(out, null, "\t") + "\n";
}

export interface Box { x: number; y: number; width: number; height: number }
export const contains = (outer: Box, inner: Box) => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;
export const center = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

/** Point on a node's side, or the side facing `toward` when none is set. */
export function anchor(n: Box, s: Side | undefined, toward: { x: number; y: number }): { x: number; y: number; side: Side } {
  const c = center(n);
  let sd = s;
  if (!sd) {
    const dx = (toward.x - c.x) / Math.max(1, n.width), dy = (toward.y - c.y) / Math.max(1, n.height);
    sd = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "bottom" : "top";
  }
  switch (sd) {
    case "top": return { x: c.x, y: n.y, side: sd };
    case "bottom": return { x: c.x, y: n.y + n.height, side: sd };
    case "left": return { x: n.x, y: c.y, side: sd };
    default: return { x: n.x + n.width, y: c.y, side: sd };
  }
}

/** Bounding box of every node and free arrow end (null for an empty board). */
export function boardBounds(b: Board): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (x: number, y: number) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const n of b.nodes) { grow(n.x, n.y); grow(n.x + n.width, n.y + n.height); }
  for (const e of b.edges) { if (e.x1 !== undefined) grow(e.x1, e.y1 ?? 0); if (e.x2 !== undefined) grow(e.x2, e.y2 ?? 0); }
  return Number.isFinite(x0) ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null;
}

const firstLine = (s: string) => s.split("\n").map((l) => l.replace(/^#+\s*/, "").trim()).find(Boolean) ?? "";

/** What a card says in one line (for outlines and accessible lists). */
export function nodeLabel(n: BoardNode): string {
  switch (n.type) {
    case "file": return `[[${(n.file ?? "").replace(/\.md$/i, "")}${n.subpath ?? ""}]]`;
    case "link": return n.url ?? "";
    case "group": return n.label ?? "";
    default: return firstLine(n.text ?? "");
  }
}

/**
 * Turn a board into a Markdown outline: each group becomes a heading, arrows
 * become nesting (a card under the card that points at it), and cards with no
 * arrow into them start a branch. Text cards keep their full text.
 */
export function boardToMarkdown(b: Board, title: string): string {
  const out = [`# ${title}`, ""];
  const items = b.nodes.filter((n) => n.type !== "pen");
  const byId = new Map(items.map((n) => [n.id, n]));
  const groups = items.filter((n) => n.type === "group").sort((a, c) => a.y - c.y || a.x - c.x);
  const groupOf = (n: BoardNode) => groups.filter((g) => g !== n && contains(g, n)).sort((a, c) => a.width * a.height - c.width * c.height)[0];
  const kids = new Map<string, BoardNode[]>();
  const hasParent = new Set<string>();
  for (const e of b.edges) {
    if (!e.fromNode || !e.toNode || e.fromNode === e.toNode) continue;
    const a = byId.get(e.fromNode), c = byId.get(e.toNode);
    if (!a || !c || a.type === "group" || c.type === "group" || hasParent.has(c.id)) continue;
    hasParent.add(c.id);
    kids.set(a.id, [...(kids.get(a.id) ?? []), c]);
  }
  for (const list of kids.values()) list.sort((a, c) => a.y - c.y || a.x - c.x);
  const seen = new Set<string>();
  const emit = (n: BoardNode, depth: number) => {
    if (seen.has(n.id)) return;
    seen.add(n.id);
    const pad = "  ".repeat(depth);
    const text = n.type === "text" || n.type === "label" || n.type === "rect" || n.type === "ellipse" || n.type === "diamond" ? (n.text ?? "").trim() : nodeLabel(n);
    if (text) {
      const [head, ...more] = text.split("\n");
      out.push(`${pad}- ${head.replace(/^#+\s*/, "")}`);
      for (const l of more) out.push(l.trim() ? `${pad}  ${l}` : "");
    }
    for (const k of kids.get(n.id) ?? []) emit(k, text ? depth + 1 : depth);
  };
  const roots = (inGroup: BoardNode | undefined) => items
    .filter((n) => n.type !== "group" && !hasParent.has(n.id) && groupOf(n) === inGroup)
    .sort((a, c) => a.y - c.y || a.x - c.x);
  for (const n of roots(undefined)) emit(n, 0);
  for (const g of groups) {
    const list = roots(g);
    if (!list.length && !g.label) continue;
    if (out[out.length - 1] !== "") out.push("");
    out.push(`## ${g.label || "Group"}`, "");
    for (const n of list) emit(n, 0);
  }
  // Cards only reachable through a loop of arrows.
  for (const n of items) if (n.type !== "group" && !seen.has(n.id)) emit(n, 0);
  while (out.length && out[out.length - 1] === "") out.pop();
  return out.join("\n") + "\n";
}

export interface OutlineNode { text: string; children: OutlineNode[] }

/** Lay out an outline (a mind map) as cards joined by arrows, left to right. */
export function outlineToBoard(root: OutlineNode): Board {
  const nodes: BoardNode[] = [];
  const edges: BoardEdge[] = [];
  const W = 220, H = 60, GX = 90, GY = 24;
  let row = 0;
  const place = (n: OutlineNode, depth: number): BoardNode => {
    const card: BoardNode = { id: newId(), type: "text", x: depth * (W + GX), y: 0, width: W, height: H, text: depth === 0 ? `# ${n.text}` : n.text };
    if (depth === 1) card.color = String(((nodes.filter((x) => x.x === W + GX).length) % 6) + 1);
    nodes.push(card);
    const kids = n.children.map((c) => place(c, depth + 1));
    card.y = kids.length ? (kids[0].y + kids[kids.length - 1].y) / 2 : row++ * (H + GY);
    for (const k of kids) edges.push({ id: newId(), fromNode: card.id, fromSide: "right", toNode: k.id, toSide: "left" });
    return card;
  };
  place(root, 0);
  return { nodes, edges };
}

/** Distance from point p to segment a-b. */
export function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Drop pen points closer than `min` to the previous one (keeps files small). */
export function simplify(points: number[], min = 1.5): number[] {
  if (points.length <= 4) return points;
  const out = [points[0], points[1]];
  for (let i = 2; i < points.length - 2; i += 2) {
    if (Math.hypot(points[i] - out[out.length - 2], points[i + 1] - out[out.length - 1]) >= min) out.push(points[i], points[i + 1]);
  }
  out.push(points[points.length - 2], points[points.length - 1]);
  return out;
}

/** Smooth SVG path through pen points (quadratic curves through midpoints). */
export function penPath(points: number[], ox = 0, oy = 0): string {
  if (points.length < 2) return "";
  const p = (i: number) => `${(points[i] + ox).toFixed(1)},${(points[i + 1] + oy).toFixed(1)}`;
  if (points.length <= 4) return `M${p(0)} L${p(points.length - 2)}`;
  let d = `M${p(0)}`;
  for (let i = 2; i < points.length - 2; i += 2) {
    const mx = (points[i] + points[i + 2]) / 2 + ox, my = (points[i + 1] + points[i + 3]) / 2 + oy;
    d += ` Q${p(i)} ${mx.toFixed(1)},${my.toFixed(1)}`;
  }
  return d + ` L${p(points.length - 2)}`;
}

export type Arrange = "left" | "center" | "right" | "top" | "middle" | "bottom" | "space-x" | "space-y" | "row" | "column" | "grid";
const GAP = 40;

/** Where boxes go when they are lined up, spread evenly, or put in a row, a column or a grid. */
export function arrange<T extends Box & { id: string }>(boxes: T[], how: Arrange): Map<string, { x: number; y: number }> {
  const out = new Map(boxes.map((b) => [b.id, { x: b.x, y: b.y }]));
  if (boxes.length < 2) return out;
  const x0 = Math.min(...boxes.map((b) => b.x)), x1 = Math.max(...boxes.map((b) => b.x + b.width));
  const y0 = Math.min(...boxes.map((b) => b.y)), y1 = Math.max(...boxes.map((b) => b.y + b.height));
  const set = (b: T, p: Partial<{ x: number; y: number }>) => { Object.assign(out.get(b.id)!, p); };
  const byX = [...boxes].sort((a, b) => a.x - b.x || a.y - b.y), byY = [...boxes].sort((a, b) => a.y - b.y || a.x - b.x);
  switch (how) {
    case "left": for (const b of boxes) set(b, { x: x0 }); break;
    case "center": for (const b of boxes) set(b, { x: (x0 + x1 - b.width) / 2 }); break;
    case "right": for (const b of boxes) set(b, { x: x1 - b.width }); break;
    case "top": for (const b of boxes) set(b, { y: y0 }); break;
    case "middle": for (const b of boxes) set(b, { y: (y0 + y1 - b.height) / 2 }); break;
    case "bottom": for (const b of boxes) set(b, { y: y1 - b.height }); break;
    case "space-x": {
      const gap = (x1 - x0 - boxes.reduce((n, b) => n + b.width, 0)) / (boxes.length - 1);
      let x = x0;
      for (const b of byX) { set(b, { x }); x += b.width + gap; }
      break;
    }
    case "space-y": {
      const gap = (y1 - y0 - boxes.reduce((n, b) => n + b.height, 0)) / (boxes.length - 1);
      let y = y0;
      for (const b of byY) { set(b, { y }); y += b.height + gap; }
      break;
    }
    case "row": { let x = x0; for (const b of byX) { set(b, { x, y: y0 }); x += b.width + GAP; } break; }
    case "column": { let y = y0; for (const b of byY) { set(b, { x: x0, y }); y += b.height + GAP; } break; }
    case "grid": {
      // Reading order: rows first, by where the cards are now.
      const n = Math.ceil(Math.sqrt(boxes.length)), w = Math.max(...boxes.map((b) => b.width)), h = Math.max(...boxes.map((b) => b.height));
      const rows: T[] = [];
      for (let i = 0; i < byY.length; i += n) rows.push(...byY.slice(i, i + n).sort((a, b) => a.x - b.x));
      rows.forEach((b, i) => set(b, { x: x0 + (i % n) * (w + GAP), y: y0 + Math.floor(i / n) * (h + GAP) }));
    }
  }
  return out;
}
