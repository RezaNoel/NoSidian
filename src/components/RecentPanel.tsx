// Notes opened lately.
import { For, Show, createMemo } from "solid-js";
import { locale, t } from "../i18n";
import { relativeTime } from "../lib/tree";
import { tree } from "../state/vault";
import { profile } from "../state/workspace";
import { recentExtras } from "./itemMenus";
import { NoteLink } from "./listParts";

export function RecentPanel() {
  const items = createMemo(() => {
    const exists = new Set(tree.notes.map((n) => n.path));
    return profile.recent.filter((r) => exists.has(r.path));
  });
  return (
    <div class="panel">
      <div class="panel-head"><h2 class="section-title">{t("tab-recent")}</h2></div>
      <Show when={items().length} fallback={<p class="empty">{t("recent-none")}</p>}>
        <ul class="list"><For each={items()}>{(r) => <NoteLink path={r.path} meta={relativeTime(r.openedAt, locale())} extra={recentExtras(r.path)} />}</For></ul>
      </Show>
    </div>
  );
}
