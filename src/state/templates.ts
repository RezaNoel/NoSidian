// Note templates: the notes in the templates folder, what each one is for,
// folder default templates, and making a note from a template (asking the
// template's questions first).
import { createEffect, createMemo, createRoot, createSignal } from "solid-js";
import { backend } from "../backend";
import { t, tPlain } from "../i18n";
import { noteTitle } from "../lib/markdown";
import {
  emptyRule, fileNameFrom, fillTemplate, inFolder, nearestFolderSetting, parseRules, takeCursor, templateFields, usesClipboard,
  type FillContext, type TemplateField, type TemplateRule,
} from "../core/templates";
import { setDynamicCommands, keyFor, setKey } from "./commands";
import { pref, setPref } from "./prefs";
import { personal } from "./personal";
import { settings } from "./settings";
import { newNoteFolder } from "./pkm";
import { isMobile, setDrawer, setOverlay, toast } from "./ui";
import { parseProps, setProp, withProps } from "../lib/frontmatter";
import { isPickType, typeOf } from "./propOptions";
import { activePath, contents, createFolder, createNote, onTrashed, tree, vault } from "./vault";

const folderOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
const names = () => ({ lang: settings.language ?? "en", birthday: personal.state.birthday });

/** What every fill gets besides the answers: names, daily note names, the vault and, when used, the clipboard. */
async function fillExtras(...texts: string[]): Promise<Omit<FillContext, "title">> {
  const { dailyName } = await import("./daily");
  let clipboard = "";
  if (usesClipboard(...texts)) clipboard = await navigator.clipboard?.readText().catch(() => "") ?? "";
  return { names: names(), dailyName: (d) => dailyName(d).split("/").pop()!, vault: vault()?.meta.name ?? "", clipboard };
}

/** Open the note with the cursor where the template had {{cursor}}. */
async function placeCursor(path: string | null, at: number): Promise<void> {
  if (!path || at < 0) return;
  const { revealOffset } = await import("../components/Editor");
  revealOffset(path, at);
}

/** The templates folder without stray slashes ("" when unset). */
export const templatesFolder = () => pref("templatesFolder").replace(/^\/+|\/+$/g, "");

const lists = createRoot(() => {
  const templates = createMemo(() => {
    const folder = templatesFolder();
    if (!folder) return [] as string[];
    return tree.notes.filter((n) => n.kind === "markdown" && inFolder(folderOf(n.path), folder))
      .map((n) => n.path).sort((a, b) => noteTitle(a).localeCompare(noteTitle(b)));
  });
  const rules = createMemo(() => parseRules(pref("templateRules")));
  return { templates, rules };
});

/** Every template: the Markdown notes in the templates folder and its subfolders. */
export const templateList = lists.templates;
export const templateRules = lists.rules;
export const ruleFor = (path: string): TemplateRule => templateRules()[path] ?? emptyRule();

export function setRule(path: string, patch: Partial<TemplateRule>): void {
  const all = { ...templateRules() };
  const next = { ...ruleFor(path), ...patch };
  if (!next.folders.length && !next.target && !next.name) delete all[path];
  else all[path] = next;
  setPref("templateRules", Object.keys(all).length ? JSON.stringify(all) : "");
}

/** Templates meant for `folder` (by their folders setting), and the rest. */
export function templatesFor(folder: string): { related: string[]; others: string[] } {
  const related: string[] = [], others: string[] = [];
  for (const p of templateList()) {
    const fs = ruleFor(p).folders;
    (fs.some((f) => inFolder(folder, f)) ? related : others).push(p);
  }
  return { related, others };
}

/** The note "New note" fills in inside `folder` (set on it or on a parent folder), if it still exists. */
export function folderTemplate(folder: string): string | undefined {
  const map = pref("folderTemplates");
  const path = nearestFolderSetting(map, folder);
  return path && tree.notes.some((n) => n.path === path) ? path : undefined;
}
/** The default template set on exactly this folder. */
export const ownFolderTemplate = (folder: string): string | undefined => pref("folderTemplates")[folder] || undefined;

export function setFolderTemplate(folder: string, path: string): void {
  const map = { ...pref("folderTemplates") };
  if (path) map[folder] = path;
  else delete map[folder];
  setPref("folderTemplates", map);
}

// ---------- Questions dialog ----------

/** A list or tags property of the template, picked in the questions dialog. */
export interface PropField {
  key: string;
  tags: boolean;
  /** The template's own values. */
  initial: string[];
  /** The template has this property; a new tags field is added only when it gets values. */
  inTemplate: boolean;
}

export interface TemplateAnswers { name: string; answers: Record<string, string>; props: Record<string, string[]> }

export interface TemplateAsk {
  template: string;
  folder: string;
  fields: TemplateField[];
  /** List and tags properties to pick values for. */
  props: PropField[];
  /** Ask for the file name too (no name pattern set). */
  askName: boolean;
  name: string;
  resolve: (r: TemplateAnswers | null) => void;
}
const ask = createRoot(() => createSignal<TemplateAsk | null>(null));
export const templateAsk = ask[0];
export function closeTemplateAsk(r: TemplateAnswers | null): void {
  const cur = ask[0]();
  ask[1](null);
  cur?.resolve(r);
}

/** The template's list and tags properties (values with placeholders are left to the questions), and a tags field. */
export function propFields(src: string): PropField[] {
  const out: PropField[] = [];
  for (const p of parseProps(src)) {
    if (!isPickType(typeOf(p))) continue;
    const vals = (Array.isArray(p.value) ? p.value : p.value.split(",")).map((v) => v.trim()).filter(Boolean);
    if (vals.some((v) => v.includes("{{"))) continue;
    out.push({ key: p.key, tags: typeOf(p) === "tags", initial: vals, inTemplate: true });
  }
  if (!out.some((f) => f.tags)) out.push({ key: "tags", tags: true, initial: [], inTemplate: false });
  return out;
}

/** Put the picked list and tags values into the new note's front matter. */
export function applyPropAnswers(text: string, fields: PropField[], picked: Record<string, string[]>): string {
  let out = text;
  for (const f of fields) {
    const v = picked[f.key];
    if (!v) continue;
    if (v.length) out = setProp(out, f.key, v);
    else if (f.inTemplate) out = withProps(out, parseProps(out).map((p) => (p.key === f.key ? { key: p.key, value: [] } : p)));
  }
  return out;
}

export async function readTemplate(path: string): Promise<string> {
  return contents[path] ?? (await backend.read(path).catch(() => ""));
}

/** Show the questions (skipped when there is nothing to ask). Null when cancelled. */
export function askQuestions(template: string, folder: string, fields: TemplateField[], askName: boolean, props: PropField[] = []): Promise<TemplateAnswers | null> {
  // Tags alone are no reason to stop and ask; any template list property is.
  if (!fields.length && !askName && !props.some((p) => p.inTemplate)) return Promise.resolve({ name: "", answers: {}, props: {} });
  return new Promise((resolve) => ask[1]({ template, folder, fields, props, askName, name: tPlain("untitled-note"), resolve }));
}

/** Fill a template for a note whose name is already known (daily notes), asking its questions first. */
export async function fillFromTemplate(template: string, title: string, folder: string, date: Date): Promise<{ text: string; at: number } | null> {
  const src = await readTemplate(template);
  const props = propFields(src);
  const r = await askQuestions(template, folder, templateFields(src), false, props);
  if (!r) return null;
  return takeCursor(applyPropAnswers(fillTemplate(src, { ...(await fillExtras(src)), title, folder, date, answers: r.answers }), props, r.props));
}

export { placeCursor };

/**
 * Make a note from a template: ask its questions (and the name), fill them
 * in and open the note. `folder` is where it goes; without it, the template's
 * output folder or the usual new-note folder.
 */
export async function newFromTemplate(template: string, folder?: string): Promise<string | null> {
  const rule = ruleFor(template);
  const where = (folder ?? (rule.target || newNoteFolder() || "")).replace(/^\/+|\/+$/g, "");
  const src = await readTemplate(template);
  const fields = templateFields(rule.name, src);
  const askName = !rule.name.trim();
  const props = propFields(src);
  const r = await askQuestions(template, where, fields, askName, props);
  if (!r) return null;
  const date = new Date();
  const extras = await fillExtras(rule.name, src);
  const name = (askName ? r.name : fileNameFrom(rule.name, { ...extras, folder: where, date, answers: r.answers })).trim() || tPlain("untitled-note");
  const { freeName } = await import("./vault");
  const free = freeName(where || undefined, name.replace(/\.md$/i, ""), ".md");
  const body = takeCursor(applyPropAnswers(fillTemplate(src, { ...extras, title: free, folder: where, date, answers: r.answers }), props, r.props));
  const made = await createNote(free, where || undefined, body.text, true, true);
  if (made && isMobile()) setDrawer("none");
  void placeCursor(made, body.at);
  return made;
}

/** "New note" in a folder: its default template when it has one. Returns false when there is none. */
export async function newNoteWithFolderTemplate(folder: string): Promise<boolean> {
  const tpl = folderTemplate(folder);
  if (!tpl) return false;
  await newFromTemplate(tpl, folder);
  return true;
}

/** Pick a template from a list in the middle of the window (palette and shortcut). */
export function pickTemplate(folder?: string): void {
  void import("../components/ContextMenu").then(({ openMenu }) => {
    const list = templateList();
    if (!list.length) {
      toast(t("tpl-none-yet"));
      void import("../components/settings/SettingsWindow").then((m) => m.openSettings("templates"));
      return;
    }
    const cur = activePath();
    const here = folder ?? (cur && !cur.startsWith("app:") ? folderOf(cur) : "");
    const { related, others } = templatesFor(here);
    openMenu({ clientX: Math.max(20, window.innerWidth / 2 - 150), clientY: Math.max(60, window.innerHeight / 4) },
      [...related, ...others].map((p, i) => ({ label: noteTitle(p), sep: i === related.length && related.length > 0, run: () => void newFromTemplate(p, folder) })),
      { search: true, minWidth: 300 });
  });
}

/** A new template note in the templates folder with a short example of what it can hold. */
export async function createTemplate(name: string): Promise<string | null> {
  let folder = templatesFolder();
  if (!folder) { folder = "Templates"; setPref("templatesFolder", folder); }
  if (!tree.folders.includes(folder)) await createFolder(folder);
  const body = `---\ncreated: {{date}}\n---\n# {{title}}\n\n${tPlain("tpl-starter-topic")}: {{? ${tPlain("tpl-starter-question")}}}\n`;
  const made = await createNote(name, folder, body, true, true);
  if (made) setOverlay("none");
  return made;
}

// ---------- Shortcuts, renames and deletes ----------

const CMD = "template:";

/** One command per template, so each can have a shortcut and shows in the palette. */
function syncCommands(): void {
  setDynamicCommands(CMD, templateList().map((p) => ({
    id: `${CMD}${p}`,
    label: "tpl-new-from",
    text: () => `${t("tpl-new-from")}: ${noteTitle(p)}`,
    run: () => newFromTemplate(p),
  })));
}

/** Keep paths in settings pointing at moved or renamed templates and folders. */
function onMoved(from: string, to: string): void {
  const move = (p: string) => (p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p);
  const rules = templateRules();
  if (Object.keys(rules).some((k) => move(k) !== k || rules[k].folders.some((f) => move(f) !== f) || move(rules[k].target) !== rules[k].target)) {
    const next: Record<string, TemplateRule> = {};
    for (const [k, r] of Object.entries(rules)) next[move(k)] = { ...r, folders: r.folders.map(move), target: r.target && move(r.target) };
    setPref("templateRules", JSON.stringify(next));
  }
  const map = pref("folderTemplates");
  if (Object.entries(map).some(([k, v]) => move(k) !== k || move(v) !== v)) {
    setPref("folderTemplates", Object.fromEntries(Object.entries(map).map(([k, v]) => [move(k), move(v)])));
  }
  if (pref("templatesFolder") && move(pref("templatesFolder")) !== pref("templatesFolder")) setPref("templatesFolder", move(pref("templatesFolder")));
  if (pref("dailyTemplate") && move(pref("dailyTemplate")) !== pref("dailyTemplate")) setPref("dailyTemplate", move(pref("dailyTemplate")));
  // A template's shortcut follows it.
  const hk = pref("hotkeys");
  const moved = Object.keys(hk).filter((k) => k.startsWith(CMD) && move(k.slice(CMD.length)) !== k.slice(CMD.length));
  if (moved.length) {
    const next = { ...hk };
    for (const k of moved) { next[CMD + move(k.slice(CMD.length))] = next[k]; delete next[k]; }
    setPref("hotkeys", next);
  }
  syncCommands();
}

let installed = false;
/** Watch the vault for templates coming and going; call once at start. */
export function installTemplates(): void {
  if (installed) return;
  installed = true;
  createRoot(() => {
    let last = "";
    createEffect(() => {
      const key = templateList().join("\n");
      if (key !== last) { last = key; syncCommands(); }
    });
  });
  window.addEventListener("nosidian:moved", (e) => {
    const d = (e as CustomEvent<{ from: string; to: string }>).detail;
    if (d) onMoved(d.from, d.to);
  });
  onTrashed((gone) => {
    const rules = templateRules();
    if (Object.keys(rules).some(gone)) {
      const next = Object.fromEntries(Object.entries(rules).filter(([k]) => !gone(k)));
      setPref("templateRules", Object.keys(next).length ? JSON.stringify(next) : "");
    }
    const map = pref("folderTemplates");
    if (Object.entries(map).some(([k, v]) => gone(k) || gone(v))) setPref("folderTemplates", Object.fromEntries(Object.entries(map).filter(([k, v]) => !gone(k) && !gone(v))));
    const hk = pref("hotkeys");
    if (Object.keys(hk).some((k) => k.startsWith(CMD) && gone(k.slice(CMD.length)))) {
      setPref("hotkeys", Object.fromEntries(Object.entries(hk).filter(([k]) => !(k.startsWith(CMD) && gone(k.slice(CMD.length))))));
    }
  });
}

export const templateCommandId = (path: string) => `${CMD}${path}`;
export const templateKey = (path: string) => keyFor(templateCommandId(path));
export const setTemplateKey = (path: string, combo: string) => setKey(templateCommandId(path), combo);
