// Force layout for the graph view, kept apart from the canvas so it can be
// tested. One call to `tick` moves the nodes one frame.
//
// - Repulsion uses a Barnes-Hut quadtree once the graph is big, so a vault of
//   thousands of notes costs n·log n per frame instead of n².
// - Links pull with a strength split by degree (as in d3-force): a hub with
//   fifty links is not yanked by each of them, its small neighbours move to it.
// - Collision keeps a minimum gap between nodes, so they push each other apart
//   instead of piling up.
// - Speed is capped and damped, so nothing jumps or flies off, and pinned
//   nodes (dropped by hand, or held under the pointer) do not move at all.

export interface SimNode {
  x: number; y: number; vx: number; vy: number;
  /** Drawn radius, for collision. */
  r: number;
  /** Number of links. */
  deg: number;
  /** Stays where it is: dropped by hand or held under the pointer. */
  pinned?: boolean;
}
export interface SimLink<T extends SimNode = SimNode> { a: T; b: T }

export interface TickParams {
  alpha: number;
  repulsion: number;
  linkDistance: number;
  /** Pull towards the centre (or the node's anchor), already scaled. */
  pull: number;
  layout: "network" | "islands" | "ring";
  /** Where a node is pulled to in the islands layout. */
  anchor?: (n: SimNode) => [number, number];
  /** Extra free space kept between the edges of two nodes. */
  spacing: number;
}

/** Share of the speed kept from one frame to the next. */
const KEEP = 0.58;
/** Repulsion is ignored past this distance (squared), as before. */
const CUTOFF2 = 600 * 600;
/** Quadtree accuracy: a cell this small for its distance counts as one body. */
const THETA2 = 0.81;
/** Below this many nodes the exact pairwise loop is cheaper than a tree. */
const TREE_FROM = 300;

/** Fastest a node may move in one frame, in graph units. */
export const maxSpeed = (alpha: number) => 3 + 22 * Math.min(1, alpha);

interface Cell { x: number; y: number; s: number; m: number; sx: number; sy: number; kids: Cell[] | null; pts: SimNode[] }
const cell = (x: number, y: number, s: number): Cell => ({ x, y, s, m: 0, sx: 0, sy: 0, kids: null, pts: [] });

function insert(c: Cell, n: SimNode, depth: number): void {
  c.m++; c.sx += n.x; c.sy += n.y;
  if (!c.kids) {
    if (!c.pts.length || depth > 18) { c.pts.push(n); return; }
    const h = c.s / 2;
    c.kids = [cell(c.x, c.y, h), cell(c.x + h, c.y, h), cell(c.x, c.y + h, h), cell(c.x + h, c.y + h, h)];
    const old = c.pts; c.pts = [];
    for (const p of old) insertKid(c, p, depth);
  }
  insertKid(c, n, depth);
}
function insertKid(c: Cell, n: SimNode, depth: number): void {
  const h = c.s / 2;
  const i = (n.x >= c.x + h ? 1 : 0) + (n.y >= c.y + h ? 2 : 0);
  insert(c.kids![i], n, depth + 1);
}

function buildTree(nodes: SimNode[]): Cell {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of nodes) { if (n.x < x0) x0 = n.x; if (n.y < y0) y0 = n.y; if (n.x > x1) x1 = n.x; if (n.y > y1) y1 = n.y; }
  const root = cell(x0, y0, Math.max(x1 - x0, y1 - y0) + 1);
  for (const n of nodes) insert(root, n, 0);
  return root;
}

/** Repulsion on `a` from everything in cell `c` (one-sided). */
function repelFrom(a: SimNode, c: Cell, k: number): void {
  if (!c.m) return;
  // Nothing in this cell is within reach.
  const bx = Math.max(c.x - a.x, 0, a.x - (c.x + c.s)), by = Math.max(c.y - a.y, 0, a.y - (c.y + c.s));
  if (bx * bx + by * by > CUTOFF2) return;
  if (!c.kids) {
    for (const p of c.pts) if (p !== a) push(a, a.x - p.x, a.y - p.y, k);
    return;
  }
  const dx = a.x - c.sx / c.m, dy = a.y - c.sy / c.m, d2 = dx * dx + dy * dy;
  if ((c.s * c.s) / d2 < THETA2) { if (d2 <= CUTOFF2) push(a, dx, dy, k * c.m); return; }
  for (const kid of c.kids) repelFrom(a, kid, k);
}
function push(a: SimNode, dx: number, dy: number, k: number): void {
  let d2 = dx * dx + dy * dy;
  if (d2 < 1e-6) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d2 = dx * dx + dy * dy; }
  if (d2 > CUTOFF2) return;
  // Very close pairs are left to collision, so repulsion does not blow them apart.
  const f = k / Math.max(d2, 100);
  a.vx += dx * f; a.vy += dy * f;
}

function repulsion(nodes: SimNode[], k: number): void {
  if (nodes.length < TREE_FROM) {
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        let dx = a.x - b.x, dy = a.y - b.y;
        let d2 = dx * dx + dy * dy;
        if (d2 > CUTOFF2) continue;
        if (d2 < 1e-6) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d2 = dx * dx + dy * dy; }
        const f = k / Math.max(d2, 100);
        a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
      }
    }
    return;
  }
  const root = buildTree(nodes);
  for (const a of nodes) repelFrom(a, root, k);
}

function links(edges: SimLink[], dist: number, alpha: number): void {
  for (const e of edges) {
    const { a, b } = e;
    const dx = b.x + b.vx - a.x - a.vx, dy = b.y + b.vy - a.y - a.vy;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const da = Math.max(1, a.deg), db = Math.max(1, b.deg);
    // Weaker for links between busy nodes; the busier end moves less.
    const l = ((d - dist) / d) * alpha * (0.5 / Math.min(da, db));
    const bias = da / (da + db);
    b.vx -= dx * l * bias; b.vy -= dy * l * bias;
    a.vx += dx * l * (1 - bias); a.vy += dy * l * (1 - bias);
  }
}

/** Keep `spacing` free between node edges, using a grid so only neighbours are compared. */
function collide(nodes: SimNode[], spacing: number): void {
  let maxR = 0;
  for (const n of nodes) if (n.r > maxR) maxR = n.r;
  const size = maxR * 2 + spacing || 1;
  const grid = new Map<number, SimNode[]>();
  const key = (gx: number, gy: number) => gx * 73856093 ^ gy * 19349663;
  for (const n of nodes) {
    const k = key(Math.floor((n.x + n.vx) / size), Math.floor((n.y + n.vy) / size));
    const list = grid.get(k);
    if (list) list.push(n); else grid.set(k, [n]);
  }
  for (const a of nodes) {
    const ax = a.x + a.vx, ay = a.y + a.vy;
    const gx = Math.floor(ax / size), gy = Math.floor(ay / size);
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
      const list = grid.get(key(gx + ox, gy + oy));
      if (!list) continue;
      for (const b of list) {
        if (b === a) continue;
        let dx = ax - b.x - b.vx, dy = ay - b.y - b.vy;
        const min = a.r + b.r + spacing;
        let d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        if (d2 < 1e-6) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d2 = dx * dx + dy * dy; }
        const d = Math.sqrt(d2);
        // Each pair is visited twice (a-b and b-a): each visit moves `a` its share.
        const share = a.pinned ? 0 : b.pinned ? 1 : b.r * b.r / (a.r * a.r + b.r * b.r);
        const f = ((min - d) / d) * 0.35 * share;
        a.vx += dx * f; a.vy += dy * f;
      }
    }
  }
}

/** Move every node one frame. Returns the largest distance a node moved. */
export function tick(nodes: SimNode[], edges: SimLink[], p: TickParams): number {
  const { alpha } = p;
  repulsion(nodes, p.repulsion * alpha);
  const ring = 80 + nodes.length * 4;
  for (const a of nodes) {
    if (p.layout === "ring") {
      const r = Math.sqrt(a.x * a.x + a.y * a.y) || 1;
      const k = ((r - ring) / r) * p.pull * 6;
      a.vx -= a.x * k; a.vy -= a.y * k;
    } else {
      const [ax, ay] = p.layout === "islands" && p.anchor ? p.anchor(a) : [0, 0];
      const k = p.layout === "islands" ? p.pull * 4 : p.pull;
      a.vx -= (a.x - ax) * k; a.vy -= (a.y - ay) * k;
    }
  }
  links(edges, p.linkDistance, alpha);
  if (p.spacing >= 0) collide(nodes, p.spacing);
  const cap = maxSpeed(alpha);
  let moved = 0;
  for (const n of nodes) {
    if (n.pinned) { n.vx = 0; n.vy = 0; continue; }
    n.vx *= KEEP; n.vy *= KEEP;
    const s = Math.sqrt(n.vx * n.vx + n.vy * n.vy);
    if (s > cap) { n.vx *= cap / s; n.vy *= cap / s; }
    n.x += n.vx; n.y += n.vy;
    if (s > moved) moved = Math.min(s, cap);
  }
  return moved;
}

/** Bounds of the nodes, padded by their radius, or null when there are none. */
export function bounds(nodes: SimNode[]): { x0: number; y0: number; x1: number; y1: number } | null {
  if (!nodes.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of nodes) {
    x0 = Math.min(x0, n.x - n.r); y0 = Math.min(y0, n.y - n.r);
    x1 = Math.max(x1, n.x + n.r); y1 = Math.max(y1, n.y + n.r);
  }
  return { x0, y0, x1, y1 };
}
