// Themes made for Obsidian. A theme's own variables set this app's colours and
// fonts, and its rules for notes (headings, callouts, code, lists) apply to
// notes here. Rules for Obsidian's own windows and buttons are left out: this
// app is built differently.
import { createEffect, createRoot, createSignal, on, untrack } from "solid-js";
import { backend } from "../backend";
import { t } from "../i18n";
import { bytesTo64 } from "../lib/base64";
import { sortTheme } from "../lib/themeCss";
import { getJson, getText, raw, readText, type Manifest } from "./communityPlugins";
import { pref, setPref } from "./prefs";
import { settings, updateSettings } from "./settings";
import { askConfirm, toast } from "./ui";
import { vault } from "./vault";

export interface ListedTheme { name: string; author: string; repo: string; screenshot: string; modes: ("dark" | "light")[] }
export interface InstalledTheme { name: string; ours: boolean; path: string; version?: string }

const OURS = ".nosidian/obsidian/themes", THEIRS = ".obsidian/themes";
const s = createRoot(() => {
  const [installed, setInstalled] = createSignal<InstalledTheme[]>([]);
  const [busy, setBusy] = createSignal("");
  return { installed, setInstalled, busy, setBusy };
});
export const installedThemes = s.installed;
export const themeBusy = s.busy;

export async function scanThemes(): Promise<InstalledTheme[]> {
  const found = new Map<string, InstalledTheme>();
  for (const [dir, ours] of [[THEIRS, false], [OURS, true]] as const) {
    const files = await backend.filesUnder(dir).catch(() => [] as string[]);
    for (const f of files) {
      const rest = f.slice(dir.length + 1).split("/");
      // Older vaults keep a theme as one file in the folder.
      const name = rest.length === 2 && rest[1] === "theme.css" ? rest[0] : rest.length === 1 && /\.css$/i.test(rest[0]) ? rest[0].replace(/\.css$/i, "") : "";
      if (!name) continue;
      const about = files.includes(`${dir}/${name}/manifest.json`) ? await readText(`${dir}/${name}/manifest.json`).then((x) => JSON.parse(x) as Manifest).catch(() => null) : null;
      found.set(name, { name, ours, path: f, version: about?.version });
    }
  }
  const list = [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
  s.setInstalled(list);
  return list;
}

// ---------- putting a theme on ----------
let styles: { theme: HTMLStyleElement; map: HTMLStyleElement } | null = null;
const canvas = () => { const c = document.createElement("canvas"); c.width = c.height = 1; return c.getContext("2d", { willReadFrequently: true }); };

/** What a colour of the theme comes out as, over `under` where it is see-through. */
function reader(): (css: string, under?: [number, number, number]) => [number, number, number, number] {
  const ctx = canvas(), probe = document.createElement("i");
  probe.style.display = "none";
  document.body.append(probe);
  queueMicrotask(() => probe.remove());
  return (css, under) => {
    probe.style.color = "";
    probe.style.color = css;
    const got = getComputedStyle(probe).color;
    if (!ctx) return [128, 128, 128, 1];
    ctx.clearRect(0, 0, 1, 1);
    if (under) { ctx.fillStyle = `rgb(${under.join(" ")})`; ctx.fillRect(0, 0, 1, 1); }
    ctx.fillStyle = got;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
}

const light = (c: number[]) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: number[], b: number[]) => { const x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

function tokens(): string {
  const read = reader(), rgb = (c: [number, number, number, number]) => c.slice(0, 3) as [number, number, number];
  const bg = rgb(read("var(--background-primary)", [30, 30, 30]));
  const on = (v: string) => rgb(read(`var(${v})`, bg)), css = (c: number[]) => `rgb(${c.join(" ")})`;
  const see = (v: string) => { const [r, g, b, a] = read(`var(${v})`); return `rgb(${r} ${g} ${b} / ${a.toFixed(3)})`; };
  const body = getComputedStyle(document.body);
  const font = (v: string) => body.getPropertyValue(v).trim().replace(/^inherit$|^["']?\?\?["']?,?\s*/g, "");
  const side = on("--background-secondary"), text = on("--text-normal"), muted = on("--text-muted");
  // Links here use the accent too, so where a theme keeps it dark for buttons, its link colour stands in.
  const own = on("--interactive-accent"), link = on("--text-accent"), swap = contrast(own, bg) < 3.5 && contrast(link, bg) > contrast(own, bg);
  const accent = swap ? link : own, ink = on("--text-on-accent"), best = contrast([0, 0, 0], accent) > contrast([255, 255, 255], accent) ? [0, 0, 0] : [255, 255, 255];
  const blend = (a: number[], b: number[], k: number) => a.map((x, i) => Math.round(x * (1 - k) + b[i] * k));
  const set: Record<string, string> = {
    "--bg-primary": css(bg), "--l1": side.join(" "), "--l2": on("--interactive-normal").join(" "), "--l3": on("--background-primary-alt").join(" "),
    "--text-primary": css(text), "--text-secondary": css(blend(muted, text, 0.35)), "--text-muted": css(muted),
    "--border": see("--background-modifier-border"), "--border-strong": see("--background-modifier-border-hover"), "--hover": see("--background-modifier-hover"),
    "--accent": css(accent), "--accent-ink": css(contrast(ink, accent) >= 3 ? ink : best),
    "--mesh-1": css(blend(bg, accent, 0.12)), "--mesh-2": css(side), "--mesh-3": css(side),
  };
  const ui = font("--font-interface-theme"), txt = font("--font-text-theme"), mono = font("--font-monospace-theme");
  if (ui) set["--font-ui"] = `${ui}, "Vazirmatn", system-ui, sans-serif`;
  if (txt || ui) set["--font-editor"] = `${txt || ui}, "Vazirmatn", system-ui, sans-serif`;
  if (mono) set["--font-mono"] = `${mono}, ui-monospace, monospace`;
  return `:root{${Object.entries(set).map(([k, v]) => `${k}:${v}!important`).join(";")}}`;
}

let run = 0;
async function putOn(name: string): Promise<void> {
  const n = ++run;
  const theme = name ? (s.installed().find((x) => x.name === name) ?? (await scanThemes()).find((x) => x.name === name)) : undefined;
  const css = theme ? await readText(theme.path).catch(() => "") : "";
  if (n !== run) return;
  if (!css) {
    styles?.theme.remove(); styles?.map.remove(); styles = null;
    document.body.classList.remove("ob-theme");
    window.dispatchEvent(new Event("nosidian:css"));
    return;
  }
  await import("../obsidian/skin");
  if (n !== run) return;
  styles ??= { theme: document.createElement("style"), map: document.createElement("style") };
  styles.theme.id = "ob-theme-css";
  styles.theme.textContent = sortTheme(css);
  styles.map.textContent = "";
  document.head.append(styles.theme, styles.map);
  document.body.classList.add("ob-theme");
  remap();
}
/** Work the app's colours out again: the theme, or light and dark, changed. */
function remap(): void {
  if (!styles) return;
  styles.map.textContent = "";
  styles.map.textContent = tokens();
  window.dispatchEvent(new Event("nosidian:css"));
}

let started = false;
export function startThemes(): void {
  if (started) return;
  started = true;
  createRoot(() => {
    createEffect(on(() => [pref("obsidianTheme"), vault()?.root] as const, ([name]) => void putOn(name)));
    createEffect(on(() => settings.appearance.theme, () => requestAnimationFrame(remap), { defer: true }));
  });
}

export const isDark = (): boolean => { void settings.appearance.theme; return document.documentElement.dataset.scheme !== "light"; };
/** Light or dark, for themes that have both. */
export const setDark = (dark: boolean): void => updateSettings((c) => { c.appearance.theme = dark ? "obsidian-slate" : "paper-daylight"; });
export async function applyTheme(name: string): Promise<void> {
  if (name && name === untrack(() => pref("obsidianTheme"))) { await putOn(name); return; }
  setPref("obsidianTheme", name);
}

// ---------- the list ----------
let listed: Promise<ListedTheme[]> | null = null;
export function listThemes(): Promise<ListedTheme[]> {
  listed ??= Promise.all([getJson<ListedTheme[]>("https://raw.githubusercontent.com/obsidianmd/obsidian-releases/HEAD/community-css-themes.json")]).then(([x]) => x);
  listed.catch(() => { listed = null; });
  return listed;
}
const safe = (name: string) => name.replace(/[\\/:*?"<>|]/g, "").replace(/[. ]+$/, "").trim();

export async function installTheme(x: ListedTheme): Promise<boolean> {
  const name = safe(x.name);
  if (!name || !/^[\w.-]+\/[\w.-]+$/.test(x.repo)) return false;
  s.setBusy(x.name);
  try {
    const css = await getText(raw(x.repo, "theme.css")).catch(() => getText(raw(x.repo, "obsidian.css")));
    const about = await getText(raw(x.repo, "manifest.json")).catch(() => JSON.stringify({ name: x.name, version: "0.0.0" }));
    const put = (file: string, text: string) => backend.fileWrite(`${OURS}/${name}/${file}`, bytesTo64(new TextEncoder().encode(text)));
    await put("manifest.json", about);
    await put("theme.css", css);
    await scanThemes();
    if (!x.modes.includes(isDark() ? "dark" : "light")) setDark(x.modes[0] !== "light");
    await applyTheme(name);
    return true;
  } catch (e) { console.error(e); return false; } finally { s.setBusy(""); }
}
export async function removeTheme(x: InstalledTheme): Promise<void> {
  if (!x.ours || !(await askConfirm(t("ob-remove-title", { name: x.name }), t("ob-remove-theme-body"), t("action-delete")))) return;
  if (pref("obsidianTheme") === x.name) setPref("obsidianTheme", "");
  await backend.trash(`${OURS}/${x.name}`).catch(() => toast(t("menu-failed"), true));
  await scanThemes();
}
