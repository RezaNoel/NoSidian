// A pane's open tabs. Middle-click or the X closes; arrow keys move between
// tabs; dragging moves a tab along the bar, to another pane, or to a pane's edge.
import { For, Show, createEffect, createSignal } from "solid-js";
import { AppWindow, Copy, FolderSearch, Layers, PanelRight, Pencil, Pin, PinOff, SplitSquareHorizontal, SplitSquareVertical, Star, X } from "lucide-solid";
import { t } from "../i18n";
import { rovingKeydown } from "../a11y/roving";
import { isAppView, leafType, tabTitle as noteTitle } from "../state/views";
import { closeTab, isPinned, openNote, rememberClosed, toggleStar, togglePinTab } from "../state/vault";
import { closePane, focusPane, focusedPane, manyPanes, moveTab, paneActive, paneNow, paneTabs, setStacked, setTabDrag, splitPane, tabDrag } from "../state/panes";
import { keepInSidebar } from "../state/sidePanels";
import { canPopOut, openInWindow } from "../state/windows";
import { profile, updateProfile } from "../state/workspace";
import { isMobile, setTitleEdit, toast } from "../state/ui";
import { openMenu, type MenuItem } from "./ContextMenu";
import { revealInFiles } from "./FileTree";
import { hoverTab, leaveTab } from "./HoverPreview";

/** Right-click menu for a tab: close variants, panes and windows, star, copy path, show in files. */
export function tabMenu(e: MouseEvent, path: string, pane = focusedPane()): void {
  focusPane(pane);
  const tabs = profile.openTabs;
  const i = tabs.indexOf(path);
  // Pinned tabs always stay.
  const keep = (list: string[]) => {
    const pins = profile.pinnedTabs ?? [];
    list = [...pins, ...list.filter((x) => !pins.includes(x))];
    rememberClosed(tabs.filter((x) => !list.includes(x)));
    if (!list.length && manyPanes()) { closePane(pane); return; }
    updateProfile((p) => {
      p.openTabs = list;
      if (!list.includes(p.activeTab ?? "")) p.activeTab = list.includes(path) ? path : list[list.length - 1] ?? null;
    });
  };
  const note = !isAppView(path);
  const starred = profile.starred.includes(path);
  const pinned = isPinned(path);
  const wide = !isMobile();
  const items: MenuItem[] = [
    { label: pinned ? t("tab-unpin") : t("tab-pin"), icon: pinned ? <PinOff /> : <Pin />, run: () => togglePinTab(path) },
    { label: t("action-close-tab"), icon: <X />, sep: true, disabled: pinned, run: () => closeTab(path) },
    { label: t("tab-close-others"), disabled: tabs.length < 2, run: () => keep([path]) },
    { label: t("tab-close-right"), disabled: i < 0 || i === tabs.length - 1, run: () => keep(tabs.slice(0, i + 1)) },
    { label: t("tab-close-all"), run: () => keep([]) },
  ];
  if (wide) items.push(
    { label: t("pane-split-right"), icon: <SplitSquareHorizontal />, sep: true, run: () => splitPane("right", path) },
    { label: t("pane-split-down"), icon: <SplitSquareVertical />, run: () => splitPane("bottom", path) },
    { label: t("pane-stack"), icon: <Layers />, checked: !!paneNow(pane).stacked, run: () => setStacked(pane, !paneNow(pane).stacked) },
    ...(note && canPopOut() ? [{ label: t("pane-window"), icon: <AppWindow />, run: () => { void openInWindow(path); if (!pinned) closeTab(path); } }] : []),
    ...(note ? [{ label: t("panel-keep-note"), icon: <PanelRight class="flip-rtl" />, run: () => keepInSidebar(path) }] : []),
    ...(manyPanes() ? [{ label: t("pane-close"), icon: <X />, run: () => { rememberClosed([...tabs]); closePane(pane); } }] : []),
  );
  if (note) items.push(
    { label: starred ? t("action-unstar") : t("action-star"), icon: <Star />, sep: true, run: () => toggleStar(path) },
    { label: t("action-rename"), icon: <Pencil />, run: () => { openNote(path, "tab"); setTitleEdit(path); } },
    { label: t("tab-copy-path"), icon: <Copy />, run: () => void navigator.clipboard?.writeText(path).then(() => toast(t("copied"))) },
    { label: t("tab-show-in-files"), icon: <FolderSearch />, run: () => revealInFiles(path) },
  );
  openMenu(e, items);
}

/** Put a dragged tab before the one under the pointer, or after it past its middle. */
function placeIn(e: DragEvent, i: number): number {
  const el = e.currentTarget as HTMLElement;
  const r = el.getBoundingClientRect();
  const first = (e.clientX - r.left) / r.width < 0.5;
  return i + ((getComputedStyle(el).direction === "rtl") === first ? 1 : 0);
}

export function TabBar(props: { inline?: boolean; pane?: string }) {
  const pane = () => props.pane ?? focusedPane();
  const [drop, setDrop] = createSignal<number | null>(null);
  const dropAt = (e: DragEvent, i: number) => {
    const d = tabDrag();
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    setDrop(null);
    setTabDrag(null);
    moveTab(d.path, d.from, pane(), i);
  };
  let bar!: HTMLDivElement;
  // The open tab stays in sight, also when it was opened from the ribbon or a link.
  createEffect(() => {
    paneActive(pane()); paneTabs(pane()).length;
    requestAnimationFrame(() => {
      const tab = bar?.querySelector<HTMLElement>(":scope > .tab.active");
      if (!tab) return;
      const b = bar.getBoundingClientRect(), r = tab.getBoundingClientRect();
      const by = r.left < b.left ? r.left - b.left : r.right > b.right ? r.right - b.right : 0;
      if (by) bar.scrollBy({ left: by });
    });
  });
  return (
    <div ref={bar} class="tabbar workspace-tab-header-container-inner" classList={{ inline: props.inline }} role="tablist" aria-label={t("tabs-label")} onKeyDown={rovingKeydown("[role=tab]", "horizontal")}
      onDragOver={(e) => { if (tabDrag()) { e.preventDefault(); setDrop(paneTabs(pane()).length); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop(null); }}
      onDrop={(e) => dropAt(e, paneTabs(pane()).length)}
      // The mouse wheel scrolls the tabs sideways.
      onWheel={(e) => {
        const el = e.currentTarget;
        if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
        e.preventDefault();
        leaveTab();
        const rtl = getComputedStyle(el).direction === "rtl";
        el.scrollBy({ left: (rtl ? -1 : 1) * e.deltaY, behavior: Math.abs(e.deltaY) > 40 ? "smooth" : "auto" });
      }}>
      <For each={paneTabs(pane())}>
        {(path, i) => {
          const active = () => paneActive(pane()) === path;
          const pinned = () => (paneNow(pane()).pins ?? []).includes(path);
          const show = () => { focusPane(pane()); openNote(path, "tab"); };
          const close = () => { focusPane(pane()); closeTab(path); };
          return (
            <div class="tab workspace-tab-header tappable" data-type={leafType(path)} aria-label={noteTitle(path)} classList={{ active: active(), "is-active": active(), "mod-active": active() && focusedPane() === pane(), pinned: pinned(), "drop-before": drop() === i(), "drop-after": drop() === i() + 1 && i() === paneTabs(pane()).length - 1 }}
              draggable={!isMobile()}
              onDragStart={(e) => { leaveTab(); setTabDrag({ path, from: pane() }); e.dataTransfer!.effectAllowed = "move"; e.dataTransfer!.setData("application/x-nosidian-tab", path); }}
              onDragEnd={() => { setTabDrag(null); setDrop(null); }}
              onDragOver={(e) => { if (tabDrag()) { e.preventDefault(); e.stopPropagation(); setDrop(placeIn(e, i())); } }}
              onDrop={(e) => dropAt(e, placeIn(e, i()))}
              onMouseEnter={(e) => hoverTab(e.currentTarget, path)} onMouseLeave={leaveTab} onMouseDown={leaveTab} onAuxClick={(e) => e.button === 1 && close()} onContextMenu={(e) => tabMenu(e, path, pane())}>
              <button
                role="tab"
                aria-selected={active()}
                aria-controls={`pane-${pane()}`}
                tabIndex={active() ? 0 : -1}
                class="tab-main workspace-tab-header-inner"
                onClick={show}
                onKeyDown={(e) => { if (e.key === "Delete") { e.preventDefault(); close(); } }}
              >
                <Show when={pinned()}><Pin class="tab-pin" aria-label={t("tab-pinned")} /></Show>
                <span class="workspace-tab-header-inner-title" dir="auto">{noteTitle(path)}</span>
              </button>
              <Show when={!pinned()}>
              <button class="tab-close workspace-tab-header-inner-close-button" tabIndex={-1} aria-label={`${t("action-close-tab")}: ${noteTitle(path)}`} title={t("action-close-tab")} onClick={close}>
                <X />
              </button>
              </Show>
            </div>
          );
        }}
      </For>
    </div>
  );
}
