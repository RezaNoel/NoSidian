// Typed view over `AppConfig.prefs`: editor, files, daily notes, startup and
// hotkey preferences. Missing or invalid values fall back to the defaults, so
// an older or hand-edited config can't break the UI.
import { NAV_DEFAULT, TOOLBAR_DEFAULT } from "../core/bars";
import { settings, updateSettings } from "./settings";
import { resolveUiFontStack } from "../core/fonts";
import { applyTypeStyle } from "../core/typeStyles";

export type StartupScreen = "last" | "empty" | "daily" | "dashboard";
export type DefaultMode = "editor" | "split" | "reader" | "mindmap" | "kanban";

export interface Prefs {
  musicOverlay: boolean;
  startup: StartupScreen;
  editorDefaultMode: DefaultMode;
  readableLine: boolean;
  /** Width of the text column when readableLine is on, in pixels. */
  lineWidth: number;
  /** Highlight colour for the next highlights ("" = the plain ==highlight==). */
  highlightColor: string;
  /** Note style parts picked from other styles and extra touches, on top of typeStyle (see core/typeStyles.ts). */
  noteStyleMix: Record<string, string>;
  lineNumbers: boolean;
  autopair: boolean;
  tabSize: number;
  spellcheck: boolean;
  /** Dictionaries of the app's own spell check ("en,fa"); "" uses the system's. */
  spellLangs: string;
  /** Words added to the dictionary, one per line. */
  spellWords: string;
  /** Files and folders left out of search and suggestions, one path or /pattern/ per line. */
  excluded: string;
  /** Commands kept on top of the palette, comma-separated. */
  pinnedCommands: string;
  /** Commands run from the palette lately, newest first. */
  recentCommands: string;
  /** Backlinks shown under the note. */
  backlinksInNote: boolean;
  /** Notes open in the open tab; off opens each in a tab of its own. */
  sameTab: boolean;
  /** Vim keys in the editor. */
  vimMode: boolean;
  /** Text pasted from web pages becomes Markdown. */
  pasteHtml: boolean;
  /** Tab writes a tab character instead of spaces. */
  indentTabs: boolean;
  /** Thin lines that show how deep a line is indented. */
  indentGuides: boolean;
  /** Direction of lines without letters, and the side the editor starts from. */
  noteDirection: "auto" | "ltr" | "rtl";
  /** Ctrl and the mouse wheel change the text size. */
  wheelZoom: boolean;
  /** Typeface for code ("" = the app's). */
  codeFont: string;
  strictBreaks: boolean;
  fontSize: number;
  /** Editor typeface: "" uses the interface font; otherwise a stored font value. */
  editorFont: string;
  /** Editor shows lines rendered, with raw Markdown only on the line being edited. */
  livePreview: boolean;
  /** Matched fonts and heading styles for notes (see core/typeStyles.ts). */
  typeStyle: string;
  lineHeight: number;
  /** "" = the vault root or the note system's folder, "." = the open note's folder. */
  newNoteFolder: string;
  confirmDelete: boolean;
  /** Where deleted files go: the vault's trash, the system's, or nowhere. */
  deleteTo: "vault" | "system" | "permanent";
  /** The open note is selected in Files, with its folders opened. */
  revealOpen: boolean;
  /** Files lists images, music, CSS and every other file, not only notes, PDFs and boards. */
  showAllFiles: boolean;
  dailyFolder: string;
  dailyFormat: string;
  /** Slashes in the daily name pattern make folders (YYYY/MM/YYYY-MM-DD). */
  dailyFolders: boolean;
  /** Daily note names use Persian digits. */
  dailyPersianDigits: boolean;
  dailyTemplate: string;
  dailyOnStartup: boolean;
  formatBar: boolean;
  /** "Only what Obsidian has": the features from before it, as JSON; empty when off. */
  simpleMode: string;
  showProperties: boolean;
  propsInReader: boolean;
  scrollSync: boolean;
  foldHeadings: boolean;
  autopairMarkdown: boolean;
  smartLists: boolean;
  autoUpdateLinks: boolean;
  useWikilinks: boolean;
  /** How a link to a file names it: shortest clear name, path from the note's folder, or path in the vault. */
  linkFormat: "shortest" | "relative" | "absolute";
  historyAuto: boolean;
  /** Minutes between two automatic versions of a note. */
  historyEvery: number;
  /** Versions kept per note; the oldest go first. */
  historyKeep: number;
  /** nosidian:// aside, obsidian:// links open this app too. */
  obsidianLinks: boolean;
  /** Answer the command line program. */
  commandLine: boolean;
  /** How PDF pages are laid out: one below the other, or pairs that start with an odd or an even page. */
  pdfPages: "single" | "odd" | "even";
  /** The paper notes are printed and saved as PDF on. */
  /** The Obsidian theme in use, by name; empty for this app's own. */
  obsidianTheme: string;
  /** Its dark or light side; empty follows the app's own theme. */
  obsidianMode: "" | "dark" | "light";
  printSize: string;
  printLandscape: boolean;
  printMargin: "default" | "minimal" | "none";
  /** Size of the text and pictures on paper, in percent. */
  printScale: number;
  /** Put the note's name at the top. */
  printTitle: boolean;
  /** Allow the terminal to run real shell commands (Advanced; off by default). */
  systemShell: boolean;
  petFloating: boolean;
  /** Keep the corner companion moving all the time, not only when it is pointed at (more memory). */
  petAlwaysMoves: boolean;
  /** The companion says short lines on its own and reacts to events. */
  petTalk: boolean;
  /** Add the day's tasks to its daily note when it opens. */
  dailyTasks: boolean;
  terminalShell: string;
  /** Command id → shortcut ("Mod+K"); "" means unbound. Only overrides are stored. */
  hotkeys: Record<string, string>;
  /** Short click sounds on important buttons. */
  uiSounds: boolean;
  /** Reopen the tabs that were open last time; off closes all but pinned tabs. */
  keepTabs: boolean;
  /** How a bare link to another note shows in reading view: its name, or a preview card. */
  linkStyle: "name" | "card";
  /** Footnotes: listed at the end of the note, opened beside the reference on click or tap, or both. */
  footnoteMode: "end" | "popup" | "both";
  /** Where pasted or dropped attachments are stored: "" = vault root, "./" = beside the note, "./name" = a folder beside the note. */
  attachmentFolder: string;
  /** Files from outside the vault: copy them in, move them in, or keep a link to where they are. */
  attachmentMode: "copy" | "move" | "link";
  /** Folders read as the book and the film/series shelves. */
  mediaBooksFolder: string;
  mediaMoviesFolder: string;
  /** Folder holding one note per person (the people network). */
  peopleFolder: string;
  bookmarksFolder: string;
  /** Note-taking method the app helps with: PARA folders, Zettelkasten notes, or neither. */
  pkmMethod: "none" | "para" | "zettel" | "gtd" | "ace";
  /** Folders picked for note-system roles, JSON {"para.archive": "Old"}. */
  pkmRoles: string;
  /** Folder for Zettelkasten notes. */
  zettelFolder: string;
  /** A bare YouTube link in a note: a player that plays in the note, or a card that opens YouTube. */
  youtubeStyle: "player" | "card";
  /** The shelf card on top of book and film notes is folded to one line. */
  mediaHeroCollapsed: boolean;
  /** The shelf part shown last (books or films), opened again next time. */
  mediaShelfKind: "books" | "cinema";
  /** Shelf filters kept between visits: filter-books, filter-cinema, type, sort, doneLast ("1"). */
  mediaShelfView: Record<string, string>;
  /** The first-run tutorial popup has been shown (or dismissed). */
  tutorialSeen: boolean;
  /** The last version whose "What's new" panel was shown ("" = none yet). */
  whatsNewSeen: string;
  /** "Don't show again" was pressed: the panel no longer opens after updates. */
  whatsNewOff: boolean;
  /** Buttons on the start page, in order (comma-separated ids). */
  startButtons: string;
  /** Buttons above the editor, in order (core/bars.ts). */
  toolbar: string;
  /** Buttons of the phone's bottom bar, in order. */
  navBar: string;
  /** Phones: swipe across the page to open and close the sidebars. */
  swipeSidebars: boolean;
  /** Phones: the command that pulling the page down runs; empty for none. */
  pullDown: string;
  /** Where the quick note went last: "new", "daily" or "note:<path>". */
  quickTo: string;
  /** Calendar shown in calendars and date pickers, apart from the app language (see lib/dates.ts CalendarMode). */
  calendarMode: string;
  /** A small "add to flashcards" button appears next to selected text anywhere in the app. */
  selectionCardButton: boolean;
  /** Translation service for new cards from selected text: off, Google (free), Google Cloud (key) or DeepL (key). */
  translateProvider: string;
  /** API key for Google Cloud Translation or DeepL (stored only in this device's settings). */
  translateKey: string;
  /** Language to translate into ("" = the app language). */
  translateTarget: string;
  /** Fill the back of the card with the translation as soon as the dialog opens. */
  translateAuto: boolean;
  /** Folder whose notes are the templates. */
  templatesFolder: string;
  /** How {{date}}, {{time}} and the insert commands write them ("" = YYYY-MM-DD and HH:mm). */
  dateFormat: string;
  timeFormat: string;
  /** Per template: folders it is for, output folder and file name (JSON, see core/templates.ts TemplateRule). */
  templateRules: string;
  /** Folder → the note "New note" fills in there (a folder's subfolders use it too). */
  folderTemplates: Record<string, string>;
  /** Run Templater code (<% %>, <%* %>) in templates. */
  templaterCode: boolean;
  /** Templates the calendar offers for a day, each with its folder and file name (JSON, see state/dayNotes.ts). */
  calendarTemplates: string;
  /** The calendar day lists notes whose files were made that day, too. */
  calendarMadeNotes: boolean;
  /** Note composer: a note whose text wraps what is moved ({{content}}, {{fromTitle}}...); "" = as it is. */
  composerTemplate: string;
  /** What extracted text leaves behind in its note. */
  composerLeave: "link" | "embed" | "none";
  /** Links to web pages open in the web viewer instead of the system browser. */
  webViewerLinks: boolean;
  /** Address of the search page for words typed in the web viewer; %s is what was typed. */
  webSearch: string;
  /** Pages saved from the web viewer go in this folder. */
  webClipFolder: string;
  /** The web viewer keeps well-known ad and tracking servers from loading. */
  webBlockAds: boolean;
}

export const DEFAULT_PREFS: Prefs = {
  musicOverlay: true,
  startup: "last",
  editorDefaultMode: "split",
  readableLine: true,
  lineWidth: 760,
  highlightColor: "",
  noteStyleMix: {},
  lineNumbers: false,
  autopair: true,
  tabSize: 4,
  spellcheck: false,
  spellLangs: "",
  spellWords: "",
  excluded: "",
  pinnedCommands: "",
  recentCommands: "",
  backlinksInNote: false,
  sameTab: true,
  vimMode: false,
  pasteHtml: true,
  indentTabs: false,
  indentGuides: true,
  noteDirection: "auto",
  wheelZoom: true,
  codeFont: "",
  strictBreaks: false,
  fontSize: 15,
  editorFont: "",
  livePreview: true,
  typeStyle: "default",
  lineHeight: 1.8,
  newNoteFolder: "",
  confirmDelete: true,
  deleteTo: "vault",
  revealOpen: false,
  showAllFiles: true,
  dailyFolder: "Daily",
  dailyFormat: "YYYY-MM-DD",
  dailyFolders: false,
  dailyPersianDigits: false,
  dailyTemplate: "",
  dailyOnStartup: false,
  formatBar: true,
  simpleMode: "",
  showProperties: true,
  propsInReader: true,
  scrollSync: true,
  foldHeadings: true,
  autopairMarkdown: true,
  smartLists: true,
  autoUpdateLinks: true,
  useWikilinks: true,
  linkFormat: "shortest",
  historyAuto: true,
  historyEvery: 5,
  historyKeep: 60,
  obsidianLinks: false,
  commandLine: false,
  pdfPages: "single",
  obsidianTheme: "",
  obsidianMode: "",
  printSize: "A4",
  printLandscape: false,
  printMargin: "default",
  printScale: 100,
  printTitle: true,
  systemShell: false,
  petFloating: true,
  petAlwaysMoves: false,
  petTalk: true,
  dailyTasks: true,
  terminalShell: "powershell",
  hotkeys: {},
  uiSounds: true,
  keepTabs: true,
  linkStyle: "name",
  footnoteMode: "both",
  attachmentFolder: "",
  attachmentMode: "copy",
  mediaBooksFolder: "Books",
  mediaMoviesFolder: "Movies",
  peopleFolder: "People",
  bookmarksFolder: "Bookmarks",
  pkmMethod: "none",
  pkmRoles: "",
  zettelFolder: "Zettelkasten",
  youtubeStyle: "player",
  mediaHeroCollapsed: false,
  mediaShelfKind: "books",
  mediaShelfView: {},
  tutorialSeen: false,
  whatsNewSeen: "",
  whatsNewOff: false,
  toolbar: TOOLBAR_DEFAULT,
  navBar: NAV_DEFAULT,
  swipeSidebars: true,
  pullDown: "command-palette",
  quickTo: "new",
  startButtons: "quick-note,new-note,daily,switcher,palette,flashcards,focus,web",
  calendarMode: "auto",
  selectionCardButton: true,
  translateProvider: "off",
  translateKey: "",
  translateTarget: "",
  translateAuto: true,
  templatesFolder: "Templates",
  dateFormat: "",
  timeFormat: "",
  templateRules: "",
  folderTemplates: {},
  templaterCode: true,
  calendarTemplates: "",
  calendarMadeNotes: true,
  composerTemplate: "",
  composerLeave: "link",
  webViewerLinks: false,
  webSearch: "https://www.google.com/search?q=%s",
  webClipFolder: "Clippings",
  webBlockAds: true,
};

const LIMITS: Partial<Record<keyof Prefs, [number, number]>> = {
  printScale: [10, 100],
  tabSize: [2, 8],
  fontSize: [11, 26],
  lineHeight: [1.2, 2.4],
  lineWidth: [480, 1400],
  historyEvery: [1, 120],
  historyKeep: [5, 1000],
};

const ENUMS: Partial<Record<keyof Prefs, readonly string[]>> = {
  startup: ["last", "empty", "daily"],
  editorDefaultMode: ["editor", "split", "reader", "mindmap", "kanban"],
  terminalShell: ["powershell", "cmd", "bash", "sh"],
  linkStyle: ["name", "card"],
  linkFormat: ["shortest", "relative", "absolute"],
  noteDirection: ["auto", "ltr", "rtl"],
  footnoteMode: ["end", "popup", "both"],
  pdfPages: ["single", "odd", "even"],
  printSize: ["A3", "A4", "A5", "letter", "legal", "tabloid"],
  printMargin: ["default", "minimal", "none"],
  deleteTo: ["vault", "system", "permanent"],
  attachmentMode: ["copy", "move", "link"],
  pkmMethod: ["none", "para", "zettel", "gtd", "ace"],
  youtubeStyle: ["player", "card"],
  calendarMode: ["auto", "persian", "gregorian", "persian+gregorian", "gregorian+persian"],
  translateProvider: ["off", "google", "google-cloud", "deepl"],
  mediaShelfKind: ["books", "cinema"],
  composerLeave: ["link", "embed", "none"],
};

/** Validate one stored value against the default's type and limits. */
export function sanitizePref<K extends keyof Prefs>(key: K, value: unknown): Prefs[K] {
  const d = DEFAULT_PREFS[key];
  if (typeof d === "number") {
    const n = Number(value);
    if (!Number.isFinite(n)) return d;
    const [lo, hi] = LIMITS[key] ?? [-Infinity, Infinity];
    return Math.min(hi, Math.max(lo, n)) as Prefs[K];
  }
  if (typeof d === "boolean") return (typeof value === "boolean" ? value : d) as Prefs[K];
  if (typeof d === "string") {
    if (typeof value !== "string") return d;
    const allowed = ENUMS[key];
    return (allowed && !allowed.includes(value) ? d : value) as Prefs[K];
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(value)) if (typeof v === "string") out[k] = v;
    return out as Prefs[K];
  }
  return d;
}

export function pref<K extends keyof Prefs>(key: K): Prefs[K] {
  return sanitizePref(key, settings.prefs?.[key]);
}

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
  updateSettings((c) => {
    if (!c.prefs) c.prefs = {};
    c.prefs[key] = value;
  });
}

export function resetPref(key: keyof Prefs): void {
  updateSettings((c) => { if (c.prefs) delete c.prefs[key]; });
}

/** Editor typography preferences as CSS variables on <html>. */
export function applyPrefsToDocument(root: HTMLElement = document.documentElement): void {
  root.style.setProperty("--editor-font-size", `${pref("fontSize")}px`);
  applyTypeStyle(pref("typeStyle"), root, pref("noteStyleMix"));
  root.style.setProperty("--font-editor", pref("editorFont") ? resolveUiFontStack(pref("editorFont")) : "var(--font-note, var(--font-ui))");
  if (pref("codeFont")) root.style.setProperty("--font-mono", resolveUiFontStack(pref("codeFont")));
  else root.style.removeProperty("--font-mono");
  root.style.setProperty("--editor-line-height", String(pref("lineHeight")));
  root.style.setProperty("--editor-max-width", pref("readableLine") ? `${pref("lineWidth")}px` : "none");
}
