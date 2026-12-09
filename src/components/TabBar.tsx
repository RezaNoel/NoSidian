// Open note tabs. Middle-click or the X closes; arrow keys move between tabs.
import { For, Show } from "solid-js";
import { Copy, FileText, FolderSearch, Pin, PinOff, Star, X } from "lucide-solid";
import { t } from "../i18n";
import { rovingKeydown } from "../a11y/roving";
import { tabTitle as noteTitle } from "../state/views";
import { activePath, closeTab, isPinned, openNote, toggleStar, togglePinTab } from "../state/vault";
import { profile, updateProfile } from "../state/workspace";
import { isAppView } from "../state/views";
import { toast } from "../state/ui";
import { openMenu, type MenuItem } from "./ContextMenu";
import { revealInFiles } from "./FileTree";
import { hoverTab, leaveTab } from "./HoverPreview";

/** Right-click menu for a tab: close variants, star, copy path, show in files. */
export function tabMenu(e: MouseEvent, path: string): void {
  const tabs = profile.openTabs;
  const i = tabs.indexOf(path);
  // Pinned tabs always stay.
  const keep = (list: string[]) => updateProfile((p) => {
    const pins = p.pinnedTabs ?? [];
    list = [...pins, ...list.filter((x) => !pins.includes(x))];
    p.openTabs = list;
    if (!list.includes(p.activeTab ?? "")) p.activeTab = list.includes(path) ? path : list[list.length - 1] ?? null;
  });
  const note = !isAppView(path);
  const starred = profile.starred.includes(path);
  const pinned = isPinned(path);
  const items: MenuItem[] = [
    { label: pinned ? t("tab-unpin") : t("tab-pin"), icon: pinned ? <PinOff /> : <Pin />, run: () => togglePinTab(path) },
    { label: t("action-close-tab"), icon: <X />, sep: true, disabled: pinned, run: () => closeTab(path) },
    { label: t("tab-close-others"), disabled: tabs.length < 2, run: () => keep([path]) },
    { label: t("tab-close-right"), disabled: i < 0 || i === tabs.length - 1, run: () => keep(tabs.slice(0, i + 1)) },
    { label: t("tab-close-all"), run: () => keep([]) },
  ];
  if (note) items.push(
    { label: starred ? t("action-unstar") : t("action-star"), icon: <Star />, sep: true, run: () => toggleStar(path) },
    { label: t("tab-copy-path"), icon: <Copy />, run: () => void navigator.clipboard?.writeText(path).then(() => toast(t("copied"))) },
    { label: t("tab-show-in-files"), icon: <FolderSearch />, run: () => revealInFiles(path) },
  );
  openMenu(e, items);
}

export function TabBar(props: { inline?: boolean }) {
  return (
    <div class="tabbar" classList={{ inline: props.inline }} role="tablist" aria-label={t("tabs-label")} onKeyDown={rovingKeydown("[role=tab]", "horizontal")}
      // The mouse wheel scrolls the tabs sideways.
      onWheel={(e) => {
        const el = e.currentTarget;
        if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
        e.preventDefault();
        leaveTab();
        const rtl = getComputedStyle(el).direction === "rtl";
        el.scrollBy({ left: (rtl ? -1 : 1) * e.deltaY, behavior: Math.abs(e.deltaY) > 40 ? "smooth" : "auto" });
      }}>
      <For each={profile.openTabs}>
        {(path) => {
          const active = () => activePath() === path;
          const pinned = () => isPinned(path);
          return (
            <div class="tab" classList={{ active: active(), pinned: pinned() }} onMouseEnter={(e) => hoverTab(e.currentTarget, path)} onMouseLeave={leaveTab} onMouseDown={leaveTab} onAuxClick={(e) => e.button === 1 && closeTab(path)} onContextMenu={(e) => tabMenu(e, path)}>
              <button
                role="tab"
                aria-selected={active()}
                aria-controls="note-view"
                tabIndex={active() ? 0 : -1}
                class="tab-main"
                onClick={() => openNote(path)}
                onKeyDown={(e) => { if (e.key === "Delete") { e.preventDefault(); closeTab(path); } }}
              >
                <Show when={pinned()} fallback={<FileText aria-hidden="true" />}><Pin class="tab-pin" aria-label={t("tab-pinned")} /></Show>
                <span dir="auto">{noteTitle(path)}</span>
              </button>
              <Show when={!pinned()}>
              <button class="tab-close" tabIndex={-1} aria-label={`${t("action-close-tab")}: ${noteTitle(path)}`} title={t("action-close-tab")} onClick={() => closeTab(path)}>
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
