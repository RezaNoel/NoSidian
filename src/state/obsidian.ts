// Moving in from Obsidian: the settings, shortcuts, bookmarks, property types
// and CSS snippets of a vault's `.obsidian` folder. The folder is only read.
import { backend } from "../backend";
import { readGraph, readHotkeys, readSettings, readTypes } from "../lib/obsidianConfig";
import { commandById } from "./commands";
import { dev, scanSnippets } from "./devtools";
import { graphPrefs } from "./graphPrefs";
import { vaultDoc } from "./persist";
import { DEFAULT_PREFS, pref, setPref, type Prefs } from "./prefs";
import { propTypes } from "./propOptions";
import { updateSettings } from "./settings";
import { stars, type StarItem } from "./stars";
import { tree } from "./vault";
import { updateProfile } from "./workspace";

type Json = Record<string, unknown>;
export type ObsidianPart = "settings" | "hotkeys" | "bookmarks" | "types" | "snippets" | "graph";
export const OBSIDIAN_PARTS: ObsidianPart[] = ["settings", "hotkeys", "bookmarks", "types", "snippets", "graph"];

const DIR = ".obsidian";
const read = async <T = Json>(name: string): Promise<T | null> => {
  try { return JSON.parse(new TextDecoder().decode(await backend.fileRead(`${DIR}/${name}.json`))) as T; } catch { return null; }
};

/** Whether the person was asked about this vault's Obsidian settings. */
export const obsidianSeen = vaultDoc<{ asked: boolean }>("obsidian", () => ({ asked: false }));

export interface Found { parts: Partial<Record<ObsidianPart, number>>; plugins: string[]; theme: string; apply: (parts: ObsidianPart[]) => Promise<void> }

const KINDS = ["file", "folder", "search", "graph", "group"];
const usable = (list: StarItem[]): StarItem[] => list.filter((x) => KINDS.includes(x?.type)).map((x) => (x.items ? { ...x, items: usable(x.items) } : x));
const count = (list: StarItem[]): number => list.reduce((n, x) => n + (x.type === "group" ? count(x.items ?? []) : 1), 0);

/** What this vault's `.obsidian` folder holds; null without one. */
export async function findObsidian(): Promise<Found | null> {
  const [app, appearance, hotkeys, types, templates, daily, marks, plugins, graph] = await Promise.all([
    read("app"), read("appearance"), read("hotkeys"), read("types"), read("templates"), read("daily-notes"), read<{ items?: StarItem[] }>("bookmarks"), read<string[]>("community-plugins"), read("graph"),
  ]);
  if (!app && !appearance && !hotkeys && !types && !templates && !daily && !marks) return null;
  const known = (k: string) => k in DEFAULT_PREFS;
  const prefs = Object.entries(readSettings({ app, appearance, templates, daily })).filter(([k, v]) => known(k) && v !== undefined) as [keyof Prefs, never][];
  const accent = typeof appearance?.accentColor === "string" && /^#[0-9a-f]{6}$/i.test(appearance.accentColor) ? appearance.accentColor : "";
  const keys = hotkeys ? readHotkeys(hotkeys, (id) => !!commandById(id)) : {};
  const kinds = types ? readTypes(types) : {};
  const items = usable(marks?.items ?? []);
  const css = Array.isArray(appearance?.enabledCssSnippets) ? (appearance.enabledCssSnippets as string[]) : [];
  const look = graph ? readGraph(graph) : {};
  const n = { settings: prefs.length + (accent ? 1 : 0), hotkeys: Object.keys(keys).length, bookmarks: count(items), types: Object.keys(kinds).length, snippets: css.length, graph: Object.keys(look).length };
  const parts = Object.fromEntries(Object.entries(n).filter(([, v]) => v > 0)) as Found["parts"];
  return {
    parts,
    plugins: Array.isArray(plugins) ? plugins : [],
    theme: typeof appearance?.cssTheme === "string" ? appearance.cssTheme : "",
    async apply(want) {
      const on = new Set(want);
      if (on.has("settings")) {
        for (const [k, v] of prefs) setPref(k, v);
        if (typeof appearance?.cssTheme === "string" && appearance.cssTheme) setPref("obsidianTheme", appearance.cssTheme);
        if (accent) updateSettings((c) => { c.appearance.accent = accent; });
      }
      if (on.has("hotkeys")) setPref("hotkeys", { ...pref("hotkeys"), ...keys });
      if (on.has("bookmarks")) addBookmarks(items);
      if (on.has("types")) propTypes.update((m) => { for (const [k, v] of Object.entries(kinds)) m[k] ??= v; });
      if (on.has("snippets")) {
        dev.update((d) => {
          d.snippetFolder = `${DIR}/snippets`;
          d.snippetsOn = { ...d.snippetsOn, ...Object.fromEntries(css.map((x) => [`${x}.css`, true])) };
        });
        await scanSnippets();
      }
      if (on.has("graph")) graphPrefs.update((g) => { Object.assign(g, look); });
      obsidianSeen.update((d) => { d.asked = true; });
    },
  };
}

/** Bookmarks go under the ones that are here; a plain note is starred as well. */
function addBookmarks(items: StarItem[]): void {
  const notes: string[] = [];
  const same = (x: StarItem) => JSON.stringify([x.type, x.path, x.subpath, x.query, x.type === "group" ? x.title : ""]);
  const have = new Set(stars.state.items.map(same));
  const walk = (list: StarItem[]) => { for (const x of list) { if (x.type === "file" && !x.subpath && x.path) notes.push(x.path); if (x.items) walk(x.items); } };
  const fresh = items.filter((x) => !have.has(same(x)));
  walk(fresh);
  const here = new Set([...tree.notes.map((x) => x.path), ...(tree.files ?? []).map((x) => x.path)]);
  updateProfile((p) => { p.starred = [...new Set([...p.starred, ...notes.filter((x) => here.has(x))])]; });
  stars.update((d) => { d.items = [...d.items, ...fresh]; });
}
