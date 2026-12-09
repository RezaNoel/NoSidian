// New table: pick its size on a grid (or type it), then it is inserted at the
// cursor and the first cell is ready for typing.
import { For, Show, createRoot, createSignal } from "solid-js";
import type { EditorView } from "@codemirror/view";
import { t } from "../i18n";
import { tableToLines } from "../lib/tables";
import { Modal } from "./Modal";

const GRID_COLS = 8, GRID_ROWS = 8;

const st = createRoot(() => {
  const [view, setView] = createSignal<EditorView | null>(null);
  return { view, setView };
});

let current: () => EditorView | null = () => null;
/** Set by the editor so the dialog knows which note to put the table in. */
export function bindTableTarget(get: () => EditorView | null): void { current = get; }
export function openTableDialog(): void { st.setView(current()); }

function insertTable(view: EditorView, cols: number, rows: number) {
  const md = tableToLines({ start: 0, end: 0, header: Array(cols).fill(""), align: Array(cols).fill(""), rows: Array.from({ length: rows }, () => Array(cols).fill("")) }).join("\n");
  const at = view.state.selection.main.head;
  const line = view.state.doc.lineAt(at);
  // On its own lines, with a blank line around it so it reads as a table.
  const prevBlank = line.number === 1 || !view.state.doc.line(line.number - 1).text.trim();
  const empty = !line.text.trim();
  const from = empty ? line.from : line.to;
  const pre = empty ? (prevBlank ? "" : "\n") : "\n\n";
  const insert = `${pre}${md}\n\n`;
  view.dispatch({ changes: { from, to: empty ? line.to : line.to, insert }, selection: { anchor: from + insert.length } });
  view.focus();
  // Type straight into the first header cell.
  const tableFrom = from + pre.length;
  requestAnimationFrame(() => {
    const host = [...view.dom.querySelectorAll<HTMLElement>(".cm-lp-table")].find((x) => view.posAtDOM(x) === tableFrom);
    host?.querySelector<HTMLElement>('[data-r="-1"][data-c="0"]')?.focus();
  });
}

export function TableDialog() {
  const [hover, setHover] = createSignal<[number, number]>([3, 3]);
  const [cols, setCols] = createSignal(3);
  const [rows, setRows] = createSignal(3);
  const close = () => st.setView(null);
  const make = (c = cols(), r = rows()) => {
    const v = st.view();
    close();
    // The grid counts the header row too.
    if (v) insertTable(v, Math.max(1, Math.min(30, c)), Math.max(1, Math.min(200, r) - 1));
  };
  return (
    <Show when={st.view()}>
      <Modal title={t("table-new")} onClose={close} class="table-dialog">
        <p class="hint">{t("table-new-hint")}</p>
        <div class="tbl-grid" role="grid" aria-label={t("table-new")} onMouseLeave={() => setHover([cols(), rows()])}>
          <For each={Array.from({ length: GRID_ROWS }, (_, r) => r + 1)}>
            {(r) => (
              <div class="tbl-grid-row" role="row">
                <For each={Array.from({ length: GRID_COLS }, (_, c) => c + 1)}>
                  {(c) => (
                    <button type="button" role="gridcell" class="tbl-grid-cell" classList={{ on: c <= hover()[0] && r <= hover()[1] }}
                      aria-label={t("table-size", { cols: c, rows: r })}
                      onMouseEnter={() => setHover([c, r])} onFocus={() => setHover([c, r])}
                      onClick={() => make(c, r)} />
                  )}
                </For>
              </div>
            )}
          </For>
        </div>
        <p class="tbl-size" aria-live="polite">{t("table-size", { cols: hover()[0], rows: hover()[1] })}</p>
        <div class="tbl-exact">
          <label>{t("table-columns")}<input class="input sm" type="number" min="1" max="30" value={cols()} onInput={(e) => { setCols(Number(e.currentTarget.value) || 1); setHover([cols(), rows()]); }} /></label>
          <label>{t("table-rows")}<input class="input sm" type="number" min="1" max="200" value={rows()} onInput={(e) => { setRows(Number(e.currentTarget.value) || 1); setHover([cols(), rows()]); }} onKeyDown={(e) => e.key === "Enter" && make()} /></label>
        </div>
        <div class="dialog-actions">
          <button class="btn" onClick={close}>{t("action-cancel")}</button>
          <button class="btn primary" onClick={() => make()}>{t("table-insert")}</button>
        </div>
      </Modal>
    </Show>
  );
}
