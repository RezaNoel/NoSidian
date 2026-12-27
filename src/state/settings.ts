import { syncAppearanceFont } from "../core/fonts";
// Global reactive settings store. Every change is applied to the document
// immediately and saved (debounced) through the backend.
import { createRoot, createEffect, createSignal } from "solid-js";
import { createStore, produce, reconcile } from "solid-js/store";
import { setLocale } from "../i18n";
import { detectLanguage } from "../i18n/languages";
import { loadConfig, saveConfig } from "./backend";
import { onFlush } from "./flush";
import { academiaPrefs, defaultConfig, type AppConfig, type Appearance, type ThemeId } from "./types";

const SAVE_DELAY_MS = 300;

// The system's light or dark preference, for themes that can follow it.
const darkQuery = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;
const [systemDark, setSystemDark] = createSignal(darkQuery?.matches ?? true);
darkQuery?.addEventListener?.("change", (e) => setSystemDark(e.matches));

/** True when the theme shows its night look (Christmas night, Dark Academia night). */
export function themeIsNight(a: Appearance): boolean {
  if (a.theme === "christmas") return a.themeSystem ? systemDark() : !!a.themeNight;
  if (a.theme === "dark-academia") {
    const mode = academiaPrefs(a).mode;
    return mode === "system" ? systemDark() : mode !== "day";
  }
  return false;
}

/** True when the theme in use is a light one. */
export const themeIsLight = (a: Appearance): boolean =>
  a.theme === "paper-daylight" || a.theme === "warm-parchment" || ((a.theme === "christmas" || a.theme === "dark-academia") && !themeIsNight(a));

/** The Obsidian theme that is on in the window. It takes the place of the app's own theme everywhere. */
const [obsidianLook, setObsidianLook] = createSignal("");
export { obsidianLook, setObsidianLook };
/** Dark or light under an Obsidian theme: the person's choice, or as the app's own theme is. */
const obsidianLight = (cfg: AppConfig): boolean => { const mode = cfg.prefs?.obsidianMode; return mode === "light" || (mode !== "dark" && themeIsLight(cfg.appearance)); };

const store = createRoot(() => {
  const [config, setConfig] = createStore<AppConfig>(defaultConfig());
  let loaded = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  let dirty = false;
  let inFlight = 0;
  const flush = async () => {
    clearTimeout(timer);
    timer = undefined;
    if (!dirty) return;
    dirty = false;
    // Plain copy: the store proxy can't cross the IPC boundary.
    inFlight++;
    try { await saveConfig(JSON.parse(JSON.stringify(config))); }
    catch { dirty = true; }
    finally { inFlight--; }
  };
  onFlush(flush, () => !dirty && inFlight === 0);
  const persist = () => {
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), SAVE_DELAY_MS);
  };

  createEffect(() => applyToDocument(config));

  return {
    config,
    async init() {
      const loadedCfg = await loadConfig();
      setConfig(reconcile(loadedCfg));
      setLocale(loadedCfg.language ?? detectLanguage());
      loaded = true;
    },
    update(fn: (draft: AppConfig) => void) {
      setConfig(produce(fn));
      if (config.language) setLocale(config.language);
      if (loaded) persist();
    },
    reset() {
      const keep = { language: config.language, onboarding: config.onboarding, activeVault: config.activeVault, recentVaults: config.recentVaults };
      setConfig(reconcile({ ...defaultConfig(), ...keep }));
      if (loaded) persist();
    },
  };
});

export const settings = store.config;
/** The app's own theme that shows; empty while an Obsidian theme is on. */
export const ownTheme = (): ThemeId | "" => (obsidianLook() ? "" : settings.appearance.theme);
export const reducedMotion = () => settings.appearance.lowPowerMode || settings.accessibility.reduceMotion || settings.accessibility.screenReaderMode;
export const initSettings = store.init;
export const updateSettings = store.update;
export const resetSettings = store.reset;

/** Text color for labels on an accent fill: white unless the accent is too light for it. */
export function accentInk(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#fff";
  const n = parseInt(m[1], 16);
  const lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return 1.05 / (lum + 0.05) >= 3.6 ? "#fff" : "#0b0d12";
}

/** Push appearance and accessibility settings onto <html> as data attributes and CSS variables. */
export function applyToDocument(cfg: AppConfig, root: HTMLElement = document.documentElement): void {
  const overrides = (globalThis as typeof globalThis & { __nosidianAppearance?: { motion: boolean; effects: boolean } }).__nosidianAppearance;
  const a = overrides?.effects ? { ...cfg.appearance, lowPowerMode: true } : cfg.appearance;
  const acc = cfg.accessibility;
  root.dataset.lowPower = String(!!a.lowPowerMode);
  // Under an Obsidian theme only the plainest dark or light of the app's own is left.
  const ob = obsidianLook() !== "", light = ob ? obsidianLight(cfg) : themeIsLight(a);
  const theme: ThemeId = ob ? (light ? "paper-daylight" : "obsidian-slate") : a.theme;
  root.dataset.theme = theme;
  root.dataset.scheme = light ? "light" : "dark";
  root.dataset.themePack = ob || a.lowPowerMode || a.themeExtras === false ? "off" : "on";
  root.dataset.themeNight = String(!ob && themeIsNight(a));
  applyAcademia({ ...a, theme }, root);
  root.dataset.radius = a.radius;
  root.dataset.density = a.density;
  root.dataset.mesh = ob || a.lowPowerMode || !a.ambientMesh ? "false" : acc.reduceMotion ? "static" : "true";
  root.dataset.a11y = String(acc.screenReaderMode);
  root.dataset.reduceMotion = String(!!overrides?.motion || a.lowPowerMode || acc.reduceMotion || acc.screenReaderMode);
  root.style.setProperty("--accent", a.accent);
  root.style.setProperty("--accent-ink", accentInk(a.accent));
  root.style.setProperty("--glass-blur", `${a.glassBlur}px`);
  root.style.setProperty("--glass-opacity", String(a.glassOpacity));
  root.style.setProperty("--ui-font-size", `${a.uiFontSize ?? 16}px`);
  root.style.setProperty("--font-ui", syncAppearanceFont(a.uiFont || "google:Plus Jakarta Sans", a.customFonts));
}

/** Dark Academia: one data attribute per option, plus the texture and gold strength as CSS variables. */
function applyAcademia(a: Appearance, root: HTMLElement): void {
  const keys = ["daOrnaments", "daPaper", "daCandle", "daFonts", "daEditorFont", "daLite", "daScene"] as const;
  if (a.theme !== "dark-academia") {
    for (const k of keys) delete root.dataset[k];
    root.style.removeProperty("--da-texture");
    root.style.removeProperty("--da-gold-k");
    return;
  }
  const p = academiaPrefs(a);
  const lite = a.lowPowerMode;
  root.dataset.daOrnaments = String(p.ornaments);
  root.dataset.daPaper = String(p.paper && !lite);
  root.dataset.daCandle = String(p.candle && !lite);
  root.dataset.daFonts = String(p.classicFonts);
  root.dataset.daEditorFont = String(p.editorFont);
  root.dataset.daLite = String(lite);
  root.dataset.daScene = p.scene || "none";
  root.style.setProperty("--da-texture", String(Math.max(0, Math.min(100, p.texture)) / 100));
  root.style.setProperty("--da-gold-k", `${Math.max(0, Math.min(100, p.gold))}%`);
}
