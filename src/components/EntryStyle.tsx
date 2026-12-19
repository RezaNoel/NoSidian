// Custom colour and icon for files and folders in the explorer. Stored per
// vault in the workspace profile (fileStyles), keyed by path. The dialog
// shows a live preview of the row, a colour row with a custom colour, and
// icons in groups with a search field. A folder can pass its colour on to
// everything inside it.
import { For, Show, createMemo, createRoot, createSignal } from "solid-js";
import { Dynamic } from "solid-js/web";
import {
  AlarmClock, Archive, Atom, Award, BarChart3, Bike, Book, BookOpen, Bookmark, Brain, Briefcase, Brush, Bug, Building2, Calculator, Calendar,
  Camera, Car, Cat, ChefHat, CircleDollarSign, Clapperboard, Cloud, Code2, Coffee, Compass, Cpu, Database, Dog, Dumbbell, Feather, FileText,
  Film, Flag, FlaskConical, Flower2, Folder, Gamepad2, Gift, Globe, GraduationCap, Hammer, Headphones, Heart, Home, Image, Inbox, Key,
  Landmark, Languages, Laptop, Leaf, Lightbulb, ListTodo, Lock, Mail, Map, MessageCircle, Mic, Moon, Mountain, Music, Newspaper, Package,
  Palette, PenTool, Phone, PiggyBank, Pill, Pin, Plane, Puzzle, Rocket, Scale, School, Settings, ShoppingCart, Sparkle, Sprout, Star,
  Stethoscope, Sun, Target, Terminal, Trees, Trophy, Tv, Umbrella, User, Users, Utensils, Wallet, Wrench, X, Zap, Search,
  Activity, AtSign, CircleDot, Clock, Eye, Flame, Gauge, Hash, Layers, Link, MapPin, Percent, Quote, Smile, Tag, ThumbsUp, Timer,
} from "lucide-solid";
import { t } from "../i18n";
import { profile, updateProfile } from "../state/workspace";
import { Modal } from "./Modal";
import { noteTitle } from "../lib/markdown";
import { tree } from "../state/vault";

type Icon = typeof Folder;
/** Icon groups, in the order they are shown. Ids stay stable: they are saved in the profile. */
const GROUPS: Record<string, Record<string, Icon>> = {
  basics: { folder: Folder, file: FileText, inbox: Inbox, archive: Archive, star: Star, heart: Heart, pin: Pin, flag: Flag, bookmark: Bookmark, lock: Lock, key: Key, sparkle: Sparkle },
  work: { briefcase: Briefcase, target: Target, todo: ListTodo, calendar: Calendar, alarm: AlarmClock, chart: BarChart3, mail: Mail, phone: Phone, chat: MessageCircle, building: Building2, scale: Scale, award: Award, trophy: Trophy, rocket: Rocket, money: Wallet, coin: CircleDollarSign, savings: PiggyBank, shop: ShoppingCart, package: Package },
  study: { book: Book, "book-open": BookOpen, school: GraduationCap, campus: School, science: FlaskConical, atom: Atom, brain: Brain, idea: Lightbulb, languages: Languages, calc: Calculator, news: Newspaper, feather: Feather, landmark: Landmark, globe: Globe, compass: Compass, map: Map },
  tech: { code: Code2, terminal: Terminal, laptop: Laptop, cpu: Cpu, database: Database, cloud: Cloud, bug: Bug, puzzle: Puzzle, settings: Settings, wrench: Wrench, hammer: Hammer, zap: Zap },
  life: { home: Home, user: User, people: Users, health: Stethoscope, pill: Pill, sport: Dumbbell, bike: Bike, food: Utensils, chef: ChefHat, coffee: Coffee, travel: Plane, car: Car, gift: Gift, cat: Cat, dog: Dog, umbrella: Umbrella },
  media: { music: Music, headphones: Headphones, mic: Mic, film: Film, clapper: Clapperboard, tv: Tv, camera: Camera, image: Image, art: Palette, brush: Brush, pen: PenTool, game: Gamepad2 },
  info: { tag: Tag, hash: Hash, link: Link, at: AtSign, location: MapPin, clock: Clock, timer: Timer, percent: Percent, progress: Gauge, status: CircleDot, priority: Flame, rating: ThumbsUp, mood: Smile, quote: Quote, layers: Layers, eye: Eye, activity: Activity },
  nature: { nature: Leaf, sprout: Sprout, flower: Flower2, trees: Trees, mountain: Mountain, sun: Sun, moon: Moon },
};
export const ENTRY_ICONS: Record<string, Icon> = Object.assign({}, ...Object.values(GROUPS));

export const ENTRY_COLORS = [
  "#e5484d", "#f76b15", "#e9a23b", "#ffc53d", "#99d52a", "#3fa877", "#12a594", "#05a2c2",
  "#3b7ddd", "#5b5bd6", "#8e4ec6", "#d6409f", "#e93d82", "#a18072", "#8d8d8d", "#5f6b7a",
];

type Style = { icon?: string; color?: string; tags?: string[]; tint?: boolean; inherit?: boolean };
const own = (path: string): Style | undefined => profile.fileStyles?.[path] as Style | undefined;

/**
 * The style a row shows: its own, and a colour passed down from the nearest
 * folder above it that shares its colour with what is inside.
 */
export const entryStyle = (path: string): Style | undefined => {
  const mine = own(path);
  if (mine?.color) return mine;
  const parts = path.split("/");
  for (let i = parts.length - 1; i > 0; i--) {
    const up = own(parts.slice(0, i).join("/"));
    if (up?.inherit && up.color) return { ...mine, color: up.color, tint: up.tint };
  }
  return mine;
};

function setStyle(path: string, patch: { icon?: string | null; color?: string | null; tint?: boolean; inherit?: boolean }) {
  updateProfile((p) => {
    p.fileStyles ??= {};
    const cur: Style = { ...(p.fileStyles[path] ?? {}) };
    if (patch.icon !== undefined) { if (patch.icon) cur.icon = patch.icon; else delete cur.icon; }
    if (patch.color !== undefined) { if (patch.color) cur.color = patch.color; else delete cur.color; }
    if (patch.tint !== undefined) { if (patch.tint) cur.tint = true; else delete cur.tint; }
    if (patch.inherit !== undefined) { if (patch.inherit) cur.inherit = true; else delete cur.inherit; }
    if (!cur.icon && !cur.color && !cur.tags?.length) delete p.fileStyles[path];
    else p.fileStyles[path] = cur;
  });
}

/** A row of colours with "none" first and a custom colour last. */
export function ColorRow(props: { value?: string; onPick: (color: string | null) => void }) {
  let picker!: HTMLInputElement;
  const custom = () => !!props.value && !ENTRY_COLORS.includes(props.value);
  return (
    <div class="entry-colors" role="radiogroup" aria-label={t("entry-style-color")}>
      <button role="radio" class="entry-color none" aria-checked={!props.value} title={t("entry-style-default")} aria-label={t("entry-style-default")} onClick={() => props.onPick(null)}><X /></button>
      <For each={ENTRY_COLORS}>
        {(c) => <button role="radio" class="entry-color" aria-checked={props.value === c} aria-label={c} title={c} style={{ background: c }} onClick={() => props.onPick(c)} />}
      </For>
      <button role="radio" class="entry-color custom" aria-checked={custom()} title={t("entry-style-custom")} aria-label={t("entry-style-custom")}
        style={{ background: custom() ? props.value : undefined }} onClick={() => picker.click()}><Palette /></button>
      <input ref={picker} type="color" class="sr-only" tabIndex={-1} aria-hidden="true" value={props.value ?? "#3b7ddd"} onInput={(e) => props.onPick(e.currentTarget.value)} />
    </div>
  );
}

/** Icons in groups with a search field; "none" first goes back to the default icon. */
export function IconPicker(props: { value?: string; color?: string; onPick: (id: string | null) => void }) {
  const [group, setGroup] = createSignal<string>("all");
  const [q, setQ] = createSignal("");
  const icons = createMemo(() => {
    const s = q().trim().toLowerCase();
    const pool = group() === "all" ? ENTRY_ICONS : GROUPS[group()];
    return Object.entries(pool).filter(([id]) => !s || id.includes(s));
  });
  return (
    <>
      <div class="entry-icon-head">
        <h3 class="section-title">{t("entry-style-icon")}</h3>
        <label class="entry-search"><Search aria-hidden="true" />
          <input class="input sm" type="search" dir="ltr" placeholder={t("entry-style-find-icon")} aria-label={t("entry-style-find-icon")} value={q()} onInput={(e) => setQ(e.currentTarget.value)} />
        </label>
      </div>
      <div class="entry-groups" role="tablist" aria-label={t("entry-style-icon")}>
        <For each={["all", ...Object.keys(GROUPS)]}>{(g) => (
          <button role="tab" class="chip" aria-selected={group() === g} onClick={() => setGroup(g)}>{t(`entry-icons-${g}` as "entry-icons-all")}</button>
        )}</For>
      </div>
      <div class="entry-icons" role="radiogroup" aria-label={t("entry-style-icon")}>
        <button role="radio" class="entry-icon" aria-checked={!props.value} title={t("entry-style-default")} aria-label={t("entry-style-default")} onClick={() => props.onPick(null)}><X /></button>
        <For each={icons()}>
          {([id, I]) => (
            <button role="radio" class="entry-icon" aria-checked={props.value === id} aria-label={id} title={id} style={{ color: props.color }} onClick={() => props.onPick(id)}>
              <Dynamic component={I} />
            </button>
          )}
        </For>
      </div>
    </>
  );
}

const dlg = createRoot(() => createSignal<string | null>(null));
export const openEntryStyle = (path: string) => dlg[1](path);

export function EntryStyleDialog() {
  return (
    <Show when={dlg[0]()}>
      {(path) => {
        const cur = () => own(path()) ?? {};
        const isFolder = () => tree.folders.includes(path());
        const name = () => (isFolder() ? path().split("/").pop()! : noteTitle(path()));
        const previewIcon = () => (cur().icon ? ENTRY_ICONS[cur().icon!] : undefined) ?? (isFolder() ? Folder : FileText);
        return (
          <Modal title={t("entry-style-title")} onClose={() => dlg[1](null)}>
            <div class="entry-style">
              <div class="entry-preview" aria-hidden="true">
                <span class="entry-preview-row">
                  <span class="entry-preview-icon" style={{ color: cur().color ?? "var(--text-muted)" }}><Dynamic component={previewIcon()} /></span>
                  <span dir="auto" style={{ color: cur().tint ? cur().color : undefined }}>{name()}</span>
                </span>
              </div>

              <div class="entry-section">
                <h3 class="section-title">{t("entry-style-color")}</h3>
                <ColorRow value={cur().color} onPick={(c) => setStyle(path(), { color: c })} />
                <Show when={cur().color}>
                  <div class="entry-toggles">
                    <label class="check"><input type="checkbox" checked={!!cur().tint} onChange={(e) => setStyle(path(), { tint: e.currentTarget.checked })} />{t("entry-style-tint")}</label>
                    <Show when={isFolder()}>
                      <label class="check"><input type="checkbox" checked={!!cur().inherit} onChange={(e) => setStyle(path(), { inherit: e.currentTarget.checked })} />{t("entry-style-inherit")}</label>
                    </Show>
                  </div>
                </Show>
              </div>

              <div class="entry-section">
                <IconPicker value={cur().icon} color={cur().color} onPick={(id) => setStyle(path(), { icon: id })} />
              </div>
              <div class="dialog-actions">
                <button class="btn" disabled={!cur().icon && !cur().color} onClick={() => setStyle(path(), { icon: null, color: null, tint: false, inherit: false })}>{t("entry-style-reset")}</button>
                <button class="btn primary" onClick={() => dlg[1](null)}>{t("action-done")}</button>
              </div>
            </div>
          </Modal>
        );
      }}
    </Show>
  );
}
