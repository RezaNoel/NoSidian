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
import { settings, themeIsNight } from "../state/settings";
import { academiaPrefs } from "../state/types";
import { windowShown } from "../state/activity";
import { academiaAudio } from "../core/utils/academiaAudio";
import { locale } from "../i18n";

export const isAcademia = () => settings.appearance.theme === "dark-academia";
const prefs = () => academiaPrefs(settings.appearance);
/** "Theme decorations" on: off keeps only the colors. */
const extras = () => settings.appearance.themeExtras !== false;
const still = () => settings.accessibility.reduceMotion || settings.appearance.lowPowerMode || prefs().lowPerf;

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
        <Show when={prefs().dust && !still()}>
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
    const on = isAcademia() && p.sounds;
    academiaAudio.set(on ? p.soundList : [], p.volume / 100);
  });
  onCleanup(() => academiaAudio.set([], 0));
  return null;
}

/** Everything the theme adds on top of the page. Mounted once in App. */
export function AcademiaDecor() {
  return (
    <Show when={isAcademia()}>
      <Sounds />
      <Show when={extras() && !settings.appearance.lowPowerMode && !prefs().lowPerf && windowShown()}>
        <CandleLight />
      </Show>
      <Show when={extras()}><FocusGlow /></Show>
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

/** One quote a day, on a scrap of paper with a quill. */
export function AcademiaQuote() {
  const q = createMemo(() => {
    const list = locale() === "fa" ? QUOTES_FA : QUOTES_EN;
    const d = new Date();
    const day = Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86_400_000);
    return list[day % list.length];
  });
  return (
    <Show when={isAcademia() && extras() && prefs().ornaments && !settings.appearance.lowPowerMode}>
      <figure class="da-quote" dir="auto">
        <Feather aria-hidden="true" />
        <blockquote>{q()[0]}</blockquote>
        <figcaption>{q()[1]}</figcaption>
      </figure>
    </Show>
  );
}
