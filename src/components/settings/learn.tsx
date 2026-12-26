// Settings › Learn: the tutorial video, a searchable guide to every part of
// the app, and the big welcome popup shown once after the first vault opens.
import { For, Show, createMemo, createSignal, type JSX } from "solid-js";
import {
  ArrowUpDown, Blocks, Bookmark, Bot, Brackets, Brain, Calendar, CalendarDays, ChevronRight, ChevronsDownUp, ChevronsUp,
  Clock, Cloud, CloudSun, Columns3, Contact, Crosshair, ExternalLink, FilePlus, Film, Flower2, FolderKanban, FolderOpen,
  FolderPlus, GitMerge, Globe, GraduationCap, Highlighter, History, LayoutDashboard, Library, Lightbulb, Link, ListChecks,
  Network, Palette, PanelLeft, PanelRight, PanelsTopLeft, PawPrint, PenLine, PersonStanding, Play, Plus, Search, Shapes,
  SlidersHorizontal, Smartphone, SmilePlus, Star, Tags, Terminal, Timer, Users, Workflow, X,
  Keyboard, Table, MessageSquareQuote, ArrowLeftRight, Ellipsis,
} from "lucide-solid";
import { commandById, formatCombo, keyFor } from "../../state/commands";
import { Dynamic } from "solid-js/web";
import { locale, t, type MessageKey } from "../../i18n";
import { backend } from "../../backend";
import { GUIDE, GUIDE_CATS, TUTORIAL_URL, TUTORIAL_VIDEO_ID, guideText, type GuideCat, type GuideTopic } from "../../core/guide";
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
};
export const guideIcon = (name: string): Icon => ICONS[name] ?? Lightbulb;

const text = (topic: GuideTopic) => {
  if (topic.cat !== "language" || locale() === "fa" || locale() === "en") return guideText(topic, locale());
  switch (topic.id) {
    case "language": return { title: t("view-language"), steps: [t("lp-guide-start"), t("lp-guide-save"), t("lp-guide-review")], tip: t("lp-hub-desc") }
    case "practice-setup": return { title: t("lp-preferences"), steps: [t("lp-guide-setup")], tip: t("lp-profile") }
    case "shadowing": return { title: t("lp-speak"), steps: [t("lp-guide-repeat")], tip: t("lp-shadow") }
    case "listening": return { title: t("lp-listening-review"), steps: [t("lp-guide-cards")], tip: t("lp-queue-hint") }
    case "hub-language": return { title: t("hub-language"), steps: [t("lp-guide-dashboard")], tip: t("lp-hub-desc") }
    default: return guideText(topic, locale());
  }
};

/** Words a topic can be found by, in English and Persian whatever the language. */
export const guideSearchText = (topic: GuideTopic) =>
  [text(topic).title, ...text(topic).steps, t(`learn-cat-${topic.cat}` as MessageKey), topic.en.title, ...topic.en.steps, topic.en.tip ?? "", topic.fa.title, ...topic.fa.steps, topic.fa.tip ?? "", topic.cat]
    .join(" ").replace(/[{}[\]]/g, " ");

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
