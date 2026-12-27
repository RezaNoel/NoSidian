// A base: its toolbar, the panel open below it, and the files in the layout
// of the current view. Shown in a tab, embedded in a note, or from a ```base
// block written in a note.
import { For, Match, Show, Switch, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import { Dynamic, render } from "solid-js/web";
import { ArrowUpDown, ChevronDown, ClipboardCopy, FileSpreadsheet, Hash, LayoutGrid, List, ListFilter, Plus, Rows3, Search, Settings2, SlidersHorizontal, SquareKanban, Table2, TriangleAlert, X } from "lucide-solid";
import { toCsv, toMarkdown } from "../../core/bases/query";
import type { ViewType } from "../../core/bases/doc";
import { t } from "../../i18n";
import { noteTitle } from "../../lib/markdown";
import { backend } from "../../backend";
import { fileInfo } from "../../state/bases";
import { loadAllNotes } from "../../state/corpus";
import { askText, toast } from "../../state/ui";
import { contents, ensureLoaded, setContent } from "../../state/vault";
import { openMenu } from "../ContextMenu";
import { CardsLayout, KanbanLayout, ListLayout, TableLayout } from "./layouts";
import { FilterPanel, GroupPanel, PropsPanel, SortPanel, ViewPanel } from "./panels";
import { createCtl, type Panel } from "./ctl";

const ICONS: Record<string, typeof Table2> = { table: Table2, cards: LayoutGrid, list: List, kanban: SquareKanban };
const LAYOUTS: ViewType[] = ["table", "cards", "list", "kanban"];
const PANELS: { id: Panel; icon: typeof Table2 }[] = [
  { id: "sort", icon: ArrowUpDown }, { id: "group", icon: Rows3 }, { id: "filter", icon: ListFilter }, { id: "props", icon: SlidersHorizontal }, { id: "search", icon: Search },
];

export interface BaseProps {
  /** Tells this base apart from others that are open; the path for a file. */
  key: string;
  source: () => string;
  save?: (text: string) => void;
  /** The file `this` stands for. */
  self: string;
  view?: string;
  title: string;
  embedded?: boolean;
}

export function Base(props: BaseProps) {
  const [ready, setReady] = createSignal(false);
  onMount(() => void loadAllNotes().finally(() => setReady(true)));
  return <Show when={ready()} fallback={<p class="empty">{t("loading")}</p>}><Loaded {...props} /></Show>;
}

function Loaded(props: BaseProps) {
  const c = createCtl({ key: props.key, source: () => props.source(), save: props.save, self: createMemo(() => fileInfo(props.self)), view: props.view });
  const [formula, setFormula] = createSignal<string | null>(null);
  let searchBox: HTMLInputElement | undefined;
  const cols = () => c.cols().map((id) => ({ id, name: c.name(id) }));

  const addView = (type: ViewType) => {
    const names = new Set(c.def().views.map((v) => v.name));
    const base = t(`base-layout-${type}`);
    let name = base;
    for (let i = 2; names.has(name); i++) name = `${base} ${i}`;
    c.edit((d) => { d.setIn(["views", c.def().views.length], d.createNode({ type, name, order: c.view().order.length ? (d.getIn(["views", c.index(), "order"], true) as { toJSON?: () => unknown })?.toJSON?.() ?? ["file.name"] : ["file.name"] })); });
    c.setUi({ index: c.def().views.length - 1, panel: "view" });
  };
  const layoutMenu = (at: { clientX: number; clientY: number }) => openMenu(at, LAYOUTS.map((l) => ({ label: t(`base-layout-${l}`), icon: <Dynamic component={ICONS[l]} />, run: () => addView(l) })));
  const under = (e: MouseEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); return { clientX: r.left, clientY: r.bottom + 4 }; };
  const viewMenu = (e: MouseEvent) => {
    const at = under(e);
    openMenu(at, [
      ...c.def().views.map((v, i) => ({ label: v.name, mark: i === c.index(), run: () => c.setIndex(i) })),
      ...(c.readOnly() ? [] : [
        { label: t("base-add-view"), icon: <Plus />, sep: true, run: () => queueMicrotask(() => layoutMenu(at)) },
        { label: t("base-view-settings"), icon: <Settings2 />, run: () => c.setUi("panel", "view") },
      ]),
    ]);
  };
  const setLimit = async () => {
    const v = await askText(t("base-limit"), c.view().limit ? String(c.view().limit) : "", t("action-done"));
    if (v === null) return;
    const n = Math.floor(Number(v));
    c.setView(["limit"], n > 0 ? n : undefined);
  };
  const resultMenu = (e: MouseEvent) => openMenu(under(e), [
    ...(c.readOnly() ? [] : [{ label: c.view().limit ? t("base-limit-set", { count: c.view().limit! }) : t("base-limit"), icon: <Hash />, run: () => void setLimit() }]),
    { label: t("base-copy"), icon: <ClipboardCopy />, run: () => void navigator.clipboard?.writeText(toMarkdown(cols(), c.result().rows)).then(() => toast(t("copied"))) },
    { label: t("base-export-csv"), icon: <FileSpreadsheet />, run: () => void backend.saveText(`${props.title} - ${c.view().name}.csv`, `\ufeff${toCsv(cols(), c.result().rows)}`, "csv").then((ok) => { if (ok) toast(t("export-done")); }) },
  ]);

  onMount(() => {
    if (props.embedded) return;
    const add = () => layoutMenu({ clientX: window.innerWidth / 2 - 100, clientY: 160 });
    window.addEventListener("nosidian:base-add-view", add);
    onCleanup(() => window.removeEventListener("nosidian:base-add-view", add));
  });

  const count = (p: Panel) => (p === "sort" ? c.view().sort.length : p === "group" ? Number(!!c.view().groupBy) : p === "filter" ? Number(!!c.def().filters) + Number(!!c.view().filters) : p === "search" ? Number(!!c.ui.search) : 0);
  const panels = () => PANELS.filter((p) => p.id === "search" || !c.readOnly());

  return (
    <div class="base" classList={{ embedded: props.embedded }} data-layout={c.view().type}>
      <div class="base-bar" role="toolbar" aria-label={t("module-bases")}>
        <button class="btn sm base-view-btn" aria-haspopup="menu" onClick={viewMenu} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); if (!c.readOnly()) c.toggle("view"); }}>
          <Dynamic component={ICONS[c.view().type] ?? Table2} aria-hidden="true" /><span dir="auto">{c.view().name}</span><ChevronDown aria-hidden="true" />
        </button>
        <button class="btn sm base-count" aria-haspopup="menu" aria-live="polite" onClick={resultMenu}>{t("base-results", { count: c.result().rows.length })}</button>
        <span class="base-gap" />
        <For each={panels()}>
          {(p) => (
            <button class="btn sm base-tool" classList={{ used: count(p.id) > 0 }} aria-expanded={c.ui.panel === p.id} title={t(`base-${p.id as "sort"}`)} aria-label={t(`base-${p.id as "sort"}`)} onClick={() => { c.toggle(p.id); if (p.id === "search") queueMicrotask(() => searchBox?.focus()); }}>
              <p.icon aria-hidden="true" /><span>{t(`base-${p.id as "sort"}`)}</span>
            </button>
          )}
        </For>
        <Show when={props.save}><button class="btn sm primary base-tool" title={t("action-new-note")} aria-label={t("action-new-note")} onClick={() => void c.newNote()}><Plus aria-hidden="true" /><span>{t("base-new-item")}</span></button></Show>
      </div>
      <Show when={c.error()}>{(e) => <p class="base-err block" role="alert"><TriangleAlert aria-hidden="true" /><span>{t("base-bad-yaml")}</span><code dir="ltr">{e()}</code></p>}</Show>
      <Show when={c.ui.panel === "search"}>
        <div class="base-panel search">
          <input ref={searchBox} class="input sm" type="search" dir="auto" placeholder={t("base-search-hint")} aria-label={t("base-search")} value={c.ui.search} onInput={(e) => c.setUi("search", e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Escape") c.setUi({ search: "", panel: null }); }} />
        </div>
      </Show>
      <Show when={!c.readOnly() && c.ui.panel && c.ui.panel !== "search"}>
        <section class="base-panel" aria-label={t(c.ui.panel === "view" ? "base-view-settings" : `base-${c.ui.panel as "sort"}`)} onKeyDown={(e) => { if (e.key === "Escape" && !e.defaultPrevented) { e.stopPropagation(); c.setUi("panel", null); } }}>
          <div class="base-panel-head">
            <h2>{t(c.ui.panel === "view" ? "base-view-settings" : `base-${c.ui.panel as "sort"}`)}</h2>
            <button class="icon-btn sm" title={t("action-close")} aria-label={t("action-close")} onClick={() => c.setUi("panel", null)}><X /></button>
          </div>
          <Switch>
            <Match when={c.ui.panel === "sort"}><SortPanel c={c} /></Match>
            <Match when={c.ui.panel === "group"}><GroupPanel c={c} /></Match>
            <Match when={c.ui.panel === "filter"}><FilterPanel c={c} /></Match>
            <Match when={c.ui.panel === "props"}><PropsPanel c={c} formula={formula()} setFormula={setFormula} /></Match>
            <Match when={c.ui.panel === "view"}><ViewPanel c={c} /></Match>
          </Switch>
        </section>
      </Show>
      <Show when={!ICONS[c.view().type]}><p class="base-note muted">{t("base-unknown-layout", { type: c.view().type })}</p></Show>
      <Show when={c.result().error && c.ui.panel !== "filter"}><button class="base-err block" onClick={() => c.setUi("panel", "filter")}><TriangleAlert aria-hidden="true" /><span>{t("base-filter-failed")}</span></button></Show>
      <div class="base-body">
        <Show when={c.result().rows.length || c.view().type === "kanban"} fallback={<p class="empty">{t(c.ui.search ? "no-results" : "base-empty")}</p>}>
          <Switch fallback={<TableLayout c={c} onFormula={(n) => { c.setUi("panel", "props"); setFormula(n); }} />}>
            <Match when={c.view().type === "cards"}><CardsLayout c={c} /></Match>
            <Match when={c.view().type === "list"}><ListLayout c={c} /></Match>
            <Match when={c.view().type === "kanban"}><KanbanLayout c={c} /></Match>
          </Switch>
        </Show>
      </div>
    </div>
  );
}

/** A `.base` file in a tab. */
export default function BaseFile(props: { path: string }) {
  void ensureLoaded(props.path);
  return (
    <Show when={contents[props.path] !== undefined} fallback={<p class="empty">{t("loading")}</p>}>
      <div class="base-page"><Base key={props.path} source={() => contents[props.path] ?? ""} save={(v) => setContent(props.path, v)} self={props.path} title={noteTitle(props.path)} /></div>
    </Show>
  );
}

/** Put a base in an element of a note; returns what takes it out again. */
export function mountBase(el: HTMLElement, props: BaseProps): () => void {
  el.addEventListener("click", stop);
  return render(() => <Base {...props} />, el);
}
/** The note around it must not take clicks on the base's own links and boxes. */
const stop = (e: Event) => e.stopPropagation();

/** Mount `![[File.base#View]]`. */
export async function mountBaseFile(el: HTMLElement, path: string, view: string | undefined, note: string, editable: boolean): Promise<() => void> {
  await ensureLoaded(path);
  return mountBase(el, { key: `${note}\n${path}#${view ?? ""}`, source: () => contents[path] ?? "", save: editable ? (v) => setContent(path, v) : undefined, self: note, view, title: noteTitle(path), embedded: true });
}

/** Mount the nth ```base block of a note; changes are written back to the block. */
export function mountBaseBlock(el: HTMLElement, note: string, nth: number, text: string, editable: boolean): () => void {
  const RE = /^([ \t]*)(`{3,}|~{3,})[ \t]*base[ \t]*\r?\n([\s\S]*?)^[ \t]*\2[ \t]*$/gm;
  const save = (v: string) => {
    let n = 0;
    const src = contents[note] ?? "";
    setContent(note, src.replace(RE, (all, pad: string, fence: string) => (n++ === nth ? `${pad}${fence}base\n${v.replace(/\n*$/, "\n")}${pad}${fence}` : all)));
  };
  return mountBase(el, { key: `${note}\n\`${nth}`, source: () => text, save: editable ? save : undefined, self: note, title: noteTitle(note), embedded: true });
}
