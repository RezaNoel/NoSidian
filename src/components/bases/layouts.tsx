// The ways a base shows its files: table, cards, list and kanban.
import { For, Index, Match, Show, Switch, createEffect, createMemo, createSignal, on, onCleanup, onMount, type JSX } from "solid-js";
import { Calculator, ChevronDown, ChevronRight, Copy, EyeOff, ExternalLink, FileText, FolderSearch, MoveLeft, MoveRight, Pencil, Plus, SquareFunction, Trash2, ArrowDownAZ, ArrowUpAZ } from "lucide-solid";
import { ExprError, parse } from "../../core/bases/expr";
import { cell, cellValue, summariesFor, summarize, SUMMARIES, type Group, type Row, type SummaryName } from "../../core/bases/query";
import { isEmpty, text, type Value } from "../../core/bases/values";
import { t } from "../../i18n";
import { baseVault } from "../../state/bases";
import { pref } from "../../state/prefs";
import { askConfirm, askText, isMobile, toast } from "../../state/ui";
import { moveEntry, openNote, trashEntry } from "../../state/vault";
import { openMenu } from "../ContextMenu";
import { revealInFiles } from "../FileTree";
import { CellEditor, CellValue, Picture, errorText, label } from "./Cell";
import { editable, moving, setCells, setMoving, stepHistory, type Ctl } from "./ctl";
import { writeId } from "../../core/bases/doc";

const STEP = 100;
/** Rows are drawn a hundred at a time, more as the end comes into view. */
function More(props: { more: () => void }) {
  let el!: HTMLDivElement;
  onMount(() => {
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) props.more(); }, { rootMargin: "600px" });
    io.observe(el);
    onCleanup(() => io.disconnect());
  });
  return <div ref={el} class="base-more" aria-hidden="true" />;
}

export const groupName = (key: string | null, value?: Value) => (key === null ? t("base-none") : value !== undefined && value !== null ? label(value) : key);

/** The groups with only as many rows as are drawn so far. */
function useWindow(c: Ctl) {
  const [n, setN] = createSignal(STEP);
  createEffect(on(() => [c.index(), c.ui.search], () => setN(STEP), { defer: true }));
  const folded = (g: Group) => c.ui.folded.includes(g.key ?? "\0");
  const shown = createMemo(() => {
    let left = n();
    return c.result().groups.map((g) => {
      const rows = folded(g) ? [] : g.rows.slice(0, Math.max(0, left));
      left -= rows.length;
      return { g, rows };
    });
  });
  const rest = () => c.result().groups.reduce((s, g) => s + (folded(g) ? 0 : g.rows.length), 0) > n();
  return { shown, folded, rest, more: () => setN((x) => x + STEP) };
}
const fold = (c: Ctl, g: Group) => { const k = g.key ?? "\0"; c.setUi("folded", (f) => (f.includes(k) ? f.filter((x) => x !== k) : [...f, k])); };

function GroupHead(props: { c: Ctl; g: Group; children?: JSX.Element }) {
  const open = () => !props.c.ui.folded.includes(props.g.key ?? "\0");
  return (
    <button class="base-group" aria-expanded={open()} onClick={() => fold(props.c, props.g)}>
      <Show when={open()} fallback={<ChevronRight class="flip-rtl" aria-hidden="true" />}><ChevronDown aria-hidden="true" /></Show>
      <span class="base-group-prop">{props.c.name(props.c.view().groupBy!.property)}</span>
      <strong dir="auto">{groupName(props.g.key, props.g.value)}</strong>
      <span class="count">{props.g.rows.length}</span>
      {props.children}
    </button>
  );
}

export function rowMenu(e: MouseEvent, c: Ctl, rows: Row[]) {
  const r = rows[0];
  const remove = async () => {
    const names = rows.map((x) => x.file.basename);
    if (pref("confirmDelete") && !(await askConfirm(rows.length > 1 ? t("base-delete-files", { count: rows.length }) : t("confirm-delete-title"), rows.length > 1 ? "" : t("confirm-delete-body", { name: names[0] }), t("action-delete"), true, rows.length > 1 ? names.slice(0, 20) : undefined))) return;
    for (const x of rows) await trashEntry(x.file.path);
  };
  const g = c.view().type === "kanban" ? c.view().groupBy?.property : undefined;
  openMenu(e, [
    ...(rows.length === 1 ? [
      { label: t("menu-open"), icon: <ExternalLink />, run: () => openNote(r.file.path) },
      { label: t("base-reveal"), icon: <FolderSearch />, run: () => revealInFiles(r.file.path) },
      { label: t("copy-link-wiki"), icon: <Copy />, run: () => void navigator.clipboard?.writeText(`[[${r.file.ext === "md" ? r.file.path.replace(/\.md$/i, "") : r.file.path}]]`).then(() => toast(t("menu-copied"))) },
    ] : []),
    ...(g && canMove(c) ? c.result().groups.filter((x) => !x.rows.includes(r)).map((x, i) => ({ label: t("base-move-to", { name: groupName(x.key, x.value) }), icon: <MoveRight class="flip-rtl" />, sep: i === 0, run: () => void moveCard(c, r, x) })) : []),
    { label: rows.length > 1 ? t("base-delete-files", { count: rows.length }) : t("action-delete"), icon: <Trash2 />, danger: true, sep: true, run: () => void remove() },
  ]);
}

// ---------- Table ----------

const ROW_H: Record<string, number> = { short: 1, medium: 2, tall: 4, "extra-tall": 8 };
export const ROW_HEIGHTS = ["short", "medium", "tall", "extra-tall"] as const;
const lines = (c: Ctl) => ROW_H[String(c.view().opt.rowHeight ?? "short").toLowerCase().replace(/[\s_]+/g, "-")] ?? 1;
const width = (c: Ctl, id: string) => c.view().columnSize[id] ?? (id === "file.name" ? 260 : ({ boolean: 95, number: 120 } as Record<string, number>)[c.type(id)] ?? 180);
/** Narrower columns than this read badly: the table then shows each file as a block instead of scrolling sideways. */
const MIN_COL = 78;

const customNames = (c: Ctl) => Object.keys(c.def().summaries);
export const summaryLabel = (n: string) => ((SUMMARIES as readonly string[]).includes(n) ? t(`base-sum-${n.toLowerCase() as Lowercase<SummaryName>}`) : n);
export function summaryMenu(e: MouseEvent | { clientX: number; clientY: number }, c: Ctl, id: string) {
  const cur = c.view().summaries[id];
  const add = async () => {
    const name = (await askText(t("base-summary-name"), "", t("action-done")))?.trim();
    if (!name) return;
    const src = (await askText(t("base-summary-formula"), "values.sum()", t("action-done")))?.trim();
    if (!src) return;
    try { parse(src); } catch (err) { if (err instanceof ExprError) { toast(errorText(err), true); return; } throw err; }
    c.edit((d) => { d.setIn(["summaries", name], src); d.setIn(["views", c.index(), "summaries", writeId(id)], name); });
  };
  openMenu(e, [
    { label: t("base-sum-none"), mark: !cur, run: () => c.setIn("summaries", id, undefined) },
    ...[...summariesFor(c.type(id)), ...customNames(c)].map((n, i) => ({ label: summaryLabel(n), mark: cur === n, sep: i === 0, run: () => c.setIn("summaries", id, n) })),
    { label: t("base-summary-add"), icon: <SquareFunction />, sep: true, run: () => void add() },
  ]);
}

export const moveCol = (c: Ctl, id: string, by: number) => {
  const list = [...c.cols()], i = list.indexOf(id), j = i + by;
  if (i < 0 || j < 0 || j >= list.length) return;
  list.splice(j, 0, list.splice(i, 1)[0]);
  c.setView(["order"], list.map(writeId));
};
const sortBy = (c: Ctl, id: string, direction: "ASC" | "DESC") => c.setView(["sort"], [{ property: writeId(id), direction }, ...c.view().sort.filter((s) => s.property !== id).map((s) => ({ property: writeId(s.property), direction: s.direction }))]);

function headMenu(e: MouseEvent, c: Ctl, id: string) {
  if (c.readOnly()) return;
  const at = { clientX: e.clientX, clientY: e.clientY };
  const i = c.cols().indexOf(id);
  openMenu(e, [
    { label: t("base-sort-asc"), icon: <ArrowDownAZ />, run: () => sortBy(c, id, "ASC") },
    { label: t("base-sort-desc"), icon: <ArrowUpAZ />, run: () => sortBy(c, id, "DESC") },
    { label: t("base-summarize"), icon: <Calculator />, sep: true, run: () => queueMicrotask(() => summaryMenu(at, c, id)) },
    { label: t("base-rename-prop"), icon: <Pencil />, run: async () => { const v = await askText(t("base-rename-prop"), c.name(id), t("action-done")); if (v !== null) c.setName(id, v === id.replace(/^\w+\./, "") ? "" : v); } },
    { label: t("base-col-before"), icon: <MoveLeft class="flip-rtl" />, disabled: i === 0, sep: true, run: () => moveCol(c, id, -1) },
    { label: t("base-col-after"), icon: <MoveRight class="flip-rtl" />, disabled: i === c.cols().length - 1, run: () => moveCol(c, id, 1) },
    { label: t("base-hide-prop"), icon: <EyeOff />, disabled: c.cols().length < 2, run: () => c.setView(["order"], c.cols().filter((x) => x !== id).map(writeId)) },
  ]);
}

const cellText = (r: Row, id: string) => (id === "file.name" ? r.file.basename : text(cellValue(r, id)));

export function TableLayout(props: { c: Ctl; onFormula: (name: string) => void }) {
  const c = props.c;
  const w = useWindow(c);
  let box!: HTMLDivElement;
  const [room, setRoom] = createSignal(1200);
  onMount(() => { const ro = new ResizeObserver(() => setRoom(box.clientWidth)); ro.observe(box); onCleanup(() => ro.disconnect()); });
  const stacked = () => room() / c.cols().length < MIN_COL && c.cols().length > 1;
  const [drag, setDrag] = createSignal<{ id: string; size: number } | null>(null);
  const sizes = createMemo(() => { const d = drag(); return c.cols().map((id) => (d?.id === id ? d.size : width(c, id))); });
  const total = () => sizes().reduce((a, b) => a + b, 0);
  const summed = () => c.cols().some((id) => c.view().summaries[id]);

  const resize = (e: PointerEvent, id: string) => {
    e.preventDefault();
    e.stopPropagation();
    const rtl = getComputedStyle(box).direction === "rtl" ? -1 : 1;
    const from = e.clientX, start = width(c, id), scale = total() / Math.max(1, box.clientWidth);
    const at = (x: PointerEvent) => setDrag({ id, size: Math.max(60, Math.round(start + (x.clientX - from) * rtl * scale * 1.2)) });
    const up = () => {
      window.removeEventListener("pointermove", at);
      window.removeEventListener("pointerup", up);
      const d = drag();
      setDrag(null);
      if (d) c.setIn("columnSize", id, d.size);
    };
    window.addEventListener("pointermove", at);
    window.addEventListener("pointerup", up);
  };

  // ---------- Cells: moving between them, choosing several, editing ----------
  const flat = createMemo(() => w.shown().flatMap((x) => x.rows));
  type At = { r: number; c: number };
  const [cur, setCur] = createSignal<At | null>(null);
  const [end, setEnd] = createSignal<At | null>(null);
  const [editing, setEditing] = createSignal(false);
  createEffect(on(() => [c.index(), c.cols()], () => { setCur(null); setEnd(null); setEditing(false); }, { defer: true }));
  const range = () => { const a = cur(), b = end() ?? a; return a && b ? { r0: Math.min(a.r, b.r), r1: Math.max(a.r, b.r), c0: Math.min(a.c, b.c), c1: Math.max(a.c, b.c) } : null; };
  const within = (r: number, k: number) => { const x = range(); return !!x && !!end() && r >= x.r0 && r <= x.r1 && k >= x.c0 && k <= x.c1; };
  const go = (r: number, k: number, extend = false) => {
    const rows = flat().length;
    if (!rows) return;
    const at = { r: Math.max(0, Math.min(rows - 1, r)), c: Math.max(0, Math.min(c.cols().length - 1, k)) };
    if (extend) setEnd(at); else { setCur(at); setEnd(null); }
    queueMicrotask(() => box.querySelector<HTMLElement>(`[data-cell="${at.r}:${at.c}"]`)?.focus());
  };
  const picked = () => { const x = range(); return x ? { rows: flat().slice(x.r0, x.r1 + 1), ids: c.cols().slice(x.c0, x.c1 + 1), x } : null; };
  const enter = (r: Row, id: string) => {
    if (id.startsWith("formula.")) { if (!c.readOnly()) props.onFormula(id.slice(8)); return; }
    if (!editable(r.file, id)) { if (id.startsWith("file.")) openNote(r.file.path); return; }
    if (typeof cellValue(r, id) === "boolean") setCells([{ file: r.file, id, value: cellValue(r, id) ? "false" : "true" }]);
    else setEditing(true);
  };
  const onKey = (e: KeyboardEvent, r: number, k: number) => {
    if (editing() || (e.target as HTMLElement).closest(".base-edit-list, input:not([type=checkbox])")) return;
    const rtl = getComputedStyle(box).direction === "rtl";
    const mod = e.ctrlKey || e.metaKey;
    const from = e.shiftKey ? end() ?? { r, c: k } : { r, c: k };
    const far = mod && e.shiftKey;
    const move = (dr: number, dc: number) => go(far && dr ? (dr > 0 ? 1e9 : 0) : from.r + dr, far && dc ? (dc > 0 ? 1e9 : 0) : from.c + dc, e.shiftKey);
    const p = picked();
    const key = e.key.length === 1 ? e.code.replace(/^Key/, "").toLowerCase() : e.key;
    if (key === "ArrowDown") move(1, 0);
    else if (key === "ArrowUp") move(-1, 0);
    else if (key === "ArrowRight") move(0, rtl ? -1 : 1);
    else if (key === "ArrowLeft") move(0, rtl ? 1 : -1);
    else if (key === "PageDown") move(15, 0);
    else if (key === "PageUp") move(-15, 0);
    else if (key === "Home") go(from.r, 0, e.shiftKey);
    else if (key === "End") go(from.r, 1e9, e.shiftKey);
    else if (key === "Tab" && !e.altKey && !mod) {
      const next = r * c.cols().length + k + (e.shiftKey ? -1 : 1);
      if (next < 0 || next >= flat().length * c.cols().length) return;
      go(Math.floor(next / c.cols().length), next % c.cols().length);
    } else if (key === "Enter") enter(flat()[r], c.cols()[k]);
    else if (key === "Escape" && end()) setEnd(null);
    else if (e.code === "Space" && mod) { setCur({ r: 0, c: k }); setEnd({ r: flat().length - 1, c: k }); }
    else if (e.code === "Space" && e.shiftKey) { setCur({ r, c: 0 }); setEnd({ r, c: c.cols().length - 1 }); }
    else if (key === "a" && mod) { let n = 0; const g = w.shown().find((x) => { n += x.rows.length; return r < n; }); const n0 = n - (g?.rows.length ?? 0); setCur({ r: n0, c: 0 }); setEnd({ r: n - 1, c: c.cols().length - 1 }); }
    else if (key === "c" && mod && p) void navigator.clipboard?.writeText(p.rows.map((x) => p.ids.map((id) => cellText(x, id).replace(/[\t\n]+/g, " ")).join("\t")).join("\n"));
    else if (key === "v" && mod && p) {
      void navigator.clipboard?.readText?.().then((s) => {
        const grid = s.replace(/\r?\n$/, "").split(/\r?\n/).map((l) => l.split("\t"));
        const one = grid.length === 1 && grid[0].length === 1;
        const rows = one ? p.rows : flat().slice(p.x.r0, p.x.r0 + grid.length);
        setCells(rows.flatMap((x, i) => (one ? p.ids : c.cols().slice(p.x.c0, p.x.c0 + grid[i].length)).map((id, j) => {
          const v = (one ? grid[0][0] : grid[i][j]).trim();
          return { file: x.file, id, value: v === "" ? undefined : c.type(id) === "list" ? v.split(",").map((y) => y.trim().replace(/^#/, "")).filter(Boolean) : v };
        })));
      }).catch(() => undefined);
    } else if ((key === "Backspace" || key === "Delete") && p) setCells(p.rows.flatMap((x) => p.ids.map((id) => ({ file: x.file, id, value: undefined }))));
    else if (key === "z" && mod) stepHistory(e.shiftKey ? "redo" : "undo");
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const done = (r: number, k: number) => (move?: "down" | "next" | "prev") => { setEditing(false); go(move === "down" ? r + 1 : r, k + (move === "next" ? 1 : move === "prev" ? -1 : 0)); };

  const RowView = (p: { row: Row; r: number }) => (
    <div class="base-tr" role="row" onContextMenu={(e) => { const s = picked(); rowMenu(e, c, s && end() && p.r >= s.x.r0 && p.r <= s.x.r1 ? s.rows : [p.row]); }}>
      <For each={c.cols()}>
        {(id, k) => {
          const value = () => cell(p.row, id);
          const here = () => cur()?.r === p.r && cur()?.c === k();
          const edits = () => here() && editing();
          return (
            <div class="base-td" role="gridcell" classList={{ on: here(), within: within(p.r, k()), edits: edits(), empty: stacked() && isEmpty(value() as Value) }} data-cell={`${p.r}:${k()}`} tabIndex={here() || (!cur() && p.r === 0 && k() === 0) ? 0 : -1}
              onMouseDown={(e) => { if (e.shiftKey && cur()) { e.preventDefault(); setEnd({ r: p.r, c: k() }); } }}
              onClick={(e) => {
                if (e.shiftKey || (e.target as HTMLElement).closest(".base-edit, .base-edit-list")) return;
                const again = here() && !editing();
                setEditing(false);
                go(p.r, k());
                if ((e.target as HTMLElement).closest("a, button")) return;
                if (typeof value() === "boolean" && editable(p.row.file, id)) enter(p.row, id);
                else if (again && editable(p.row.file, id)) setEditing(true);
              }}
              onDblClick={() => { if (editable(p.row.file, id) && typeof value() !== "boolean") setEditing(true); }}
              onKeyDown={(e) => onKey(e, p.r, k())}>
              <Show when={stacked()}><span class="base-td-name">{c.name(id)}</span></Show>
              <Show when={edits()} fallback={<div class="base-td-in" dir="auto"><CellValue value={value()} file={p.row.file} id={id} /></div>}>
                <CellEditor file={p.row.file} id={id} type={c.type(id)} label={`${c.name(id)}: ${p.row.file.basename}`} done={done(p.r, k())} />
              </Show>
            </div>
          );
        }}
      </For>
    </div>
  );
  const Sums = (p: { rows: Row[]; foot?: boolean }) => (
    <div class="base-tr base-sums" role="row">
      <For each={c.cols()}>
        {(id) => {
          const name = () => c.view().summaries[id];
          const v = () => summarize(name(), id, p.rows, c.def(), baseVault().host, c.self());
          return (
            <div class="base-td" role="gridcell" classList={{ empty: stacked() && !name() }}>
              <button class="base-sum" disabled={c.readOnly()} title={name() ? `${c.name(id)}: ${summaryLabel(name())}` : t("base-summarize")} aria-label={name() ? undefined : `${t("base-summarize")}: ${c.name(id)}`} onClick={(e) => summaryMenu(e, c, id)}>
                <Show when={name()} fallback={<span class="base-sum-add"><Calculator aria-hidden="true" /></span>}><span>{summaryLabel(name())}</span> <strong><CellValue value={v()} /></strong></Show>
              </button>
            </div>
          );
        }}
      </For>
    </div>
  );

  const starts = createMemo(() => { let n = 0; return w.shown().map((x) => { const s = n; n += x.rows.length; return s; }); });
  return (
    <div ref={box} class="base-table" classList={{ stacked: stacked(), "one-line": lines(c) === 1 }} role="grid" aria-label={c.view().name} aria-multiselectable="true" style={{ "--cols": sizes().map((s) => `minmax(0, ${s}fr)`).join(" "), "--lines": lines(c) }}>
      <Show when={!stacked()}>
        <div class="base-tr base-th-row" role="row">
          <For each={c.cols()}>
            {(id, k) => (
              <div class="base-th" role="columnheader" aria-sort={c.view().sort[0]?.property === id ? (c.view().sort[0].direction === "DESC" ? "descending" : "ascending") : undefined} onContextMenu={(e) => headMenu(e, c, id)}>
                <button title={c.name(id)} disabled={c.readOnly()} aria-haspopup="menu" onClick={(e) => headMenu(e, c, id)}>
                  <Show when={id.startsWith("formula.")}><SquareFunction aria-hidden="true" /></Show><span dir="auto">{c.name(id)}</span>
                </button>
                <Show when={!c.readOnly() && k() < c.cols().length - 1}><span class="base-resize" aria-hidden="true" onPointerDown={(e) => resize(e, id)} onDblClick={() => c.setIn("columnSize", id, undefined)} /></Show>
              </div>
            )}
          </For>
        </div>
      </Show>
      <Index each={w.shown()}>
        {(x, gi) => (
          <div role="rowgroup" class="base-rowgroup">
            <Show when={c.view().groupBy}><GroupHead c={c} g={x().g} /><Show when={summed() && !w.folded(x().g)}><Sums rows={x().g.rows} /></Show></Show>
            <Index each={x().rows}>{(row, i) => <RowView row={row()} r={starts()[gi] + i} />}</Index>
          </div>
        )}
      </Index>
      <Show when={w.rest()}><More more={w.more} /></Show>
      <Show when={summed() && !c.view().groupBy && c.result().rows.length}><Sums rows={c.result().rows} foot /></Show>
    </div>
  );
}

// ---------- Cards ----------

const ratio = (c: Ctl) => { const n = Number(c.view().opt.imageAspectRatio); return Number.isFinite(n) && n > 0 ? Math.min(3, Math.max(0.2, n)) : c.view().type === "kanban" ? 0.5 : 1; };
export const imageProp = (c: Ctl) => (typeof c.view().opt.image === "string" && c.view().opt.image ? String(c.view().opt.image).replace(/^(?!(file|note|formula)\.)/, "note.") : null);

function Card(props: { c: Ctl; row: Row; drag?: boolean }) {
  const c = props.c;
  const cover = () => (imageProp(c) ? cellValue(props.row, imageProp(c)!) : null);
  const first = () => c.cols()[0];
  const rest = () => c.cols().slice(1);
  return (
    <div class="base-card" role="listitem" classList={{ dragging: moving() === props.row.file.path }} draggable={props.drag} onContextMenu={(e) => rowMenu(e, c, [props.row])}
      onDragStart={(e) => { if (!props.drag) return; setMoving(props.row.file.path); e.dataTransfer?.setData("text/plain", props.row.file.path); if (e.dataTransfer) e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setMoving(null)}
      onClick={(e) => { if (!(e.target as HTMLElement).closest("a, button, input")) openNote(props.row.file.path); }}>
      <Show when={imageProp(c)}><div class="base-cover" style={{ "aspect-ratio": `1 / ${ratio(c)}` }}><Show when={!isEmpty(cover())} fallback={<FileText aria-hidden="true" />}><Picture value={cover()} fit={String(c.view().opt.imageFit ?? "cover").toLowerCase()} /></Show></div></Show>
      <div class="base-card-in">
        <div class="base-card-title"><CellValue value={cell(props.row, first())} file={props.row.file} id={first()} /></div>
        <For each={rest()}>
          {(id) => <Show when={!isEmpty(cellValue(props.row, id)) || cell(props.row, id) instanceof ExprError}><div class="base-card-prop"><span>{c.name(id)}</span><div><CellValue value={cell(props.row, id)} file={props.row.file} id={id} /></div></div></Show>}
        </For>
      </div>
    </div>
  );
}

export function CardsLayout(props: { c: Ctl }) {
  const c = props.c;
  const w = useWindow(c);
  const size = () => Math.min(800, Math.max(80, Number(c.view().opt.cardSize) || 200));
  return (
    <div class="base-cards">
      <Index each={w.shown()}>
        {(x) => (
          <>
            <Show when={c.view().groupBy}><GroupHead c={c} g={x().g} /></Show>
            <Show when={x().rows.length}><div class="base-grid" role="list" style={{ "--card": `${size()}px` }}><Index each={x().rows}>{(row) => <Card c={c} row={row()} />}</Index></div></Show>
          </>
        )}
      </Index>
      <Show when={w.rest()}><More more={w.more} /></Show>
    </div>
  );
}

// ---------- List ----------

export function ListLayout(props: { c: Ctl }) {
  const c = props.c;
  const w = useWindow(c);
  const opt = () => c.view().opt;
  const markers = () => (/number/i.test(String(opt().markers)) ? "numbers" : /none/i.test(String(opt().markers)) ? "none" : "bullets");
  const sep = () => (typeof opt().separator === "string" ? String(opt().separator) : ",");
  const Item = (p: { row: Row }) => {
    const others = () => c.cols().slice(1).filter((id) => !isEmpty(cellValue(p.row, id)));
    return (
      <li onContextMenu={(e) => rowMenu(e, c, [p.row])}>
        <CellValue value={cell(p.row, c.cols()[0])} file={p.row.file} id={c.cols()[0]} />
        <Show when={opt().indentProperties} fallback={<For each={others()}>{(id) => <><span class="muted">{sep()} </span><CellValue value={cell(p.row, id)} file={p.row.file} id={id} /></>}</For>}>
          <ul><For each={others()}>{(id) => <li><span class="muted">{c.name(id)}: </span><CellValue value={cell(p.row, id)} file={p.row.file} id={id} /></li>}</For></ul>
        </Show>
      </li>
    );
  };
  return (
    <div class="base-listing" data-markers={markers()}>
      <Index each={w.shown()}>
        {(x) => (
          <>
            <Show when={c.view().groupBy}><GroupHead c={c} g={x().g} /></Show>
            <Switch>
              <Match when={markers() === "numbers"}><ol><Index each={x().rows}>{(row) => <Item row={row()} />}</Index></ol></Match>
              <Match when={true}><ul><Index each={x().rows}>{(row) => <Item row={row()} />}</Index></ul></Match>
            </Switch>
          </>
        )}
      </Index>
      <Show when={w.rest()}><More more={w.more} /></Show>
    </div>
  );
}

// ---------- Kanban ----------

/** Cards move by changing the property, or by moving the file when grouped by folder. */
function canMove(c: Ctl): boolean { const g = c.view().groupBy?.property; return !!g && (g.startsWith("note.") || g === "file.folder"); }
async function moveCard(c: Ctl, r: Row, to: Group) {
  const g = c.view().groupBy!.property;
  if (g === "file.folder") { if (r.file.folder !== (to.key ?? "")) await moveEntry(r.file.path, to.key ?? ""); return; }
  if (r.file.ext !== "md") { toast(t("base-only-notes"), true); return; }
  setCells([{ file: r.file, id: g, value: to.key === null ? undefined : c.type(g) === "list" ? to.key.split(", ").map((x) => x.replace(/^#/, "")) : to.key }]);
}

export function KanbanLayout(props: { c: Ctl }) {
  const c = props.c;
  const [over, setOver] = createSignal<string | null>(null);
  const [head, setHead] = createSignal<string | null>(null);
  const [limit, setLimit] = createSignal<Record<string, number>>({});
  const size = () => Math.min(600, Math.max(160, Number(c.view().opt.columnWidth ?? c.view().opt.cardSize) || 260));
  const key = (g: Group) => g.key ?? "\0";
  const drop = (g: Group) => {
    setOver(null);
    const moved = head();
    if (moved !== null) {
      setHead(null);
      const order = c.result().groups.map(key).filter((k) => k !== moved);
      order.splice(order.indexOf(key(g)) + (c.result().groups.findIndex((x) => key(x) === moved) < c.result().groups.findIndex((x) => x === g) ? 1 : 0), 0, moved);
      c.setView(["groupOrder"], order.map((k) => (k === "\0" ? null : k)));
      return;
    }
    const row = c.result().rows.find((r) => r.file.path === moving());
    setMoving(null);
    if (row && !g.rows.includes(row)) void moveCard(c, row, g);
  };
  return (
    <Show when={c.view().groupBy} fallback={<div class="empty-state"><p>{t("base-kanban-group")}</p><button class="btn primary" onClick={() => c.setUi("panel", "group")}>{t("base-group")}</button></div>}>
      <div class="base-kanban" style={{ "--card": `${size()}px` }}>
        <Index each={c.result().groups}>
          {(g) => {
            const max = () => limit()[key(g())] ?? 50;
            return (
              <section class="base-col" classList={{ over: over() === key(g()) }} aria-label={groupName(g().key, g().value)}
                onDragOver={(e) => { if (head() === null && (!moving() || !canMove(c))) return; e.preventDefault(); setOver(key(g())); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null); }} onDrop={(e) => { e.preventDefault(); drop(g()); }}>
                <header draggable={!c.readOnly()} onDragStart={(e) => { setHead(key(g())); e.dataTransfer?.setData("text/plain", ""); }} onDragEnd={() => { setHead(null); setOver(null); }}>
                  <strong dir="auto">{groupName(g().key, g().value)}</strong><span class="count">{g().rows.length}</span>
                  <Show when={canMove(c)}><button class="icon-btn sm" title={t("base-new-in", { name: groupName(g().key, g().value) })} aria-label={t("base-new-in", { name: groupName(g().key, g().value) })} onClick={() => void c.newNote({ value: g().key })}><Plus /></button></Show>
                </header>
                <div role="list"><Index each={g().rows.slice(0, max())}>{(row) => <Card c={c} row={row()} drag={canMove(c) && !isMobile()} />}</Index></div>
                <Show when={g().rows.length > max()}><button class="btn sm" onClick={() => setLimit((l) => ({ ...l, [key(g())]: max() + 50 }))}>{t("base-show-more")}</button></Show>
              </section>
            );
          }}
        </Index>
      </div>
    </Show>
  );
}
