// Shown while the audio recorder is on: how long, pause, stop and discard.
import { Show } from "solid-js";
import { Mic, Pause, Play, Square, Trash2 } from "lucide-solid";
import { t } from "../i18n";
import { discardRecording, isRecording, recordedSeconds, recorderState, stopRecording, togglePause } from "../state/recorder";
import { askConfirm } from "../state/ui";

const clock = (s: number) => `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ""}${String(Math.floor(s / 60) % 60).padStart(s >= 3600 ? 2 : 1, "0")}:${String(s % 60).padStart(2, "0")}`;

export function RecorderBar() {
  const discard = async () => { if (await askConfirm(t("recorder-discard"), t("recorder-discard-body"), t("recorder-discard"))) discardRecording(); };
  return (
    <Show when={recorderState() !== "off"}>
      <div class="rec-bar glass-modal" role="group" aria-label={t("module-audio-recorder")}>
        <span class="rec-dot" classList={{ paused: recorderState() !== "on" }}><Mic aria-hidden="true" /></span>
        <Show when={isRecording()} fallback={<span>{t(recorderState() === "asking" ? "recorder-asking" : "recorder-saving")}</span>}>
          <time dir="ltr" role="timer">{clock(recordedSeconds())}</time>
          <button class="icon-btn sm" title={t(recorderState() === "paused" ? "recorder-resume" : "recorder-pause")} aria-label={t(recorderState() === "paused" ? "recorder-resume" : "recorder-pause")} onClick={togglePause}>
            <Show when={recorderState() === "paused"} fallback={<Pause />}><Play /></Show>
          </button>
          <button class="btn sm primary" onClick={() => void stopRecording()}><Square aria-hidden="true" />{t("recorder-stop")}</button>
          <button class="icon-btn sm" title={t("recorder-discard")} aria-label={t("recorder-discard")} onClick={() => void discard()}><Trash2 /></button>
        </Show>
      </div>
    </Show>
  );
}
