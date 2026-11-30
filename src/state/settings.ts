// Global reactive settings store. Every change is normalized, applied to the
// document immediately, and saved (debounced) through the local backend.
import { createRoot, createEffect } from "solid-js";
import { createStore, produce, reconcile } from "solid-js/store";
import { setLocale } from "../i18n";
import { detectLanguage, isSupportedLanguage } from "../i18n/languages";
import { loadConfig, saveConfig } from "./backend";
import { isValidHexColor, sanitizeFontFamilyName } from "./security";
import { defaultConfig, type AppConfig } from "./types";

const SAVE_DELAY_MS = 300;

const store = createRoot(() => {
  const [config, setConfig] = createStore<AppConfig>(defaultConfig());
  let loaded = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const persist = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      // Plain copy: the store proxy can't cross the IPC boundary.
      void saveConfig(JSON.parse(JSON.stringify(config)));
    }, SAVE_DELAY_MS);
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
      if (isSupportedLanguage(config.language)) setLocale(config.language);
      if (loaded) persist();
    },
    reset() {
      const keep = { language: config.language, onboarding: config.onboarding };
      setConfig(reconcile({ ...defaultConfig(), ...keep }));
      if (loaded) persist();
    },
  };
});

export const settings = store.config;
export const initSettings = store.init;
export const updateSettings = store.update;
export const resetSettings = store.reset;

/** Push appearance, typography, and accessibility settings onto <html>. */
export function applyToDocument(cfg: AppConfig, root: HTMLElement = document.documentElement): void {
  const a = cfg.appearance;
  const acc = cfg.accessibility;
  root.dataset.theme = a.theme;
  root.dataset.radius = a.radius;
  root.dataset.density = a.density;
  root.dataset.mesh = String(a.ambientMesh && !acc.reduceMotion);
  root.dataset.a11y = String(acc.screenReaderMode);
  root.dataset.reduceMotion = String(acc.reduceMotion || acc.screenReaderMode);
  root.style.setProperty("--accent", isValidHexColor(a.accent) ? a.accent : defaultConfig().appearance.accent);
  root.style.setProperty("--glass-blur", `${Math.min(40, Math.max(0, a.glassBlur))}px`);
  root.style.setProperty("--glass-opacity", String(Math.min(0.95, Math.max(0.2, a.glassOpacity))));

  const safeUi = cfg.uiFont ? sanitizeFontFamilyName(cfg.uiFont) : null;
  const safeFa = cfg.persianFont ? sanitizeFontFamilyName(cfg.persianFont) : null;

  if (safeUi) {
    root.style.setProperty("--font-ui-custom", `"${safeUi}", `);
  } else {
    root.style.setProperty("--font-ui-custom", "");
  }
  if (safeFa) {
    root.style.setProperty("--font-fa-custom", `"${safeFa}", `);
  } else {
    root.style.setProperty("--font-fa-custom", "");
  }
}
