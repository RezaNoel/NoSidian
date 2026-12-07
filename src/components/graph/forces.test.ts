import { describe, expect, it } from "vitest";
import { bounds, maxSpeed, tick, type SimLink, type SimNode } from "./forces";

const node = (x: number, y: number, r = 7): SimNode => ({ x, y, vx: 0, vy: 0, r, deg: 0 });
const params = { repulsion: 760, linkDistance: 165, pull: 0.002, layout: "network" as const, spacing: 18 };

/** A hub with `leaves` notes around it, plus a few loose notes linked in a chain. */
function star(leaves: number) {
  const hub = node(0, 0, 20);
  const nodes = [hub];
  const edges: SimLink[] = [];
  for (let i = 0; i < leaves; i++) {
    const n = node(Math.cos(i) * 80, Math.sin(i) * 80);
    nodes.push(n); edges.push({ a: hub, b: n }); hub.deg++; n.deg++;
  }
  return { hub, nodes, edges };
}

function run(nodes: SimNode[], edges: SimLink[], frames: number, alpha = 1) {
  for (let f = 0; f < frames; f++) { tick(nodes, edges, { ...params, alpha }); alpha *= 0.985; }
  return alpha;
}

describe("graph forces", () => {
  it("leaves a dropped hub where it was dropped", () => {
    const { hub, nodes, edges } = star(40);
    run(nodes, edges, 300);
    hub.x = 900; hub.y = -600; hub.pinned = true;
    run(nodes, edges, 400, 0.3);
    expect(hub.x).toBe(900);
    expect(hub.y).toBe(-600);
    // Its notes followed it over instead of pulling it back.
    const cx = nodes.slice(1).reduce((s, n) => s + n.x, 0) / 40;
    expect(cx).toBeGreaterThan(450);
  });

  it("never moves a node faster than the speed cap", () => {
    const { nodes, edges } = star(60);
    for (const n of nodes) { n.x *= 0.01; n.y *= 0.01; } // all piled up
    let alpha = 1;
    for (let f = 0; f < 50; f++) {
      const before = nodes.map((n) => [n.x, n.y]);
      tick(nodes, edges, { ...params, alpha });
      nodes.forEach((n, i) => expect(Math.hypot(n.x - before[i][0], n.y - before[i][1])).toBeLessThanOrEqual(maxSpeed(alpha) + 1e-9));
      alpha *= 0.985;
    }
  });

  it("keeps a gap between nodes", () => {
    const nodes = Array.from({ length: 50 }, (_, i) => node((i % 7) * 3, Math.floor(i / 7) * 3));
    run(nodes, [], 400);
    let closest = Infinity;
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) closest = Math.min(closest, Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y));
    expect(closest).toBeGreaterThan(7 + 7 + 18 * 0.8);
  });

  it("settles a big graph with the tree and keeps nodes apart", () => {
    const nodes: SimNode[] = [];
    const edges: SimLink[] = [];
    for (let i = 0; i < 1500; i++) {
      const n = node((Math.random() - 0.5) * 400, (Math.random() - 0.5) * 400);
      if (i) { const t = nodes[Math.floor(Math.random() * i)]; edges.push({ a: t, b: n }); t.deg++; n.deg++; }
      nodes.push(n);
    }
    const t0 = performance.now();
    run(nodes, edges, 200);
    const perFrame = (performance.now() - t0) / 200;
    expect(perFrame).toBeLessThan(40);
    let overlaps = 0;
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) if (Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y) < 14) overlaps++;
    expect(overlaps).toBeLessThan(nodes.length * 0.02);
    for (const n of nodes) expect(Number.isFinite(n.x) && Number.isFinite(n.y)).toBe(true);
  });

  it("measures bounds with the node radius", () => {
    expect(bounds([])).toBeNull();
    expect(bounds([node(0, 0, 5), node(100, 50, 5)])).toEqual({ x0: -5, y0: -5, x1: 105, y1: 55 });
  });
});
