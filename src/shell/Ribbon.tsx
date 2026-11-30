import { For } from "solid-js";
import { t, type MessageKey } from "../i18n";
import { rovingKeydown } from "../a11y/roving";
import type { StudioView } from "../state/types";
import { Icon } from "./icons";

export interface RibbonItem {
  id: StudioView;
  icon: string;
  label: MessageKey;
}

export const PRIMARY_VIEWS: RibbonItem[] = [
  { id: "workspace", icon: "files", label: "ribbon-dashboard" },
  { id: "fonts", icon: "fonts", label: "ribbon-fonts" },
  { id: "models", icon: "models", label: "ribbon-models" },
  { id: "agent", icon: "agent", label: "ribbon-agent" },
  { id: "privacy", icon: "privacy", label: "ribbon-privacy" },
];

export const SETTINGS_VIEW: RibbonItem = {
  id: "settings",
  icon: "settings",
  label: "ribbon-settings",
};

export function Ribbon(props: { activeView: StudioView; onSelectView: (v: StudioView) => void }) {
  const button = (item: RibbonItem, index: () => number) => (
    <button
      type="button"
      class="icon-btn"
      data-ribbon-item
      tabindex={index() === 0 ? 0 : -1}
      aria-label={t(item.label)}
      title={t(item.label)}
      aria-pressed={props.activeView === item.id}
      onClick={() => props.onSelectView(item.id)}
    >
      <Icon name={item.icon} />
    </button>
  );

  return (
    <nav
      class="ribbon glass"
      role="toolbar"
      aria-orientation="vertical"
      aria-label={t("shell-ribbon-label")}
      onKeyDown={rovingKeydown("[data-ribbon-item]", "vertical")}
    >
      <For each={PRIMARY_VIEWS}>{(item, i) => button(item, i)}</For>
      <div class="spacer" />
      {button(SETTINGS_VIEW, () => -1)}
    </nav>
  );
}
