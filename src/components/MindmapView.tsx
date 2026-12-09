// Mind map of a note. Headings and list items are the branches, and the map
// edits the note itself: add a child or a sibling, rename, delete, drag a
// branch somewhere else, tick tasks. Everything is saved as plain Markdown in
// the note. Three layouts (right, both sides, top down), branch colours,
// collapse, pan and pinch zoom, undo, and export as an outline note, a canvas
// or an image. A nested tree list mirrors the map for keyboard and screen
// reader users.
import { For, Show, createEffect, createMemo, createSignal, on, onCleanup, onMount } from "solid-js";
import { ArrowDownToLine, CornerDownRight, Download, ExternalLink, FileText, ListTree, Maximize2, Minus, Network, Pencil, Plus, Redo2, Trash2, Undo2 } from "lucide-solid";
import { t, tPlain } from "../i18n";
import { addChild, addSibling, isInside, mapToMarkdown, moveNode, parseMap, removeNode, renameNode, toggleTask, type MapDoc, type MapNode } from "../core/mindmapDoc";
import { outlineToBoard, serializeBoard, PRESET_COLORS, type OutlineNode } from "../core/canvasDoc";
import { noteTitle, resolveLink } from "../lib/markdown";
import { saveSvgAs, standaloneSvg, themeBackground } from "../lib/svgExport";
import { contents, createNote, markdownPaths, openNote, setContent } from "../state/vault";
import { askConfirm, toast } from "../state/ui";
import { updateProfile } from "../state/workspace";
import { vaultDoc } from "../state/persist";
import { isMobile } from "../state/ui";
import { openMenu } from "./ContextMenu";
import { revealLine } from "./Editor";
import { createCanvasFile } from "./canvas/CanvasView";

type Layout = "right" | "both" | "down";
const mapPrefs = vaultDoc<{ layout: Layout }>("mindmap", () => ({ layout: "right" }));

interface Placed { node: MapNode; x: number; y: number; w: number; depth: number; side: 1 | -1; color: string; parent?: Placed }
const H = 32, ROW = 44, GAP_X = 56, GAP_Y = 84, MAX_W = 260;
const BRANCH = Object.values(PRESET_COLORS);

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(s: string, font: string): number {
  measureCtx ??= document.createElement("canvas").getContext("2d");
  if (!measureCtx) return s.length * 7.4;
  measureCtx.font = font;
  return measureCtx.measureText(s).width;
}
/** Cut a label to fit `max` pixels, with an ellipsis. */
function fitText(s: string, max: number, font: string): string {
  if (textWidth(s, font) <= max) return s;
  let lo = 0, hi = s.length;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (textWidth(`${s.slice(0, mid)}…`, font) <= max) lo = mid; else hi = mid - 1; }
  return `${s.slice(0, Math.max(1, lo)).trimEnd()}…`;
}

export function MindmapView(props: { path: string }) {
  const [collapsed, setCollapsed] = createSignal<Set<string>>(new Set());
  const [view, setView] = createSignal({ x: 40, y: 0, k: 1 });
  const [sel, setSel] = createSignal<string | null>(null);
  const [editing, setEditing] = createSignal<string | null>(null);
  const [drag, setDrag] = createSignal<{ id: string; x: number; y: number; over: string | null; where: "child" | "before" | "after" } | null>(null);
  const [undo, setUndo] = createSignal<string[]>([]);
  const [redo, setRedo] = createSignal<string[]>([]);
  let svg!: SVGSVGElement;
  let world!: SVGGElement;
  let host!: HTMLDivElement;
  let family = "sans-serif";
  const fontFor = (depth: number, n: MapNode) => `${depth === 0 || n.kind === "heading" ? 600 : 400} 13px ${family}`;

  const layout = () => mapPrefs.state.layout ?? "right";
  const doc = createMemo<MapDoc>(() => parseMap(contents[props.path] ?? "", noteTitle(props.path)));
  // A note whose only top heading repeats the note's name: start the map there.
  const root = createMemo(() => {
    const r = doc().root;
    const only = r.children.length === 1 ? r.children[0] : null;
    return only?.kind === "heading" && only.text.trim().toLowerCase() === r.text.trim().toLowerCase() ? only : r;
  });
  const parentOf = (n: MapNode) => (n === root() ? undefined : n.parent);

  // ---------- Editing ----------
  const commit = (next: string | null, select?: number) => {
    if (next === null) return;
    const before = contents[props.path] ?? "";
    if (next === before) return;
    setUndo((u) => [...u.slice(-49), before]);
    setRedo([]);
    setContent(props.path, next);
    if (select !== undefined) {
      const d = parseMap(next, noteTitle(props.path));
      const hit = [...d.byId.values()].find((n) => n.line === select);
      if (hit) setSel(hit.id);
    }
  };
  const stepHistory = (back: boolean) => {
    const from = back ? undo() : redo();
    if (!from.length) return;
    const cur = contents[props.path] ?? "";
    const prev = from[from.length - 1];
    if (back) { setUndo(from.slice(0, -1)); setRedo((r) => [...r, cur]); } else { setRedo(from.slice(0, -1)); setUndo((u) => [...u, cur]); }
    setContent(props.path, prev);
  };
  const newText = () => t("mindmap-new-node");
  const addKid = (id: string) => {
    setCollapsed((s) => { const n = new Set(s); n.delete(id); return n; });
    const r = addChild(doc(), id, newText());
    if (r) { commit(r.content, r.line); queueMicrotask(() => setEditing(sel())); }
  };
  const addSib = (id: string) => {
    if (id === root().id) return addKid(id);
    const r = addSibling(doc(), id, newText());
    if (r) { commit(r.content, r.line); queueMicrotask(() => setEditing(sel())); }
  };
  const del = async (id: string) => {
    const n = doc().byId.get(id);
    if (!n || n.kind === "root") return;
    if ((n.kind === "heading" || n.children.length > 2) && !(await askConfirm(t("mindmap-delete-title"), t("mindmap-delete-body", { name: n.text }), t("action-delete")))) return;
    const parent = n.parent?.id ?? "root";
    commit(removeNode(doc(), id));
    setSel(doc().byId.has(parent) ? parent : root().id);
  };
  const rename = (id: string, text: string) => {
    setEditing(null);
    const n = doc().byId.get(id);
    if (!n || !text.trim() || text.trim() === n.raw) return;
    commit(renameNode(doc(), id, text.trim()), n.line);
  };
  const jump = (n: MapNode) => {
    if (n.line < 0) return;
    updateProfile((p) => { p.noteModes[props.path] = "editor"; });
    revealLine(props.path, n.line);
  };
  const openLink = (n: MapNode) => {
    const target = n.link && resolveLink(n.link, markdownPaths());
    if (target) openNote(target); else if (n.link) toast(t("mindmap-link-missing", { name: n.link }));
  };
  const toggle = (id: string) => setCollapsed((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  // ---------- Layout ----------
  const placed = createMemo(() => {
    const out: Placed[] = [];
    const lay = layout();
    const sizeOf = (n: MapNode, depth: number) => Math.min(MAX_W, Math.max(depth === 0 ? 90 : 56, textWidth(n.text, fontFor(depth, n)) + (n.task ? 44 : 28)));
    const kids = (n: MapNode) => (collapsed().has(n.id) ? [] : n.children);
    const rootW = sizeOf(root(), 0);
    if (lay === "down") {
      let cursor = 0;
      const place = (n: MapNode, depth: number, color: string, parent?: Placed): Placed => {
        const w = sizeOf(n, depth);
        const p: Placed = { node: n, x: 0, y: depth * GAP_Y, w, depth, side: 1, color, parent };
        out.push(p);
        const list = kids(n).map((c, i) => place(c, depth + 1, depth === 0 ? BRANCH[i % BRANCH.length] : color, p));
        if (list.length) p.x = (list[0].x + list[0].w / 2 + list[list.length - 1].x + list[list.length - 1].w / 2) / 2 - w / 2;
        else { p.x = cursor; cursor += w + 18; }
        return p;
      };
      place(root(), 0, "var(--accent)");
      return out;
    }
    // Sideways: columns by depth on each side, rows by leaf.
    const top = kids(root());
    const weight = (n: MapNode): number => { const k = kids(n); return k.length ? k.reduce((s, c) => s + weight(c), 0) : 1; };
    let rightKids = top, leftKids: MapNode[] = [];
    if (lay === "both" && top.length > 1) {
      const total = top.reduce((s, c) => s + weight(c), 0);
      let acc = 0, cut = top.length;
      for (let i = 0; i < top.length; i++) { acc += weight(top[i]); if (acc >= total / 2) { cut = i + 1; break; } }
      rightKids = top.slice(0, cut); leftKids = top.slice(cut);
    }
    const rootP: Placed = { node: root(), x: -rootW / 2, y: 0, w: rootW, depth: 0, side: 1, color: "var(--accent)" };
    out.push(rootP);
    const side = (list: MapNode[], dir: 1 | -1, offset: number) => {
      const maxW: number[] = [];
      const measure = (n: MapNode, d: number) => { maxW[d] = Math.max(maxW[d] ?? 0, sizeOf(n, d)); kids(n).forEach((c) => measure(c, d + 1)); };
      list.forEach((c) => measure(c, 1));
      const colX: number[] = [0, rootW / 2 + GAP_X];
      for (let d = 2; d < maxW.length; d++) colX[d] = colX[d - 1] + maxW[d - 1] + GAP_X;
      let row = 0;
      const placeOne = (n: MapNode, d: number, color: string, parent: Placed): Placed => {
        const w = sizeOf(n, d);
        const p: Placed = { node: n, x: dir === 1 ? colX[d] : -colX[d] - w, y: 0, w, depth: d, side: dir, color, parent };
        out.push(p);
        const list2 = kids(n).map((c) => placeOne(c, d + 1, color, p));
        p.y = list2.length ? (list2[0].y + list2[list2.length - 1].y) / 2 : row++ * ROW;
        return p;
      };
      const first = list.map((c) => placeOne(c, 1, BRANCH[(top.indexOf(c) + offset) % BRANCH.length], rootP));
      const mid = first.length ? (first[0].y + first[first.length - 1].y) / 2 : 0;
      // Centre this side on the root.
      const mine = out.filter((p) => p !== rootP && p.side === dir);
      for (const p of mine) p.y -= mid;
    };
    side(rightKids, 1, 0);
    side(leftKids, -1, 0);
    return out;
  });

  const byId = createMemo(() => new Map(placed().map((p) => [p.node.id, p])));
  const label = (p: Placed) => fitText(p.node.text, p.w - (p.node.task ? 40 : 22), fontFor(p.depth, p.node));
  const edgePath = (p: Placed) => {
    const a = p.parent!;
    if (layout() === "down") {
      const x1 = a.x + a.w / 2, y1 = a.y + H / 2, x2 = p.x + p.w / 2, y2 = p.y - H / 2, my = (y1 + y2) / 2;
      return `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`;
    }
    const x1 = p.side === 1 ? a.x + a.w : a.x, y1 = a.y, x2 = p.side === 1 ? p.x : p.x + p.w, y2 = p.y, mx = (x1 + x2) / 2;
    return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
  };

  // ---------- View ----------
  const zoom = (f: number, cx = svg.clientWidth / 2, cy = svg.clientHeight / 2) => setView((v) => {
    const k = Math.min(3, Math.max(0.2, v.k * f));
    return { k, x: cx - ((cx - v.x) * k) / v.k, y: cy - ((cy - v.y) * k) / v.k };
  });
  const bounds = () => {
    const l = placed();
    const x0 = Math.min(...l.map((p) => p.x)), x1 = Math.max(...l.map((p) => p.x + p.w + 20));
    const y0 = Math.min(...l.map((p) => p.y - H / 2)), y1 = Math.max(...l.map((p) => p.y + H / 2));
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  };
  const fit = () => {
    if (!svg?.clientWidth) return;
    const b = bounds();
    const pad = 32;
    const k = Math.min(1.3, Math.max(0.2, Math.min((svg.clientWidth - pad * 2) / Math.max(1, b.width), (svg.clientHeight - pad * 2) / Math.max(1, b.height))));
    setView({ k, x: (svg.clientWidth - b.width * k) / 2 - b.x * k, y: (svg.clientHeight - b.height * k) / 2 - b.y * k });
  };
  /** Keep the selected node on screen. */
  const reveal = (id: string) => {
    const p = byId().get(id);
    if (!p || !svg?.clientWidth) return;
    const v = view();
    const sx = p.x * v.k + v.x, sy = p.y * v.k + v.y, w = p.w * v.k, m = 40;
    let dx = 0, dy = 0;
    if (sx < m) dx = m - sx; else if (sx + w > svg.clientWidth - m) dx = svg.clientWidth - m - sx - w;
    if (sy < m) dy = m - sy; else if (sy > svg.clientHeight - m - 60) dy = svg.clientHeight - m - 60 - sy;
    if (dx || dy) setView({ ...v, x: v.x + dx, y: v.y + dy });
  };
  createEffect(on([sel, placed], ([id]) => { if (id) requestAnimationFrame(() => reveal(id)); }, { defer: true }));

  let ro: ResizeObserver | undefined;
  onMount(() => {
    const cs = getComputedStyle(svg);
    family = cs.fontFamily || "sans-serif";
    let first = true;
    ro = new ResizeObserver(() => { if (first && svg.clientWidth) { first = false; fit(); } });
    ro.observe(svg);
  });
  onCleanup(() => ro?.disconnect());
  createEffect(on(layout, () => requestAnimationFrame(fit), { defer: true }));

  // ---------- Pointer: pan, pinch, drag a branch ----------
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch = 0, press: { id: string; x: number; y: number; pointer: number } | null = null;
  const nodeAt = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest(".mm-node") as SVGGElement | null)?.dataset.id ?? null;
  const down = (e: PointerEvent) => {
    const id = (e.target as Element).closest<SVGGElement>(".mm-node")?.dataset.id;
    if ((e.target as Element).closest(".mm-toggle, .mm-check, .mm-link")) return;
    svg.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    press = id && pointers.size === 1 ? { id, x: e.clientX, y: e.clientY, pointer: e.pointerId } : null;
  };
  const move = (e: PointerEvent) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      press = null; setDrag(null);
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) { const r = svg.getBoundingClientRect(); zoom(dist / pinch, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top); }
      pinch = dist;
      return;
    }
    if (press) {
      const n = doc().byId.get(press.id);
      if (!drag() && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) {
        if (n?.kind === "bullet") setDrag({ id: press.id, x: e.clientX, y: e.clientY, over: null, where: "child" });
        else press = null;
      }
      if (drag()) {
        const over = nodeAt(e.clientX, e.clientY);
        let where: "child" | "before" | "after" = "child";
        const target = over ? doc().byId.get(over) : undefined;
        if (over && target?.kind === "bullet") {
          const el = svg.querySelector(`.mm-node[data-id="${over}"] rect`)?.getBoundingClientRect();
          if (el) { const f = layout() === "down" ? (e.clientX - el.left) / el.width : (e.clientY - el.top) / el.height; where = f < 0.28 ? "before" : f > 0.72 ? "after" : "child"; }
        }
        const src = doc().byId.get(drag()!.id);
        const ok = over && target && src && !isInside(src, target);
        setDrag({ id: drag()!.id, x: e.clientX, y: e.clientY, over: ok ? over : null, where });
      }
      return;
    }
    setView((v) => ({ ...v, x: v.x + e.clientX - prev.x, y: v.y + e.clientY - prev.y }));
  };
  const up = (e: PointerEvent) => {
    pointers.delete(e.pointerId); pinch = 0;
    const d = drag();
    if (d) {
      setDrag(null); press = null;
      if (d.over) {
        const r = moveNode(doc(), d.id, d.over, d.where, noteTitle(props.path));
        if (r) commit(r.content, r.line);
      }
      return;
    }
    if (press && press.pointer === e.pointerId) { setSel(press.id); host.focus({ preventScroll: true }); }
    else if (!press && pointers.size === 0 && !(e.target as Element).closest(".mm-node") && Math.abs(e.movementX) + Math.abs(e.movementY) < 1) { /* keep selection while panning */ }
    press = null;
  };
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    const r = svg.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey || !e.deltaX) zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - r.left, e.clientY - r.top);
    else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
  };

  // ---------- Keyboard ----------
  const nav = (dir: "up" | "down" | "left" | "right") => {
    const id = sel() ?? root().id;
    const p = byId().get(id);
    if (!p) return setSel(root().id);
    const n = p.node;
    const visibleKids = collapsed().has(n.id) ? [] : n.children;
    const par = parentOf(n);
    const sibs = par ? par.children : [];
    const i = sibs.indexOf(n);
    const outward = layout() === "down" ? "down" : p.side === -1 ? "left" : "right";
    const inward = layout() === "down" ? "up" : p.side === -1 ? "right" : "left";
    const across = layout() === "down" ? (dir === "left" ? -1 : dir === "right" ? 1 : 0) : dir === "up" ? -1 : dir === "down" ? 1 : 0;
    if (dir === outward && visibleKids.length) {
      const sideKids = n === root() ? visibleKids.filter((c) => byId().get(c.id)?.side === (dir === "left" ? -1 : 1)) : visibleKids;
      if (sideKids.length) setSel(sideKids[Math.floor((sideKids.length - 1) / 2)].id);
    } else if (dir === inward && par) setSel(par.id);
    else if (n === root() && layout() === "both" && (dir === "left" || dir === "right")) {
      const k = visibleKids.find((c) => byId().get(c.id)?.side === (dir === "left" ? -1 : 1));
      if (k) setSel(k.id);
    } else if (across && sibs[i + across]) setSel(sibs[i + across].id);
  };
  const key = (e: KeyboardEvent) => {
    if (editing()) return;
    const id = sel();
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); stepHistory(!e.shiftKey); return; }
    if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); stepHistory(false); return; }
    if (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const rtlFlip = e.key === "ArrowLeft" ? "left" : e.key === "ArrowRight" ? "right" : e.key === "ArrowUp" ? "up" : "down";
      nav(rtlFlip);
      return;
    }
    if (!id) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(root().id); } return; }
    if (e.key === "Tab") { e.preventDefault(); addKid(id); }
    else if (e.key === "Enter") { e.preventDefault(); if (e.shiftKey) addKid(id); else addSib(id); }
    else if (e.key === "F2" || e.key === " ") { e.preventDefault(); if (id !== "root") setEditing(id); }
    else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); void del(id); }
    else if (e.key === "Escape") { setSel(null); }
    else if (e.key === "." || e.key === "/") { e.preventDefault(); toggle(id); }
  };

  // ---------- Export ----------
  const outline = (n: MapNode): OutlineNode => ({ text: n.raw, children: n.children.map(outline) });
  const exportMenu = (e: MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    openMenu({ clientX: r.left, clientY: r.bottom + 4 }, [
      { label: t("mindmap-export-outline"), icon: <FileText />, run: async () => {
        const folder = props.path.includes("/") ? props.path.slice(0, props.path.lastIndexOf("/")) : undefined;
        const p = await createNote(tPlain("mindmap-outline-name", { name: noteTitle(props.path) }), folder, mapToMarkdown(root()), true);
        if (p) toast(t("mindmap-saved-as", { name: noteTitle(p) }));
      } },
      { label: t("mindmap-export-canvas"), icon: <Network />, run: async () => {
        const folder = props.path.includes("/") ? props.path.slice(0, props.path.lastIndexOf("/")) : "";
        await createCanvasFile(noteTitle(props.path), folder, serializeBoard(outlineToBoard(outline(root()))));
      } },
      { label: t("mindmap-export-svg"), icon: <Download />, sep: true, run: () => void saveImage("svg") },
      { label: t("mindmap-export-png"), icon: <Download />, run: () => void saveImage("png") },
    ]);
  };
  const saveImage = async (kind: "svg" | "png") => {
    const keep = sel();
    setSel(null);
    await new Promise((r) => requestAnimationFrame(r));
    const text = standaloneSvg(svg, bounds(), { background: themeBackground(), transformRoot: world });
    setSel(keep);
    if (await saveSvgAs(kind, noteTitle(props.path), text)) toast(t("export-done"));
  };
  const layoutMenu = (e: MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    openMenu({ clientX: r.left, clientY: r.bottom + 4 }, (["right", "both", "down"] as const).map((l) => ({
      label: t(`mindmap-layout-${l}`), mark: layout() === l, run: () => mapPrefs.update((s) => { s.layout = l; }),
    })));
  };

  const selNode = () => (sel() ? doc().byId.get(sel()!) : undefined);
  const screenOf = (id: string) => {
    const p = byId().get(id);
    if (!p) return null;
    const v = view();
    return { left: p.x * v.k + v.x, top: (p.y - H / 2) * v.k + v.y, width: Math.max(160, p.w * v.k), height: H * v.k };
  };

  const TreeList = (p: { node: MapNode; level: number }) => (
    <li role="treeitem" aria-level={p.level} aria-expanded={p.node.children.length ? !collapsed().has(p.node.id) : undefined} aria-selected={sel() === p.node.id}>
      <button class="mm-tree-btn" onFocus={() => setSel(p.node.id)} onClick={() => jump(p.node)} onKeyDown={(e) => { if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && p.node.children.length) { e.preventDefault(); toggle(p.node.id); } }}>{p.node.text}</button>
      <Show when={p.node.children.length && !collapsed().has(p.node.id)}>
        <ul role="group"><For each={p.node.children}>{(c) => <TreeList node={c} level={p.level + 1} />}</For></ul>
      </Show>
    </li>
  );

  return (
    <div class="mindmap" ref={host} tabIndex={0} onKeyDown={key} aria-label={t("mindmap-label")} aria-describedby="mm-help">
      <div class="mm-tools" role="toolbar" aria-label={t("mindmap-label")}>
        <button class="icon-btn" title={t("mindmap-undo")} aria-label={t("mindmap-undo")} disabled={!undo().length} onClick={() => stepHistory(true)}><Undo2 /></button>
        <button class="icon-btn" title={t("mindmap-redo")} aria-label={t("mindmap-redo")} disabled={!redo().length} onClick={() => stepHistory(false)}><Redo2 /></button>
        <span class="mm-sep" />
        <button class="icon-btn" title={t("mindmap-layout")} aria-label={t("mindmap-layout")} aria-haspopup="menu" onClick={layoutMenu}><ListTree /></button>
        <Show when={!isMobile()}>
          <button class="icon-btn" title={t("pdf-zoom-in")} aria-label={t("pdf-zoom-in")} onClick={() => zoom(1.2)}><Plus /></button>
          <button class="icon-btn" title={t("pdf-zoom-out")} aria-label={t("pdf-zoom-out")} onClick={() => zoom(1 / 1.2)}><Minus /></button>
        </Show>
        <button class="icon-btn" title={t("mindmap-fit")} aria-label={t("mindmap-fit")} onClick={fit}><Maximize2 /></button>
        <button class="icon-btn" title={t("mindmap-export")} aria-label={t("mindmap-export")} aria-haspopup="menu" onClick={exportMenu}><Download /></button>
      </div>
      <svg ref={svg} class="mm-canvas" classList={{ dragging: !!drag() }} aria-hidden="true" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel}
        onDblClick={(e) => { const id = (e.target as Element).closest<SVGGElement>(".mm-node")?.dataset.id; if (id && id !== "root") setEditing(id); else if (!id) fit(); }}
        onContextMenu={(e) => {
          const id = (e.target as Element).closest<SVGGElement>(".mm-node")?.dataset.id;
          if (!id) return;
          e.preventDefault(); setSel(id);
          const n = doc().byId.get(id)!;
          openMenu(e, [
            { label: t("mindmap-add-child"), icon: <CornerDownRight />, run: () => addKid(id) },
            ...(id !== root().id ? [{ label: t("mindmap-add-sibling"), icon: <ArrowDownToLine />, run: () => addSib(id) }] : []),
            ...(id !== "root" ? [{ label: t("action-rename"), icon: <Pencil />, run: () => setEditing(id) }] : []),
            ...(n.link ? [{ label: t("mindmap-open-link"), icon: <ExternalLink />, run: () => openLink(n) }] : []),
            ...(n.line >= 0 ? [{ label: t("mindmap-go-to-text"), icon: <FileText />, run: () => jump(n) }] : []),
            ...(id !== root().id ? [{ label: t("action-delete"), icon: <Trash2 />, sep: true, run: () => void del(id) }] : []),
          ]);
        }}>
        <g ref={world} transform={`translate(${view().x} ${view().y}) scale(${view().k})`}>
          <For each={placed().filter((p) => p.parent)}>
            {(p) => <path class="mm-edge" d={edgePath(p)} style={{ stroke: p.color }} data-depth={Math.min(p.depth, 5)} />}
          </For>
          <For each={placed()}>
            {(p) => (
              <g class="mm-node" data-id={p.node.id} data-depth={Math.min(p.depth, 5)} data-kind={p.node.kind}
                classList={{ sel: sel() === p.node.id, done: !!p.node.done, "drop-child": drag()?.over === p.node.id && drag()?.where === "child", "drop-before": drag()?.over === p.node.id && drag()?.where === "before", "drop-after": drag()?.over === p.node.id && drag()?.where === "after", ghost: drag()?.id === p.node.id, editing: editing() === p.node.id }}
                style={{ "--branch": p.color }} transform={`translate(${p.x} ${p.y - H / 2})`}>
                <title>{p.node.text}</title>
                <rect width={p.w} height={H} rx={p.depth === 0 ? 16 : 10} />
                <Show when={p.node.task}>
                  <g class="mm-check" transform="translate(14 16)" onClick={(e) => { e.stopPropagation(); commit(toggleTask(doc(), p.node.id)); }}>
                    <rect x="-7" y="-7" width="14" height="14" rx="3" />
                    <Show when={p.node.done}><path d="M-4,0 L-1,3 L4,-3" /></Show>
                  </g>
                </Show>
                <text x={p.node.task ? (p.w + 18) / 2 : p.w / 2} y={H / 2 + 4.5} text-anchor="middle">{label(p)}</text>
                <Show when={p.node.link}>
                  <g class="mm-link" transform={`translate(${p.w - 4} 4)`} onClick={(e) => { e.stopPropagation(); openLink(p.node); }}><circle r="7" /><path d="M-2.5,2.5 L2.5,-2.5 M-0.5,-2.5 L2.5,-2.5 L2.5,0.5" /></g>
                </Show>
                <Show when={p.node.children.length && p.depth > 0}>
                  <g class="mm-toggle" transform={layout() === "down" ? `translate(${p.w / 2} ${H + 9})` : `translate(${p.side === 1 ? p.w + 10 : -10} ${H / 2})`} onClick={(e) => { e.stopPropagation(); toggle(p.node.id); }}>
                    <circle r="8" /><text y="4" text-anchor="middle">{collapsed().has(p.node.id) ? String(p.node.children.length) : "−"}</text>
                  </g>
                </Show>
              </g>
            )}
          </For>
        </g>
      </svg>
      <Show when={(editing() && screenOf(editing()!)) || null}>
        {(box) => {
          const id = editing()!;
          const n = doc().byId.get(id);
          let input!: HTMLInputElement;
          onMount(() => { input.focus(); input.select(); });
          return <input ref={input} class="input mm-edit" dir="auto" value={n?.raw ?? ""} aria-label={t("action-rename")}
            style={{ left: `${box().left}px`, top: `${box().top}px`, width: `${box().width}px`, height: `${Math.max(32, box().height)}px` }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") { e.preventDefault(); rename(id, e.currentTarget.value); host.focus({ preventScroll: true }); }
              else if (e.key === "Escape") { e.preventDefault(); setEditing(null); host.focus({ preventScroll: true }); }
              else if (e.key === "Tab") { e.preventDefault(); rename(id, e.currentTarget.value); queueMicrotask(() => addKid(sel() ?? id)); }
            }}
            onBlur={(e) => { if (editing() === id) rename(id, e.currentTarget.value); }} />;
        }}
      </Show>
      <Show when={selNode()}>
        {(n) => (
          <div class="mm-actions glass-modal" role="toolbar" aria-label={n().text}>
            <button class="icon-btn" title={t("mindmap-add-child")} aria-label={t("mindmap-add-child")} onClick={() => addKid(n().id)}><CornerDownRight /></button>
            <Show when={n() !== root()}>
              <button class="icon-btn" title={t("mindmap-add-sibling")} aria-label={t("mindmap-add-sibling")} onClick={() => addSib(n().id)}><ArrowDownToLine /></button>
            </Show>
            <Show when={n().kind !== "root"}>
              <button class="icon-btn" title={t("action-rename")} aria-label={t("action-rename")} onClick={() => setEditing(n().id)}><Pencil /></button>
            </Show>
            <Show when={n().link}><button class="icon-btn" title={t("mindmap-open-link")} aria-label={t("mindmap-open-link")} onClick={() => openLink(n())}><ExternalLink /></button></Show>
            <Show when={n().line >= 0}><button class="icon-btn" title={t("mindmap-go-to-text")} aria-label={t("mindmap-go-to-text")} onClick={() => jump(n())}><FileText /></button></Show>
            <Show when={n() !== root()}><button class="icon-btn danger" title={t("action-delete")} aria-label={t("action-delete")} onClick={() => void del(n().id)}><Trash2 /></button></Show>
          </div>
        )}
      </Show>
      <Show when={!root().children.length}>
        <div class="mm-empty glass-modal"><p>{t("mindmap-empty")}</p><button class="btn primary sm" onClick={() => addKid(root().id)}><Plus />{t("mindmap-add-child")}</button></div>
      </Show>
      <p id="mm-help" class="sr-only">{t("mindmap-help")}</p>
      <ul class="sr-only-focusable mm-tree" role="tree" aria-label={t("mindmap-label")}><TreeList node={root()} level={1} /></ul>
    </div>
  );
}

/** "New mind map": a note opened in mind map mode. */
export async function newMindmap(folder?: string): Promise<void> {
  const base = t("mindmap-new-name");
  const { tree } = await import("../state/vault");
  let name = base;
  for (let i = 2; tree.notes.some((n) => n.path === `${folder ? `${folder}/` : ""}${name}.md`); i++) name = `${base} ${i}`;
  const body = [1, 2, 3].map((i) => `- ${tPlain("mindmap-sample-idea", { n: i })}`).join("\n") + "\n";
  const path = await createNote(name, folder, body, false);
  if (!path) return;
  updateProfile((p) => { p.noteModes[path] = "mindmap"; });
  openNote(path);
}
