// Custom window title bar for the desktop app (native decorations are off),
// laid out like a browser: sidebar and view buttons, the open note tabs, then
// the right sidebar toggle and the window buttons. Empty space drags the
// window; double-click maximizes. Everything mirrors in RTL.
import { For, Show, createSignal, onCleanup, onMount } from "solid-js";
import { Dynamic } from "solid-js/web";
import { topTabs } from "./LeftSidebar";
import { dropsOn, panelDrag, panelDropArea, panelIcon, panelLabel, panelMenu } from "./sidePanels";
import { panelOpen, togglePanel } from "../state/sidePanels";
import { manyPanes } from "../state/panes";
import { themedIcon } from "./Christmas";
import { ChevronDown, Copy, Minus, PanelLeft, PanelRight, Plus, Square, X } from "lucide-solid";
import { t } from "../i18n";
import { isAndroid, isIos, isMacApp } from "../lib/platformLinks";
import { inTauri } from "../state/backend";
import { openView, tabTitle as noteTitle } from "../state/views";
import { activePath, openNote, vault } from "../state/vault";
import { profile, updateProfile } from "../state/workspace";
import { Logo } from "./Logo";
import { TabBar } from "./TabBar";
import { ModeSwitch } from "./NoteView";
import { openMenu } from "./ContextMenu";
import { workspaceItems } from "./Workspaces";
import { workspacesOn } from "../state/workspaces";
import { checkpoint } from "../state/flush";

function NativeReturn() {
  const idle = (globalThis as typeof globalThis & { __nosidianReturn?: number }).__nosidianReturn;
  const [pending, setPending] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  function cancel() {
    clearTimeout(timer);
    setPending(false);
  }
  let generation = 0;
  async function leave() {
    if (idle === undefined || pending()) return;
    setPending(true);
    const request = ++generation;
    timer = setTimeout(async () => {
      if (!await checkpoint()) {
        if (pending() && request === generation) {
          cancel();
          window.alert("Still saving or a write failed. Check your changes before returning to Native.");
        }
        return;
      }
      if (pending() && request === generation) {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        if (pending() && request === generation) await getCurrentWindow().close().catch(cancel);
      }
    }, idle);
  }
  if (idle === undefined) return null;
  async function memory() {
    const { invoke } = await import("@tauri-apps/api/core");
    const perf = performance as Performance & { memory?: { usedJSHeapSize: number } };
    const heap = perf.memory?.usedJSHeapSize;
    const sample = await invoke<string>("studio_memory").catch(String);
    window.alert([
      sample,
      "JS heap (estimate)   " + (heap ? (heap / 1048576).toFixed(2) + " MiB" : "unavailable"),
      "Document ready   " + Math.round(performance.getEntriesByType("navigation")[0]?.duration || performance.now()) + " ms",
    ].join("\n"));
  }
  // An explicit handoff starts the grace period. Any further work cancels it.
  const events = ["pointerdown", "keydown", "input", "wheel"];
  onMount(() => events.forEach(name => window.addEventListener(name, cancel, true)));
  onCleanup(() => {
    cancel();
    events.forEach(name => window.removeEventListener(name, cancel, true));
  });
  return <>
    <Show when={(globalThis as typeof globalThis & { __nosidianMetrics?: boolean }).__nosidianMetrics}>
      <button class="caption" style={{ width: "auto", padding: "0 10px" }} onClick={() => void memory()}>Memory</button>
    </Show>
    <button class="caption" style={{ width: "auto", padding: "0 12px" }}
      onClick={() => void leave()}>{pending() ? "Returning… (Esc to cancel)" : "Native"}</button>
  </>;
}

/** The custom bar is shown in the desktop app, or in a browser with ?titlebar for previews. */
export const hasTitleBar = () =>
  (inTauri() && !isAndroid() && !isIos()) ||
  (typeof location !== "undefined" && location.search.includes("titlebar"));

async function win() {
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  return getCurrentWindow();
}

export function TitleBar() {
  const [maximized, setMaximized] = createSignal(false);
  // macOS draws its own window buttons, at the left of the bar in every language.
  const mac = isMacApp();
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
  const tabList = (e: MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const rtl = getComputedStyle(e.currentTarget as HTMLElement).direction === "rtl";
    openMenu({ clientX: rtl ? r.left : r.right - 240, clientY: r.bottom + 4 }, [...profile.openTabs.map((p) => ({
      label: (p === activePath() ? "✓ " : "") + noteTitle(p),
      run: () => openNote(p),
    })), ...workspaceItems().map((x) => ({ ...x, sep: x.sep && profile.openTabs.length > 0 }))]);
  };

  return (
    <header class="titlebar" data-tauri-drag-region classList={{ mac, maximized: maximized(), "in-vault": !!vault() }}>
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
          <div class="tb-sections" onContextMenu={(e) => panelMenu(e, "left")} {...panelDropArea("left")}>
            <For each={topTabs()}>
              {(id) => (
                <button class="tb-btn tb-section" classList={{ "drop-here": dropsOn(id) }} aria-pressed={panelOpen(id)} title={panelLabel(id)} aria-label={panelLabel(id)}
                  onClick={() => togglePanel(id)} onContextMenu={(e) => panelMenu(e, "left", id)} {...panelDrag(id, "left")}>
                  <Dynamic component={themedIcon(`tab-${id}`, panelIcon(id))} />
                </button>
              )}
            </For>
          </div>
        </div>
        <div class="tb-tabs mod-root workspace-tab-header-container" data-tauri-drag-region>
          <Show when={!manyPanes()}><TabBar inline /></Show>
          <button class="tb-btn tb-new workspace-tab-header-new-tab" title={t("view-start")} aria-label={t("view-start")} onClick={() => void openView("start")}><Plus /></button>
          <span class="tb-fill workspace-tab-header-spacer" data-tauri-drag-region />
        </div>
        <div class="tb-group">
          <Show when={!manyPanes() && activePath()} keyed>{(path) => <ModeSwitch path={path} compact />}</Show>
          <button class="tb-btn" title={t("tabs-label")} aria-label={t("tabs-label")} aria-haspopup="menu" disabled={!profile.openTabs.length && !workspacesOn()} onClick={tabList}><ChevronDown /></button>
          <button class="tb-btn" aria-pressed={profile.panels.right} title={t("ribbon-toggle-right")} aria-label={t("ribbon-toggle-right")} onClick={() => updateProfile((p) => { p.panels.right = !p.panels.right; })}>
            <PanelRight class="flip-rtl" />
          </button>
        </div>
      </Show>
      <NativeReturn />
      <Show when={!mac}><div class="caption-buttons">
        <button class="caption" title={t("win-minimize")} aria-label={t("win-minimize")} onClick={run((w) => w.minimize())}><Minus /></button>
        <button class="caption" title={maximized() ? t("win-restore") : t("win-maximize")} aria-label={maximized() ? t("win-restore") : t("win-maximize")} onClick={run((w) => w.toggleMaximize())}>
          {maximized() ? <Copy class="restore" /> : <Square />}
        </button>
        <button class="caption close" title={t("win-close")} aria-label={t("win-close")} onClick={run((w) => w.close())}><X /></button>
      </div></Show>
    </header>
  );
}
