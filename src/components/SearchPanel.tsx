// The search panel: notes, tags or properties.
import { PathText } from "./PathText";
import { For, Show, createEffect, createMemo, createResource, createSignal, on, onCleanup } from "solid-js";
import { ChevronRight, Clock, Copy, Ellipsis, ListTree, Search, Star, Tags } from "lucide-solid";
import { openMenu } from "./ContextMenu";
import { revealLine } from "./Editor";
import { noteItemMenu } from "./itemMenus";
import { Highlighted, SortButton, openFromPanel, searchMarks } from "./listParts";
import { PropsPanel } from "./PropsPanel";
import { TagsPanel } from "./TagsPanel";
import { t, type MessageKey } from "../i18n";
import { linesAround, type LineHit } from "../lib/query";
import { allMatches, recentSearches, rememberSearch, searchVault, SORTS, type SortBy } from "../state/search";
import { hasStar, toggleStarItem } from "../state/stars";
import type { SearchHit } from "../state/types";
import { showPanel } from "../state/sidePanels";
import { toast } from "../state/ui";
import { activePath, contents, ensureLoaded, indexRev } from "../state/vault";

const [query, setQuery] = createSignal("");
const [sort, setSort] = createSignal<SortBy>("relevance");
const [matchCase, setMatchCase] = createSignal(false);
/** Show the lines around each match too. */
const [context, setContext] = createSignal(false);
/** Only the notes' names, without the lines. */
const [collapsed, setCollapsed] = createSignal(false);
const [mode, setMode] = createSignal<"notes" | "tags" | "props">("notes");
export { setMode as setSearchMode };

// Tag clicks in notes, the dashboard and the graph search the vault for that tag.
if (typeof window !== "undefined") window.addEventListener("nosidian:search", (e) => {
  setQuery((e as CustomEvent<string>).detail);
  setMode("notes");
  showPanel("search");
});

const PAGE = 100;
const SORT_LABEL: Record<SortBy, MessageKey> = {
  relevance: "search-sort-relevance", title: "sort-name-asc", "title-desc": "sort-name-desc",
  modified: "sort-modified-new", "modified-asc": "sort-modified-old", created: "sort-created-new", "created-asc": "sort-created-old",
};
/** What can be put in front of a word, with what it does. */
const OPERATORS: [string, MessageKey][] = [
  ["path:", "search-op-path"], ["file:", "search-op-file"], ["tag:#", "search-op-tag"], ["line:()", "search-op-line"], ["block:()", "search-op-block"],
  ["section:()", "search-op-section"], ["task:", "search-op-task"], ["task-todo:", "search-op-task-todo"], ["task-done:", "search-op-task-done"],
  ["content:", "search-op-content"], ["match-case:", "search-op-case"], ["[]", "search-op-prop"], ["OR", "search-op-or"], ["//", "search-op-regex"],
];

function Hit(props: { hit: SearchHit; q: string; marks: RegExp | null }) {
  const path = props.hit.path;
  const [open, setOpen] = createSignal(!collapsed());
  createEffect(on(collapsed, (c) => setOpen(!c), { defer: true }));
  const [all, setAll] = createSignal<LineHit[] | null>(null);
  const [loaded] = createResource(context, async (c) => { if (c) await ensureLoaded(path); return c; });
  const lines = () => all() ?? props.hit.matches;
  const go = (line?: number) => { rememberSearch(props.q); openFromPanel(path); if (line !== undefined) revealLine(path, line); };
  return (
    <li class="search-hit">
      <div class="search-hit-head">
        <button class="icon-btn xs" disabled={!props.hit.matches.length} aria-expanded={open()} aria-label={t("search-show-lines", { name: props.hit.title })} onClick={() => setOpen(!open())}><ChevronRight class="tag-caret flip-rtl" classList={{ open: open() }} /></button>
        <button class="list-row" classList={{ active: activePath() === path }} onClick={() => go(props.hit.matches[0]?.line)} onContextMenu={(e) => noteItemMenu(e, path)}>
          <span class="list-title" dir="auto"><Highlighted text={props.hit.title} marks={props.marks} /></span>
          <Show when={path.includes("/")}><span class="list-meta" dir="auto"><PathText path={path.slice(0, path.lastIndexOf("/"))} /></span></Show>
        </button>
      </div>
      <Show when={open() && lines().length}>
        <ul class="line-matches">
          <For each={lines()}>
            {(m) => (
              <li>
                <button class="line-match" onClick={() => go(m.line)}>
                  <span class="line-no">{m.line + 1}</span>
                  <Show when={context() && loaded()} fallback={<span class="list-snippet" dir="auto"><Highlighted text={m.text.trim().slice(0, 400)} marks={props.marks} /></span>}>
                    <span class="match-context">
                      <For each={linesAround(contents[path] ?? "", m.line, 1).filter((l) => l.text.trim())}>
                        {(l) => <span classList={{ muted: l.line !== m.line }} dir="auto"><Highlighted text={l.text.slice(0, 600)} marks={l.line === m.line ? props.marks : null} /></span>}
                      </For>
                    </span>
                  </Show>
                </button>
              </li>
            )}
          </For>
          <Show when={!all() && props.hit.matches.length >= 3}>
            <li><button class="link-btn sm more-lines" onClick={() => void allMatches(props.q, path, matchCase()).then((x) => setAll(x.length ? x : props.hit.matches as LineHit[]))}>{t("search-all-lines")}</button></li>
          </Show>
        </ul>
      </Show>
    </li>
  );
}

function NoteSearch() {
  const [asked, setAsked] = createSignal(query());
  const [limit, setLimit] = createSignal(PAGE);
  const [focus, setFocus] = createSignal(false);
  let input!: HTMLInputElement;
  let timer: ReturnType<typeof setTimeout> | undefined;
  createEffect(on(query, (v) => { clearTimeout(timer); setLimit(PAGE); timer = setTimeout(() => setAsked(v), 140); }, { defer: true }));
  onCleanup(() => clearTimeout(timer));
  const q = () => asked().trim();
  const [found] = createResource(
    () => ({ q: q(), sort: sort(), matchCase: matchCase(), limit: limit(), rev: indexRev() }),
    ({ q, ...opts }) => (q ? searchVault(q, { ...opts, limit: opts.limit + 1 }).catch(() => [] as SearchHit[]) : Promise.resolve([] as SearchHit[])),
    { initialValue: [] },
  );
  const results = () => (found.latest ?? []).slice(0, limit());
  const marks = createMemo(() => searchMarks(q()));
  const put = (text: string) => {
    const cur = query().trimEnd();
    const next = `${cur}${cur ? " " : ""}${text}`;
    setQuery(next);
    input.focus();
    // Between the brackets or slashes, or after the colon.
    const at = next.length - (/[)\]/]$/.test(text) ? 1 : 0);
    queueMicrotask(() => input.setSelectionRange(at, at));
  };
  const copyAll = async (withLines: boolean) => {
    const list = await searchVault(q(), { sort: sort(), matchCase: matchCase(), limit: 100_000 });
    const text = list.map((r) => `- [[${r.path.replace(/\.md$/i, "")}|${r.title}]]${withLines ? r.matches.map((m) => `\n  - ${m.text.trim()}`).join("") : ""}`).join("\n");
    navigator.clipboard.writeText(text).then(() => toast(t("copied")), () => toast(t("menu-failed")));
  };
  const more = (e: MouseEvent & { currentTarget: HTMLElement }) => {
    const r = e.currentTarget.getBoundingClientRect();
    const item = { type: "search" as const, query: q() };
    openMenu({ clientX: r.left, clientY: r.bottom + 4 }, [
      { label: t("find-case"), checked: matchCase(), run: () => setMatchCase(!matchCase()) },
      { label: t("search-context"), checked: context(), run: () => setContext(!context()) },
      { label: t("search-collapse"), checked: collapsed(), run: () => setCollapsed(!collapsed()) },
      { label: hasStar(item) ? t("search-unstar") : t("search-star"), icon: <Star />, sep: true, disabled: !q(), run: () => { if (toggleStarItem(item)) toast(t("star-added")); } },
      { label: t("search-copy"), icon: <Copy />, disabled: !results().length, run: () => void copyAll(false) },
      { label: t("search-copy-lines"), icon: <Copy />, disabled: !results().length, run: () => void copyAll(true) },
      ...OPERATORS.map(([op, label], i) => ({ label: `${t(label)}  ${op}`, sep: i === 0, run: () => put(op) })),
    ], { anchorTop: r.top - 4, search: false, compact: true });
  };
  return (
    <>
      <div class="panel-pad search-bar">
        <input ref={input} id="search-input" class="input" type="search" placeholder={t("search-placeholder")} aria-label={t("tab-search")} aria-describedby="search-help"
          value={query()} onInput={(e) => setQuery(e.currentTarget.value)} onFocus={() => setFocus(true)} onBlur={() => { setTimeout(() => setFocus(false), 150); rememberSearch(q()); }}
          onKeyDown={(e) => e.key === "Enter" && rememberSearch(query())} dir="auto" autofocus />
        <SortButton value={sort()} options={SORTS.map((s) => ({ value: s, label: t(SORT_LABEL[s]) }))} onChange={setSort} />
        <button class="icon-btn sort-btn" title={t("search-options")} aria-label={t("search-options")} aria-haspopup="menu" onClick={more}><Ellipsis /></button>
      </div>
      <Show when={q()} fallback={
        <Show when={recentSearches.state.list.length} fallback={<p id="search-help" class="hint panel-pad">{t("search-help")}</p>}>
          <div class="panel-pad search-recent-head"><h3 class="section-title">{t("search-recent")}</h3><button class="link-btn sm" onClick={() => recentSearches.update((s) => { s.list = []; })}>{t("search-recent-clear")}</button></div>
          <ul class="list" classList={{ focused: focus() }}>
            <For each={recentSearches.state.list}>{(x) => <li><button class="list-row inline" onClick={() => setQuery(x)}><Clock aria-hidden="true" /><span class="list-title" dir="auto">{x}</span></button></li>}</For>
          </ul>
        </Show>
      }>
        <p class="search-count panel-pad" role="status">{found.loading && !results().length ? "" : results().length ? t("status-results", { count: `${results().length}${(found.latest?.length ?? 0) > limit() ? "+" : ""}` }) : t("no-results")}</p>
        <ul class="list search-results">
          <For each={results()}>{(r) => <Hit hit={r} q={q()} marks={marks()} />}</For>
        </ul>
        <Show when={(found.latest?.length ?? 0) > limit()}><button class="btn sm ghost tag-more" onClick={() => setLimit(limit() + PAGE * 2)}>{t("search-more")}</button></Show>
      </Show>
    </>
  );
}

const MODES = [
  { id: "notes", icon: Search, label: "search-mode-notes" },
  { id: "tags", icon: Tags, label: "tab-tags" },
  { id: "props", icon: ListTree, label: "props-title" },
] as const;

export function SearchPanel() {
  return (
    <div class="panel">
      <div class="panel-head"><h2 class="section-title">{t("tab-search")}</h2></div>
      <div class="segmented search-mode" role="radiogroup" aria-label={t("tab-search")}>
        <For each={MODES}>
          {(m) => <button role="radio" aria-checked={mode() === m.id} title={t(m.label)} aria-label={t(m.label)} onClick={() => setMode(m.id)}><m.icon /><span class="seg-label">{t(m.label)}</span></button>}
        </For>
      </div>
      <Show when={mode() === "notes"} fallback={mode() === "tags" ? <TagsPanel embedded /> : <PropsPanel />}><NoteSearch /></Show>
    </div>
  );
}
