// Daily notes: one note per day in the daily folder, named with the chosen
// format and created from an optional template note.
import { dailyNamePath, isoDate, type DailyNameContext } from "../lib/dates";
import { settings } from "./settings";
import { personal } from "./personal";
import { pref } from "./prefs";
import { contents, createNote, ensureLoaded, ensureLoadedMany, openNote, setContent, tree } from "./vault";
import { updateProfile } from "./workspace";

/** Language and birthday for names like "Thursday" or "day 12,000 of life". */
export const dailyNameContext = (): DailyNameContext => ({ lang: settings.language ?? "en", birthday: personal.state.birthday, persianDigits: pref("dailyPersianDigits") });

/** Daily note name from the settings, with the folders the pattern makes (no daily folder, no .md). */
export const dailyName = (date: Date, pattern = pref("dailyFormat")): string => dailyNamePath(date, pattern, dailyNameContext(), pref("dailyFolders"));

export function dailyPath(date: Date): string {
  const folder = pref("dailyFolder").replace(/^\/+|\/+$/g, "");
  const name = `${dailyName(date)}.md`;
  return folder ? `${folder}/${name}` : name;
}

/** Set of daily-note paths that exist, for the calendar dots. */
export const existingPaths = () => new Set(tree.notes.map((n) => n.path));

/**
 * A daily note that was renamed (a template's tp.file.rename, say "Day 8358 ·
 * Monday"): a note in the same folder whose front matter has `date:` that
 * day, or the daily name among its aliases.
 */
async function renamedDaily(path: string, date: Date): Promise<string | undefined> {
  const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  const title = path.slice(path.lastIndexOf("/") + 1, -3);
  const here = tree.notes.filter((n) => n.kind === "markdown" && (n.path.includes("/") ? n.path.slice(0, n.path.lastIndexOf("/")) : "") === folder).map((n) => n.path);
  if (!here.length || here.length > 5000) return undefined;
  await ensureLoadedMany(here);
  const iso = isoDate(date);
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const byDate = new RegExp(`^date:\\s*["']?${esc(iso)}["']?\\s*$`, "m");
  const byAlias = new RegExp(`^aliases:.*["'\\[\\s,]${esc(title)}["'\\],\\s]|^\\s*-\\s*["']?${esc(title)}["']?\\s*$`, "m");
  return here.find((p) => {
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(contents[p] ?? "")?.[1];
    return !!fm && (byDate.test(fm) || byAlias.test(fm));
  });
}

/** The day's note, made when it is missing; gives its path. With `open` off it stays in the background. */
export async function openDailyNote(date: Date, open = true): Promise<string | null> {
  const path = dailyPath(date);
  const found = existingPaths().has(path) ? path : await renamedDaily(path, date);
  if (found) {
    if (open) openNote(found);
    if (pref("dailyTasks")) void addDayTasks(date, found);
    return found;
  }
  const slash = path.lastIndexOf("/");
  const folder = slash >= 0 ? path.slice(0, slash) : undefined;
  const title = path.slice(slash + 1, -3);
  let body = `# ${title}\n\n`;
  let cursor = -1;
  let name = title;
  let where = folder;
  let created: ((path: string | null) => void) | undefined;
  const tpl = pref("dailyTemplate");
  if (tpl && existingPaths().has(tpl)) {
    // The template's questions are asked here too; cancelling makes no note.
    const { fillFromTemplate } = await import("./templates");
    const filled = await fillFromTemplate(tpl, title, folder ?? "", date);
    if (filled === null) return null;
    body = filled.text;
    cursor = filled.at;
    created = filled.created;
    // Templater code may have asked for another name or folder.
    if (filled.title) name = filled.title;
    if (filled.folder !== undefined) where = filled.folder || undefined;
  }
  const made = await createNote(name, where, body, open, name !== title || where !== folder);
  created?.(made);
  if (made && open && cursor >= 0) void import("./templates").then((m) => m.placeCursor(made, cursor));
  if (made && pref("dailyTasks")) void addDayTasks(date, made);
  return made;
}

/** Put the day's tasks (due or scheduled that day) into its daily note, once each. */
async function addDayTasks(date: Date, path: string): Promise<void> {
  const [{ allTasks }, { injectDueTasksIntoDailyNote }, { t }] = await Promise.all([import("./projects"), import("../core/projectEngine"), import("../i18n")]);
  await ensureLoaded(path);
  const r = injectDueTasksIntoDailyNote(contents[path] ?? "", isoDate(date), allTasks(), t("daily-tasks-heading"));
  if (r.injectedCount) setContent(path, r.content);
}

/** Apply the startup preference after a vault opens. */
export async function applyStartup(): Promise<void> {
  const screen = pref("startup");
  if (screen === "daily" || pref("dailyOnStartup")) return void (await openDailyNote(new Date()));
  if (screen === "empty") updateProfile((p) => { p.activeTab = null; });
  if (screen === "dashboard") { const { openView } = await import("./views"); await openView("dashboard"); }
}
