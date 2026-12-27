// The Learn section: a guide to every part of NoSidian. This file lists the
// topics; their texts are in guide/<language>.txt, one file for each app
// language, and only the language in use is loaded (English is the fallback).
//
// In a text file, "@ id" starts a topic, "# " is its title, each plain line is
// a step and "! " is a tip. In the text, {IconName} draws that icon, [Ctrl+N]
// draws a key and {@message-key} is the label the app itself uses, so a button
// is always called what the reader sees on it.
import en from "./guide/en.txt?raw";

export const TUTORIAL_VIDEO_ID = "tYeOZwpG_Bg";
export const TUTORIAL_URL = `https://www.youtube.com/watch?v=${TUTORIAL_VIDEO_ID}`;

export const GUIDE_CATS = ["start", "uses", "write", "organize", "learn", "language", "life", "focus", "sync", "look", "obsidian", "advanced"] as const;
export type GuideCat = (typeof GUIDE_CATS)[number];

export interface GuideTopic {
  id: string;
  cat: GuideCat;
  /** Lucide icon name for the topic. */
  icon: string;
  /** Where "Show me" goes: an app view or a settings section. */
  open?: { view?: string; settings?: string };
  /** Commands whose current shortcuts are listed under the steps (they follow Settings › Shortcuts). */
  keys?: string[];
}
export interface GuideText { title: string; steps: string[]; tip?: string }

export const GUIDE: GuideTopic[] = [
  { id: "vaults", cat: "start", icon: "Library" },
  { id: "layout", cat: "start", icon: "PanelsTopLeft" },
  { id: "settings-map", cat: "start", icon: "Settings", open: { settings: "you" } },
  { id: "use-obsidian", cat: "uses", icon: "Gem", open: { settings: "obsidian" } },
  { id: "use-student", cat: "uses", icon: "GraduationCap", open: { view: "flashcards" } },
  { id: "use-writer", cat: "uses", icon: "PenLine", open: { view: "zen" } },
  { id: "use-research", cat: "uses", icon: "Highlighter", open: { view: "graph" } },
  { id: "use-projects", cat: "uses", icon: "FolderKanban", open: { view: "projects" } },
  { id: "use-languages", cat: "uses", icon: "Play", open: { view: "language" } },
  { id: "use-journal", cat: "uses", icon: "CalendarDays", open: { settings: "daily" } },
  { id: "use-reader", cat: "uses", icon: "Film", open: { view: "media" } },
  { id: "use-knowledge", cat: "uses", icon: "Network", open: { settings: "organize" } },
  { id: "use-team", cat: "uses", icon: "Users", open: { settings: "sync" } },
  { id: "use-site", cat: "uses", icon: "Globe", open: { view: "site" } },
  { id: "notes", cat: "write", icon: "FilePlus" },
  { id: "editor", cat: "write", icon: "PenLine", open: { settings: "editor" } },
  { id: "write-keys", cat: "write", icon: "Keyboard", open: { settings: "hotkeys" }, keys: ["fmt-bold", "fmt-italic", "fmt-strike", "fmt-highlight", "fmt-highlight-color", "fmt-code", "fmt-footnote", "fmt-img-left", "fmt-img-center", "fmt-img-right", "fmt-comment", "fmt-link", "fmt-wikilink", "fmt-h1", "fmt-h2", "fmt-h3", "fmt-list", "fmt-numbered", "fmt-task", "fmt-toggle-task", "fmt-quote", "fmt-callout", "fmt-codeblock", "fmt-math", "fmt-table", "fmt-divider"] },
  { id: "tables-callouts", cat: "write", icon: "Table" },
  { id: "navigate", cat: "write", icon: "ArrowLeftRight", keys: ["nav-back", "nav-forward"] },
  { id: "links", cat: "write", icon: "Link" },
  { id: "heading-folds", cat: "write", icon: "ChevronsDownUp", open: { settings: "editor" } },
  { id: "templates", cat: "write", icon: "FilePlus", open: { settings: "templates" } },
  { id: "pdf", cat: "write", icon: "Highlighter" },
  { id: "templater", cat: "write", icon: "Brackets", open: { settings: "templates" } },
  { id: "attachments", cat: "write", icon: "FilePlus", open: { settings: "files" } },
  { id: "panes", cat: "write", icon: "Columns3", keys: ["split-right", "split-down", "pane-next", "pane-stack", "open-window", "pin-tab", "reopen-tab"] },
  { id: "editor-extras", cat: "write", icon: "SpellCheck", open: { settings: "editor" }, keys: ["find-replace", "toggle-live", "text-bigger", "text-smaller"] },
  { id: "composer", cat: "write", icon: "GitMerge", keys: ["composer-merge", "composer-extract", "composer-extract-heading"] },
  { id: "recorder", cat: "write", icon: "Mic", keys: ["record-start", "record-stop"] },
  { id: "quick-note", cat: "write", icon: "Zap", keys: ["quick-note", "voice-note"] },
  { id: "export-notes", cat: "write", icon: "Printer", keys: ["export-pdf", "export-standalone"] },
  { id: "search", cat: "organize", icon: "Search" },
  { id: "daily", cat: "organize", icon: "CalendarDays", open: { settings: "daily" } },
  { id: "properties", cat: "organize", icon: "Brackets" },
  { id: "boards", cat: "organize", icon: "Workflow" },
  { id: "graph", cat: "organize", icon: "Network", open: { view: "graph" } },
  { id: "calendar-sync", cat: "organize", icon: "Calendar", open: { settings: "calendar" } },
  { id: "bookmarks", cat: "organize", icon: "Bookmark", open: { view: "bookmarks" } },
  { id: "calendar-templates", cat: "organize", icon: "CalendarDays", open: { settings: "daily" } },
  { id: "canvas-export", cat: "organize", icon: "Shapes" },
  { id: "search-more", cat: "organize", icon: "Search", keys: ["search"] },
  { id: "bases", cat: "organize", icon: "Table", keys: ["base-new", "base-insert", "base-add-view"] },
  { id: "workspaces", cat: "organize", icon: "PanelsTopLeft", keys: ["workspaces-save", "workspaces-manage"] },
  { id: "side-panels", cat: "organize", icon: "PanelRight", keys: ["toggle-left", "toggle-right", "keep-in-sidebar"] },
  { id: "trash", cat: "organize", icon: "Trash2", open: { settings: "files" }, keys: ["deleted-files"] },
  { id: "web-viewer", cat: "organize", icon: "Globe", keys: ["web-open"] },
  { id: "flashcards", cat: "learn", icon: "Brain", open: { view: "flashcards" } },
  { id: "selection-cards", cat: "learn", icon: "Highlighter", open: { settings: "editor" } },
  { id: "scheduling", cat: "learn", icon: "History", open: { view: "flashcards" } },
  { id: "srs-port", cat: "learn", icon: "Brain", open: { view: "flashcards" } },
  { id: "decks", cat: "learn", icon: "Brain", open: { view: "flashcards" } },
  { id: "language", cat: "language", icon: "Play", open: { view: "language" } },
  { id: "practice-setup", cat: "language", icon: "SlidersHorizontal", open: { settings: "features" } },
  { id: "shadowing", cat: "language", icon: "Play", open: { view: "language" } },
  { id: "listening", cat: "language", icon: "Brain", open: { view: "language" } },
  { id: "hub-language", cat: "language", icon: "LayoutDashboard", open: { view: "dashboard" } },
  { id: "language-more", cat: "language", icon: "Search", open: { view: "language" } },
  { id: "dashboard", cat: "life", icon: "LayoutDashboard", open: { view: "dashboard" } },
  { id: "projects", cat: "life", icon: "FolderKanban", open: { view: "projects" } },
  { id: "people", cat: "life", icon: "Users", open: { view: "people" } },
  { id: "media", cat: "life", icon: "Film", open: { view: "media" } },
  { id: "personal-site", cat: "life", icon: "Globe", open: { view: "site" } },
  { id: "site-publish", cat: "life", icon: "Globe", open: { view: "site" } },
  { id: "shelf-plan", cat: "life", icon: "Film", open: { view: "media" } },
  { id: "site-password", cat: "life", icon: "Lock", open: { view: "site" } },
  { id: "focus", cat: "focus", icon: "Timer", open: { view: "zen" } },
  { id: "habits", cat: "focus", icon: "ListChecks", open: { view: "habits" } },
  { id: "mood", cat: "focus", icon: "SmilePlus", open: { view: "mood" } },
  { id: "meditation", cat: "focus", icon: "Flower2", open: { view: "meditation" } },
  { id: "music", cat: "focus", icon: "Film" },
  { id: "sync", cat: "sync", icon: "Cloud", open: { settings: "sync" } },
  { id: "web", cat: "sync", icon: "Globe" },
  { id: "history", cat: "sync", icon: "History" },
  { id: "conflicts", cat: "sync", icon: "GitMerge", open: { view: "conflicts" } },
  { id: "note-backup", cat: "sync", icon: "History", open: { settings: "vault" } },
  { id: "encryption", cat: "sync", icon: "Lock", open: { settings: "sync" } },
  { id: "shared-vault", cat: "sync", icon: "Users", open: { settings: "sync" } },
  { id: "appearance", cat: "look", icon: "Palette", open: { settings: "appearance" } },
  { id: "features", cat: "look", icon: "Blocks", open: { settings: "features" } },
  { id: "access", cat: "look", icon: "PersonStanding", open: { settings: "access" } },
  { id: "vault-settings", cat: "look", icon: "SlidersHorizontal", open: { settings: "vault" } },
  { id: "academia", cat: "look", icon: "Palette", open: { settings: "appearance" } },
  { id: "bars", cat: "look", icon: "SlidersHorizontal", open: { settings: "bars" } },
  { id: "simple-mode", cat: "obsidian", icon: "Gem", open: { settings: "obsidian" }, keys: ["simple-mode"] },
  { id: "ob-plugins", cat: "obsidian", icon: "Blocks", open: { settings: "community" }, keys: ["browse-plugins"] },
  { id: "ob-themes", cat: "obsidian", icon: "Palette", open: { settings: "appearance" }, keys: ["browse-themes"] },
  { id: "ob-snippets", cat: "obsidian", icon: "Brackets", open: { settings: "obsidian" } },
  { id: "ob-links", cat: "obsidian", icon: "Link", open: { settings: "obsidian" }, keys: ["copy-app-link"] },
  { id: "ai", cat: "advanced", icon: "Bot", open: { settings: "ai" } },
  { id: "dev", cat: "advanced", icon: "Terminal", open: { settings: "advanced" } },
  { id: "phone", cat: "advanced", icon: "Smartphone" },
  { id: "connections", cat: "advanced", icon: "Bot", open: { settings: "ai" } },
  { id: "import-apps", cat: "advanced", icon: "Import", keys: ["import-apps"] },
  { id: "clipper", cat: "advanced", icon: "Bookmark", open: { settings: "files" } },
  { id: "cli", cat: "advanced", icon: "Terminal", open: { settings: "advanced" } },
  { id: "devices", cat: "advanced", icon: "Smartphone" },
];

export function parseGuide(raw: string): Record<string, GuideText> {
  const out: Record<string, GuideText> = {};
  let at: GuideText | undefined;
  for (const line of raw.split(/\r?\n/)) {
    if (line.startsWith("@ ")) out[line.slice(2).trim()] = at = { title: "", steps: [] };
    else if (!at || !line.trim()) continue;
    else if (line.startsWith("# ")) at.title = line.slice(2);
    else if (line.startsWith("! ")) at.tip = line.slice(2);
    else at.steps.push(line);
  }
  return out;
}

export const GUIDE_EN = parseGuide(en);
const FILES = import.meta.glob<string>("./guide/*.txt", { query: "?raw", import: "default" });

/** Every topic's text in a language, or in English if there is no file for it. */
export async function loadGuide(lang: string): Promise<Record<string, GuideText>> {
  const load = lang === "en" ? undefined : FILES[`./guide/${lang}.txt`];
  return load ? { ...GUIDE_EN, ...parseGuide(await load()) } : GUIDE_EN;
}
