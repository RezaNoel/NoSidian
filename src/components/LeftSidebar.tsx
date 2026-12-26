// Left sidebar: section tabs (files, recent, search with tags, starred, calendar).
import { For, Match, Show, Switch, createMemo, createResource, createRoot, createSignal, onCleanup } from "solid-js";
import { ArrowLeft, ArrowRight, ArrowUpDown, Calendar, ChevronRight, Clock, Files, FolderOpen, Hash, ListTree, RotateCcw, Search, Star, Tags } from "lucide-solid";
import { openMenu } from "./ContextMenu";
import { locale, t } from "../i18n";
import { rovingKeydown } from "../a11y/roving";
import { noteTitle } from "../lib/markdown";
import { backend } from "../backend";
import { relativeTime } from "../lib/tree";
import { activePath, indexRev, openNote, tree } from "../state/vault";
import { profile, updateProfile } from "../state/workspace";
import { isMobile, setDrawer } from "../state/ui";
import type { LeftTab, SearchHit, SearchSort, TagCount } from "../state/types";
import { revealLine } from "./Editor";
import { CalendarPanel } from "./Calendar";
import { PropsPanel } from "./PropsPanel";
import { FileTree } from "./FileTree";
import { VaultFooter } from "./VaultFooter";
import { noteItemMenu, recentExtras, tagMenu } from "./itemMenus";
import type { MenuItem } from "./ContextMenu";
import { VaultBanner } from "./Banner";
import { hasTitleBar } from "./TitleBar";
import { hoverRow, leaveRow } from "./HoverPreview";

const TABS: { id: LeftTab; icon: typeof Files; label: () => string }[] = [
  { id: "files", icon: FolderOpen, label: () => t("tab-files") },
  { id: "recent", icon: Clock, label: () => t("tab-recent") },
  { id: "search", icon: Search, label: () => t("tab-search") },
  { id: "starred", icon: Star, label: () => t("tab-starred") },
  { id: "calendar", icon: Calendar, label: () => t("tab-calendar") },
];

/** The four section buttons of the title bar (and of the panel strip without one). */
export type TopTab = "files" | "recent" | "search" | "starred";
export const TOP_TABS: TopTab[] = ["files", "recent", "search", "starred"];
export const TOP_TAB_ICON: Record<TopTab, typeof Files> = { files: FolderOpen, recent: Clock, search: Search, starred: Star };
export const topTabLabel = (id: TopTab) => t(`tab-${id}`);

/** The section buttons in the user's order, with hidden ones left out. */
export function topTabs(all = false): TopTab[] {
  const order = (profile.topTabs ?? []).filter((x): x is TopTab => TOP_TABS.includes(x as TopTab));
  const list = [...order, ...TOP_TABS.filter((x) => !order.includes(x))];
  return all ? list : list.filter((x) => !(profile.topTabsHidden ?? []).includes(x));
}

/** Right-click on the section buttons: show or hide each one, and move the one under the pointer. */
export function topTabsMenu(e: MouseEvent, at?: TopTab) {
  const list = topTabs(true);
  const shown = topTabs();
  const move = (dir: -1 | 1) => () => {
    if (!at) return;
    const xs = [...list]; const i = xs.indexOf(at); const j = i + dir;
    if (j < 0 || j >= xs.length) return;
    [xs[i], xs[j]] = [xs[j], xs[i]];
    updateProfile((p) => { p.topTabs = xs; });
  };
  const items: MenuItem[] = list.map((id) => {
    const Icon = TOP_TAB_ICON[id];
    const on = shown.includes(id);
    return {
      label: topTabLabel(id), icon: <Icon />, checked: on,
      // At least one button stays.
      disabled: on && shown.length === 1,
      run: () => updateProfile((p) => { const h = p.topTabsHidden ?? []; p.topTabsHidden = on ? [...h, id] : h.filter((x) => x !== id); }),
    };
  });
  if (at) {
    const i = list.indexOf(at);
    items.push(
      { label: t("toptabs-move-earlier"), icon: <ArrowLeft class="flip-rtl" />, sep: true, disabled: i <= 0, run: move(-1) },
      { label: t("toptabs-move-later"), icon: <ArrowRight class="flip-rtl" />, disabled: i >= list.length - 1, run: move(1) },
    );
  }
  items.push({ label: t("ribbon-menu-reset"), icon: <RotateCcw />, sep: !at, run: () => updateProfile((p) => { p.topTabs = []; p.topTabsHidden = []; }) });
  openMenu(e, items);
}

/** The sections the panel strip shows: none on the desktop app (they are in the title bar and the ribbon). */
function stripTabs(): LeftTab[] {
  if (hasTitleBar() && !isMobile()) return [];
  // Without a ribbon (phone), the calendar keeps its place in the strip.
  return [...topTabs(), ...(isMobile() || !profile.panels.ribbon ? (["calendar"] as LeftTab[]) : [])];
}

const open = (path: string) => {
  openNote(path);
  if (isMobile()) setDrawer("none");
};

function NoteLink(props: { path: string; meta?: string; snippet?: string; extra?: MenuItem[] }) {
  return (
    <li>
      <button class="list-row" classList={{ active: activePath() === props.path }} onClick={() => open(props.path)} onContextMenu={(e) => noteItemMenu(e, props.path, props.extra)} onMouseMove={(e) => hoverRow(e, props.path)} onMouseLeave={leaveRow}>
        <span class="list-title" dir="auto">{noteTitle(props.path)}</span>
        <Show when={props.meta}><span class="list-meta">{props.meta}</span></Show>
        <Show when={props.snippet}><span class="list-snippet" dir="auto">{props.snippet}</span></Show>
      </button>
    </li>
  );
}

function RecentPanel() {
  const items = createMemo(() => {
    const exists = new Set(tree.notes.map((n) => n.path));
    return profile.recent.filter((r) => exists.has(r.path));
  });
  return (
    <div class="panel">
      <div class="panel-head"><h2 class="section-title">{t("tab-recent")}</h2></div>
      <Show when={items().length} fallback={<p class="empty">{t("links-none")}</p>}>
        <ul class="list"><For each={items()}>{(r) => <NoteLink path={r.path} meta={relativeTime(r.openedAt, locale())} extra={recentExtras(r.path)} />}</For></ul>
      </Show>
    </div>
  );
}

const SEARCH_SORTS: SearchSort[] = ["relevance", "title", "modified"];
const [searchQuery, setSearchQuery] = createSignal("");
const [searchSort, setSearchSort] = createSignal<SearchSort>("relevance");
/** The search panel shows note search or the vault's tags. */
const [searchMode, setSearchMode] = createSignal<"notes" | "tags" | "props">("notes");
// Tag clicks in notes, the dashboard and the graph search the vault for that tag.
if (typeof window !== "undefined") window.addEventListener("nosidian:search", (e) => {
  setSearchQuery((e as CustomEvent<string>).detail);
  setSearchMode("notes");
  updateProfile((p) => { p.panels.left = true; p.leftTab = "search"; });
});

/** Highlight query terms inside a matched line. */
export function Highlighted(props: { text: string; terms: string[] }) {
  const parts = createMemo(() => {
    const terms = props.terms.filter(Boolean).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    if (!terms.length) return [props.text];
    // With one capture group, odd indices are the matches.
    return props.text.split(new RegExp(`(${terms.join("|")})`, "iu"));
  });
  return <For each={parts()}>{(p, i) => (i() % 2 ? <mark>{p}</mark> : <>{p}</>)}</For>;
}

/** Plain words of a query, for highlighting (operators and exclusions dropped). */
export function queryTerms(q: string): string[] {
  const out: string[] = [];
  for (const m of q.matchAll(/"([^"]+)"|(\S+)/g)) {
    const raw = m[1] ?? m[2];
    if (m[2] && (raw.startsWith("-") || raw.startsWith("#") || /^(tag|path):/i.test(raw))) continue;
    out.push(raw.replace(/^title:/i, ""));
  }
  return out;
}

function SearchPanel() {
  const [debounced, setDebounced] = createSignal(searchQuery());
  let timer: ReturnType<typeof setTimeout> | undefined;
  const onInput = (v: string) => {
    setSearchQuery(v);
    clearTimeout(timer);
    timer = setTimeout(() => setDebounced(v), 140);
  };
  onCleanup(() => clearTimeout(timer));
  const [results] = createResource(
    () => ({ q: debounced().trim(), sort: searchSort(), rev: indexRev() }),
    ({ q, sort }) => (q ? backend.search(q, sort, 100) : Promise.resolve([] as SearchHit[])),
    { initialValue: [] },
  );
  const terms = createMemo(() => queryTerms(debounced()));
  const go = (path: string, line?: number) => {
    open(path);
    if (line !== undefined) revealLine(path, line);
  };
  return (
    <div class="panel">
      <div class="panel-head">
        <h2 class="section-title">{t("tab-search")}</h2>
      </div>
      <SearchModeSwitch />
      <Show when={searchMode() === "notes"} fallback={searchMode() === "tags" ? <TagsPanel embedded /> : <PropsPanel />}>
      <div class="panel-pad search-bar">
        <input id="search-input" class="input" type="search" placeholder={t("search-placeholder")} aria-label={t("tab-search")} aria-describedby="search-help"
          value={searchQuery()} onInput={(e) => onInput(e.currentTarget.value)} dir="auto" autofocus />
        <SortButton value={searchSort()} options={SEARCH_SORTS.map((s) => ({ value: s, label: t(`search-sort-${s}`) }))} onChange={setSearchSort} />
      </div>
      <p id="search-help" class="hint panel-pad">{t("search-help")}</p>
      <Show when={debounced().trim()}>
        <p class="sr-only" role="status">{results.loading ? "" : results().length ? t("status-results", { count: results().length }) : t("no-results")}</p>
        <Show when={results().length} fallback={<Show when={!results.loading}><p class="empty">{t("no-results")}</p></Show>}>
          <ul class="list search-results">
            <For each={results()}>
              {(r) => (
                <li class="search-hit">
                  <button class="list-row" classList={{ active: activePath() === r.path }} onClick={() => go(r.path, r.matches[0]?.line)} onContextMenu={(e) => noteItemMenu(e, r.path)}>
                    <span class="list-title" dir="auto"><Highlighted text={r.title} terms={terms()} /></span>
                    <Show when={r.path.includes("/")}><span class="list-meta" dir="auto">{r.path.slice(0, r.path.lastIndexOf("/"))}</span></Show>
                  </button>
                  <Show when={r.matches.length}>
                    <ul class="line-matches">
                      <For each={r.matches.slice(0, 4)}>
                        {(m) => (
                          <li>
                            <button class="line-match" onClick={() => go(r.path, m.line)}>
                              <span class="line-no">{m.line + 1}</span>
                              <span class="list-snippet" dir="auto"><Highlighted text={m.text} terms={terms()} /></span>
                            </button>
                          </li>
                        )}
                      </For>
                    </ul>
                  </Show>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </Show>
      </Show>
    </div>
  );
}

/** Sort order as a small button beside the search field, so the field keeps its width. */
function SortButton<T extends string>(props: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const current = () => props.options.find((o) => o.value === props.value)?.label ?? "";
  return (
    <button class="icon-btn sort-btn" title={`${t("search-sort-label")}: ${current()}`} aria-label={`${t("search-sort-label")}: ${current()}`} aria-haspopup="menu"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        openMenu({ clientX: r.left, clientY: r.bottom + 4 }, props.options.map((o) => ({ label: o.label, mark: o.value === props.value, run: () => props.onChange(o.value) })), { anchorTop: r.top - 4 });
      }}>
      <ArrowUpDown />
    </button>
  );
}

/** Notes or tags, at the top of the search panel. */
function SearchModeSwitch() {
  return (
    <div class="segmented search-mode" role="radiogroup" aria-label={t("tab-search")}>
      <button role="radio" aria-checked={searchMode() === "notes"} title={t("search-mode-notes")} onClick={() => setSearchMode("notes")}><Search /><span class="seg-label">{t("search-mode-notes")}</span></button>
      <button role="radio" aria-checked={searchMode() === "tags"} title={t("tab-tags")} onClick={() => setSearchMode("tags")}><Tags /><span class="seg-label">{t("tab-tags")}</span></button>
      <button role="radio" aria-checked={searchMode() === "props"} title={t("props-title")} onClick={() => setSearchMode("props")}><ListTree /><span class="seg-label">{t("props-title")}</span></button>
    </div>
  );
}

type TagSort = "count" | "name";
const [tagTree, setTagTree] = createRoot(() => createSignal(true));
/** Parents of nested tags that are open. */
const [openTags, setOpenTags] = createRoot(() => createSignal<ReadonlySet<string>>(new Set()));

interface TagNode { tag: string; name: string; count: number; paths: string[]; depth: number; kids: number }
const TAG_PAGE = 40;

/** Tags as a searchable list; each tag opens in place to show its notes, so the list never grows above the notes you are looking at. */
function TagsPanel(props: { embedded?: boolean }) {
  const [open, setOpen] = createSignal<string | null>(null);
  const [q, setQ] = createSignal("");
  const [sort, setSort] = createSignal<TagSort>("count");
  const [all, setAll] = createSignal(false);
  const [tags] = createResource(() => indexRev() + 1, () => backend.tags(), { initialValue: [] as TagCount[] });
  const max = createMemo(() => tags().reduce((m, x) => Math.max(m, x.count), 1));
  const list = createMemo(() => {
    const s = q().trim().replace(/^#/, "").toLowerCase();
    const xs = tags().filter((x) => !s || x.tag.toLowerCase().includes(s));
    return [...xs].sort((a, b) => (sort() === "count" ? b.count - a.count || a.tag.localeCompare(b.tag) : a.tag.localeCompare(b.tag)));
  });
  /** Nested tags under their parents (`#work/calls` in `#work`); a parent counts every note under it once. */
  const rows = createMemo((): TagNode[] => {
    const plain = list().map((x): TagNode => ({ ...x, name: x.tag, depth: 0, kids: 0 }));
    if (!tagTree() || q().trim() || !tags().some((x) => x.tag.includes("/"))) return plain;
    const nodes = new Map<string, TagNode & { all: Set<string>; children: string[] }>();
    const node = (tag: string): TagNode & { all: Set<string>; children: string[] } => {
      const key = tag.toLowerCase();
      let n = nodes.get(key);
      if (n) return n;
      n = { tag, name: tag.split("/").pop()!, count: 0, paths: [], depth: tag.split("/").length - 1, kids: 0, all: new Set(), children: [] };
      nodes.set(key, n);
      const up = tag.includes("/") ? tag.slice(0, tag.lastIndexOf("/")) : "";
      if (up) node(up).children.push(key);
      return n;
    };
    for (const x of tags()) {
      const own = node(x.tag);
      own.paths = x.paths;
      for (let at = x.tag; at; at = at.includes("/") ? at.slice(0, at.lastIndexOf("/")) : "") for (const p of x.paths) node(at).all.add(p);
    }
    for (const n of nodes.values()) { n.count = n.all.size; n.paths = [...n.all]; n.kids = n.children.length; }
    const order = (keys: string[]) => keys.map((k) => nodes.get(k)!).sort((a, b) => (sort() === "count" ? b.count - a.count : 0) || a.name.localeCompare(b.name));
    const out: TagNode[] = [];
    const walk = (keys: string[]) => { for (const n of order(keys)) { out.push(n); if (openTags().has(n.tag)) walk(n.children); } };
    walk([...nodes].filter(([k]) => !k.includes("/")).map(([k]) => k));
    return out;
  });
  const flip = (tag: string) => { const s = new Set(openTags()); if (!s.delete(tag)) s.add(tag); setOpenTags(s); };
  const shown = () => (all() || q().trim() ? rows() : rows().slice(0, TAG_PAGE));
  return (
    <div classList={{ panel: !props.embedded }}>
      <Show when={!props.embedded}><div class="panel-head"><h2 class="section-title">{t("tab-tags")}</h2><span class="muted sm">{tags().length}</span></div></Show>
      <Show when={tags().length} fallback={<p class="empty">{t("no-tags")}</p>}>
        <div class="panel-pad search-bar">
          <input class="input" type="search" dir="auto" placeholder={t("tags-filter")} aria-label={t("tags-filter")} value={q()} onInput={(e) => setQ(e.currentTarget.value)} />
          <button class="icon-btn sort-btn" aria-pressed={tagTree()} title={t("tags-nested")} aria-label={t("tags-nested")} onClick={() => setTagTree(!tagTree())}><ListTree /></button>
          <SortButton value={sort()} options={[{ value: "count" as TagSort, label: t("tags-sort-count") }, { value: "name" as TagSort, label: t("tags-sort-name") }]} onChange={setSort} />
        </div>
        <ul class="tag-list">
          <For each={shown()} fallback={<li class="empty">{t("no-results")}</li>}>
            {(tag) => (
              <li style={{ "--depth": tag.depth }} class="tag-node">
                <Show when={tag.kids}><button class="icon-btn xs tag-kids" aria-expanded={openTags().has(tag.tag)} aria-label={`${t("tags-nested")}: ${tag.tag}`} onClick={() => flip(tag.tag)}><ChevronRight class="tag-caret flip-rtl" aria-hidden="true" /></button></Show>
                <button class="tag-row" aria-expanded={open() === tag.tag} onClick={() => setOpen(open() === tag.tag ? null : tag.tag)} onContextMenu={(e) => tagMenu(e, tag.tag)}>
                  <ChevronRight class="tag-caret flip-rtl" aria-hidden="true" />
                  <Hash aria-hidden="true" />
                  <span class="tag-name" dir="auto" title={tag.tag}>{tag.name}</span>
                  <span class="tag-bar" aria-hidden="true"><span style={{ width: `${Math.max(8, (tag.count / max()) * 100)}%` }} /></span>
                  <span class="count">{tag.count}</span>
                </button>
                <Show when={open() === tag.tag}>
                  <ul class="list tag-notes"><For each={tag.paths}>{(p) => <NoteLink path={p} />}</For></ul>
                </Show>
              </li>
            )}
          </For>
        </ul>
        <Show when={!all() && !q().trim() && rows().length > TAG_PAGE}>
          <button class="btn sm ghost tag-more" onClick={() => setAll(true)}>{t("tags-show-all", { n: rows().length })}</button>
        </Show>
      </Show>
    </div>
  );
}

function StarredPanel() {
  return (
    <div class="panel">
      <div class="panel-head"><h2 class="section-title">{t("tab-starred")}</h2></div>
      <Show when={profile.starred.length} fallback={<p class="empty">{t("no-starred")}</p>}>
        <ul class="list"><For each={profile.starred}>{(p) => <NoteLink path={p} />}</For></ul>
      </Show>
    </div>
  );
}

export function LeftSidebar() {
  return (
    <aside class="sidebar left glass" aria-label={t("shell-left-sidebar-label")}>
      <VaultBanner />
      <Show when={stripTabs().length}>
      <div class="sidebar-tabs" role="tablist" aria-label={t("left-tabs-label")} onKeyDown={rovingKeydown("[role=tab]", "horizontal")}>
        <For each={stripTabs().map((id) => TABS.find((x) => x.id === id)!)}>
          {(tab) => (
            <button
              role="tab"
              id={`ltab-${tab.id}`}
              aria-controls="left-panel"
              aria-selected={profile.leftTab === tab.id}
              tabIndex={profile.leftTab === tab.id ? 0 : -1}
              class="icon-btn"
              title={tab.label()}
              aria-label={tab.label()}
              onClick={() => updateProfile((p) => { p.leftTab = tab.id; })}
              onFocus={() => updateProfile((p) => { p.leftTab = tab.id; })}
              onContextMenu={(e) => topTabsMenu(e, tab.id === "calendar" ? undefined : (tab.id as TopTab))}
            >
              <tab.icon />
            </button>
          )}
        </For>
      </div>
      </Show>
      <div id="left-panel" class="sidebar-body" role="tabpanel" aria-labelledby={`ltab-${profile.leftTab}`}>
        <Switch>
          <Match when={profile.leftTab === "files"}><FileTree /></Match>
          <Match when={profile.leftTab === "recent"}><RecentPanel /></Match>
          <Match when={profile.leftTab === "search"}><SearchPanel /></Match>
          <Match when={profile.leftTab === "tags"}>{(() => { queueMicrotask(() => { setSearchMode("tags"); updateProfile((p) => { p.leftTab = "search"; }); }); return null; })()}</Match>
          <Match when={profile.leftTab === "starred"}><StarredPanel /></Match>
          <Match when={profile.leftTab === "calendar"}><CalendarPanel /></Match>
        </Switch>
      </div>
      <VaultFooter />
    </aside>
  );
}
