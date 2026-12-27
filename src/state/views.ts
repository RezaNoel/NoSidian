// Full-page app views (dashboard, graph, flashcards...) open as tabs with an
// `app:` path so they share tab handling, history and the title bar with notes.
import { t } from "../i18n";
import { pluginPanes } from "../obsidian/hooks";
import { noteTitle } from "../lib/markdown";
import { isWebTab, webTabTitle } from "./webTabs";

export const APP_VIEWS = ["start", "dashboard", "graph", "flashcards", "language", "projects", "media", "people", "meditation", "mood", "habits", "bookmarks", "site", "conflicts", "web", "zen", "linked-outline", "linked-links", "linked-graph"] as const;
export type AppView = (typeof APP_VIEWS)[number];

export const isAppView = (path: string) => path.startsWith("app:");
/** `app:web:<id>` is the web viewer; there can be many such tabs. */
export const viewOf = (path: string) => (isWebTab(path) ? "web" : path.slice(4)) as AppView;
export const viewPath = (v: AppView) => `app:${v}`;

export function tabTitle(path: string): string {
  if (isWebTab(path)) return webTabTitle(path);
  if (path.startsWith("app:plugin:")) { const type = path.slice(11); return pluginPanes().find((x) => x.type === type)?.title() || type; }
  return isAppView(path) ? t(`view-${viewOf(path)}`) : noteTitle(path);
}

export async function openView(v: AppView): Promise<void> {
  // The Zen studio is a page of its own over the whole window, never a tab.
  if (v === "zen") { const { setZenPage } = await import("./ui"); setZenPage(true); return; }
  const { openNote } = await import("./vault");
  openNote(viewPath(v));
}

/** What Obsidian calls this kind of tab, for CSS written there. */
export function leafType(path: string): string {
  if (path.startsWith("app:plugin:")) return path.slice(11);
  if (isWebTab(path)) return "webviewer";
  if (isAppView(path)) return ({ start: "empty", "linked-outline": "outline", "linked-links": "backlink", "linked-graph": "localgraph" } as Record<string, string>)[viewOf(path)] ?? viewOf(path);
  const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  return ext === "md" || ext === "markdown" ? "markdown" : ext === "canvas" || ext === "pdf" ? ext : ext === "base" ? "bases" : /^(png|jpe?g|gif|webp|svg|avif|bmp)$/.test(ext) ? "image" : /^(mp3|wav|m4a|ogg|flac|webm|3gp)$/.test(ext) ? "audio" : /^(mp4|mov|mkv|ogv)$/.test(ext) ? "video" : "markdown";
}
