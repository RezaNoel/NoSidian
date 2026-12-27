// The panels both sidebars can show, and the row of buttons that picks one.
import { For, Show, createMemo, createSignal, lazy, Suspense, type JSX } from "solid-js";
import { ArrowLeft, ArrowRight, Brain, Calendar, Clock, FileText, FolderOpen, History, Link2, ListTree, PanelLeft, PanelRight, RotateCcw, Search, Star, Superscript, Timer, Waypoints, X } from "lucide-solid";
import { t, type MessageKey } from "../i18n";
import { pluginPanes } from "../obsidian/hooks";
import { PluginIcon, PluginPaneView } from "./PluginPane";
import { rovingKeydown } from "../a11y/roving";
import { noteTitle } from "../lib/markdown";
import { lastNote } from "../state/panes";
import { canMovePanels, dropSideNote, movePanel, panelNote, panelsOn, showPanel, shownPanel, type SideName } from "../state/sidePanels";
import type { PanelId } from "../state/types";
import { isAppView } from "../state/views";
import { activePath, openNote } from "../state/vault";
import { profile, updateProfile } from "../state/workspace";
import { openMenu, type MenuItem } from "./ContextMenu";

const FileTree = lazy(() => import("./FileTree").then((m) => ({ default: m.FileTree })));
const RecentPanel = lazy(() => import("./RecentPanel").then((m) => ({ default: m.RecentPanel })));
const SearchPanel = lazy(() => import("./SearchPanel").then((m) => ({ default: m.SearchPanel })));
const StarredPanel = lazy(() => import("./StarredPanel").then((m) => ({ default: m.StarredPanel })));
const CalendarPanel = lazy(() => import("./Calendar").then((m) => ({ default: m.CalendarPanel })));
const LinksPanel = lazy(() => import("./LinksPanel").then((m) => ({ default: m.LinksPanel })));
const OutlinePanel = lazy(() => import("./OutlinePanel").then((m) => ({ default: m.OutlinePanel })));
const FootnotesPanel = lazy(() => import("./OutlinePanel").then((m) => ({ default: m.FootnotesPanel })));
const HistoryPanel = lazy(() => import("./HistoryPanel").then((m) => ({ default: m.HistoryPanel })));
const SrsPanel = lazy(() => import("./flashcards/SrsPanel").then((m) => ({ default: m.SrsPanel })));
const FocusPanel = lazy(() => import("./focus/FocusPanel").then((m) => ({ default: m.FocusPanel })));
const GraphView = lazy(() => import("./graph/GraphView"));
const SideNote = lazy(() => import("./NoteView").then((m) => ({ default: m.SideNote })));

type Icon = typeof Calendar;
interface PanelDef { icon: Icon; label: MessageKey; view: (path: string) => JSX.Element; /** Needs an open note, and gets the panel's frame and title from here. */ ofNote?: boolean; pages?: boolean }
const PANELS: Record<string, PanelDef> = {
  files: { icon: FolderOpen, label: "tab-files", view: () => <FileTree /> },
  recent: { icon: Clock, label: "tab-recent", view: () => <RecentPanel /> },
  search: { icon: Search, label: "tab-search", view: () => <SearchPanel /> },
  starred: { icon: Star, label: "tab-starred", view: () => <StarredPanel /> },
  calendar: { icon: Calendar, label: "tab-calendar", view: () => <CalendarPanel /> },
  links: { icon: Link2, label: "tab-links", ofNote: true, pages: true, view: (p) => <LinksPanel path={p} /> },
  outline: { icon: ListTree, label: "tab-outline", ofNote: true, pages: true, view: (p) => <OutlinePanel path={p} /> },
  footnotes: { icon: Superscript, label: "tab-footnotes", ofNote: true, pages: true, view: (p) => <FootnotesPanel path={p} /> },
  focus: { icon: Timer, label: "tab-focus", ofNote: true, pages: true, view: () => <FocusPanel /> },
  history: { icon: History, label: "tab-history", ofNote: true, view: (p) => <HistoryPanel path={p} /> },
  graph: { icon: Waypoints, label: "graph-local", ofNote: true, view: (p) => <GraphView path={p} /> },
  srs: { icon: Brain, label: "tab-srs", ofNote: true, pages: true, view: (p) => <SrsPanel path={p} /> },
};

const paneType = (id: string) => (id.startsWith("view:") ? id.slice(5) : null);
export const panelIcon = (id: PanelId): Icon => { const v = paneType(id); return v !== null ? ((() => <PluginIcon type={v} />) as unknown as Icon) : PANELS[id]?.icon ?? FileText; };
export const panelLabel = (id: PanelId): string => { const n = panelNote(id), v = paneType(id); if (v !== null) return pluginPanes().find((x) => x.type === v)?.title() ?? v; return n !== null ? noteTitle(n) : t(PANELS[id].label); };

/** What Obsidian calls the panes that both apps have; its CSS names them this way. */
const OB_TYPES: Record<string, string> = { files: "file-explorer", recent: "recent-files", starred: "bookmarks", links: "backlink", graph: "localgraph" };
const panelType = (id: PanelId): string => (panelNote(id) !== null ? "markdown" : paneType(id) ?? OB_TYPES[id] ?? id);

/** A panel's content. */
export function PanelBody(props: { id: PanelId }) {
  if (paneType(props.id) !== null) return <PanelInside id={props.id} />;
  return <div class="workspace-leaf mod-active"><div class="workspace-leaf-content" data-type={panelType(props.id)}><PanelInside id={props.id} /></div></div>;
}
function PanelInside(props: { id: PanelId }) {
  const id = props.id, note = panelNote(id);
  if (note !== null) return <Suspense><SideNote path={note} /></Suspense>;
  const type = paneType(id);
  if (type !== null) return <PluginPaneView type={type} />;
  const def = PANELS[id];
  if (!def) return null;
  // A pane that follows a note has the focus: the panels stay with that note too.
  const path = () => (activePath()?.startsWith(id === "graph" ? "app:" : "app:linked-") ? lastNote() : activePath());
  if (!def.ofNote) return <Suspense>{def.view("")}</Suspense>;
  return (
    <div class="panel">
      <div class="panel-head"><h2 class="section-title">{panelLabel(id)}</h2></div>
      <Suspense>
        <Show when={path() && (def.pages || !isAppView(path()!)) ? path() : null} keyed fallback={<p class="empty">{path() ? t("panel-coming-soon") : t("empty-title")}</p>}>{(path) => def.view(path)}</Show>
      </Suspense>
    </div>
  );
}

const [dragged, setDragged] = createSignal<PanelId | null>(null);
const [over, setOver] = createSignal<string | null>(null);

/** Right-click on a panel's button: hide or show buttons, move this one, or send it to the other sidebar. */
export function panelMenu(e: MouseEvent, side: SideName, at?: PanelId): void {
  const list = panelsOn(side);
  const hidden = () => (side === "left" ? profile.topTabsHidden : profile.rightTabsHidden) ?? [];
  const setHidden = (xs: string[]) => updateProfile((p) => { if (side === "left") p.topTabsHidden = xs; else p.rightTabsHidden = xs; });
  const shown = list.filter((x) => !hidden().includes(x));
  const items: MenuItem[] = list.map((id) => {
    const Icon = panelIcon(id);
    const on = shown.includes(id);
    // At least one button stays.
    return { label: panelLabel(id), icon: <Icon />, checked: on, disabled: on && shown.length === 1, run: () => setHidden(on ? [...hidden(), id] : hidden().filter((x) => x !== id)) };
  });
  if (at) {
    const i = list.indexOf(at);
    const note = panelNote(at);
    items.push(
      { label: t("toptabs-move-earlier"), icon: <ArrowLeft class="flip-rtl" />, sep: true, disabled: i <= 0, run: () => movePanel(at, side, list[i - 1]) },
      { label: t("toptabs-move-later"), icon: <ArrowRight class="flip-rtl" />, disabled: i >= list.length - 1, run: () => movePanel(at, side, list[i + 2]) },
      ...(canMovePanels() ? [{ label: t(side === "left" ? "panel-to-right" : "panel-to-left"), icon: side === "left" ? <PanelRight class="flip-rtl" /> : <PanelLeft class="flip-rtl" />, run: () => movePanel(at, side === "left" ? "right" : "left") }] : []),
      ...(note !== null ? [{ label: t("panel-open-note"), icon: <FileText />, sep: true, run: () => openNote(note, "tab") }, { label: t("panel-drop-note"), icon: <X />, run: () => dropSideNote(note) }] : []),
    );
  }
  items.push({ label: t("ribbon-menu-reset"), icon: <RotateCcw />, sep: true, run: () => updateProfile((p) => {
    p.sidePanels = undefined;
    if (side === "left") { p.topTabs = []; p.topTabsHidden = []; } else { p.rightTabs = []; p.rightTabsHidden = []; }
  }) });
  openMenu(e, items);
}

/** The panels with a button in a sidebar. */
export const panelButtons = (side: SideName): PanelId[] => { const h = (side === "left" ? profile.topTabsHidden : profile.rightTabsHidden) ?? []; return panelsOn(side).filter((x) => !h.includes(x)); };

/** Dragging a panel's button to another place or sidebar: handlers for the button. */
export const panelDrag = (id: PanelId, side: SideName) => ({
  draggable: true,
  onDragStart: (e: DragEvent) => { setDragged(id); e.dataTransfer!.effectAllowed = "move"; e.dataTransfer!.setData("text/plain", panelLabel(id)); },
  onDragEnd: () => { setDragged(null); setOver(null); },
  onDragOver: (e: DragEvent) => { if (!dragged() || dragged() === id) return; e.preventDefault(); e.stopPropagation(); setOver(id); },
  onDragLeave: () => over() === id && setOver(null),
  onDrop: (e: DragEvent) => { const d = dragged(); if (!d || d === id) return; e.preventDefault(); e.stopPropagation(); movePanel(d, side, id); setOver(null); setDragged(null); },
});
/** ... and for the row or sidebar around the buttons. */
export const panelDropArea = (side: SideName) => ({
  onDragOver: (e: DragEvent) => { if (!dragged()) return; e.preventDefault(); setOver(`${side}-end`); },
  onDrop: (e: DragEvent) => { const d = dragged(); if (!d) return; e.preventDefault(); movePanel(d, side); setOver(null); setDragged(null); },
});
export const dropsOn = (id: string) => dragged() !== null && over() === id;

/** The buttons above a sidebar's panel. */
export function PanelTabs(props: { side: SideName; ids: PanelId[]; label: string }) {
  const side = props.side;
  const shown = createMemo(() => shownPanel(side));
  return (
    <div class="sidebar-tabs workspace-tab-header-container" classList={{ "drop-end": dropsOn(`${side}-end`) }} role="tablist" aria-label={props.label} onKeyDown={rovingKeydown("[role=tab]", "horizontal")} {...panelDropArea(side)}>
      <For each={props.ids}>
        {(id) => {
          const Icon = panelIcon(id);
          return (
            <button
              role="tab"
              id={side === "left" ? `ltab-${id}` : `rtab-${id}`}
              aria-controls={`${side}-panel`}
              aria-selected={shown() === id}
              tabIndex={shown() === id ? 0 : -1}
              class="icon-btn workspace-tab-header"
              data-type={panelType(id)}
              classList={{ "is-active": shown() === id, "drop-here": dropsOn(id) }}
              title={panelLabel(id)}
              aria-label={panelLabel(id)}
              onClick={() => showPanel(id)}
              onFocus={() => showPanel(id)}
              onContextMenu={(e) => panelMenu(e, side, id)}
              {...panelDrag(id, side)}
            >
              <Icon />
            </button>
          );
        }}
      </For>
    </div>
  );
}
