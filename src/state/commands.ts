import {videos} from "../core/videoStudy"
import { setSimpleMode, simpleMode } from "./simpleMode";
import {launch} from "./videoStudy"
import {contents} from "./vault"
import {videoCursor} from "../components/Editor"
// Command registry shared by the command palette, the hotkeys settings tab and
// the global keyboard handler. Shortcuts are stored as "Mod+Shift+K", where
// Mod is Ctrl on Windows/Linux and Cmd on macOS.
import { hooks } from "../obsidian/hooks";
import { t, type MessageKey } from "../i18n";
import { announce } from "../a11y/announcer";
import { backend } from "../backend";
import { THEMES } from "./types";
import { enabledModules } from "./modules";
import { pref, resetPref, setPref } from "./prefs";
import { obsidianLook, settings, updateSettings } from "./settings";
import { profile, updateProfile } from "./workspace";
import { isMobile, setOverlay, setTitleEdit, toast } from "./ui";
import { activePath, closeTab, createFolder, bumpIndex, createNote, markdownPaths, openNote, rememberClosed, reopenTab, togglePinTab, toggleStar } from "./vault";
import { openDailyNote } from "./daily";
import { openView } from "./views";
import type { ModuleId } from "./types";
import { setSlidesFor } from "./ui";
import { setZenOpen } from "./focus";
import { exportBackup, exportStandalone, importIntoVault } from "./export";
import { openSettings } from "../components/settings/SettingsWindow";
import { alignImage, applyCallout, applyFormat, bindSlashCommands, cycleHighlightColor, editorCommands, editorHasFocus, setHeading, type FormatKind } from "../components/Editor";
import { closePane, focusedPane, manyPanes, paneNow, setStacked, splitPane, stepPane } from "./panes";
import { keepInSidebar, showPanel } from "./sidePanels";
import { canPopOut, openInWindow } from "./windows";
import { isExcluded } from "./search";
import { toggleStarItem } from "./stars";
import { goBack, goForward } from "./history";
import { basesOn, insertNewBase, newBaseFile } from "./baseFiles";
import { askExtract, askExtractHeading, askMerge, canCompose } from "./noteComposer";
import { newNoteFolder } from "./pkm";
import { isRecording, recorderOn, recorderState, startRecording, stopRecording } from "./recorder";
import { openWebTab, webViewerOn } from "./webViewer";
import { saveWorkspace, setManagingWorkspaces, workspaces, workspacesOn } from "./workspaces";

export interface Command {
  id: string;
  label: MessageKey;
  defaultKey?: string;
  /** Hidden from the palette when false (e.g. needs an open note). */
  when?: () => boolean;
  /** "editor": a writing shortcut that only works while a note's text has the cursor; it wins over app shortcuts there. */
  scope?: "editor";
  /** Label made at run time (a template's name); `label` is used when absent. */
  text?: () => string;
  run: () => unknown;
}

/** What a command is called in the palette and the shortcuts list. */
export const commandLabel = (c: Command): string => (c.text ? c.text() : t(c.label));

const moduleOn = (id: ModuleId) => enabledModules(settings.experienceLevel, settings.moduleOverrides).has(id);

/** Open the flashcards view on a study session (deck null = every card). */
function studyFrom(deck: string | null, mode: "review" | "cram") {
  void import("../components/flashcards/study-state").then((m) => { m.startStudy(deck, mode); void openView("flashcards"); });
}

/** Rate the open note for note review, then maybe open the next one. */
function rateNote(r: "easy" | "good" | "hard") {
  const path = activePath();
  if (!path) return;
  void import("./noteReview").then(async (m) => {
    const next = await m.reviewNote(path, r);
    toast(t("srs-notes-rated", { date: next.due }));
    if (m.noteReviewSettings().autoNext && !m.openNextReviewNote(path)) toast(t("srs-notes-caught-up"));
  });
}
const boardsMod = () => { const m = enabledModules(settings.experienceLevel, settings.moduleOverrides); return { mindmap: m.has("mindmap"), canvas: m.has("canvas") }; };
const hasNote = () => !!activePath() && !activePath()!.startsWith("app:");

function cycleTab(step: number) {
  const tabs = profile.openTabs;
  if (tabs.length < 2) return;
  const i = tabs.indexOf(activePath() ?? "");
  openNote(tabs[(i + step + tabs.length) % tabs.length], "tab");
}

function setMode(mode: "editor" | "split" | "reader" | "mindmap" | "kanban") {
  const path = activePath();
  if (path) updateProfile((p) => { p.noteModes[path] = mode; });
}

const wide = () => !isMobile();
/** A file of the vault is open, not a page of the app. */
const noteFile = hasNote;
const noteActions = () => import("../components/noteActions");

/** A Markdown note is open as text (not a chart, a board or a file). */
const noteOpen = () => hasNote() && /\.(md|markdown)$/i.test(activePath()!) && !["mindmap", "kanban"].includes(profile.noteModes[activePath()!] ?? "");
function find(replace: boolean) {
  if (/\.pdf$/i.test(activePath() ?? "")) { window.dispatchEvent(new CustomEvent("nosidian:find-pdf")); return; }
  // Replacing needs the editor.
  if (replace && (profile.noteModes[activePath()!] ?? pref("editorDefaultMode")) === "reader") setMode("editor");
  void import("../components/FindBar").then((m) => m.openFind(replace));
}

function focusFiles() {
  showPanel("files");
  requestAnimationFrame(() => (document.querySelector<HTMLElement>('[role=tree] [tabindex="0"]') ?? document.querySelector<HTMLElement>("[role=tree]"))?.focus());
}

// Late-bound so this module doesn't import components (which import it).
let promptNote: (folder?: string) => Promise<void> = async () => { await createNote(t("untitled-note")); };
let promptFolder: () => Promise<void> = async () => { await createFolder(t("untitled-note")); };
export function bindPrompts(note: typeof promptNote, folder: typeof promptFolder): void {
  promptNote = note;
  promptFolder = folder;
}

export const COMMANDS: Command[] = [
 {id:"language",label:"view-language",when:()=>moduleOn("language"),run:()=>void openView("language")},
 {id:"practice-video",when:()=>moduleOn("language"),label:"lp-youtube",text:()=>t("lp-youtube"),run:()=>{
 const p=activePath()||"", list=videos(contents[p]||"",p,videoCursor())
 if(list.length) launch(list); else toast(t("lp-missing"))
 }},
  { id: "quick-switcher", label: "ribbon-quick-switcher", defaultKey: "Mod+O", run: () => setOverlay("switcher") },
  { id: "command-palette", label: "ribbon-command-palette", defaultKey: "Mod+P", run: () => setOverlay("palette") },
  { id: "new-note", label: "action-new-note", defaultKey: "Mod+N", run: () => promptNote() },
  { id: "quick-note", label: "quick-title", defaultKey: "Mod+Alt+Q", run: async () => (await import("./quickNote")).openQuickNote() },
  { id: "voice-note", label: "quick-voice", when: () => recorderOn() && recorderState() === "off", run: async () => (await import("./quickNote")).startVoiceNote() },
  { id: "sync-now", label: "sync-now", run: async () => { const m = await import("./sync"); if (m.syncReady()) await m.syncNow(true); else (await import("../components/settings/SettingsWindow")).openSettings("sync"); } },
  { id: "new-from-template", label: "tpl-new-from", run: async () => { const m = await import("./templates"); m.pickTemplate(); } },
  { id: "insert-template", label: "cmd-insert-template", when: noteOpen, run: async () => { const m = await import("./templates"); m.pickTemplate(undefined, m.insertTemplate); } },
  { id: "insert-date", label: "cmd-insert-date", when: noteOpen, run: async () => (await import("./templates")).insertNow("date") },
  { id: "insert-time", label: "cmd-insert-time", when: noteOpen, run: async () => (await import("./templates")).insertNow("time") },
  { id: "new-folder", label: "action-new-folder", defaultKey: "Mod+Shift+N", run: () => promptFolder() },
  { id: "daily-note", label: "ribbon-daily-note", defaultKey: "Alt+D", run: () => void openDailyNote(new Date()) },
  { id: "search", label: "ribbon-search", defaultKey: "Mod+Shift+F", run: () => {
    showPanel("search");
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>("#search-input")?.focus());
  } },
  { id: "focus-files", label: "cmd-focus-files", defaultKey: "Mod+Shift+E", run: focusFiles },
  { id: "settings", label: "footer-settings", defaultKey: "Mod+,", run: () => openSettings("home") },
  { id: "vaults", label: "vault-switcher-title", run: () => setOverlay("vaults") },
  { id: "whats-new", label: "whats-new-title", run: async () => { (await import("./whatsNew")).openWhatsNew(); } },
  { id: "toggle-left", label: "ribbon-toggle-left", defaultKey: "Mod+Alt+[", run: () => updateProfile((p) => { p.panels.left = !p.panels.left; }) },
  { id: "toggle-right", label: "ribbon-toggle-right", defaultKey: "Mod+Alt+]", run: () => updateProfile((p) => { p.panels.right = !p.panels.right; }) },
  { id: "close-tab", label: "action-close-tab", defaultKey: "Mod+W", when: hasNote, run: () => closeTab(activePath()!) },
  { id: "next-tab", label: "cmd-next-tab", defaultKey: "Ctrl+Tab", when: hasNote, run: () => cycleTab(1) },
  { id: "prev-tab", label: "cmd-prev-tab", defaultKey: "Ctrl+Shift+Tab", when: hasNote, run: () => cycleTab(-1) },
  { id: "reopen-tab", label: "cmd-reopen-tab", defaultKey: "Mod+Shift+T", run: () => { if (!reopenTab()) toast(t("tab-none-closed")); } },
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n): Command => ({ id: `tab-${n}`, label: "cmd-tab-n", text: () => t("cmd-tab-n", { n }), defaultKey: `Mod+${n}`, when: () => profile.openTabs.length > 0, run: () => { const p = profile.openTabs[n - 1]; if (p) openNote(p, "tab"); } })),
  { id: "tab-last", label: "cmd-tab-last", defaultKey: "Mod+9", when: () => profile.openTabs.length > 0, run: () => openNote(profile.openTabs[profile.openTabs.length - 1], "tab") },
  { id: "pin-tab", label: "tab-pin", when: () => !!activePath(), run: () => togglePinTab(activePath()!) },
  { id: "split-right", label: "pane-split-right", defaultKey: "Mod+\\", when: wide, run: () => splitPane("right") },
  { id: "split-down", label: "pane-split-down", when: wide, run: () => splitPane("bottom") },
  { id: "pane-next", label: "cmd-pane-next", when: manyPanes, run: () => stepPane(1) },
  { id: "pane-prev", label: "cmd-pane-prev", when: manyPanes, run: () => stepPane(-1) },
  { id: "pane-close", label: "pane-close", when: manyPanes, run: () => { rememberClosed([...profile.openTabs]); closePane(); } },
  { id: "pane-stack", label: "pane-stack", when: wide, run: () => setStacked(focusedPane(), !paneNow(focusedPane()).stacked) },
  { id: "open-window", label: "pane-window", when: () => noteFile() && canPopOut(), run: () => void openInWindow(activePath()!) },
  { id: "keep-in-sidebar", label: "panel-keep-note", when: () => noteFile() && wide(), run: () => keepInSidebar(activePath()!) },
  { id: "linked-outline", label: "view-linked-outline", when: wide, run: () => splitPane("right", "app:linked-outline") },
  { id: "linked-links", label: "view-linked-links", when: wide, run: () => splitPane("right", "app:linked-links") },
  { id: "linked-graph", label: "view-linked-graph", when: wide, run: () => splitPane("right", "app:linked-graph") },
  { id: "move-note", label: "action-move-to", when: noteFile, run: () => noteActions().then((m) => m.moveMenu([activePath()!])) },
  { id: "delete-note", label: "cmd-delete-note", when: noteFile, run: () => noteActions().then((m) => m.confirmTrash([activePath()!])) },
  { id: "duplicate-note", label: "menu-duplicate", when: noteFile, run: () => noteActions().then((m) => m.duplicateEntry(activePath()!)) },
  { id: "deleted-files", label: "trash-title", run: async () => (await import("../components/TrashDialog")).openTrash() },
  { id: "copy-app-link", label: "copy-app-link", when: noteFile, run: () => noteActions().then((m) => m.copyAppLink(activePath()!)) },
  { id: "copy-path", label: "tab-copy-path", when: noteFile, run: () => noteActions().then((m) => m.copyText(activePath()!)) },
  { id: "copy-full-path", label: "copy-link-absolute", when: noteFile, run: () => noteActions().then((m) => m.copyFullPath(activePath()!)) },
  { id: "mode-editor", label: "mode-editor", defaultKey: "Mod+Alt+1", when: hasNote, run: () => setMode("editor") },
  { id: "mode-split", label: "mode-split", defaultKey: "Mod+Alt+2", when: hasNote, run: () => setMode("split") },
  { id: "mode-reader", label: "mode-reader", defaultKey: "Mod+Alt+3", when: hasNote, run: () => setMode("reader") },
  { id: "toggle-reader", label: "cmd-toggle-reader", defaultKey: "Mod+E", when: hasNote, run: () => { const m = profile.noteModes[activePath()!] ?? pref("editorDefaultMode"); setMode(m === "reader" ? "editor" : "reader"); } },
  { id: "toggle-live", label: "cmd-toggle-live", when: hasNote, run: () => { setPref("livePreview", !pref("livePreview")); toast(t(pref("livePreview") ? "live-on" : "live-off")); } },
  { id: "rename-note", label: "note-rename", defaultKey: "F2", when: hasNote, run: () => setTitleEdit(activePath()) },
  { id: "find", label: "find-title", defaultKey: "Mod+F", when: () => noteOpen() || /\.pdf$/i.test(activePath() ?? ""), run: () => find(false) },
  { id: "find-replace", label: "find-replace-title", defaultKey: "Mod+H", when: noteOpen, run: () => find(true) },
  { id: "text-bigger", label: "cmd-text-bigger", defaultKey: "Mod+=", run: () => setPref("fontSize", Math.min(26, pref("fontSize") + 1)) },
  { id: "text-smaller", label: "cmd-text-smaller", defaultKey: "Mod+-", run: () => setPref("fontSize", Math.max(11, pref("fontSize") - 1)) },
  { id: "text-reset", label: "cmd-text-reset", defaultKey: "Mod+0", run: () => resetPref("fontSize") },
  { id: "add-property", label: "props-add", defaultKey: "Mod+;", when: noteOpen, run: () => {
    if ((profile.noteModes[activePath()!] ?? pref("editorDefaultMode")) === "reader") setMode("editor");
    if (!pref("showProperties")) setPref("showProperties", true);
    setTimeout(() => window.dispatchEvent(new Event("nosidian:add-property")), 60);
  } },
  { id: "convert-props", label: "props-convert", run: async () => { await (await import("./vaultEdit")).convertOldProps(); } },
  { id: "random-note", label: "cmd-random-note", run: () => {
    const list = markdownPaths().filter((p) => p !== activePath() && !isExcluded(p));
    if (list.length) openNote(list[Math.floor(Math.random() * list.length)]);
  } },
  { id: "backlinks-in-note", label: "links-in-note", when: noteOpen, run: () => setPref("backlinksInNote", !pref("backlinksInNote")) },
  ...(["links", "outline", "footnotes", "graph"] as const).map((tab): Command => ({ id: `panel-${tab}`, label: `cmd-panel-${tab}`, run: () => showPanel(tab) })),
  { id: "star-graph", label: "star-graph", run: async () => {
    const { graphPrefs } = await import("./graphPrefs");
    const { askText } = await import("./ui");
    const title = (await askText(t("star-graph"), t("view-graph"), t("action-save")))?.trim();
    if (!title) return;
    const { pins: _, ...options } = JSON.parse(JSON.stringify(graphPrefs.state)) as Record<string, unknown>;
    toggleStarItem({ type: "graph", title, options });
    toast(t("star-added"));
  } },
  { id: "star", label: "action-star", when: hasNote, run: () => toggleStar(activePath()!) },
  { id: "next-theme", label: "cmd-next-theme", when: () => !obsidianLook(), run: () => {
    const i = THEMES.indexOf(settings.appearance.theme);
    const next = THEMES[(i + 1) % THEMES.length];
    updateSettings((c) => { c.appearance.theme = next; });
    announce(t("announce-theme-changed", { theme: t(`theme-${next}`) }));
  } },
  { id: "simple-mode", label: "simple-mode", run: () => { setSimpleMode(!simpleMode()); toast(t(simpleMode() ? "simple-mode-on" : "simple-mode-off")); } },
  { id: "mode-mindmap", label: "mode-mindmap", when: () => hasNote() && moduleOn("mindmap"), run: () => setMode("mindmap") },
  { id: "mode-kanban", label: "mode-kanban", when: () => hasNote() && moduleOn("kanban"), run: () => setMode("kanban") },
  { id: "open-dashboard", label: "view-dashboard", defaultKey: "Mod+Shift+H", run: () => void openView("dashboard") },
  { id: "open-graph", label: "view-graph", defaultKey: "Mod+G", run: () => void openView("graph") },
  { id: "open-flashcards", label: "view-flashcards", defaultKey: "Mod+Shift+R", run: () => void openView("flashcards") },
  { id: "srs-review-all", label: "cmd-srs-review-all", when: () => moduleOn("flashcards"), run: () => studyFrom(null, "review") },
  { id: "srs-cram-all", label: "cmd-srs-cram-all", when: () => moduleOn("flashcards"), run: () => studyFrom(null, "cram") },
  { id: "srs-review-note", label: "cmd-srs-review-note", when: () => moduleOn("flashcards") && hasNote(), run: () => studyFrom(activePath()!, "review") },
  { id: "srs-cram-note", label: "cmd-srs-cram-note", when: () => moduleOn("flashcards") && hasNote(), run: () => studyFrom(activePath()!, "cram") },
  { id: "srs-notes-queue", label: "cmd-srs-notes-queue", when: () => moduleOn("flashcards"), run: () => void import("../components/flashcards/study-state").then((m) => { m.openFlashcardsTab("notes"); void openView("flashcards"); }) },
  { id: "srs-next-note", label: "cmd-srs-next-note", when: () => moduleOn("flashcards"), run: () => void import("./noteReview").then((m) => { if (!m.openNextReviewNote(activePath() ?? undefined)) toast(t("srs-notes-caught-up")); }) },
  { id: "srs-note-easy", label: "cmd-srs-note-easy", when: () => moduleOn("flashcards") && hasNote(), run: () => rateNote("easy") },
  { id: "srs-note-good", label: "cmd-srs-note-good", when: () => moduleOn("flashcards") && hasNote(), run: () => rateNote("good") },
  { id: "srs-note-hard", label: "cmd-srs-note-hard", when: () => moduleOn("flashcards") && hasNote(), run: () => rateNote("hard") },
  { id: "card-from-selection", label: "selcard-command", defaultKey: "Mod+Shift+L", when: () => moduleOn("flashcards") && pref("selectionCardButton"), run: () => void import("../components/flashcards/SelectionCard").then((m) => m.openSelectionCard()) },
  { id: "open-projects", label: "view-projects", defaultKey: "Mod+Shift+P", run: () => void openView("projects") },
  { id: "open-media", label: "view-media", run: () => void openView("media") },
  { id: "open-people", label: "view-people", run: () => void openView("people") },
  { id: "open-meditation", label: "view-meditation", when: () => moduleOn("meditation"), run: () => void openView("meditation") },
  { id: "open-mood", label: "view-mood", when: () => moduleOn("mood-log"), run: () => void openView("mood") },
  { id: "open-habits", label: "view-habits", when: () => moduleOn("habits"), run: () => void openView("habits") },
  { id: "open-bookmarks", label: "view-bookmarks", when: () => moduleOn("bookmarks"), run: () => void openView("bookmarks") },
  { id: "open-site", label: "view-site", when: () => moduleOn("personal-site"), run: () => void openView("site") },
  { id: "open-conflicts", label: "view-conflicts", run: () => void openView("conflicts") },
  { id: "new-person", label: "people-new", run: async () => { const { askText } = await import("./ui"); const { createPerson } = await import("./people"); const n = await askText(t("people-new"), "", t("action-add")); if (n?.trim()) await createPerson(n, true); } },
  { id: "new-zettel", label: "cmd-new-zettel", run: async () => { const { askText } = await import("./ui"); const { newZettel } = await import("./pkm"); const n = await askText(t("cmd-new-zettel"), "", t("action-create")); if (n !== null) { const cur = activePath(); await newZettel(n, cur && !cur.startsWith("app:") ? cur : undefined); } } },
  { id: "setup-para", label: "widget-para-setup", run: async () => { const { setupPara } = await import("./pkm"); await setupPara(); setPref("pkmMethod", "para"); } },
  { id: "new-mindmap", label: "mindmap-new", when: () => boardsMod().mindmap, run: async () => { const b = await import("./boards"); await b.newMindmapFile(); } },
  { id: "new-canvas", label: "canvas-new", when: () => boardsMod().canvas, run: async () => { const b = await import("./boards"); await b.newCanvasFile(""); } },
  { id: "open-zen", label: "view-zen", run: () => void openView("zen") },
  { id: "zen-mode", label: "focus-zen-mode", defaultKey: "Mod+Shift+Z", run: () => setZenOpen(true) },
  { id: "present", label: "slides-present", defaultKey: "Mod+Shift+S", when: hasNote, run: () => setSlidesFor(activePath()!) },
  { id: "workspaces-manage", label: "workspace-manage", when: workspacesOn, run: () => setManagingWorkspaces(true) },
  { id: "workspaces-save", label: "workspace-save-current", when: () => workspacesOn() && !!workspaces.state.active, run: () => saveWorkspace(workspaces.state.active!) },
  { id: "composer-merge", label: "composer-merge", when: canCompose, run: () => askMerge() },
  { id: "composer-extract", label: "composer-extract", when: canCompose, run: () => askExtract() },
  { id: "composer-extract-heading", label: "composer-extract-heading", when: canCompose, run: () => askExtractHeading() },
  { id: "record-start", label: "recorder-start", when: () => noteFile() && recorderOn() && recorderState() === "off", run: () => startRecording() },
  { id: "record-stop", label: "recorder-stop", when: isRecording, run: () => stopRecording() },
  { id: "web-open", label: "web-open", when: webViewerOn, run: () => openWebTab() },
  { id: "base-new", label: "base-new", when: basesOn, run: () => newBaseFile(newNoteFolder() ?? "") },
  { id: "base-insert", label: "base-insert", scope: "editor", when: () => basesOn() && editorHasFocus(), run: () => insertNewBase() },
  { id: "base-add-view", label: "base-add-view", when: () => basesOn() && /\.base$/i.test(activePath() ?? ""), run: () => window.dispatchEvent(new CustomEvent("nosidian:base-add-view")) },
  { id: "terminal", label: "ribbon-terminal", defaultKey: "Mod+`", run: () => window.dispatchEvent(new CustomEvent("nosidian:terminal")) },
  { id: "companion", label: "pet-studio", run: () => window.dispatchEvent(new CustomEvent("nosidian:pet")) },
  { id: "import-files", label: "import-files", run: () => void importIntoVault() },
  { id: "import-apps", label: "import-apps", run: async () => (await import("../components/ImportDialog")).openImport() },
  { id: "obsidian-settings", label: "obs-button", run: async () => (await import("../components/ObsidianDialog")).askObsidian() },
  { id: "browse-plugins", label: "ob-browse", run: async () => (await import("../components/PluginSettings")).openStore("plugins") },
  { id: "browse-themes", label: "ob-browse-themes", run: async () => (await import("../components/PluginSettings")).openStore("themes") },
  { id: "export-pdf", label: "export-print", when: hasNote, run: async () => (await import("../components/PrintDialog")).openPrint(activePath()!) },
  { id: "export-backup", label: "export-backup", run: () => void exportBackup() },
  { id: "export-standalone", label: "export-standalone", run: () => void exportStandalone() },
  { id: "rebuild-index", label: "cmd-rebuild-index", run: async () => {
    const n = await backend.rebuildIndex();
    bumpIndex();
    toast(t("index-rebuilt", { count: n }));
  } },
];

// Writing shortcuts: Obsidian's where it has one (bold, italic, link, checkbox, comment), and
// keys that clash with nothing else for the rest. All can be changed in Settings › Shortcuts.
const fmt = (kind: FormatKind, label: MessageKey, defaultKey: string): Command => ({ id: `fmt-${kind}`, label, defaultKey, scope: "editor", when: editorHasFocus, run: () => applyFormat(kind) });
COMMANDS.push(
  fmt("bold", "fmt-bold", "Mod+B"),
  fmt("italic", "fmt-italic", "Mod+I"),
  fmt("link", "fmt-link", "Mod+K"),
  fmt("toggle-task", "fmt-toggle-task", "Mod+L"),
  fmt("comment", "fmt-comment", "Mod+/"),
  fmt("strike", "fmt-strike", "Mod+Shift+X"),
  fmt("highlight", "fmt-highlight", "Alt+H"),
  { id: "fmt-highlight-color", label: "hl-next", defaultKey: "Alt+Shift+H", scope: "editor", when: editorHasFocus, run: () => cycleHighlightColor() },
  fmt("code", "fmt-code", "Alt+C"),
  fmt("footnote", "fmt-footnote", "Alt+F"),
  { id: "fmt-img-left", label: "fmt-img-left", scope: "editor", when: editorHasFocus, run: () => alignImage("left") },
  { id: "fmt-img-center", label: "fmt-img-center", scope: "editor", when: editorHasFocus, run: () => alignImage("center") },
  { id: "fmt-img-right", label: "fmt-img-right", scope: "editor", when: editorHasFocus, run: () => alignImage("right") },
  fmt("wikilink", "fmt-wikilink", "Alt+L"),
  fmt("h1", "fmt-h1", "Alt+1"),
  fmt("h2", "fmt-h2", "Alt+2"),
  fmt("h3", "fmt-h3", "Alt+3"),
  ...([4, 5, 6] as const).map((n): Command => fmt(`h${n}`, `fmt-h${n}`, `Alt+${n}`)),
  { id: "fmt-body", label: "fmt-body", defaultKey: "Alt+0", scope: "editor", when: editorHasFocus, run: () => setHeading(0) },
  fmt("math-inline", "fmt-math-inline", ""),
  fmt("clear", "fmt-clear", ""),
  ...([["fold-all", "foldAll", ""], ["unfold-all", "unfoldAll", ""], ["fold-more", "foldMore", ""], ["fold-less", "foldLess", ""], ["fold-toggle", "foldToggle", ""], ["cursor-up", "cursorUp", "Mod+Alt+Up"], ["cursor-down", "cursorDown", "Mod+Alt+Down"], ["paste-plain", "pastePlain", ""], ["copy-place", "copyPlace", ""]] as const)
    .map(([id, run, key]): Command => ({ id: `edit-${id}`, label: `cmd-${id}`, defaultKey: key, scope: "editor", when: editorHasFocus, run: () => editorCommands[run]() })),
  fmt("list", "fmt-list", "Mod+Shift+8"),
  fmt("numbered", "fmt-numbered", "Mod+Shift+7"),
  fmt("task", "fmt-task", "Mod+Shift+9"),
  fmt("quote", "fmt-quote", "Mod+Shift+."),
  { id: "fmt-callout", label: "fmt-callout", defaultKey: "Alt+Q", scope: "editor", when: editorHasFocus, run: () => applyCallout("note") },
  fmt("codeblock", "fmt-codeblock", "Alt+Shift+C"),
  fmt("math", "fmt-math", "Alt+M"),
  fmt("table", "fmt-table", "Alt+T"),
  fmt("divider", "fmt-divider", "Alt+R"),
  { id: "nav-back", label: "nav-back", defaultKey: "Mod+Alt+Left", run: () => goBack() },
  { id: "nav-forward", label: "nav-forward", defaultKey: "Mod+Alt+Right", run: () => goForward() },
  { id: "readable-line", label: "cmd-readable-line", run: () => setPref("readableLine", !pref("readableLine")) },
);

bindSlashCommands(() => COMMANDS.filter((c) => !/^(command-palette|fmt-(h\d|list|numbered|task|quote|callout|codeblock|math|table|divider))$/.test(c.id) && (!c.when || c.when()))
  .map((c) => ({ label: commandLabel(c), key: formatCombo(keyFor(c.id)), run: () => void c.run() })));

/** What a command is called, by its id; the id itself when it is gone (a removed plugin). */
export const commandName = (id: string): string => { const c = commandById(id); return c ? commandLabel(c) : id; };
export function runCommand(id: string): void {
  const c = commandById(id);
  if (c && (!c.when || c.when())) void c.run(); else if (c) toast(t("bar-not-now", { name: commandLabel(c) }));
}

export const commandById = (id: string) => COMMANDS.find((c) => c.id === id);

/** Replace the commands whose id starts with `prefix` (one per template, say). */
export function setDynamicCommands(prefix: string, list: Command[]): void {
  for (let i = COMMANDS.length - 1; i >= 0; i--) if (COMMANDS[i].id.startsWith(prefix)) COMMANDS.splice(i, 1);
  COMMANDS.push(...list);
}

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** The shortcuts of a command; several are kept in one text with spaces between. */
export function keysFor(id: string): string[] {
  const custom = pref("hotkeys")[id];
  const keys = (custom !== undefined ? custom : (commandById(id)?.defaultKey ?? "")).split(" ").filter(Boolean);
  // Off macOS the Ctrl key is reported as "Mod".
  return isMac() ? keys : keys.map((k) => k.replace(/^Ctrl\+/, "Mod+"));
}
/** The first shortcut of a command ("" when unbound), for labels. */
export const keyFor = (id: string): string => keysFor(id)[0] ?? "";
export const setKeys = (id: string, combos: string[]): void => setKey(id, [...new Set(combos)].join(" "));

export function setKey(id: string, combo: string): void {
  const map = { ...pref("hotkeys") };
  if (combo === (commandById(id)?.defaultKey ?? "")) delete map[id];
  else map[id] = combo;
  setPref("hotkeys", map);
}

/** Command that already uses `combo`, other than `except`. Writing shortcuts and app shortcuts may share a key (the writing one wins in a note). */
export function conflictFor(combo: string, except: string): Command | undefined {
  if (!combo) return undefined;
  const scope = commandById(except)?.scope;
  return COMMANDS.find((c) => c.id !== except && c.scope === scope && keysFor(c.id).includes(combo));
}

const NAMED: Record<string, string> = { " ": "Space", Escape: "Esc", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right" };

/** Normalize a keydown into a combo string, or "" for a bare modifier. */
export function comboOf(e: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">, mac = isMac()): string {
  if (["Control", "Meta", "Alt", "Shift", "AltGraph"].includes(e.key)) return "";
  const parts: string[] = [];
  const mod = mac ? e.metaKey : e.ctrlKey;
  if (mod) parts.push("Mod");
  if (mac && e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  // Use the physical key for letters and digits so layouts like Persian still match.
  let key: string;
  if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  else if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
  else if (e.code === "BracketLeft") key = "[";
  else if (e.code === "BracketRight") key = "]";
  else if (e.code === "Comma") key = ",";
  else if (e.code === "Semicolon") key = ";";
  else if (e.code === "Period") key = ".";
  else if (e.code === "Slash") key = "/";
  else if (e.code === "Backslash") key = "\\";
  else if (e.code === "Backquote") key = "`";
  else if (e.code === "Minus") key = "-";
  else if (e.code === "Equal") key = "=";
  else key = NAMED[e.key] ?? (e.key.length === 1 ? e.key.toUpperCase() : e.key);
  parts.push(key);
  return parts.join("+");
}

/** Display form: "Ctrl+Shift+K" on Windows, "⌘⇧K" on macOS. */
export function formatCombo(combo: string, mac = isMac()): string {
  if (!combo) return "";
  if (!mac) return combo.replace(/\bMod\b/g, "Ctrl");
  return combo.replace("Mod+", "⌘").replace("Ctrl+", "⌃").replace("Alt+", "⌥").replace("Shift+", "⇧");
}

let recording = false;
/** While the hotkeys tab records a shortcut, global handling pauses. */
export function setRecording(on: boolean): void {
  recording = on;
}

export function handleGlobalKey(e: KeyboardEvent): boolean {
  if (document.querySelector("dialog.vstudy[open]") || recording || e.defaultPrevented || e.isComposing) return false;
  if (hooks.key?.(e)) return true;
  const combo = comboOf(e);
  if (!combo || (!combo.includes("+") && !/^F\d+$/.test(combo))) return false;
  const matches = COMMANDS.filter((c) => keysFor(c.id).includes(combo) && (!c.when || c.when()));
  const cmd = matches.find((c) => c.scope === "editor") ?? matches[0];
  if (!cmd) return false;
  e.preventDefault();
  e.stopPropagation();
  void cmd.run();
  return true;
}

export function installHotkeys(): () => void {
  const on = (e: KeyboardEvent) => void handleGlobalKey(e);
  window.addEventListener("keydown", on, true);
  return () => window.removeEventListener("keydown", on, true);
}
