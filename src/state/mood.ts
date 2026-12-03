// Daily mood log: one entry per day with a mood level, feelings, reasons and
// a note. Kept in the vault (`.nosidian/mood.json`).
import type { MoodEntry, MoodLevel } from "../core/wellbeing";
import { vaultDoc } from "./persist";

export interface MoodDoc {
  entries: Record<string, MoodEntry>;
  /** Reasons and feelings the user added beyond the built-in ones. */
  customReasons: string[];
  customFeelings: string[];
  /** Evening reminder, "HH:MM" or "". */
  reminder: string;
}

export const mood = vaultDoc<MoodDoc>("mood", () => ({ entries: {}, customReasons: [], customFeelings: [], reminder: "" }));

/** Built-in feelings, grouped from pleasant to unpleasant. Stored by id. */
export const FEELINGS = [
  "happy", "grateful", "calm", "excited", "proud", "loved", "hopeful",
  "tired", "bored", "anxious", "stressed", "sad", "lonely", "angry",
] as const;

/** Built-in reasons (what affected the day). Stored by id. */
export const REASONS = [
  "work", "study", "family", "friends", "partner", "health", "sleep",
  "exercise", "food", "weather", "money", "hobbies", "news", "travel",
] as const;

export const isBuiltinFeeling = (id: string): id is (typeof FEELINGS)[number] => (FEELINGS as readonly string[]).includes(id);
export const isBuiltinReason = (id: string): id is (typeof REASONS)[number] => (REASONS as readonly string[]).includes(id);

export function saveMood(key: string, entry: Omit<MoodEntry, "at">): void {
  mood.update((d) => { d.entries[key] = { ...entry, at: Date.now() }; });
}

export function deleteMood(key: string): void {
  mood.update((d) => { delete d.entries[key]; });
}

export function addCustom(kind: "reason" | "feeling", text: string): string | null {
  const v = text.trim().slice(0, 40);
  if (!v) return null;
  mood.update((d) => {
    const list = kind === "reason" ? d.customReasons : d.customFeelings;
    if (!list.some((x) => x.toLowerCase() === v.toLowerCase())) list.push(v);
  });
  return v;
}

export function removeCustom(kind: "reason" | "feeling", text: string): void {
  mood.update((d) => {
    if (kind === "reason") d.customReasons = d.customReasons.filter((x) => x !== text);
    else d.customFeelings = d.customFeelings.filter((x) => x !== text);
  });
}

export type { MoodEntry, MoodLevel };
