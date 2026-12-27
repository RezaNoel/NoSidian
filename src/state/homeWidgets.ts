// Android home-screen widgets. The Kotlin side (crates/tauri-plugin-nosidian-device,
// HomeWidgets.kt) draws three widgets from a snapshot the app sends here:
// a list (today's tasks, open tasks, habits, recent or starred notes, books
// and series in progress, the bookmarks inbox), one note, and a row of
// shortcuts. A tap opens the app with an action ("note:Path.md",
// "cmd:new-note"...). Ticks made on a widget are queued on the phone and
// applied here, so the notes stay the truth.
import { createEffect, createMemo, createRoot, on } from "solid-js";
import { locale, t } from "../i18n";
import { isAndroid } from "../lib/platformLinks";
import { noteTitle } from "../lib/markdown";
import { dayKey, habitTarget, isDue } from "../core/wellbeing";
import type { ProjectTask } from "../core/types";
import { corpus, loadAllNotes } from "./corpus";
import { allTasks, toggleTask } from "./projects";
import { habits, bumpHabit } from "./habits";
import { media, openMediaEntry } from "./media";
import { bookmarks, loadBookmarks } from "./bookmarks";
import { dailyPath } from "./daily";
import { openView } from "./views";
import { markdownPaths, openNote, tree, vault } from "./vault";
import { profile } from "./workspace";
import { settings } from "./settings";
import { isModuleOn } from "./modules";
import { toast } from "./ui";
import type { AppView } from "./views";

const PLUGIN = "nosidian-device";

interface Check { kind: "task" | "habit"; key: string; title?: string; day?: string }
interface Item { text: string; sub?: string; open?: string; check?: Check; done?: boolean; late?: boolean }
interface Card { id: string; title: string; sub?: string; open: string; add?: string; addLabel?: string; empty: string; items: Item[] }
interface Taken { open: string | null; actions: Check[]; cards: string[]; notes: string[] }

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(`plugin:${PLUGIN}|${cmd}`, args);
}

const today = () => dayKey(new Date());
const MAX_ITEMS = 40;

function dueText(d: string | undefined): { sub?: string; late?: boolean } {
  if (!d) return {};
  const now = today();
  if (d < now) return { sub: t("hw-overdue", { date: shortDate(d) }), late: true };
  if (d === now) return { sub: t("hw-due-today") };
  return { sub: t("hw-due", { date: shortDate(d) }) };
}
const shortDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(locale(), { month: "short", day: "numeric" });

const taskItem = (x: ProjectTask): Item => ({
  text: x.title,
  ...dueText(x.dueDate),
  sub: dueText(x.dueDate).sub ?? (x.sourcePath ? noteTitle(x.sourcePath) : undefined),
  open: x.sourcePath ? `note:${x.sourcePath}` : "view:projects",
  check: { kind: "task", key: x.id, title: x.title },
});

const byDue = (a: ProjectTask, b: ProjectTask) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || b.createdAt - a.createdAt;

/** Everything the widgets can show, built from the open vault. */
function buildCards(): Card[] {
  const open = allTasks().filter((x) => !x.done);
  const day = today();
  const daily = dailyPath(new Date());
  const todays = open.filter((x) => (x.dueDate && x.dueDate <= day) || x.timeBlockDate === day || x.sourcePath === daily).sort(byDue);
  const date = new Date();
  const dueHabits = habits.state.habits.filter((h) => !h.archived && isDue(h, date));
  const reading = [
    ...media.state.books.filter((b) => b.status === "reading").map((b) => ({ id: b.id, text: b.title, sub: b.totalPages ? `${Math.round((b.currentPage / b.totalPages) * 100)}%` : b.author })),
    ...media.state.movies.filter((m) => m.status === "watching").map((m) => ({ id: m.id, text: m.title, sub: m.mediaType === "series" ? t("media-episodes", { watched: m.episodesWatched, total: m.episodesTotal }) : undefined })),
  ];
  const notes = new Set(markdownPaths());
  const recent = profile.recent.map((r) => r.path).filter((p) => notes.has(p));
  const starred = profile.starred.filter((p) => notes.has(p));
  const inbox = bookmarks().filter((b) => !b.archived && b.unread);
  return [
    {
      id: "tasks-today", title: t("hw-today-tasks"), sub: todays.length ? t("hw-tasks-count", { n: todays.length }) : undefined, open: `note:${daily}`,
      add: "cmd:daily-note", addLabel: t("ribbon-daily-note"), empty: t("hw-today-empty"), items: todays.slice(0, MAX_ITEMS).map(taskItem),
    },
    {
      id: "tasks-all", title: t("widget-open-tasks"), sub: open.length ? t("hw-tasks-count", { n: open.length }) : undefined, open: "view:projects",
      add: "cmd:new-note", addLabel: t("action-new-note"), empty: t("widget-open-tasks-none"), items: [...open].sort(byDue).slice(0, MAX_ITEMS).map(taskItem),
    },
    {
      id: "habits", title: t("widget-habits"), open: "view:habits", empty: t("widget-habits-none"),
      items: dueHabits.map((h) => {
        const done = habits.state.log[h.id]?.[day] ?? 0;
        const target = habitTarget(h);
        return { text: h.name, sub: target > 1 ? `${done} / ${target}${h.unit ? ` ${h.unit}` : ""}` : undefined, open: "view:habits", done: done >= target, check: { kind: "habit" as const, key: `${h.id}:${day}`, day } };
      }),
    },
    { id: "recent", title: t("widget-recent-notes"), open: "view:dashboard", add: "cmd:new-note", addLabel: t("action-new-note"), empty: t("hw-notes-empty"), items: recent.slice(0, MAX_ITEMS).map((p) => ({ text: noteTitle(p), sub: p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : undefined, open: `note:${p}` })) },
    { id: "starred", title: t("widget-starred-notes"), open: "view:dashboard", empty: t("hw-starred-empty"), items: starred.slice(0, MAX_ITEMS).map((p) => ({ text: noteTitle(p), open: `note:${p}` })) },
    { id: "now", title: t("hw-now"), open: "view:media", empty: t("hw-now-empty"), items: reading.slice(0, MAX_ITEMS).map((r) => ({ text: r.text, sub: r.sub, open: `media:${r.id}` })) },
    { id: "bookmarks", title: t("view-bookmarks"), sub: inbox.length ? t("hw-unread", { n: inbox.length }) : undefined, open: "view:bookmarks", empty: t("bm-inbox-empty"), items: inbox.slice(0, MAX_ITEMS).map((b) => ({ text: b.title, sub: b.site, open: `bookmark:${b.path}` })) },
  ];
}

/** The app's colours, so the widgets look like it. */
function theme() {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return { bg: v("--bg-primary"), fg: v("--text-primary"), muted: v("--text-muted"), accent: v("--accent") };
}

function labels() {
  return {
    openApp: t("hw-open-app"), done: t("hw-done"), noteMissing: t("hw-note-missing"), more: t("hw-more", { n: "{n}" }).replace(/[⁨⁩]/g, ""),
    newNote: t("action-new-note"), daily: t("hw-daily"), quick: t("quick-title"), voice: isModuleOn("audio-recorder", settings) ? t("quick-voice") : "", tasks: t("hw-tasks"), search: t("ribbon-search"),
    pickCard: t("hw-pick-card"), pickNote: t("hw-pick-note"), searchNotes: t("hw-search-notes"),
  };
}

/** Run a widget tap: open a note, a page, a title or a bookmark, or a command. */
export async function runWidgetAction(action: string): Promise<void> {
  const i = action.indexOf(":");
  const kind = i < 0 ? action : action.slice(0, i);
  const arg = i < 0 ? "" : action.slice(i + 1);
  switch (kind) {
    case "note": if (arg) openNote(arg); break;
    case "view": await openView(arg as AppView); break;
    case "share": {
      const { onSharedDone, takeShared } = await import("./quickNote");
      onSharedDone(() => void call("share_done").catch(() => undefined));
      const got = await call<{ text?: string; subject?: string; files?: { name: string; path: string }[]; missed?: number }>("share_take");
      if (got.missed) toast(t("quick-missed", { count: got.missed }), true);
      if (got.text || got.subject || got.files?.length) takeShared(got);
      break;
    }
    case "media": openMediaEntry(arg); break;
    case "bookmark": { await openView("bookmarks"); const { openBookmark } = await import("../components/BookmarkCapture"); openBookmark(arg); break; }
    case "cmd": {
      if (arg === "open") break;
      const { COMMANDS } = await import("./commands");
      await COMMANDS.find((c) => c.id === arg)?.run();
      break;
    }
  }
}

/** Apply ticks made on a widget while the app was closed or in the background. */
async function applyChecks(actions: Check[]): Promise<void> {
  if (!actions.length) return;
  if (actions.some((a) => a.kind === "task")) await loadAllNotes();
  for (const a of actions) {
    if (a.kind === "task") {
      const task = allTasks().find((x) => x.id === a.key && !x.done && (!a.title || x.title === a.title));
      if (task) await toggleTask(task);
    } else {
      const [id, day] = a.key.split(":");
      const h = habits.state.habits.find((x) => x.id === id);
      if (h && day) bumpHabit(h, day);
    }
  }
}

let installed = false;

/** Start talking to the widgets once a vault is open (Android app only). */
export function installHomeWidgets(ready: () => boolean): void {
  if (installed || !isAndroid() || !("__TAURI_INTERNALS__" in window)) return;
  installed = true;
  let used: { cards: string[]; notes: string[] } = { cards: [], notes: [] };
  let busy = false;
  const take = async () => {
    if (!ready() || busy) return;
    busy = true;
    try {
      const got = await call<Taken>("widgets_take");
      used = { cards: got.cards ?? [], notes: got.notes ?? [] };
      // Lists of tasks need every note read; only do that when such a widget is on the home screen.
      if (used.cards.some((c) => c.startsWith("tasks"))) void loadAllNotes();
      if (used.cards.includes("bookmarks")) void loadBookmarks();
      await applyChecks(got.actions ?? []);
      if (got.open) await runWidgetAction(got.open);
    } catch { /* not on a phone build with widgets */ } finally { busy = false; }
  };
  void import("@tauri-apps/api/core").then(({ addPluginListener }) => addPluginListener(PLUGIN, "widget", () => void take())).catch(() => undefined);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void take(); else push(true); });

  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = "";
  let snapshot = "";
  const push = (now = false) => {
    clearTimeout(timer);
    const send = () => {
      if (!snapshot || snapshot === last) return;
      last = snapshot;
      void call("widgets_update", { data: snapshot }).catch(() => { last = ""; });
    };
    if (now) send(); else timer = setTimeout(send, 2500);
  };

  createRoot(() => {
    createEffect(on(ready, (r) => { if (r) void take(); }));
    const data = createMemo(() => {
      if (!ready()) return "";
      const v = vault();
      void corpus();
      return JSON.stringify({
        v: 1,
        vault: v?.root ?? "",
        theme: (void settings.appearance.theme, theme()),
        labels: labels(),
        cards: buildCards(),
        notes: [...new Set([...profile.recent.map((r) => r.path), ...profile.starred, ...tree.notes.map((n) => n.path)])]
          .filter((p) => p.toLowerCase().endsWith(".md")).slice(0, 3000).map((p) => ({ p, t: noteTitle(p) })),
      });
    });
    createEffect(() => { snapshot = data(); if (snapshot) push(); });
  });
}
