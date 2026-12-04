// Habits: checkbox habits and counters (glasses of water...), with days of
// the week and reminder times. Kept in the vault (`.nosidian/habits.json`).
import { dayKey, habitTarget, newId, type Habit } from "../core/wellbeing";
import { vaultDoc } from "./persist";

export interface HabitsDoc {
  habits: Habit[];
  /** habit id -> day key -> count done that day. */
  log: Record<string, Record<string, number>>;
}

export const habits = vaultDoc<HabitsDoc>("habits", () => ({ habits: [], log: {} }));

export const HABIT_COLORS = ["#3b7ddd", "#2f9e8f", "#4f9a3a", "#c08a1e", "#d0602f", "#c9476b", "#8a63d2", "#6b7280"];

export function newHabit(p: Partial<Habit> = {}): Habit {
  return {
    id: newId(), name: "", icon: "check", color: HABIT_COLORS[0], kind: "check", target: 1, unit: "",
    days: [], reminders: [], archived: false, created: dayKey(new Date()), ...p,
  };
}

export function saveHabit(h: Habit): void {
  habits.update((d) => {
    const i = d.habits.findIndex((x) => x.id === h.id);
    const clean = { ...h, name: h.name.trim().slice(0, 80), unit: h.unit.trim().slice(0, 24), target: habitTarget(h), days: [...h.days].sort(), reminders: [...new Set(h.reminders)].sort() };
    if (i >= 0) d.habits[i] = clean;
    else d.habits.push(clean);
  });
}

export function deleteHabit(id: string): void {
  habits.update((d) => {
    d.habits = d.habits.filter((x) => x.id !== id);
    delete d.log[id];
  });
}

export function moveHabit(id: string, to: number): void {
  habits.update((d) => {
    const from = d.habits.findIndex((x) => x.id === id);
    if (from < 0) return;
    const [h] = d.habits.splice(from, 1);
    d.habits.splice(Math.max(0, Math.min(d.habits.length, to)), 0, h);
  });
}

export const habitValue = (id: string, key: string) => habits.state.log[id]?.[key] ?? 0;

/** Set a day's count (0 clears it). */
export function setHabitValue(id: string, key: string, value: number): void {
  habits.update((d) => {
    const v = Math.max(0, Math.min(999, Math.round(value)));
    const day = (d.log[id] ??= {});
    if (v) day[key] = v;
    else delete day[key];
  });
}

/** Tick or untick a checkbox habit, or add to a counter (counters may go past the target). */
export function bumpHabit(h: Habit, key: string, by = 1): void {
  const cur = habitValue(h.id, key);
  if (h.kind === "check") setHabitValue(h.id, key, cur ? 0 : 1);
  else setHabitValue(h.id, key, cur + by);
}
