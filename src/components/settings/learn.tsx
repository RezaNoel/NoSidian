// Settings › Learn: the tutorial video, a searchable guide to every part of
// the app, and the big welcome popup shown once after the first vault opens.
import { For, Show, createEffect, createMemo, createRoot, createSignal, type JSX } from "solid-js";
import {
  ArrowUpDown, Blocks, Bookmark, Bot, Brackets, Brain, Calendar, CalendarDays, ChevronRight, ChevronsDownUp, ChevronsUp,
  Clock, Cloud, CloudSun, Columns3, Contact, Crosshair, ExternalLink, FilePlus, Film, Flower2, FolderKanban, FolderOpen,
  FolderPlus, GitMerge, Globe, GraduationCap, Highlighter, History, LayoutDashboard, Library, Lightbulb, Link, ListChecks,
  Network, Palette, PanelLeft, PanelRight, PanelsTopLeft, PawPrint, PenLine, PersonStanding, Play, Plus, Search, Shapes,
  SlidersHorizontal, Smartphone, SmilePlus, Star, Tags, Terminal, Timer, Users, Workflow, X,
  Gem, Import, Keyboard, Lock, Mic, Printer, Settings, SpellCheck, Table, MessageSquareQuote, ArrowLeftRight, Ellipsis, Trash2, Zap,
} from "lucide-solid";
import { commandById, formatCombo, keyFor } from "../../state/commands";
import { Dynamic } from "solid-js/web";
import { dir, locale, t, type MessageKey } from "../../i18n";
import { backend } from "../../backend";
import { GUIDE, GUIDE_CATS, GUIDE_EN, TUTORIAL_URL, TUTORIAL_VIDEO_ID, loadGuide, type GuideCat, type GuideTopic } from "../../core/guide";
import { openView, type AppView } from "../../state/views";
import { setOverlay } from "../../state/ui";
import { setPref } from "../../state/prefs";
import { Modal } from "../Modal";
// Bundled with the app so the poster shows offline and where YouTube images are blocked.
import tutorialPoster from "../../assets/tutorial-poster.webp";

type Icon = typeof Search;
const ICONS: Record<string, Icon> = {
  ArrowUpDown, Blocks, Bookmark, Bot, Brackets, Brain, Calendar, CalendarDays, ChevronRight, ChevronsDownUp, ChevronsUp,
  Clock, Cloud, CloudSun, Columns3, Contact, Crosshair, FilePlus, Film, Flower2, FolderKanban, FolderOpen, FolderPlus,
  GitMerge, Globe, Highlighter, History, LayoutDashboard, Library, Link, ListChecks, Network, Palette, PanelLeft,
  PanelRight, PanelsTopLeft, PawPrint, PenLine, PersonStanding, Play, Plus, Search, Shapes, SlidersHorizontal,
  Smartphone, SmilePlus, Star, Tags, Terminal, Timer, Users, Workflow, X, Keyboard, Table, MessageSquareQuote, ArrowLeftRight, Ellipsis,
  Gem, GraduationCap, Import, Lock, Mic, Printer, Settings, SpellCheck, Trash2, Zap,
};
export const guideIcon = (name: string): Icon => ICONS[name] ?? Lightbulb;

const [texts, setTexts] = createSignal(GUIDE_EN);
createRoot(() => createEffect(() => {
  const lang = locale();
  void loadGuide(lang).then((x) => { if (locale() === lang) setTexts(x); }).catch(() => setTexts(GUIDE_EN));
}));

/** {@message-key} becomes the label the app shows in this language. */
const named = (s: string) => s.replace(/\{@([\w-]+)\}/g, (_, key: string) => (t as (k: string) => string)(key));
/** File names, search words and code keep their own direction inside a right-to-left sentence. */
const CODE = /<%.*?%>|<%\*?|%>|(?<!\w)\.[a-z][\w./]*|[a-z-]+:(?:\/\/)?(?!\w)/g;
const shown = (s: string) => (dir() === "rtl" ? named(s).replace(CODE, "\u2066$&\u2069") : named(s));
const text = (topic: GuideTopic) => {
  const x = texts()[topic.id];
  return { title: shown(x.title), steps: x.steps.map(shown), tip: x.tip && shown(x.tip) };
};

/** Words a topic can be found by, in the app's language and in English. */
export const guideSearchText = (topic: GuideTopic) => {
  const here = text(topic), en = GUIDE_EN[topic.id];
  return [here.title, ...here.steps, here.tip ?? "", t(`learn-cat-${topic.cat}` as MessageKey), en.title, ...en.steps, en.tip ?? "", topic.cat]
    .join(" ").replace(/[{}[\]]/g, " ");
};

/** Step text with {Icon} drawn as the icon and [Ctrl+X] as keys. */
function Rich(props: { text: string }): JSX.Element {
  const parts = () => props.text.split(/(\{[A-Za-z0-9]+\}|\[(?:Ctrl|Alt|Shift|Cmd|Esc|Tab|Enter|F\d)[^\][]*\])/);
  return (
    <For each={parts()}>
      {(p) => p.startsWith("{") && p.endsWith("}")
        ? <span class="gd-icon" aria-hidden="true"><Dynamic component={guideIcon(p.slice(1, -1))} /></span>
        : p.startsWith("[") && p.endsWith("]")
          ? <span class="gd-keys"><For each={p.slice(1, -1).split("+")}>{(k) => <kbd>{k}</kbd>}</For></span>
          : p}
    </For>
  );
}

async function showMe(topic: GuideTopic) {
  if (topic.open?.settings) {
    const { openSettings } = await import("./SettingsWindow");
    openSettings(topic.open.settings);
  } else if (topic.open?.view) {
    setOverlay("none");
    void openView(topic.open.view as AppView);
  }
}

/** One topic as a card: icon, title, numbered steps, tip and "Show me". */
export function GuideCard(props: { topic: GuideTopic; open?: boolean }) {
  const [open, setOpen] = createSignal(!!props.open);
  return (
    <article class="gd-card" classList={{ open: open() }}>
      <button class="gd-head" aria-expanded={open()} onClick={() => setOpen(!open())}>
        <span class="gd-badge"><Dynamic component={guideIcon(props.topic.icon)} aria-hidden="true" /></span>
        <span class="gd-title" dir="auto">{text(props.topic).title}</span>
        <span class="gd-cat">{t(`learn-cat-${props.topic.cat}` as MessageKey)}</span>
        <ChevronRight class="gd-caret flip-rtl" aria-hidden="true" />
      </button>
      <Show when={open()}>
        <ol class="gd-steps" dir="auto">
          <For each={text(props.topic).steps}>{(s) => <li><Rich text={s} /></li>}</For>
        </ol>
        <Show when={props.topic.keys?.length}>
          <dl class="gd-keylist">
            <For each={props.topic.keys!.filter((k) => commandById(k))}>{(k) => (
              <div><dt>{t(commandById(k)!.label)}</dt><dd><Show when={keyFor(k)} fallback={<span class="muted">{t("hotkey-none")}</span>}><span class="gd-keys" dir="ltr"><For each={formatCombo(keyFor(k)).split("+")}>{(x) => <kbd>{x}</kbd>}</For></span></Show></dd></div>
            )}</For>
          </dl>
        </Show>
        <Show when={text(props.topic).tip}>
          <p class="gd-tip" dir="auto"><Lightbulb aria-hidden="true" /><span><Rich text={text(props.topic).tip!} /></span></p>
        </Show>
        <Show when={props.topic.open}>
          <div class="gd-actions"><button class="btn sm" onClick={() => void showMe(props.topic)}>{t("learn-show-me")}</button></div>
        </Show>
      </Show>
    </article>
  );
}

function VideoFrame() {
  return (
    <iframe
      class="gd-frame"
      src={`https://www.youtube-nocookie.com/embed/${TUTORIAL_VIDEO_ID}?autoplay=1&rel=0`}
      title={t("learn-video-title")}
      referrerPolicy="strict-origin-when-cross-origin"
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowfullscreen
    />
  );
}

/** The tutorial video: a poster that plays in the app, or opens on YouTube. */
export function VideoCard(props: { autoplay?: boolean }) {
  const [playing, setPlaying] = createSignal(!!props.autoplay);
  return (
    <div class="gd-video">
      <div class="gd-player">
        <Show when={playing()} fallback={
          <button class="gd-poster" onClick={() => setPlaying(true)} aria-label={t("learn-play")}>
            <img src={tutorialPoster} alt="" loading="lazy" />
            <span class="gd-play"><Play aria-hidden="true" /></span>
          </button>
        }><VideoFrame /></Show>
      </div>
      <div class="gd-video-text">
        <h3>{t("learn-video-title")}</h3>
        <p>{t("learn-video-hint")}</p>
        <div class="gd-actions">
          <button class="btn primary sm" onClick={() => setPlaying(true)}><Play aria-hidden="true" />{t("learn-play")}</button>
          <button class="btn sm" onClick={() => void backend.openUrl(TUTORIAL_URL)}><ExternalLink aria-hidden="true" />{t("learn-open-youtube")}</button>
        </div>
      </div>
    </div>
  );
}

/** Every topic with its own search and category filter. */
export function GuideBrowser() {
  const [q, setQ] = createSignal("");
  const [cat, setCat] = createSignal<GuideCat | "all">("all");
  const shown = createMemo(() => {
    const words = q().trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    return GUIDE.filter((g) => (cat() === "all" || g.cat === cat())
      && words.every((w) => guideSearchText(g).toLocaleLowerCase().includes(w)));
  });
  return (
    <div class="gd-browser">
      <div class="gd-search">
        <Search aria-hidden="true" />
        <input class="input" type="search" dir="auto" placeholder={t("learn-search")} aria-label={t("learn-search")} value={q()} onInput={(e) => setQ(e.currentTarget.value)} />
      </div>
      <div class="gd-cats" role="toolbar" aria-label={t("learn-categories")}>
        <button class="chip" aria-pressed={cat() === "all"} onClick={() => setCat("all")}>{t("learn-all")}</button>
        <For each={GUIDE_CATS}>{(c) => (
          <button class="chip" aria-pressed={cat() === c} onClick={() => setCat(c)}>{t(`learn-cat-${c}` as MessageKey)}</button>
        )}</For>
      </div>
      <Show when={shown().length} fallback={<p class="empty">{t("learn-no-match")}</p>}>
        <div class="gd-list">
          <For each={shown()}>{(g) => <GuideCard topic={g} open={!!q().trim() && shown().length <= 3} />}</For>
        </div>
      </Show>
    </div>
  );
}

/** Shown once, the first time a vault opens after install or upgrade. */
export function TutorialWelcome(props: { onClose: () => void }) {
  const done = () => { setPref("tutorialSeen", true); props.onClose(); };
  const toLearn = async () => {
    setPref("tutorialSeen", true);
    props.onClose();
    const { openSettings } = await import("./SettingsWindow");
    openSettings("learn");
  };
  return (
    <Modal title={t("learn-welcome-title")} onClose={done} class="modal-lg gd-welcome">
      <div class="gd-welcome-body">
        <GraduationCap class="gd-welcome-icon" aria-hidden="true" />
        <p>{t("learn-welcome-body")}</p>
        <VideoCard />
        <div class="gd-actions end">
          <button class="btn ghost" onClick={done}>{t("learn-later")}</button>
          <button class="btn" onClick={() => void toLearn()}>{t("learn-open-guide")}</button>
        </div>
      </div>
    </Modal>
  );
}
