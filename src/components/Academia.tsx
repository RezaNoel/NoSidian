// The Dark Academia theme pack: classic line icons for the tool bars, soft
// candle light with a few dust specks at night, a short bronze glow when a
// focus session ends, a quote of the day on the start page and optional
// library sounds. The colors, textures and ornaments live in
// styles/academia.css; everything here shows only while the theme is on.
import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount, type JSX } from "solid-js";
import {
  Archive, BookMarked, BookOpen, BookOpenText, Briefcase, CalendarDays, Cog, Contact, Feather, Film, FolderArchive,
  GalleryVerticalEnd, Hourglass, Landmark, LibraryBig, ListTodo, NotebookPen, PenTool, RefreshCw, Scroll, Search,
  Bookmark, FolderClosed, Telescope, Stamp, ChevronsDownUp,
} from "lucide-solid";
import { settings, themeIsNight, updateSettings } from "../state/settings";
import { academiaPrefs } from "../state/types";
import { windowShown } from "../state/activity";
import { academiaAudio } from "../core/utils/academiaAudio";
import { loadThemeImage, saveThemeImage } from "../core/utils/themeImageStore";
import { TaskBurst } from "./Christmas";
import { locale } from "../i18n";

export const isAcademia = () => settings.appearance.theme === "dark-academia";
const prefs = () => academiaPrefs(settings.appearance);
/** "Theme decorations" on: off keeps only the colors. */
const extras = () => settings.appearance.themeExtras !== false;
const still = () => settings.accessibility.reduceMotion || settings.appearance.lowPowerMode;

type IconProps = JSX.SvgSVGAttributes<SVGSVGElement>;
type IconC = (p: IconProps) => JSX.Element;

/** A thin line icon in the lucide format (24 box, round caps), drawn for this theme. */
function line(children: () => JSX.Element): IconC {
  return (p: IconProps) => (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" {...p}>
      {children()}
    </svg>
  );
}

/** An owl for the companion. */
export const Owl = line(() => (
  <>
    <path d="M6 4 L8 7 Q12 5.5 16 7 L18 4 Q19 9 18.5 13 Q18 19 12 21 Q6 19 5.5 13 Q5 9 6 4Z" />
    <circle cx="9.3" cy="11" r="2.1" /><circle cx="14.7" cy="11" r="2.1" />
    <path d="M12 12.6 L11.2 14 H12.8Z" />
    <path d="M9 17 q3 1.6 6 0" />
  </>
));
/** A small constellation, for the graph. */
export const Constellation = line(() => (
  <>
    <path d="M4 17 L9 12 L13 14 L17 7 L20 9" />
    <circle cx="4" cy="17" r="1.3" /><circle cx="9" cy="12" r="1.6" /><circle cx="13" cy="14" r="1.1" />
    <circle cx="17" cy="7" r="1.8" /><circle cx="20" cy="9" r="1" />
    <path d="M7 5 v2 M6 6 h2 M17 18 v2 M16 19 h2" />
  </>
));
/** A pocket watch, for the focus timer. */
export const PocketWatch = line(() => (
  <>
    <circle cx="12" cy="14" r="7" />
    <path d="M12 7 V5 M10.5 3.5 h3 M12 3.5 V5" />
    <path d="M12 10.5 V14 L14.5 15.5" />
    <path d="M17.2 8.6 l1.3 -1.3" />
  </>
));
/** A candle, for the ambience. */
export const Candle = line(() => (
  <>
    <path d="M12 3 q2.2 2.6 0 5 q-2.2 -2.4 0 -5Z" />
    <path d="M12 8 V10" />
    <rect x="9" y="10" width="6" height="9" rx="1" />
    <path d="M6 21 H18 M7.5 19 H16.5" />
  </>
));
/** A quill with a star, for writing help. */
export const QuillStar = line(() => (
  <>
    <path d="M20 4 C13 5 8 10 6 18 L5 20" />
    <path d="M20 4 C19 10 15 15 8 16" />
    <path d="M11 11 L15 9" />
    <path d="M6 6 v3 M4.5 7.5 h3" />
  </>
));

/** Toolbar icons that change with the Dark Academia theme (by tool or button key). */
const ACADEMIA_ICONS: Record<string, IconC> = {
  "ribbon-dashboard": Landmark as IconC,
  "ribbon-flashcards": GalleryVerticalEnd as IconC,
  "ribbon-daily-note": CalendarDays as IconC,
  "ribbon-focus": PocketWatch,
  "ribbon-graph": Constellation,
  "pet-studio": Owl,
  ambience: Candle,
  settings: Cog as IconC,
  "tab-calendar": CalendarDays as IconC,
  "ribbon-people": Contact as IconC,
  "ribbon-media": Film as IconC,
  "view-meditation": Hourglass as IconC,
  "view-mood": Feather as IconC,
  "view-habits": ListTodo as IconC,
  "view-bookmarks": Bookmark as IconC,
  "view-site": BookOpenText as IconC,
  "ribbon-projects": Briefcase as IconC,
  "ribbon-quick-switcher": Search as IconC,
  "ribbon-command-palette": Scroll as IconC,
  "ribbon-terminal": PenTool as IconC,
  "tab-files": NotebookPen as IconC,
  "tab-recent": Hourglass as IconC,
  "tab-search": Search as IconC,
  "tab-starred": BookMarked as IconC,
  "explorer-new-note": Feather as IconC,
  "explorer-new-folder": FolderArchive as IconC,
  "explorer-collapse": ChevronsDownUp as IconC,
  sync: RefreshCw as IconC,
  archive: Archive as IconC,
  books: LibraryBig as IconC,
  language: BookOpen as IconC,
  folder: FolderClosed as IconC,
  stamp: Stamp as IconC,
  observatory: Telescope as IconC,
  ai: QuillStar,
};
/** The Dark Academia icon for `key`, if the theme has one. */
export function academiaIcon(key: string): IconC | undefined {
  return ACADEMIA_ICONS[key];
}

// ---------- Candle light, dust and the focus glow ----------

/** Dust specks: fixed positions so the light looks the same each time. */
const DUST = [
  [12, 22, 0], [28, 64, -3], [44, 38, -6], [58, 80, -2], [70, 18, -8], [84, 52, -5], [20, 88, -9], [64, 46, -11], [38, 12, -4], [90, 30, -7],
];

function CandleLight() {
  const isNight = () => themeIsNight(settings.appearance);
  return (
    <Show when={isNight() && prefs().candle}>
      <div class="da-candle" aria-hidden="true">
        <Show when={!still()}>
          <div class="da-dust"><For each={DUST}>{([x, y, d]) => <i style={{ "inset-inline-start": `${x}%`, "inset-block-start": `${y}%`, "animation-delay": `${d}s` }} />}</For></div>
        </Show>
      </div>
    </Show>
  );
}

/** A short bronze glow around the window when a focus session ends. */
function FocusGlow() {
  const [on, setOn] = createSignal(false);
  let id = 0;
  const done = () => { if (still()) return; setOn(true); clearTimeout(id); id = window.setTimeout(() => setOn(false), 1400); };
  onMount(() => window.addEventListener("nosidian:focus-done", done));
  onCleanup(() => { window.removeEventListener("nosidian:focus-done", done); clearTimeout(id); });
  return <Show when={on()}><div class="da-focus-glow" aria-hidden="true" /></Show>;
}

/** Plays the picked library sounds while the theme and its sounds are on. */
function Sounds() {
  createEffect(() => {
    const p = prefs();
    const on = isAcademia() && p.sounds && (!p.stopAt || p.stopAt > Date.now());
    academiaAudio.set(on ? p.soundList : [], p.volume / 100, p.soundLevels);
  });
  createEffect(() => {
    const deadline = settings.appearance.academia?.stopAt;
    if (!deadline) return;
    const finish = () => updateSettings(c => {
      const options = c.appearance.academia;
      if (options?.stopAt === deadline) {
        options.sounds = false;
        options.stopAt = 0;
      }
    });
    const timer = window.setTimeout(finish, Math.max(0, deadline - Date.now()));
    onCleanup(() => clearTimeout(timer));
  });
  onCleanup(() => academiaAudio.set([], 0));
  return null;
}

// ---------- Your own background picture ----------

const [customUrl, setCustomUrl] = createSignal("");
let loadedOnce = false;
/** The object URL of your own picture, loaded once from this device. */
export function academiaCustomUrl(): string {
  if (!loadedOnce) {
    loadedOnce = true;
    void loadThemeImage("dark-academia").then((b) => { if (b) setCustomUrl(URL.createObjectURL(b)); });
  }
  return customUrl();
}
/** Save a new picture of your own and show it. */
export async function setAcademiaCustomImage(blob: Blob): Promise<void> {
  await saveThemeImage("dark-academia", blob);
  const old = customUrl();
  loadedOnce = true;
  setCustomUrl(URL.createObjectURL(blob));
  if (old) URL.revokeObjectURL(old);
}

/** Puts your own picture behind the panels while "Your picture" is chosen. */
function CustomScene() {
  createEffect(() => {
    const root = document.documentElement;
    const url = prefs().scene === "custom" ? academiaCustomUrl() : "";
    if (url) root.style.setProperty("--da-custom", `url("${url}")`);
    else root.style.removeProperty("--da-custom");
  });
  onCleanup(() => document.documentElement.style.removeProperty("--da-custom"));
  return null;
}

/** Everything the theme adds on top of the page. Mounted once in App. */
export function AcademiaDecor() {
  return (
    <Show when={isAcademia()}>
      <Sounds />
      <Show when={extras() && !settings.appearance.lowPowerMode && windowShown()}>
        <CandleLight />
      </Show>
      <Show when={extras()}><FocusGlow /></Show>
      <Show when={extras() && !settings.appearance.lowPowerMode}><TaskBurst chars={["✦", "❧", "·", "✧"]} /></Show>
      <CustomScene />
    </Show>
  );
}

// ---------- Start page: quote of the day ----------

const QUOTES_EN: [string, string][] = [
  ["A room without books is like a body without a soul.", "Cicero"],
  ["The more that you read, the more things you will know.", "Dr. Seuss"],
  ["Knowledge is the food of the soul.", "Plato"],
  ["I cannot live without books.", "Thomas Jefferson"],
  ["Learning never exhausts the mind.", "Leonardo da Vinci"],
  ["The reading of all good books is like a conversation with the finest minds of past centuries.", "Descartes"],
  ["Study hard what interests you the most in the most undisciplined, irreverent and original manner possible.", "Richard Feynman"],
  ["Wonder is the beginning of wisdom.", "Socrates"],
  ["The pen is mightier than the sword.", "Edward Bulwer-Lytton"],
  ["Live as if you were to die tomorrow. Learn as if you were to live forever.", "Gandhi"],
];
const QUOTES_FA: [string, string][] = [
  ["توانا بود هر که دانا بود / ز دانش دل پیر برنا بود", "فردوسی"],
  ["بنی آدم اعضای یکدیگرند / که در آفرینش ز یک گوهرند", "سعدی"],
  ["چو شمع از پی علم باید گداخت / که بی علم نتوان خدا را شناخت", "سعدی"],
  ["هرگز نمیرد آن که دلش زنده شد به عشق", "حافظ"],
  ["دانش اندر دل چراغ روشن است", "ناصرخسرو"],
  ["از هر چه بگذری سخن دوست خوش‌تر است", "سعدی"],
  ["این همه گفتیم لیک اندر بسیج / بی‌عنایات خدا هیچیم هیچ", "مولوی"],
  ["کتاب، دوست خاموش و یار همیشگی است", "سخن کهن"],
];

// ---------- Start page: a small desk and a quote of the day ----------

function Books() {
  return (
    <svg class="da-fig" width="46" height="46" viewBox="0 0 64 64" aria-hidden="true">
      <rect x="10" y="44" width="46" height="10" rx="1.5" fill="#6b3a26" /><rect x="10" y="44" width="5" height="10" fill="#4e2a1b" />
      <path d="M18 46.5 H52 M18 51.5 H52" stroke="#c49a5c" stroke-width="1.2" />
      <rect x="14" y="34" width="40" height="10" rx="1.5" fill="#3f4a32" /><rect x="49" y="34" width="5" height="10" fill="#2e3625" />
      <path d="M17 36.5 H47 M17 41.5 H47" stroke="#c49a5c" stroke-width="1.2" />
      <rect x="8" y="24" width="44" height="10" rx="1.5" fill="#7a5432" /><rect x="8" y="24" width="5" height="10" fill="#5a3d24" />
      <path d="M16 27 H49 M16 31 H49" stroke="#e2c48a" stroke-width="1" /><rect x="27" y="27.6" width="10" height="2.8" rx="0.6" fill="#e2c48a" />
      <path d="M40 24 V14 L43 17 L46 14 V24Z" fill="#9e3b3b" />
    </svg>
  );
}
function Inkwell() {
  return (
    <svg class="da-fig" width="44" height="44" viewBox="0 0 64 64" aria-hidden="true">
      <path d="M50 4 C40 10 33 22 30 40 L29 44" fill="none" stroke="#5a3d24" stroke-width="1.4" />
      <path d="M50 4 C47 14 41 24 31 36 C34 24 40 14 50 4Z" fill="#efe2c4" stroke="#b8a27a" stroke-width="0.8" />
      <path d="M50 4 C45 16 39 26 31 36" fill="none" stroke="#b8a27a" stroke-width="0.8" />
      <ellipse cx="30" cy="56" rx="18" ry="4" fill="#2a1d14" opacity="0.35" />
      <path d="M16 54 Q14 44 20 40 H40 Q46 44 44 54Z" fill="#1f2a33" />
      <path d="M19 47 Q30 50 41 47" fill="none" stroke="#3b5262" stroke-width="1.4" />
      <rect x="22" y="36" width="16" height="5" rx="1.5" fill="#b08a52" /><rect x="24" y="34" width="12" height="3" rx="1" fill="#8b6a3a" />
      <ellipse cx="23" cy="45" rx="2" ry="4" fill="#ffffff" opacity="0.18" />
    </svg>
  );
}
function CandleFig() {
  return (
    <svg class="da-fig da-candle-fig" width="40" height="48" viewBox="0 0 56 68" aria-hidden="true">
      <defs><radialGradient id="da-flame-glow"><stop offset="0" stop-color="#ffd58a" stop-opacity="0.7" /><stop offset="1" stop-color="#ffd58a" stop-opacity="0" /></radialGradient></defs>
      <circle class="da-flame-halo" cx="28" cy="14" r="14" fill="url(#da-flame-glow)" />
      <path class="da-flame" d="M28 4 Q34 13 28 22 Q22 13 28 4Z" fill="#f5b94e" /><path class="da-flame" d="M28 11 Q31 16 28 21 Q25 16 28 11Z" fill="#fff1c9" />
      <path d="M28 21 V25" stroke="#2a1d14" stroke-width="1.4" />
      <rect x="21" y="25" width="14" height="28" rx="2" fill="#efe2c4" /><path d="M23 25 q1 6 -1 10 M33 25 q-1 8 1 12" stroke="#d8c8a6" stroke-width="2" fill="none" />
      <ellipse cx="28" cy="56" rx="18" ry="4.5" fill="#b08a52" /><ellipse cx="28" cy="54.5" rx="11" ry="2.5" fill="#d2a35c" />
      <path d="M45 56 q6 0 6 -5 q0 -4 -4 -4" fill="none" stroke="#b08a52" stroke-width="2.4" />
    </svg>
  );
}
function HourglassFig() {
  return (
    <svg class="da-fig" width="34" height="44" viewBox="0 0 48 64" aria-hidden="true">
      <rect x="6" y="4" width="36" height="5" rx="1.5" fill="#6b4a2c" /><rect x="6" y="55" width="36" height="5" rx="1.5" fill="#6b4a2c" />
      <path d="M9 9 V55 M39 9 V55" stroke="#8b6442" stroke-width="2.6" />
      <path d="M13 9 H35 Q35 22 26 30 Q35 38 35 55 H13 Q13 38 22 30 Q13 22 13 9Z" fill="#e8f0ef" opacity="0.35" stroke="#c9d6d4" stroke-width="1" />
      <path d="M16 15 H32 Q31 22 24 28 Q17 22 16 15Z" fill="#d9b36a" />
      <path d="M24 30 V48" stroke="#d9b36a" stroke-width="1" /><path d="M15 55 Q24 44 33 55Z" fill="#d9b36a" />
    </svg>
  );
}
function GlobeFig() {
  return (
    <svg class="da-fig" width="42" height="46" viewBox="0 0 60 66" aria-hidden="true">
      <circle cx="30" cy="27" r="19" fill="#c7b48a" />
      <path d="M17 19 q6 -3 9 2 q2 5 -3 8 q-4 2 -3 8 q-5 -6 -3 -18Z M33 12 q8 1 11 8 q-6 1 -8 5 q-4 -2 -3 -13Z M36 34 q6 -2 8 2 q-2 7 -8 9 q-3 -5 0 -11Z" fill="#7a8a5a" />
      <path d="M11 27 H49 M30 8 Q20 27 30 46 M30 8 Q40 27 30 46" fill="none" stroke="#8b6442" stroke-width="0.8" opacity="0.6" />
      <path d="M10 27 A20 20 0 0 1 50 27" fill="none" stroke="#b08a52" stroke-width="2.4" transform="rotate(-20 30 27)" />
      <path d="M30 46 V56 M18 60 H42" stroke="#6b4a2c" stroke-width="3" stroke-linecap="round" />
    </svg>
  );
}
function OwlFig() {
  return (
    <svg class="da-fig" width="40" height="46" viewBox="0 0 56 64" aria-hidden="true">
      <path d="M12 14 L17 20 Q28 15 39 20 L44 14 Q48 28 46 40 Q42 58 28 60 Q14 58 10 40 Q8 28 12 14Z" fill="#7a5432" />
      <path d="M18 38 Q28 32 38 38 Q38 54 28 56 Q18 54 18 38Z" fill="#c9a77a" />
      <path d="M22 42 q2 2 4 0 M30 42 q2 2 4 0 M22 47 q2 2 4 0 M30 47 q2 2 4 0 M26 51 q2 2 4 0" stroke="#7a5432" stroke-width="1" fill="none" />
      <circle cx="21" cy="28" r="7" fill="#efe2c4" /><circle cx="35" cy="28" r="7" fill="#efe2c4" />
      <circle cx="21" cy="28" r="3.6" fill="#d2a35c" /><circle cx="35" cy="28" r="3.6" fill="#d2a35c" />
      <circle cx="21" cy="28" r="1.8" fill="#1a120c" /><circle cx="35" cy="28" r="1.8" fill="#1a120c" />
      <path d="M28 31 L25.8 35 H30.2Z" fill="#b08a52" />
      <path d="M8 60 H48" stroke="#5a3d24" stroke-width="3" stroke-linecap="round" />
    </svg>
  );
}

/** A small desk on the start page, with one quote a day on a scrap of paper. */
export function AcademiaDesk() {
  const q = createMemo(() => {
    const list = locale() === "fa" ? QUOTES_FA : QUOTES_EN;
    const d = new Date();
    const day = Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86_400_000);
    return list[day % list.length];
  });
  return (
    <Show when={showAcademiaOrnaments()}>
      <div class="da-desk-wrap">
        <div class="da-desk" aria-hidden="true"><Books /><Inkwell /><CandleFig /><HourglassFig /><GlobeFig /><OwlFig /></div>
        <figure class="da-quote" dir="auto">
          <Feather aria-hidden="true" />
          <blockquote>{q()[0]}</blockquote>
          <figcaption>{q()[1]}</figcaption>
        </figure>
      </div>
    </Show>
  );
}

export const showAcademiaOrnaments = () =>
  isAcademia() && extras() && prefs().ornaments && !settings.appearance.lowPowerMode;

/** An engraved bookplate with a crescent moon above the spine. */
export function AcademiaSeal() {
  return (
    <svg class="da-seal" viewBox="0 0 100 100" width="88" height="88" aria-hidden="true"
      fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">
      <circle cx="50" cy="50" r="46" fill="#121817" stroke-width="1.5" />
      <circle cx="50" cy="50" r="42" stroke-dasharray="0.6 3" />
      <circle cx="50" cy="50" r="38" opacity=".6" />
      <path d="M54 21a10 10 0 1 0 7 15A12 12 0 0 1 54 21Z" fill="currentColor" />
      <path d="M36 29v8m-4-4h8m26 2v6m-3-3h6M50 73v7m-3-3.5h6" />
      <For each={[1, -1]}>{side => (
        <g transform={side === 1 ? "" : "translate(100 0) scale(-1 1)"}>
          <path d="M50 51Q42 44 28 44L29 62Q41 62 50 68Z" stroke-width="1.6" />
          <path d="M25 48L24 66Q38 65 50 70M33 50Q40 50 46 54M33 54Q40 54 46 58M33 58Q40 58 46 62" />
          <path d="M44 81Q33 79 27 71Q38 72 44 81Z" fill="currentColor" opacity=".8" />
        </g>
      )}</For>
    </svg>
  );
}
