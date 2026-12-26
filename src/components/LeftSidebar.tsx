// Left sidebar: section tabs (files, recent, search with tags, starred, calendar).
import { For, Match, Show, Switch, createMemo } from "solid-js";
import { ArrowLeft, ArrowRight, Calendar, Clock, Files, FolderOpen, RotateCcw, Search, Star } from "lucide-solid";
import { openMenu } from "./ContextMenu";
import { locale, t } from "../i18n";
import { rovingKeydown } from "../a11y/roving";
import { relativeTime } from "../lib/tree";
import { tree } from "../state/vault";
import { profile, updateProfile } from "../state/workspace";
import { isMobile } from "../state/ui";
import type { LeftTab } from "../state/types";
import { CalendarPanel } from "./Calendar";
import { NoteLink } from "./listParts";
import { SearchPanel, setSearchMode } from "./SearchPanel";
import { StarredPanel } from "./StarredPanel";
import { FileTree } from "./FileTree";
import { VaultFooter } from "./VaultFooter";
import { recentExtras } from "./itemMenus";
import type { MenuItem } from "./ContextMenu";
import { VaultBanner } from "./Banner";
import { hasTitleBar } from "./TitleBar";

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
