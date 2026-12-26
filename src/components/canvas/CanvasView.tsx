// Canvas board for .canvas files (JSON Canvas, opens in Obsidian too) with a
// drawing layer in the spirit of Excalidraw: cards, notes from the vault,
// web links, groups and arrows between them, plus freehand pen, shapes, free
// text and an eraser. Pan with the hand tool, two fingers, the middle button
// or Space; zoom with the wheel or a pinch. Undo and redo, export as a
// Markdown outline note, SVG or PNG.
import { For, Show, createEffect, createMemo, createSignal, on, onCleanup, onMount, type JSX } from "solid-js";
import { createStore, produce, reconcile, unwrap } from "solid-js/store";
import {
  ArrowRight, Circle, Diamond, Download, Eraser, FileText, Group, Hand, Link as LinkIcon, Maximize2, Minus, MousePointer2, MoreHorizontal,
  PenLine, Plus, Redo2, Shapes, Share2, Square, StickyNote, Trash2, Type, Undo2, Copy, Slash,
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, AlignHorizontalSpaceAround, AlignVerticalSpaceAround,
  Columns3, ExternalLink, FilePlus2, Focus, Grid3x3, Heading, ImageOff, Image as ImageIcon, LayoutGrid, Lock, LockOpen, Pencil, Rows3,
} from "lucide-solid";
import { t, tPlain } from "../../i18n";
import {
  anchor, arrange, boardBounds, boardToMarkdown, center, colorValue, contains, isCard, newId, parseBoard, penPath, PRESET_COLORS, segDist,
  serializeBoard, simplify, type Arrange, type Board, type BoardEdge, type BoardNode, type Box, type Side,
} from "../../core/canvasDoc";
import { noteTitle, renderMarkdown } from "../../lib/markdown";
import { attachmentList, blobUrl, fileKind } from "../../lib/attachments";
import { blocksOf, findAnchor, idInsert, newBlockId, sectionOf } from "../../lib/anchors";
import { FRAME_SANDBOX, framedPage, isEmbedUrl } from "../../lib/mediaEmbeds";
import { newNoteFolder } from "../../state/pkm";
import { Editor, editorFor } from "../Editor";
import { paintAttrs, saveSvgAs, svgToPng, SVG_PROLOG } from "../../lib/svgExport";
import { shareImage } from "../../backend/share";
import { backend } from "../../backend";
import { contents, createNote, ensureLoaded, openNote, refresh, setContent, tree } from "../../state/vault";
import { askText, isMobile, toast } from "../../state/ui";
import { openMenu, type MenuItem } from "../ContextMenu";
import { disposePlayers, enhance, followHref, followLink } from "../Reader";
import { openWebLink } from "../../state/webViewer";

type Tool = "select" | "hand" | "pen" | "eraser" | "rect" | "ellipse" | "diamond" | "arrow" | "line" | "text" | "card";
const SHAPES: Tool[] = ["rect", "ellipse", "diamond", "line"];
const KEYS: Record<string, Tool> = { v: "select", h: "hand", p: "pen", e: "eraser", r: "rect", o: "ellipse", d: "diamond", a: "arrow", l: "line", t: "text", n: "card" };
const WIDTHS = [2, 4, 8];
const DEFAULT_INK = "var(--board-ink)";

type Mode =
  | { kind: "pan"; x: number; y: number }
  | { kind: "move"; x: number; y: number; start: Map<string, { x: number; y: number }>; edges: Map<string, { x1?: number; y1?: number; x2?: number; y2?: number }>; moved: boolean; again?: string }
  | { kind: "resize"; id: string; x: number; y: number; w: number; h: number; ox: number; oy: number }
  | { kind: "marquee"; x0: number; y0: number; x1: number; y1: number; add: boolean }
  | { kind: "pen"; id: string }
  | { kind: "shape"; id: string; x0: number; y0: number }
  | { kind: "arrow"; id: string }
  | { kind: "erase" }
  | { kind: "endpoint"; id: string; end: "from" | "to" };

const IMAGE_RE = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;

export default function CanvasView(props: { path: string }) {
  const [board, setBoard] = createStore<Board>({ nodes: [], edges: [] });
  const [view, setView] = createSignal({ x: 0, y: 0, k: 1 });
  const [tool, setTool] = createSignal<Tool>("select");
  const [sel, setSel] = createSignal<Set<string>>(new Set());
  const [mode, setMode] = createSignal<Mode | null>(null);
  const [editing, setEditing] = createSignal<string | null>(null);
  const [hoverNode, setHoverNode] = createSignal<string | null>(null);
  const [style, setStyle] = createSignal<{ color?: string; stroke: number; fill: boolean }>({ stroke: 2, fill: false });
  const [undo, setUndo] = createSignal<string[]>([]);
  const [redo, setRedo] = createSignal<string[]>([]);
  const [picker, setPicker] = createSignal<null | { x: number; y: number }>(null);
  /** The group a background picture is being chosen for. */
  const [backdrop, setBackdrop] = createSignal<string | null>(null);
  const locked = () => !!board.locked;
  let host!: HTMLDivElement;
  let lastSaved = "";
  let space = false;

  // ---------- Load and save ----------
  void ensureLoaded(props.path);
  let loaded = false;
  createEffect(on(() => contents[props.path], (text) => {
    if (text === undefined || text === lastSaved) return;
    lastSaved = text;
    setBoard(reconcile(parseBoard(text)));
    // Frame the board once, when it first opens.
    if (!loaded) { loaded = true; requestAnimationFrame(() => { if (board.nodes.length || board.edges.length) fit(); }); }
  }));
  const snapshot = () => serializeBoard(unwrap(board));
  /** Record the state before a change (for undo). */
  const checkpoint = () => { setUndo((u) => [...u.slice(-79), snapshot()]); setRedo([]); };
  const save = () => { const text = snapshot(); if (text === lastSaved) return; lastSaved = text; setContent(props.path, text); };
  const change = (fn: (b: Board) => void, record = true) => { if (record) checkpoint(); setBoard(produce(fn)); save(); };
  const stepHistory = (back: boolean) => {
    const from = back ? undo() : redo();
    if (!from.length) return;
    const cur = snapshot();
    const prev = from[from.length - 1];
    if (back) { setUndo(from.slice(0, -1)); setRedo((r) => [...r, cur]); } else { setRedo(from.slice(0, -1)); setUndo((u) => [...u, cur]); }
    setBoard(reconcile(parseBoard(prev)));
    setSel(new Set<string>());
    save();
  };

  const nodeById = createMemo(() => new Map(board.nodes.map((n) => [n.id, n])));
  const edgeById = createMemo(() => new Map(board.edges.map((e) => [e.id, e])));

  // ---------- Coordinates ----------
  const toWorld = (cx: number, cy: number) => { const r = host.getBoundingClientRect(); const v = view(); return { x: (cx - r.left - v.x) / v.k, y: (cy - r.top - v.y) / v.k }; };
  const zoomAt = (f: number, cx: number, cy: number) => setView((v) => {
    const k = Math.min(4, Math.max(0.1, v.k * f));
    return { k, x: cx - ((cx - v.x) * k) / v.k, y: cy - ((cy - v.y) * k) / v.k };
  });
  const zoomBy = (f: number) => zoomAt(f, host.clientWidth / 2, host.clientHeight / 2);
  const fit = () => fitTo(boardBounds(unwrap(board)));
  const fitTo = (b: Box | null) => {
    if (!b || !host?.clientWidth) { setView({ x: host?.clientWidth / 2 || 0, y: host?.clientHeight / 2 || 0, k: 1 }); return; }
    const pad = 48;
    const k = Math.min(1.2, Math.max(0.1, Math.min((host.clientWidth - pad * 2) / Math.max(1, b.width), (host.clientHeight - pad * 2) / Math.max(1, b.height))));
    setView({ k, x: (host.clientWidth - b.width * k) / 2 - b.x * k, y: (host.clientHeight - b.height * k) / 2 - b.y * k });
  };
  const zoomToSelection = () => {
    const nodes = board.nodes.filter((n) => sel().has(n.id)), edges = board.edges.filter((e) => sel().has(e.id));
    const ends = edges.flatMap((e) => { const { from, to } = edgeEnds(e); return [from, to]; }).map((p) => ({ x: p.x, y: p.y, width: 1, height: 1 }));
    fitTo(boardBounds({ nodes: [...nodes, ...(ends as BoardNode[])], edges: [] }));
  };
  const groupsMenu = (e: MouseEvent) => {
    const list = board.nodes.filter((n) => n.type === "group").sort((a, b) => a.y - b.y || a.x - b.x);
    openMenu({ clientX: e.clientX, clientY: e.clientY }, list.map((g) => ({ label: g.label || t("canvas-group"), icon: <Group />, run: () => { setSel(new Set([g.id])); fitTo(g); } })));
  };
  onMount(() => { if (!board.nodes.length) setView({ x: host.clientWidth / 2, y: host.clientHeight / 3, k: 1 }); });

  // ---------- Geometry ----------
  const edgeEnds = (e: BoardEdge) => {
    const a = e.fromNode ? nodeById().get(e.fromNode) : undefined;
    const b = e.toNode ? nodeById().get(e.toNode) : undefined;
    const pa = a ? center(a) : { x: e.x1 ?? 0, y: e.y1 ?? 0 };
    const pb = b ? center(b) : { x: e.x2 ?? 0, y: e.y2 ?? 0 };
    const from = a ? anchor(a, e.fromSide, pb) : { ...pa, side: undefined as Side | undefined };
    const to = b ? anchor(b, e.toSide, from) : { ...pb, side: undefined as Side | undefined };
    return { from, to };
  };
  const NORMAL: Record<Side, [number, number]> = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };
  const edgeD = (e: BoardEdge) => {
    const { from, to } = edgeEnds(e);
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    if (!from.side && !to.side) return { d: `M${from.x},${from.y} L${to.x},${to.y}`, from, to, mid: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, endDir: Math.atan2(to.y - from.y, to.x - from.x), startDir: Math.atan2(from.y - to.y, from.x - to.x) };
    const c = Math.min(160, Math.max(30, dist * 0.4));
    const [fx, fy] = from.side ? NORMAL[from.side] : [0, 0];
    const [tx, ty] = to.side ? NORMAL[to.side] : [0, 0];
    const c1 = { x: from.x + fx * c, y: from.y + fy * c }, c2 = { x: to.x + tx * c, y: to.y + ty * c };
    const mid = { x: 0.125 * from.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * to.x, y: 0.125 * from.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * to.y };
    return { d: `M${from.x},${from.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${to.x},${to.y}`, from, to, mid, endDir: Math.atan2(to.y - c2.y, to.x - c2.x), startDir: Math.atan2(from.y - c1.y, from.x - c1.x) };
  };
  const arrowHead = (x: number, y: number, dir: number, size: number) => {
    const a1 = dir + Math.PI * 0.82, a2 = dir - Math.PI * 0.82;
    return `M${x + Math.cos(a1) * size},${y + Math.sin(a1) * size} L${x},${y} L${x + Math.cos(a2) * size},${y + Math.sin(a2) * size}`;
  };
  const nodeAtPoint = (p: { x: number; y: number }, exclude?: string) => {
    // Top-most first; groups last so cards inside them win.
    const list = [...board.nodes].reverse();
    return list.find((n) => n.id !== exclude && n.type !== "pen" && n.type !== "group" && p.x >= n.x && p.y >= n.y && p.x <= n.x + n.width && p.y <= n.y + n.height)
      ?? list.find((n) => n.id !== exclude && n.type === "group" && p.x >= n.x && p.y >= n.y && p.x <= n.x + n.width && p.y <= n.y + 32);
  };

  // ---------- Creating ----------
  const inkOf = (c?: string) => colorValue(c, DEFAULT_INK);
  const addNode = (n: Omit<BoardNode, "id">, edit = false) => {
    const node = { id: newId(), ...n } as BoardNode;
    change((b) => { b.nodes.push(node); });
    setSel(new Set([node.id]));
    if (edit) queueMicrotask(() => setEditing(node.id));
    return node;
  };
  const addCardAt = (p: { x: number; y: number }, extra: Partial<BoardNode> = {}) =>
    addNode({ type: "text", x: Math.round(p.x - 130), y: Math.round(p.y - 50), width: 260, height: 120, text: "", color: style().color, ...extra }, !extra.file && !extra.url);
  const addFileCard = (path: string, p: { x: number; y: number }) => {
    if (/\.(md|canvas)$/i.test(path)) void ensureLoaded(path);
    const kind = fileKind(path);
    const [width, height] = kind === "pdf" ? [420, 520] : kind === "video" ? [480, 330] : kind === "audio" ? [360, 150] : kind === "image" ? [320, 220] : [320, 180];
    addNode({ type: "file", file: path, x: Math.round(p.x - width / 2), y: Math.round(p.y - height / 2), width, height });
  };
  const addLink = async (p: { x: number; y: number }) => {
    const url = await askText(t("canvas-add-link"), "https://", t("action-add"));
    if (url && /^https?:\/\/\S+$/i.test(url.trim())) addNode({ type: "link", url: url.trim(), x: Math.round(p.x - 240), y: Math.round(p.y - 160), width: 480, height: 320 });
  };
  const addGroup = () => {
    const chosen = board.nodes.filter((n) => sel().has(n.id));
    const b = chosen.length ? boardBounds({ nodes: chosen, edges: [] })! : (() => { const c = toWorld(host.getBoundingClientRect().left + host.clientWidth / 2, host.getBoundingClientRect().top + host.clientHeight / 2); return { x: c.x - 200, y: c.y - 150, width: 400, height: 300 }; })();
    const g: BoardNode = { id: newId(), type: "group", x: b.x - 30, y: b.y - 50, width: b.width + 60, height: b.height + 80, label: t("canvas-group"), color: style().color };
    change((bd) => { bd.nodes.unshift(g); });
    setSel(new Set([g.id]));
    queueMicrotask(() => setEditing(g.id));
  };
  /** Near `p`, a spot where a w×h card does not cover another card (stepping down and right). */
  const freeSpot = (p: { x: number; y: number }, w: number, h: number) => {
    const hits = (q: { x: number; y: number }) => board.nodes.some((n) => n.type !== "group" && n.type !== "pen" && q.x - w / 2 < n.x + n.width + 20 && q.x + w / 2 > n.x - 20 && q.y - h / 2 < n.y + n.height + 20 && q.y + h / 2 > n.y - 20);
    for (let i = 0; i < 40; i++) {
      const q = { x: p.x + (i % 4) * (w + 30), y: p.y + Math.floor(i / 4) * (h + 30) };
      if (!hits(q)) return q;
    }
    return p;
  };
  const viewCenter = () => { const r = host.getBoundingClientRect(); return toWorld(r.left + host.clientWidth / 2, r.top + host.clientHeight / 2); };

  /** Nodes whose text can be typed in place. */
  const editable = (n: BoardNode) => n.type === "text" || n.type === "label" || n.type === "group" || n.type === "rect" || n.type === "ellipse" || n.type === "diamond";

  /** Notes are written in their card as well. */
  const canEdit = (n: BoardNode) => editable(n) || (n.type === "file" && /\.md$/i.test(n.file ?? "") && tree.notes.some((x) => x.path === n.file));

  // ---------- Selection helpers ----------
  const selectOnly = (id: string | null) => setSel(new Set(id ? [id] : []));
  const deleteSelection = () => {
    const ids = sel();
    if (!ids.size) return;
    change((b) => {
      b.nodes = b.nodes.filter((n) => !ids.has(n.id));
      const left = new Set(b.nodes.map((n) => n.id));
      b.edges = b.edges.filter((e) => !ids.has(e.id) && (!e.fromNode || left.has(e.fromNode)) && (!e.toNode || left.has(e.toNode)));
    });
    setSel(new Set<string>());
  };
  const duplicate = () => {
    const ids = sel();
    const map = new Map<string, string>();
    const nodes = board.nodes.filter((n) => ids.has(n.id)).map((n) => { const id = newId(); map.set(n.id, id); return { ...structuredClone(unwrap(n)), id, x: n.x + 30, y: n.y + 30 }; });
    const edges = board.edges.filter((e) => ids.has(e.id) || (e.fromNode && map.has(e.fromNode) && e.toNode && map.has(e.toNode))).map((e) => {
      const c = { ...structuredClone(unwrap(e)), id: newId() };
      if (c.fromNode) c.fromNode = map.get(c.fromNode) ?? c.fromNode; else { c.x1 = (c.x1 ?? 0) + 30; c.y1 = (c.y1 ?? 0) + 30; }
      if (c.toNode) c.toNode = map.get(c.toNode) ?? c.toNode; else { c.x2 = (c.x2 ?? 0) + 30; c.y2 = (c.y2 ?? 0) + 30; }
      return c;
    });
    if (!nodes.length && !edges.length) return;
    change((b) => { b.nodes.push(...nodes); b.edges.push(...edges); });
    setSel(new Set([...nodes.map((n) => n.id), ...edges.map((e) => e.id)]));
  };
  const applyStyle = (patch: Partial<{ color: string | undefined; stroke: number; fill: boolean }>) => {
    setStyle((s) => ({ ...s, ...patch }));
    const ids = sel();
    if (!ids.size) return;
    change((b) => {
      for (const n of b.nodes) if (ids.has(n.id)) {
        if ("color" in patch) { if (patch.color) n.color = patch.color; else delete n.color; }
        if (patch.stroke !== undefined && !isCard(n)) n.stroke = patch.stroke;
        if (patch.fill !== undefined && ["rect", "ellipse", "diamond"].includes(n.type)) n.fill = patch.fill;
      }
      for (const e of b.edges) if (ids.has(e.id)) {
        if ("color" in patch) { if (patch.color) e.color = patch.color; else delete e.color; }
        if (patch.stroke !== undefined) e.stroke = patch.stroke;
      }
    });
  };
  const chosenCards = () => board.nodes.filter((n) => sel().has(n.id));
  /** Line up or spread the chosen cards; a group takes what is inside it along. */
  const lineUp = (how: Arrange) => {
    const all = chosenCards();
    const top = all.filter((n) => !all.some((g) => g !== n && g.type === "group" && contains(g, n)));
    const to = arrange(top.map((n) => ({ id: n.id, x: n.x, y: n.y, width: n.width, height: n.height })), how);
    change((b) => {
      const by = new Map<string, [number, number]>();
      for (const n of b.nodes) {
        const p = to.get(n.id);
        if (!p) continue;
        const d: [number, number] = [Math.round(p.x - n.x), Math.round(p.y - n.y)];
        by.set(n.id, d);
        if (n.type === "group") for (const m of b.nodes) if (m !== n && !to.has(m.id) && contains(n, m)) by.set(m.id, d);
      }
      for (const n of b.nodes) { const d = by.get(n.id); if (d) { n.x += d[0]; n.y += d[1]; } }
    });
    requestAnimationFrame(() => host.focus({ preventScroll: true }));
  };
  const alignMenu = (e: MouseEvent) => {
    const item = (how: Arrange, icon: JSX.Element, sep = false): MenuItem => ({ label: t(`canvas-al-${how}`), icon, sep, run: () => lineUp(how) });
    const three = chosenCards().length > 2;
    openMenu({ clientX: e.clientX, clientY: e.clientY }, [
      item("left", <AlignStartVertical />), item("center", <AlignCenterVertical />), item("right", <AlignEndVertical />),
      item("top", <AlignStartHorizontal />, true), item("middle", <AlignCenterHorizontal />), item("bottom", <AlignEndHorizontal />),
      ...(three ? [item("space-x", <AlignHorizontalSpaceAround />, true), item("space-y", <AlignVerticalSpaceAround />)] : []),
      item("row", <Columns3 />, true), item("column", <Rows3 />), item("grid", <Grid3x3 />),
    ]);
  };
  const setNode = (id: string, fn: (n: BoardNode) => void) => change((b) => { const n = b.nodes.find((x) => x.id === id); if (n) fn(n); });
  /** A text card's words as a note of its own; the card then shows that note. */
  const cardToNote = async (n: BoardNode) => {
    const first = (n.text ?? "").split("\n").map((l) => l.replace(/^[#>\s*-]+/, "").trim()).find(Boolean) ?? "";
    const name = await askText(t("canvas-to-note"), first.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60), t("action-create"));
    if (!name?.trim()) return;
    const path = await createNote(name.trim(), newNoteFolder(), n.text ?? "", false, true);
    if (path) setNode(n.id, (x) => { x.type = "file"; x.file = path; delete x.text; });
  };
  /** Show only a heading's part or one block of the note in a card. */
  const narrow = async (n: BoardNode, e: MouseEvent) => {
    const path = n.file!;
    await ensureLoaded(path);
    const src = contents[path] ?? "";
    const blocks = blocksOf(src);
    const pick = (sub: string | undefined) => setNode(n.id, (x) => { if (sub) x.subpath = sub; else delete x.subpath; });
    const isHead = (b: { text: string }) => /^#{1,6}\s/.test(b.text);
    openMenu({ clientX: e.clientX, clientY: e.clientY }, [
      { label: t("canvas-whole-note"), icon: <FileText />, mark: !n.subpath, run: () => pick(undefined) },
      ...blocks.filter(isHead).map((b, i): MenuItem => { const name = b.text.replace(/^#+\s+/, "").replace(/\s+#+$/, ""); return { label: name, icon: <Heading />, sep: !i, mark: n.subpath === `#${name}`, run: () => pick(`#${name}`) }; }),
      ...blocks.filter((b) => !isHead(b)).map((b, i): MenuItem => ({
        label: b.text.slice(0, 90), sep: !i, mark: !!b.id && n.subpath === `#^${b.id}`,
        run: () => {
          let id = b.id;
          if (!id) { id = newBlockId(); const put = idInsert(src, b, id); setContent(path, src.slice(0, put.at) + put.text + src.slice(put.at)); }
          pick(`#^${id}`);
        },
      })),
    ], { search: true, minWidth: 300 });
  };
  const openCard = (n: BoardNode) => { if (n.type === "link" && n.url) void openWebLink(n.url); else if (n.file) followLink(`${n.file}${n.subpath ?? ""}`, props.path); };
  const setLocked = (on: boolean) => { change((b) => { if (on) b.locked = true; else delete b.locked; }, false); setSel(new Set<string>()); setEditing(null); setTool("select"); };

  const context = (e: MouseEvent) => {
    if ((e.target as Element).closest(".board-ui, .board-edit, .board-note-edit, input, textarea")) return;
    e.preventDefault();
    const info = targetInfo(document.elementFromPoint(e.clientX, e.clientY) ?? (e.target as Element));
    const id = info && !("handle" in info) ? info.id : undefined;
    const at = toWorld(e.clientX, e.clientY);
    if (locked()) {
      const n = id ? nodeById().get(id) : undefined;
      openMenu(e, [...(n && (n.file || n.url) ? [{ label: t("menu-open"), icon: <ExternalLink />, run: () => openCard(n) }] : []), { label: t("mindmap-fit"), icon: <Maximize2 />, run: fit }, { label: t("canvas-unlock"), icon: <LockOpen />, run: () => setLocked(false) }]);
      return;
    }
    if (!id) {
      openMenu(e, [
        { label: t("canvas-tool-card"), icon: <StickyNote />, run: () => { addCardAt(at); } },
        { label: t("canvas-add-note"), icon: <FileText />, run: () => setPicker(at) },
        { label: t("canvas-add-link"), icon: <LinkIcon />, run: () => void addLink(at) },
        { label: t("canvas-add-group"), icon: <Group />, run: addGroup },
        { label: t("mindmap-fit"), icon: <Maximize2 />, sep: true, run: fit },
        ...(board.nodes.some((n) => n.type === "group") ? [{ label: t("canvas-go-group"), icon: <Focus />, run: () => groupsMenu(e) }] : []),
        { label: t("canvas-lock"), icon: <Lock />, run: () => setLocked(true) },
      ]);
      return;
    }
    if (!sel().has(id)) selectOnly(id);
    const n = sel().size === 1 ? nodeById().get(id) : undefined;
    const items: MenuItem[] = [];
    if (n && (n.type === "file" || n.type === "link")) items.push({ label: t(n.type === "link" ? "canvas-open-browser" : "menu-open"), icon: <ExternalLink />, run: () => openCard(n) });
    if (n && canEdit(n)) items.push({ label: t("canvas-edit-text"), icon: <Pencil />, run: () => setEditing(n.id) });
    if (n?.type === "file" && /\.md$/i.test(n.file ?? "")) items.push({ label: t("canvas-narrow"), icon: <Heading />, run: () => void narrow(n, e) });
    if (n?.type === "text") items.push({ label: t("canvas-to-note"), icon: <FilePlus2 />, run: () => void cardToNote(n) });
    if (n?.type === "group") {
      items.push({ label: t("canvas-bg-set"), icon: <ImageIcon />, run: () => setBackdrop(n.id) });
      if (n.background) {
        for (const x of ["cover", "ratio", "repeat"] as const) items.push({ label: t(`canvas-bg-${x}`), mark: (n.backgroundStyle ?? "cover") === x, run: () => setNode(n.id, (g) => { g.backgroundStyle = x; }) });
        items.push({ label: t("canvas-bg-none"), icon: <ImageOff />, run: () => setNode(n.id, (g) => { delete g.background; delete g.backgroundStyle; }) });
      }
    }
    if (chosenCards().length > 1) items.push({ label: t("canvas-align"), icon: <LayoutGrid />, sep: items.length > 0, run: () => alignMenu(e) }, { label: t("canvas-add-group"), icon: <Group />, run: addGroup });
    items.push(
      { label: t("canvas-zoom-sel"), icon: <Focus />, sep: true, run: zoomToSelection },
      { label: t("canvas-duplicate"), icon: <Copy />, run: duplicate },
      { label: t("action-delete"), icon: <Trash2 />, danger: true, sep: true, run: deleteSelection },
    );
    openMenu(e, items);
  };
  const toggleEnds = (which: "fromEnd" | "toEnd") => change((b) => {
    for (const e of b.edges) if (sel().has(e.id)) {
      const on = which === "toEnd" ? e.toEnd !== "none" : e.fromEnd === "arrow";
      e[which] = on ? "none" : "arrow";
    }
  });

  // ---------- Pointer ----------
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  const targetInfo = (el: Element | null) => {
    const handle = el?.closest<HTMLElement>("[data-handle]");
    if (handle) return { handle: handle.dataset.handle!, id: handle.dataset.for! };
    const end = el?.closest<SVGElement>("[data-end]");
    if (end) return { end: end.dataset.end as "from" | "to", id: end.dataset.for! };
    const hit = el?.closest<HTMLElement | SVGElement>("[data-id]");
    return hit ? { id: hit.dataset.id! } : null;
  };
  const down = (e: PointerEvent) => {
    if ((e.target as Element).closest(".board-ui, .board-edit, .board-note-edit, a, button, input, textarea, video, audio")) return;
    // Clicking away from a text box keeps what was typed: blurring it saves, then closes it.
    if (editing()) { const box = host.querySelector<HTMLTextAreaElement>(".board-edit"); if (box) box.blur(); if (editing()) setEditing(null); }
    // Take focus by hand and stop the browser moving it, so a text box opened by this press keeps it.
    e.preventDefault();
    host.focus({ preventScroll: true });
    host.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) { cancelMode(); setMode({ kind: "pan", x: e.clientX, y: e.clientY }); return; }
    const p = toWorld(e.clientX, e.clientY);
    const tl = tool();
    if (e.button === 1 || space || tl === "hand" || (locked() && e.button === 0)) { setMode({ kind: "pan", x: e.clientX, y: e.clientY }); return; }
    if (e.button !== 0) return;
    const info = targetInfo(e.target as Element);
    if (tl === "pen") {
      const id = newId();
      checkpoint();
      setBoard(produce((b) => { b.nodes.push({ id, type: "pen", x: p.x, y: p.y, width: 1, height: 1, points: [0, 0], color: style().color, stroke: style().stroke }); }));
      setMode({ kind: "pen", id });
      return;
    }
    if (tl === "eraser") { checkpoint(); setMode({ kind: "erase" }); eraseAt(e.clientX, e.clientY); return; }
    if (tl === "rect" || tl === "ellipse" || tl === "diamond") {
      const id = newId();
      checkpoint();
      setBoard(produce((b) => { b.nodes.push({ id, type: tl, x: p.x, y: p.y, width: 1, height: 1, color: style().color, stroke: style().stroke, fill: style().fill || undefined }); }));
      setMode({ kind: "shape", id, x0: p.x, y0: p.y });
      return;
    }
    if (tl === "arrow" || tl === "line") {
      const id = newId();
      const from = nodeAtPoint(p);
      checkpoint();
      const edge: BoardEdge = { id, x2: p.x, y2: p.y, color: style().color, stroke: style().stroke > 2 ? style().stroke : undefined, toEnd: tl === "line" ? "none" : undefined };
      if (from && from.type !== "pen") edge.fromNode = from.id; else { edge.x1 = p.x; edge.y1 = p.y; }
      setBoard(produce((b) => { b.edges.push(edge); }));
      setMode({ kind: "arrow", id });
      return;
    }
    // The text and card tools on something that already holds text edit it instead of adding a new box.
    if ((tl === "text" || tl === "card") && info?.id && !("handle" in info) && !("end" in info)) {
      const hit = nodeById().get(info.id);
      if (hit && editable(hit)) { selectOnly(hit.id); setEditing(hit.id); setTool("select"); return; }
    }
    if (tl === "text") { addNode({ type: "label", x: Math.round(p.x), y: Math.round(p.y - 14), width: 200, height: 32, text: "", color: style().color, size: 20 }, true); setTool("select"); return; }
    if (tl === "card") { addCardAt(p); setTool("select"); return; }
    // Select tool.
    if (info && "handle" in info) {
      if (info.handle === "resize") {
        const n = nodeById().get(info.id)!;
        checkpoint();
        setMode({ kind: "resize", id: n.id, x: p.x, y: p.y, w: n.width, h: n.height, ox: n.x, oy: n.y });
      } else {
        // Drag from a side dot to draw an arrow out of this node.
        const id = newId();
        checkpoint();
        setBoard(produce((b) => { b.edges.push({ id, fromNode: info.id, fromSide: info.handle as Side, x2: p.x, y2: p.y, color: style().color }); }));
        setMode({ kind: "arrow", id });
      }
      return;
    }
    if (info && "end" in info) { checkpoint(); setMode({ kind: "endpoint", id: info.id, end: info.end ?? "to" }); return; }
    if (info?.id && (nodeById().has(info.id) || edgeById().has(info.id))) {
      const id = info.id;
      let ids = sel();
      const again = !e.shiftKey && ids.size === 1 && ids.has(id);
      if (e.shiftKey) { ids = new Set(ids); if (ids.has(id)) ids.delete(id); else ids.add(id); setSel(ids); }
      else if (!ids.has(id)) { ids = new Set([id]); setSel(ids); }
      startMove(e, ids, again ? id : undefined);
      return;
    }
    // Empty space: touch pans, mouse draws a selection box.
    if (e.pointerType === "touch") { setSel(new Set<string>()); setMode({ kind: "pan", x: e.clientX, y: e.clientY }); return; }
    if (!e.shiftKey) setSel(new Set<string>());
    setMode({ kind: "marquee", x0: p.x, y0: p.y, x1: p.x, y1: p.y, add: e.shiftKey });
  };
  const startMove = (e: PointerEvent, ids: Set<string>, again?: string) => {
    const start = new Map<string, { x: number; y: number }>();
    const edges = new Map<string, { x1?: number; y1?: number; x2?: number; y2?: number }>();
    for (const n of board.nodes) if (ids.has(n.id)) {
      start.set(n.id, { x: n.x, y: n.y });
      // Moving a group carries what is inside it.
      if (n.type === "group") for (const m of board.nodes) if (m !== n && contains(n, m)) start.set(m.id, { x: m.x, y: m.y });
    }
    for (const ed of board.edges) {
      const free = { x1: ed.x1, y1: ed.y1, x2: ed.x2, y2: ed.y2 };
      if (ids.has(ed.id) || (!ed.fromNode && ed.toNode && start.has(ed.toNode)) || (!ed.toNode && ed.fromNode && start.has(ed.fromNode)) || (!ed.fromNode && !ed.toNode && false)) edges.set(ed.id, free);
    }
    checkpoint();
    const p = toWorld(e.clientX, e.clientY);
    setMode({ kind: "move", x: p.x, y: p.y, start, edges, moved: false, again });
  };
  const cancelMode = () => {
    const m = mode();
    if (m?.kind === "pen" || m?.kind === "shape" || m?.kind === "arrow") setBoard(produce((b) => { b.nodes = b.nodes.filter((n) => n.id !== (m as { id: string }).id); b.edges = b.edges.filter((x) => x.id !== (m as { id: string }).id); }));
    setMode(null);
  };
  const eraseAt = (cx: number, cy: number) => {
    const p = toWorld(cx, cy);
    const r = 8 / view().k;
    const hitIds = new Set<string>();
    for (const n of board.nodes) {
      if (n.type === "pen" && n.points) {
        const pts = n.points;
        for (let i = 0; i + 3 < pts.length || i === 0; i += 2) {
          const ax = n.x + pts[i], ay = n.y + pts[i + 1], bx = n.x + (pts[i + 2] ?? pts[i]), by = n.y + (pts[i + 3] ?? pts[i + 1]);
          if (segDist(p.x, p.y, ax, ay, bx, by) <= r + (n.stroke ?? 2)) { hitIds.add(n.id); break; }
          if (i + 3 >= pts.length) break;
        }
      } else if (!isCard(n) && p.x >= n.x - r && p.y >= n.y - r && p.x <= n.x + n.width + r && p.y <= n.y + n.height + r) hitIds.add(n.id);
    }
    for (const ed of board.edges) {
      const { from, to } = edgeEnds(ed);
      if (segDist(p.x, p.y, from.x, from.y, to.x, to.y) <= r + 3) hitIds.add(ed.id);
    }
    if (!hitIds.size) return;
    setBoard(produce((b) => {
      b.nodes = b.nodes.filter((n) => !hitIds.has(n.id));
      const left = new Set(b.nodes.map((n) => n.id));
      b.edges = b.edges.filter((x) => !hitIds.has(x.id) && (!x.fromNode || left.has(x.fromNode)) && (!x.toNode || left.has(x.toNode)));
    }));
  };
  const move = (e: PointerEvent) => {
    const prev = pointers.get(e.pointerId);
    if (prev) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const m = mode();
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const r = host.getBoundingClientRect();
      const cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top;
      if (pinch && prev) { zoomAt(dist / pinch, cx, cy); setView((v) => ({ ...v, x: v.x + (e.clientX - prev.x) / 2, y: v.y + (e.clientY - prev.y) / 2 })); }
      pinch = dist;
      return;
    }
    if (!m) {
      if (tool() === "select" || tool() === "arrow") { const n = nodeAtPoint(toWorld(e.clientX, e.clientY)); setHoverNode(n && n.type !== "pen" ? n.id : null); }
      return;
    }
    const p = toWorld(e.clientX, e.clientY);
    switch (m.kind) {
      case "pan": setView((v) => ({ ...v, x: v.x + e.clientX - m.x, y: v.y + e.clientY - m.y })); setMode({ ...m, x: e.clientX, y: e.clientY }); break;
      case "move": {
        let dx = p.x - m.x, dy = p.y - m.y;
        if (!m.moved && Math.hypot(dx * view().k, dy * view().k) < 3) return;
        const snap = !e.altKey && [...m.start.keys()].some((id) => isCard(nodeById().get(id)!));
        if (snap) { const first = m.start.values().next().value!; dx = Math.round((first.x + dx) / 10) * 10 - first.x; dy = Math.round((first.y + dy) / 10) * 10 - first.y; }
        setBoard(produce((b) => {
          for (const n of b.nodes) { const s = m.start.get(n.id); if (s) { n.x = s.x + dx; n.y = s.y + dy; } }
          for (const ed of b.edges) {
            const s = m.edges.get(ed.id);
            if (!s) continue;
            if (!ed.fromNode && s.x1 !== undefined) { ed.x1 = s.x1 + dx; ed.y1 = (s.y1 ?? 0) + dy; }
            if (!ed.toNode && s.x2 !== undefined) { ed.x2 = s.x2 + dx; ed.y2 = (s.y2 ?? 0) + dy; }
          }
        }));
        if (!m.moved) setMode({ ...m, moved: true });
        break;
      }
      case "resize": setBoard(produce((b) => {
        const n = b.nodes.find((x) => x.id === m.id);
        if (!n) return;
        const min = n.type === "label" ? 40 : 40;
        n.width = Math.max(min, Math.round(m.w + p.x - m.x));
        n.height = Math.max(n.type === "label" ? 24 : 30, Math.round(m.h + p.y - m.y));
        if (n.type === "label") n.size = Math.max(10, Math.round((n.height - 8) / 1.25 / Math.max(1, (n.text ?? "").split("\n").length)));
      })); break;
      case "marquee": setMode({ ...m, x1: p.x, y1: p.y }); break;
      case "pen": setBoard(produce((b) => {
        const n = b.nodes.find((x) => x.id === m.id);
        if (n?.points) n.points.push(p.x - n.x, p.y - n.y);
      })); break;
      case "shape": setBoard(produce((b) => {
        const n = b.nodes.find((x) => x.id === m.id);
        if (!n) return;
        let w = p.x - m.x0, h = p.y - m.y0;
        if (e.shiftKey) { const s = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * s; h = Math.sign(h || 1) * s; }
        n.x = Math.min(m.x0, m.x0 + w); n.y = Math.min(m.y0, m.y0 + h); n.width = Math.max(1, Math.abs(w)); n.height = Math.max(1, Math.abs(h));
      })); break;
      case "arrow": case "endpoint": {
        const id = m.id;
        const ed = edgeById().get(id);
        const own = m.kind === "endpoint" ? (m.end === "from" ? ed?.fromNode : ed?.toNode) : undefined;
        const over = nodeAtPoint(p, m.kind === "arrow" ? ed?.fromNode : undefined);
        setHoverNode(over && over.id !== own ? over.id : over?.id ?? null);
        setBoard(produce((b) => {
          const x = b.edges.find((y) => y.id === id);
          if (!x) return;
          if (m.kind === "endpoint" && m.end === "from") { delete x.fromNode; delete x.fromSide; x.x1 = p.x; x.y1 = p.y; }
          else { delete x.toNode; delete x.toSide; x.x2 = p.x; x.y2 = p.y; }
        }));
        break;
      }
      case "erase": eraseAt(e.clientX, e.clientY); break;
    }
  };
  const up = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    pinch = 0;
    const m = mode();
    if (pointers.size > 0) { if (pointers.size === 1) { const [p] = [...pointers.values()]; setMode({ kind: "pan", x: p.x, y: p.y }); } return; }
    setMode(null);
    if (!m) return;
    const p = toWorld(e.clientX, e.clientY);
    switch (m.kind) {
      case "move": {
        if (m.moved) { save(); break; }
        setUndo((u) => u.slice(0, -1));
        // A second click on a selected card, text or shape starts typing in it.
        const n = m.again ? nodeById().get(m.again) : undefined;
        if (n && editable(n) && e.button === 0) setEditing(n.id);
        break;
      }
      case "resize": save(); break;
      case "marquee": {
        const box: Box = { x: Math.min(m.x0, m.x1), y: Math.min(m.y0, m.y1), width: Math.abs(m.x1 - m.x0), height: Math.abs(m.y1 - m.y0) };
        if (box.width < 3 && box.height < 3) break;
        const ids = new Set(m.add ? sel() : []);
        for (const n of board.nodes) if (contains(box, n)) ids.add(n.id);
        for (const ed of board.edges) { const { from, to } = edgeEnds(ed); if (contains(box, { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), width: Math.abs(to.x - from.x), height: Math.abs(to.y - from.y) })) ids.add(ed.id); }
        setSel(ids);
        break;
      }
      case "pen": {
        const n = nodeById().get(m.id);
        if (!n?.points || n.points.length < 4) { setBoard(produce((b) => { b.nodes = b.nodes.filter((x) => x.id !== m.id); })); setUndo((u) => u.slice(0, -1)); break; }
        // Normalise: the stroke's box becomes its x/y/width/height.
        setBoard(produce((b) => {
          const x = b.nodes.find((y) => y.id === m.id)!;
          const pts = simplify(x.points!);
          let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
          for (let i = 0; i < pts.length; i += 2) { minX = Math.min(minX, pts[i]); minY = Math.min(minY, pts[i + 1]); maxX = Math.max(maxX, pts[i]); maxY = Math.max(maxY, pts[i + 1]); }
          x.points = pts.map((v, i) => (i % 2 ? v - minY : v - minX));
          x.x += minX; x.y += minY; x.width = Math.max(1, maxX - minX); x.height = Math.max(1, maxY - minY);
        }));
        save();
        break;
      }
      case "shape": {
        const n = nodeById().get(m.id);
        if (n && n.width < 8 && n.height < 8) setBoard(produce((b) => { const x = b.nodes.find((y) => y.id === m.id)!; x.x -= 80; x.y -= 50; x.width = 160; x.height = 100; }));
        save();
        selectOnly(m.id);
        setTool("select");
        break;
      }
      case "arrow": case "endpoint": {
        const ed = edgeById().get(m.id);
        if (!ed) break;
        const over = nodeAtPoint(p, m.kind === "arrow" ? ed.fromNode : undefined);
        const fromP = ed.fromNode ? center(nodeById().get(ed.fromNode)!) : { x: ed.x1 ?? 0, y: ed.y1 ?? 0 };
        const tooShort = m.kind === "arrow" && !over && Math.hypot(p.x - fromP.x, p.y - fromP.y) < 12;
        if (tooShort) { setBoard(produce((b) => { b.edges = b.edges.filter((x) => x.id !== m.id); })); setUndo((u) => u.slice(0, -1)); break; }
        setBoard(produce((b) => {
          const x = b.edges.find((y) => y.id === m.id)!;
          const end = m.kind === "endpoint" ? m.end : "to";
          if (over && over.type !== "pen") {
            const side = anchor(over, undefined, end === "to" ? (x.fromNode ? center(nodeById().get(x.fromNode)!) : fromP) : center(nodeById().get(x.toNode ?? "") ?? over)).side;
            if (end === "to") { x.toNode = over.id; x.toSide = side; delete x.x2; delete x.y2; }
            else { x.fromNode = over.id; x.fromSide = side; delete x.x1; delete x.y1; }
          }
        }));
        setHoverNode(null);
        save();
        selectOnly(m.id);
        if (tool() !== "select") setTool(tool() === "line" || tool() === "arrow" ? tool() : "select");
        break;
      }
      case "erase": save(); break;
    }
  };
  const wheel = (e: WheelEvent) => {
    // The chosen card, and one that is being written in, scrolls its own text.
    if (!e.ctrlKey && !e.metaKey) {
      let el = (e.target as Element).closest<HTMLElement>(".board-card.sel, .board-note-edit") ? (e.target as HTMLElement) : null;
      for (; el && !el.classList.contains("board-card"); el = el.parentElement) if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return;
    }
    e.preventDefault();
    const r = host.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
    else if (e.shiftKey && !e.deltaX) setView((v) => ({ ...v, x: v.x - e.deltaY }));
    else if (Math.abs(e.deltaX) > 0 || e.deltaMode === 0 && Math.abs(e.deltaY) < 50) setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    else zoomAt(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - r.left, e.clientY - r.top);
  };
  const dbl = (e: MouseEvent) => {
    // The board holds the pointer while pressed, so the event's target is the
    // board itself: look up what is really under the pointer. Without this a
    // double-click on a card made a new card instead of editing it.
    const under = document.elementFromPoint(e.clientX, e.clientY) ?? (e.target as Element);
    if (editing() || under.closest(".board-ui, .board-edit, .media-embed, .pdf-embed")) return;
    const info = targetInfo(under);
    if (info?.id && !("handle" in info)) {
      const n = nodeById().get(info.id);
      if (n && !locked() && n.type === "file" && canEdit(n)) { setEditing(n.id); return; }
      if (n?.type === "file" || n?.type === "link") { openCard(n); return; }
      if (locked()) return;
      if (n && n.type !== "pen") { setEditing(n.id); return; }
      if (edgeById().has(info.id)) { setEditing(info.id); return; }
    }
    if (tool() === "select" && !locked()) addCardAt(toWorld(e.clientX, e.clientY));
  };

  // ---------- Keyboard ----------
  const key = (e: KeyboardEvent) => {
    if (editing() || (e.target as Element).closest("input, textarea, .cm-editor")) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (e.shiftKey && !mod && e.code === "Digit1") { e.preventDefault(); fit(); return; }
    if (e.shiftKey && !mod && e.code === "Digit2") { e.preventDefault(); if (sel().size) zoomToSelection(); return; }
    if (mod && (k === "=" || k === "+")) { e.preventDefault(); zoomBy(1.2); return; }
    if (mod && k === "-") { e.preventDefault(); zoomBy(1 / 1.2); return; }
    if (mod && k === "0") { e.preventDefault(); fit(); return; }
    if (locked()) return;
    if (mod && k === "z") { e.preventDefault(); stepHistory(!e.shiftKey); return; }
    if (mod && k === "y") { e.preventDefault(); stepHistory(false); return; }
    if (mod && k === "a") { e.preventDefault(); setSel(new Set([...board.nodes.map((n) => n.id), ...board.edges.map((x) => x.id)])); return; }
    if (mod && k === "d") { e.preventDefault(); duplicate(); return; }
    if (mod) return;
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); deleteSelection(); return; }
    if (e.key === "Escape") { cancelMode(); setSel(new Set<string>()); setTool("select"); return; }
    if (e.key === "Enter" && sel().size === 1) { e.preventDefault(); const id = [...sel()][0]; if (nodeById().get(id)?.type !== "pen") setEditing(id); return; }
    if (e.key === " " && !space) { space = true; host.classList.add("panning"); e.preventDefault(); return; }
    if (e.key.startsWith("Arrow") && sel().size) {
      e.preventDefault();
      const d = e.shiftKey ? 20 : 2;
      const dx = e.key === "ArrowLeft" ? -d : e.key === "ArrowRight" ? d : 0, dy = e.key === "ArrowUp" ? -d : e.key === "ArrowDown" ? d : 0;
      change((b) => { for (const n of b.nodes) if (sel().has(n.id)) { n.x += dx; n.y += dy; } });
      return;
    }
    const tl = KEYS[k];
    if (tl && !e.altKey) { setTool(tl); }
  };
  const keyUp = (e: KeyboardEvent) => { if (e.key === " ") { space = false; host.classList.remove("panning"); } };

  // ---------- Drop notes and files ----------
  const drop = async (e: DragEvent) => {
    e.preventDefault();
    if (locked()) return;
    const p = toWorld(e.clientX, e.clientY);
    const path = e.dataTransfer?.getData("application/x-nosidian-path");
    if (path) { addFileCard(path, p); return; }
    const url = e.dataTransfer?.getData("text/uri-list") || e.dataTransfer?.getData("text/plain");
    if (e.dataTransfer?.files.length) {
      const { copyDroppedFiles } = await import("../../state/dropFiles");
      const folder = props.path.includes("/") ? props.path.slice(0, props.path.lastIndexOf("/")) : "";
      const saved = await copyDroppedFiles(e.dataTransfer.files, folder, true);
      saved.forEach((s, i) => addFileCard(s, { x: p.x + i * 30, y: p.y + i * 30 }));
      return;
    }
    if (url && /^https?:\/\//i.test(url.trim())) addNode({ type: "link", url: url.trim(), x: Math.round(p.x - 240), y: Math.round(p.y - 160), width: 480, height: 320 });
    else if (url && tree.notes.some((n) => n.path === url.trim())) addFileCard(url.trim(), p);
  };

  // ---------- Export ----------
  const exportMarkdown = async () => {
    const folder = props.path.includes("/") ? props.path.slice(0, props.path.lastIndexOf("/")) : undefined;
    const name = noteTitle(props.path).replace(/\.canvas$/i, "");
    const p = await createNote(tPlain("canvas-markdown-name", { name }), folder, boardToMarkdown(unwrap(board), name), true);
    if (p) toast(t("mindmap-saved-as", { name: noteTitle(p) }));
  };
  const exportImage = async (kind: "svg" | "png" | "share") => {
    const svgText = boardSvg(unwrap(board), getComputedStyle(host));
    if (!svgText) { toast(t("canvas-empty-export")); return; }
    const name = noteTitle(props.path).replace(/\.canvas$/i, "");
    try {
      if (kind === "share") {
        // Straight to Telegram, WhatsApp and the like on a phone; saved as PNG elsewhere.
        if ((await shareImage(`${name}.png`, await svgToPng(svgText))) === "saved") toast(t("export-done"));
      } else if (await saveSvgAs(kind, name, svgText)) toast(t("export-done"));
    } catch (err) {
      console.warn("canvas export failed", err);
      toast(t("menu-failed"), true);
    }
  };
  const moreMenu = (e: MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const c = viewCenter();
    openMenu({ clientX: r.left, clientY: r.top - 8 }, [
      { label: t("canvas-add-note"), icon: <FileText />, run: () => setPicker({ x: c.x, y: c.y }) },
      { label: t("canvas-add-link"), icon: <LinkIcon />, run: () => void addLink(c) },
      { label: t("canvas-add-group"), icon: <Group />, run: addGroup },
      ...(board.nodes.some((n) => n.type === "group") ? [{ label: t("canvas-go-group"), icon: <Focus />, sep: true, run: () => groupsMenu(e) }] : []),
      { label: t("canvas-export-markdown"), icon: <FileText />, sep: true, run: () => void exportMarkdown() },
      { label: t("mindmap-export-svg"), icon: <Download />, run: () => void exportImage("svg") },
      { label: t("mindmap-export-png"), icon: <Download />, run: () => void exportImage("png") },
      { label: t("media-share"), icon: <Share2 />, run: () => void exportImage("share") },
    ]);
  };
  const shapeMenu = (e: MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const icon: Record<string, JSX.Element> = { rect: <Square />, ellipse: <Circle />, diamond: <Diamond />, line: <Slash /> };
    openMenu({ clientX: r.left, clientY: r.top - 8 }, SHAPES.map((s) => ({ label: t(`canvas-tool-${s}` as "canvas-tool-rect"), icon: icon[s], mark: tool() === s, run: () => setTool(s) })));
  };

  onMount(() => { window.addEventListener("keyup", keyUp); });
  onCleanup(() => { window.removeEventListener("keyup", keyUp); });

  // ---------- Rendering ----------
  const dotNode = () => { const id = hoverNode(); const n = id ? nodeById().get(id) : undefined; return n && !["group", "label", "pen"].includes(n.type) ? n : undefined; };
  const selOne = () => (sel().size === 1 ? nodeById().get([...sel()][0]) : undefined);
  const selEdges = () => board.edges.filter((x) => sel().has(x.id));
  const showStyle = () => sel().size > 0 || ["pen", "rect", "ellipse", "diamond", "arrow", "line", "text", "card"].includes(tool());
  const tint = (c: string | undefined) => (c ? `color-mix(in srgb, ${colorValue(c, "")} 16%, transparent)` : undefined);
  const strokeOf = (n: BoardNode) => n.stroke ?? 2;

  const ToolBtn = (p: { id: Tool; icon: JSX.Element; label: string }) => (
    <button class="icon-btn" data-tool-id={p.id} aria-pressed={tool() === p.id} title={`${p.label} (${Object.entries(KEYS).find(([, v]) => v === p.id)?.[0]?.toUpperCase() ?? ""})`} aria-label={p.label} onClick={() => { setTool(p.id); host.focus({ preventScroll: true }); }}>{p.icon}</button>
  );

  return (
    <div class="board" ref={host} tabIndex={0} data-tool={tool()} classList={{ moving: mode()?.kind === "pan", locked: locked() }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel} onDblClick={dbl} onContextMenu={context} onKeyDown={key}
      onDragOver={(e) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = "copy"; }} onDrop={(e) => void drop(e)}
      onPointerLeave={() => setHoverNode(null)} aria-label={t("canvas-label")} aria-describedby="board-help"
      style={{ "--grid": `${24 * view().k}px`, "--gx": `${view().x}px`, "--gy": `${view().y}px` }}>
      <div class="board-world" style={{ transform: `translate(${view().x}px, ${view().y}px) scale(${view().k})` }}>
        {/* Groups under everything. */}
        <For each={board.nodes.filter((n) => n.type === "group")}>{(n) => (
          <div class="board-group" data-id={n.id} classList={{ sel: sel().has(n.id) }} style={{ left: `${n.x}px`, top: `${n.y}px`, width: `${n.width}px`, height: `${n.height}px`, "--c": colorValue(n.color, "var(--border-strong)"), background: tint(n.color) }}>
            <Show when={n.background}><Backdrop node={n} /></Show>
            <span class="board-group-label" dir="auto">{n.label || t("canvas-group")}</span>
          </div>
        )}</For>
        <For each={board.nodes.filter((n) => isCard(n) && n.type !== "group")}>{(n) => (
          <div class="board-card" data-id={n.id} data-type={n.type} classList={{ sel: sel().has(n.id), target: hoverNode() === n.id && (mode()?.kind === "arrow" || mode()?.kind === "endpoint") }}
            style={{ left: `${n.x}px`, top: `${n.y}px`, width: `${n.width}px`, height: `${n.height}px`, "--c": colorValue(n.color, "var(--border-strong)"), background: n.color ? `color-mix(in srgb, ${colorValue(n.color, "")} 12%, var(--board-card))` : undefined }}>
            <CardBody node={n} />
          </div>
        )}</For>
        <svg class="board-svg" aria-hidden="true">
          <For each={board.nodes.filter((n) => !isCard(n))}>{(n) => (
            <g data-id={n.id} class="board-shape" classList={{ sel: sel().has(n.id) }} style={{ color: inkOf(n.color) }}>
              {n.type === "pen" ? (
                <>
                  <path class="board-hit" d={penPath(n.points ?? [], n.x, n.y)} stroke-width={Math.max(12, strokeOf(n) + 8)} />
                  <path d={penPath(n.points ?? [], n.x, n.y)} fill="none" stroke="currentColor" stroke-width={strokeOf(n)} stroke-linecap="round" stroke-linejoin="round" />
                </>
              ) : n.type === "label" ? (
                <>
                  <rect class="board-hit-fill" x={n.x} y={n.y} width={n.width} height={n.height} />
                  <text x={n.x + 4} y={n.y + (n.size ?? 20)} font-size={String(n.size ?? 20)} fill="currentColor" class="board-label-text">
                    <For each={(n.text || (editing() === n.id ? "" : t("canvas-text-placeholder"))).split("\n")}>{(l, i) => <tspan x={n.x + 4} dy={i() ? (n.size ?? 20) * 1.25 : 0}>{l || " "}</tspan>}</For>
                  </text>
                </>
              ) : (
                <>
                  {n.type === "rect" ? <rect x={n.x} y={n.y} width={n.width} height={n.height} rx={8} fill={n.fill ? "currentColor" : "transparent"} fill-opacity={n.fill ? 0.16 : 0} stroke="currentColor" stroke-width={strokeOf(n)} />
                    : n.type === "ellipse" ? <ellipse cx={n.x + n.width / 2} cy={n.y + n.height / 2} rx={n.width / 2} ry={n.height / 2} fill={n.fill ? "currentColor" : "transparent"} fill-opacity={n.fill ? 0.16 : 0} stroke="currentColor" stroke-width={strokeOf(n)} />
                    : <path d={`M${n.x + n.width / 2},${n.y} L${n.x + n.width},${n.y + n.height / 2} L${n.x + n.width / 2},${n.y + n.height} L${n.x},${n.y + n.height / 2} Z`} fill={n.fill ? "currentColor" : "transparent"} fill-opacity={n.fill ? 0.16 : 0} stroke="currentColor" stroke-width={strokeOf(n)} stroke-linejoin="round" />}
                  <Show when={n.text && editing() !== n.id}>
                    <text x={n.x + n.width / 2} y={n.y + n.height / 2 - ((n.text!.split("\n").length - 1) * 9)} text-anchor="middle" dominant-baseline="middle" class="board-shape-text">
                      <For each={n.text!.split("\n")}>{(l, i) => <tspan x={n.x + n.width / 2} dy={i() ? 18 : 0}>{l}</tspan>}</For>
                    </text>
                  </Show>
                  <Show when={hoverNode() === n.id && (mode()?.kind === "arrow" || mode()?.kind === "endpoint")}><rect class="board-target" x={n.x - 4} y={n.y - 4} width={n.width + 8} height={n.height + 8} rx={10} /></Show>
                </>
              )}
            </g>
          )}</For>
          <For each={board.edges}>{(ed) => {
            const g = createMemo(() => edgeD(ed));
            const w = () => ed.stroke ?? 2;
            return (
              <g data-id={ed.id} class="board-edge" classList={{ sel: sel().has(ed.id) }} style={{ color: inkOf(ed.color) }}>
                <path class="board-hit" d={g().d} stroke-width={14} />
                <path d={g().d} fill="none" stroke="currentColor" stroke-width={w()} stroke-linecap="round" />
                <Show when={ed.toEnd !== "none"}><path d={arrowHead(g().to.x, g().to.y, g().endDir, 8 + w() * 2)} fill="none" stroke="currentColor" stroke-width={w()} stroke-linecap="round" stroke-linejoin="round" /></Show>
                <Show when={ed.fromEnd === "arrow"}><path d={arrowHead(g().from.x, g().from.y, g().startDir, 8 + w() * 2)} fill="none" stroke="currentColor" stroke-width={w()} stroke-linecap="round" stroke-linejoin="round" /></Show>
                <Show when={ed.label && editing() !== ed.id}>
                  <text x={g().mid.x} y={g().mid.y} text-anchor="middle" dominant-baseline="middle" class="board-edge-label" paint-order="stroke">{ed.label}</text>
                </Show>
                <Show when={sel().has(ed.id) && sel().size === 1}>
                  <circle class="board-end" data-end="from" data-for={ed.id} cx={g().from.x} cy={g().from.y} r={6 / view().k} />
                  <circle class="board-end" data-end="to" data-for={ed.id} cx={g().to.x} cy={g().to.y} r={6 / view().k} />
                </Show>
              </g>
            );
          }}</For>
          <Show when={mode()?.kind === "marquee"}>
            {(() => { const m = mode() as Extract<Mode, { kind: "marquee" }>; return <rect class="board-marquee" x={Math.min(m.x0, m.x1)} y={Math.min(m.y0, m.y1)} width={Math.abs(m.x1 - m.x0)} height={Math.abs(m.y1 - m.y0)} />; })()}
          </Show>
          {/* Selection outlines for drawings. */}
          <For each={board.nodes.filter((n) => !isCard(n) && sel().has(n.id))}>{(n) => <rect class="board-sel-box" x={n.x - 6} y={n.y - 6} width={n.width + 12} height={n.height + 12} rx={6} />}</For>
        </svg>
        {/* Handles: resize corner and side dots for arrows. */}
        {/* Keyed by the node, so they follow when the selection or the hovered node changes. */}
        <Show when={tool() === "select" && !locked() && !mode() && selOne()?.type !== "pen" && selOne()} keyed>
          {(n) => <span class="board-handle resize" data-handle="resize" data-for={n.id} style={{ left: `${n.x + n.width}px`, top: `${n.y + n.height}px`, "--s": String(1 / view().k) }} />}
        </Show>
        <Show when={(tool() === "select" || tool() === "arrow") && !locked() && !mode() && !editing() ? dotNode() : undefined} keyed>
          {(n) => (
            <For each={["top", "right", "bottom", "left"] as Side[]}>{(s) => { const a = () => anchor(n, s, center(n)); return <span class="board-handle dot" data-handle={s} data-for={n.id} style={{ left: `${a().x}px`, top: `${a().y}px`, "--s": String(1 / view().k) }} />; }}</For>
          )}
        </Show>
      </div>

      <Show when={editing() && nodeById().get(editing()!)?.type !== "file" ? editing() : null}>
        {(id) => <EditBox id={id()} />}
      </Show>

      <Show when={!board.nodes.length && !board.edges.length && !mode()}>
        <div class="board-empty"><p>{t("canvas-empty")}</p></div>
      </Show>

      <div class="board-ui board-top" role="toolbar" aria-label={t("canvas-label")}>
        <button class="icon-btn" aria-pressed={locked()} title={t(locked() ? "canvas-unlock" : "canvas-lock")} aria-label={t(locked() ? "canvas-unlock" : "canvas-lock")} onClick={() => setLocked(!locked())}>{locked() ? <Lock /> : <LockOpen />}</button>
        <button class="icon-btn" title={t("mindmap-undo")} aria-label={t("mindmap-undo")} disabled={locked() || !undo().length} onClick={() => stepHistory(true)}><Undo2 /></button>
        <button class="icon-btn" title={t("mindmap-redo")} aria-label={t("mindmap-redo")} disabled={locked() || !redo().length} onClick={() => stepHistory(false)}><Redo2 /></button>
        <Show when={!isMobile()}>
          <button class="icon-btn" title={t("pdf-zoom-out")} aria-label={t("pdf-zoom-out")} onClick={() => zoomBy(1 / 1.2)}><Minus /></button>
          <button class="board-zoom" title={t("mindmap-fit")} onClick={fit}>{Math.round(view().k * 100)}%</button>
          <button class="icon-btn" title={t("pdf-zoom-in")} aria-label={t("pdf-zoom-in")} onClick={() => zoomBy(1.2)}><Plus /></button>
        </Show>
        <Show when={isMobile()}><button class="icon-btn" title={t("mindmap-fit")} aria-label={t("mindmap-fit")} onClick={fit}><Maximize2 /></button></Show>
      </div>

      <Show when={showStyle() && !locked()}>
        <div class="board-ui board-style glass-modal" role="toolbar" aria-label={t("canvas-style")}>
          <button class="board-swatch" classList={{ on: !style().color }} style={{ "--c": "var(--board-ink)" }} title={t("canvas-color-default")} aria-label={t("canvas-color-default")} onClick={() => applyStyle({ color: undefined })} />
          <For each={Object.keys(PRESET_COLORS)}>{(c) => <button class="board-swatch" classList={{ on: style().color === c }} style={{ "--c": PRESET_COLORS[c] }} title={t(`canvas-color-${c}` as "canvas-color-1")} aria-label={t(`canvas-color-${c}` as "canvas-color-1")} onClick={() => applyStyle({ color: c })} />}</For>
          <span class="mm-sep" />
          <For each={WIDTHS}>{(w) => <button class="icon-btn sm board-width" aria-pressed={style().stroke === w} title={t("canvas-stroke", { n: w })} aria-label={t("canvas-stroke", { n: w })} onClick={() => applyStyle({ stroke: w })}><span style={{ height: `${w}px` }} /></button>}</For>
          <Show when={["rect", "ellipse", "diamond"].includes(tool()) || board.nodes.some((n) => sel().has(n.id) && ["rect", "ellipse", "diamond"].includes(n.type))}>
            <button class="icon-btn sm" aria-pressed={style().fill} title={t("canvas-fill")} aria-label={t("canvas-fill")} onClick={() => applyStyle({ fill: !style().fill })}><Square style={{ fill: style().fill ? "currentColor" : "none", "fill-opacity": 0.3 }} /></button>
          </Show>
          <Show when={selEdges().length}>
            <span class="mm-sep" />
            <button class="icon-btn sm" aria-pressed={selEdges().some((x) => x.fromEnd === "arrow")} title={t("canvas-arrow-start")} aria-label={t("canvas-arrow-start")} onClick={() => toggleEnds("fromEnd")}><ArrowRight class="flip" /></button>
            <button class="icon-btn sm" aria-pressed={selEdges().some((x) => x.toEnd !== "none")} title={t("canvas-arrow-end")} aria-label={t("canvas-arrow-end")} onClick={() => toggleEnds("toEnd")}><ArrowRight /></button>
          </Show>
          <Show when={sel().size}>
            <span class="mm-sep" />
            <Show when={chosenCards().length > 1}><button class="icon-btn sm" title={t("canvas-align")} aria-label={t("canvas-align")} aria-haspopup="menu" onClick={alignMenu}><LayoutGrid /></button></Show>
            <button class="icon-btn sm" title={t("canvas-duplicate")} aria-label={t("canvas-duplicate")} onClick={duplicate}><Copy /></button>
            <button class="icon-btn sm danger" title={t("action-delete")} aria-label={t("action-delete")} onClick={deleteSelection}><Trash2 /></button>
          </Show>
        </div>
      </Show>

      <Show when={!locked()}>
      <div class="board-ui board-tools glass-modal" role="toolbar" aria-label={t("canvas-tools")}>
        <ToolBtn id="select" icon={<MousePointer2 />} label={t("canvas-tool-select")} />
        <ToolBtn id="hand" icon={<Hand />} label={t("canvas-tool-hand")} />
        <ToolBtn id="pen" icon={<PenLine />} label={t("canvas-tool-pen")} />
        <ToolBtn id="eraser" icon={<Eraser />} label={t("canvas-tool-eraser")} />
        <button class="icon-btn" aria-pressed={SHAPES.includes(tool())} title={t("canvas-tool-shapes")} aria-label={t("canvas-tool-shapes")} aria-haspopup="menu" onClick={shapeMenu}>
          {tool() === "ellipse" ? <Circle /> : tool() === "diamond" ? <Diamond /> : tool() === "line" ? <Slash /> : tool() === "rect" ? <Square /> : <Shapes />}
        </button>
        <ToolBtn id="arrow" icon={<ArrowRight />} label={t("canvas-tool-arrow")} />
        <ToolBtn id="text" icon={<Type />} label={t("canvas-tool-text")} />
        <ToolBtn id="card" icon={<StickyNote />} label={t("canvas-tool-card")} />
        <button class="icon-btn" title={t("note-more")} aria-label={t("note-more")} aria-haspopup="menu" onClick={moreMenu}><MoreHorizontal /></button>
      </div>
      </Show>

      <Show when={picker()}>
        {(at) => <NotePicker onClose={() => setPicker(null)} onPick={(p) => { const where = freeSpot(at(), 320, IMAGE_RE.test(p) ? 220 : 180); setPicker(null); addFileCard(p, where); }} />}
      </Show>
      <Show when={backdrop()}>
        {(id) => <NotePicker images onClose={() => setBackdrop(null)} onPick={(p) => { setNode(id(), (g) => { g.background = p; }); setBackdrop(null); }} />}
      </Show>
      <p id="board-help" class="sr-only">{t("canvas-help")}</p>
      <ul class="sr-only">
        <For each={board.nodes.filter((n) => n.type !== "pen")}>{(n) => <li>{n.type === "file" && n.file ? <button onClick={() => openNote(n.file!)}>{noteTitle(n.file)}</button> : <span>{n.type === "group" ? n.label : n.type === "link" ? n.url : n.text}</span>}</li>}</For>
      </ul>
    </div>
  );

  // ---------- Pieces ----------
  /** Rendered Markdown in a card, with its embeds and players. */
  function Rendered(p: { html: string; from: string }) {
    let el!: HTMLDivElement;
    createEffect(() => {
      // Files that were just added show up without opening the board again.
      if (p.html.includes("data-embed")) attachmentList();
      el.innerHTML = p.html;
      void enhance(el, p.from);
      for (const cb of el.querySelectorAll<HTMLInputElement>("input.task-box")) cb.disabled = true;
    });
    onCleanup(() => disposePlayers(el));
    return (
      <div ref={el} class="board-card-body markdown-body" dir="auto" onClick={(e) => {
        const a = (e.target as HTMLElement).closest("a");
        if (!a) return;
        e.preventDefault(); e.stopPropagation();
        const href = a.getAttribute("href") ?? "";
        const wiki = a.dataset.target;
        if (wiki) followLink(wiki, p.from);
        else if (/^https?:/i.test(href)) void openWebLink(href);
        else followHref(href, p.from);
      }} />
    );
  }

  /** The note of a card, open for writing in place. */
  function NoteEdit(p: { node: BoardNode }) {
    const file = p.node.file!, sub = p.node.subpath;
    onMount(() => requestAnimationFrame(() => {
      const v = editorFor(file);
      const at = sub ? findAnchor(contents[file] ?? "", sub.slice(1)) : null;
      if (v && at) { const pos = v.state.doc.line(Math.min(v.state.doc.lines, at.line + 1)).from; void import("@codemirror/view").then(({ EditorView }) => v.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: "start" }) })); }
      v?.focus();
    }));
    return <div class="board-note-edit" onKeyDown={(e) => { if (e.key === "Escape" && !e.defaultPrevented) { e.stopPropagation(); setEditing(null); host.focus({ preventScroll: true }); } }}><Editor path={file} /></div>;
  }

  function Backdrop(p: { node: BoardNode }) {
    const [src, setSrc] = createSignal("");
    createEffect(() => { const f = p.node.background; if (f) void blobUrl(f).then(setSrc).catch(() => setSrc("")); });
    const size = () => ({ cover: "cover", ratio: "contain", repeat: "auto" })[p.node.backgroundStyle ?? "cover"];
    return <Show when={src()}><div class="board-backdrop" style={{ "background-image": `url("${src()}")`, "background-size": size(), "background-repeat": p.node.backgroundStyle === "repeat" ? "repeat" : "no-repeat" }} /></Show>;
  }

  function CardBody(p: { node: BoardNode }) {
    const n = p.node;
    return <Show when={n.type} keyed>{(type) => (type === "file" ? <FileCard node={n} /> : type === "link" ? <LinkCard node={n} /> : <Rendered html={editing() === n.id ? "" : renderMarkdown(n.text ?? "") || `<p class="muted">${t("canvas-card-placeholder")}</p>`} from={props.path} />)}</Show>;
  }

  function FileCard(p: { node: BoardNode }) {
    const n = p.node;
    const file = () => n.file ?? "";
    const isImg = () => IMAGE_RE.test(file());
    const isNote = () => /\.md$/i.test(file());
    const [src, setSrc] = createSignal<string>("");
    createEffect(() => { if (isImg()) void blobUrl(file()).then(setSrc).catch(() => setSrc("")); else if (isNote()) void ensureLoaded(file()); });
    const html = createMemo(() => {
      // Players, PDF pages and other boards look as they do in a note.
      if (!isNote()) return isImg() || (!fileKind(file()) && !/\.(canvas|base)$/i.test(file())) ? "" : renderMarkdown(`![[${file()}${n.subpath ?? ""}]]`);
      const all = contents[file()];
      if (all === undefined) return "";
      const part = n.subpath ? sectionOf(all, n.subpath.slice(1)) : all.replace(/^---[\s\S]*?\n---\s*/, "");
      if (part === null) return `<p class="muted">${t("canvas-no-part")}</p>`;
      // A chosen card can be scrolled, so it shows everything.
      return renderMarkdown(sel().has(n.id) ? part : part.slice(0, 1600)) || "<p></p>";
    });
    const title = () => noteTitle(file()).replace(/\.canvas$/i, "") + (n.subpath && !n.subpath.startsWith("#^") ? ` › ${n.subpath.slice(1)}` : "");
    return (
      <>
        <button class="board-file-title" dir="auto" onClick={() => openCard(n)}><FileText aria-hidden="true" />{title()}</button>
        <Show when={editing() !== n.id} fallback={<NoteEdit node={n} />}>
          <Show when={isImg()} fallback={<Show when={html()} fallback={<p class="muted sm">{tree.notes.some((x) => x.path === file()) || tree.files?.some((x) => x.path === file()) ? "" : t("canvas-missing-file")}</p>}><Rendered html={html()} from={isNote() ? file() : props.path} /></Show>}>
            <img class="board-img" src={src()} alt={noteTitle(file())} draggable={false} />
          </Show>
        </Show>
      </>
    );
  }

  /** A web address: the page itself when the card has room for it, else its name. */
  function LinkCard(p: { node: BoardNode }) {
    const n = p.node;
    const url = () => n.url ?? "";
    const site = () => { try { return new URL(url()).hostname; } catch { return url(); } };
    const page = createMemo(() => (n.height >= 160 && n.width >= 200 ? framedPage(url())?.href : undefined));
    const go = (e: MouseEvent) => { e.preventDefault(); if (url()) void backend.openUrl(url()); };
    return (
      <Show when={page()} fallback={<a class="board-link" href={url()} onClick={(e) => { e.preventDefault(); openCard(n); }} dir="auto"><LinkIcon aria-hidden="true" /><strong>{site()}</strong><span class="muted sm">{url()}</span></a>}>
        {(src) => (
          <>
            <button class="board-file-title" dir="auto" title={t("canvas-open-browser")} onClick={go}><LinkIcon aria-hidden="true" />{site()}</button>
            <Show when={isEmbedUrl(src())} fallback={<iframe class="board-frame" src={src()} title={site()} loading="lazy" sandbox={FRAME_SANDBOX} referrerpolicy="strict-origin-when-cross-origin" allow="fullscreen" />}>
              <Rendered html={renderMarkdown(`![](${src()})`)} from={props.path} />
            </Show>
          </>
        )}
      </Show>
    );
  }

  function EditBox(props2: { id: string }) {
    // Read the id once: the editor closes before its last save runs.
    const p = { id: props2.id };
    const n = nodeById().get(p.id);
    const ed = n ? undefined : edgeById().get(p.id);
    if (!n && !ed) return null;
    let area!: HTMLTextAreaElement;
    const initial = n ? (n.type === "group" ? n.label ?? "" : n.text ?? "") : ed!.label ?? "";
    const box = () => {
      const v = view();
      if (n) {
        const cur = nodeById().get(p.id) ?? n;
        if (cur.type === "group") return { left: cur.x * v.k + v.x, top: cur.y * v.k + v.y - 4, width: Math.max(160, Math.min(cur.width * v.k, 360)), height: 34, font: 14 };
        if (cur.type === "label") return { left: cur.x * v.k + v.x, top: cur.y * v.k + v.y, width: Math.max(160, cur.width * v.k + 40), height: Math.max(40, cur.height * v.k + 20), font: (cur.size ?? 20) * v.k };
        return { left: cur.x * v.k + v.x, top: cur.y * v.k + v.y, width: Math.max(140, cur.width * v.k), height: Math.max(60, cur.height * v.k), font: Math.max(12, 14 * v.k) };
      }
      const m = edgeD(ed!).mid;
      return { left: m.x * v.k + v.x - 90, top: m.y * v.k + v.y - 18, width: 180, height: 36, font: 14 };
    };
    const finish = (value: string) => {
      setEditing(null);
      const cur = n ? nodeById().get(p.id) : edgeById().get(p.id);
      if (!cur) return;
      if (value === initial) { if (n?.type === "label" && !value.trim()) change((b) => { b.nodes = b.nodes.filter((x) => x.id !== p.id); }, false); return; }
      change((b) => {
        if (n) {
          const x = b.nodes.find((y) => y.id === p.id)!;
          if (x.type === "group") x.label = value.trim();
          else x.text = value;
          if (x.type === "label") {
            if (!value.trim()) { b.nodes = b.nodes.filter((y) => y.id !== p.id); return; }
            const lines = value.split("\n");
            const size = x.size ?? 20;
            x.width = Math.max(40, Math.max(...lines.map((l) => measure(l, size))) + 12);
            x.height = Math.round(lines.length * size * 1.25 + 8);
          }
        } else {
          const x = b.edges.find((y) => y.id === p.id)!;
          if (value.trim()) x.label = value.trim(); else delete x.label;
        }
      });
      host.focus({ preventScroll: true });
    };
    onMount(() => { area.focus(); area.select(); });
    return (
      <textarea ref={area} class="board-edit input" dir="auto" value={initial} aria-label={t("canvas-edit-text")}
        style={{ left: `${box().left}px`, top: `${box().top}px`, width: `${box().width}px`, height: `${box().height}px`, "font-size": `${box().font}px` }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape") { e.preventDefault(); finish(e.currentTarget.value); }
          else if (e.key === "Enter" && (e.ctrlKey || e.metaKey || (!n || n.type === "group"))) { e.preventDefault(); finish(e.currentTarget.value); }
        }}
        onBlur={(e) => { if (editing() === p.id) finish(e.currentTarget.value); }} />
    );
  }
}

let measureCtx: CanvasRenderingContext2D | null = null;
function measure(s: string, size: number): number {
  measureCtx ??= document.createElement("canvas").getContext("2d");
  if (!measureCtx) return s.length * size * 0.6;
  measureCtx.font = `${size}px ${getComputedStyle(document.body).fontFamily}`;
  return measureCtx.measureText(s).width;
}

/** Quick list of vault notes and files to put on the board. */
function NotePicker(props: { images?: boolean; onPick: (path: string) => void; onClose: () => void }) {
  const [q, setQ] = createSignal("");
  const [hi, setHi] = createSignal(0);
  let input!: HTMLInputElement;
  const list = createMemo(() => {
    const s = q().trim().toLowerCase();
    const all = props.images ? attachmentList().filter((p) => IMAGE_RE.test(p)) : [...new Set([...tree.notes.map((n) => n.path), ...attachmentList()])];
    return all.filter((p) => !s || p.toLowerCase().includes(s)).slice(0, 60);
  });
  onMount(() => input.focus());
  return (
    <div class="board-ui board-picker glass-modal" role="dialog" aria-label={t("canvas-add-note")} onPointerDown={(e) => e.stopPropagation()}>
      <input ref={input} class="input sm" dir="auto" placeholder={t("canvas-find-note")} aria-label={t("canvas-find-note")} value={q()}
        onInput={(e) => { setQ(e.currentTarget.value); setHi(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setHi((i) => Math.min(list().length - 1, i + 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi((i) => Math.max(0, i - 1)); }
          else if (e.key === "Enter") { e.preventDefault(); const p = list()[hi()]; if (p) props.onPick(p); }
          else if (e.key === "Escape") { e.preventDefault(); props.onClose(); }
        }} />
      <ul role="listbox">
        <For each={list()} fallback={<li class="muted sm">{t("no-results")}</li>}>{(p, i) => (
          <li role="option" aria-selected={i() === hi()} classList={{ hi: i() === hi() }} onClick={() => props.onPick(p)} onMouseEnter={() => setHi(i())}>
            <FileText aria-hidden="true" /><span dir="auto">{noteTitle(p)}</span><span class="muted sm">{p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : ""}</span>
          </li>
        )}</For>
      </ul>
      <button class="btn sm" onClick={props.onClose}>{t("action-cancel")}</button>
    </div>
  );
}

// Control characters are not allowed in XML: one pasted into a card made the whole file unreadable.
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The board as a standalone SVG (cards drawn as boxes with their text). */
export function boardSvg(b: Board, cs: CSSStyleDeclaration): string {
  const bounds = boardBounds(b);
  if (!bounds) return "";
  const v = (name: string, d: string) => cs.getPropertyValue(name).trim() || d;
  const ink = v("--board-ink", "#c9ced6"), bg = v("--bg-primary", "#16181d"), card = v("--board-card", "#22252b"), border = v("--border-strong", "#3a3f48"), text = v("--text-primary", "#e8eaed");
  const font = `${cs.fontFamily || "system-ui"}, system-ui, sans-serif`;
  const col = (c: string | undefined, d: string) => colorValue(c, d);
  const fillA = (c: string, o = 1) => paintAttrs("fill", c, o), strokeA = (c: string) => paintAttrs("stroke", c);
  const m = 32;
  const out: string[] = [];
  out.push(`${SVG_PROLOG}<svg xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="${bounds.x - m} ${bounds.y - m} ${bounds.width + m * 2} ${bounds.height + m * 2}" width="${Math.ceil(bounds.width + m * 2)}" height="${Math.ceil(bounds.height + m * 2)}" font-family="${esc(font)}">`);
  out.push(`<rect x="${bounds.x - m}" y="${bounds.y - m}" width="${bounds.width + m * 2}" height="${bounds.height + m * 2}" ${fillA(bg)}/>`);
  const byId = new Map(b.nodes.map((n) => [n.id, n]));
  const wrap = (s: string, width: number, size: number) => {
    const lines: string[] = [];
    for (const raw of s.replace(/^#+\s*/gm, "").replace(/[*_`]/g, "").split("\n")) {
      let line = "";
      for (const w of raw.split(/\s+/)) {
        const next = line ? `${line} ${w}` : w;
        if (measure(next, size) > width && line) { lines.push(line); line = w; } else line = next;
      }
      lines.push(line);
    }
    return lines;
  };
  for (const n of b.nodes.filter((x) => x.type === "group")) {
    const c = col(n.color, border);
    out.push(`<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="12" ${n.color ? fillA(c, 0.12) : 'fill="none"'} ${strokeA(c)} stroke-width="2"/>`);
    if (n.label) out.push(`<text x="${n.x + 12}" y="${n.y - 8}" font-size="15" font-weight="600" ${fillA(text)}>${esc(n.label)}</text>`);
  }
  for (const n of b.nodes.filter((x) => isCard(x) && x.type !== "group")) {
    const c = col(n.color, border);
    out.push(`<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="10" ${fillA(card)} ${strokeA(c)} stroke-width="${n.color ? 2 : 1}"/>`);
    const label = n.type === "file" ? noteTitle(n.file ?? "") : n.type === "link" ? n.url ?? "" : n.text ?? "";
    const lines = wrap(label, n.width - 24, 14).slice(0, Math.max(1, Math.floor((n.height - 16) / 20)));
    lines.forEach((l, i) => out.push(`<text x="${n.x + 12}" y="${n.y + 26 + i * 20}" font-size="14" ${fillA(text)}${n.type === "file" && i === 0 ? ' font-weight="600"' : ""}>${esc(l)}</text>`));
  }
  for (const n of b.nodes.filter((x) => !isCard(x))) {
    const c = col(n.color, ink), w = n.stroke ?? 2, fill = n.fill ? fillA(c, 0.16) : `fill="none"`;
    if (n.type === "pen") out.push(`<path d="${penPath(n.points ?? [], n.x, n.y)}" fill="none" ${strokeA(c)} stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`);
    else if (n.type === "rect") out.push(`<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="8" ${fill} ${strokeA(c)} stroke-width="${w}"/>`);
    else if (n.type === "ellipse") out.push(`<ellipse cx="${n.x + n.width / 2}" cy="${n.y + n.height / 2}" rx="${n.width / 2}" ry="${n.height / 2}" ${fill} ${strokeA(c)} stroke-width="${w}"/>`);
    else if (n.type === "diamond") out.push(`<path d="M${n.x + n.width / 2},${n.y} L${n.x + n.width},${n.y + n.height / 2} L${n.x + n.width / 2},${n.y + n.height} L${n.x},${n.y + n.height / 2} Z" ${fill} ${strokeA(c)} stroke-width="${w}"/>`);
    if (n.type === "label") (n.text ?? "").split("\n").forEach((l, i) => out.push(`<text x="${n.x + 4}" y="${n.y + (n.size ?? 20) * (1 + i * 1.25)}" font-size="${n.size ?? 20}" ${fillA(c)}>${esc(l)}</text>`));
    else if (n.text && n.type !== "pen") n.text.split("\n").forEach((l, i, all) => out.push(`<text x="${n.x + n.width / 2}" y="${n.y + n.height / 2 + (i - (all.length - 1) / 2) * 18 + 5}" font-size="14" text-anchor="middle" ${fillA(text)}>${esc(l)}</text>`));
  }
  for (const e of b.edges) {
    const a = e.fromNode ? byId.get(e.fromNode) : undefined, z = e.toNode ? byId.get(e.toNode) : undefined;
    const pa = a ? center(a) : { x: e.x1 ?? 0, y: e.y1 ?? 0 }, pz = z ? center(z) : { x: e.x2 ?? 0, y: e.y2 ?? 0 };
    const f = a ? anchor(a, e.fromSide, pz) : pa, to = z ? anchor(z, e.toSide, f) : pz;
    const c = col(e.color, ink), w = e.stroke ?? 2;
    out.push(`<path d="M${f.x},${f.y} L${to.x},${to.y}" ${strokeA(c)} stroke-width="${w}" fill="none" stroke-linecap="round"/>`);
    const head = (x: number, y: number, dir: number) => { const s = 8 + w * 2, a1 = dir + Math.PI * 0.82, a2 = dir - Math.PI * 0.82; return `<path d="M${x + Math.cos(a1) * s},${y + Math.sin(a1) * s} L${x},${y} L${x + Math.cos(a2) * s},${y + Math.sin(a2) * s}" ${strokeA(c)} stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`; };
    if (e.toEnd !== "none") out.push(head(to.x, to.y, Math.atan2(to.y - f.y, to.x - f.x)));
    if (e.fromEnd === "arrow") out.push(head(f.x, f.y, Math.atan2(f.y - to.y, f.x - to.x)));
    if (e.label) out.push(`<text x="${(f.x + to.x) / 2}" y="${(f.y + to.y) / 2 - 6}" font-size="13" text-anchor="middle" ${fillA(text)}>${esc(e.label)}</text>`);
  }
  out.push("</svg>");
  return out.join("");
}

/** Create a .canvas file with `content` (or an empty board) and open it. */
export async function createCanvasFile(name: string, folder = "", content = "", open = true): Promise<string | null> {
  const base = name.trim().replace(/\.canvas$/i, "") || tPlain("canvas-new-name");
  const prefix = folder ? `${folder}/` : "";
  let path = `${prefix}${base}.canvas`;
  for (let i = 2; tree.notes.some((n) => n.path.toLowerCase() === path.toLowerCase()) || tree.folders.some((f) => f.toLowerCase() === path.toLowerCase()); i++) path = `${prefix}${base} ${i}.canvas`;
  const text = content || serializeBoard({ nodes: [], edges: [] });
  try {
    if (folder && !tree.folders.includes(folder)) await backend.createFolder(folder).catch(() => undefined);
    await backend.createNote(path, text);
    await refresh();
    if (open) openNote(path);
    return path;
  } catch (e) {
    toast(String((e as { detail?: string })?.detail ?? e), true);
    return null;
  }
}
