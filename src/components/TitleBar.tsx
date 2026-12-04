// Custom window title bar for the desktop app (native decorations are off),
// laid out like a browser: sidebar and view buttons, the open note tabs, then
// the right sidebar toggle and the window buttons. Empty space drags the
// window; double-click maximizes. Everything mirrors in RTL.
import { For, Show, createSignal, onCleanup, onMount } from "solid-js";
import { Dynamic } from "solid-js/web";
import { TOP_TAB_ICON, topTabLabel, topTabs, topTabsMenu } from "./LeftSidebar";
import { themedIcon } from "./Christmas";
import { ChevronDown, Copy, Minus, PanelLeft, PanelRight, Plus, Square, X } from "lucide-solid";
import { t } from "../i18n";
import { inTauri } from "../state/backend";
import { openView, tabTitle as noteTitle } from "../state/views";
import { activePath, openNote, vault } from "../state/vault";
import { profile, updateProfile } from "../state/workspace";
import type { LeftTab } from "../state/types";
import { Logo } from "./Logo";
import { TabBar } from "./TabBar";
import { ModeSwitch } from "./NoteView";
import { openMenu } from "./ContextMenu";

/** The custom bar is shown in the desktop app, or in a browser with ?titlebar for previews. */
export const hasTitleBar = () =>
  (inTauri() && !/Android|iPhone|iPad/i.test(navigator.userAgent)) ||
  (typeof location !== "undefined" && location.search.includes("titlebar"));

async function win() {
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  return getCurrentWindow();
}

/** Open the left sidebar on a section, or close it if that section is already showing. */
function showLeft(tab: LeftTab) {
  updateProfile((p) => {
    if (p.panels.left && p.leftTab === tab) p.panels.left = false;
    else { p.panels.left = true; p.leftTab = tab; }
  });
}

export function TitleBar() {
  const [maximized, setMaximized] = createSignal(false);
  onMount(async () => {
    document.documentElement.dataset.titlebar = "true";
    if (!inTauri()) return;
    const w = await win();
    setMaximized(await w.isMaximized());
    const off = await w.onResized(async () => setMaximized(await w.isMaximized()));
    onCleanup(off);
  });
  onCleanup(() => delete document.documentElement.dataset.titlebar);

  const run = (fn: (w: Awaited<ReturnType<typeof win>>) => Promise<void>) => () => {
    if (inTauri()) void win().then(fn);
  };
  const leftOn = (tab: LeftTab) => profile.panels.left && profile.leftTab === tab;
  const tabList = (e: MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const rtl = getComputedStyle(e.currentTarget as HTMLElement).direction === "rtl";
    openMenu({ clientX: rtl ? r.left : r.right - 240, clientY: r.bottom + 4 }, profile.openTabs.map((p) => ({
      label: (p === activePath() ? "✓ " : "") + noteTitle(p),
      run: () => openNote(p),
    })));
  };

  return (
    <header class="titlebar" data-tauri-drag-region classList={{ maximized: maximized(), workspace: !!vault() }}>
      <Show
        when={vault()}
        fallback={
          <div class="titlebar-brand" data-tauri-drag-region>
            <Logo size={18} />
            <span data-tauri-drag-region>{t("app-name")}</span>
          </div>
        }
      >
        <div class="tb-group" role="toolbar" aria-label={t("shell-left-sidebar-label")}>
          <button class="tb-btn" aria-pressed={profile.panels.left} title={t("ribbon-toggle-left")} aria-label={t("ribbon-toggle-left")} onClick={() => updateProfile((p) => { p.panels.left = !p.panels.left; })}>
            <PanelLeft class="flip-rtl" />
          </button>
          <div class="tb-sections" onContextMenu={(e) => topTabsMenu(e)}>
            <For each={topTabs()}>
              {(id) => (
                <button class="tb-btn tb-section" aria-pressed={leftOn(id)} title={topTabLabel(id)} aria-label={topTabLabel(id)}
                  onClick={() => showLeft(id)} onContextMenu={(e) => topTabsMenu(e, id)}>
                  <Dynamic component={themedIcon(`tab-${id}`, TOP_TAB_ICON[id])} />
                </button>
              )}
            </For>
          </div>
        </div>
        <div class="tb-tabs" data-tauri-drag-region>
          <TabBar inline />
          <button class="tb-btn tb-new" title={t("view-start")} aria-label={t("view-start")} onClick={() => void openView("start")}><Plus /></button>
          <span class="tb-fill" data-tauri-drag-region />
        </div>
        <div class="tb-group">
          <Show when={activePath()} keyed>{(path) => <ModeSwitch path={path} compact />}</Show>
          <button class="tb-btn" title={t("tabs-label")} aria-label={t("tabs-label")} aria-haspopup="menu" disabled={!profile.openTabs.length} onClick={tabList}><ChevronDown /></button>
          <button class="tb-btn" aria-pressed={profile.panels.right} title={t("ribbon-toggle-right")} aria-label={t("ribbon-toggle-right")} onClick={() => updateProfile((p) => { p.panels.right = !p.panels.right; })}>
            <PanelRight class="flip-rtl" />
          </button>
        </div>
      </Show>
      <div class="caption-buttons">
        <button class="caption" title={t("win-minimize")} aria-label={t("win-minimize")} onClick={run((w) => w.minimize())}><Minus /></button>
        <button class="caption" title={maximized() ? t("win-restore") : t("win-maximize")} aria-label={maximized() ? t("win-restore") : t("win-maximize")} onClick={run((w) => w.toggleMaximize())}>
          {maximized() ? <Copy class="restore" /> : <Square />}
        </button>
        <button class="caption close" title={t("win-close")} aria-label={t("win-close")} onClick={run((w) => w.close())}><X /></button>
      </div>
    </header>
  );
}
