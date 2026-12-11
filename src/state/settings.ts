import { syncAppearanceFont } from "../core/fonts";
// Global reactive settings store. Every change is applied to the document
// immediately and saved (debounced) through the backend.
import { createRoot, createEffect } from "solid-js";
import { createStore, produce, reconcile } from "solid-js/store";
import { setLocale } from "../i18n";
import { detectLanguage } from "../i18n/languages";
import { loadConfig, saveConfig } from "./backend";
import { onFlush } from "./flush";
import { defaultConfig, type AppConfig } from "./types";

const SAVE_DELAY_MS = 300;

const store = createRoot(() => {
  const [config, setConfig] = createStore<AppConfig>(defaultConfig());
  let loaded = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  let dirty = false;
  const flush = async () => {
    clearTimeout(timer);
    timer = undefined;
    if (!dirty) return;
    dirty = false;
    // Plain copy: the store proxy can't cross the IPC boundary.
    await saveConfig(JSON.parse(JSON.stringify(config))).catch(() => { dirty = true; });
  };
  onFlush(flush);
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
  const a = cfg.appearance;
  const acc = cfg.accessibility;
  root.dataset.lowPower = String(!!a.lowPowerMode);
  root.dataset.theme = a.theme;
  root.dataset.themePack = a.lowPowerMode || a.themeExtras === false ? "off" : "on";
  root.dataset.themeNight = String(!!a.themeNight && a.theme === "christmas");
  root.dataset.radius = a.radius;
  root.dataset.density = a.density;
  root.dataset.mesh = a.lowPowerMode || !a.ambientMesh ? "false" : acc.reduceMotion ? "static" : "true";
  root.dataset.a11y = String(acc.screenReaderMode);
  root.dataset.reduceMotion = String(a.lowPowerMode || acc.reduceMotion || acc.screenReaderMode);
  root.style.setProperty("--accent", a.accent);
  root.style.setProperty("--accent-ink", accentInk(a.accent));
  root.style.setProperty("--glass-blur", `${a.glassBlur}px`);
  root.style.setProperty("--glass-opacity", String(a.glassOpacity));
  root.style.setProperty("--ui-font-size", `${a.uiFontSize ?? 16}px`);
  root.style.setProperty("--font-ui", syncAppearanceFont(a.uiFont || "google:Plus Jakarta Sans", a.customFonts));
}
