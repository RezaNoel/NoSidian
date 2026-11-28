// Meditation: a calm timer with a bell, an optional background sound and a
// log of every session. The log lives in the vault (`.nosidian/meditation.json`)
// so it travels with the vault when it is synced.
import { createRoot, createSignal } from "solid-js";
import { focusAudio } from "../core/utils/audio";
import type { SoundChannel } from "../core/types";
import { minutesByDay, newId, secondsLeft, type MeditationSession } from "../core/wellbeing";
import { t } from "../i18n";
import { vaultDoc } from "./persist";
import { toast } from "./ui";
import { cancelAt, notifyAt } from "./reminders";

export interface MeditationDoc {
  /** Last chosen length, minutes. */
  minutes: number;
  /** Daily goal in minutes; 0 means no goal. */
  goal: number;
  /** A soft bell every N minutes during a session; 0 is off. */
  intervalBell: number;
  sound: SoundChannel | "none";
  soundVolume: number;
  /** Daily reminder, "HH:MM" or "". */
  reminder: string;
  sessions: MeditationSession[];
}

export const meditation = vaultDoc<MeditationDoc>("meditation", () => ({
  minutes: 5, goal: 10, intervalBell: 0, sound: "none", soundVolume: 0.5, reminder: "", sessions: [],
}));

export const meditationMinutes = () => minutesByDay(meditation.state.sessions);

interface Running { planned: number; startedAt: number; endsAt: number; pausedLeft: number | null }

const live = createRoot(() => {
  const [run, setRun] = createSignal<Running | null>(null);
  const [left, setLeft] = createSignal(0);
  const [done, setDone] = createSignal<number | null>(null);
  return { run, setRun, left, setLeft, done, setDone };
});

/** The session in progress, if any. */
export const session = live.run;
/** Seconds left in the session in progress. */
export const sessionLeft = live.left;
/** Minutes just completed; shown on the finish screen until dismissed. */
export const justFinished = live.done;
export const dismissFinished = () => live.setDone(null);

let handle: ReturnType<typeof setInterval> | undefined;
let lastBell = 0;
const END_NOTE = 0x4d454400; // id of the "session over" notification on phones

function soundOn(on: boolean) {
  const ch = meditation.state.sound;
  if (ch !== "none") focusAudio.setVolume(ch, on ? meditation.state.soundVolume : 0);
}

function tick() {
  const r = live.run();
  if (!r || r.pausedLeft !== null) return;
  const left = secondsLeft(r.endsAt, Date.now());
  live.setLeft(left);
  const every = meditation.state.intervalBell * 60;
  const elapsed = r.planned - left;
  if (every > 0 && left > 0 && elapsed >= every && Math.floor(elapsed / every) > lastBell) {
    lastBell = Math.floor(elapsed / every);
    focusAudio.playChime();
  }
  if (left <= 0) finish(r.planned);
}

export function startMeditation(minutes: number): void {
  const m = Math.max(1, Math.min(180, Math.round(minutes)));
  meditation.update((d) => { d.minutes = m; });
  const now = Date.now();
  live.setRun({ planned: m * 60, startedAt: now, endsAt: now + m * 60_000, pausedLeft: null });
  live.setLeft(m * 60);
  live.setDone(null);
  lastBell = 0;
  focusAudio.playChime();
  soundOn(true);
  clearInterval(handle);
  // The end time is fixed, so a phone that sleeps through the session still
  // finishes at the right moment, and a notification marks the end.
  handle = setInterval(tick, 500);
  void notifyAt(END_NOTE, t("med-done-title"), t("med-done-body", { minutes: m }), new Date(now + m * 60_000));
}

export function pauseMeditation(): void {
  const r = live.run();
  if (!r || r.pausedLeft !== null) return;
  live.setRun({ ...r, pausedLeft: secondsLeft(r.endsAt, Date.now()) });
  soundOn(false);
  void cancelAt(END_NOTE);
}

export function resumeMeditation(): void {
  const r = live.run();
  if (!r || r.pausedLeft === null) return;
  const endsAt = Date.now() + r.pausedLeft * 1000;
  live.setRun({ ...r, endsAt, pausedLeft: null });
  soundOn(true);
  void notifyAt(END_NOTE, t("med-done-title"), t("med-done-body", { minutes: Math.round(r.planned / 60) }), new Date(endsAt));
}

function record(seconds: number, startedAt: number) {
  meditation.update((d) => { d.sessions.push({ id: newId(), start: startedAt, seconds: Math.round(seconds) }); });
}

function finish(seconds: number) {
  const r = live.run();
  clearInterval(handle);
  soundOn(false);
  live.setRun(null);
  if (!r) return;
  focusAudio.playChime();
  record(seconds, r.startedAt);
  live.setDone(Math.round(seconds / 60));
}

/** End now. Time already sat is kept when it is at least half a minute. */
export function stopMeditation(keep = true): void {
  const r = live.run();
  if (!r) return;
  const left = r.pausedLeft ?? secondsLeft(r.endsAt, Date.now());
  const sat = r.planned - left;
  void cancelAt(END_NOTE);
  clearInterval(handle);
  soundOn(false);
  live.setRun(null);
  if (keep && sat >= 30) {
    record(sat, r.startedAt);
    toast(t("med-saved", { minutes: Math.max(1, Math.round(sat / 60)) }));
  }
}

export function deleteSession(id: string): void {
  meditation.update((d) => { d.sessions = d.sessions.filter((s) => s.id !== id); });
}

/** Add time sat away from the app. */
export function logManual(minutes: number, when: Date): void {
  if (!(minutes > 0)) return;
  record(Math.round(minutes * 60), when.getTime());
}
