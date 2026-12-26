// What the files in `.obsidian` say, in this app's terms.
import type { Prefs } from "../state/prefs";
import type { PropType } from "../state/propOptions";

type Json = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : undefined);
const trimmed = (v: unknown) => str(v)?.replace(/^\/+|\/+$/g, "");

export interface ObsidianFiles {
  app?: Json | null; appearance?: Json | null; hotkeys?: Json | null; types?: Json | null;
  templates?: Json | null; daily?: Json | null; core?: Json | string[] | null;
}

/** Obsidian's names for commands this app has too. */
export const COMMAND_IDS: Record<string, string> = {
  "app:delete-file": "delete-note", "app:go-back": "nav-back", "app:go-forward": "nav-forward", "app:open-settings": "settings", "app:open-vault": "vaults",
  "app:toggle-left-sidebar": "toggle-left", "app:toggle-right-sidebar": "toggle-right", "app:reload": "rebuild-index",
  "command-palette:open": "command-palette", "switcher:open": "quick-switcher", "global-search:open": "search", "file-explorer:open": "focus-files",
  "file-explorer:new-file": "new-note", "file-explorer:new-folder": "new-folder", "file-explorer:move-file": "move-note", "file-explorer:duplicate-file": "duplicate-note",
  "graph:open": "open-graph", "daily-notes": "daily-note", "canvas:new-file": "new-canvas", "random-note": "random-note", "zk-prefixer": "new-zettel",
  "insert-template": "insert-template", "templates:insert-current-date": "insert-date", "templates:insert-current-time": "insert-time",
  "slides:start": "present", "bookmarks:bookmark-current-view": "star", "theme:use-dark": "next-theme",
  "markdown:toggle-preview": "toggle-reader", "markdown:add-metadata-property": "add-property", "editor:toggle-source": "toggle-live",
  "editor:open-search": "find", "editor:open-search-replace": "find-replace", "workspace:edit-file-title": "rename-note", "workspace:copy-path": "copy-path",
  "workspace:copy-url": "copy-app-link", "workspace:close": "close-tab", "workspace:undo-close-pane": "reopen-tab", "workspace:next-tab": "next-tab", "workspace:previous-tab": "prev-tab",
  "workspace:toggle-pin": "pin-tab", "workspace:split-vertical": "split-right", "workspace:split-horizontal": "split-down", "workspace:toggle-stacked-tabs": "pane-stack",
  "workspace:goto-last-tab": "tab-last", "workspace:open-in-new-window": "open-window", "workspace:export-pdf": "export-pdf",
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((n) => [`workspace:goto-tab-${n}`, `tab-${n}`])),
  "editor:toggle-bold": "fmt-bold", "editor:toggle-italics": "fmt-italic", "editor:toggle-strikethrough": "fmt-strike", "editor:toggle-highlight": "fmt-highlight",
  "editor:toggle-code": "fmt-code", "editor:toggle-inline-math": "fmt-math-inline", "editor:toggle-blockquote": "fmt-quote", "editor:toggle-comments": "fmt-comment",
  "editor:clear-formatting": "fmt-clear", "editor:toggle-bullet-list": "fmt-list", "editor:toggle-numbered-list": "fmt-numbered", "editor:toggle-checklist-status": "fmt-toggle-task",
  "editor:cycle-list-checklist": "fmt-toggle-task", "editor:insert-link": "fmt-link", "editor:insert-wikilink": "fmt-wikilink", "editor:insert-callout": "fmt-callout",
  "editor:insert-codeblock": "fmt-codeblock", "editor:insert-horizontal-rule": "fmt-divider", "editor:insert-mathblock": "fmt-math", "editor:insert-table": "fmt-table", "editor:insert-footnote": "fmt-footnote",
  "editor:set-heading": "fmt-body", "editor:set-heading-0": "fmt-body", ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`editor:set-heading-${n}`, `fmt-h${n}`])),
  "editor:fold-all": "edit-fold-all", "editor:unfold-all": "edit-unfold-all", "editor:fold-more": "edit-fold-more", "editor:fold-less": "edit-fold-less", "editor:toggle-fold": "edit-fold-toggle",
};

const KEYS: Record<string, string> = { ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", Escape: "Esc", " ": "Space" };

/** Obsidian's hotkeys.json as this app's shortcuts, for the commands `known` has. */
export function readHotkeys(json: Json, known: (id: string) => boolean): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, list] of Object.entries(json)) {
    const mine = COMMAND_IDS[id] ?? COMMAND_IDS[id.split(":")[0]];
    if (!mine || !known(mine) || !Array.isArray(list)) continue;
    const combos = list.flatMap((h: { modifiers?: string[]; key?: string }) => {
      if (!h?.key) return [];
      const mods = h.modifiers ?? [];
      const key = KEYS[h.key] ?? (h.key.length === 1 ? h.key.toUpperCase() : h.key);
      return [[...["Mod", "Ctrl", "Meta", "Alt", "Shift"].filter((m) => mods.includes(m)), key].join("+")];
    });
    // An empty list in Obsidian means "no shortcut".
    out[mine] = [out[mine], ...combos].filter(Boolean).join(" ");
  }
  return out;
}

const TYPES: Record<string, PropType> = { text: "text", number: "number", checkbox: "checkbox", date: "date", datetime: "datetime", multitext: "list", tags: "tags", aliases: "list" };
export function readTypes(json: Json): Record<string, PropType> {
  const types = (json.types ?? {}) as Record<string, string>;
  return Object.fromEntries(Object.entries(types).flatMap(([k, v]) => (TYPES[v] && !["tags", "aliases", "cssclasses"].includes(k) ? [[k, TYPES[v]]] : [])));
}

/** The settings both apps have. Only what the files name is given. */
export function readSettings(f: ObsidianFiles): Partial<Prefs> {
  const out: Partial<Prefs> = {};
  const a = f.app ?? {};
  const flag = (from: string, to: keyof Prefs, flip = false) => { if (typeof a[from] === "boolean") (out as Json)[to] = flip ? !a[from] : a[from]; };
  flag("useMarkdownLinks", "useWikilinks", true);
  flag("alwaysUpdateLinks", "autoUpdateLinks");
  flag("promptDelete", "confirmDelete");
  flag("showLineNumber", "lineNumbers");
  flag("readableLineLength", "readableLine");
  flag("strictLineBreaks", "strictBreaks");
  flag("vimMode", "vimMode");
  flag("useTab", "indentTabs");
  flag("spellcheck", "spellcheck");
  flag("foldHeading", "foldHeadings");
  flag("showIndentGuide", "indentGuides");
  flag("autoConvertHtml", "pasteHtml");
  flag("autoPairBrackets", "autopair");
  flag("autoPairMarkdown", "autopairMarkdown");
  flag("smartIndentList", "smartLists");
  flag("livePreview", "livePreview");
  flag("showUnsupportedFiles", "showAllFiles");
  if (typeof a.tabSize === "number") out.tabSize = a.tabSize;
  if (a.rightToLeft === true) out.noteDirection = "rtl";
  if (a.defaultViewMode === "preview") out.editorDefaultMode = "reader";
  else if (a.defaultViewMode === "source") out.editorDefaultMode = "editor";
  if (a.propertiesInDocument === "hidden") out.showProperties = false;
  if (a.newLinkFormat === "shortest" || a.newLinkFormat === "relative" || a.newLinkFormat === "absolute") out.linkFormat = a.newLinkFormat;
  if (a.trashOption === "system") out.deleteTo = "system";
  else if (a.trashOption === "local") out.deleteTo = "vault";
  else if (a.trashOption === "none") out.deleteTo = "permanent";
  if (a.newFileLocation === "root") out.newNoteFolder = "";
  else if (a.newFileLocation === "current") out.newNoteFolder = ".";
  else if (a.newFileLocation === "folder" && str(a.newFileFolderPath)) out.newNoteFolder = trimmed(a.newFileFolderPath);
  const att = str(a.attachmentFolderPath);
  if (att !== undefined) out.attachmentFolder = att.startsWith("./") ? att : att.replace(/^\/+|\/+$/g, "");
  if (Array.isArray(a.userIgnoreFilters)) out.excluded = a.userIgnoreFilters.filter((x): x is string => typeof x === "string").join("\n");

  const look = f.appearance ?? {};
  if (typeof look.baseFontSize === "number") out.fontSize = look.baseFontSize;
  const tpl = f.templates ?? {};
  if (trimmed(tpl.folder)) out.templatesFolder = trimmed(tpl.folder);
  if (str(tpl.dateFormat)) out.dateFormat = str(tpl.dateFormat);
  if (str(tpl.timeFormat)) out.timeFormat = str(tpl.timeFormat);
  const day = f.daily ?? {};
  if (str(day.folder) !== undefined) out.dailyFolder = trimmed(day.folder);
  if (str(day.format)) { out.dailyFormat = str(day.format); out.dailyFolders = day.format!.toString().includes("/"); }
  if (str(day.template)) out.dailyTemplate = `${trimmed(day.template)!.replace(/\.md$/i, "")}.md`;
  if (typeof day.autorun === "boolean") out.dailyOnStartup = day.autorun;
  return out;
}

/** Colour groups and what is shown, from `graph.json`. */
export function readGraph(g: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const groups = (Array.isArray(g.colorGroups) ? g.colorGroups as { query?: string; color?: { rgb?: number } }[] : [])
    .flatMap((x) => (x?.query && typeof x.color?.rgb === "number" ? [{ query: x.query, color: `#${(x.color.rgb & 0xffffff).toString(16).padStart(6, "0")}` }] : []));
  if (groups.length) out.colorGroups = groups;
  for (const [from, to] of [["showTags", "showTags"], ["showAttachments", "showFiles"], ["showOrphans", "showOrphans"], ["showArrow", "arrows"]] as const) if (typeof g[from] === "boolean") out[to] = g[from];
  if (typeof g.hideUnresolved === "boolean") out.showMissing = !g.hideUnresolved;
  return out;
}
