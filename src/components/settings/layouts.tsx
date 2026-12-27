// Settings › Features (feature sets and every feature with search, filter,
// sort and grouping) and Settings › Appearance › Focus layouts.
import { Headphones as LanguageIcon } from "lucide-solid";
import { For, Show, createMemo, createSignal } from "solid-js";
import { Dynamic } from "solid-js/web";
import {
  BookOpen, Bookmark, Globe, Brain, Calendar, Clapperboard, Code, Columns3, FileType, Flower2, FolderKanban, GitFork, History, LayoutDashboard,
  ListChecks, Network, PanelBottom, PanelLeft, PanelRight, PawPrint, Plug, Presentation, Search, Shapes, SlidersHorizontal, SmilePlus,
  Sparkles, Terminal, Timer, Users, Workflow, Wrench, Type, CloudSun, Gauge, Sprout, Rocket, Crown, Check, Table2, PanelsTopLeft, Combine, Mic, AppWindow, Gem,
} from "lucide-solid";
import { t, type MessageKey } from "../../i18n";
import { MODULE_MIN_LEVEL, enabledModules } from "../../state/modules";
import { settings, updateSettings } from "../../state/settings";
import type { ExperienceLevel, FocusProfile, ModuleId } from "../../state/types";
import { profile, updateProfile } from "../../state/workspace";
import { pref, setPref } from "../../state/prefs";
import { setSimpleMode, simpleMode } from "../../state/simpleMode";
import { Toggle } from "../controls";

// ---------- Features ----------

type Category = "notes" | "learning" | "focus" | "life" | "projects" | "developer";
interface Feature { id: ModuleId; icon: typeof Brain; label: MessageKey; cat: Category }

export const FEATURES: Feature[] = [
  { id: "daily-calendar", icon: Calendar, label: "module-daily-calendar", cat: "notes" },
  { id: "recent-files", icon: History, label: "module-recent-files", cat: "notes" },
  { id: "pdf-support", icon: FileType, label: "module-pdf-support", cat: "notes" },
  { id: "bookmarks", icon: Bookmark, label: "view-bookmarks", cat: "notes" },
  { id: "mindmap", icon: Workflow, label: "ribbon-mindmap", cat: "notes" },
  { id: "canvas", icon: Shapes, label: "module-canvas", cat: "notes" },
  { id: "kanban", icon: Columns3, label: "ribbon-kanban", cat: "notes" },
  { id: "slides", icon: Presentation, label: "ribbon-slides", cat: "notes" },
  { id: "personal-site", icon: Globe, label: "view-site", cat: "notes" },
  { id: "bases", icon: Table2, label: "module-bases", cat: "notes" },
  { id: "workspaces", icon: PanelsTopLeft, label: "module-workspaces", cat: "notes" },
  { id: "note-composer", icon: Combine, label: "module-note-composer", cat: "notes" },
  { id: "audio-recorder", icon: Mic, label: "module-audio-recorder", cat: "notes" },
  { id: "web-viewer", icon: AppWindow, label: "module-web-viewer", cat: "notes" },
  { id: "flashcards", icon: Brain, label: "ribbon-flashcards", cat: "learning" },
  { id: "language", icon: LanguageIcon, label: "ribbon-language", cat: "learning" },
  { id: "knowledge-graph", icon: Network, label: "ribbon-graph", cat: "learning" },
  { id: "zen-focus", icon: Timer, label: "ribbon-focus", cat: "focus" },
  { id: "ambient-effects", icon: CloudSun, label: "module-ambient-effects", cat: "focus" },
  { id: "meditation", icon: Flower2, label: "view-meditation", cat: "focus" },
  { id: "mood-log", icon: SmilePlus, label: "view-mood", cat: "focus" },
  { id: "habits", icon: ListChecks, label: "view-habits", cat: "focus" },
  { id: "companion-pet", icon: PawPrint, label: "module-companion-pet", cat: "focus" },
  { id: "dashboard", icon: LayoutDashboard, label: "ribbon-dashboard", cat: "life" },
  { id: "media-shelf", icon: Clapperboard, label: "ribbon-media", cat: "life" },
  { id: "people", icon: Users, label: "ribbon-people", cat: "life" },
  { id: "project-mode", icon: FolderKanban, label: "ribbon-projects", cat: "projects" },
  { id: "dependency-graph", icon: GitFork, label: "module-dependency-graph", cat: "projects" },
  { id: "integrated-terminal", icon: Terminal, label: "ribbon-terminal", cat: "developer" },
  { id: "mcp-bridge", icon: Plug, label: "module-mcp-bridge", cat: "developer" },
  { id: "developer-extensions", icon: Code, label: "module-developer-extensions", cat: "developer" },
];
const CATS: Category[] = ["notes", "learning", "focus", "life", "projects", "developer"];
const LEVELS: ExperienceLevel[] = ["beginner", "intermediate", "advanced"];
const LEVEL_ICON: Record<ExperienceLevel, typeof Brain> = { beginner: Sprout, intermediate: Rocket, advanced: Crown };

const moduleOn = (id: ModuleId) => enabledModules(settings.experienceLevel, settings.moduleOverrides).has(id);
const setModule = (id: ModuleId, v: boolean) => updateSettings((c) => {
  const byLevel = enabledModules(c.experienceLevel, {}).has(id);
  if (v === byLevel) delete c.moduleOverrides[id];
  else c.moduleOverrides = { ...c.moduleOverrides, [id]: v };
});
/** Custom: the features on differ from the chosen set's. */
const isCustom = () => Object.keys(settings.moduleOverrides).some((k) => k !== "advanced-ribbon-tools");

// Apply this kit on top of the current level so existing custom tools stay available.
const practiceModules: ModuleId[] = ["daily-calendar", "pdf-support", "zen-focus", "dashboard", "flashcards", "language", "media-shelf"];
const practicePreset = () => practiceModules.every(id => settings.moduleOverrides[id] === true);
function enablePractice() {
  updateSettings((c) => {
    const overrides = { ...c.moduleOverrides };
    for (const id of practiceModules) {
      overrides[id] = true;
    }
    c.moduleOverrides = overrides;
  });
}

/** One switch for people who want Obsidian's features and nothing else. */
export function SimpleMode() {
  return (
    <div class="simple-mode" classList={{ on: simpleMode() }}>
      <Gem aria-hidden="true" />
      <div>
        <Toggle label={t("simple-mode")} hint={t("simple-mode-hint")} checked={simpleMode()} onChange={setSimpleMode} />
        <Show when={simpleMode()}><small class="muted">{t("simple-mode-on")}</small></Show>
      </div>
    </div>
  );
}

export function FeatureSets() {
  const pick = (lv: ExperienceLevel) => { setSimpleMode(false); updateSettings((c) => { c.experienceLevel = lv; c.moduleOverrides = {}; }); };
  const count = (lv: ExperienceLevel) => enabledModules(lv, {}).size - (enabledModules(lv, {}).has("advanced-ribbon-tools") ? 1 : 0);
  return (
    <div class="set-block">
      <span class="set-label"><span>{t("feature-sets")}</span><small>{t("feature-sets-hint")}</small></span>
      <div class="fset-grid" role="radiogroup" aria-label={t("feature-sets")}>
        <For each={LEVELS}>{(lv) => (
          <button class="fset" role="radio" aria-checked={!isCustom() && settings.experienceLevel === lv} onClick={() => pick(lv)}>
            <Dynamic component={LEVEL_ICON[lv]} aria-hidden="true" />
            <strong>{t(`experience-${lv}`)}</strong>
            <small>{t("feature-count", { count: count(lv) })}</small>
          </button>
        )}</For>
        <button class="fset" role="radio" aria-checked={isCustom() && practicePreset()} onClick={enablePractice}>
          <LanguageIcon aria-hidden="true" />
          <strong>{t("view-language")}</strong>
          <small>{t("lp-hub-desc")}</small>
        </button>
        <button class="fset" role="radio" aria-checked={isCustom() && !practicePreset()} title={t("feature-set-custom-hint")}
          onClick={() => { if (!isCustom() || practicePreset()) document.querySelector<HTMLInputElement>(".feat-search input")?.focus(); }}>
          <SlidersHorizontal aria-hidden="true" />
          <strong>{t("feature-set-custom")}</strong>
          <small>{isCustom() ? t("feature-count", { count: FEATURES.filter((f) => moduleOn(f.id)).length }) : t("feature-set-custom-hint")}</small>
        </button>
      </div>
    </div>
  );
}

type Filter = "all" | "on" | "off";
type Sort = "default" | "name" | "level";
type Group = "category" | "level" | "none";

/** Every feature with an icon, searchable, filtered, sorted and grouped. */
export function FeatureList() {
  const [q, setQ] = createSignal("");
  const [filter, setFilter] = createSignal<Filter>("all");
  const [sort, setSort] = createSignal<Sort>("default");
  const [group, setGroup] = createSignal<Group>("category");
  const list = createMemo(() => {
    const s = q().trim().toLocaleLowerCase();
    let xs = FEATURES.filter((f) => (filter() === "all" || (filter() === "on") === moduleOn(f.id))
      && (!s || t(f.label).toLocaleLowerCase().includes(s) || t(`module-desc-${f.id}` as MessageKey).toLocaleLowerCase().includes(s) || f.id.includes(s)));
    if (sort() === "name") xs = [...xs].sort((a, b) => t(a.label).localeCompare(t(b.label)));
    if (sort() === "level") xs = [...xs].sort((a, b) => LEVELS.indexOf(MODULE_MIN_LEVEL[a.id]) - LEVELS.indexOf(MODULE_MIN_LEVEL[b.id]));
    return xs;
  });
  const groups = createMemo<{ key: string; label: string; items: Feature[] }[]>(() => {
    const xs = list();
    if (group() === "none") return [{ key: "all", label: "", items: xs }];
    if (group() === "level") return LEVELS.map((lv) => ({ key: lv, label: t(`experience-${lv}`), items: xs.filter((f) => MODULE_MIN_LEVEL[f.id] === lv) })).filter((g) => g.items.length);
    return CATS.map((c) => ({ key: c, label: t(`feature-cat-${c}`), items: xs.filter((f) => f.cat === c) })).filter((g) => g.items.length);
  });
  const setAll = (items: Feature[], v: boolean) => updateSettings((c) => {
    for (const f of items) {
      const byLevel = enabledModules(c.experienceLevel, {}).has(f.id);
      if (v === byLevel) delete c.moduleOverrides[f.id];
      else c.moduleOverrides = { ...c.moduleOverrides, [f.id]: v };
    }
  });
  return (
    <div class="set-block feat">
      <div class="feat-tools">
        <label class="feat-search"><Search aria-hidden="true" /><input class="input sm" type="search" dir="auto" placeholder={t("feature-search")} aria-label={t("feature-search")} value={q()} onInput={(e) => setQ(e.currentTarget.value)} /></label>
        <select class="select sm" aria-label={t("feature-filter")} value={filter()} onChange={(e) => setFilter(e.currentTarget.value as Filter)}>
          <For each={["all", "on", "off"] as Filter[]}>{(f) => <option value={f}>{t(`feature-filter-${f}`)}</option>}</For>
        </select>
        <select class="select sm" aria-label={t("feature-sort")} value={sort()} onChange={(e) => setSort(e.currentTarget.value as Sort)}>
          <For each={["default", "name", "level"] as Sort[]}>{(f) => <option value={f}>{t(`feature-sort-${f}`)}</option>}</For>
        </select>
        <select class="select sm" aria-label={t("feature-group")} value={group()} onChange={(e) => setGroup(e.currentTarget.value as Group)}>
          <For each={["category", "level", "none"] as Group[]}>{(f) => <option value={f}>{t(`feature-group-${f}`)}</option>}</For>
        </select>
      </div>
      <Show when={list().length} fallback={<p class="empty">{t("no-results")}</p>}>
        <For each={groups()}>{(g) => (
          <section class="feat-group">
            <Show when={g.label}>
              <div class="feat-group-head">
                <h3>{g.label}</h3>
                <span class="muted xs">{g.items.filter((f) => moduleOn(f.id)).length} / {g.items.length}</span>
                <span class="tb-fill" />
                <button class="link-btn xs" onClick={() => setAll(g.items, !g.items.every((f) => moduleOn(f.id)))}>
                  {g.items.every((f) => moduleOn(f.id)) ? t("feature-all-off") : t("feature-all-on")}
                </button>
              </div>
            </Show>
            <div class="feat-grid">
              <For each={g.items}>{(f) => (
                <label class="feat-tile" classList={{ on: moduleOn(f.id) }}>
                  <span class="feat-icon"><Dynamic component={f.icon} aria-hidden="true" /></span>
                  <span class="feat-text">
                    <strong>{t(f.label)}</strong>
                    <small>{t(`module-desc-${f.id}` as MessageKey)}</small>
                  </span>
                  <span class="feat-level" title={t(`experience-${MODULE_MIN_LEVEL[f.id]}`)}><Dynamic component={LEVEL_ICON[MODULE_MIN_LEVEL[f.id]]} aria-hidden="true" /></span>
                  <input type="checkbox" role="switch" checked={moduleOn(f.id)} aria-label={t(f.label)} onChange={(ev) => setModule(f.id, ev.currentTarget.checked)} />
                </label>
              )}</For>
            </div>
          </section>
        )}</For>
      </Show>
    </div>
  );
}

// ---------- Focus layouts ----------

type Part = "ribbon" | "left" | "right" | "statusBar" | "formatBar" | "pet" | "ambient";
const PART_ICON: Record<Part, typeof Brain> = { ribbon: Wrench, left: PanelLeft, right: PanelRight, statusBar: PanelBottom, formatBar: Type, pet: PawPrint, ambient: Sparkles };
const PARTS: Part[] = ["ribbon", "left", "right", "statusBar", "formatBar", "pet", "ambient"];

/** What each layout shows. */
export const FOCUS_LAYOUTS: Record<FocusProfile, Record<Part, boolean>> = {
  "clean-minimal": { ribbon: false, left: false, right: false, statusBar: false, formatBar: false, pet: false, ambient: false },
  "deep-writing": { ribbon: false, left: true, right: false, statusBar: true, formatBar: true, pet: false, ambient: true },
  "review-quiz": { ribbon: true, left: false, right: true, statusBar: true, formatBar: false, pet: true, ambient: false },
  "full-studio": { ribbon: true, left: true, right: true, statusBar: true, formatBar: true, pet: true, ambient: true },
};
const FOCUS_ICON: Record<FocusProfile, typeof Brain> = { "clean-minimal": BookOpen, "deep-writing": Type, "review-quiz": Brain, "full-studio": Gauge };

function partOn(p: Part): boolean {
  switch (p) {
    case "formatBar": return pref("formatBar");
    case "pet": return pref("petFloating");
    case "ambient": return settings.ambientEffectsEnabled;
    default: return profile.panels[p];
  }
}
function setPart(p: Part, v: boolean) {
  if (p === "formatBar") setPref("formatBar", v);
  else if (p === "pet") setPref("petFloating", v);
  else if (p === "ambient") updateSettings((c) => { c.ambientEffectsEnabled = v; });
  else updateProfile((x) => { x.panels = { ...x.panels, [p]: v }; });
}

/** The layout whose parts all match what is showing, or null (custom). */
const currentLayout = (): FocusProfile | null =>
  (Object.keys(FOCUS_LAYOUTS) as FocusProfile[]).find((id) => PARTS.every((p) => FOCUS_LAYOUTS[id][p] === partOn(p))) ?? null;

export function applyFocusLayout(id: FocusProfile) {
  updateProfile((p) => { p.focusProfile = id; });
  for (const part of PARTS) setPart(part, FOCUS_LAYOUTS[id][part]);
}

/** A tiny drawing of the window with the layout's panels. */
function Mini(props: { parts: Record<Part, boolean> }) {
  return (
    <span class="lay-mini" aria-hidden="true">
      <Show when={props.parts.ribbon}><i class="r" /></Show>
      <Show when={props.parts.left}><i class="l" /></Show>
      <i class="m"><Show when={props.parts.formatBar}><b /></Show></i>
      <Show when={props.parts.right}><i class="rt" /></Show>
      <Show when={props.parts.statusBar}><i class="s" /></Show>
    </span>
  );
}

export function FocusLayouts() {
  return (
    <div class="set-block">
      <span class="set-label"><span>{t("focus-profile")}</span><small>{t("focus-layout-hint")}</small></span>
      <div class="lay-grid" role="radiogroup" aria-label={t("focus-profile")}>
        <For each={Object.keys(FOCUS_LAYOUTS) as FocusProfile[]}>{(id) => (
          <button class="lay-card" role="radio" aria-checked={currentLayout() === id} onClick={() => applyFocusLayout(id)}>
            <Mini parts={FOCUS_LAYOUTS[id]} />
            <span class="lay-name"><Dynamic component={FOCUS_ICON[id]} aria-hidden="true" />{t(`focus-${id}`)}</span>
          </button>
        )}</For>
        <button class="lay-card" role="radio" aria-checked={!currentLayout()} title={t("focus-custom-hint")} onClick={() => undefined}>
          <Mini parts={Object.fromEntries(PARTS.map((p) => [p, partOn(p)])) as Record<Part, boolean>} />
          <span class="lay-name"><SlidersHorizontal aria-hidden="true" />{t("feature-set-custom")}</span>
        </button>
      </div>
      <div class="lay-parts" role="group" aria-label={t("focus-parts")}>
        <For each={PARTS}>{(p) => (
          <button class="lay-part" aria-pressed={partOn(p)} title={t(`focus-part-${p}`)} onClick={() => setPart(p, !partOn(p))}>
            <Dynamic component={PART_ICON[p]} aria-hidden="true" /><span>{t(`focus-part-${p}`)}</span>
            <Show when={partOn(p)}><Check class="lay-check" aria-hidden="true" /></Show>
          </button>
        )}</For>
      </div>
    </div>
  );
}
