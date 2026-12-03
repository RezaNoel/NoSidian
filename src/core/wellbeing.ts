// Pure helpers for the meditation, mood and habit trackers: day keys, heat
// map grids, streaks, habit progress and mood summaries. No state, no DOM.

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The local date of a YYYY-MM-DD key (midnight). */
export function keyDate(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

// ---------- Heat map ----------

export interface HeatCell { key: string; date: Date; value: number; level: 0 | 1 | 2 | 3 | 4; future: boolean }

/** Intensity 0..4 of a value against a scale (a daily goal, or the busiest day). */
export function heatLevel(value: number, scale: number): HeatCell["level"] {
  if (!(value > 0)) return 0;
  if (!(scale > 0)) return 4;
  return Math.max(1, Math.min(4, Math.ceil((value / scale) * 4))) as HeatCell["level"];
}

/**
 * Columns of 7 days (one per week, oldest first) ending with the week that
 * holds `today`. Rows start on `weekStart` (0 = Sunday). Days after today are
 * marked `future`. `scale` 0 means "relative to the busiest day shown".
 */
export function heatGrid(values: Record<string, number>, today: Date, weeks: number, weekStart: number, scale = 0): HeatCell[][] {
  const n = Math.max(1, Math.floor(weeks));
  const lead = (today.getDay() - weekStart + 7) % 7;
  const start = addDays(today, -lead - (n - 1) * 7);
  const todayKey = dayKey(today);
  const raw: { key: string; date: Date; value: number; future: boolean }[] = [];
  let past = false;
  for (let i = 0; i < n * 7; i++) {
    const date = addDays(start, i);
    const key = dayKey(date);
    raw.push({ key, date, value: past ? 0 : values[key] ?? 0, future: past });
    if (key === todayKey) past = true;
  }
  const max = scale > 0 ? scale : Math.max(0, ...raw.map((c) => c.value));
  const cols: HeatCell[][] = [];
  for (let w = 0; w < n; w++) cols.push(raw.slice(w * 7, w * 7 + 7).map((c) => ({ ...c, level: c.future ? 0 : heatLevel(c.value, max) })));
  return cols;
}

// ---------- Streaks ----------

/**
 * Days in a row with a value, ending today. A today that is still empty does
 * not break the streak (the day is not over yet), so it counts from yesterday.
 */
export function currentStreak(has: (key: string) => boolean, today: Date): number {
  let d = has(dayKey(today)) ? today : addDays(today, -1);
  let n = 0;
  while (has(dayKey(d)) && n < 100000) { n++; d = addDays(d, -1); }
  return n;
}

/** Longest run of consecutive day keys in a set. */
export function longestStreak(keys: Iterable<string>): number {
  const sorted = [...new Set(keys)].sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const k of sorted) {
    run = prev && dayKey(addDays(keyDate(prev), 1)) === k ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  }
  return best;
}

// ---------- Meditation ----------

export interface MeditationSession { id: string; /** Start time, ms since epoch. */ start: number; seconds: number }

/** Minutes per day (rounded to tenths) from a list of sessions. */
export function minutesByDay(sessions: MeditationSession[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of sessions) {
    const k = dayKey(new Date(s.start));
    out[k] = (out[k] ?? 0) + s.seconds / 60;
  }
  for (const k of Object.keys(out)) out[k] = Math.round(out[k] * 10) / 10;
  return out;
}

/** Seconds left in a session that ends at `endsAt` (ms). Never negative. */
export const secondsLeft = (endsAt: number, now: number) => Math.max(0, Math.ceil((endsAt - now) / 1000));

// ---------- Habits ----------

export type HabitKind = "check" | "count";

export interface Habit {
  id: string;
  name: string;
  icon: string;
  color: string;
  kind: HabitKind;
  /** Times per day for a counter; 1 for a checkbox habit. */
  target: number;
  /** Counter unit, such as "glasses". */
  unit: string;
  /** Days of the week it is due (0 = Sunday). Empty means every day. */
  days: number[];
  /** Reminder times, "HH:MM" in local time. */
  reminders: string[];
  archived: boolean;
  /** Day it was created; days before it never count against it. */
  created: string;
}

export const habitTarget = (h: Pick<Habit, "kind" | "target">) => (h.kind === "count" ? Math.max(1, Math.floor(h.target) || 1) : 1);
export const isDue = (h: Pick<Habit, "days">, d: Date) => !h.days.length || h.days.includes(d.getDay());
export const isDone = (h: Pick<Habit, "kind" | "target">, value: number | undefined) => (value ?? 0) >= habitTarget(h);

/** Due days done in a row, ending today; days it is not due are skipped. */
export function habitStreak(h: Habit, log: Record<string, number>, today: Date): number {
  let d = today;
  let n = 0;
  if (isDue(h, d) && !isDone(h, log[dayKey(d)])) d = addDays(d, -1);
  for (let guard = 0; guard < 4000; guard++) {
    const k = dayKey(d);
    if (k < h.created && !isDone(h, log[k])) break;
    if (isDue(h, d)) {
      if (!isDone(h, log[k])) break;
      n++;
    } else if (isDone(h, log[k])) n++;
    d = addDays(d, -1);
  }
  return n;
}

/** Best run of done due days, from the habit's first day until today. */
export function habitBestStreak(h: Habit, log: Record<string, number>, today: Date): number {
  const first = [h.created, ...Object.keys(log)].sort()[0];
  let best = 0;
  let run = 0;
  for (let d = keyDate(first); dayKey(d) <= dayKey(today); d = addDays(d, 1)) {
    const k = dayKey(d);
    if (isDone(h, log[k])) best = Math.max(best, ++run);
    else if (isDue(h, d) && k !== dayKey(today)) run = 0;
  }
  return best;
}

/** Share (0..1) of due days done in the last `days` days, today included. */
export function habitRate(h: Habit, log: Record<string, number>, today: Date, days = 30): number {
  let due = 0;
  let done = 0;
  for (let i = 0; i < days; i++) {
    const d = addDays(today, -i);
    const k = dayKey(d);
    if (k < h.created) break;
    if (!isDue(h, d)) continue;
    // Today only counts once it is done, so the rate does not drop every morning.
    if (i === 0 && !isDone(h, log[k])) continue;
    due++;
    if (isDone(h, log[k])) done++;
  }
  return due ? done / due : 0;
}

// ---------- Reminders ----------

export const validTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const minutesOf = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

/**
 * Whether a daily "HH:MM" time fell in (from, to]. Used by the desktop
 * reminder loop, which checks every half minute while the app is open.
 */
export function timeCrossed(time: string, from: Date, to: Date): boolean {
  if (!validTime(time) || to <= from) return false;
  // Look at the time on each calendar day the window touches.
  for (let d = new Date(from.getFullYear(), from.getMonth(), from.getDate()); d <= to; d = addDays(d, 1)) {
    const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, minutesOf(time));
    if (at > from && at <= to) return true;
  }
  return false;
}

// ---------- Mood ----------

export type MoodLevel = 1 | 2 | 3 | 4 | 5;
export interface MoodEntry { mood: MoodLevel; feelings: string[]; reasons: string[]; note: string; /** Last change, ms. */ at: number }

export interface MoodSummary {
  days: number;
  average: number;
  /** Days per mood level, index 0 = level 1. */
  counts: [number, number, number, number, number];
  feelings: { id: string; count: number }[];
  /** Reasons by how often they came up, with the average mood on those days. */
  reasons: { id: string; count: number; average: number }[];
}

/** Summary of the entries whose day is in [fromKey, toKey]. */
export function summarizeMood(entries: Record<string, MoodEntry>, fromKey: string, toKey: string): MoodSummary {
  const counts: MoodSummary["counts"] = [0, 0, 0, 0, 0];
  const feel = new Map<string, number>();
  const why = new Map<string, { count: number; sum: number }>();
  let sum = 0;
  let days = 0;
  for (const [k, e] of Object.entries(entries)) {
    if (k < fromKey || k > toKey || !(e.mood >= 1 && e.mood <= 5)) continue;
    days++;
    sum += e.mood;
    counts[e.mood - 1]++;
    for (const f of new Set(e.feelings)) feel.set(f, (feel.get(f) ?? 0) + 1);
    for (const r of new Set(e.reasons)) {
      const w = why.get(r) ?? { count: 0, sum: 0 };
      w.count++;
      w.sum += e.mood;
      why.set(r, w);
    }
  }
  return {
    days,
    average: days ? sum / days : 0,
    counts,
    feelings: [...feel].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count || a.id.localeCompare(b.id)),
    reasons: [...why].map(([id, w]) => ({ id, count: w.count, average: w.sum / w.count })).sort((a, b) => b.count - a.count || a.id.localeCompare(b.id)),
  };
}

/** A short random id for habits and sessions. */
export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

// ---------- Habit statistics ----------

/** What one day looks like for a habit. */
export type HabitDayState = "done" | "partial" | "missed" | "off" | "today" | "future" | "before";

export function habitDayState(h: Habit, log: Record<string, number>, d: Date, today: Date): HabitDayState {
  const k = dayKey(d);
  const tk = dayKey(today);
  const v = log[k] ?? 0;
  if (k > tk) return "future";
  if (isDone(h, v)) return "done";
  if (k < h.created) return "before";
  if (!isDue(h, d)) return "off";
  if (v > 0) return "partial";
  return k === tk ? "today" : "missed";
}

/** Share (0..1) of the habits due on each day that were done, for the heat map of all habits. */
export function habitsDoneShare(list: Habit[], logs: Record<string, Record<string, number>>, today: Date, days: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (let i = 0; i < days; i++) {
    const d = addDays(today, -i);
    const k = dayKey(d);
    let due = 0;
    let done = 0;
    for (const h of list) {
      const s = habitDayState(h, logs[h.id] ?? {}, d, today);
      if (s === "before" || s === "off" || s === "future") continue;
      if (s === "today") continue;
      due++;
      if (s === "done") done++;
    }
    if (due) out[k] = done / due;
  }
  return out;
}

/** Done share (0..1) per weekday (0 = Sunday) over the last `days` days; -1 when never due. */
export function habitWeekdayRates(h: Habit, log: Record<string, number>, today: Date, days = 90): number[] {
  const due = [0, 0, 0, 0, 0, 0, 0];
  const done = [0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < days; i++) {
    const d = addDays(today, -i);
    const s = habitDayState(h, log, d, today);
    if (s === "before") break;
    if (s === "off" || s === "today" || s === "future") continue;
    due[d.getDay()]++;
    if (s === "done") done[d.getDay()]++;
  }
  return due.map((n, i) => (n ? done[i] / n : -1));
}
