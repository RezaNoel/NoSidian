// Context panel: links, outline, footnotes, focus, history and review stats,
// and whatever the person moved here.
import { Show } from "solid-js";
import { t } from "../i18n";
import { shownPanel } from "../state/sidePanels";
import { PanelBody, PanelTabs, panelButtons, panelDropArea } from "./sidePanels";

export function RightSidebar() {
  return (
    <aside class="sidebar right glass workspace-tabs mod-top mod-top-right-space" aria-label={t("shell-right-sidebar-label")} {...panelDropArea("right")}>
      <PanelTabs side="right" ids={panelButtons("right")} label={t("shell-right-sidebar-label")} />
      <div id="right-panel" class="sidebar-body workspace-tab-container" role="tabpanel" aria-label={t("shell-right-sidebar-label")}>
        <Show when={shownPanel("right")} keyed>{(id) => <PanelBody id={id} />}</Show>
      </div>
    </aside>
  );
}
