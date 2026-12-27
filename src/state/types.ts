import type { PaneNode } from "../lib/paneTree";
import type { CustomFontDef } from "../core/types";
// Mirrors the Rust types in crates/nosidian-core (serde camelCase / kebab-case).
import type { LanguageCode } from "../i18n/languages";

export type ThemeId =
  | "obsidian-slate" | "midnight-carbon" | "nord-arctic"
  | "catppuccin-mocha" | "paper-daylight" | "warm-parchment"
  | "christmas" | "matrix" | "dark-academia";
export const THEMES: ThemeId[] = [
  "obsidian-slate", "midnight-carbon", "nord-arctic",
  "catppuccin-mocha", "paper-daylight", "warm-parchment",
  "christmas", "matrix", "dark-academia",
];
/** Themes that show a "new" badge, and the last day (inclusive) they show it. */
export const NEW_THEMES: Partial<Record<ThemeId, string>> = { "dark-academia": "2027-01-21" };
export function themeIsNew(id: ThemeId, now = new Date()): boolean {
  const until = NEW_THEMES[id];
  if (!until) return false;
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return today <= until;
}

export type ExperienceLevel = "beginner" | "intermediate" | "advanced";
export type UseCase = "study-languages" | "writing" | "projects-coding" | "general";
export type RadiusScale = "sharp" | "balanced" | "soft";
export type Density = "compact" | "comfortable" | "spacious";

export type ModuleId =
  | "dashboard" | "flashcards" | "language" | "media-shelf" | "people" | "knowledge-graph" | "mindmap" | "canvas"
  | "kanban" | "slides" | "daily-calendar" | "recent-files" | "pdf-support"
  | "zen-focus" | "ambient-effects" | "companion-pet" | "project-mode"
  | "dependency-graph" | "integrated-terminal" | "mcp-bridge"
  | "developer-extensions" | "advanced-ribbon-tools"
  | "meditation" | "mood-log" | "habits" | "bookmarks" | "personal-site"
  | "bases" | "workspaces" | "note-composer" | "audio-recorder" | "web-viewer";

export interface Appearance {
  theme: ThemeId;
  accent: string;
  glassBlur: number;
  glassOpacity: number;
  ambientMesh: boolean;
  lowPowerMode: boolean;
  radius: RadiusScale;
  density: Density;
  /** Interface typeface: "google:<family>", "sys:<family>" or "custom:<id>". */
  uiFont: string;
  /** Interface text size in px. */
  uiFontSize: number;
  customFonts?: CustomFontDef[];
  /** Christmas and Matrix: use the theme's own toolbar icons (default on). */
  themeIcons?: boolean;
  /** Christmas and Matrix: decorations and styling touches beyond the colors (default on). */
  themeExtras?: boolean;
  /** Christmas: the night look of the same theme. */
  themeNight?: boolean;
  /** Christmas: follow the system's light or dark setting instead of `themeNight`. */
  themeSystem?: boolean;
  /** Dark Academia: its own options (day or night, textures, candle light, sounds...). */
  academia?: AcademiaPrefs;
}

export type AcademiaMode = "day" | "night" | "system";
export type AcademiaSound = "library" | "pages" | "fireplace" | "rain" | "clock" | "quill" | "music";
/** "custom" is your own picture, kept on this device (core/utils/themeImageStore.ts). */
export type AcademiaScene = "" | "study" | "astrolabe" | "library" | "custom";
/** Dark Academia options. Every field is optional; `academiaPrefs()` fills the defaults. */
export interface AcademiaPrefs {
  mode?: AcademiaMode;
  /** Engraved corners on the side bar, widgets and dividers. */
  ornaments?: boolean;
  /** Old paper grain on the editor and walnut grain on the side bar. */
  paper?: boolean;
  /** Strength of the paper and wood grain, 0 to 100 (no control yet; kept at the default). */
  texture?: number;
  /** Soft candle light in a corner (night only). */
  candle?: boolean;
  /** Serif headings (Cormorant Garamond, Estedad). */
  classicFonts?: boolean;
  /** EB Garamond and Vazirmatn for note text. Off keeps your own editor font. */
  editorFont?: boolean;
  /** Ambient sounds, off by default. */
  sounds?: boolean;
  soundPreset?: "library" | "study" | "astrolabe" | "custom";
  soundList?: AcademiaSound[];
  soundLevels?: Partial<Record<AcademiaSound, number>>;
  stopAt?: number;
  /** Sound volume, 0 to 100. */
  volume?: number;
  /** How strong the gold is, 0 (muted bronze) to 100 (bright gold) (no control yet). */
  gold?: number;
  /** A picture behind the panels; "" shows none. */
  scene?: AcademiaScene;
}
export const ACADEMIA_DEFAULTS: Required<AcademiaPrefs> = {
  mode: "night", ornaments: true, paper: true, texture: 60, candle: true,
  classicFonts: true, editorFont: false, sounds: false, soundList: ["library", "fireplace"], volume: 40,
  soundPreset: "custom", soundLevels: {}, stopAt: 0,
  gold: 70, scene: "study",
};
const soundPresets = {
  library: { library: 85, pages: 45, music: 48 },
  study: { rain: 88, fireplace: 52, quill: 42 },
  astrolabe: { music: 75, clock: 32, fireplace: 38 },
};

/** Presets are read-only overlays. Returning to My mix restores the saved tracks and levels. */
export function academiaMix(p: Required<AcademiaPrefs>) {
  const preset = p.soundPreset === "custom" ? null : soundPresets[p.soundPreset];
  if (!preset) return { soundList: p.soundList, soundLevels: p.soundLevels };
  return { soundList: Object.keys(preset) as AcademiaSound[], soundLevels: { ...p.soundLevels, ...preset } };
}

export function academiaPrefs(a: { academia?: AcademiaPrefs }): Required<AcademiaPrefs> {
  const out: Required<AcademiaPrefs> = { ...ACADEMIA_DEFAULTS };
  for (const [k, v] of Object.entries(a.academia ?? {})) if (v !== undefined && v !== null) (out as unknown as Record<string, unknown>)[k] = v;
  return out;
}

export interface Accessibility {
  screenReaderMode: boolean;
  reduceMotion: boolean;
  speechCues: boolean;
  soundCues: boolean;
  speechRate: number;
}

export interface VaultRef { path: string; name: string; lastOpened: number }

export interface AppConfig {
  schemaVersion: number;
  language: LanguageCode | null;
  onboarding: { completed: boolean; step: number };
  experienceLevel: ExperienceLevel;
  useCase: UseCase;
  appearance: Appearance;
  accessibility: Accessibility;
  petEnabled: boolean;
  ambientEffectsEnabled: boolean;
  moduleOverrides: Partial<Record<ModuleId, boolean>>;
  activeVault: string | null;
  recentVaults: VaultRef[];
  /** Free-form UI preferences; see state/prefs.ts for keys and defaults. */
  prefs: Record<string, unknown>;
}

export interface VaultMeta { id: string; name: string; createdAt: number; formatVersion: number }
export interface Vault { root: string; meta: VaultMeta }

/** Error shape returned by every Rust command. `code` maps to `error-<code>`. */
export interface CommandError { code: string; detail: string }

export function defaultConfig(): AppConfig {
  return {
    schemaVersion: 1,
    language: null,
    onboarding: { completed: false, step: 0 },
    experienceLevel: "intermediate",
    useCase: "general",
    appearance: {
      theme: "obsidian-slate",
      accent: "#3b7ddd",
      glassBlur: 18,
      glassOpacity: 0.62,
      ambientMesh: true,
      lowPowerMode: false,
      radius: "balanced",
      density: "comfortable",
      uiFont: "jakarta",
      uiFontSize: 16,
    },
    accessibility: { screenReaderMode: false, reduceMotion: false, speechCues: false, soundCues: false, speechRate: 1 },
    petEnabled: true,
    ambientEffectsEnabled: true,
    moduleOverrides: {},
    activeVault: null,
    recentVaults: [],
    prefs: {},
  };
}

// ---------- Vault contents (mirrors crates/nosidian-core/src/notes.rs) ----------
export type EntryKind = "markdown" | "pdf" | "canvas" | "base";
export interface NoteMeta { path: string; kind: EntryKind; size: number; modified: number; created: number }
/** Any other file in the vault (images, music, CSS...): shown in Files when "Show all files" is on. */
export interface FileMeta { path: string; size: number; modified: number; created: number }
export interface VaultTree { notes: NoteMeta[]; folders: string[]; files?: FileMeta[] }

export type ViewMode = "editor" | "split" | "reader" | "mindmap" | "kanban";
/** Panels that come with the app. A sidebar can also show the other's panels, and notes ("note:<path>"). */
export type LeftPanel = "files" | "recent" | "search" | "tags" | "starred" | "calendar";
export type RightPanel = "links" | "outline" | "footnotes" | "focus" | "history" | "srs" | "graph";
export type PanelId = LeftPanel | RightPanel | `note:${string}` | `view:${string}`;
export type LeftTab = PanelId;
export type RightTab = PanelId;
export type SortMode = "name-asc" | "name-desc" | "modified-new" | "modified-old" | "created-new" | "created-old";
export type FocusProfile = "clean-minimal" | "deep-writing" | "review-quiz" | "full-studio";

export interface WorkspaceProfile {
  focusProfile: FocusProfile;
  viewMode: ViewMode;
  panels: { ribbon: boolean; left: boolean; right: boolean; statusBar: boolean };
  leftTab: LeftTab;
  rightTab: RightTab;
  leftWidth: number;
  rightWidth: number;
  uiButtons: Record<string, boolean>;
  openTabs: string[];
  /** Tabs kept at the start of the bar; they stay open when others close. */
  pinnedTabs?: string[];
  activeTab: string | null;
  /** Panes side by side; absent with one. The focused pane's own tabs are the fields above. */
  layout?: PaneNode;
  /** The focused pane's id. */
  pane?: string;
  /** Side panels moved to the other sidebar, by panel id. */
  sidePanels?: Record<string, "left" | "right">;
  /** Order of the right sidebar's buttons. */
  rightTabs?: string[];
  rightTabsHidden?: string[];
  /** Notes kept in a sidebar. */
  sideNotes?: string[];
  starred: string[];
  recent: { path: string; openedAt: number }[];
  collapsedFolders: string[];
  sort: SortMode;
  noteModes: Record<string, ViewMode>;
  banner: BannerConfig;
  /** Per-note text direction override. */
  noteDirs: Record<string, "auto" | "ltr" | "rtl">;
  /** Custom explorer icon/color per file or folder, and folder tags. */
  fileStyles: Record<string, { icon?: string; color?: string; tags?: string[] }>;
  /** Ribbon tool order (tool keys); unknown tools are appended. */
  ribbonOrder: string[];
  /** Order of the title bar's section buttons (files, recent, search, starred). */
  topTabs?: string[];
  /** Section buttons the user hid with the right-click menu. */
  topTabsHidden?: string[];
  /** Ribbon tools the user hid with the right-click menu. */
  ribbonHidden: string[];
  /** Tools left out of the phone's More sheet. */
  moreHidden?: string[];
  /** Folders that are opened as projects. */
  projectFolders: string[];
}

/** `image` is a preset id or `asset:<file name>` for an uploaded image. */
export interface BannerConfig { enabled: boolean; image: string; height: number; posY: number; opacity: number }
export const BANNER_PRESETS = ["carbon", "language", "writer", "observatory"] as const;
export type BannerPreset = (typeof BANNER_PRESETS)[number];

export const SIDEBAR_MIN = 200;
export const SIDEBAR_MAX = 560;
export const LEFT_DEFAULT = 280;
export const RIGHT_DEFAULT = 300;

export function defaultProfile(): WorkspaceProfile {
  return {
    focusProfile: "full-studio",
    viewMode: "split",
    panels: { ribbon: true, left: true, right: true, statusBar: true },
    leftTab: "files",
    rightTab: "links",
    leftWidth: LEFT_DEFAULT,
    rightWidth: RIGHT_DEFAULT,
    uiButtons: {},
    openTabs: [],
    activeTab: null,
    starred: [],
    recent: [],
    collapsedFolders: [],
    sort: "name-asc",
    noteModes: {},
    banner: { enabled: false, image: "carbon", height: 96, posY: 50, opacity: 90 },
    noteDirs: {},
    fileStyles: {},
    ribbonOrder: [],
    ribbonHidden: [],
    projectFolders: [],
  };
}

// ---------- Index (mirrors crates/nosidian-core/src/index.rs) ----------
export type SearchSort = "relevance" | "title" | "modified";
export interface LineMatch { line: number; text: string }
export interface SearchHit { path: string; title: string; score: number; matches: LineMatch[] }
export interface Mention { path: string; line: number; snippet: string }
export interface OutgoingLink { target: string; path: string | null }
export interface NoteLinks { backlinks: Mention[]; outgoing: OutgoingLink[]; unlinked: Mention[] }
export interface TagCount { tag: string; count: number; paths: string[] }
export interface IndexHeading { level: number; text: string; line: number }
/** A note's other names (`aliases` in its properties). */
export interface NoteAliases { path: string; aliases: string[] }
export interface NoteSummary { path: string; words: number; backlinks: number; tags: string[]; headings: IndexHeading[]; /** Picture from the note's properties. */ cover?: string }
