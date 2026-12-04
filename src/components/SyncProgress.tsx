// The running sync's progress: a bar with the percentage and what it is doing.
import { Show } from "solid-js";
import { X } from "lucide-solid";
import { cancelSync, syncPhase, syncProgress, syncStopping } from "../state/sync";
import { isMobile } from "../state/ui";
import { t } from "../i18n";

/** A bar with "42% · Files 12 of 30" (and the file name when `detail`). */
export function SyncProgressBar(props: { detail?: boolean; compact?: boolean }) {
  return (
    <Show when={syncPhase() === "syncing" && syncProgress()}>
      {(p) => (
        <div class="sync-progress" classList={{ compact: props.compact }} role="progressbar" aria-label={t("sync-running")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p().percent} aria-valuetext={`${p().percent}% ${p().label}`}>
          <div class="sync-progress-row">
            <div class="sync-progress-bar"><i style={{ "inline-size": `${p().percent}%` }} /></div>
            <button class="icon-btn xs sync-cancel" disabled={syncStopping()} title={t("sync-cancel")} aria-label={t("sync-cancel")} onClick={(e) => { e.stopPropagation(); void cancelSync(); }}><X /></button>
          </div>
          <Show when={!props.compact}>
            <span class="muted xs sync-progress-text"><strong dir="ltr">{p().percent}%</strong><span dir="auto">{p().label}</span>
              <Show when={props.detail && p().path}><span class="sync-progress-path" dir="auto">{p().path}</span></Show>
            </span>
          </Show>
          <Show when={props.compact}><span class="xs" dir="ltr">{p().percent}%</span></Show>
        </div>
      )}
    </Show>
  );
}

/** Phones have no status bar: a small card above the bottom bar while a sync with files runs. */
export function MobileSyncProgress() {
  return (
    <Show when={isMobile() && syncPhase() === "syncing" && (syncProgress()?.total ?? 0) > 0}>
      <div class="sync-float glass-modal" aria-live="off"><SyncProgressBar /></div>
    </Show>
  );
}
