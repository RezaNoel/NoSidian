// Meditation: pick a length, sit with a calm full-window timer, and see the
// minutes add up per day on a heat map.
import { For, Show, createEffect, createMemo, createSignal, on, onMount } from "solid-js";
import { Portal } from "solid-js/web";
import { Bell, BellOff, Flower2, Music, Pause, Play, Plus, Radio, Settings2, Square, Trash2, Volume2, Waves } from "lucide-solid";
import { AMBIENT_MUSIC_TRACKS } from "../../core/utils/ambientMusic";
import { RADIO, musicLibrary } from "../../state/music";
import { SOUND_CHANNELS } from "../../core/utils/audio";
import type { SoundChannel } from "../../core/types";
import { currentStreak, dayKey, longestStreak } from "../../core/wellbeing";
import { locale, t } from "../../i18n";
import { intlLocale } from "../../lib/dates";
import {
  deleteSession, dismissFinished, justFinished, logManual, meditation, meditationMinutes, pauseMeditation, resumeMeditation,
  session, sessionLeft, setMeditationMusic, setMeditationMusicVolume, setMeditationSound, setMeditationSoundVolume, startMeditation, stopMeditation,
} from "../../state/meditation";
import { ensureNotifyPermission } from "../../state/reminders";
import { settings } from "../../state/settings";
import { Modal } from "../Modal";
import { Heatmap } from "./Heatmap";
import { Stat, Stepper, TimeField, fmtMinutes, fmtNum } from "./parts";

const PRESETS = [1, 3, 5, 10, 15, 20, 30];
const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

/** The timer ring: full at the start, empty at the end. */
function Ring(props: { fraction: number; children: any; breathing?: boolean }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  return (
    <div class="med-ring" classList={{ breathing: props.breathing }}>
      <span class="med-breath" aria-hidden="true" />
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r={r} class="med-ring-bg" />
        <circle cx="50" cy="50" r={r} class="med-ring-fg" stroke-dasharray={`${c}`} stroke-dashoffset={`${c * (1 - Math.max(0, Math.min(1, props.fraction)))}`} />
      </svg>
      <div class="med-ring-text">{props.children}</div>
    </div>
  );
}

/** A themed volume slider with an icon. */
function Volume(props: { label: string; value: number; icon?: typeof Volume2; onInput: (v: number) => void }) {
  const Icon = props.icon ?? Volume2;
  return (
    <label class="med-volume">
      <Icon aria-hidden="true" />
      <input type="range" min="0" max="1" step="0.05" value={props.value} aria-label={props.label} onInput={(e) => props.onInput(Number(e.currentTarget.value))} />
      <span class="muted xs" dir="ltr">{fmtNum(Math.round(props.value * 100))}%</span>
    </label>
  );
}

/** Music choices: none, the built-in tracks, radio stations and the person's own music. */
function MusicPicker() {
  const cur = () => meditation.state.music ?? "";
  return (
    <div class="med-music">
      <div class="chip-grid" role="radiogroup" aria-label={t("med-music")}>
        <button class="chip" role="radio" aria-checked={cur() === ""} onClick={() => setMeditationMusic("")}>{t("med-sound-none")}</button>
        <For each={AMBIENT_MUSIC_TRACKS}>{(tr) => (
          <button class="chip" role="radio" aria-checked={cur() === `track:${tr.id}`} onClick={() => setMeditationMusic(`track:${tr.id}`)}><Music aria-hidden="true" />{t(`music-${tr.id}`)}</button>
        )}</For>
        <For each={RADIO}>{(r) => (
          <button class="chip" role="radio" aria-checked={cur() === r.id} onClick={() => setMeditationMusic(r.id)}><Radio aria-hidden="true" /><span dir="auto">{r.name}</span></button>
        )}</For>
        <For each={musicLibrary.state.items}>{(it) => (
          <button class="chip" role="radio" aria-checked={cur() === it.id} onClick={() => setMeditationMusic(it.id)}><Music aria-hidden="true" /><span dir="auto">{it.name}</span></button>
        )}</For>
      </div>
    </div>
  );
}

/** Volume controls shown during a session, for what is set to play. */
function SessionAudio() {
  const d = () => meditation.state;
  return (
    <Show when={d().sound !== "none" || d().music}>
      <div class="med-session-audio">
        <Show when={d().sound !== "none"}><Volume label={t("med-sound-volume")} icon={Waves} value={d().soundVolume} onInput={setMeditationSoundVolume} /></Show>
        <Show when={d().music}><Volume label={t("med-music-volume")} icon={Music} value={d().musicVolume ?? 0.35} onInput={setMeditationMusicVolume} /></Show>
      </div>
    </Show>
  );
}

/** The session itself: a quiet page over the whole window. */
function SessionPage() {
  const r = () => session()!;
  const left = () => (r().pausedLeft ?? sessionLeft());
  const paused = () => r().pausedLeft !== null;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); stopMeditation(true); }
    else if (e.key === " ") { e.preventDefault(); paused() ? resumeMeditation() : pauseMeditation(); }
  };
  let box!: HTMLDivElement;
  onMount(() => box.focus());
  return (
    <Portal>
      <div class="med-session" ref={box} role="dialog" aria-modal="true" aria-label={t("view-meditation")} tabIndex={-1} onKeyDown={onKey}>
        <Ring fraction={left() / r().planned} breathing={!paused() && !settings.accessibility.reduceMotion}>
          <span class="med-clock" dir="ltr" role="timer" aria-live="off">{clock(left())}</span>
          <span class="muted sm">{paused() ? t("med-paused") : t("med-breathe")}</span>
        </Ring>
        <SessionAudio />
        <div class="med-session-actions">
          <button class="btn" onClick={() => stopMeditation(true)}><Square />{t("med-end")}</button>
          <Show when={paused()} fallback={<button class="btn primary" onClick={pauseMeditation}><Pause />{t("med-pause")}</button>}>
            <button class="btn primary" onClick={resumeMeditation}><Play />{t("med-resume")}</button>
          </Show>
        </div>
      </div>
    </Portal>
  );
}

function FinishedPage(props: { minutes: number }) {
  const today = () => meditationMinutes()[dayKey(new Date())] ?? 0;
  let box!: HTMLDivElement;
  onMount(() => box.focus());
  return (
    <Portal>
      <div class="med-session" ref={box} role="dialog" aria-modal="true" aria-label={t("med-done-title")} tabIndex={-1}
        onKeyDown={(e) => { if (e.key === "Escape") dismissFinished(); }}>
        <Flower2 class="med-done-icon" aria-hidden="true" />
        <h2>{t("med-done-title")}</h2>
        <p class="muted">{t("med-done-body", { minutes: props.minutes })}</p>
        <p class="muted sm">{t("med-today-total", { time: fmtMinutes(today()) })}</p>
        <button class="btn primary" onClick={dismissFinished}>{t("action-done")}</button>
      </div>
    </Portal>
  );
}

function SettingsModal(props: { onClose: () => void }) {
  const d = () => meditation.state;
  return (
    <Modal title={t("med-settings")} onClose={props.onClose} class="wb-modal">
      <div class="wb-form">
        <div class="wb-field"><span>{t("med-goal")}</span>
          <Stepper value={d().goal} min={0} max={240} label={t("med-goal")} suffix={t("wb-min-unit")} onChange={(v) => meditation.update((x) => { x.goal = v; })} />
        </div>
        <div class="wb-field"><span>{t("med-interval")}</span>
          <Stepper value={d().intervalBell} min={0} max={60} label={t("med-interval")} suffix={t("wb-min-unit")} onChange={(v) => meditation.update((x) => { x.intervalBell = v; })} />
        </div>
        <div class="wb-field"><span><Waves aria-hidden="true" />{t("med-sound")}</span>
          <div class="chip-grid">
            <button class="chip" aria-pressed={d().sound === "none"} onClick={() => setMeditationSound("none")}>{t("med-sound-none")}</button>
            <For each={SOUND_CHANNELS}>{(ch: SoundChannel) => (
              <button class="chip" aria-pressed={d().sound === ch} onClick={() => setMeditationSound(ch)}>{t(`sound-${ch}`)}</button>
            )}</For>
          </div>
          <Show when={d().sound !== "none"}><Volume label={t("med-sound-volume")} value={d().soundVolume} onInput={setMeditationSoundVolume} /></Show>
        </div>
        <div class="wb-field"><span><Music aria-hidden="true" />{t("med-music")}</span>
          <MusicPicker />
          <Show when={d().music}><Volume label={t("med-music-volume")} value={d().musicVolume ?? 0.35} onInput={setMeditationMusicVolume} /></Show>
          <span class="muted xs">{t("med-music-hint")}</span>
        </div>
        <label class="wb-check-row">
          <input type="checkbox" checked={d().bells ?? true} onChange={(e) => { const v = e.currentTarget.checked; meditation.update((x) => { x.bells = v; }); }} />
          <Show when={d().bells ?? true} fallback={<BellOff aria-hidden="true" />}><Bell aria-hidden="true" /></Show>
          <span>{t("med-bells")}</span>
        </label>
        <div class="wb-field"><span><Bell aria-hidden="true" />{t("med-reminder")}</span>
          <TimeField value={d().reminder} label={t("med-reminder")} clearable onChange={(v) => { meditation.update((x) => { x.reminder = v; }); if (v) void ensureNotifyPermission(); }} />
        </div>
      </div>
      <div class="modal-actions"><button class="btn primary" onClick={props.onClose}>{t("action-done")}</button></div>
    </Modal>
  );
}

function AddTimeModal(props: { onClose: () => void }) {
  const [min, setMin] = createSignal(10);
  const [date, setDate] = createSignal(dayKey(new Date()));
  const save = () => {
    const [y, m, d] = date().split("-").map(Number);
    const now = new Date();
    logManual(min(), new Date(y, m - 1, d, now.getHours(), now.getMinutes()));
    props.onClose();
  };
  return (
    <Modal title={t("med-add-time")} onClose={props.onClose} class="wb-modal">
      <div class="wb-form">
        <div class="wb-field"><span>{t("med-length")}</span>
          <Stepper value={min()} min={1} max={240} label={t("med-length")} suffix={t("wb-min-unit")} onChange={setMin} />
        </div>
        <div class="wb-field"><span>{t("wb-day")}</span>
          <input class="input" type="date" dir="ltr" max={dayKey(new Date())} value={date()} onChange={(e) => e.currentTarget.value && setDate(e.currentTarget.value)} />
        </div>
      </div>
      <div class="modal-actions">
        <button class="btn" onClick={props.onClose}>{t("action-cancel")}</button>
        <button class="btn primary" onClick={save}>{t("action-add")}</button>
      </div>
    </Modal>
  );
}

export default function Meditation() {
  const [showSettings, setShowSettings] = createSignal(false);
  const [showAdd, setShowAdd] = createSignal(false);
  const [len, setLen] = createSignal(meditation.state.minutes || 5);
  const byDay = createMemo(meditationMinutes);
  const todayKey = () => dayKey(new Date());
  const today = () => byDay()[todayKey()] ?? 0;
  const goal = () => meditation.state.goal;
  const streak = createMemo(() => currentStreak((k) => (byDay()[k] ?? 0) > 0, new Date()));
  const best = createMemo(() => longestStreak(Object.keys(byDay()).filter((k) => byDay()[k] > 0)));
  const total = createMemo(() => meditation.state.sessions.reduce((a, s) => a + s.seconds, 0) / 60);
  const recent = createMemo(() => [...meditation.state.sessions].sort((a, b) => b.start - a.start).slice(0, 8));
  const fmtWhen = createMemo(() => new Intl.DateTimeFormat(intlLocale(locale()), { dateStyle: "medium", timeStyle: "short" }));
  // Keep the chosen length in step with the saved one once the vault loads.
  createEffect(on(meditation.ready, (r) => { if (r) setLen(meditation.state.minutes || 5); }));

  return (
    <div class="page wb-page med-page">
      <header class="page-head">
        <h1>{t("view-meditation")}</h1>
        <button class="icon-btn" title={t("med-settings")} aria-label={t("med-settings")} onClick={() => setShowSettings(true)}><Settings2 /></button>
      </header>

      <section class="card glass med-hero">
        <Ring fraction={goal() ? today() / goal() : today() > 0 ? 1 : 0}>
          <span class="med-clock" dir="ltr">{clock(len() * 60)}</span>
          <span class="muted sm">{goal() ? t("med-goal-progress", { done: fmtNum(Math.round(today())), goal: fmtNum(goal()) }) : t("med-today-total", { time: fmtMinutes(today()) })}</span>
        </Ring>
        <div class="med-pick">
          <div class="chip-grid med-presets" role="group" aria-label={t("med-length")}>
            <For each={PRESETS}>{(m) => <button class="chip" aria-pressed={len() === m} onClick={() => setLen(m)}>{t("wb-min", { n: fmtNum(m) })}</button>}</For>
          </div>
          <Stepper value={len()} min={1} max={180} label={t("med-length")} suffix={t("wb-min-unit")} onChange={setLen} />
          <button class="btn primary med-start" onClick={() => startMeditation(len())}><Play />{t("med-start")}</button>
        </div>
      </section>

      <section class="wb-stats">
        <Stat label={t("wb-today")} value={fmtMinutes(today())} />
        <Stat label={t("wb-streak")} value={t("wb-days", { count: streak() })} />
        <Stat label={t("wb-best-streak")} value={t("wb-days", { count: best() })} />
        <Stat label={t("med-total")} value={fmtMinutes(total())} hint={t("med-sessions", { count: meditation.state.sessions.length })} />
      </section>

      <section class="card glass">
        <h2 class="section-title">{t("med-history")}</h2>
        <Heatmap values={byDay()} scale={goal()} label={t("med-history")} describe={(c) => fmtMinutes(c.value)} />
      </section>

      <section class="card glass">
        <div class="wb-section-head">
          <h2 class="section-title">{t("med-recent")}</h2>
          <button class="btn sm" onClick={() => setShowAdd(true)}><Plus />{t("med-add-time")}</button>
        </div>
        <ul class="wb-list">
          <For each={recent()} fallback={<li class="muted sm">{t("med-empty")}</li>}>
            {(s) => (
              <li class="wb-list-row">
                <Flower2 aria-hidden="true" />
                <span class="wb-grow">{fmtWhen().format(new Date(s.start))}</span>
                <strong>{fmtMinutes(s.seconds / 60)}</strong>
                <button class="icon-btn sm" title={t("action-delete")} aria-label={t("action-delete")} onClick={() => deleteSession(s.id)}><Trash2 /></button>
              </li>
            )}
          </For>
        </ul>
      </section>

      <Show when={session()}><SessionPage /></Show>
      <Show when={justFinished() !== null && !session()}><FinishedPage minutes={justFinished()!} /></Show>
      <Show when={showSettings()}><SettingsModal onClose={() => setShowSettings(false)} /></Show>
      <Show when={showAdd()}><AddTimeModal onClose={() => setShowAdd(false)} /></Show>
    </div>
  );
}
