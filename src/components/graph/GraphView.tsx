// Knowledge graph: notes as nodes and [[links]] as edges in a force layout on
// a canvas. Filter, local graph around the open note, grouping and colours,
// node shapes, force sliders and a creation-order timelapse. A list of notes
// with their link counts mirrors the graph for keyboard and screen readers.
import { For, Show, createEffect, createMemo, createSignal, on, onCleanup, onMount, untrack, type JSX } from "solid-js";
import { ChevronDown, File, Folder, Link2, ListFilter, Maximize, Palette, Pause, PinOff, Play, Plus, RotateCcw, Search, Settings2, Shuffle, Waypoints, X, ZoomIn, ZoomOut } from "lucide-solid";
import { t, type MessageKey } from "../../i18n";
import { DEFAULT_GRAPH_SETTINGS, GRAPH_PALETTE_PRESETS, computeNodeGroupKey, resolveNoteCreationTimestamp } from "../../core/graphPrefs";
import { extractTags } from "../../core/markdown";
import { indexNoteLinks, linkedPaths, otherTargets } from "../../core/knowledge";
import { DEFAULT_LINK_FIELDS, MEDIA_FIELDS, PEOPLE_FIELDS, fieldKey, noteKind, type NodeKind, addManualLink, addRelated, hasRelated, linkKey, readFieldLinks, removeManualLink, removeRelated, sharedValues } from "../../core/graphEntities";
import type { GraphSettings, Note } from "../../core/types";
import { corpus, loadAllNotes } from "../../state/corpus";
import { newNoteFolder } from "../../state/pkm";
import { activePath, contents, createNote, ensureLoadedMany, openNote, setContent } from "../../state/vault";
import { noteItemMenu, tagMenu } from "../itemMenus";
import { isExcluded } from "../../state/search";
import { graphPrefs, type GraphExtra } from "../../state/graphPrefs";
import { lastNote } from "../../state/panes";
import { attachmentList, resolveAttachment } from "../../lib/attachments";
import { parseSearch, searchNote } from "../../lib/query";
import { openFromPanel } from "../listParts";
import { openMenu } from "../ContextMenu";
import { fileItems } from "../noteActions";
import { noteTitle } from "../../lib/markdown";
import { reducedMotion, settings } from "../../state/settings";
import { peopleFolder } from "../../state/people";
import { windowShown } from "../../state/activity";
import { toast } from "../../state/ui";
import { bounds, tick, type SimNode } from "./forces";
import "./graphView.css";

/** How far the view can zoom out and in. Wide enough for vaults of thousands of notes. */
const MIN_ZOOM = 0.01, MAX_ZOOM = 12;
function noteFolders(path: string): string[] {
  const parts = path.split("/");
  parts.pop();
  return parts.length ? parts.map((_, index) => parts.slice(0, index + 1).join("/")) : [""];
}

interface N extends SimNode { id: string; label: string; note?: Note; tag?: boolean; shared?: string[]; group: string; created: number; kind: NodeKind | "tag" | "value" | "file" | "missing" }
/** What the "Show" menu can hide. */
const KINDS = ["note", "film", "book", "person", "tag", "value"] as const;
const KIND_COLORS: Record<string, string> = { note: "", film: "#e5484d", book: "#3fa877", person: "#8e4ec6", tag: "#94a3b8", value: "#d4a64a", file: "#5b8c9e", missing: "#8a8f98" };
/** `a` holds the link and `b` is what it names; `both` when they link to each other. */
interface E { a: N; b: N; both?: boolean; kind?: "field" | "manual"; label?: string }

const DEFAULTS: Record<string, number> = { depth: 1, spacing: 18, centerForce: 2, sharedMin: 2 };
const SHAPE_PATHS: Record<string, string> = {
  circle: "M10 3a7 7 0 1 1 0 14a7 7 0 1 1 0-14Z", square: "M4 4h12v12H4Z", diamond: "M10 2l8 8l-8 8l-8-8Z",
  hexagon: "M10 2.5l6.5 3.75v7.5L10 17.5l-6.5-3.75v-7.5Z", triangle: "M10 3l8 14H2Z",
};

/** The whole vault, or with `path` the notes around that one (side panel and linked view). */
export default function GraphView(props: { path?: string }) {
  const compact = () => props.path !== undefined;
  /** The note a local graph is about. */
  const center = () => { const p = props.path ?? activePath(); return p?.startsWith("app:") ? lastNote() : p ?? null; };
  const local = () => compact() || g().localOnly;
  let canvas!: HTMLCanvasElement;
  let showButton!: HTMLButtonElement, settingsButton!: HTMLButtonElement;
  const [filter, setFilter] = createSignal("");
  const [panel, setPanel] = createSignal<"visibility" | "settings" | null>(null);
  const [visibilitySection, setVisibilitySection] = createSignal<"kinds" | "folders" | "files">("kinds");
  const [fileFilter, setFileFilter] = createSignal("");
  const [fileLimit, setFileLimit] = createSignal(80);
  const [hover, setHover] = createSignal<N | null>(null);
  const [lapse, setLapse] = createSignal<number | null>(null);
  // Linking by hand: null = off, "" = waiting for the first note, else its path.
  const [linking, setLinking] = createSignal<string | null>(null);
  const view = { x: 0, y: 0, k: 1 };
  const g = () => graphPrefs.state;
  const openedAt = performance.now();
  let firstDraw = true, firstDataDraw = false;
  const [ready, setReady] = createSignal(false);
  onMount(() => {
    void loadAllNotes().finally(() => { if (raf !== -1) { setReady(true); kick(); } });
  });
  const notes = createMemo(() => ready() ? corpus().filter((n) => !isExcluded(n.path)) : []);
  const resolveLink = createMemo(() => indexNoteLinks(notes()));

  // Positions survive a rebuild (a new link, a changed setting), so the graph does not jump.
  let lastPos = new Map<string, N>();
  const graph = createMemo(() => {
    const allNotes = notes();
    const spread = untrack(() => settings.appearance.lowPowerMode) ? Math.max(200, Math.sqrt(allNotes.length) * 18) : 200;
    const resolve = resolveLink();
    const paths = allNotes.map((n) => n.path);
    const byPath = new Map<string, N>();
    const nodes: N[] = [];
    const edges: E[] = [];
    allNotes.forEach((n, i) => {
      const node: N = { id: n.path, label: noteTitle(n.path), note: n, kind: noteKind(n.content, n.path, peopleFolder()), x: Math.cos(i) * spread * Math.random(), y: Math.sin(i) * spread * Math.random(), vx: 0, vy: 0, r: 7, deg: 0, group: "", created: resolveNoteCreationTimestamp(n, i) };
      byPath.set(n.path, node);
      nodes.push(node);
    });
    const seen = new Map<string, E>();
    const extraNodes = new Map<string, N>();
    const extraNode = (id: string, label: string, kind: "file" | "missing") => {
      let x = extraNodes.get(id);
      if (!x) { x = { id, label, kind, x: Math.random() * 300 - 150, y: Math.random() * 300 - 150, vx: 0, vy: 0, r: 7, deg: 0, group: `~${kind}`, created: 0 }; extraNodes.set(id, x); nodes.push(x); }
      return x;
    };
    const files = g().showFiles ? new Set(attachmentList()) : null;
    const tagNodes = new Map<string, N>();
    for (const n of allNotes) {
      const a = byPath.get(n.path)!;
      for (const to of linkedPaths(n, resolve, paths)) {
        if (to === n.path) continue;
        const key = [n.path, to].sort().join("\u0000");
        const was = seen.get(key);
        if (was) { if (was.b === a) was.both = true; continue; }
        const b = byPath.get(to)!;
        const edge: E = { a, b };
        seen.set(key, edge);
        edges.push(edge); a.deg++; b.deg++;
      }
      if (files || g().showMissing) for (const x of otherTargets(n, resolve, paths)) {
        const file = resolveAttachment(x.target, n.path);
        if (file ? !files : !g().showMissing || !x.note) continue;
        const b = file ? extraNode(file, file.split("/").pop()!, "file") : extraNode(`?${x.target.toLowerCase()}`, x.target.split("/").pop()!, "missing");
        edges.push({ a, b }); a.deg++; b.deg++;
      }
      if (g().showTags) for (const tag of extractTags(n)) {
        let tn = tagNodes.get(tag);
        if (!tn) { tn = { id: `#${tag}`, label: `#${tag}`, tag: true, kind: "tag", x: Math.random() * 300 - 150, y: Math.random() * 300 - 150, vx: 0, vy: 0, r: 7, deg: 0, group: "#tags", created: 0 }; tagNodes.set(tag, tn); nodes.push(tn); }
        edges.push({ a, b: tn }); a.deg++; tn.deg++;
      }
    }
    // Links read from properties: a value naming a note links to it, a value
    // several notes share becomes a small node between them.
    if (g().fieldLinks ?? true) {
      // Films, series and books always link to their credits (director, cast, author, publisher...).
      const fields = [...new Set([...(g().linkFields ?? DEFAULT_LINK_FIELDS.join(",")).split(",").map((x) => x.trim()).filter(Boolean), ...MEDIA_FIELDS])];
      const links = readFieldLinks(allNotes, fields, (v) => resolve(v)?.path ?? null);
      for (const l of links) {
        if (!l.note) continue;
        const key = [l.from, l.note].sort().join("\u0000");
        if (seen.has(key)) continue;
        const a = byPath.get(l.from), b = byPath.get(l.note);
        if (!a || !b) continue;
        const edge: E = { a, b, kind: "field", label: l.field };
        seen.set(key, edge);
        edges.push(edge); a.deg++; b.deg++;
      }
      // People and companies show even when one note names them; other shared values need sharedMin notes.
      const people = links.filter((l) => PEOPLE_FIELDS.has(fieldKey(l.field)));
      const others = links.filter((l) => !PEOPLE_FIELDS.has(fieldKey(l.field)));
      const hubs = [...sharedValues(people, 1).map((sv) => ({ sv, kind: "person" as const })), ...sharedValues(others, g().sharedMin ?? 2).map((sv) => ({ sv, kind: "value" as const }))];
      const hubById = new Map<string, N>();
      for (const { sv, kind } of hubs) {
        let hub = hubById.get(sv.id);
        if (!hub) {
          hub = { id: sv.id, label: sv.label, shared: sv.fields, kind, x: Math.random() * 300 - 150, y: Math.random() * 300 - 150, vx: 0, vy: 0, r: 7, deg: 0, group: kind === "person" ? "~people" : "~shared", created: 0 };
          hubById.set(sv.id, hub);
          nodes.push(hub);
        }
        for (const p of sv.notes) { const a = byPath.get(p); if (a) { edges.push({ a, b: hub, kind: "field", label: sv.fields.join(", ") }); a.deg++; hub.deg++; } }
      }
    }
    const byId = new Map(nodes.map((n) => [n.id, n]));
    for (const m of g().manualLinks ?? []) {
      const a = byId.get(m.a), b = byId.get(m.b);
      if (!a || !b) continue;
      edges.push({ a, b, kind: "manual", label: m.label }); a.deg++; b.deg++;
    }
    for (const n of nodes) {
      if (n.note) n.group = computeNodeGroupKey(n.note, n.deg, g().groupBy);
      const p = lastPos.get(n.id);
      // Read without tracking: dropping a node must not rebuild the whole graph.
      const pin = untrack(() => g().pins?.[n.id]);
      if (p) { n.x = p.x; n.y = p.y; n.pinned = p.pinned; }
      else if (pin) { n.x = pin[0]; n.y = pin[1]; n.pinned = true; }
    }
    lastPos = new Map(nodes.map((n) => [n.id, n]));
    return { nodes, edges };
  });

  const foldersByPath = createMemo(() => new Map(notes().map((note) => [note.path, noteFolders(note.path)])));
  const folders = createMemo(() => [...new Set([...foldersByPath().values()].flat())].sort((a, b) => a.localeCompare(b)));
  const hiddenFolder = (path: string, hidden: Set<string>) => foldersByPath().get(path)?.some((folder) => hidden.has(folder));
  const hiddenFolders = createMemo(() => new Set(g().hideFolders ?? []));
  const hiddenFiles = createMemo(() => new Set(g().hideFiles ?? []));
  const hasHidden = () => !!(g().hideKinds?.length || hiddenFolders().size || hiddenFiles().size);
  const matchingFiles = createMemo(() => {
    const query = fileFilter().trim().toLowerCase();
    return notes().filter((note) => note.path.toLowerCase().includes(query));
  });

  type Query = ReturnType<typeof parseSearch>;
  const matches = (n: N, q: Query) => {
    if (!q) return false;
    if (n.tag) return !!searchNote(q, "", `${n.label} `);
    return n.kind === "file" || n.note ? !!searchNote(q, n.id, n.note?.content ?? "") : false;
  };
  /** Colour of each node that a colour group's search finds; the first group wins. */
  const groupColors = createMemo(() => {
    const out = new Map<string, string>();
    for (const x of g().colorGroups ?? []) {
      const q = parseSearch(x.query);
      if (q) for (const n of graph().nodes) if (!out.has(n.id) && matches(n, q)) out.set(n.id, x.color);
    }
    return out;
  });

  /** Nodes shown after filters (search, orphans, local graph, timelapse). */
  const visible = createMemo(() => {
    const { nodes, edges } = graph();
    let set = new Set(nodes);
    const hideK = new Set(g().hideKinds ?? []);
    const hideF = hiddenFolders(), hideN = hiddenFiles();
    if (hideK.size || hideF.size || hideN.size) {
      set = new Set(nodes.filter((n) => !hideK.has(n.kind) && !(n.note && (hideN.has(n.id) || hiddenFolder(n.id, hideF)))));
    }
    const q = filter().trim().toLowerCase();
    if (q && !compact()) {
      const query = parseSearch(filter());
      set = new Set([...set].filter((n) => n.label.toLowerCase().includes(q) || matches(n, query)));
    }

    let shownEdges = edges;
    const at = local() ? nodes.find((n) => n.id === center()) : undefined;
    if (at) {
      // One ring of neighbours after another, along the links that are asked for.
      const { depth = 1, localIn = true, localOut = true, localAll = true } = g();
      const ring = new Map<N, number>([[at, 0]]);
      for (let d = 1; d <= depth; d++) for (const e of edges) {
        const go = (from: N, to: N) => { if (ring.get(from) === d - 1 && !ring.has(to) && set.has(to)) ring.set(to, d); };
        if (localOut || e.kind === "manual" || !e.b.note) go(e.a, e.b);
        if (localIn || e.kind === "manual" || !e.b.note) go(e.b, e.a);
        if (e.both) { if (localOut) go(e.b, e.a); if (localIn) go(e.a, e.b); }
      }
      set = new Set([...set].filter((n) => ring.has(n)));
      if (!localAll) shownEdges = edges.filter((e) => ring.get(e.a) !== ring.get(e.b));
    } else if (compact()) set = new Set();
    const l = lapse();
    if (l !== null) {
      const order = [...set].filter((n) => n.note).sort((a, b) => a.created - b.created);
      const shown = new Set(order.slice(0, l));
      set = new Set([...set].filter((n) => !n.note || shown.has(n)));
    }
    shownEdges = shownEdges.filter((e) => set.has(e.a) && set.has(e.b));
    if (!g().showOrphans && !at) {
      const linked = new Set<N>();
      for (const { a, b } of shownEdges) { linked.add(a); linked.add(b); }
      set = new Set([...set].filter((node) => linked.has(node)));
    }
    return { nodes: [...set], edges: shownEdges };
  });

  const groups = createMemo(() => [...new Set(graph().nodes.map((n) => n.group))]);
  const palette = () => (g().colorMode === "custom" ? g().customPalette : GRAPH_PALETTE_PRESETS[0].colors);
  const colorOf = (n: N, maxDeg: number, minT: number, maxT: number, accent: string) => {
    const own = groupColors().get(n.id);
    if (own) return own;
    if (n.tag || n.kind === "file" || n.kind === "missing") return KIND_COLORS[n.kind];
    if (n.kind === "person" && (g().colorMode === "kind" || n.shared)) return KIND_COLORS.person;
    if (n.shared) return KIND_COLORS.value;
    if (g().colorMode === "kind") return KIND_COLORS[n.kind] || accent;
    if (g().colorMode === "monochrome") return accent;
    if (g().colorMode === "heatmap") return `hsl(${220 - (n.deg / Math.max(1, maxDeg)) * 200},75%,58%)`;
    if (g().colorMode === "age") return `hsl(${200 + ((n.created - minT) / Math.max(1, maxT - minT)) * 120},65%,60%)`;
    const pal = palette();
    return pal[Math.max(0, groups().indexOf(n.group)) % pal.length];
  };

  // ---------- Simulation + drawing ----------
  let raf = 0, alpha = 1, dragging: N | null = null, panning = false, last = { x: 0, y: 0 };
  /** Where the node was grabbed, so it does not jump to the pointer. */
  let grab = { x: 0, y: 0 };
  /** The view was moved or zoomed by hand; until then a settled graph is fitted to the screen once. */
  let touched = false, fitted = false;
  createEffect(on(visible, () => { alpha = 1; kick(); }));
  // After a search or a change in what is shown, pull the nodes left back
  // together around the middle (dropped ones stay) and frame them again, so
  // they do not stay spread over the space the whole vault took.
  createEffect(on(() => [filter().trim(), (g().hideKinds ?? []).join(), (g().hideFolders ?? []).join(), (g().hideFiles ?? []).join(), local(), g().showOrphans, center(), g().depth, g().localIn, g().localOut] as const, () => {
    const vis = visible().nodes.filter((n) => !n.pinned);
    if (!vis.length) return;
    const cx = vis.reduce((a, n) => a + n.x, 0) / vis.length, cy = vis.reduce((a, n) => a + n.y, 0) / vis.length;
    const spread = Math.max(80, Math.sqrt(vis.length) * 40);
    let far = 0;
    for (const n of vis) far = Math.max(far, Math.hypot(n.x - cx, n.y - cy));
    const k = far > spread ? spread / far : 1;
    for (const n of vis) { n.x = (n.x - cx) * k; n.y = (n.y - cy) * k; n.vx = 0; n.vy = 0; }
    alpha = 1; touched = false; fitted = false; kick();
  }, { defer: true }));
  const step = () => {
    const { nodes, edges } = visible();
    if (firstDraw || (ready() && !firstDataDraw)) {
      if (ready() && settings.appearance.lowPowerMode && nodes.length) fit(false);
      draw();
      if (firstDraw) performance.measure("graph:open", { start: openedAt });
      firstDraw = false;
      if (ready()) {
        firstDataDraw = true;
        performance.measure("graph:ready", { start: openedAt });
      }
      raf = ready() ? requestAnimationFrame(step) : 0;
      return;
    }
    if (alpha > 0.02 && !reducedMotion()) {
      const layout = g().layout ?? "network";
      const gs = groups();
      const ring = 160 + gs.length * 26;
      for (const n of nodes) n.r = radius(n);
      const moved = tick(nodes, edges, {
        alpha,
        repulsion: g().repulsion,
        linkDistance: g().linkDistance,
        // How strongly nodes are pulled in: low spreads the graph out, high packs it in the middle.
        pull: ((g().centerForce ?? 2) / 1000) * alpha,
        layout,
        anchor: (n) => {
          if (gs.length < 2) return [0, 0];
          const a = (Math.max(0, gs.indexOf((n as N).group)) / gs.length) * Math.PI * 2;
          return [Math.cos(a) * ring, Math.sin(a) * ring];
        },
        spacing: g().spacing ?? 18,
      });
      // While a node is held the rest drifts gently; otherwise cool down, and
      // stop early once nothing visibly moves.
      alpha = dragging ? Math.max(alpha * 0.985, 0.2) : alpha * 0.985;
      if (!dragging && moved < 0.02 && alpha < 0.5) alpha = 0;
      if (alpha <= 0.02 && !dragging && !touched && !fitted && nodes.length) { fitted = true; fit(false); }
    }
    draw();
    // Keep animating only while the layout is still settling or a node is held;
    // a settled graph is redrawn on demand (see kick) instead of every frame.
    // A small graph stays framed while it settles.
    if (compact() && !touched && !dragging) fit();
    const settling = (alpha > 0.02 && !reducedMotion()) || !!dragging;
    raf = settling && windowShown() ? requestAnimationFrame(step) : 0;
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(step); };

  const radius = (n: N) => (n.tag ? 4 : n.shared ? Math.max(5, g().nodeSize * 0.8) + Math.sqrt(n.deg) : g().nodeSize + (g().scaleByDegree ? Math.sqrt(n.deg) * 2.2 : 0));
  const shape = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number) => {
    ctx.beginPath();
    switch (g().nodeShape) {
      case "square": ctx.rect(x - r, y - r, r * 2, r * 2); break;
      case "diamond": ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); break;
      case "triangle": ctx.moveTo(x, y - r); ctx.lineTo(x + r, y + r * 0.8); ctx.lineTo(x - r, y + r * 0.8); ctx.closePath(); break;
      case "hexagon": for (let i = 0; i < 6; i++) { const a = (Math.PI / 3) * i; ctx[i ? "lineTo" : "moveTo"](x + r * Math.cos(a), y + r * Math.sin(a)); } ctx.closePath(); break;
      default: ctx.arc(x, y, r, 0, Math.PI * 2);
    }
  };

  /** An arrow head that touches the node a link goes to. */
  const arrow = (ctx: CanvasRenderingContext2D, from: N, to: N) => {
    const dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
    const r = Math.max(radius(to), 1.3 / view.k) + 1 / view.k, size = Math.max(4, 3 + g().edgeWidth * 2.2) / Math.max(0.6, view.k);
    if (len < r + size) return;
    const x = to.x - ux * r, y = to.y - uy * r;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x - ux * size * 1.6 - uy * size * 0.7, y - uy * size * 1.6 + ux * size * 0.7);
    ctx.lineTo(x - ux * size * 1.6 + uy * size * 0.7, y - uy * size * 1.6 - ux * size * 0.7);
    ctx.closePath(); ctx.fill();
  };

  function draw() {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = settings.appearance.lowPowerMode ? 1 : devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const width = Math.round(w * dpr), height = Math.round(h * dpr);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2 + view.x, h / 2 + view.y);
    ctx.scale(view.k, view.k);
    const { nodes, edges } = visible();
    // What is on screen, in graph units, so off-screen nodes and lines are skipped.
    const vx0 = (-w / 2 - view.x) / view.k, vy0 = (-h / 2 - view.y) / view.k;
    const vx1 = (w / 2 - view.x) / view.k, vy1 = (h / 2 - view.y) / view.k;
    const pad = 60 / view.k;
    const off = (x: number, y: number, m: number) => x < vx0 - m || x > vx1 + m || y < vy0 - m || y > vy1 + m;
    const hv = hover();
    const near = new Set<N>();
    if (hv) for (const e of edges) { if (e.a === hv) near.add(e.b); if (e.b === hv) near.add(e.a); }
    const css = getComputedStyle(document.documentElement);
    const text = css.getPropertyValue("--text-secondary").trim() || "#aaa";
    const edgeCol = css.getPropertyValue("--text-muted").trim() || "#888";
    ctx.lineWidth = g().edgeWidth / view.k;
    const accent = css.getPropertyValue("--accent").trim() || "#3b7ddd";
    const dash = [5 / view.k, 4 / view.k];
    const solid: number[] = [];
    for (const e of edges) {
      if ((e.a.x < vx0 && e.b.x < vx0) || (e.a.x > vx1 && e.b.x > vx1) || (e.a.y < vy0 && e.b.y < vy0) || (e.a.y > vy1 && e.b.y > vy1)) continue;
      const lit = hv && (e.a === hv || e.b === hv);
      ctx.globalAlpha = lit ? 0.9 : hv ? g().edgeOpacity * 0.4 : e.kind === "manual" ? Math.min(1, g().edgeOpacity + 0.25) : g().edgeOpacity;
      ctx.strokeStyle = lit || e.kind === "manual" ? accent : edgeCol;
      // Property links are dashed, so they read apart from [[links]] in the text.
      ctx.setLineDash(e.kind === "field" ? dash : solid);
      ctx.beginPath(); ctx.moveTo(e.a.x, e.a.y); ctx.lineTo(e.b.x, e.b.y); ctx.stroke();
      if (g().arrows && e.kind !== "manual") { ctx.setLineDash(solid); ctx.globalAlpha = Math.min(1, ctx.globalAlpha + 0.25); ctx.fillStyle = ctx.strokeStyle; arrow(ctx, e.a, e.b); if (e.both) arrow(ctx, e.b, e.a); }
    }
    ctx.setLineDash([]);
    let maxDeg = 1, minT = Infinity, maxT = -Infinity;
    for (const n of nodes) {
      maxDeg = Math.max(maxDeg, n.deg);
      if (n.note) { minT = Math.min(minT, n.created); maxT = Math.max(maxT, n.created); }
    }
    const active = center();
    const bg = css.getPropertyValue("--bg-primary").trim() || "#fff";
    const textPrimary = css.getPropertyValue("--text-primary").trim();
    const font = css.getPropertyValue("--font-ui").trim() || "sans-serif";
    const fontSize = g().labelFontSize / Math.max(0.8, view.k);
    ctx.font = `${fontSize}px ${font}`;
    ctx.textAlign = "center";
    const showAllLabels = view.k > (nodes.length > 400 ? 1.5 : 0.55);
    for (const n of nodes) {
      // Never smaller than a dot on screen, however far out the view is zoomed.
      const r = Math.max(radius(n), 1.3 / view.k);
      if (off(n.x, n.y, r + pad)) continue;
      const dim = hv && n !== hv && !near.has(n);
      ctx.globalAlpha = dim ? 0.25 : n.kind === "missing" ? 0.55 : 1;
      ctx.fillStyle = colorOf(n, maxDeg, minT, maxT, accent);
      if (n.shared) { ctx.beginPath(); ctx.moveTo(n.x, n.y - r); ctx.lineTo(n.x + r, n.y); ctx.lineTo(n.x, n.y + r); ctx.lineTo(n.x - r, n.y); ctx.closePath(); }
      else shape(ctx, n.x, n.y, r);
      ctx.fill();
      if (linking() && n.id === linking()) { ctx.lineWidth = 3 / view.k; ctx.strokeStyle = accent; ctx.stroke(); }
      if (n.id === active) { ctx.lineWidth = 2.5 / view.k; ctx.strokeStyle = textPrimary; ctx.stroke(); }
      // A dropped node shows a small dot in its middle: it stays where it was put.
      if (n.pinned && n !== dragging && r * view.k > 4) { ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(n.x, n.y, Math.min(r * 0.32, 3.5 / view.k), 0, Math.PI * 2); ctx.fill(); }
      // Labels show when zoomed in, and for big nodes even when zoomed out.
      if (showAllLabels || (r * view.k > (nodes.length > 400 ? 22 : 9)) || n === hv || near.has(n) || n.id === active) {
        ctx.fillStyle = text;
        ctx.fillText(n.label.length > 32 ? `${n.label.slice(0, 31)}…` : n.label, n.x, n.y + r + 12 / view.k);
      }
    }
    ctx.globalAlpha = 1;
  }

  const toWorld = (e: MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left - r.width / 2 - view.x) / view.k, y: (e.clientY - r.top - r.height / 2 - view.y) / view.k };
  };
  const pick = (e: MouseEvent) => {
    const p = toWorld(e);
    return visible().nodes.find((n) => (n.x - p.x) ** 2 + (n.y - p.y) ** 2 <= (radius(n) + 4) ** 2) ?? null;
  };
  let moved = false, wasPinned = false;
  // Two fingers pinch to zoom (and pan) on phones and touch screens.
  const touches = new Map<number, { x: number; y: number }>();
  let pinch: { d: number; k: number; mx: number; my: number } | null = null;
  const pinchState = () => {
    const [a, b] = [...touches.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  };
  /** Zoom to `k`, keeping the screen point (cx, cy) over the same spot of the graph. */
  const zoomAt = (k: number, cx: number, cy: number) => {
    const r = canvas.getBoundingClientRect();
    const px = cx - r.left - r.width / 2, py = cy - r.top - r.height / 2;
    const nk = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, k));
    touched = true;
    view.x = px - ((px - view.x) / view.k) * nk;
    view.y = py - ((py - view.y) / view.k) * nk;
    view.k = nk;
    kick();
  };
  /** Fit every visible node on screen. */
  const fit = (byHand = true) => {
    const b = bounds(visible().nodes);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!b || !w || !h) { view.x = 0; view.y = 0; view.k = 1; kick(); return; }
    // Only fit on its own when the graph does not fit the screen as it is.
    const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min(1.5, Math.min((w - 48) / (b.x1 - b.x0 || 1), (h - 48) / (b.y1 - b.y0 || 1)))));
    if (!byHand && k >= view.k) return;
    view.k = k;
    view.x = -((b.x0 + b.x1) / 2) * k;
    view.y = -((b.y0 + b.y1) / 2) * k;
    kick();
  };
  const zoomBy = (f: number) => { const r = canvas.getBoundingClientRect(); zoomAt(view.k * f, r.left + r.width / 2, r.top + r.height / 2); };
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) {
      const p = pinchState();
      pinch = { d: p.d, k: view.k, mx: p.mx, my: p.my };
      dragging = null; panning = false; moved = true;
      return;
    }
    if (touches.size > 2) return;
    dragging = pick(e); panning = !dragging; last = { x: e.clientX, y: e.clientY }; moved = false;
    if (dragging) { const p = toWorld(e); grab = { x: dragging.x - p.x, y: dragging.y - p.y }; wasPinned = !!dragging.pinned; dragging.pinned = true; }
  };
  const endTouch = (e: PointerEvent) => {
    touches.delete(e.pointerId);
    if (touches.size < 2 && pinch) {
      pinch = null;
      // The finger left on the screen carries on panning from where it is.
      const rest = [...touches.values()][0];
      if (rest) { last = { ...rest }; panning = true; }
    }
  };
  const move = (e: PointerEvent) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && touches.size >= 2) {
      const p = pinchState();
      view.x += p.mx - pinch.mx; view.y += p.my - pinch.my;
      pinch.mx = p.mx; pinch.my = p.my;
      zoomAt(pinch.k * (p.d / pinch.d), p.mx, p.my);
      return;
    }
    if (dragging) {
      if (!moved && Math.abs(e.clientX - last.x) + Math.abs(e.clientY - last.y) < 3) return;
      const p = toWorld(e); dragging.x = p.x + grab.x; dragging.y = p.y + grab.y; dragging.vx = 0; dragging.vy = 0;
      // Wake the layout gently, so the neighbours follow without the whole graph jumping.
      alpha = Math.max(alpha, 0.2); moved = true;
    }
    else if (panning) { view.x += e.clientX - last.x; view.y += e.clientY - last.y; touched = true; moved = moved || Math.abs(e.clientX - last.x) + Math.abs(e.clientY - last.y) > 2; }
    else setHover(pick(e));
    last = { x: e.clientX, y: e.clientY };
    kick();
  };
  const up = (e: PointerEvent) => {
    const wasPinch = !!pinch || touches.size > 1;
    endTouch(e);
    if (e.button !== 0 || wasPinch) return;
    const hit = dragging;
    dragging = null; panning = false;
    if (hit) {
      // Pinned where it was dropped; its neighbours get time to settle around it.
      if (moved) { pinAt(hit); alpha = Math.max(alpha, 0.35); kick(); }
      else hit.pinned = wasPinned;
    }
    if (moved) return;
    const n = hit ?? pick(e);
    if (linking() !== null) { if (n) linkTap(n); return; }
    const go = compact() ? openFromPanel : openNote;
    if (n?.note || n?.kind === "file") go(n.id);
    else if (n?.kind === "missing") void createNote(n.label, newNoteFolder());
    else if (n?.tag) window.dispatchEvent(new CustomEvent("nosidian:search", { detail: n.label }));
    else if (n?.shared) setFilter(n.label);
  };
  // Smooth wheel zoom: follows how far the wheel or touchpad moved, not just its direction.
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    zoomAt(view.k * Math.exp(-Math.max(-120, Math.min(120, dy)) * 0.0016), e.clientX, e.clientY);
  };
  /** Keep a dropped node where it was put, also after reopening the graph. */
  const pinAt = (n: N) => {
    n.pinned = true;
    graphPrefs.update((s) => { s.pins = { ...(s.pins ?? {}), [n.id]: [Math.round(n.x), Math.round(n.y)] }; });
  };
  const unpinAll = () => {
    for (const n of graph().nodes) n.pinned = false;
    graphPrefs.update((s) => { s.pins = {}; });
    alpha = Math.max(alpha, 0.5); kick();
  };
  const pinCount = () => Object.keys(g().pins ?? {}).length;

  // Hand-made links: tap one note, then another. Between two notes the link is
  // written into the first note's "related" property, so it lives in the
  // notes (and in Obsidian), not only in the graph. Tapping the pair again
  // takes it out. Tags and shared values keep a graph-only link.
  const linkName = (path: string) => {
    const title = noteTitle(path).toLowerCase();
    const clash = corpus().filter((x) => noteTitle(x.path).toLowerCase() === title).length > 1;
    return clash ? path.replace(/\.md$/i, "") : noteTitle(path);
  };
  const linkTap = async (n: N) => {
    const first = linking();
    if (!first) { setLinking(n.id); kick(); return; }
    if (first === n.id) { setLinking(""); kick(); return; }
    const a = graph().nodes.find((x) => x.id === first);
    const list = g().manualLinks ?? [];
    const manual = list.some((l) => linkKey(l.a, l.b) === linkKey(first, n.id));
    let added: boolean;
    if (a?.note && n.note) {
      await ensureLoadedMany([a.note.path, n.note.path]);
      const ta = contents[a.note.path] ?? "", tb = contents[n.note.path] ?? "";
      const inA = hasRelated(ta, linkName(n.note.path)), inB = hasRelated(tb, linkName(a.note.path));
      if (inA || inB || manual) {
        if (inA) setContent(a.note.path, removeRelated(ta, linkName(n.note.path)));
        if (inB) setContent(n.note.path, removeRelated(tb, linkName(a.note.path)));
        if (manual) graphPrefs.update((s) => { s.manualLinks = removeManualLink(list, first, n.id); });
        added = false;
      } else {
        setContent(a.note.path, addRelated(ta, linkName(n.note.path)));
        added = true;
      }
    } else {
      graphPrefs.update((s) => { s.manualLinks = manual ? removeManualLink(list, first, n.id) : addManualLink(list, first, n.id); });
      added = !manual;
    }
    toast(t(added ? "graph-link-added" : "graph-link-removed"));
    setLinking("");
    alpha = Math.max(alpha, 0.4); kick();
  };
  const labelOf = (id: string) => graph().nodes.find((n) => n.id === id)?.label ?? noteTitle(id);
  /** Arrows move the view (Shift: faster), + and - zoom, 0 shows everything. */
  const canvasKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const step = e.shiftKey ? 160 : 48;
    const by: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const d = by[e.key];
    if (d) { view.x += d[0]; view.y += d[1]; touched = true; kick(); }
    else if (e.key === "+" || e.key === "=") zoomBy(1.2);
    else if (e.key === "-" || e.key === "_") zoomBy(1 / 1.2);
    else if (e.key === "0") fit();
    else return;
    e.preventDefault();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    if (panel()) {
      const trigger = panel() === "visibility" ? showButton : settingsButton;
      setPanel(null);
      trigger.focus();
    } else if (linking() !== null) { setLinking(null); kick(); }
  };
  onMount(() => window.addEventListener("keydown", onKey));
  onCleanup(() => window.removeEventListener("keydown", onKey));

  const toggleIn = (key: "hideKinds" | "hideFolders" | "hideFiles", value: string) => graphPrefs.update((s) => {
    const list = s[key] ?? [];
    s[key] = list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
  });
  const showAll = () => graphPrefs.update((s) => {
    s.hideKinds = [];
    s.hideFolders = [];
    s.hideFiles = [];
  });

  // Timelapse: reveal notes in creation order.
  let lapseTimer: ReturnType<typeof setInterval> | undefined;
  const toggleLapse = () => {
    if (lapse() !== null) { clearInterval(lapseTimer); setLapse(null); return; }
    setLapse(0);
    const total = graph().nodes.filter((n) => n.note).length;
    lapseTimer = setInterval(() => { const n = (lapse() ?? 0) + 1; if (n > total) { clearInterval(lapseTimer); setLapse(null); } else setLapse(n); }, Math.max(60, 4000 / Math.max(1, total)));
  };

  let ro: ResizeObserver | undefined;
  onMount(() => { kick(); ro = new ResizeObserver(kick); ro.observe(canvas); });
  // Anything the drawing reads: redraw once when it changes.
  createEffect(on([g, hover, activePath, windowShown, () => settings.appearance.theme, () => settings.appearance.accent, reducedMotion, () => settings.appearance.lowPowerMode], kick, { defer: true }));
  onCleanup(() => { cancelAnimationFrame(raf); raf = -1; ro?.disconnect(); clearInterval(lapseTimer); });

  const set = <K extends keyof (GraphSettings & GraphExtra)>(k: K, v: (GraphSettings & GraphExtra)[K]) => { graphPrefs.update((s) => { (s as unknown as Record<string, unknown>)[k] = v; }); alpha = Math.max(alpha, 0.6); kick(); };
  type SliderKey = "repulsion" | "linkDistance" | "nodeSize" | "edgeWidth" | "edgeOpacity" | "labelFontSize" | "centerForce" | "spacing" | "sharedMin" | "depth";
  const slider = (k: SliderKey, min: number, max: number, stepv = 1, label?: string) => (
    <label class="mixer-row"><span>{label ?? t(`graph-${k.toLowerCase()}` as "graph-repulsion")}</span><input type="range" min={min} max={max} step={stepv} value={(g()[k] as number | undefined) ?? DEFAULTS[k] ?? min} onInput={(e) => set(k, Number(e.currentTarget.value))} /></label>
  );
  /** A small set of choices as buttons, so every option is in sight. */
  function Choice<T extends string>(p: { label: string; value: T; options: readonly T[]; text: (x: T) => string; onPick: (x: T) => void }) {
    return (
      <div class="graph-choice">
        <span class="graph-choice-label">{p.label}</span>
        <div class="graph-chips" role="radiogroup" aria-label={p.label}>
          <For each={p.options}>{(x) => <button role="radio" class="chip" aria-checked={p.value === x} onClick={() => p.onPick(x)}>{p.text(x)}</button>}</For>
        </div>
      </div>
    );
  }
  /** A section that folds; which ones are open is remembered. */
  const [openSecs, setOpenSecs] = createSignal<string[]>(JSON.parse(localStorage.getItem("nosidian.graphSections") ?? '["kinds","folders","color"]'));
  function Fold(p: { id: string; icon: JSX.Element; title: string; children: JSX.Element }) {
    const isOpen = () => openSecs().includes(p.id);
    const flip = () => { const next = isOpen() ? openSecs().filter((x) => x !== p.id) : [...openSecs(), p.id]; setOpenSecs(next); localStorage.setItem("nosidian.graphSections", JSON.stringify(next)); };
    return (
      <section class="graph-sec" classList={{ open: isOpen() }}>
        <button class="graph-sec-head" aria-expanded={isOpen()} onClick={flip}>{p.icon}<span>{p.title}</span><ChevronDown class="graph-sec-chev" aria-hidden="true" /></button>
        <Show when={isOpen()}><div class="graph-sec-body">{p.children}</div></Show>
      </section>
    );
  }
  /** Back to the default look and forces; filters, pins and links stay. */
  const resetLook = () => {
    graphPrefs.update((s) => {
      const d = DEFAULT_GRAPH_SETTINGS;
      Object.assign(s, { colorMode: d.colorMode, groupBy: d.groupBy, nodeShape: d.nodeShape, scaleByDegree: d.scaleByDegree, nodeSize: d.nodeSize, labelFontSize: d.labelFontSize, edgeWidth: d.edgeWidth, edgeOpacity: d.edgeOpacity, repulsion: d.repulsion, linkDistance: d.linkDistance, customPalette: [...d.customPalette], centerForce: 2, spacing: 18, layout: "network" });
    });
    alpha = Math.max(alpha, 0.6); kick();
  };

  const localMenu = (e: MouseEvent) => {
    const flip = (k: "localIn" | "localOut" | "localAll" | "arrows" | "showFiles" | "showMissing" | "showTags", label: MessageKey, was: boolean, sep = false) => ({ label: t(label), checked: g()[k] ?? was, sep, run: () => set(k, !(g()[k] ?? was)) });
    openMenu(e, [
      flip("localIn", "graph-local-in", true), flip("localOut", "graph-local-out", true), flip("localAll", "graph-local-all", true),
      flip("showTags", "graph-tags", false, true), flip("showFiles", "graph-files", false), flip("showMissing", "graph-missing", false), flip("arrows", "graph-arrows", false),
    ]);
  };

  return (
    <div class="graph-view" classList={{ compact: compact() }}>
      <Show when={!compact()}>
      <div class="graph-bar">
        <input class="input sm" type="search" placeholder={t("graph-filter")} aria-label={t("graph-filter")} value={filter()} onInput={(e) => setFilter(e.currentTarget.value)} />
        <label class="check"><input type="checkbox" checked={g().localOnly} onChange={(e) => set("localOnly", e.currentTarget.checked)} />{t("graph-local")}</label>
        <div class="graph-toolbar-actions">
        <button ref={showButton} class="btn sm graph-show-btn" aria-expanded={panel() === "visibility"} classList={{ "has-hidden": hasHidden() }} aria-label={t("graph-sec-show")} title={t("graph-sec-show")} onClick={() => setPanel(panel() === "visibility" ? null : "visibility")}><ListFilter aria-hidden="true" /><span>{t("graph-show")}</span></button>
        <button class="icon-btn" aria-pressed={linking() !== null} title={t("graph-link-mode")} aria-label={t("graph-link-mode")} onClick={() => { setLinking(linking() === null ? "" : null); kick(); }}><Link2 /></button>
        <button class="icon-btn" aria-pressed={lapse() !== null} title={t("graph-timelapse")} aria-label={t("graph-timelapse")} onClick={toggleLapse}>{lapse() !== null ? <Pause /> : <Play />}</button>
        <button ref={settingsButton} class="icon-btn" aria-expanded={panel() === "settings"} title={t("graph-settings")} aria-label={t("graph-settings")} onClick={() => setPanel(panel() === "settings" ? null : "settings")}><Settings2 /></button>
        </div>
      </div>
      </Show>
      <Show when={local()}>
        <div class="graph-local-bar">
          {slider("depth", 1, 6, 1, t("graph-depth", { count: g().depth ?? 1 }))}
          <button class="icon-btn sm" aria-haspopup="menu" title={t("graph-sec-show")} aria-label={t("graph-sec-show")} onClick={localMenu}><ListFilter /></button>
        </div>
      </Show>
      <div class="graph-body">
        <div class="graph-stage">
        <canvas ref={canvas} class="graph-canvas" tabIndex={0} role="img" aria-label={t("graph-canvas-label")} onKeyDown={canvasKey} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={(e) => { endTouch(e); if (dragging) dragging.pinned = wasPinned; dragging = null; panning = false; }} onPointerLeave={() => setHover(null)} onWheel={wheel}
          onContextMenu={(e) => { const n = pick(e); if (n?.note) noteItemMenu(e, n.note.path); else if (n?.kind === "file") openMenu(e, fileItems(n.id, e)); else if (n?.tag) tagMenu(e, n.label.replace(/^#/, "")); else e.preventDefault(); }} />
        <div class="graph-zoom glass-modal" role="group" aria-label={t("graph-zoom")}>
          <button class="icon-btn" title={t("graph-zoom-in")} aria-label={t("graph-zoom-in")} onClick={() => zoomBy(1.3)}><ZoomIn /></button>
          <button class="icon-btn" title={t("graph-zoom-out")} aria-label={t("graph-zoom-out")} onClick={() => zoomBy(1 / 1.3)}><ZoomOut /></button>
          <button class="icon-btn" title={t("graph-zoom-reset")} aria-label={t("graph-zoom-reset")} onClick={() => fit()}><Maximize /></button>
        </div>
        <Show when={hover()}>{(n) => <div class="graph-tip glass-modal" dir="auto">{n().label} · {n().shared ? t("graph-shared-tip", { name: n().shared!.join(", "), count: n().deg }) : t("graph-links", { count: n().deg })}</div>}</Show>
        <Show when={linking() !== null}>
          <div class="graph-hint glass-modal" role="status">
            <span dir="auto">{linking() ? t("graph-link-second", { name: labelOf(linking()!) }) : t("graph-link-first")}</span>
            <button class="icon-btn sm" title={t("action-cancel")} aria-label={t("action-cancel")} onClick={() => { setLinking(null); kick(); }}><X /></button>
          </div>
        </Show>
        <div class="graph-status glass-modal" role="status">
          {ready() ? t("graph-count", { nodes: visible().nodes.length, links: visible().edges.length }) : t("loading")}
        </div>
        </div>
        <Show when={panel() === "visibility"}>
          <aside class="graph-panel graph-visibility" aria-label={t("graph-sec-show")}>
            <header class="graph-panel-head">
              <strong>{t("graph-sec-show")}</strong>
              <button class="btn sm ghost" disabled={!hasHidden()} onClick={showAll}>{t("graph-show-all")}</button>
              <button class="icon-btn sm" aria-label={t("action-close")} onClick={() => { setPanel(null); showButton.focus(); }}><X /></button>
            </header>
            <div class="graph-panel-scroll">
              <div class="graph-visibility-group">
                <label class="check"><input type="checkbox" checked={g().showOrphans} onChange={(e) => set("showOrphans", e.currentTarget.checked)} />{t("graph-orphans")}</label>
                <label class="check"><input type="checkbox" checked={g().showTags} onChange={(e) => set("showTags", e.currentTarget.checked)} />{t("graph-tags")}</label>
                <label class="check"><input type="checkbox" checked={g().fieldLinks ?? true} onChange={(e) => set("fieldLinks", e.currentTarget.checked)} />{t("graph-field-links")}</label>
                <label class="check"><input type="checkbox" checked={g().showFiles ?? false} onChange={(e) => set("showFiles", e.currentTarget.checked)} />{t("graph-files")}</label>
                <label class="check"><input type="checkbox" checked={g().showMissing ?? false} onChange={(e) => set("showMissing", e.currentTarget.checked)} />{t("graph-missing")}</label>
              </div>
            </div>
            <div class="graph-visibility-nav" role="group" aria-label={t("graph-sec-show")}>
              <For each={[
                { id: "kinds", icon: ListFilter, label: "media-type" },
                { id: "folders", icon: Folder, label: "site-folder" },
                { id: "files", icon: File, label: "tab-files" },
              ] as const}>{(item) => (
                <button type="button" aria-pressed={visibilitySection() === item.id} onClick={() => setVisibilitySection(item.id)}>
                  <item.icon aria-hidden="true" /><span>{t(item.label)}</span>
                </button>
              )}</For>
            </div>
            <div class="graph-panel-scroll graph-visibility-list">
              <Show when={visibilitySection() === "kinds"}>
                <For each={KINDS}>{(kind) => <label class="check graph-visibility-row">
                  <input type="checkbox" checked={!(g().hideKinds ?? []).includes(kind)} onChange={() => toggleIn("hideKinds", kind)} />
                  {t(`graph-kind-${kind}`)}
                </label>}</For>
              </Show>
              <Show when={visibilitySection() === "folders"}>
                <For each={folders()} fallback={<p class="graph-visibility-empty muted">{t("no-results")}</p>}>{(folder) => {
                  const inherited = () => !!folder && folder.split("/").slice(0, -1).some((_, index, parts) => hiddenFolders().has(parts.slice(0, index + 1).join("/")));
                  return <label class="check graph-visibility-row graph-path">
                    <input type="checkbox" checked={!inherited() && !hiddenFolders().has(folder)} disabled={inherited()} onChange={() => toggleIn("hideFolders", folder)} />
                    <span dir="auto">{folder || t("files-root")}</span>
                  </label>;
                }}</For>
              </Show>
              <Show when={visibilitySection() === "files"}>
                <input class="input sm graph-file-search" type="search" aria-label={t("graph-filter")} placeholder={t("graph-filter")} value={fileFilter()}
                  onInput={(e) => { setFileFilter(e.currentTarget.value); setFileLimit(80); }} />
                <For each={matchingFiles().slice(0, fileLimit())} fallback={<p class="graph-visibility-empty muted">{t("no-results")}</p>}>{(note) => <label class="check graph-visibility-row graph-path">
                  <input type="checkbox" checked={!hiddenFiles().has(note.path) && !hiddenFolder(note.path, hiddenFolders())} disabled={hiddenFolder(note.path, hiddenFolders())} onChange={() => toggleIn("hideFiles", note.path)} />
                  <span dir="auto">{note.path}</span>
                </label>}</For>
                <Show when={matchingFiles().length > fileLimit()}>
                  <button class="btn sm ghost" onClick={() => setFileLimit(fileLimit() + 80)}>{t("nav-more")}</button>
                </Show>
              </Show>
            </div>
          </aside>
        </Show>
        <Show when={panel() === "settings"}>
          <aside class="graph-panel" aria-label={t("graph-settings")}>
            <header class="graph-panel-head">
              <strong>{t("graph-settings")}</strong>
              <button class="btn sm ghost" title={t("graph-reset-hint")} onClick={resetLook}><RotateCcw aria-hidden="true" />{t("graph-reset")}</button>
              <button class="icon-btn sm" title={t("action-close")} aria-label={t("action-close")} onClick={() => { setPanel(null); settingsButton.focus(); }}><X /></button>
            </header>
            <div class="graph-panel-scroll">
              <Fold id="color" icon={<Palette />} title={t("graph-sec-look")}>
                <Choice label={t("graph-color")} value={g().colorMode} options={["group", "kind", "heatmap", "age", "monochrome", "custom"] as const} text={(x) => t(`graph-color-${x}`)} onPick={(x) => set("colorMode", x)} />
                <Show when={g().colorMode === "custom"}>
                  <div class="graph-swatches">
                    <For each={GRAPH_PALETTE_PRESETS}>{(p) => <button class="swatch-row" aria-pressed={g().customPalette.join() === p.colors.join()} title={p.label} aria-label={p.label} onClick={() => set("customPalette", [...p.colors])}><For each={p.colors.slice(0, 4)}>{(c) => <span style={{ background: c }} />}</For></button>}</For>
                  </div>
                </Show>
                <Show when={g().colorMode === "group" || g().colorMode === "custom"}>
                  <Choice label={t("graph-group")} value={g().groupBy} options={["none", "folder", "tag", "degree", "created"] as const} text={(x) => t(`graph-group-${x}`)} onPick={(x) => set("groupBy", x)} />
                </Show>
                <div class="graph-choice">
                  <span class="graph-choice-label">{t("graph-shape")}</span>
                  <div class="graph-shapes" role="radiogroup" aria-label={t("graph-shape")}>
                    <For each={["circle", "square", "diamond", "hexagon", "triangle"] as const}>{(x) => (
                      <button role="radio" class="graph-shape-btn" aria-checked={g().nodeShape === x} title={t(`graph-shape-${x}`)} aria-label={t(`graph-shape-${x}`)} onClick={() => set("nodeShape", x)}>
                        <svg viewBox="0 0 20 20" aria-hidden="true"><path d={SHAPE_PATHS[x]} /></svg>
                      </button>
                    )}</For>
                  </div>
                </div>
                <label class="check"><input type="checkbox" checked={g().scaleByDegree} onChange={(e) => set("scaleByDegree", e.currentTarget.checked)} />{t("graph-scale-degree")}</label>
                <label class="check"><input type="checkbox" checked={g().arrows ?? false} onChange={(e) => set("arrows", e.currentTarget.checked)} />{t("graph-arrows")}</label>
                {slider("nodeSize", 4, 16)}
                {slider("labelFontSize", 9, 16)}
                {slider("edgeWidth", 0.5, 6, 0.1)}
                {slider("edgeOpacity", 0.1, 0.9, 0.05)}
              </Fold>
              <Fold id="groups" icon={<Search />} title={t("graph-sec-groups")}>
                <p class="muted sm graph-note">{t("graph-groups-hint")}</p>
                <For each={(g().colorGroups ?? []).map((_, i) => i)}>{(i) => {
                  const x = () => g().colorGroups?.[i];
                  const change = (to: Partial<{ query: string; color: string }>) => set("colorGroups", (g().colorGroups ?? []).map((y, k) => (k === i ? { ...y, ...to } : y)));
                  return (
                    <div class="graph-query">
                      <input type="color" class="color-input" aria-label={t("graph-color")} value={x()?.color ?? "#888888"} onInput={(e) => change({ color: e.currentTarget.value })} />
                      <input class="input sm" dir="auto" placeholder="tag:#idea" aria-label={t("graph-group-query")} value={x()?.query ?? ""} onChange={(e) => change({ query: e.currentTarget.value })} />
                      <button class="icon-btn sm" title={t("action-delete")} aria-label={t("action-delete")} onClick={() => set("colorGroups", (g().colorGroups ?? []).filter((_, k) => k !== i))}><X /></button>
                    </div>
                  );
                }}</For>
                <button class="btn sm align-start" onClick={() => { const list = g().colorGroups ?? []; set("colorGroups", [...list, { query: "", color: palette()[list.length % palette().length] }]); }}><Plus aria-hidden="true" />{t("graph-group-add")}</button>
              </Fold>
              <Fold id="layout" icon={<Waypoints />} title={t("graph-sec-layout")}>
                <Choice label={t("graph-layout")} value={g().layout ?? "network"} options={["network", "islands", "ring"] as const} text={(x) => t(`graph-layout-${x}`)} onPick={(x) => { set("layout", x); alpha = 1; }} />
                {slider("repulsion", 200, 3000, 20)}
                {slider("linkDistance", 30, 480, 5)}
                {slider("centerForce", 0, 12, 0.5)}
                {slider("spacing", 0, 80, 2)}
                <div class="row graph-actions">
                  <button class="btn sm" onClick={() => { unpinAll(); for (const n of visible().nodes) { n.x = (Math.random() - 0.5) * 400; n.y = (Math.random() - 0.5) * 400; n.vx = 0; n.vy = 0; } alpha = 1; touched = false; fitted = false; kick(); }}><Shuffle aria-hidden="true" />{t("graph-rearrange")}</button>
                  <Show when={pinCount()}><button class="btn sm" onClick={unpinAll}><PinOff aria-hidden="true" />{t("graph-unpin-all", { count: pinCount() })}</button></Show>
                </div>
              </Fold>
              <Fold id="links" icon={<Link2 />} title={t("graph-sec-links")}>
                <Show when={g().fieldLinks ?? true}>
                  <div class="graph-sub">
                    <label class="field graph-fields"><span>{t("graph-link-fields")}</span>
                      <textarea class="input sm" rows={2} dir="ltr" value={g().linkFields ?? DEFAULT_LINK_FIELDS.join(", ")} onChange={(e) => set("linkFields", e.currentTarget.value)} />
                      <span class="muted sm">{t("graph-link-fields-hint")}</span>
                    </label>
                    {slider("sharedMin", 1, 6, 1, t("graph-shared-min", { count: g().sharedMin ?? 2 }))}
                  </div>
                </Show>
                <p class="muted sm graph-note">{t("graph-link-how")}</p>
                <button class="btn sm align-start" aria-pressed={linking() !== null} onClick={() => { setLinking(linking() === null ? "" : null); kick(); }}><Link2 aria-hidden="true" />{t("graph-link-mode")}</button>
                <Show when={(g().manualLinks ?? []).length}>
                  <div class="stack graph-manual">
                    <span class="graph-manual-title">{t("graph-manual-links")}</span>
                    <ul>
                      <For each={g().manualLinks}>{(l) => (
                        <li><span dir="auto">{labelOf(l.a)} ↔ {labelOf(l.b)}</span>
                          <button class="icon-btn xs" title={t("action-delete")} aria-label={t("action-delete")} onClick={() => graphPrefs.update((s) => { s.manualLinks = removeManualLink(s.manualLinks ?? [], l.a, l.b); })}><X /></button>
                        </li>
                      )}</For>
                    </ul>
                  </div>
                </Show>
              </Fold>
            </div>
          </aside>
        </Show>
      </div>
      <ul class="sr-only" aria-label={t("view-graph")}>
        <For each={visible().nodes.filter((n) => n.note).slice(0, 300)}>{(n) => <li><button onClick={() => openNote(n.note!.path)}>{n.label}, {t("graph-links", { count: n.deg })}</button></li>}</For>
      </ul>
    </div>
  );
}
