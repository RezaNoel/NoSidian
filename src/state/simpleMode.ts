// "Only what Obsidian has": one switch that puts the rest of the app aside for
// people who want Obsidian's features in a light app. Nothing is deleted, and
// turning it off brings back the features and looks from before.
import { MODULE_MIN_LEVEL } from "./modules";
import { DEFAULT_PREFS, pref, setPref } from "./prefs";
import { settings, updateSettings } from "./settings";
import type { ExperienceLevel, ModuleId } from "./types";

/** Features that Obsidian has too. */
export const OBSIDIAN_MODULES: ModuleId[] = [
  "daily-calendar", "recent-files", "pdf-support", "knowledge-graph", "canvas", "slides", "bases", "workspaces", "note-composer", "audio-recorder", "web-viewer",
];

interface Before { level: ExperienceLevel; modules: Partial<Record<ModuleId, boolean>>; pet: boolean; ambient: boolean; mesh: boolean; formatBar: boolean }

export const simpleMode = (): boolean => pref("simpleMode") !== "";

export function setSimpleMode(on: boolean): void {
  if (on === simpleMode()) return;
  if (on) {
    const before: Before = {
      level: settings.experienceLevel, modules: { ...settings.moduleOverrides }, pet: settings.petEnabled, ambient: settings.ambientEffectsEnabled, mesh: settings.appearance.ambientMesh,
      formatBar: pref("formatBar"),
    };
    updateSettings((c) => {
      c.moduleOverrides = Object.fromEntries((Object.keys(MODULE_MIN_LEVEL) as ModuleId[]).map((id) => [id, OBSIDIAN_MODULES.includes(id)]));
      c.petEnabled = false;
      c.ambientEffectsEnabled = false;
      c.appearance.ambientMesh = false;
    });
    setPref("formatBar", false);
    setPref("simpleMode", JSON.stringify(before));
    return;
  }
  let was: Before | null = null;
  try { was = JSON.parse(pref("simpleMode")) as Before; } catch { /* an unreadable note of the old state: the usual features come back */ }
  updateSettings((c) => {
    c.experienceLevel = was?.level ?? c.experienceLevel;
    c.moduleOverrides = was?.modules ?? {};
    c.petEnabled = was?.pet ?? true;
    c.ambientEffectsEnabled = was?.ambient ?? true;
    c.appearance.ambientMesh = was?.mesh ?? true;
  });
  setPref("formatBar", was?.formatBar ?? DEFAULT_PREFS.formatBar);
  setPref("simpleMode", "");
}

/** Settings about what the simple mode puts aside, by the first message key of their entry; they are not listed meanwhile. */
export const ASIDE_SETTINGS = new Set<string>([
  "personal-birthday", "personal-dates", "personal-startup-sound", "personal-greet", "focus-profile", "field-ambient-mesh", "music-overlay-setting", "selcard-settings",
  "pref-pkm-method", "pref-media-books-folder", "pref-people-folder", "pref-bookmarks-folder", "onboarding-pet", "ribbon-terminal", "dev-plugins",
]);
