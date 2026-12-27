// Mobile bottom navigation. Out of the box: files drawer, workspace, start page
// (new note, recent, shortcuts), context drawer, more. Settings > Toolbars and
// gestures arranges it and adds commands.
import { For, Show } from "solid-js";
import { Ellipsis, Files, Link2, Plus, SquarePen } from "lucide-solid";
import { t } from "../i18n";
import { navBar } from "../core/bars";
import { commandName, runCommand } from "../state/commands";
import { pull } from "../state/gestures";
import { pref } from "../state/prefs";
import { drawer, setDrawer, type Drawer } from "../state/ui";
import { openView } from "../state/views";
import { commandIcon } from "./commandIcons";

type NavId = "files" | "workspace" | "start" | "context" | "more";
export const NAV: { id: NavId; icon: typeof Files; drawer?: Drawer }[] = [
  { id: "files", icon: Files, drawer: "left" },
  { id: "workspace", icon: SquarePen, drawer: "none" },
  { id: "start", icon: Plus },
  { id: "context", icon: Link2, drawer: "right" },
  { id: "more", icon: Ellipsis, drawer: "more" },
];
export const navLabel = (id: string): string => t(`nav-${id as NavId}`);
export const navIds = (): string[] => navBar(pref("navBar"), (id) => NAV.some((n) => n.id === id));

export function MobileNav() {
  return (
    <nav class="mobile-nav glass" aria-label={t("nav-label")}>
      <For each={navIds()}>
        {(id) => {
          const own = NAV.find((n) => n.id === id);
          const cmd = id.slice(4);
          const Icon = own?.icon ?? commandIcon(cmd);
          const go = () => {
            if (!own) { setDrawer("none"); runCommand(cmd); }
            else if (!own.drawer) { setDrawer("none"); void openView("start"); }
            else setDrawer(drawer() === own.drawer ? "none" : own.drawer);
          };
          return (
            <button
              class="mnav-btn"
              classList={{ fab: id === "start" }}
              aria-current={own?.drawer && drawer() === own.drawer ? "page" : undefined}
              aria-expanded={own?.drawer && own.drawer !== "none" ? drawer() === own.drawer : undefined}
              onClick={go}
            >
              <Icon aria-hidden="true" />
              <span>{own ? navLabel(id) : commandName(cmd)}</span>
            </button>
          );
        }}
      </For>
    </nav>
  );
}

/** What pulling the page down is about to do. */
export function PullHint() {
  return (
    <Show when={pull() > 0}>
      <div class="pull-hint glass" classList={{ ready: pull() >= 1 }} style={{ transform: `translate(-50%, ${Math.round(pull() * 56) - 40}px)`, opacity: String(Math.min(1, pull() + 0.2)) }} aria-hidden="true">
        {(() => { const Icon = commandIcon(pref("pullDown")); return <Icon />; })()}<span>{commandName(pref("pullDown"))}</span>
      </div>
    </Show>
  );
}
