// The main workspace: ribbon | left sidebar | note area | context panel, with a
// status bar. On phones the sidebars become drawers and a bottom bar appears.
import { For, Show, createEffect, createSignal, on, onCleanup, onMount } from "solid-js";
import { MobileSyncProgress } from "./SyncProgress";
import { Check, Pencil, Settings, X } from "lucide-solid";
import { t } from "../i18n";
import { profile, updateProfile } from "../state/workspace";
import { drawer, isMobile, setDrawer } from "../state/ui";
import { LeftSidebar } from "./LeftSidebar";
import { MobileNav, PullHint } from "./MobileNav";
import { NoteView } from "./Panes";
import { ResizeHandle } from "./ResizeHandle";
import { Ribbon, availableTools, later, toolLabel } from "./Ribbon";
import { RightSidebar } from "./RightSidebar";
import { installGestures } from "../state/gestures";
import { StatusBar } from "./StatusBar";
import { openSettings } from "./settings/SettingsWindow";

const MORE_SKIP = new Set(["tab-calendar"]);

function MoreSheet() {
  const [editing, setEditing] = createSignal(false);
  const hidden = () => profile.moreHidden ?? [];
  const isOn = (key: string) => !hidden().includes(key);
  // Normal mode shows the chosen tools; edit mode shows every tool with a tick on top.
  // The calendar lives in the Files drawer and the vault switch in its footer, so the sheet leaves them out.
  const listed = () => availableTools().filter((tool) => !MORE_SKIP.has(tool.key as string) && (editing() || isOn(tool.key as string)));
  const pick = (fn: () => void) => { setDrawer("none"); fn(); };
  const toggle = (key: string) => updateProfile((p) => {
    const rest = (p.moreHidden ?? []).filter((k) => k !== key);
    p.moreHidden = isOn(key) ? [...rest, key] : rest;
  });
  return (
    <div class="sheet glass-modal" classList={{ editing: editing() }} role="dialog" aria-label={t("nav-more")}>
      <div class="sheet-head">
        <div class="sheet-grip" aria-hidden="true" />
        <button
          class="icon-btn sheet-edit"
          aria-pressed={editing()}
          aria-label={editing() ? t("more-edit-done") : t("more-edit")}
          title={editing() ? t("more-edit-done") : t("more-edit")}
          onClick={() => setEditing(!editing())}
        >
          <Show when={editing()} fallback={<Pencil aria-hidden="true" />}><Check aria-hidden="true" /></Show>
        </button>
      </div>
      <div class="sheet-grid">
        <Show when={!editing()}>
          <button class="sheet-item" onClick={() => pick(() => openSettings("home"))}><Settings /><span>{t("footer-settings")}</span></button>
        </Show>
        <For each={listed()}>
          {(tool) => {
            const key = tool.key as string;
            return (
              <button
                class="sheet-item"
                classList={{ off: editing() && !isOn(key) }}
                role={editing() ? "switch" : undefined}
                aria-checked={editing() ? isOn(key) : undefined}
                onClick={() => (editing() ? toggle(key) : pick(tool.run ?? later))}
              >
                <span class="sheet-icon">
                  <tool.icon />
                  <Show when={editing()}><span class="sheet-tick" aria-hidden="true"><Show when={isOn(key)}><Check /></Show></span></Show>
                </span>
                <span>{toolLabel(tool)}</span>
              </button>
            );
          }}
        </For>
      </div>
    </div>
  );
}

/** Below these widths the desktop app closes the side panels; opening one again lays it over the note. */
const NARROW_RIGHT = 1100;
const NARROW_LEFT = 820;

export function Workspace() {
  const [width, setWidth] = createSignal(window.innerWidth);
  const onResize = () => setWidth(window.innerWidth);
  window.addEventListener("resize", onResize);
  onCleanup(() => window.removeEventListener("resize", onResize));
  const narrowRight = () => !isMobile() && width() < NARROW_RIGHT;
  const narrowLeft = () => !isMobile() && width() < NARROW_LEFT;
  // Close a panel when the window shrinks past its width, once per crossing.
  createEffect(on(narrowRight, (n, was) => { if (n && !was) updateProfile((p) => { p.panels.right = false; }); }));
  createEffect(on(narrowLeft, (n, was) => { if (n && !was) updateProfile((p) => { p.panels.left = false; }); }));
  const showLeft = () => (isMobile() ? drawer() === "left" : profile.panels.left);
  const showRight = () => (isMobile() ? drawer() === "right" : profile.panels.right);
  let root!: HTMLDivElement;
  onMount(() => onCleanup(installGestures(root)));
  return (
    <div
      ref={root}
      class="workspace"
      classList={{ mobile: isMobile(), "ribbon-shut": !isMobile() && !profile.panels.ribbon, "no-left": !showLeft(), "is-left-sidedock-open": showLeft(), "is-right-sidedock-open": showRight(), "no-right": !showRight(), "float-left": narrowLeft(), "float-right": narrowRight() }}
      style={{ "--left-width": `${profile.leftWidth}px`, "--right-width": `${profile.rightWidth}px` }}
      onKeyDown={(e) => { if (e.key === "Escape" && isMobile() && drawer() !== "none") setDrawer("none"); }}
    >
      <Show when={!isMobile()}><Ribbon /></Show>
      <Show when={showLeft()}>
        <div class="slot-left workspace-split mod-horizontal mod-sidedock mod-left-split" classList={{ "workspace-drawer": isMobile(), "mod-left": isMobile() }}>
          <LeftSidebar />
          <Show when={!isMobile()}><ResizeHandle side="left" label={t("resize-left")} /></Show>
        </div>
      </Show>
      <main class="main glass workspace-split mod-vertical mod-root" id="main" aria-label={t("shell-workspace-label")}>
        <NoteView />
      </main>
      <Show when={showRight()}>
        <div class="slot-right workspace-split mod-horizontal mod-sidedock mod-right-split" classList={{ "workspace-drawer": isMobile(), "mod-right": isMobile() }}>
          <Show when={!isMobile()}><ResizeHandle side="right" label={t("resize-right")} /></Show>
          <RightSidebar />
        </div>
      </Show>
      <Show when={isMobile() && drawer() !== "none"}>
        <button class="drawer-scrim" aria-label={t("action-close")} onClick={() => setDrawer("none")}><X aria-hidden="true" /></button>
      </Show>
      <Show when={isMobile() && drawer() === "more"}><MoreSheet /></Show>
      <Show when={!isMobile() && profile.panels.statusBar}><StatusBar /></Show>
      <Show when={isMobile()}><PullHint /><MobileNav /><MobileSyncProgress /></Show>
    </div>
  );
}
