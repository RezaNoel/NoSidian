// Tables in the live preview: a GFM table shows as a real table whose cells
// are typed into directly. Tab and Shift+Tab move between cells, Enter goes
// down a row; right-click a cell for rows and columns. The Markdown is written
// back when the table loses focus. Put the cursor in the table's text (or use
// "Edit as text") to see the raw Markdown.
import { syntaxTree } from "@codemirror/language";
import { RangeSetBuilder, StateField, type EditorState, type Extension } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import { t } from "../i18n";
import { findTables, moveCol, moveRow, sortRows, tableToLines, type MdTable } from "../lib/tables";
import { openMenu } from "./ContextMenu";

const unescape = (s: string) => s.replace(/\\\|/g, "|");

/** Parse the Markdown of one table (its lines only). */
function parse(text: string): MdTable | null {
  return findTables(text)[0] ?? null;
}

class TableWidget extends WidgetType {
  constructor(readonly text: string) { super(); }
  eq(o: TableWidget) { return o.text === this.text; }
  get estimatedHeight() { return this.text.split("\n").length * 34; }

  toDOM(view: EditorView) {
    const wrap = document.createElement("div");
    wrap.className = "cm-lp-table";
    wrap.setAttribute("dir", "auto");
    const model = parse(this.text);
    if (!model) { wrap.textContent = this.text; return wrap; }
    let dirty = false;
    const cols = () => Math.max(model.header.length, ...model.rows.map((r) => r.length), 1);

    const where = () => {
      let from: number;
      try { from = view.posAtDOM(wrap); } catch { return { from: -1, to: -1 }; }
      const line = view.state.doc.lineAt(from);
      return { from: line.from, to: Math.min(view.state.doc.length, line.from + this.text.length) };
    };
    const commit = (next: MdTable = model) => {
      // Already taken off the page (the note changed or the table turned to text).
      if (!wrap.isConnected) return;
      const { from, to } = where();
      if (from < 0) return;
      if (view.state.sliceDoc(from, to) !== this.text) return; // the note changed underneath
      const md = tableToLines(next).join("\n");
      if (md !== this.text) view.dispatch({ changes: { from, to, insert: md }, userEvent: "input.table" });
      dirty = false;
    };
    const read = () => {
      wrap.querySelectorAll<HTMLElement>("[data-r]").forEach((c) => {
        const r = Number(c.dataset.r), k = Number(c.dataset.c);
        const v = (c.textContent ?? "").replace(/\n/g, " ").replace(/(?<!\\)\|/g, "\\|");
        if (r < 0) model.header[k] = v; else (model.rows[r] ??= [])[k] = v;
      });
    };
    const place = (el: HTMLElement) => {
      el.focus();
      const sel = window.getSelection();
      sel?.selectAllChildren(el);
      sel?.collapseToEnd();
    };
    /** Focus a cell: right away in this table, or after it is drawn again when the Markdown changed. */
    const focusCell = (r: number, k: number, redrawnAt?: number) => {
      if (redrawnAt === undefined) {
        const el = wrap.querySelector<HTMLElement>(`[data-r="${r}"][data-c="${k}"]`);
        if (el) return place(el);
      }
      const at = redrawnAt ?? where().from;
      requestAnimationFrame(() => {
        const host = [...view.dom.querySelectorAll<HTMLElement>(".cm-lp-table")].find((x) => view.posAtDOM(x) === at) ?? wrap;
        const el = host.querySelector<HTMLElement>(`[data-r="${r}"][data-c="${k}"]`);
        if (el) place(el);
      });
    };
    const edit = (fn: (m: MdTable) => void, focus?: [number, number]) => {
      const at = where().from;
      read();
      fn(model);
      commit();
      if (focus) focusCell(focus[0], focus[1], at);
    };

    const table = document.createElement("table");
    const cellOf = (r: number, k: number, text: string, tag: "th" | "td") => {
      const td = document.createElement(tag);
      const a = model.align[k];
      if (a) td.style.textAlign = a;
      const div = document.createElement("div");
      div.className = "cm-lp-cell";
      div.contentEditable = "true";
      div.spellcheck = false;
      div.dataset.r = String(r);
      div.dataset.c = String(k);
      div.textContent = unescape(text);
      div.setAttribute("aria-label", r < 0 ? t("table-header-cell", { col: k + 1 }) : t("table-cell", { row: r + 1, col: k + 1 }));
      td.append(div);
      return td;
    };
    const thead = table.createTHead().insertRow();
    for (let k = 0; k < cols(); k++) thead.append(cellOf(-1, k, model.header[k] ?? "", "th"));
    const body = table.createTBody();
    model.rows.forEach((row, r) => {
      const tr = body.insertRow();
      for (let k = 0; k < cols(); k++) tr.append(cellOf(r, k, row[k] ?? "", "td"));
    });
    // Grips to drag a row (at its start) or a column (above its header) to another place.
    const grip = (kind: "row" | "col", from: number, host: HTMLElement) => {
      const g = document.createElement("span");
      g.className = `cm-lp-grip ${kind}`;
      g.contentEditable = "false";
      g.title = t(kind === "row" ? "table-drag-row" : "table-drag-col");
      g.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        g.setPointerCapture(e.pointerId);
        let to = from;
        const heads = [...thead.cells], lines = [...body.rows];
        const boxes = (kind === "row" ? lines : heads).map((x) => x.getBoundingClientRect());
        const clear = () => table.querySelectorAll(".cm-lp-drop").forEach((x) => x.classList.remove("cm-lp-drop", "after"));
        const move = (ev: PointerEvent) => {
          to = boxes.findIndex((b) => (kind === "row" ? ev.clientY >= b.top && ev.clientY <= b.bottom : ev.clientX >= b.left && ev.clientX <= b.right));
          clear();
          if (to < 0 || to === from) return;
          const cells = kind === "row" ? [...lines[to].cells] : [heads[to], ...lines.map((x) => x.cells[to])];
          for (const c of cells) c?.classList.add("cm-lp-drop", ...(to > from ? ["after"] : []));
        };
        const end = () => {
          g.removeEventListener("pointermove", move);
          clear();
          if (to >= 0 && to !== from) edit((m) => (kind === "row" ? moveRow : moveCol)(m, from, to));
        };
        g.addEventListener("pointermove", move);
        g.addEventListener("pointerup", end, { once: true });
        g.addEventListener("pointercancel", () => { to = -1; end(); }, { once: true });
      });
      host.append(g);
    };
    [...thead.cells].forEach((c, k) => grip("col", k, c));
    [...body.rows].forEach((row, r) => { if (row.cells[0]) grip("row", r, row.cells[0]); });
    const scroll = document.createElement("div");
    scroll.className = "cm-lp-table-scroll";
    scroll.append(table);
    wrap.append(scroll);

    const bar = document.createElement("div");
    bar.className = "cm-lp-table-bar";
    const btn = (label: string, run: () => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn xs";
      b.textContent = label;
      b.addEventListener("mousedown", (e) => e.preventDefault());
      b.addEventListener("click", run);
      bar.append(b);
    };
    btn(`+ ${t("table-row")}`, () => edit((m) => { m.rows.push(Array(cols()).fill("")); }, [model.rows.length, 0]));
    btn(`+ ${t("table-column")}`, () => edit((m) => { m.header.push(""); m.align.push(""); m.rows.forEach((r) => r.push("")); }, [-1, cols()]));
    btn(t("table-edit-text"), () => { const { from } = where(); read(); commit(); view.dispatch({ selection: { anchor: from } }); view.focus(); });
    wrap.append(bar);

    wrap.addEventListener("input", () => { dirty = true; });
    wrap.addEventListener("focusout", (e) => {
      if (wrap.contains(e.relatedTarget as Node)) return;
      // Focus can leave while the editor redraws; write back once it is done.
      if (dirty) setTimeout(() => { if (dirty) { read(); commit(); } });
    });
    wrap.addEventListener("keydown", (e) => {
      const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-r]");
      if (!cell) return;
      e.stopPropagation();
      const r = Number(cell.dataset.r), k = Number(cell.dataset.c);
      const last = model.rows.length - 1;
      if (e.key === "Tab") {
        e.preventDefault();
        let nr = r, nk = k + (e.shiftKey ? -1 : 1);
        if (nk >= cols()) { nk = 0; nr++; }
        if (nk < 0) { nk = cols() - 1; nr--; }
        if (nr > last) { edit((m) => { m.rows.push(Array(cols()).fill("")); }, [nr, nk]); return; }
        if (nr < -1) return;
        focusCell(nr, nk);
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (r >= last) edit((m) => { m.rows.splice(r + 1, 0, Array(cols()).fill("")); }, [r + 1, k]);
        else focusCell(r + 1, k);
      } else if (e.key === "Escape") {
        e.preventDefault();
        const before = where();
        const len = view.state.doc.length;
        if (dirty) { read(); commit(); }
        const to = before.to + (view.state.doc.length - len);
        view.dispatch({ selection: { anchor: Math.min(view.state.doc.length, to + 1) } });
        view.focus();
      } else if (e.key === "ArrowUp" && r > -1) { e.preventDefault(); focusCell(r - 1, k); }
      else if (e.key === "ArrowDown" && r < last) { e.preventDefault(); focusCell(r + 1, k); }
    });
    wrap.addEventListener("contextmenu", (e) => {
      const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-r]");
      if (!cell) return;
      const r = Number(cell.dataset.r), k = Number(cell.dataset.c);
      const align = (a: MdTable["align"][number]) => edit((m) => { m.align[k] = a; });
      openMenu(e, [
        { label: t("table-row-above"), disabled: r < 0, run: () => edit((m) => { m.rows.splice(r, 0, Array(cols()).fill("")); }, [r, k]) },
        { label: t("table-row-below"), run: () => edit((m) => { m.rows.splice(r + 1, 0, Array(cols()).fill("")); }, [r + 1, k]) },
        { label: t("table-row-copy"), disabled: r < 0, run: () => edit((m) => { m.rows.splice(r + 1, 0, [...m.rows[r]]); }, [r + 1, k]) },
        { label: t("table-row-up"), disabled: r < 1, run: () => edit((m) => moveRow(m, r, r - 1), [r - 1, k]) },
        { label: t("table-row-down"), disabled: r < 0 || r >= model.rows.length - 1, run: () => edit((m) => moveRow(m, r, r + 1), [r + 1, k]) },
        { label: t("table-row-delete"), danger: true, disabled: r < 0, run: () => edit((m) => { m.rows.splice(r, 1); }) },
        { label: t("table-col-left"), sep: true, run: () => edit((m) => { m.header.splice(k, 0, ""); m.align.splice(k, 0, ""); m.rows.forEach((row) => row.splice(k, 0, "")); }, [r, k]) },
        { label: t("table-col-right"), run: () => edit((m) => { m.header.splice(k + 1, 0, ""); m.align.splice(k + 1, 0, ""); m.rows.forEach((row) => row.splice(k + 1, 0, "")); }, [r, k + 1]) },
        { label: t("table-col-copy"), run: () => edit((m) => { m.header.splice(k + 1, 0, m.header[k] ?? ""); m.align.splice(k + 1, 0, m.align[k] ?? ""); m.rows.forEach((row) => row.splice(k + 1, 0, row[k] ?? "")); }, [r, k + 1]) },
        { label: t("table-col-back"), disabled: k < 1, run: () => edit((m) => moveCol(m, k, k - 1), [r, k - 1]) },
        { label: t("table-col-forth"), disabled: k >= cols() - 1, run: () => edit((m) => moveCol(m, k, k + 1), [r, k + 1]) },
        { label: t("table-col-delete"), danger: true, disabled: cols() < 2, run: () => edit((m) => { m.header.splice(k, 1); m.align.splice(k, 1); m.rows.forEach((row) => row.splice(k, 1)); }) },
        { label: t("table-sort-asc"), sep: true, run: () => edit((m) => sortRows(m, k, 1)) },
        { label: t("table-sort-desc"), run: () => edit((m) => sortRows(m, k, -1)) },
        { label: t("table-align-left"), sep: true, mark: !model.align[k] || model.align[k] === "left", run: () => align("") },
        { label: t("table-align-center"), mark: model.align[k] === "center", run: () => align("center") },
        { label: t("table-align-right"), mark: model.align[k] === "right", run: () => align("right") },
        { label: t("table-delete"), sep: true, danger: true, run: () => { const { from, to } = where(); view.dispatch({ changes: { from, to: Math.min(view.state.doc.length, to + 1), insert: "" } }); } },
      ]);
    });
    return wrap;
  }
  ignoreEvent() { return true; }
}

function build(state: EditorState): DecorationSet {
  const b = new RangeSetBuilder<Decoration>();
  const sel = state.selection.ranges;
  syntaxTree(state).iterate({
    enter: (node) => {
      if (node.name !== "Table") return;
      const from = state.doc.lineAt(node.from).from;
      const to = state.doc.lineAt(node.to).to;
      // Being edited as text: leave it raw.
      if (sel.some((r) => r.to >= from && r.from <= to)) return false;
      const text = state.sliceDoc(from, to);
      // Tables inside quotes or lists stay as text.
      if (/^\s*[>*+-]\s/.test(text)) return false;
      b.add(from, to, Decoration.replace({ widget: new TableWidget(text), block: true }));
      return false;
    },
  });
  return b.finish();
}

/** The table widgets, as a state field (block widgets cannot come from a view plugin). */
export const liveTables: Extension = StateField.define<DecorationSet>({
  create: build,
  update(deco, tr) {
    if (tr.docChanged || tr.selection || syntaxTree(tr.startState) !== syntaxTree(tr.state)) return build(tr.state);
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});
