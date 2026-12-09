// Notes drawn on PDFs: highlights over selected text, freehand ink and text
// notes. Stored per vault in .nosidian/pdf-annotations.json, keyed by the
// PDF's path, with positions as fractions of the page so they stay put at
// any zoom. The PDF file itself is never changed.
import { For, Show, createEffect, createSignal, onMount } from "solid-js";
import { t } from "../i18n";
import { vaultDoc } from "../state/persist";
import { openMenu } from "./ContextMenu";
import { HIGHLIGHT_COLORS, currentHighlight } from "./Editor";
import { setPref } from "../state/prefs";

export type PdfTool = "select" | "highlight" | "draw" | "text" | "erase";
type Rect = [number, number, number, number];
export interface PdfMark {
  id: string;
  page: number;
  kind: "highlight" | "ink" | "text";
  color: string;
  rects?: Rect[];
  points?: [number, number][];
  text?: string;
  x?: number;
  y?: number;
  created: number;
}

const store = vaultDoc<Record<string, PdfMark[]>>("pdf-annotations", () => ({}));
export const marksOf = (path: string) => store.state[path] ?? [];
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export function addMark(path: string, mark: Omit<PdfMark, "id" | "created">): PdfMark {
  const m: PdfMark = { ...mark, id: uid(), created: Date.now() };
  store.update((s) => { (s[path] ??= []).push(m); });
  return m;
}
export function removeMark(path: string, id: string): void {
  store.update((s) => { s[path] = (s[path] ?? []).filter((m) => m.id !== id); if (!s[path].length) delete s[path]; });
}
function patchMark(path: string, id: string, patch: Partial<PdfMark>): void {
  store.update((s) => { const m = s[path]?.find((x) => x.id === id); if (m) Object.assign(m, patch); });
}
/** Keep notes with the file (or the files of a folder) when it is renamed or moved. */
export function movePdfMarks(from: string, to: string): void {
  const keys = Object.keys(store.state).filter((k) => k === from || k.startsWith(from + "/"));
  if (!keys.length) return;
  store.update((s) => { for (const k of keys) { s[to + k.slice(from.length)] = s[k]; delete s[k]; } });
}
if (typeof window !== "undefined") window.addEventListener("nosidian:moved", (e) => {
  const d = (e as CustomEvent<{ from: string; to: string }>).detail;
  if (d) movePdfMarks(d.from, d.to);
});

/** The colour notes are drawn in now (shared with highlights in notes). */
export const markColor = () => HIGHLIGHT_COLORS.find((h) => h.id === currentHighlight())?.color ?? "#f5d142";

/** Turn the text selected on the pages into highlights, one per page. Returns how many were made. */
export function highlightSelection(path: string, scroller: HTMLElement): number {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !scroller.contains(sel.anchorNode)) return 0;
  const byPage = new Map<number, Rect[]>();
  for (let i = 0; i < sel.rangeCount; i++) {
    for (const r of Array.from(sel.getRangeAt(i).getClientRects())) {
      if (r.width < 1 || r.height < 1) continue;
      const box = [...scroller.querySelectorAll<HTMLElement>("[data-page]")].find((b) => {
        const br = b.getBoundingClientRect();
        return r.top + r.height / 2 >= br.top && r.top + r.height / 2 <= br.bottom && r.left < br.right && r.right > br.left;
      });
      if (!box) continue;
      const br = box.getBoundingClientRect();
      const page = Number(box.dataset.page);
      const rect: Rect = [(r.left - br.left) / br.width, (r.top - br.top) / br.height, r.width / br.width, r.height / br.height];
      const list = byPage.get(page) ?? [];
      // The text layer often reports the same line twice: skip rects inside one we have.
      if (!list.some((o) => rect[0] >= o[0] - 0.002 && rect[1] >= o[1] - 0.002 && rect[0] + rect[2] <= o[0] + o[2] + 0.002 && rect[1] + rect[3] <= o[1] + o[3] + 0.002)) list.push(rect);
      byPage.set(page, list);
    }
  }
  const color = markColor();
  for (const [page, rects] of byPage) addMark(path, { page, kind: "highlight", color, rects, text: sel.toString().replace(/\s+/g, " ").trim() });
  if (byPage.size) sel.removeAllRanges();
  return byPage.size;
}

/** The highlight or drawing under a point of a page (fractions of the page), newest first. */
export function markAt(path: string, page: number, x: number, y: number): PdfMark | undefined {
  const near = 0.012;
  return [...marksOf(path)].reverse().find((m) => m.page === page && (
    (m.kind === "highlight" && (m.rects ?? []).some((r) => x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3])) ||
    (m.kind === "ink" && (m.points ?? []).some((p) => Math.hypot(p[0] - x, p[1] - y) < near))
  ));
}

export function colorMenu(e: MouseEvent, path: string, m: PdfMark) {
  openMenu(e, [
    ...HIGHLIGHT_COLORS.map((h) => ({ label: t(h.key), icon: <span class="hl-dot" style={{ background: h.color }} aria-hidden="true" />, mark: h.color === m.color, run: () => patchMark(path, m.id, { color: h.color }) })),
    ...(m.text && m.kind === "highlight" ? [{ label: t("menu-copy"), sep: true, run: () => void navigator.clipboard?.writeText(m.text!) }] : []),
    { label: t("pdf-mark-delete"), danger: true, sep: !(m.text && m.kind === "highlight"), run: () => removeMark(path, m.id) },
  ]);
}

/** The drawing layer over one page. */
export function PageAnnots(props: { path: string; page: number; tool: PdfTool }) {
  let layer!: HTMLDivElement;
  const [draft, setDraft] = createSignal<[number, number][] | null>(null);
  const [editing, setEditing] = createSignal<string | null>(null);
  const marks = () => marksOf(props.path).filter((m) => m.page === props.page);
  const at = (e: PointerEvent | MouseEvent): [number, number] => {
    const r = layer.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    if (props.tool === "draw") {
      e.preventDefault();
      layer.setPointerCapture(e.pointerId);
      setDraft([at(e)]);
    } else if (props.tool === "text" && !(e.target as HTMLElement).closest(".pdf-note")) {
      e.preventDefault();
      const [x, y] = at(e);
      const m = addMark(props.path, { page: props.page, kind: "text", color: markColor(), x, y, text: "" });
      setEditing(m.id);
    }
  };
  const onMove = (e: PointerEvent) => {
    const d = draft();
    if (!d) return;
    const p = at(e);
    const last = d[d.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.002) setDraft([...d, p]);
  };
  const onUp = () => {
    const d = draft();
    setDraft(null);
    if (d && d.length > 1) addMark(props.path, { page: props.page, kind: "ink", color: markColor(), points: d.map(([x, y]) => [Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000]) });
  };
  const path = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ");
  const onMark = (e: MouseEvent, m: PdfMark) => {
    if (props.tool === "erase") { e.preventDefault(); e.stopPropagation(); removeMark(props.path, m.id); }
  };
  return (
    <div ref={layer} class="pdf-annots" data-tool={props.tool} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
        <For each={marks().filter((m) => m.kind === "highlight")}>
          {(m) => (
            <g class="pdf-hl" onClick={(e) => onMark(e, m)} onContextMenu={(e) => colorMenu(e, props.path, m)}>
              <For each={m.rects ?? []}>{(r) => <rect x={r[0]} y={r[1]} width={r[2]} height={r[3]} fill={m.color} />}</For>
            </g>
          )}
        </For>
        <For each={marks().filter((m) => m.kind === "ink")}>
          {(m) => <path class="pdf-ink" d={path(m.points ?? [])} stroke={m.color} onClick={(e) => onMark(e, m)} onContextMenu={(e) => colorMenu(e, props.path, m)} />}
        </For>
        <Show when={draft()}>{(d) => <path class="pdf-ink" d={path(d())} stroke={markColor()} />}</Show>
      </svg>
      <For each={marks().filter((m) => m.kind === "text")}>
        {(m) => <TextNote path={props.path} mark={m} editing={editing() === m.id} tool={props.tool} onDone={() => setEditing(null)} onEdit={() => setEditing(m.id)} onErase={(e) => onMark(e, m)} />}
      </For>
    </div>
  );
}

function TextNote(props: { path: string; mark: PdfMark; editing: boolean; tool: PdfTool; onDone: () => void; onEdit: () => void; onErase: (e: MouseEvent) => void }) {
  let box!: HTMLDivElement;
  const save = () => {
    const text = (box.innerText ?? "").trim();
    if (!text) removeMark(props.path, props.mark.id);
    else if (text !== props.mark.text) patchMark(props.path, props.mark.id, { text });
    props.onDone();
  };
  onMount(() => { box.textContent = props.mark.text ?? ""; });
  createEffect(() => {
    if (!props.editing) return;
    requestAnimationFrame(() => {
      box.focus();
      const sel = window.getSelection();
      sel?.selectAllChildren(box);
      sel?.collapseToEnd();
    });
  });
  return (
    <div ref={box} class="pdf-note" dir="auto" style={{ left: `${(props.mark.x ?? 0) * 100}%`, top: `${(props.mark.y ?? 0) * 100}%`, "--c": props.mark.color }}
      contentEditable={props.editing} role="note" aria-label={t("pdf-tool-text")}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => { if (props.tool === "erase") return props.onErase(e); if (!props.editing) props.onEdit(); }}
      onContextMenu={(e) => colorMenu(e, props.path, props.mark)}
      onBlur={save}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) { e.preventDefault(); box.blur(); } }} />
  );
}

/** Tool buttons and the colour, for the PDF toolbar. */
export function PdfTools(props: { tool: PdfTool; setTool: (t: PdfTool) => void; icons: Record<PdfTool, () => unknown>; onHighlight: () => void }) {
  const tools: PdfTool[] = ["select", "highlight", "draw", "text", "erase"];
  const pickColor = (e: MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    openMenu({ clientX: r.left, clientY: r.bottom + 4 }, HIGHLIGHT_COLORS.map((h) => ({
      label: t(h.key), icon: <span class="hl-dot" style={{ background: h.color }} aria-hidden="true" />, mark: h.id === currentHighlight(), run: () => setPref("highlightColor", h.id),
    })), { anchorTop: r.top - 4 });
  };
  return (
    <div class="segmented compact pdf-tools" role="radiogroup" aria-label={t("pdf-tools")}>
      <For each={tools}>
        {(tool) => (
          <button role="radio" aria-checked={props.tool === tool} title={t(`pdf-tool-${tool}`)} aria-label={t(`pdf-tool-${tool}`)}
            onMouseDown={(e) => tool === "highlight" && e.preventDefault()}
            onClick={() => { if (tool === "highlight") props.onHighlight(); props.setTool(tool); }}>
            {props.icons[tool]() as never}
          </button>
        )}
      </For>
      <button class="pdf-color" title={t("hl-pick")} aria-label={t("hl-pick")} aria-haspopup="menu" onClick={pickColor}><span class="hl-dot" style={{ background: markColor() }} /></button>
    </div>
  );
}
