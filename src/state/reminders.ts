// Reminders for habits, the mood log, meditation and flashcard reviews.
// On phones they are scheduled with the system (they fire even when the app
// is closed). On the desktop the app checks every half minute while it runs
// and sends a system notification; a habit already done today stays quiet.
import { createEffect, createRoot, on } from "solid-js";
import { dayKey, isDone, isDue, timeCrossed, validTime } from "../core/wellbeing";
import { t } from "../i18n";
import { habits, habitValue } from "./habits";
import { meditation } from "./meditation";
import { enabledModules } from "./modules";
import { mood } from "./mood";
import { dueCount, srs } from "./srs";
import { dueNoteCount } from "./noteReview";
import { settings } from "./settings";
import { isDesktopApp, toast } from "./ui";

interface Spec { key: string; title: string; body: string; time: string; days: number[]; quiet?: () => boolean }

const inTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
/** Phones schedule with the system; everything else runs the in-app loop. */
const scheduled = () => inTauri() && !isDesktopApp;

function specs(): Spec[] {
  const mods = enabledModules(settings.experienceLevel, settings.moduleOverrides);
  const out: Spec[] = [];
  if (mods.has("habits") && habits.ready()) {
    for (const h of habits.state.habits) {
      if (h.archived) continue;
      for (const time of h.reminders) {
        if (!validTime(time)) continue;
        out.push({
          key: `habit:${h.id}:${time}`, time, days: [...h.days],
          title: h.name || t("view-habits"),
          body: h.kind === "count" ? t("habit-remind-count", { goal: `${h.target} ${h.unit}`.trim() }) : t("habit-remind"),
          quiet: () => isDone(h, habitValue(h.id, dayKey(new Date()))),
        });
      }
    }
  }
  if (mods.has("mood-log") && mood.ready() && validTime(mood.state.reminder)) {
    out.push({ key: "mood", time: mood.state.reminder, days: [], title: t("view-mood"), body: t("mood-remind"), quiet: () => !!mood.state.entries[dayKey(new Date())] });
  }
  if (mods.has("meditation") && meditation.ready() && validTime(meditation.state.reminder)) {
    out.push({ key: "meditation", time: meditation.state.reminder, days: [], title: t("view-meditation"), body: t("med-remind") });
  }
  if (mods.has("flashcards") && srs.ready() && validTime(srs.state.reminder ?? "")) {
    out.push({
      key: "flashcards", time: srs.state.reminder!, days: [], title: t("view-flashcards"),
      body: scheduled() ? t("srs-remind") : t("srs-remind-count", { cards: dueCount(), notes: dueNoteCount() }),
      // Quiet when nothing is due (the desktop loop checks; phones always ring).
      quiet: () => dueCount() + dueNoteCount() === 0,
    });
  }
  return out;
}

// ---------- notifications ----------

type Plugin = typeof import("@tauri-apps/plugin-notification");
let plugin: Promise<Plugin> | null = null;
const getPlugin = () => (plugin ??= import("@tauri-apps/plugin-notification"));

/** Ask for permission to notify; true when allowed. */
export async function ensureNotifyPermission(): Promise<boolean> {
  try {
    if (inTauri()) {
      const p = await getPlugin();
      if (await p.isPermissionGranted()) return true;
      return (await p.requestPermission()) === "granted";
    }
    if (typeof Notification === "undefined") return false;
    if (Notification.permission === "granted") return true;
    if (Notification.permission === "denied") return false;
    return (await Notification.requestPermission()) === "granted";
  } catch {
    return false;
  }
}

async function notifyNow(title: string, body: string): Promise<void> {
  toast(`${title}: ${body}`);
  try {
    if (inTauri()) {
      const p = await getPlugin();
      if (await p.isPermissionGranted()) p.sendNotification({ title, body });
    } else if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification(title, { body });
    }
  } catch { /* the toast is enough */ }
}

/** A one-off notification at a set time (phones only; the desktop app chimes itself). */
export async function notifyAt(id: number, title: string, body: string, at: Date): Promise<void> {
  if (!scheduled()) return;
  try {
    if (!(await ensureNotifyPermission())) return;
    const p = await getPlugin();
    await p.cancel([id]).catch(() => undefined);
    p.sendNotification({ id, title, body, schedule: p.Schedule.at(at, false, true) });
  } catch { /* not fatal */ }
}

export async function cancelAt(id: number): Promise<void> {
  if (!scheduled()) return;
  try { await (await getPlugin()).cancel([id]); } catch { /* not fatal */ }
}

// ---------- phones: system schedule ----------

const STORE = "nosidian-reminder-ids";
/** Stable positive 31-bit id for a reminder (and weekday). */
export function reminderId(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h >>> 1) % 0x3fffffff) + 1;
}

async function reschedule(list: Spec[]): Promise<void> {
  let old: number[] = [];
  try { old = JSON.parse(localStorage.getItem(STORE) ?? "[]"); } catch { old = []; }
  try {
    const p = await getPlugin();
    if (old.length) await p.cancel(old).catch(() => undefined);
    const ids: number[] = [];
    if (list.length && (await p.isPermissionGranted())) {
      for (const s of list) {
        const [hour, minute] = s.time.split(":").map(Number);
        // One repeating alarm per weekday, or one daily alarm.
        for (const day of s.days.length ? s.days : [null]) {
          const id = reminderId(`${s.key}:${day ?? "*"}`);
          ids.push(id);
          p.sendNotification({ id, title: s.title, body: s.body, schedule: p.Schedule.interval(day === null ? { hour, minute, second: 0 } : { weekday: day + 1, hour, minute, second: 0 }, true) });
        }
      }
    }
    localStorage.setItem(STORE, JSON.stringify(ids));
  } catch { /* scheduling is best effort */ }
}

// ---------- desktop: in-app loop ----------

let last = new Date();
function check() {
  const now = new Date();
  if (now.getTime() - last.getTime() > 10 * 60_000) last = new Date(now.getTime() - 60_000); // woke from sleep: no flood of old reminders
  for (const s of specs()) {
    if (!timeCrossed(s.time, last, now)) continue;
    if (s.days.length && !isDue({ days: s.days }, now)) continue;
    if (s.quiet?.()) continue;
    void notifyNow(s.title, s.body);
  }
  last = now;
}

let installed = false;
export function installReminders(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  if (scheduled()) {
    createRoot(() => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const sig = () => (habits.ready() && mood.ready() && meditation.ready() ? "r" : "") + JSON.stringify(specs().map(({ key, title, body, time, days }) => [key, title, body, time, days]));
      createEffect(on(sig, () => {
        // Wait for every document: rescheduling from half-loaded data would drop reminders.
        if (!habits.ready() || !mood.ready() || !meditation.ready()) return;
        const list = specs();
        clearTimeout(timer);
        timer = setTimeout(() => void reschedule(list), 1500);
      }));
    });
  } else {
    setInterval(check, 30_000);
  }
}
