// Each vault keeps its own settings and theme. The app config always holds the
// open vault's settings; when another vault opens, the current ones are kept
// for the vault being left and the next vault's settings take their place.
// A vault opened for the first time starts from the settings in use.
//
// Language, accessibility and a few device-only preferences stay the same in
// every vault. The copies live in this device's app folder, keyed by vault
// path, so each device keeps its own (a phone layout never lands on the PC).
import { appDoc } from "./persist";
import { settings, updateSettings } from "./settings";
import type { AppConfig } from "./types";

/** Groups of settings that can be copied from one vault to another. */
export type SettingsPart = "look" | "writing" | "features";
export const SETTINGS_PARTS: SettingsPart[] = ["look", "writing", "features"];

type Snapshot = Pick<AppConfig, "appearance" | "prefs" | "experienceLevel" | "useCase" | "petEnabled" | "ambientEffectsEnabled" | "moduleOverrides">;
export interface VaultSettings extends Snapshot { saved: number }

interface Doc { perVault: boolean; byVault: Record<string, VaultSettings> }

/** Preferences that belong to the device or the person, never to a vault. */
const DEVICE_PREFS = new Set(["tutorialSeen", "translateKey", "systemShell", "commandLine", "terminalShell"]);
/** Editor preferences that are part of the look: copied with "Theme and look", not with "Writing". */
const LOOK_PREFS = new Set(["typeStyle", "noteStyleMix", "editorFont", "fontSize", "lineHeight", "readableLine", "lineWidth", "highlightColor", "startButtons", "musicOverlay", "uiSounds"]);

const doc = appDoc<Doc>("vault-settings", () => ({ perVault: true, byVault: {} }));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null)) as T;

/** Resolves once the stored copies have been read (or after a short wait if reading fails). */
function whenReady(): Promise<void> {
  return new Promise((resolve) => {
    const started = Date.now();
    const tick = () => (doc.ready() || Date.now() - started > 4000 ? resolve() : setTimeout(tick, 25));
    tick();
  });
}

function capture(cfg: AppConfig): VaultSettings {
  const prefs: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(cfg.prefs ?? {})) if (!DEVICE_PREFS.has(k)) prefs[k] = clone(v);
  return {
    appearance: clone(cfg.appearance),
    prefs,
    experienceLevel: cfg.experienceLevel,
    useCase: cfg.useCase,
    petEnabled: cfg.petEnabled,
    ambientEffectsEnabled: cfg.ambientEffectsEnabled,
    moduleOverrides: clone(cfg.moduleOverrides ?? {}),
    saved: Date.now(),
  };
}

function prefPart(key: string): SettingsPart | null {
  if (DEVICE_PREFS.has(key)) return null;
  return LOOK_PREFS.has(key) ? "look" : "writing";
}

/** Put a vault's saved settings (or only some parts of them) in use. */
function apply(saved: VaultSettings, parts: readonly SettingsPart[]): void {
  const want = new Set(parts);
  updateSettings((c) => {
    if (want.has("look") && saved.appearance) c.appearance = clone(saved.appearance);
    if (want.has("features")) {
      if (saved.experienceLevel) c.experienceLevel = saved.experienceLevel;
      if (saved.useCase) c.useCase = saved.useCase;
      if (typeof saved.petEnabled === "boolean") c.petEnabled = saved.petEnabled;
      if (typeof saved.ambientEffectsEnabled === "boolean") c.ambientEffectsEnabled = saved.ambientEffectsEnabled;
      c.moduleOverrides = clone(saved.moduleOverrides ?? {});
    }
    // Preferences: replace the chosen parts as a whole, so a setting left at
    // its default in the other vault is at its default here too.
    const next: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(c.prefs ?? {})) {
      const part = prefPart(k);
      if (!part || !want.has(part)) next[k] = clone(v);
    }
    for (const [k, v] of Object.entries(saved.prefs ?? {})) {
      const part = prefPart(k);
      if (part && want.has(part)) next[k] = clone(v);
    }
    c.prefs = next;
  });
}

/** Keep the settings in use as the given vault's own. */
export function rememberVaultSettings(path: string | null): void {
  if (!path || !doc.state.perVault) return;
  doc.update((d) => { d.byVault[path] = capture(settings); });
}

/**
 * Called just before a vault becomes the open one: keeps the current settings
 * for the vault being left and brings back the next vault's own settings.
 */
export async function switchVaultSettings(to: string): Promise<void> {
  await whenReady();
  if (!doc.state.perVault) return;
  const from = settings.activeVault;
  if (from === to) {
    // Reopening the same vault (on startup): the config already holds its settings.
    rememberVaultSettings(to);
    return;
  }
  rememberVaultSettings(from);
  const saved = doc.state.byVault[to];
  if (saved) apply(clone(saved), SETTINGS_PARTS);
  else rememberVaultSettings(to);
}

export const perVaultSettings = () => doc.state.perVault;

export function setPerVaultSettings(on: boolean): void {
  doc.update((d) => { d.perVault = on; });
  // From now on the settings in use are this vault's own.
  if (on) rememberVaultSettings(settings.activeVault);
}

/** Vaults with saved settings, other than the open one, newest first. */
export function otherVaultSettings(): { path: string; name: string; saved: number }[] {
  const names = new Map(settings.recentVaults.map((r) => [r.path, r.name]));
  return Object.entries(doc.state.byVault)
    .filter(([path]) => path !== settings.activeVault)
    .map(([path, v]) => ({ path, name: names.get(path) ?? baseName(path), saved: v.saved }))
    .sort((a, b) => b.saved - a.saved);
}

/** Copy some or all settings of another vault into the open one. */
export function copyVaultSettings(from: string, parts: readonly SettingsPart[]): boolean {
  const saved = doc.state.byVault[from];
  if (!saved || !parts.length) return false;
  apply(clone(saved), parts);
  rememberVaultSettings(settings.activeVault);
  return true;
}

function baseName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  const last = parts[parts.length - 1] ?? path;
  try { return decodeURIComponent(last); } catch { return last; }
}
