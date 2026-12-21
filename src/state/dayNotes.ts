// Notes of a calendar day: the daily note, notes whose front matter dates them
// to that day (date:, created:…), and notes whose files were made that day.
// Also the templates the calendar offers for a day, each with its own folder,
// and making a note from one of them for that day.
import { createMemo, createRoot, on, untrack } from "solid-js";
import { noteDates } from "../core/dayNotes";
import { inFolder } from "../core/templates";
import { isoDate } from "../lib/dates";
import { noteTitle } from "../lib/markdown";
import { dailyPath } from "./daily";
import { pref, setPref } from "./prefs";
import { contents, ensureLoadedMany, textRev, tree, vault } from "./vault";

/** A template the calendar offers: where its notes go and how they are named. */
export interface DayTemplate {
  template: string;
  /** Folder for the notes ("" = the template's own output folder). */
  folder: string;
  /** File name pattern ("" = the template's own, or ask with the template name and the date). */
  name: string;
}

export function parseDayTemplates(json: string): DayTemplate[] {
  try {
    const raw = JSON.parse(json || "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter((x) => x && typeof x.template === "string" && x.template)
      .map((x) => ({ template: x.template, folder: typeof x.folder === "string" ? x.folder : "", name: typeof x.name === "string" ? x.name : "" }));
  } catch {
    return [];
  }
}

const list = createRoot(() => createMemo(() => parseDayTemplates(pref("calendarTemplates"))));
/** Every template set for the calendar, also ones whose note was deleted (settings show those). */
export const dayTemplates = list;
/** The calendar's templates whose notes still exist. */
export const usableDayTemplates = () => {
  const have = new Set(tree.notes.map((n) => n.path));
  return dayTemplates().filter((d) => have.has(d.template));
};
export function setDayTemplates(next: DayTemplate[]): void {
  setPref("calendarTemplates", next.length ? JSON.stringify(next) : "");
}

const folderOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
const ymdLocal = (ms: number) => isoDate(new Date(ms));

/** Folders whose notes are read for their dates: the daily folder and the calendar templates' folders. */
async function dayFolders(): Promise<string[]> {
  const { ruleFor } = await import("./templates");
  const out = new Set<string>([pref("dailyFolder").replace(/^\/+|\/+$/g, "")]);
  for (const d of dayTemplates()) out.add((d.folder || ruleFor(d.template).target).replace(/^\/+|\/+$/g, ""));
  return [...out];
}

let loadedKey = "";
/**
 * Read the notes in the daily folder and the calendar templates' folders so
 * their dates are known (notes elsewhere count once they are open or loaded
 * by another view). Large folders are skipped beyond a few thousand notes.
 */
export async function loadDayNotes(): Promise<void> {
  const folders = await dayFolders();
  // The vault root holds everything; reading the whole vault here would be too much.
  const roots = folders.filter(Boolean);
  const paths = tree.notes.filter((n) => n.kind === "markdown" && roots.some((f) => inFolder(folderOf(n.path), f))).map((n) => n.path).slice(0, 4000);
  const key = `${vault()?.root ?? ""}|${roots.join("|")}|${paths.length}`;
  if (key === loadedKey) return;
  loadedKey = key;
  await ensureLoadedMany(paths);
}

const index = createRoot(() => {
  const cache = new Map<string, { text: string; dates: string[] }>();
  /** Day → notes dated to it by their front matter (and every dated note). */
  const dated = createMemo(on([textRev, () => tree.notes.length, () => pref("templatesFolder")], () => untrack(() => {
    const tpl = pref("templatesFolder").replace(/^\/+|\/+$/g, "");
    const out = new Map<string, string[]>();
    const any = new Set<string>();
    const seen = new Set<string>();
    for (const n of tree.notes) {
      if (n.kind !== "markdown") continue;
      const text = contents[n.path];
      if (text === undefined || (tpl && inFolder(folderOf(n.path), tpl))) continue;
      seen.add(n.path);
      let hit = cache.get(n.path);
      if (!hit || hit.text !== text) { hit = { text, dates: noteDates(text) }; cache.set(n.path, hit); }
      for (const d of hit.dates) out.set(d, [...(out.get(d) ?? []), n.path]);
      if (hit.dates.length) any.add(n.path);
    }
    for (const p of [...cache.keys()]) if (!seen.has(p)) cache.delete(p);
    return { byDay: out, any };
  })));
  /** Day → notes whose files were made that day. */
  const made = createMemo(() => {
    const tpl = pref("templatesFolder").replace(/^\/+|\/+$/g, "");
    const out = new Map<string, string[]>();
    for (const n of tree.notes) {
      if (n.kind !== "markdown" || !n.created || (tpl && inFolder(folderOf(n.path), tpl))) continue;
      const d = ymdLocal(n.created);
      out.set(d, [...(out.get(d) ?? []), n.path]);
    }
    return out;
  });
  const paths = createMemo(() => new Set(tree.notes.map((n) => n.path)));
  return { dated, made, paths };
});

export interface DayNotes {
  /** The daily note, when it exists under its usual name. */
  daily?: string;
  /** Notes dated to the day (the daily note first when it is one of them). */
  dated: string[];
  /** Notes whose files were made that day and that no property dates to a day (those show on their own day). */
  made: string[];
}

const byTitle = (a: string, b: string) => noteTitle(a).localeCompare(noteTitle(b));

/** The notes of one day. */
export function notesOn(day: Date): DayNotes {
  const key = isoDate(day);
  const dp = dailyPath(day);
  const daily = index.paths().has(dp) ? dp : undefined;
  const dated = [...new Set([...(daily ? [daily] : []), ...(index.dated().byDay.get(key) ?? []).slice().sort(byTitle)])];
  const taken = new Set(dated);
  const made = pref("calendarMadeNotes") ? (index.made().get(key) ?? []).filter((p) => !taken.has(p) && !index.dated().any.has(p)).sort(byTitle) : [];
  return { daily, dated, made };
}

/** True when a day has a note of its own (daily or dated), for the calendar dot. */
export function hasDayNote(day: Date): boolean {
  return index.paths().has(dailyPath(day)) || (index.dated().byDay.get(isoDate(day))?.length ?? 0) > 0;
}

/** Make a note from a calendar template for `day`, in that template's folder. */
export async function newForDay(entry: DayTemplate, day: Date): Promise<string | null> {
  const { newFromTemplate } = await import("./templates");
  return newFromTemplate(entry.template, entry.folder || undefined, {
    date: day,
    name: entry.name,
    initialName: `${noteTitle(entry.template)} ${isoDate(day)}`,
  });
}
