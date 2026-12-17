// Daily notes: one note per day in the daily folder, named with the chosen
// format and created from an optional template note.
import { formatDailyName, isoDate, type DailyNameContext } from "../lib/dates";
import { settings } from "./settings";
import { personal } from "./personal";
import { pref } from "./prefs";
import { contents, createNote, ensureLoaded, openNote, setContent, tree } from "./vault";
import { updateProfile } from "./workspace";

/** Language and birthday for names like "Thursday" or "day 12,000 of life". */
export const dailyNameContext = (): DailyNameContext => ({ lang: settings.language ?? "en", birthday: personal.state.birthday });

export function dailyPath(date: Date): string {
  const folder = pref("dailyFolder").replace(/^\/+|\/+$/g, "");
  const name = `${formatDailyName(date, pref("dailyFormat"), dailyNameContext())}.md`;
  return folder ? `${folder}/${name}` : name;
}

/** Set of daily-note paths that exist, for the calendar dots. */
export const existingPaths = () => new Set(tree.notes.map((n) => n.path));

export async function openDailyNote(date: Date): Promise<void> {
  const path = dailyPath(date);
  if (existingPaths().has(path)) {
    openNote(path);
    if (pref("dailyTasks")) void addDayTasks(date, path);
    return;
  }
  const slash = path.lastIndexOf("/");
  const folder = slash >= 0 ? path.slice(0, slash) : undefined;
  const title = path.slice(slash + 1, -3);
  let body = `# ${title}\n\n`;
  const tpl = pref("dailyTemplate");
  if (tpl && existingPaths().has(tpl)) {
    // The template's questions are asked here too; cancelling makes no note.
    const { fillFromTemplate } = await import("./templates");
    const filled = await fillFromTemplate(tpl, title, folder ?? "", date);
    if (filled === null) return;
    body = filled;
  }
  const made = await createNote(title, folder, body);
  if (made && pref("dailyTasks")) void addDayTasks(date, made);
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
  if (screen === "daily" || pref("dailyOnStartup")) return openDailyNote(new Date());
  if (screen === "empty") updateProfile((p) => { p.activeTab = null; });
  if (screen === "dashboard") { const { openView } = await import("./views"); await openView("dashboard"); }
}
