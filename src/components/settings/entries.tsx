// Every setting as a searchable entry: its tab, an icon, the message keys and
// extra English words it can be found by, and how to render it. Settings are
// rows: icon and label at the start, the control at the end.
import { shortPath } from "../../lib/shortPath";
import { DatePicker } from "../DatePicker";
import { FontPicker } from "./FontPicker";
import { TYPE_STYLES } from "../../core/typeStyles";
import { TypeStylePicker } from "./noteStyle";
import { FEATURES, FeatureList, FeatureSets, SimpleMode, FocusLayouts, applyFocusLayout } from "./layouts";
import { For, Index, Show, type JSX } from "solid-js";
import {
  AlignJustify, ArrowDownUp, Blocks, ClipboardPaste, BookOpenCheck, Brush, CalendarDays, CaseSensitive, Columns2, Contrast, Droplets,
  Eye, EyeOff, FolderSearch, FileClock, Files, FilePlus, FileText, FolderOpen, Gauge, Hand, Image, Keyboard, Languages, LayoutPanelLeft, ListOrdered,
  MessageSquareText, Monitor, Music2, Palette, PanelTop, PartyPopper, Play, Plus, Rocket, RotateCcw, Ruler, ScanEye,
  Sparkles, SpellCheck, SquareRadical, Trash2, User, Library as VaultIcon, Volume2, VolumeX, RefreshCw, Brackets, Type, Cake,
  ListChecks, Paperclip, Film, Link2, Superscript, Users, Network,
  AppWindow, Combine, LayoutGrid, Bookmark, Heading, Sun, Moon, Shapes, Flower2, ScrollText, Flame, Ban, ImagePlus, Pencil,
  SquareTerminal, Scissors,
} from "lucide-solid";
import { pickAndCropImage } from "../ImageCropper";
import { academiaCustomUrl, setAcademiaCustomImage } from "../Academia";
import { t, type MessageKey } from "../../i18n";
import { LANGUAGES, type LanguageCode } from "../../i18n/languages";
import { readOpenNote } from "../../a11y/voice";
import { stopSpeaking } from "../../a11y/speech";
import { DailyFormatSetting } from "./dailyFormat";
import { enabledModules } from "../../state/modules";
import { obsidianLook, settings, updateSettings } from "../../state/settings";
import { START_BUTTONS, startButtonIds } from "../StartPage";
import { PKM_METHODS, activeRoles, autoNoteFolder, setRoleFolder, setupSystem, setupZettel, type PkmMethod } from "../../state/pkm";
import { roleIcon } from "../pkmIcons";
import { Dynamic } from "solid-js/web";
import { pref, setPref, type DefaultMode, type StartupScreen } from "../../state/prefs";
import { saveClipper, setObsidianLinks } from "../../state/outside";
import { inTauri } from "../../state/backend";
import { commandById } from "../../state/commands";
import { profile, updateProfile } from "../../state/workspace";
import { askConfirm, isDesktopApp, isMobile, setOverlay, toast } from "../../state/ui";
import { backend } from "../../backend";
import { openTrash } from "../TrashDialog";
import { tree } from "../../state/vault";
import { personal, playStartSound } from "../../state/personal";
import { academiaMix, academiaPrefs, type AcademiaPrefs, type AcademiaScene, type AcademiaSound, type AcademiaMode, THEMES, themeIsNew, type Density, type FocusProfile, type ModuleId, type RadiusScale, type ThemeId } from "../../state/types";
import { Toggle, changeLanguage, changeTheme } from "../controls";
import { CliSettings, CssSettings, SnippetSettings, McpSettings, PetSettings, PluginSettings, PrefToggle, ShellSettings, VaultTools } from "./advanced";
import { CommunityPlugins, ThemeSettings } from "../PluginSettings";
import { Hotkeys } from "./hotkeys";
import { SPELL_LANGS, spellLangs } from "../spellcheck";
import { CalendarSettings } from "./calendar";
import { SelectionCardSettings } from "./translate";
import { UpdateSettings, WhatsNewSettings } from "../UpdateBanner";
import { SyncSettings } from "./sync";
import { GestureSettings, NavSettings, ToolbarSettings } from "./bars";
import { GUIDE } from "../../core/guide";
import { DateTimeFormats, FolderDefaults, TemplateManager, TemplateSyntax, TemplatesFolderSetting } from "./templates";
import { GuideBrowser, GuideCard, VideoCard, guideSearchText } from "./learn";
import { VaultSettingsPanel } from "./vaultSettings";

export type TabId =
  | "you" | "appearance" | "editor" | "files" | "daily" | "organize" | "features" | "community" | "calendar" | "companion"
  | "hotkeys" | "ai" | "advanced" | "access" | "vault" | "sync" | "learn" | "templates" | "bars" | "obsidian";

type Icon = typeof User;
export interface Entry {
  tab: TabId; icon?: Icon; keys: MessageKey[]; tags?: string; wide?: boolean; render: () => JSX.Element;
  /** More words to search by, read when the search runs (guide topics). */
  search?: () => string;
  /** Found by search but not listed in its tab (the tab shows it another way). */
  hidden?: boolean;
  /** Subheading inside its section; SECTION_GROUPS in sections.ts can set it too. */
  group?: MessageKey;
}

const e = (tab: TabId, icon: Icon | undefined, keys: MessageKey[], render: () => JSX.Element, extra: Partial<Pick<Entry, "tags" | "wide" | "search" | "hidden" | "group">> = {}): Entry =>
  ({ tab, icon, keys, render, ...extra });

// ---------- Row building blocks ----------

let rowId = 0;
/** Label at the start, control at the end. */
function Row(props: { label: string; hint?: string; children: (id: string) => JSX.Element }) {
  const id = `set-${++rowId}`;
  return (
    <div class="set-row">
      <label class="set-label" for={id}>
        <span>{props.label}</span>
        <Show when={props.hint}><small>{props.hint}</small></Show>
      </label>
      <div class="set-control">{props.children(id)}</div>
    </div>
  );
}

function Select<T extends string>(props: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; hint?: string }) {
  return (
    <Row label={props.label} hint={props.hint}>
      {(id) => (
        <select id={id} class="select" value={props.value} onChange={(ev) => props.onChange(ev.currentTarget.value as T)}>
          <For each={props.options}>{(o) => <option value={o.value}>{optionText(o)}</option>}</For>
        </select>
      )}
    </Row>
  );
}

function Range(props: { label: string; value: number; min: number; max: number; step: number; show: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <Row label={props.label}>
      {(id) => (
        <div class="set-range">
          <input id={id} type="range" min={props.min} max={props.max} step={props.step} value={props.value} onInput={(ev) => props.onChange(Number(ev.currentTarget.value))} />
          <output for={id}>{props.show(props.value)}</output>
        </div>
      )}
    </Row>
  );
}

/** Icon buttons for a small set of choices. */
function Segmented<T extends string>(props: { label: string; value: T; options: { value: T; label: string; icon?: Icon }[]; onChange: (v: T) => void }) {
  return (
    <div class="set-row">
      <span class="set-label" id={`seg-${props.label}`}><span>{props.label}</span></span>
      <div class="set-control">
        <div class="segmented" role="radiogroup" aria-labelledby={`seg-${props.label}`}>
          <For each={props.options}>
            {(o) => (
              <button role="radio" aria-checked={props.value === o.value} title={o.label} onClick={() => props.onChange(o.value)}>
                <Show when={o.icon}>{(() => { const I = o.icon!; return <I aria-hidden="true" />; })()}</Show>
                <span class="seg-label">{o.label}</span>
              </button>
            )}
          </For>
        </div>
      </div>
    </div>
  );
}

// ---------- Modules ----------

const MODULE_LABEL: Record<ModuleId, MessageKey> = {
  "daily-calendar": "module-daily-calendar",
  "recent-files": "module-recent-files",
  "pdf-support": "module-pdf-support",
  "zen-focus": "ribbon-focus",
  "ambient-effects": "module-ambient-effects",
  "companion-pet": "module-companion-pet",
  dashboard: "ribbon-dashboard",
  flashcards: "ribbon-flashcards",
  language: "ribbon-language",
  "media-shelf": "ribbon-media",
  people: "ribbon-people",
  "knowledge-graph": "ribbon-graph",
  mindmap: "ribbon-mindmap",
  canvas: "module-canvas",
  kanban: "ribbon-kanban",
  slides: "ribbon-slides",
  "project-mode": "ribbon-projects",
  "dependency-graph": "module-dependency-graph",
  "integrated-terminal": "ribbon-terminal",
  "mcp-bridge": "module-mcp-bridge",
  "developer-extensions": "module-developer-extensions",
  "advanced-ribbon-tools": "module-advanced-ribbon-tools",
  meditation: "view-meditation",
  "mood-log": "view-mood",
  habits: "view-habits",
  bookmarks: "view-bookmarks",
  "personal-site": "view-site",
  bases: "module-bases",
  workspaces: "module-workspaces",
  "note-composer": "module-note-composer",
  "audio-recorder": "module-audio-recorder",
  "web-viewer": "module-web-viewer",
};

const moduleOn = (id: ModuleId) => enabledModules(settings.experienceLevel, settings.moduleOverrides).has(id);
const setModule = (id: ModuleId, v: boolean) => updateSettings((c) => {
  const byLevel = enabledModules(c.experienceLevel, {}).has(id);
  if (v === byLevel) delete c.moduleOverrides[id];
  else c.moduleOverrides[id] = v;
});

function ModuleToggle(props: { id: ModuleId }) {
  return <Toggle label={t(MODULE_LABEL[props.id])} checked={moduleOn(props.id)} onChange={(v) => setModule(props.id, v)} />;
}

/** All optional features as a grid of switch tiles. */

/** Folder choices for a setting: the vault's folders plus the current value (even before it exists). */
async function clearAllHistory(): Promise<void> {
  if (!(await askConfirm(t("history-clear-all"), t("history-clear-all-confirm"), t("action-delete")))) return;
  await backend.historyClear().then(() => toast(t("history-cleared")), () => toast(t("menu-failed"), true));
}

/** Long paths keep their last folder in sight. */
const optionText = (o: { value: string; label: string }) => (o.value.includes("/") && o.value.replace(/\.md$/i, "") === o.label.replace(/\.md$/i, "") ? shortPath(o.label) : o.label);
function folderOptions(current: string, withRoot = true): { value: string; label: string }[] {
  const folders = new Set([...tree.folders]);
  if (current) folders.add(current);
  return [...(withRoot ? [{ value: "", label: t("files-root") }] : []), ...[...folders].sort().map((f) => ({ value: f, label: f }))];
}

// ---------- Appearance ----------

export const ACCENTS = ["#3b7ddd", "#1f9e8a", "#3f9b4f", "#c98a1c", "#d9566b", "#7c5cdb", "#64748b"];

const THEME_SWATCH: Record<ThemeId, [string, string, string]> = {
  "obsidian-slate": ["#0f1219", "#202534", "#eef0f6"],
  "midnight-carbon": ["#06070b", "#141722", "#f5f6fa"],
  "nord-arctic": ["#1f2530", "#384153", "#eceff4"],
  "catppuccin-mocha": ["#151522", "#2b2c44", "#cdd6f4"],
  "paper-daylight": ["#edf1f8", "#ffffff", "#141720"],
  "warm-parchment": ["#f2ead8", "#fcf7ec", "#31261b"],
  christmas: ["#f6f1ea", "#b11e31", "#ffffff"],
  matrix: ["#020803", "#0b3a14", "#00ff41"],
  "dark-academia": ["#191410", "#2d231c", "#ede0ca"],
};
/** Themes that bring their own accent color (shown on the swatch instead of yours). */
const THEME_ACCENT: Partial<Record<ThemeId, string>> = { christmas: "#b11e31", matrix: "#00c83a", "dark-academia": "#c49a5c" };

/** Which buttons the start page shows, in the order they were turned on. */
function StartButtonsPicker() {
  const on = () => startButtonIds();
  const toggle = (id: string) => {
    const cur = on();
    setPref("startButtons", (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]).join(","));
  };
  return (
    <div class="set-block">
      <div class="set-block-head"><span>{t("start-buttons")}</span></div>
      <small class="muted">{t("start-buttons-hint")}</small>
      <div class="start-btn-pick">
        <For each={START_BUTTONS.filter((b) => !b.when || b.when())}>
          {(b) => {
            const at = () => on().indexOf(b.id!);
            return (
              <button class="chip" classList={{ on: at() >= 0 }} aria-pressed={at() >= 0} onClick={() => toggle(b.id!)}>
                <Show when={at() >= 0} fallback={<b.icon />}><span class="start-btn-n">{at() + 1}</span></Show>
                <span>{t(b.key)}</span>
              </button>
            );
          }}
        </For>
      </div>
    </div>
  );
}

/** While an Obsidian theme is on, the app's own themes rest; one button brings them back. */
function OwnThemesOff() {
  return (
    <div class="own-themes-off">
      <Palette aria-hidden="true" />
      <div><strong>{t("ob-owns-look", { name: obsidianLook() })}</strong><small class="muted">{t("ob-owns-look-hint")}</small></div>
      <button class="btn sm" onClick={() => setPref("obsidianTheme", "")}>{t("ob-owns-look-back")}</button>
    </div>
  );
}

function ThemePicker() {
  return (
    <div class="theme-grid" role="radiogroup" aria-label={t("field-theme")}>
      <For each={THEMES}>
        {(id) => (
          <button role="radio" aria-checked={settings.appearance.theme === id} class="theme-tile" onClick={() => changeTheme(id)}>
            <span class="theme-swatch" style={{ background: THEME_SWATCH[id][0] }} aria-hidden="true">
              <span style={{ background: THEME_SWATCH[id][1] }} />
              <span style={{ background: THEME_ACCENT[id] ?? settings.appearance.accent }} />
              <i style={{ background: THEME_SWATCH[id][2] }} />
            </span>
            <span class="theme-name">{t(`theme-${id}`)}</span>
            <Show when={themeIsNew(id)}><span class="new-badge">{t("theme-new")}</span></Show>
          </button>
        )}
      </For>
    </div>
  );
}

/** One small on/off button in a theme's options. */
function PackChip(props: { icon: Icon; label: string; hint?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button class="pack-chip" aria-pressed={props.on} title={props.hint ?? props.label} onClick={() => props.onChange(!props.on)}>
      <Dynamic component={props.icon} aria-hidden="true" /><span>{props.label}</span>
    </button>
  );
}

/** Christmas, Matrix and Dark Academia: day or night, themed icons, decorations; all in a few small buttons. */
function ThemePackOptions() {
  const th = () => settings.appearance.theme;
  const extrasHint = () => t(th() === "christmas" ? "theme-pack-extras-xmas" : th() === "matrix" ? "theme-pack-extras-matrix" : "theme-pack-extras-academia");
  const mode = (): AcademiaMode => th() === "christmas"
    ? (settings.appearance.themeSystem ? "system" : settings.appearance.themeNight ? "night" : "day")
    : academiaPrefs(settings.appearance).mode;
  const setMode = (m: AcademiaMode) => {
    if (th() === "christmas") updateSettings((c) => { c.appearance.themeSystem = m === "system"; if (m !== "system") c.appearance.themeNight = m === "night"; });
    else setAcademia({ mode: m });
  };
  return (
    <Show when={th() === "christmas" || th() === "matrix" || th() === "dark-academia"}>
      <div class="theme-pack">
        <div class="theme-pack-head">
          <Sparkles aria-hidden="true" />
          <span>{t("theme-pack-title", { theme: t(`theme-${th()}`) })}</span>
          <Show when={th() !== "matrix"}>
            <div class="segmented theme-daynight" role="radiogroup" aria-label={t("theme-night-label")}>
              <For each={[{ v: "day", icon: Sun, key: "theme-day" }, { v: "night", icon: Moon, key: "theme-night" }, { v: "system", icon: Monitor, key: "da-system" }] as const}>
                {(o) => (
                  <button role="radio" aria-checked={mode() === o.v} title={t(o.key)} onClick={() => setMode(o.v as AcademiaMode)}>
                    <Dynamic component={o.icon} aria-hidden="true" /><span class="seg-label">{t(o.key)}</span>
                  </button>
                )}
              </For>
            </div>
          </Show>
        </div>
        <div class="pack-chips">
          <PackChip icon={Shapes} label={t("theme-pack-icons")} hint={t("theme-pack-icons-hint")} on={settings.appearance.themeIcons !== false} onChange={(v) => updateSettings((c) => { c.appearance.themeIcons = v; })} />
          <PackChip icon={Sparkles} label={t("theme-pack-extras")} hint={extrasHint()} on={settings.appearance.themeExtras !== false} onChange={(v) => updateSettings((c) => { c.appearance.themeExtras = v; })} />
          <Show when={th() === "dark-academia" && settings.appearance.themeExtras !== false}><AcademiaChips /></Show>
        </div>
        <Show when={th() === "dark-academia" && settings.appearance.themeExtras !== false}><AcademiaScenes /></Show>
        <Show when={th() === "dark-academia" && academiaPrefs(settings.appearance).sounds}><AcademiaSounds /></Show>
      </div>
    </Show>
  );
}

function setAcademia(patch: Partial<AcademiaPrefs>) {
  updateSettings((c) => { c.appearance.academia = { ...(c.appearance.academia ?? {}), ...patch }; });
}

/** Dark Academia's own decorations, each one button. */
function AcademiaChips() {
  const p = () => academiaPrefs(settings.appearance);
  return (
    <>
      <PackChip icon={Flower2} label={t("da-ornaments")} hint={t("da-ornaments-hint")} on={p().ornaments} onChange={(v) => setAcademia({ ornaments: v })} />
      <PackChip icon={ScrollText} label={t("da-paper")} hint={t("da-paper-hint")} on={p().paper} onChange={(v) => setAcademia({ paper: v })} />
      <PackChip icon={Flame} label={t("da-candle")} hint={t("da-candle-hint")} on={p().candle} onChange={(v) => setAcademia({ candle: v })} />
      <PackChip icon={Heading} label={t("da-fonts")} hint={t("da-fonts-hint")} on={p().classicFonts} onChange={(v) => setAcademia({ classicFonts: v })} />
      <PackChip icon={Type} label={t("da-editor-font")} hint={t("da-editor-font-hint")} on={p().editorFont} onChange={(v) => setAcademia({ editorFont: v })} />
      <PackChip icon={Volume2} label={t("da-sounds")} hint={t("da-sounds-hint")} on={p().sounds} onChange={(v) => setAcademia({ sounds: v, stopAt: 0 })} />
    </>
  );
}

const ACADEMIA_SCENES: AcademiaScene[] = ["", "study", "astrolabe", "library"];
const SCENE_FILES = import.meta.glob("../../assets/academia/*.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const sceneUrl = (id: AcademiaScene) => (id ? SCENE_FILES[`../../assets/academia/${id}.webp`] ?? "" : "");

/** Background: none, three pictures or your own photo, as small thumbnails in one row. */
function AcademiaScenes() {
  const p = () => academiaPrefs(settings.appearance);
  const own = () => academiaCustomUrl();
  const upload = async () => {
    const f = await pickAndCropImage({ aspect: 16 / 9, width: 1920, title: t("da-scene-custom"), name: "dark-academia-background" });
    if (!f) return;
    await setAcademiaCustomImage(f);
    setAcademia({ scene: "custom" });
  };
  return (
    <div class="da-scenes" role="radiogroup" aria-label={t("da-scene")}>
      <For each={ACADEMIA_SCENES}>
        {(id) => (
          <button class="da-scene" role="radio" aria-checked={p().scene === id} title={t(`da-scene-${id || "none"}`)} onClick={() => setAcademia({ scene: id })}>
            <span style={id ? { "background-image": `url("${sceneUrl(id)}")` } : undefined} aria-hidden="true"><Show when={!id}><Ban /></Show></span>
            <span>{t(`da-scene-${id || "none"}`)}</span>
          </button>
        )}
      </For>
      <button class="da-scene" role="radio" aria-checked={p().scene === "custom"} title={t("da-scene-custom")} onClick={() => (own() ? setAcademia({ scene: "custom" }) : void upload())}>
        <span style={own() ? { "background-image": `url("${own()}")` } : undefined} aria-hidden="true"><Show when={!own()}><ImagePlus /></Show></span>
        <span>{t("da-scene-custom")}</span>
        <Show when={own()}>
          <i class="da-scene-edit" role="button" tabindex="0" title={t("da-scene-change")} aria-label={t("da-scene-change")}
            onClick={(e) => { e.stopPropagation(); void upload(); }} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); void upload(); } }}><Pencil /></i>
        </Show>
      </button>
    </div>
  );
}

const ACADEMIA_SOUNDS: AcademiaSound[] = ["music", "library", "pages", "fireplace", "rain", "clock", "quill"];
function AcademiaSounds() {
  const p = () => academiaPrefs(settings.appearance);
  const mix = () => academiaMix(p());
  const toggle = (id: AcademiaSound) => {
    const cur = mix().soundList;
    const levels = mix().soundLevels;
    setAcademia({
      soundPreset: "custom",
      soundLevels: levels[id] === 0 ? { ...levels, [id]: 75 } : levels,
      soundList: cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id],
    });
  };
  const adjust = (id: AcademiaSound, level: number) => {
    const { soundList, soundLevels } = mix();
    setAcademia({
      soundPreset: "custom",
      soundList: soundList.includes(id) ? soundList : [...soundList, id],
      soundLevels: { ...soundLevels, [id]: level },
    });
  };
  return (
    <div class="da-mixer">
      <div class="da-sounds">
        <strong>{t("da-presets")}</strong>
        <For each={["custom", "library", "study", "astrolabe"] as const}>
          {scene => (
            <button class="chip sm" classList={{ on: p().soundPreset === scene }}
              aria-pressed={p().soundPreset === scene} onClick={() => setAcademia({ soundPreset: scene })}>
              {scene === "custom" ? t("da-my-mix") : t(`da-scene-${scene}`)}
            </button>
          )}
        </For>
        <label class="da-volume" title={t("da-volume")}>
          <Volume2 aria-hidden="true" />
          <input type="range" min={0} max={100} step={5} value={p().volume} aria-label={t("da-volume")} onInput={(ev) => setAcademia({ volume: Number(ev.currentTarget.value) })} />
        </label>
      </div>
      <div class="da-tracks">
        <For each={ACADEMIA_SOUNDS}>{id => {
          const active = () => mix().soundList.includes(id);
          const name = () => t(`da-sound-${id}`);
          return (
            <div class="da-track" classList={{ playing: active() }}>
              <button aria-pressed={active()} onClick={() => toggle(id)}>
                {id === "music" ? <Music2 /> : active() ? <Volume2 /> : <VolumeX />}
                {name()}
              </button>
              <input type="range" min={0} max={100} aria-label={name()}
                value={active() ? mix().soundLevels[id] ?? 75 : 0}
                onInput={ev => adjust(id, Number(ev.currentTarget.value))} />
            </div>
          );
        }}</For>
      </div>
      <div class="da-sounds">
        <span>{t("da-stop")}</span>
        <For each={[15, 30, 60]}>{minutes => (
          <button class="chip sm" onClick={() => setAcademia({ stopAt: Date.now() + minutes * 60000 })}>
            {t("proj-minutes", { minutes })}
          </button>
        )}</For>
        <Show when={p().stopAt}>
          <time dir="auto">{new Date(p().stopAt).toLocaleTimeString(settings.language || undefined, { hour: "2-digit", minute: "2-digit" })}</time>
          <button class="chip sm" onClick={() => setAcademia({ stopAt: 0 })}>{t("sync-off")}</button>
        </Show>
      </div>
    </div>
  );
}

function AccentPicker() {
  const fixed = () => !!obsidianLook() || !!THEME_ACCENT[settings.appearance.theme];
  return (
    <div class="set-row">
      <span class="set-label"><span>{t("field-accent")}</span><Show when={fixed()}><small class="muted">{t(obsidianLook() ? "accent-theme-obsidian" : settings.appearance.theme === "matrix" ? "accent-theme-fixed-matrix" : settings.appearance.theme === "dark-academia" ? "accent-theme-fixed-academia" : "accent-theme-fixed")}</small></Show></span>
      <div class="set-control accent-row" classList={{ "is-off": fixed() }} role="radiogroup" aria-label={t("field-accent")}>
        <For each={ACCENTS}>
          {(c) => (
            <button role="radio" class="accent-dot" aria-checked={settings.appearance.accent.toLowerCase() === c} aria-label={c} title={c}
              style={{ background: c }} onClick={() => updateSettings((x) => { x.appearance.accent = c; })} />
          )}
        </For>
        <label class="accent-dot custom" title={t("accent-custom")}>
          <input type="color" aria-label={t("accent-custom")} value={settings.appearance.accent} onInput={(ev) => updateSettings((c) => { c.appearance.accent = ev.currentTarget.value; })} />
          <Plus aria-hidden="true" />
        </label>
      </div>
    </div>
  );
}

// ---------- You ----------

function ImportantDates() {
  const add = () => personal.update((p) => { p.dates.push({ id: `d${Date.now().toString(36)}`, label: "", date: "" }); });
  return (
    <div class="set-block">
      <div class="set-block-head">
        <PartyPopper aria-hidden="true" /><span>{t("personal-dates")}</span>
        <button class="icon-btn sm" title={t("personal-date-add")} aria-label={t("personal-date-add")} onClick={add}><Plus /></button>
      </div>
      <ul class="dates-list">
        <Index each={personal.state.dates}>
          {(d, i) => (
            <li>
              <input class="input sm" dir="auto" placeholder={t("personal-date-label")} aria-label={t("personal-date-label")} value={d().label}
                onChange={(ev) => { const v = ev.currentTarget.value; personal.update((p) => { p.dates[i].label = v; }); }} />
              <DatePicker size="sm" noYear label={t("personal-date-when")} value={d().date.length === 5 ? `2000-${d().date}` : d().date}
                onChange={(v) => { if (v) personal.update((p) => { p.dates[i].date = v.slice(5); }); }} />
              <button class="icon-btn sm" title={t("action-delete")} aria-label={t("action-delete")} onClick={() => personal.update((p) => { p.dates.splice(i, 1); })}><Trash2 /></button>
            </li>
          )}
        </Index>
      </ul>
    </div>
  );
}

// ---------- Entries ----------

export const ENTRIES: Entry[] = [
  // You
  e("you", User, ["personal-name"], () => (
    <Row label={t("personal-name")}>
      {(id) => <input id={id} class="input" dir="auto" autocomplete="given-name" value={personal.state.name} onChange={(ev) => { const v = ev.currentTarget.value.trim(); personal.update((p) => { p.name = v; }); }} />}
    </Row>
  ), { tags: "name nickname greeting profile me" }),
  e("you", Cake, ["personal-birthday"], () => (
    <Row label={t("personal-birthday")}>
      {(id) => <DatePicker id={id} value={personal.state.birthday} onChange={(v) => personal.update((p) => { p.birthday = v; })} clearable />}
    </Row>
  ), { tags: "birthday born age date of birth" }),
  e("you", PartyPopper, ["personal-dates", "personal-date-add"], () => <ImportantDates />, { tags: "anniversary event countdown reminder", wide: true }),
  e("you", Languages, ["field-language"], () => (
    <Row label={t("field-language")}>
      {(id) => (
        <select id={id} class="select" value={settings.language ?? "en"} onChange={(ev) => changeLanguage(ev.currentTarget.value as LanguageCode)}>
          <For each={LANGUAGES}>{(l) => <option value={l.code} lang={l.code}>{l.name}</option>}</For>
        </select>
      )}
    </Row>
  ), { tags: "language locale persian farsi english translate rtl" }),
  e("you", Rocket, ["pref-keep-tabs", "pref-keep-tabs-hint"], () => (
    <Toggle label={t("pref-keep-tabs")} hint={t("pref-keep-tabs-hint")} checked={pref("keepTabs")} onChange={(v) => setPref("keepTabs", v)} />
  ), { tags: "tabs restore reopen close start pinned session" }),
  e("you", Rocket, ["startup-screen", "startup-last", "startup-empty", "startup-daily", "startup-dashboard"], () => (
    <Select<StartupScreen> label={t("startup-screen")} value={pref("startup")}
      options={(["last", "empty", "daily", "dashboard"] as const).map((v) => ({ value: v, label: t(`startup-${v}`) }))}
      onChange={(v) => setPref("startup", v)} />
  ), { tags: "open launch start begin home" }),
  e("you", Music2, ["personal-startup-sound"], () => (
    <Toggle label={t("personal-startup-sound")} checked={personal.state.startupSound} onChange={(v) => personal.update((p) => { p.startupSound = v; })}
      after={<button class="icon-btn sm toggle-play" title={t("personal-sound-test")} aria-label={t("personal-sound-test")} onClick={(e) => { e.preventDefault(); void playStartSound(); }}><Play /></button>} />
  ), { tags: "sound chime audio welcome launch" }),
  e("you", MessageSquareText, ["personal-greet"], () => (
    <Toggle label={t("personal-greet")} checked={personal.state.greet} onChange={(v) => personal.update((p) => { p.greet = v; })} />
  ), { tags: "welcome hello greeting message" }),
  e("you", Volume2, ["pref-ui-sounds"], () => <PrefToggle k="uiSounds" label={t("pref-ui-sounds")} />, { tags: "sound click effect button audio feedback" }),
  e("you", RefreshCw, ["update-check-title", "update-check"], () => <UpdateSettings />, { tags: "update upgrade new version latest release download install apk" }),
  e("you", Sparkles, ["whats-new-title", "whats-new-open", "whats-new-auto"], () => <WhatsNewSettings />, { tags: "what's new changelog release notes changes fixed version update" }),

  // Appearance
  e("appearance", undefined, ["field-theme", "theme-pack-icons", "theme-pack-extras", "theme-night", "da-candle", "da-paper", "da-sounds", "da-scene", "da-scene-custom", ...THEMES.map((x) => `theme-${x}` as MessageKey)], () => <Show when={!obsidianLook()} fallback={<OwnThemesOff />}><ThemePicker /><ThemePackOptions /></Show>, { tags: "dark light color colour mode night", wide: true }),
  e("appearance", undefined, ["ob-theme", "ob-theme-hint", "ob-browse-themes"], () => <ThemeSettings />, { tags: "obsidian community theme css", wide: true }),
  e("appearance", Palette, ["field-accent", "accent-custom"], () => <AccentPicker />, { tags: "color colour highlight tint brand" }),
  e("appearance", Type, ["field-ui-font", "font-search", "font-load-system"], () => (
    <Row label={t("field-ui-font")}>{() => <FontPicker label={t("field-ui-font")} value={settings.appearance.uiFont} onChange={(v) => updateSettings((c) => { c.appearance.uiFont = v; })} />}</Row>
  ), { tags: "font typeface family typography face system google", wide: true }),
  e("appearance", Heading, ["type-style", "type-style-hint", "ns-customize", ...TYPE_STYLES.map((x) => `type-style-${x.id}` as MessageKey)], () => <TypeStylePicker />, { tags: "typography font heading title list bullet quote style pairing serif sans preset beautiful mix combine custom", wide: true }),
  e("appearance", Type, ["field-ui-font-size"], () => (
    <Range label={t("field-ui-font-size")} value={settings.appearance.uiFontSize ?? 16} min={12} max={20} step={1} show={(v) => `${v}px`} onChange={(v) => updateSettings((c) => { c.appearance.uiFontSize = v; })} />
  ), { tags: "text size bigger smaller menus interface" }),
  e("appearance", Sparkles, ["field-low-power", "field-low-power-hint"], () => (
    <Toggle label={t("field-low-power")} hint={t("field-low-power-hint")} checked={settings.appearance.lowPowerMode}
      onChange={(value) => updateSettings((config) => { config.appearance.lowPowerMode = value; })} />
  ), { tags: "performance lite battery low power blur animation fps" }),
  e("appearance", Droplets, ["field-glass-blur"], () => (
    <Range label={t("field-glass-blur")} value={settings.appearance.glassBlur} min={0} max={40} step={1} show={(v) => `${v}px`} onChange={(v) => updateSettings((c) => { c.appearance.glassBlur = v; })} />
  ), { tags: "glass frosted blur transparency" }),
  e("appearance", Contrast, ["field-glass-opacity"], () => (
    <Range label={t("field-glass-opacity")} value={settings.appearance.glassOpacity} min={0.2} max={0.95} step={0.01} show={(v) => `${Math.round(v * 100)}%`} onChange={(v) => updateSettings((c) => { c.appearance.glassOpacity = v; })} />
  ), { tags: "glass transparency opacity see through" }),
  e("appearance", undefined, ["field-radius", "radius-sharp", "radius-balanced", "radius-soft"], () => (
    <Segmented<RadiusScale> label={t("field-radius")} value={settings.appearance.radius}
      options={(["sharp", "balanced", "soft"] as const).map((v) => ({ value: v, label: t(`radius-${v}`) }))}
      onChange={(v) => updateSettings((c) => { c.appearance.radius = v; })} />
  ), { tags: "corners round rounded square" }),
  e("appearance", undefined, ["field-density", "density-compact", "density-comfortable", "density-spacious"], () => (
    <Segmented<Density> label={t("field-density")} value={settings.appearance.density}
      options={(["compact", "comfortable", "spacious"] as const).map((v) => ({ value: v, label: t(`density-${v}`) }))}
      onChange={(v) => updateSettings((c) => { c.appearance.density = v; })} />
  ), { tags: "size spacing compact small big font" }),
  e("appearance", LayoutPanelLeft, ["focus-profile", "focus-clean-minimal", "focus-deep-writing", "focus-review-quiz", "focus-full-studio", "focus-layout-hint", "focus-parts"], () => <FocusLayouts />, { tags: "layout panels sidebars workspace minimal focus writing review studio custom pet format bar ribbon status", wide: true }),
  e("appearance", Sparkles, ["field-ambient-mesh"], () => <Toggle label={t("field-ambient-mesh")} checked={settings.appearance.ambientMesh} onChange={(v) => updateSettings((c) => { c.appearance.ambientMesh = v; })} />, { tags: "background glow animation" }),
  e("appearance", Sparkles, ["music-overlay-setting"], () => <Toggle label={t("music-overlay-setting")} checked={pref("musicOverlay")} onChange={(v) => setPref("musicOverlay", v)} />, { tags: "music ambience player overlay" }),
  e("bars", undefined, ["bar-editor", "bar-editor-hint", "bar-add"], () => <ToolbarSettings />, { tags: "toolbar format buttons arrange order customize editor icons", wide: true }),
  e("bars", undefined, ["bar-nav", "bar-nav-hint", "bar-add"], () => <NavSettings />, { tags: "phone mobile bottom bar navigation buttons arrange order customize", wide: true }),
  e("bars", undefined, ["gest-swipe", "gest-swipe-hint", "gest-pull", "gest-pull-hint"], () => <GestureSettings />, { tags: "swipe finger pull down gesture phone mobile sidebar drawer", wide: true }),
  e("appearance", LayoutGrid, ["start-buttons", "start-buttons-hint"], () => <StartButtonsPicker />, { tags: "start page empty buttons shortcuts home new tab" }),
  e("appearance", PanelTop, ["shell-status-bar-label"], () => <Toggle label={t("shell-status-bar-label")} checked={profile.panels.statusBar} onChange={(v) => updateProfile((p) => { p.panels.statusBar = v; })} />, { tags: "footer bottom bar words count" }),
  e("appearance", Image, ["banner-title"], () => (
    <div class="set-row"><span class="set-label"><span>{t("banner-title")}</span></span><button class="btn sm" onClick={() => setOverlay("banner")}>{t("banner-edit")}</button></div>
  ), { tags: "cover header picture image vault banner" }),

  // Editor
  e("editor", undefined, ["editor-default-mode", "mode-editor", "mode-split", "mode-reader"], () => (
    <Segmented<DefaultMode> label={t("editor-default-mode")} value={pref("editorDefaultMode")}
      options={([["editor", FileText], ["split", Columns2], ["reader", BookOpenCheck]] as const).map(([v, icon]) => ({ value: v, label: t(`mode-${v}`), icon }))}
      onChange={(v) => setPref("editorDefaultMode", v)} />
  ), { tags: "view preview read edit split open" }),
  e("editor", Eye, ["pref-live-preview", "pref-live-preview-hint"], () => <PrefToggle k="livePreview" label={t("pref-live-preview")} hint={t("pref-live-preview-hint")} />, { tags: "live preview render wysiwyg markdown hide symbols obsidian edit line" }),
  e("editor", Type, ["editor-typeface", "font-app-default", "font-search"], () => (
    <Row label={t("editor-typeface")}>{() => <FontPicker label={t("editor-typeface")} allowDefault value={pref("editorFont")} onChange={(v) => setPref("editorFont", v)} />}</Row>
  ), { tags: "font typeface family typography face writing", wide: true }),
  e("editor", Type, ["editor-font-size"], () => <Range label={t("editor-font-size")} value={pref("fontSize")} min={11} max={26} step={1} show={(v) => `${v}px`} onChange={(v) => setPref("fontSize", v)} />, { tags: "text size bigger smaller zoom" }),
  e("editor", Type, ["pref-wheel-zoom"], () => <PrefToggle k="wheelZoom" label={t("pref-wheel-zoom")} />, { tags: "zoom wheel ctrl size text" }),
  e("editor", Type, ["pref-code-font", "font-app-default"], () => (
    <Row label={t("pref-code-font")}>{() => <FontPicker label={t("pref-code-font")} allowDefault value={pref("codeFont")} onChange={(v) => setPref("codeFont", v)} />}</Row>
  ), { tags: "code monospace font typeface" }),
  e("editor", Languages, ["pref-direction", "pref-direction-hint", "direction-auto", "direction-ltr", "direction-rtl"], () => (
    <Select<"auto" | "ltr" | "rtl"> label={t("pref-direction")} hint={t("pref-direction-hint")} value={pref("noteDirection")}
      options={(["auto", "ltr", "rtl"] as const).map((v) => ({ value: v, label: t(`direction-${v}`) }))} onChange={(v) => setPref("noteDirection", v)} />
  ), { tags: "rtl ltr right to left direction persian arabic" }),
  e("editor", AlignJustify, ["editor-line-height"], () => <Range label={t("editor-line-height")} value={pref("lineHeight")} min={1.2} max={2.4} step={0.1} show={(v) => v.toFixed(1)} onChange={(v) => setPref("lineHeight", v)} />, { tags: "spacing leading lines" }),
  e("editor", Ruler, ["editor-readable", "editor-readable-hint", "editor-line-width"], () => (
    <>
      <Toggle label={t("editor-readable")} hint={t("editor-readable-hint")} checked={pref("readableLine")} onChange={(v) => setPref("readableLine", v)} />
      <Show when={pref("readableLine")}>
        <Range label={t("editor-line-width")} value={pref("lineWidth")} min={480} max={1400} step={20} show={(v) => `${v}px`} onChange={(v) => setPref("lineWidth", v)} />
      </Show>
    </>
  ), { tags: "width narrow column wide full centered readable line length margins obsidian" }),
  e("editor", ListOrdered, ["editor-line-numbers"], () => <Toggle label={t("editor-line-numbers")} checked={pref("lineNumbers")} onChange={(v) => setPref("lineNumbers", v)} />, { tags: "gutter numbers" }),
  e("editor", Play, ["pref-youtube-style", "pref-youtube-style-hint"], () => (
    <Select<"player" | "card"> label={t("pref-youtube-style")} hint={t("pref-youtube-style-hint")} value={pref("youtubeStyle")}
      options={[{ value: "player", label: t("youtube-style-player") }, { value: "card", label: t("youtube-style-card") }]}
      onChange={(v) => setPref("youtubeStyle", v)} />
  ), { tags: "youtube video embed player card link" }),
  e("editor", AppWindow, ["pref-same-tab", "pref-same-tab-hint"], () => <PrefToggle k="sameTab" label={t("pref-same-tab")} hint={t("pref-same-tab-hint")} />, { tags: "tabs open link new tab same tab ctrl click obsidian" }),
  e("editor", Link2, ["pref-link-style", "link-style-name", "link-style-card"], () => (
    <Select<"name" | "card"> label={t("pref-link-style")} value={pref("linkStyle")}
      options={[{ value: "name", label: t("link-style-name") }, { value: "card", label: t("link-style-card") }]}
      onChange={(v) => setPref("linkStyle", v)} />
  ), { tags: "link wikilink preview card embed note title" }),
  e("editor", Link2, ["pref-link-format", "pref-link-format-hint", "link-format-shortest", "link-format-relative", "link-format-absolute"], () => (
    <Select<"shortest" | "relative" | "absolute"> label={t("pref-link-format")} hint={t("pref-link-format-hint")} value={pref("linkFormat")}
      options={[{ value: "shortest", label: t("link-format-shortest") }, { value: "relative", label: t("link-format-relative") }, { value: "absolute", label: t("link-format-absolute") }]}
      onChange={(v) => setPref("linkFormat", v)} />
  ), { tags: "new link format path relative absolute shortest obsidian" }),
  e("editor", Link2, ["pref-wikilinks", "pref-wikilinks-hint"], () => <PrefToggle k="useWikilinks" label={t("pref-wikilinks")} hint={t("pref-wikilinks-hint")} />, { tags: "wikilink markdown link brackets obsidian" }),
  e("editor", Link2, ["pref-update-links", "pref-update-links-hint"], () => <PrefToggle k="autoUpdateLinks" label={t("pref-update-links")} hint={t("pref-update-links-hint")} />, { tags: "rename move link update wikilink" }),
  e("editor", Superscript, ["pref-footnotes", "pref-footnotes-hint", "footnotes-end", "footnotes-popup", "footnotes-both"], () => (
    <Select<"end" | "popup" | "both"> label={t("pref-footnotes")} hint={t("pref-footnotes-hint")} value={pref("footnoteMode")}
      options={[{ value: "both", label: t("footnotes-both") }, { value: "popup", label: t("footnotes-popup") }, { value: "end", label: t("footnotes-end") }]}
      onChange={(v) => setPref("footnoteMode", v)} />
  ), { tags: "footnote footnotes note reference endnote پاورقی" }),
  e("editor", CaseSensitive, ["pref-format-bar"], () => <PrefToggle k="formatBar" label={t("pref-format-bar")} />, { tags: "toolbar bold italic buttons formatting" }),
  e("editor", Brackets, ["pref-show-properties"], () => <PrefToggle k="showProperties" label={t("pref-show-properties")} />, { tags: "frontmatter yaml metadata properties" }),
  e("editor", Eye, ["pref-props-reader"], () => <PrefToggle k="propsInReader" label={t("pref-props-reader")} />, { tags: "frontmatter metadata reader preview" }),
  e("editor", ArrowDownUp, ["pref-scroll-sync"], () => <PrefToggle k="scrollSync" label={t("pref-scroll-sync")} />, { tags: "scroll sync split preview" }),
  e("editor", LayoutPanelLeft, ["pref-fold-headings"], () => <PrefToggle k="foldHeadings" label={t("pref-fold-headings")} />, { tags: "collapse fold headings sections" }),
  e("editor", Brackets, ["editor-autopair", "pref-autopair-md"], () => (
    <>
      <Toggle label={t("editor-autopair")} checked={pref("autopair")} onChange={(v) => setPref("autopair", v)} />
      <PrefToggle k="autopairMarkdown" label={t("pref-autopair-md")} />
    </>
  ), { tags: "brackets quotes close pair wrap" }),
  e("editor", Languages, ["selcard-settings", "selcard-button", "selcard-provider", "selcard-key", "selcard-target"], () => <SelectionCardSettings />, { tags: "flashcard card selection select word phrase translate translation google deepl key vocabulary ترجمه فلشکارت", wide: true }),
  e("editor", SpellCheck, ["editor-spellcheck"], () => <Toggle label={t("editor-spellcheck")} checked={pref("spellcheck")} onChange={(v) => setPref("spellcheck", v)} />, { tags: "spelling typo check" }),
  e("editor", SpellCheck, ["spell-langs", "spell-langs-hint", "spell-words", "spell-words-hint"], () => (
    <div class="stack">
      <div class="set-block-head"><span>{t("spell-langs")}</span></div>
      <p class="hint">{t("spell-langs-hint")}</p>
      <div class="chips" role="group" aria-label={t("spell-langs")}>
        <button class="chip" aria-pressed={!spellLangs().length} onClick={() => setPref("spellLangs", "")}>{t("spell-system")}</button>
        <For each={SPELL_LANGS}>{(l) => (
          <button class="chip" lang={l.id} aria-pressed={spellLangs().includes(l.id)} onClick={() => { const on = spellLangs(); setPref("spellLangs", (on.includes(l.id) ? on.filter((x) => x !== l.id) : [...on, l.id]).join(",")); if (!pref("spellcheck")) setPref("spellcheck", true); }}>{l.name}</button>
        )}</For>
      </div>
      <Show when={spellLangs().length}>
        <Row label={t("spell-words")} hint={t("spell-words-hint")}>
          {(id) => <textarea id={id} class="input" rows={4} dir="auto" value={pref("spellWords")} onChange={(ev) => setPref("spellWords", ev.currentTarget.value.split("\n").map((x) => x.trim()).filter(Boolean).join("\n"))} />}
        </Row>
      </Show>
    </div>
  ), { tags: "spelling dictionary language words add typo", wide: true }),
  e("editor", ClipboardPaste, ["pref-paste-html", "pref-paste-html-hint"], () => <PrefToggle k="pasteHtml" label={t("pref-paste-html")} hint={t("pref-paste-html-hint")} />, { tags: "paste html markdown web convert clipboard" }),
  e("editor", Keyboard, ["pref-vim", "pref-vim-hint"], () => <PrefToggle k="vimMode" label={t("pref-vim")} hint={t("pref-vim-hint")} />, { tags: "vim vi modal keys keybindings" }),
  e("editor", SquareRadical, ["editor-strict-breaks"], () => <Toggle label={t("editor-strict-breaks")} checked={pref("strictBreaks")} onChange={(v) => setPref("strictBreaks", v)} />, { tags: "line break newline markdown" }),
  e("editor", Keyboard, ["pref-indent-tabs"], () => <PrefToggle k="indentTabs" label={t("pref-indent-tabs")} />, { tags: "tab spaces indent" }),
  e("editor", AlignJustify, ["pref-indent-guides"], () => <PrefToggle k="indentGuides" label={t("pref-indent-guides")} />, { tags: "indentation guides lines" }),
  e("editor", Keyboard, ["editor-tab-size"], () => (
    <Select<string> label={t("editor-tab-size")} value={String(pref("tabSize"))} options={["2", "4", "8"].map((v) => ({ value: v, label: v }))} onChange={(v) => setPref("tabSize", Number(v))} />
  ), { tags: "indent spaces tab" }),

  e("editor", Combine, ["composer-template", "composer-template-hint", "composer-leave"], () => (
    <Show when={moduleOn("note-composer")} fallback={<ModuleToggle id="note-composer" />}>
      <Select<string> label={t("composer-template")} hint={t("composer-template-hint")} value={pref("composerTemplate")}
        options={[{ value: "", label: t("daily-template-none") }, ...tree.notes.filter((n) => n.kind === "markdown").map((n) => ({ value: n.path, label: n.path.replace(/\.md$/i, "") }))]}
        onChange={(v) => setPref("composerTemplate", v)} />
      <Select<"link" | "embed" | "none"> label={t("composer-leave")} value={pref("composerLeave")}
        options={(["link", "embed", "none"] as const).map((v) => ({ value: v, label: t(`composer-leave-${v}`) }))} onChange={(v) => setPref("composerLeave", v)} />
    </Show>
  ), { tags: "note composer merge extract split refactor template link embed", group: "module-note-composer" }),
  ...(isDesktopApp ? [e("files", AppWindow, ["web-links-setting", "web-links-setting-hint", "web-search-setting", "web-clip-folder", "web-block-ads", "web-block-ads-hint"], () => (
    <Show when={moduleOn("web-viewer")} fallback={<ModuleToggle id="web-viewer" />}>
      <PrefToggle k="webViewerLinks" label={t("web-links-setting")} hint={t("web-links-setting-hint")} />
      <PrefToggle k="webBlockAds" label={t("web-block-ads")} hint={t("web-block-ads-hint")} />
      <Row label={t("web-search-setting")} hint={t("web-search-setting-hint")}>{(id) => <input id={id} class="input" dir="ltr" value={pref("webSearch")} onChange={(ev) => { const v = ev.currentTarget.value.trim(); if (/^https?:\/\/.*%s/i.test(v)) setPref("webSearch", v); else ev.currentTarget.value = pref("webSearch"); }} />}</Row>
      <Row label={t("web-clip-folder")}>{(id) => <input id={id} class="input" dir="auto" value={pref("webClipFolder")} onChange={(ev) => setPref("webClipFolder", ev.currentTarget.value.trim().replace(/^\/+|\/+$/g, ""))} />}</Row>
    </Show>
  ), { tags: "web viewer browser page links external search engine ads clip clippings save", group: "module-web-viewer" })] : []),

  // Files and daily notes
  e("files", FilePlus, ["files-new-note-folder", "files-root"], () => (
    <Select<string> label={t("files-new-note-folder")} hint={pref("pkmMethod") !== "none" && !pref("newNoteFolder") ? t("files-new-note-auto-hint", { path: autoNoteFolder() || "/" }) : undefined} value={pref("newNoteFolder")}
      options={[{ value: "", label: pref("pkmMethod") === "none" ? t("files-root") : t("files-new-note-auto") }, { value: ".", label: t("files-same-folder") }, ...[...tree.folders].sort().map((f) => ({ value: f, label: f }))]}
      onChange={(v) => setPref("newNoteFolder", v)} />
  ), { tags: "folder location new note where" }),
  e("files", Paperclip, ["pref-attachment-folder", "pref-attachment-mode", "attach-copy", "attach-move", "attach-link"], () => (
    <>
      <Select<string> label={t("pref-attachment-folder")} value={pref("attachmentFolder").startsWith("./") && pref("attachmentFolder") !== "./" ? "./name" : pref("attachmentFolder")}
        options={[...folderOptions(pref("attachmentFolder").startsWith("./") ? "" : pref("attachmentFolder")).slice(0, 1), { value: "./", label: t("attach-beside") }, { value: "./name", label: t("attach-subfolder") }, ...folderOptions(pref("attachmentFolder").startsWith("./") ? "" : pref("attachmentFolder")).slice(1)]}
        onChange={(v) => setPref("attachmentFolder", v === "./name" ? "./attachments" : v)} />
      <Show when={/^\.\/./.test(pref("attachmentFolder"))}>
        <Row label={t("attach-subfolder-name")}>{(id) => <input id={id} class="input" dir="auto" value={pref("attachmentFolder").slice(2)} onChange={(ev) => setPref("attachmentFolder", `./${ev.currentTarget.value.replace(/^[./\\]+|[/\\]+$/g, "").trim() || "attachments"}`)} />}</Row>
      </Show>
      <Select<"copy" | "move" | "link"> label={t("pref-attachment-mode")} value={pref("attachmentMode")}
        options={[{ value: "copy", label: t("attach-copy") }, { value: "move", label: t("attach-move") }, { value: "link", label: t("attach-link") }]}
        onChange={(v) => setPref("attachmentMode", v)} />
    </>
  ), { tags: "image picture attachment paste drop folder copy move link assets" }),
  e("organize", Network, ["pref-pkm-method", "pref-pkm-method-hint", "pkm-roles"], () => (
    <>
      <Select<PkmMethod> label={t("pref-pkm-method")} hint={t(`pkm-${pref("pkmMethod")}-hint` as "pkm-none-hint")} value={pref("pkmMethod") as PkmMethod}
        options={PKM_METHODS.map((m) => ({ value: m, label: t(`pkm-${m}`) }))}
        onChange={(v) => { setPref("pkmMethod", v); if (v === "zettel") void setupZettel(); else if (v !== "none") void setupSystem(); }} />
      <Show when={pref("pkmMethod") === "zettel"}>
        <Select<string> label={t("pref-zettel-folder")} value={pref("zettelFolder")} options={folderOptions(pref("zettelFolder"), false)} onChange={(v) => { setPref("zettelFolder", v); void setupZettel(); }} />
      </Show>
      <Show when={pref("pkmMethod") !== "none" && pref("pkmMethod") !== "zettel"}>
        <div class="pkm-roles" role="group" aria-label={t("pkm-roles")}>
          <span class="pkm-roles-title">{t("pkm-roles")}</span>
          <For each={activeRoles()}>{(r) => (
            <div class="pkm-role-row">
              <span class="pkm-role-name"><Dynamic component={roleIcon(r.id)} aria-hidden="true" />{t(`para-${r.id}` as "para-projects")}</span>
              <select class="select sm" aria-label={t(`para-${r.id}` as "para-projects")} value={r.folder} onChange={(ev) => { setRoleFolder(r.id, ev.currentTarget.value); void setupSystem(); }}>
                <For each={folderOptions(r.folder, false)}>{(o) => <option value={o.value}>{optionText(o)}</option>}</For>
              </select>
            </div>
          )}</For>
          <span class="muted sm">{t("pkm-roles-hint")}</span>
        </div>
      </Show>
    </>
  ), { tags: "para zettelkasten gtd getting things done ace atlas lyt projects areas resources archive inbox method organize pkm roles" }),
  e("organize", Film, ["pref-media-books-folder", "pref-media-movies-folder"], () => (
    <>
      <Select<string> label={t("pref-media-books-folder")} value={pref("mediaBooksFolder")} options={folderOptions(pref("mediaBooksFolder"), false)} onChange={(v) => setPref("mediaBooksFolder", v)} />
      <Select<string> label={t("pref-media-movies-folder")} value={pref("mediaMoviesFolder")} options={folderOptions(pref("mediaMoviesFolder"), false)} onChange={(v) => setPref("mediaMoviesFolder", v)} />
    </>
  ), { tags: "books movies films series cinema shelf folder" }),
  e("organize", Users, ["pref-people-folder"], () => (
    <Select<string> label={t("pref-people-folder")} value={pref("peopleFolder")} options={folderOptions(pref("peopleFolder"), false)} onChange={(v) => setPref("peopleFolder", v)} />
  ), { tags: "people persons contacts network friends folder" }),
  e("organize", Bookmark, ["pref-bookmarks-folder"], () => (
    <Select<string> label={t("pref-bookmarks-folder")} value={pref("bookmarksFolder")} options={folderOptions(pref("bookmarksFolder"), false)} onChange={(v) => setPref("bookmarksFolder", v)} />
  ), { tags: "bookmarks links saved web pages read later inbox folder" }),
  e("files", Files, ["files-show-all", "files-show-all-hint"], () => <PrefToggle k="showAllFiles" label={t("files-show-all")} hint={t("files-show-all-hint")} />, { tags: "all files images pictures music audio css attachments extensions show hide other" }),
  e("files", Trash2, ["files-confirm-delete"], () => <Toggle label={t("files-confirm-delete")} checked={pref("confirmDelete")} onChange={(v) => setPref("confirmDelete", v)} />, { tags: "delete trash remove confirm ask" }),
  e("files", Trash2, ["pref-delete-to", "pref-delete-to-hint", "trash-title"], () => (
    <>
      <Select<"vault" | "system" | "permanent"> label={t("pref-delete-to")} hint={t("pref-delete-to-hint")} value={pref("deleteTo")}
        options={(["vault", "system", "permanent"] as const).map((v) => ({ value: v, label: t(`delete-to-${v}`) }))} onChange={(v) => setPref("deleteTo", v)} />
      <Row label={t("trash-title")}>{() => <button class="btn sm" onClick={openTrash}>{t("trash-open")}</button>}</Row>
    </>
  ), { tags: "deleted files trash recycle bin restore recover permanent system" }),
  e("files", FolderSearch, ["pref-reveal-open"], () => <PrefToggle k="revealOpen" label={t("pref-reveal-open")} />, { tags: "reveal current file select folder tree follow" }),
  ...(inTauri() && /Windows|X11|Linux x86/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent) ? [e("obsidian", Link2, ["pref-obsidian-links", "pref-obsidian-links-hint"], () => (
    <Toggle label={t("pref-obsidian-links")} hint={t("pref-obsidian-links-hint")} checked={pref("obsidianLinks")} onChange={(v) => void setObsidianLinks(v)} />
  ), { tags: "obsidian links uri protocol url scheme" })] : []),
  ...(isMobile() ? [] : [e("files", Scissors, ["clip-title", "clip-hint", "clip-save"], () => (
    <Row label={t("clip-title")} hint={t("clip-hint")}>
      {() => <button class="btn sm" onClick={() => void saveClipper()}>{t("clip-save")}</button>}
    </Row>
  ), { tags: "web clipper browser extension chrome edge firefox save page highlight obsidian" })]),
  e("files", EyeOff, ["pref-excluded", "pref-excluded-hint"], () => (
    <Row label={t("pref-excluded")} hint={t("pref-excluded-hint")}>
      {(id) => <textarea id={id} class="input" rows={4} dir="auto" value={pref("excluded")} onChange={(ev) => setPref("excluded", ev.currentTarget.value.split("\n").map((x) => x.trim()).filter(Boolean).join("\n"))} />}
    </Row>
  ), { tags: "exclude ignore hide search suggestions graph folders files", wide: true }),
  e("files", FileClock, ["pref-history-auto", "pref-history-every", "pref-history-keep", "history-clear-all"], () => (
    <>
      <PrefToggle k="historyAuto" label={t("pref-history-auto")} />
      <Show when={pref("historyAuto")}>
        <Range label={t("pref-history-every")} value={pref("historyEvery")} min={1} max={60} step={1} show={(v) => t("minutes-n", { count: v })} onChange={(v) => setPref("historyEvery", v)} />
      </Show>
      <Range label={t("pref-history-keep")} value={pref("historyKeep")} min={10} max={500} step={10} show={(v) => String(v)} onChange={(v) => setPref("historyKeep", v)} />
      <Row label={t("history-clear-all")}>{() => <button class="btn sm" onClick={() => void clearAllHistory()}><Trash2 />{t("action-delete")}</button>}</Row>
    </>
  ), { tags: "history versions snapshots backup undo" }),
  e("daily", CalendarDays, ["daily-folder"], () => (
    <Row label={t("daily-folder")}>{(id) => <input id={id} class="input" value={pref("dailyFolder")} dir="auto" onChange={(ev) => setPref("dailyFolder", ev.currentTarget.value.trim())} />}</Row>
  ), { tags: "daily journal diary folder" }),
  e("daily", CalendarDays, ["daily-format", "daily-format-custom", "daily-format-pattern", "daily-folders", "daily-persian-digits"], () => <DailyFormatSetting />, { tags: "daily date format name journal weekday persian jalali life birthday week pattern folders digits", wide: true }),
  e("daily", FileText, ["daily-template", "daily-template-none"], () => (
    <Select<string> label={t("daily-template")} value={pref("dailyTemplate")}
      options={[{ value: "", label: t("daily-template-none") }, ...tree.notes.filter((n) => n.kind === "markdown").map((n) => ({ value: n.path, label: n.path.replace(/\.md$/i, "") }))]}
      onChange={(v) => setPref("dailyTemplate", v)} />
  ), { tags: "daily template journal" }),
  e("daily", Rocket, ["daily-open-startup"], () => <Toggle label={t("daily-open-startup")} checked={pref("dailyOnStartup")} onChange={(v) => setPref("dailyOnStartup", v)} />, { tags: "daily open start launch" }),
  e("daily", ListChecks, ["daily-tasks", "daily-tasks-help"], () => <Toggle label={t("daily-tasks")} hint={t("daily-tasks-help")} checked={pref("dailyTasks")} onChange={(v) => setPref("dailyTasks", v)} />, { tags: "daily tasks todo google calendar agenda" }),

  // Templates
  e("templates", FolderOpen, ["tpl-folder", "tpl-folder-hint"], () => <TemplatesFolderSetting />, { tags: "templates folder template notes قالب پوشه" }),
  e("templates", CalendarDays, ["pref-date-format", "pref-time-format"], () => <DateTimeFormats />, { tags: "date time format insert template pattern", wide: true }),
  e("templates", undefined, ["tpl-list", "tpl-new", "tpl-for-folders", "tpl-target", "tpl-name-pattern", "tpl-shortcut"], () => <TemplateManager />, { tags: "templates template new create edit shortcut hotkey folder output name questions interactive قالب", wide: true }),
  e("templates", undefined, ["tpl-folder-defaults"], () => <FolderDefaults />, { tags: "templates default folder new note قالب پیش فرض", wide: true }),
  e("templates", undefined, ["tpl-syntax"], () => <TemplateSyntax />, { tags: "templates syntax placeholders questions date title variables", wide: true }),

  // Features
  e("obsidian", undefined, ["simple-mode", "simple-mode-hint"], () => <SimpleMode />, { tags: "obsidian only simple minimal light lean without extra features switch هسته ساده ابسیدین", wide: true }),
  e("features", Gauge, ["feature-sets", "view-language", "lp-hub-desc", "feature-sets-hint", "field-experience", "experience-beginner", "experience-intermediate", "experience-advanced", "feature-set-custom"], () => <FeatureSets />, { tags: "level beginner advanced simple power user custom preset set modules", wide: true }),
  e("features", Blocks, [...(Object.values(MODULE_LABEL) as MessageKey[]), ...FEATURES.map((f) => `module-desc-${f.id}` as MessageKey), "feature-search"], () => <FeatureList />, { tags: "modules features enable disable turn on off tools search filter sort group", wide: true }),

  // Calendar
  e("calendar", CalendarDays, ["cal-mode", "cal-show", "cal-made-notes", "cal-tpl-title", "cal-google"], () => <CalendarSettings />, { tags: "calendar jalali persian shamsi solar hijri gregorian both شمسی میلادی تقویم google events tasks markers sync templates day notes قالب یادداشت", wide: true }),
  e("sync", undefined, ["sync-provider", "sync-drive", "sync-webdav"], () => <SyncSettings />, { tags: "sync google drive webdav nextcloud cloud backup devices phone computer همگام سازی", wide: true }),

  // Companion
  e("community", undefined, ["stab-community", "ob-plugins-hint", "ob-browse", "ob-check-updates"], () => <CommunityPlugins />, { tags: "obsidian community plugins extensions addons dataview", wide: true }),
  e("companion", undefined, ["onboarding-pet", "pet-open", "pet-floating", "pet-always-moves", "pet-model-upload", "pet-model-title"], () => <PetSettings />, { tags: "pet companion animal model upload 3d", wide: true }),

  // Hotkeys
  e("hotkeys", undefined, ["settings-tab-hotkeys", "hotkeys-filter"], () => <Hotkeys />, { tags: "shortcuts keyboard keys bindings", wide: true }),

  // AI (MCP)
  e("ai", undefined, ["settings-tab-mcp", "mcp-enable", "mcp-access", "mcp-port", "mcp-copy-token"], () => (
    <>
      <ModuleToggle id="mcp-bridge" />
      <McpSettings />
    </>
  ), { tags: "ai claude chatgpt cursor assistant mcp bridge connect llm", wide: true }),

  // Advanced
  e("advanced", undefined, ["ribbon-terminal", "dev-system-shell"], () => (
    <>
      <ModuleToggle id="integrated-terminal" />
      <ShellSettings />
    </>
  ), { tags: "terminal shell command line console powershell" }),
  e("advanced", SquareTerminal, ["cli-title", "cli-hint"], () => <CliSettings />, { tags: "cli command line terminal script automation obsidian shell", wide: true }),
  e("obsidian", FolderOpen, ["dev-snippets", "dev-snippets-hint", "dev-snippets-folder"], () => <SnippetSettings />, { tags: "css js javascript snippets folder obsidian theme custom files on off", wide: true }),
  e("advanced", Brush, ["dev-css", "dev-css-enable"], () => <CssSettings />, { tags: "css style custom theme snippet", wide: true }),
  e("advanced", Blocks, ["dev-plugins", "dev-plugin-add"], () => <PluginSettings />, { tags: "plugins javascript scripts extensions", wide: true }),

  // Accessibility
  e("access", ScanEye, ["field-screen-reader", "speech-rate", "speech-read-note"], () => (
    <>
      <Toggle label={t("field-screen-reader")} checked={settings.accessibility.screenReaderMode} onChange={(v) => updateSettings((c) => { c.accessibility.screenReaderMode = v; })} />
      <Show when={settings.accessibility.screenReaderMode}>
        <Range label={t("speech-rate")} value={settings.accessibility.speechRate} min={0.5} max={2} step={0.1} show={(v) => `${v.toFixed(1)}×`} onChange={(v) => updateSettings((c) => { c.accessibility.speechRate = v; })} />
        <div class="set-row">
          <span class="set-label"><span>{t("speech-read-note")}</span></span>
          <div class="set-control row">
            <button class="icon-btn" title={t("speech-read-note")} aria-label={t("speech-read-note")} onClick={() => readOpenNote()}><Volume2 /></button>
            <button class="icon-btn" title={t("speech-stop")} aria-label={t("speech-stop")} onClick={() => stopSpeaking()}><VolumeX /></button>
          </div>
        </div>
      </Show>
    </>
  ), { tags: "blind screen reader voice speak read aloud tts accessibility" }),
  e("access", Hand, ["field-reduce-motion"], () => <Toggle label={t("field-reduce-motion")} checked={settings.accessibility.reduceMotion} onChange={(v) => updateSettings((c) => { c.accessibility.reduceMotion = v; })} />, { tags: "animation motion movement calm" }),

  // Vault
  e("vault", VaultIcon, ["vault-switcher-title"], () => (
    <div class="set-row"><span class="set-label"><span>{t("vault-switcher-title")}</span></span><button class="btn sm" onClick={() => setOverlay("vaults")}><FolderOpen />{t("vault-switch-open")}</button></div>
  ), { tags: "vault folder switch open change" }),
  e("vault", undefined, ["vset-per-vault", "vset-per-vault-hint", "vset-copy-title"], () => <VaultSettingsPanel />, { tags: "vault settings theme own separate each copy another same share per-vault تم تنظیمات گنجینه", wide: true }),
  e("vault", undefined, ["import-files", "export-backup", "export-standalone"], () => <VaultTools />, { tags: "backup export import zip html", wide: true }),
  e("vault", RefreshCw, ["cmd-rebuild-index"], () => (
    <div class="set-row"><span class="set-label"><span>{t("cmd-rebuild-index")}</span></span><button class="icon-btn" title={t("cmd-rebuild-index")} aria-label={t("cmd-rebuild-index")} onClick={() => void commandById("rebuild-index")?.run()}><RefreshCw /></button></div>
  ), { tags: "index search rebuild refresh fix" }),
  e("vault", Monitor, ["settings-rerun-onboarding"], () => (
    <div class="set-row"><span class="set-label"><span>{t("settings-rerun-onboarding")}</span></span><button class="icon-btn" title={t("settings-rerun-onboarding")} aria-label={t("settings-rerun-onboarding")} onClick={rerunOnboarding}><RotateCcw /></button></div>
  ), { tags: "setup wizard onboarding start over" }),

  // Learn: the video, the guide, and each topic on its own for the search.
  e("learn", undefined, ["learn-video-title", "learn-video-hint", "learn-open-youtube"], () => <VideoCard />, { tags: "tutorial video youtube learn help how to start guide آموزش ویدیو", wide: true }),
  e("learn", undefined, ["learn-search"], () => <GuideBrowser />, { tags: "guide help manual how to learn tutorial documentation راهنما", wide: true }),
  ...GUIDE.map((g) => e("learn", undefined, [], () => <GuideCard topic={g} open />, { search: () => guideSearchText(g), hidden: true, wide: true })),
];

/** Reset onboarding and reload into the wizard (vaults and notes stay). */
function rerunOnboarding(): void {
  updateSettings((c) => { c.onboarding = { completed: false, step: 0 }; });
  // Settings save after a short debounce; reload once it has been written.
  setTimeout(() => location.reload(), 600);
}

/** Focus profiles show or hide panels to fit the kind of work. */
export function applyFocusProfile(v: FocusProfile): void {
  applyFocusLayout(v);
}
