// Left sidebar: the vault's banner, the panel buttons (without a title bar), the panel and the vault's footer.
import { Show, createEffect } from "solid-js";
import { t } from "../i18n";
import { shownPanel } from "../state/sidePanels";
import type { PanelId } from "../state/types";
import { isMobile } from "../state/ui";
import { profile, updateProfile } from "../state/workspace";
import { VaultBanner } from "./Banner";
import { setSearchMode } from "./SearchPanel";
import { PanelBody, PanelTabs, panelButtons, panelDropArea } from "./sidePanels";
import { hasTitleBar } from "./TitleBar";
import { VaultFooter } from "./VaultFooter";

/** The section buttons in the user's order; the calendar has its own button in the ribbon. */
export const topTabs = (): PanelId[] => panelButtons("left").filter((x) => x !== "calendar");

/** The sections the panel strip shows: none on the desktop app (they are in the title bar and the ribbon). */
function stripTabs(): PanelId[] {
  if (hasTitleBar() && !isMobile()) return [];
  // Without a ribbon (phone), the calendar keeps its place in the strip.
  return panelButtons("left").filter((x) => x !== "calendar" || isMobile() || !profile.panels.ribbon);
}

export function LeftSidebar() {
  // Older vaults saved the tags as a panel of their own; they are part of the search now.
  createEffect(() => { if (profile.leftTab === "tags") { setSearchMode("tags"); updateProfile((p) => { p.leftTab = "search"; }); } });
  return (
    <aside class="sidebar left glass workspace-tabs mod-top mod-top-left-space" aria-label={t("shell-left-sidebar-label")} {...panelDropArea("left")}>
      <VaultBanner />
      <Show when={stripTabs().length}><PanelTabs side="left" ids={stripTabs()} label={t("left-tabs-label")} /></Show>
      <div id="left-panel" class="sidebar-body workspace-tab-container" role="tabpanel" aria-label={t("shell-left-sidebar-label")}>
        <Show when={shownPanel("left")} keyed>{(id) => <PanelBody id={id} />}</Show>
      </div>
      <VaultFooter />
    </aside>
  );
}
