// Context panel: links, outline, footnotes, focus, history and review stats.
import { For, Match, Show, Switch } from "solid-js";
import { Brain, History, Link2, ListTree, Superscript, Timer } from "lucide-solid";
import { t } from "../i18n";
import { rovingKeydown } from "../a11y/roving";
import { activePath } from "../state/vault";
import { profile, updateProfile } from "../state/workspace";
import type { RightTab } from "../state/types";
import { HistoryPanel } from "./HistoryPanel";
import { LinksPanel } from "./LinksPanel";
import { FootnotesPanel, OutlinePanel } from "./OutlinePanel";
import { SrsPanel } from "./flashcards/SrsPanel";
import { FocusPanel } from "./focus/FocusPanel";
import { isAppView } from "../state/views";

const TABS: { id: RightTab; icon: typeof Link2; label: () => string }[] = [
  { id: "links", icon: Link2, label: () => t("tab-links") },
  { id: "outline", icon: ListTree, label: () => t("tab-outline") },
  { id: "footnotes", icon: Superscript, label: () => t("tab-footnotes") },
  { id: "focus", icon: Timer, label: () => t("tab-focus") },
  { id: "history", icon: History, label: () => t("tab-history") },
  { id: "srs", icon: Brain, label: () => t("tab-srs") },
];

export function RightSidebar() {
  return (
    <aside class="sidebar right glass" aria-label={t("shell-right-sidebar-label")}>
      <div class="sidebar-tabs" role="tablist" aria-label={t("shell-right-sidebar-label")} onKeyDown={rovingKeydown("[role=tab]", "horizontal")}>
        <For each={TABS}>
          {(tab) => (
            <button
              role="tab"
              id={`rtab-${tab.id}`}
              aria-controls="right-panel"
              aria-selected={profile.rightTab === tab.id}
              tabIndex={profile.rightTab === tab.id ? 0 : -1}
              class="icon-btn"
              title={tab.label()}
              aria-label={tab.label()}
              onClick={() => updateProfile((p) => { p.rightTab = tab.id; })}
              onFocus={() => updateProfile((p) => { p.rightTab = tab.id; })}
            >
              <tab.icon />
            </button>
          )}
        </For>
      </div>
      <div id="right-panel" class="sidebar-body" role="tabpanel" aria-labelledby={`rtab-${profile.rightTab}`}>
        <div class="panel">
          <div class="panel-head"><h2 class="section-title">{TABS.find((x) => x.id === profile.rightTab)?.label()}</h2></div>
          <Show when={activePath()} keyed fallback={<p class="empty">{t("empty-title")}</p>}>
            {(path) => (
              <Switch fallback={<p class="empty">{t("panel-coming-soon")}</p>}>
                <Match when={profile.rightTab === "links"}><LinksPanel path={path} /></Match>
                <Match when={profile.rightTab === "outline"}><OutlinePanel path={path} /></Match>
                <Match when={profile.rightTab === "footnotes"}><FootnotesPanel path={path} /></Match>
                <Match when={profile.rightTab === "history" && !isAppView(path)}><HistoryPanel path={path} /></Match>
                <Match when={profile.rightTab === "srs"}><SrsPanel path={path} /></Match>
                <Match when={profile.rightTab === "focus"}><FocusPanel /></Match>
              </Switch>
            )}
          </Show>
        </div>
      </div>
    </aside>
  );
}
