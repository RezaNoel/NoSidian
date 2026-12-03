// Status bar: language, theme, backlinks, counts and save state.
import { Show, createMemo, createResource } from "solid-js";
import { Check, Cloud, CloudOff, GitMerge, Globe, LoaderCircle, Palette, RefreshCw } from "lucide-solid";
import { groupConflicts } from "../core/merge";
import { openView } from "../state/views";
import { t } from "../i18n";
import { languageInfo } from "../i18n/languages";
import { stats } from "../lib/markdown";
import { backend } from "../backend";
import { activePath, contents, indexRev, saving, tree } from "../state/vault";
import { settings } from "../state/settings";
import { openSettings } from "./settings/SettingsWindow";
import { SyncProgressBar } from "./SyncProgress";
import { syncNow, syncMessage, syncPhase, syncReady } from "../state/sync";

export function StatusBar() {
  const conflictCount = createMemo(() => groupConflicts(tree.notes.map((n) => n.path)).length);
  const s = createMemo(() => (activePath() ? stats(contents[activePath()!] ?? "") : null));
  const [back] = createResource(
    () => (activePath() ? { path: activePath()!, rev: indexRev() } : false),
    async ({ path }) => (await backend.links(path)).backlinks.length,
    { initialValue: 0 },
  );
  return (
    <footer class="statusbar glass" aria-label={t("shell-status-bar-label")}>
      <button class="status-item" onClick={() => openSettings("you")} title={t("field-language")}>
        <Globe aria-hidden="true" />{languageInfo(settings.language ?? "en").name}
      </button>
      <button class="status-item" onClick={() => openSettings("appearance")} title={t("field-theme")}>
        <Palette aria-hidden="true" />{t(`theme-${settings.appearance.theme}`)}
      </button>
      <span class="status-spacer" />
      <Show when={s()}>
        {(st) => (
          <>
            <span class="status-item">{t("status-backlinks", { count: back() })}</span>
            <span class="status-item">{t("status-words", { count: st().words })}</span>
            <span class="status-item hide-sm">{t("status-chars", { count: st().chars })}</span>
            <span class="status-item hide-sm">{t("status-read-time", { minutes: st().minutes })}</span>
          </>
        )}
      </Show>
      <Show when={conflictCount()}>
        <button class="status-item conflict-state" onClick={() => void openView("conflicts")} title={t("conflict-resolve")}>
          <GitMerge aria-hidden="true" /><span>{t("conflict-count", { count: conflictCount() })}</span>
        </button>
      </Show>
      <Show when={syncReady()}>
        <button class="status-item sync-state" data-phase={syncPhase()} onClick={() => void syncNow(true)} title={syncMessage() || t("sync-status-title")} aria-label={t("sync-status-title")}>
          {syncPhase() === "syncing" ? <RefreshCw class="spin" aria-hidden="true" /> : syncPhase() === "idle" ? <Cloud aria-hidden="true" /> : <CloudOff aria-hidden="true" />}
          <span class="hide-sm">{t(`sync-phase-${syncPhase()}`)}</span>
          <SyncProgressBar compact />
        </button>
      </Show>
      <span class="status-item save-state" aria-live="off">
        {saving() ? <><LoaderCircle class="spin" aria-hidden="true" />{t("status-saving")}</> : <><Check aria-hidden="true" />{t("status-saved")}</>}
      </span>
    </footer>
  );
}
