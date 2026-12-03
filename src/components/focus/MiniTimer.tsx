// Compact focus timer (dashboard widget and side panel). While the timer is
// stopped, the length of the current block can be set with quick choices or
// the minus and plus buttons (any length from 1 to 180 minutes).
import { For, Show } from "solid-js";
import { Minus, Pause, Play, Plus, RotateCcw, SkipForward } from "lucide-solid";
import { locale, t } from "../../i18n";
import { currentBlock, fmtClock, pauseTimer, progress, resetTimer, setBlockMinutes, skipBlock, startTimer, timerRemaining, timerRunning, zen } from "../../state/focus";

const QUICK = [5, 15, 25, 45, 60, 90];

export function MiniTimer() {
  const minutes = () => currentBlock()?.minutes ?? zen.state.blocks[0]?.minutes ?? 25;
  const remaining = () => (timerRemaining() > 0 ? timerRemaining() : minutes() * 60);
  const step = (d: number) => {
    const m = minutes();
    // Small steps below 10 minutes, 5 minute steps above.
    const next = d > 0 ? (m < 10 ? m + 1 : Math.floor(m / 5) * 5 + 5) : (m <= 10 ? m - 1 : Math.ceil(m / 5) * 5 - 5);
    setBlockMinutes(next);
  };
  const num = (n: number) => n.toLocaleString(locale());
  return (
    <div class="mini-timer">
      <div class="ring" style={{ "--pct": `${progress().activeBlockPercent}%` }} role="timer" aria-label={`${currentBlock()?.label ?? ""} ${fmtClock(remaining())}`}>
        <span class="ring-time">{fmtClock(remaining())}</span>
        <span class="ring-label" dir="auto">{currentBlock()?.kind === "break" ? t("focus-break") : t("focus-focus")}</span>
      </div>
      <Show when={!timerRunning() && currentBlock()}>
        <div class="timer-length" role="group" aria-label={t("focus-length")}>
          <div class="timer-stepper">
            <button class="icon-btn" aria-label={t("focus-less")} title={t("focus-less")} disabled={minutes() <= 1} onClick={() => step(-1)}><Minus /></button>
            <label class="timer-minutes">
              <input
                class="input num"
                type="number"
                inputmode="numeric"
                min="1"
                max="180"
                value={minutes()}
                aria-label={t("focus-minutes")}
                onChange={(e) => setBlockMinutes(Number(e.currentTarget.value) || minutes())}
                onFocus={(e) => e.currentTarget.select()}
              />
              <span>{t("focus-min")}</span>
            </label>
            <button class="icon-btn" aria-label={t("focus-more")} title={t("focus-more")} disabled={minutes() >= 180} onClick={() => step(1)}><Plus /></button>
          </div>
          <div class="timer-quick">
            <For each={QUICK}>
              {(m) => <button class="chip" aria-pressed={minutes() === m} onClick={() => setBlockMinutes(m)}>{num(m)}</button>}
            </For>
          </div>
        </div>
      </Show>
      <div class="row timer-controls">
        <Show when={timerRunning()} fallback={<button class="icon-btn" data-sound="start" aria-label={t("focus-start")} title={t("focus-start")} onClick={startTimer}><Play /></button>}>
          <button class="icon-btn" data-sound="stop" aria-label={t("focus-pause")} title={t("focus-pause")} onClick={pauseTimer}><Pause /></button>
        </Show>
        <button class="icon-btn" aria-label={t("focus-skip")} title={t("focus-skip")} onClick={skipBlock}><SkipForward class="flip-rtl" /></button>
        <button class="icon-btn" aria-label={t("focus-reset")} title={t("focus-reset")} onClick={resetTimer}><RotateCcw /></button>
      </div>
    </div>
  );
}
