// Right-click menus shared by the lists that show notes, tags and days:
// recent, starred, search results, links, the start page and the calendar.
import { CalendarCog, CalendarHeart, CalendarPlus, Copy, ExternalLink, FilePlus, FileText, Files, FolderSearch, Hash, Link, Pencil, Search, Star, Trash2, X } from "lucide-solid";
import { openMenu, type MenuItem } from "./ContextMenu";
import { revealInFiles } from "./FileTree";
import { siteMenuItems } from "./siteMenu";
import { t } from "../i18n";
import { openNote, toggleStar } from "../state/vault";
import { profile, updateProfile } from "../state/workspace";
import { askText, toast } from "../state/ui";
import { openDailyNote } from "../state/daily";
import { personal } from "../state/personal";
import { addGoogleEvent, googleStatus } from "../state/google";
import { ymd } from "../state/calendarMarks";
import { newForDay, usableDayTemplates } from "../state/dayNotes";
import { noteTitle } from "../lib/markdown";
import { isMobile, setDrawer } from "../state/ui";

const copy = (text: string) => void navigator.clipboard?.writeText(text).then(() => toast(t("copied")), () => toast(t("menu-failed")));

/** Menu for a note shown in a list. `extra` items go after the common ones. */
export function noteItemMenu(e: MouseEvent, path: string, extra: MenuItem[] = []): void {
  const starred = profile.starred.includes(path);
  openMenu(e, [
    { label: t("menu-open"), icon: <ExternalLink />, run: () => openNote(path) },
    { label: starred ? t("action-unstar") : t("action-star"), icon: <Star />, run: () => toggleStar(path) },
    { label: t("menu-copy-link"), icon: <Link />, sep: true, run: () => copy(`[[${path.replace(/\.md$/i, "")}]]`) },
    { label: t("tab-copy-path"), icon: <Copy />, run: () => copy(path) },
    { label: t("tab-show-in-files"), icon: <FolderSearch />, run: () => revealInFiles(path) },
    ...siteMenuItems(path, /\.md$/i.test(path) ? "markdown" : "file"),
    ...extra.map((x, i) => (i === 0 ? { ...x, sep: true } : x)),
  ]);
}

/** Extra items for the recent list. */
export const recentExtras = (path: string): MenuItem[] => [
  { label: t("menu-remove-recent"), icon: <X />, run: () => updateProfile((p) => { p.recent = p.recent.filter((r) => r.path !== path); }) },
  { label: t("menu-clear-recent"), icon: <Trash2 />, danger: true, run: () => updateProfile((p) => { p.recent = []; }) },
];

export function tagMenu(e: MouseEvent, tag: string): void {
  openMenu(e, [
    { label: t("tag-search"), icon: <Search />, run: () => window.dispatchEvent(new CustomEvent("nosidian:search", { detail: `#${tag}` })) },
    { label: t("tag-rename"), icon: <Pencil />, run: () => void import("../state/vaultEdit").then((m) => m.renameTag(tag)) },
    { label: t("tag-copy"), icon: <Hash />, run: () => copy(`#${tag}`) },
  ]);
}

const closeDrawer = () => { if (isMobile()) setDrawer("none"); };

/** Every template, to make a note for `day` with one the calendar doesn't list. */
async function allTemplatesFor(at: { clientX: number; clientY: number }, day: Date): Promise<void> {
  const { templateList } = await import("../state/templates");
  const list = templateList();
  if (!list.length) {
    toast(t("tpl-none-yet"));
    void import("./settings/SettingsWindow").then((m) => m.openSettings("templates"));
    return;
  }
  openMenu(at, list.map((p) => ({ label: noteTitle(p), icon: <FileText />, run: () => { closeDrawer(); void newForDay({ template: p, folder: "", name: "" }, day); } })), { search: true, minWidth: 260 });
}

/** The calendar's templates for a day, then "Another template" and the setting. */
export function dayTemplateItems(at: { clientX: number; clientY: number }, day: Date): MenuItem[] {
  const mine = usableDayTemplates();
  return [
    ...mine.map((d) => ({ label: d.folder ? `${noteTitle(d.template)} · ${d.folder}` : noteTitle(d.template), icon: <FilePlus />, run: () => { closeDrawer(); void newForDay(d, day); } })),
    { label: mine.length ? t("cal-tpl-other") : t("cal-tpl-any"), icon: <Files />, run: () => queueMicrotask(() => void allTemplatesFor(at, day)) },
    { label: t("cal-tpl-setup"), icon: <CalendarCog />, run: () => void import("./settings/SettingsWindow").then((m) => {
      m.openSettings("calendar");
      // The templates block is low in the calendar section: bring it into view.
      setTimeout(() => document.querySelector(".cal-tpls")?.scrollIntoView({ block: "center" }), 200);
    }) },
  ];
}

/** "New note for this day": the daily note and the calendar's templates. */
export function dayNewMenu(e: MouseEvent, day: Date): void {
  const at = { clientX: e.clientX, clientY: e.clientY };
  openMenu(e, [
    { label: t("calendar-open-note"), icon: <FileText />, run: () => { closeDrawer(); void openDailyNote(day); } },
    ...dayTemplateItems(at, day).map((x, i) => (i === 0 ? { ...x, sep: true } : x)),
  ], { minWidth: 240 });
}

/** Menu for a day in the calendar. */
export function dayMenu(e: MouseEvent, day: Date): void {
  const key = ymd(day);
  const mmdd = key.slice(5);
  const onDay = personal.state.dates.filter((x) => x.date === key || x.date === mmdd);
  const addDate = async (yearly: boolean) => {
    const label = (await askText(t("personal-date-label"), "", t("action-add")))?.trim();
    if (!label) return;
    personal.update((p) => { p.dates.push({ id: `d${Date.now().toString(36)}`, label, date: yearly ? mmdd : key }); });
  };
  openMenu(e, [
    { label: t("calendar-open-note"), icon: <FileText />, run: () => void openDailyNote(day) },
    ...dayTemplateItems({ clientX: e.clientX, clientY: e.clientY }, day),
    { label: t("cal-add-yearly"), icon: <CalendarHeart />, sep: true, run: () => void addDate(true) },
    { label: t("cal-add-once"), icon: <CalendarPlus />, run: () => void addDate(false) },
    ...(googleStatus().connected ? [{ label: t("cal-add-event"), icon: <CalendarPlus />, run: async () => {
      const v = (await askText(t("cal-add-event"), "", t("action-add")))?.trim();
      if (v) await addGoogleEvent(key, v);
    } }] : []),
    ...onDay.map((d, i) => ({ label: t("cal-remove-date", { name: d.label }), icon: <Trash2 />, danger: true, sep: i === 0, run: () => personal.update((p) => { p.dates = p.dates.filter((x) => x.id !== d.id); }) })),
  ]);
}
