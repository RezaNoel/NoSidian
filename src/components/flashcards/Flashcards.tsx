import {languageEnabled} from "../../state/videoStudy"
import { shortPath } from "../../lib/shortPath";
import {openView as switchView} from "../../state/views"
import {Headphones as ListenIcon} from "lucide-solid"
// Flashcards: decks from folders and tags, spaced-repetition study (FSRS or
// SM-2) plus practice modes (cram, reverse, multiple choice), adding and
// editing cards without leaving the page, undo, read aloud, a session
// summary, a filterable card browser, statistics, deck presets and CSV/Anki
// import and export.
import {ListenCard} from "../VideoStudy"
import {data as videoData} from "../../state/videoStudy"
import { petEvent } from "../../state/petTalk";
import { Portal } from "solid-js/web";
import { For, Match, Show, Switch, createEffect, createMemo, createSignal, on, onCleanup, onMount } from "solid-js";
import {
  BarChart3, Brain, CircleCheck, CircleX, Clock, Download, Ellipsis, EyeOff, FileText, GraduationCap, Layers, LayoutGrid, List, ListChecks,
  Folder, FolderOpen, ChevronDown, ChevronRight, Hash, Library, Highlighter, Pause, Pencil, Play, Plus, Repeat, RotateCcw, Settings2, Sparkles, Undo2, Upload, Volume2, X, Zap,
  ArrowDown, ArrowUp, Gauge, Languages, Pin, PinOff, Tags, SkipForward, Trash2, Tag, NotebookText,
} from "lucide-solid";
import { locale, t, type MessageKey } from "../../i18n";
import { backend } from "../../backend";
import { renderMarkdown } from "../../lib/markdown";
import { computeContributionHeatmap, computeStreakWithFreeze, computeTrueRetention, computeWorkloadForecast, diffTypedAnswer, previewRatingIntervals, startOfStudyDay } from "../../core/srs";
import { exportCardsToApkgBlob, exportCardsToCsv, importApkgArrayBuffer, importCsvToMarkdownNote } from "../../core/flashcards";
import type { Flashcard, SRSRating } from "../../core/types";
import {
  addCard, allCards, anyLevel, buildQueue, cardLang, cardLanguages, cardLevel, cardLevels, cardSources, cardTags, cardView, cardsInDeck, cardsPath, countDeck, deckOrder, editCard, inSources,
  isLeech, pinnedDecks, presetOfCard, presets, resetCard, review, setCardFlag, setCardSources, setCardView, setDeckOrder, setMeta, setPinned, shownCards, srs, stageOf,
  stateOf, togglePin, undoReview, deleteCard, markEditLater, noteEaseFor, type CardStage, type NewCardKind, type ReviewUndo,
} from "../../state/srs";
import { NoteReviewTab } from "./NoteReview";
import { ObsidianBanner, SrsSettingsExtra } from "./SrsSettingsExtra";
import { askConfirm } from "../../state/ui";
import { presetName } from "./SrsSettingsExtra";
import { loadAllNotes } from "../../state/corpus";
import { createNote, openNote, tree } from "../../state/vault";
import { corpus } from "../../state/corpus";
import { FindMark } from "./FindMark";
import { askText, toast } from "../../state/ui";
import { DEFAULT_LEVELS, isMetaTag, moveDeck, orderDeckTree, siblingsOf, speechLang, withAncestors, type DeckRow } from "../../core/deckOrg";
import { announce } from "../../a11y/announcer";
import { revealLine } from "../Editor";
import { Modal } from "../Modal";
import { Toggle } from "../controls";
import { openMenu } from "../ContextMenu";
import { clearPendingStudy, clearPendingTab, pendingStudy, pendingTab } from "./study-state";

type Tab = "decks" | "study" | "notes" | "mark" | "browse" | "stats" | "settings";
type Mode = "review" | "cram" | "reverse" | "quiz";
const RATINGS: SRSRating[] = [1, 2, 3, 4];
const num = (n: number) => n.toLocaleString(locale());

function decks(): string[] {
  const set = new Set<string>();
  for (const c of shownCards()) {
    set.add(c.folder);
    c.tags.forEach((tg) => { if (!isMetaTag(tg)) set.add(`#${tg}`); });
  }
  return [...set].sort((a, b) => (a.startsWith("#") === b.startsWith("#") ? a.localeCompare(b) : a.startsWith("#") ? 1 : -1));
}
/**
 * Decks as a tree: a folder deck holds the decks of its subfolders (and
 * studying it studies them all), so each name shows once, at its own level.
 * Tag decks follow, nested the same way for tags like #lang/en. Each level
 * keeps the order the person dragged it into.
 */
const deckTree = (): DeckRow[] => orderDeckTree(withAncestors(decks()), deckOrder());
const [deckOpen, setDeckOpen] = createSignal<Set<string>>(new Set());
const deckLabel = (d: string | null) => (d === null ? t("srs-all-cards") : d === "Root" ? t("srs-root-deck") : d.replace(/\.md$/i, ""));
const plain = (md: string) => md.replace(/\{\{c\d+::(.*?)(::.*?)?\}\}/g, "$1").replace(/==(.*?)==/g, "$1").replace(/[*_`#>[\]()!]/g, "").replace(/\s+/g, " ").trim();

function speak(text: string, card?: Flashcard) {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(plain(text));
  const lang = speechLang(card && cardLang(card));
  if (/[؀-ۿ]/.test(text)) u.lang = "fa-IR";
  else if (lang) u.lang = lang;
  speechSynthesis.speak(u);
}

function CardFace(props: { card: Flashcard; side: "q" | "a"; flip?: boolean }) {
  const occ = () => props.card.occlusion;
  const side = () => (props.flip ? (props.side === "q" ? "a" : "q") : props.side);
  return (
    <Show when={occ()} fallback={<div class="card-face markdown-body" dir="auto" innerHTML={renderMarkdown(side() === "q" ? props.card.question : `${props.card.answer}${props.card.extra && !props.flip ? `\n\n---\n${props.card.extra}` : ""}`)} />}>
      <div class="occlusion">
        <img src={occ()!.data.imageSrc} alt={occ()!.data.title} />
        <For each={occ()!.data.boxes}>
          {(b) => {
            const active = b.id === occ()!.activeBoxId;
            const hidden = props.side === "q" ? active || occ()!.data.mode === "hide-all-guess-one" : false;
            return <span class="occ-box" classList={{ active, hidden }} style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` }} aria-hidden="true" />;
          }}
        </For>
      </div>
    </Show>
  );
}

// ---------- Which cards show: tags, language, level ----------

/** A menu to pick a language or level (or none, or a new one). */
function pickMeta(e: MouseEvent, kind: "lang" | "level", current: string | undefined, inherited: string | undefined, onPick: (v: string) => void) {
  const options = kind === "lang" ? cardLanguages() : cardLevels();
  openMenu(e, [
    { label: inherited && !current ? t("srs-meta-inherit", { name: inherited }) : t("srs-meta-none"), mark: !current, run: () => onPick("") },
    ...options.map((o, i) => ({ label: o, mark: current === o, sep: i === 0, run: () => onPick(o) })),
    { label: kind === "lang" ? t("srs-lang-new") : t("srs-level-new"), icon: <Plus />, sep: true, run: () => void askText(kind === "lang" ? t("srs-lang-new") : t("srs-level-new"), "", t("action-save")).then((v) => { if (v?.trim()) onPick(v.trim()); }) },
  ], { search: options.length > 10 });
}

/** Small language and level marks next to a deck or card. */
function MetaBadges(props: { lang?: string; level?: string }) {
  return (
    <>
      <Show when={props.lang}><span class="srs-meta lang" title={t("srs-language")} dir="auto">{props.lang}</span></Show>
      <Show when={props.level}><span class="srs-meta level" title={t("srs-level")} dir="auto">{props.level}</span></Show>
    </>
  );
}

/**
 * The quick filters above decks and the card list: a language switch, level
 * chips and a tag picker. They narrow every deck count, study session and list.
 */
function CardFilters() {
  const v = cardView;
  const active = () => v().tags.length + (v().lang ? 1 : 0) + v().levels.length;
  const toggleTag = (tg: string) => { const now = cardView().tags; setCardView({ tags: now.includes(tg) ? now.filter((x) => x !== tg) : [...now, tg] }); };
  const tagMenu = (e: MouseEvent) => openMenu(e, [
    { label: t("srs-tags-all"), icon: <Tags />, mark: !v().tags.length, run: () => setCardView({ tags: [] }) },
    ...cardTags().map((tg, i) => ({ label: `#${tg}`, checked: v().tags.includes(tg), sep: i === 0, run: () => toggleTag(tg) })),
  ], { search: cardTags().length > 8, minWidth: 220 });
  const toggleLevel = (l: string) => { const now = cardView().levels; setCardView({ levels: now.includes(l) ? now.filter((x) => x !== l) : [...now, l] }); };
  const usedLevels = createMemo(() => { const used = new Set(allCards().map(cardLevel).filter(Boolean)); return cardLevels().filter((l) => used.has(l)); });
  return (
    <Show when={cardTags().length || cardLanguages().length || anyLevel() || active()}>
      <div class="srs-filters">
        <Show when={cardLanguages().length}>
          <div class="chip-row srs-langs" role="radiogroup" aria-label={t("srs-language")}>
            <Languages class="srs-filter-icon" aria-hidden="true" />
            <button class="chip" role="radio" aria-checked={!v().lang} onClick={() => setCardView({ lang: "" })}>{t("srs-lang-all")}</button>
            <For each={cardLanguages()}>{(l) => <button class="chip" role="radio" aria-checked={v().lang === l} dir="auto" onClick={() => setCardView({ lang: v().lang === l ? "" : l })}>{l}</button>}</For>
          </div>
        </Show>
        <Show when={usedLevels().length}>
          <div class="chip-row srs-levels" role="group" aria-label={t("srs-level")}>
            <Gauge class="srs-filter-icon" aria-hidden="true" />
            <For each={usedLevels()}>{(l) => <button class="chip" aria-pressed={v().levels.includes(l)} dir="auto" onClick={() => toggleLevel(l)}>{l}</button>}</For>
          </div>
        </Show>
        <div class="row srs-filter-end">
          <Show when={cardTags().length}>
            <button class="chip srs-tag-pick" aria-pressed={!!v().tags.length} aria-haspopup="menu" onClick={tagMenu}>
              <Hash aria-hidden="true" />
              <span dir="auto">{v().tags.length ? (v().tags.length === 1 ? v().tags[0] : t("srs-tags-count", { count: v().tags.length })) : t("srs-tags")}</span>
              <ChevronDown aria-hidden="true" />
            </button>
          </Show>
          <Show when={active()}>
            <button class="btn ghost sm" onClick={() => setCardView({ tags: [], lang: "", levels: [] })}><X />{t("srs-filters-clear")}</button>
          </Show>
        </div>
      </div>
    </Show>
  );
}

// ---------- Adding and editing cards ----------

const [editor, setEditor] = createSignal<{ card?: Flashcard } | null>(null);
export const openCardEditor = (card?: Flashcard) => setEditor({ card });

/**
 * Give the cards that appear in a note after an edit (ids not in `before`)
 * a language and level. Cards are read from the note a moment after it
 * changes, so this waits for them.
 */
function tagNewCards(path: string, before: Set<string>, lang: string, level: string, tries = 15) {
  const fresh = allCards().filter((c) => c.sourcePath === path && !before.has(c.id));
  if (!fresh.length) { if (tries > 0) setTimeout(() => tagNewCards(path, before, lang, level, tries - 1), 200); return; }
  for (const c of fresh) { if (lang) setMeta("cardLangs", c.id, lang); if (level) setMeta("cardLevels", c.id, level); }
}

function CardEditor() {
  const card = () => editor()?.card;
  const [kind, setKind] = createSignal<NewCardKind>("basic");
  const [front, setFront] = createSignal(card()?.question ?? "");
  const [back, setBack] = createSignal(card()?.answer ?? "");
  const [note, setNote] = createSignal(cardsPath());
  // Language and level: an existing card's own, or for a new card the one the page is showing.
  const [lang, setLang] = createSignal(card() ? srs.state.cardLangs?.[card()!.id] ?? "" : cardView().lang);
  const [level, setLevel] = createSignal(card() ? srs.state.cardLevels?.[card()!.id] ?? "" : cardView().levels.length === 1 ? cardView().levels[0] : "");
  const inherited = (k: "lang" | "level") => { const c = card(); if (!c) return undefined; const own = k === "lang" ? srs.state.cardLangs?.[c.id] : srs.state.cardLevels?.[c.id]; return own ? undefined : k === "lang" ? cardLang(c) : cardLevel(c); };
  const notes = createMemo(() => [...new Set([cardsPath(), ...allCards().map((c) => c.sourcePath), ...(cardSources().length ? corpus().map((n) => n.path).filter((p) => inSources(p)) : [])])].sort());
  const save = async (again: boolean) => {
    if (!front().trim() || (kind() !== "cloze" && !back().trim())) return;
    if (card()) {
      const c = card()!;
      const metaChanged = lang() !== (srs.state.cardLangs?.[c.id] ?? "") || level() !== (srs.state.cardLevels?.[c.id] ?? "");
      const textChanged = front() !== c.question || back() !== c.answer;
      setMeta("cardLangs", c.id, lang());
      setMeta("cardLevels", c.id, level());
      const others = new Set(allCards().filter((x) => x.sourcePath === c.sourcePath && x.id !== c.id).map((x) => x.id));
      if (!textChanged) { if (metaChanged) toast(t("srs-card-saved")); }
      else if (await editCard(c, front(), back())) {
        toast(t("srs-card-saved"));
        // The card's id follows its text, so carry its language and level over.
        if (lang() || level()) tagNewCards(c.sourcePath, others, lang(), level());
      }
      else toast(t("srs-card-edit-source"), true);
      setEditor(null);
      return;
    }
    const before = new Set(allCards().filter((c) => c.sourcePath === note()).map((c) => c.id));
    await addCard(kind(), front(), back(), note());
    if (lang() || level()) tagNewCards(note(), before, lang(), level());
    toast(t("srs-card-added"));
    if (again) { setFront(""); setBack(""); (document.querySelector(".card-editor textarea") as HTMLTextAreaElement | null)?.focus(); }
    else setEditor(null);
  };
  const wrapCloze = () => {
    const ta = document.querySelector<HTMLTextAreaElement>(".card-editor textarea");
    if (!ta) return;
    const { selectionStart: a, selectionEnd: b, value } = ta;
    if (a === b) return;
    const n = (value.match(/\{\{c(\d+)::/g) ?? []).length + 1;
    setFront(`${value.slice(0, a)}{{c${n}::${value.slice(a, b)}}}${value.slice(b)}`);
  };
  return (
    <Modal title={card() ? t("srs-edit-card") : t("srs-new-card")} onClose={() => setEditor(null)} class="card-editor">
      <form class="stack" onSubmit={(e) => { e.preventDefault(); void save(false); }} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void save(!card()); } }}>
        <Show when={!card()}>
          <div class="segmented" role="radiogroup" aria-label={t("srs-card-type")}>
            <For each={["basic", "both", "cloze"] as NewCardKind[]}>{(k) => <button type="button" role="radio" aria-checked={kind() === k} onClick={() => setKind(k)}>{t(`srs-kind-${k}` as MessageKey)}</button>}</For>
          </div>
        </Show>
        <label class="field"><span>{kind() === "cloze" ? t("srs-cloze-text") : t("srs-front")}</span>
          <textarea class="input" rows="3" dir="auto" value={front()} onInput={(e) => setFront(e.currentTarget.value)} autofocus />
        </label>
        <Show when={kind() === "cloze"} fallback={
          <label class="field"><span>{t("srs-back")}</span><textarea class="input" rows="3" dir="auto" value={back()} onInput={(e) => setBack(e.currentTarget.value)} /></label>
        }>
          <div class="row"><button type="button" class="btn sm" onClick={wrapCloze}>{t("srs-make-cloze")}</button><span class="muted sm">{t("srs-cloze-help")}</span></div>
        </Show>
        <div class="srs-meta-fields">
          <div class="field"><span>{t("srs-language")}</span>
            <button type="button" class="select srs-meta-pick" aria-haspopup="menu" onClick={(e) => pickMeta(e, "lang", lang() || undefined, inherited("lang"), setLang)}>
              <Languages aria-hidden="true" /><span dir="auto">{lang() || inherited("lang") || t("srs-meta-none")}</span>
            </button>
          </div>
          <div class="field"><span>{t("srs-level")}</span>
            <button type="button" class="select srs-meta-pick" aria-haspopup="menu" onClick={(e) => pickMeta(e, "level", level() || undefined, inherited("level"), setLevel)}>
              <Gauge aria-hidden="true" /><span dir="auto">{level() || inherited("level") || t("srs-meta-none")}</span>
            </button>
          </div>
        </div>
        <Show when={!card()}>
          <label class="field"><span>{t("srs-save-in")}</span>
            <select class="select" value={note()} onChange={(e) => setNote(e.currentTarget.value)}>
              <For each={notes()}>{(n) => <option value={n}>{shortPath(n.replace(/\.md$/i, ""))}</option>}</For>
            </select>
          </label>
        </Show>
        <div class="row">
          <span class="tb-fill" />
          <Show when={!card()}><button type="button" class="btn" onClick={() => void save(true)}>{t("srs-save-add-another")}</button></Show>
          <button type="submit" class="btn primary">{t("action-save")}</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- Study ----------

interface Tally { 1: number; 2: number; 3: number; 4: number; ms: number; right: number; wrong: number }

function buildPractice(deck: string | null, mode: Mode): Flashcard[] {
  const base = mode === "review" ? buildQueue(deck) : [...cardsInDeck(deck)].filter((c) => !stateOf(c)?.suspended).sort(() => Math.random() - 0.5);
  const list = mode === "quiz" || mode === "reverse" ? base.filter((c) => !c.id.startsWith("listen-") && !c.occlusion && c.answer.trim()) : base;
  const lim = srs.state.sessionLimit;
  return lim > 0 ? list.slice(0, lim) : list;
}

function Study(props: { deck: string | null; mode: Mode; onExit: () => void; onAgain: (m: Mode) => void }) {
  const [queue, setQueue] = createSignal<Flashcard[]>(buildPractice(props.deck, props.mode));
  const total = queue().length;
  const [shown, setShown] = createSignal(false);
  const [typed, setTyped] = createSignal("");
  const [hint, setHint] = createSignal(false);
  const [picked, setPicked] = createSignal<number | null>(null);
  const [tally, setTally] = createSignal<Tally>({ 1: 0, 2: 0, 3: 0, 4: 0, ms: 0, right: 0, wrong: 0 });
  const [undo, setUndo] = createSignal<{ u: ReviewUndo | null; card: Flashcard; queue: Flashcard[]; tally: Tally } | null>(null);
  let started = performance.now();
  const card = () => queue()[0];
  const scheduled = props.mode === "review";
  const flip = props.mode === "reverse";
  const preview = createMemo(() => {
    const c = card();
    if (!c || !scheduled) return null;
    const preset = presetOfCard(c, props.deck);
    const st = stateOf(c);
    const noteEase = preset.algorithm === "osr" && (!st || !st.reps) ? noteEaseFor(c, preset.baseEase ?? 250) : null;
    return previewRatingIntervals(st, c.id, preset, Date.now(), srs.state.states, { noteEase });
  });
  // The rating buttons can wait a moment after the answer shows (against rating by reflex).
  const [ready, setReady] = createSignal(true);
  let readyTimer: ReturnType<typeof setTimeout> | undefined;
  createEffect(on(shown, (v) => {
    clearTimeout(readyTimer);
    const delay = srs.state.buttonDelayMs ?? 0;
    if (v && delay > 0) { setReady(false); readyTimer = setTimeout(() => setReady(true), delay); } else setReady(true);
  }));
  onCleanup(() => clearTimeout(readyTimer));
  const ratingLabel = (r: SRSRating) => srs.state.ratingLabels?.[r] || t(`srs-rating-${r}`);
  const diff = createMemo(() => (shown() && srs.state.typeAnswers && typed() ? diffTypedAnswer(typed(), (flip ? card()?.question : card()?.answer) ?? "", { ignoreCase: true, ignorePunctuation: true, ignoreDiacritics: false }) : null));
  const done = () => tally()[1] + tally()[2] + tally()[3] + tally()[4] + tally().right + tally().wrong;
  // The companion cheers at the end of a session, or notes that nothing is due.
  createEffect(on(() => !card(), (empty) => { if (empty) petEvent(done() ? "cards-done" : "cards-none"); }));
  const options = createMemo(() => {
    const c = card();
    if (!c || props.mode !== "quiz") return [];
    const pool = [...new Set(cardsInDeck(props.deck).concat(allCards()).filter((x) => x.id !== c.id && x.answer.trim() && plain(x.answer) !== plain(c.answer)).map((x) => x.answer))];
    const wrong = pool.sort(() => Math.random() - 0.5).slice(0, 3);
    return [c.answer, ...wrong].sort(() => Math.random() - 0.5);
  });

  const showCard = () => { if (srs.state.readAloud && card()) speak(flip ? card()!.answer : card()!.question, card()); };
  onMount(showCard);
  const reveal = () => { setShown(true); announce(card()?.answer ?? ""); };
  const advance = (requeue: boolean, at = 3) => {
    const c = card()!;
    setQueue((q) => { const rest = q.slice(1); if (requeue) rest.splice(Math.min(at, rest.length), 0, c); return rest; });
    setShown(false); setTyped(""); setHint(false); setPicked(null);
    started = performance.now();
    queueMicrotask(showCard);
  };
  const rate = (r: SRSRating) => {
    const c = card();
    if (!c || !shown()) return;
    const ms = performance.now() - started;
    const before = { queue: queue(), tally: tally() };
    const u = props.mode === "quiz" ? null : review(c, r, ms, !scheduled, props.deck);
    setUndo({ u, card: c, ...before });
    window.dispatchEvent(new CustomEvent("nosidian:activity", { detail: "review-card" }));
    setTally((x) => ({ ...x, [r]: x[r] + 1, ms: x.ms + ms }));
    if (r === 4) petEvent("cards-easy");
    else if (r <= 2) petEvent("cards-hard");
    // A card still being learned (due again within the day) comes back later in this session.
    const st = scheduled ? stateOf(c) : undefined;
    const learning = !!st && st.dueAt < startOfStudyDay() + 86_400_000 && r > 1;
    advance(r === 1 || learning, r === 1 ? 3 : 6);
  };
  /** Leave the card (and its siblings) for another session, without rating it. */
  const skip = () => {
    const c = card();
    if (!c) return;
    setQueue((q) => q.slice(1).filter((x) => x.siblingKey !== c.siblingKey));
    setShown(false); setTyped(""); setHint(false); setPicked(null);
    started = performance.now();
    queueMicrotask(showCard);
  };
  const pick = (i: number) => {
    if (picked() !== null) return;
    const c = card()!;
    const ok = options()[i] === c.answer;
    setPicked(i);
    setShown(true);
    const ms = performance.now() - started;
    setUndo({ u: null, card: c, queue: queue(), tally: tally() });
    setTally((x) => ({ ...x, right: x.right + (ok ? 1 : 0), wrong: x.wrong + (ok ? 0 : 1), ms: x.ms + ms }));
    window.dispatchEvent(new CustomEvent("nosidian:activity", { detail: "review-card" }));
  };
  const doUndo = () => {
    const u = undo();
    if (!u) return;
    if (u.u) undoReview(u.u);
    setQueue(u.queue); setTally(u.tally); setUndo(null);
    setShown(false); setTyped(""); setPicked(null);
    toast(t("srs-undone"));
  };
  const key = (e: KeyboardEvent) => {
    // A menu or the card editor is on top: its own keys, not the review's.
    if ((e.target as HTMLElement).closest?.(".vs-listen") || document.querySelector(".context-menu, .modal-scrim, dialog.vstudy")) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !(e.target as HTMLElement).matches("input, textarea")) { e.preventDefault(); doUndo(); return; }
    if ((e.target as HTMLElement).matches("input, textarea")) { if (e.key === "Enter" && !shown()) { e.preventDefault(); reveal(); } return; }
    if (props.mode === "quiz") {
      if (picked() === null && ["1", "2", "3", "4"].includes(e.key)) { e.preventDefault(); pick(Number(e.key) - 1); }
      else if (picked() !== null && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); advance(false); }
    } else if ((e.key === " " || e.key === "Enter") && !shown()) { e.preventDefault(); reveal(); }
    else if (shown() && ready() && ["1", "2", "3", "4"].includes(e.key)) { e.preventDefault(); rate(Number(e.key) as SRSRating); }
    else if (e.key.toLowerCase() === "s" && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); skip(); }
    if (e.key === "Escape") props.onExit();
  };
  onMount(() => window.addEventListener("keydown", key));
  onCleanup(() => { window.removeEventListener("keydown", key); if ("speechSynthesis" in window) speechSynthesis.cancel(); });

  const accuracy = () => {
    const x = tally();
    const n = x[1] + x[2] + x[3] + x[4] + x.right + x.wrong;
    return n ? Math.round(((x[3] + x[4] + x.right) / n) * 100) : 0;
  };
  const modeLabel = () => t(`srs-mode-${props.mode}` as MessageKey);

  // Everything that is not the card, the reveal button or the ratings lives in one menu.
  const actions = (e: MouseEvent, c: Flashcard) => openMenu(e, [
    { label: t("srs-undo"), icon: <Undo2 />, disabled: !undo(), run: doUndo },
    { label: t("srs-read-aloud"), icon: <Volume2 />, run: () => speak(shown() ? (flip ? c.question : c.answer) : (flip ? c.answer : c.question), c) },
    { label: t("srs-edit-card"), icon: <Pencil />, run: () => openCardEditor(c) },
    { label: t("srs-open-source"), icon: <FileText />, run: () => { props.onExit(); openNote(c.sourcePath); revealLine(c.sourcePath, Math.max(0, c.lineNumber - 1)); } },
    { label: t("srs-skip"), icon: <SkipForward />, sep: true, run: skip },
    { label: t("srs-bury"), icon: <EyeOff />, run: () => { setCardFlag(c, "buried", true); advance(false); } },
    { label: t("srs-suspend"), icon: <Pause />, run: () => { setCardFlag(c, "suspended", true); advance(false); } },
    ...(scheduled ? [{ label: t("srs-reset-progress"), icon: <RotateCcw />, run: () => { resetCard(c); advance(true, queue().length); } }] : []),
    { label: t("srs-edit-later"), icon: <Tag />, run: () => void markEditLater(c).then((ok) => { if (ok) toast(t("srs-edit-later-done", { tag: srs.state.editLaterTag || "edit-later" })); }) },
    { label: t("srs-delete-card"), icon: <Trash2 />, sep: true, run: () => void askConfirm(t("srs-delete-card"), t("srs-delete-card-body"), t("srs-delete-card")).then(async (ok) => {
      if (!ok) return;
      if (await deleteCard(c)) { setQueue((q) => q.slice(1).filter((x) => x.siblingKey !== c.siblingKey)); setShown(false); toast(t("srs-card-deleted")); }
      else toast(t("srs-card-edit-source"), true);
    }) },
  ]);

  // A focused, full-screen review (like zen mode): a thin top line with close,
  // progress and one menu; the card in the middle; the reveal button or the
  // four ratings with their intervals at the bottom, always in thumb reach.
  // The card flips in place, so the answer never pushes the page down.
  const focusMode = () => srs.state.focusReview !== false;
  const view = () => (
    <div
      class="study"
      classList={{ "focus-study": srs.state.focusReview !== false }}
      role={srs.state.focusReview !== false ? "dialog" : "region"}
      aria-modal={srs.state.focusReview !== false ? "true" : undefined}
      aria-label={`${deckLabel(props.deck)}, ${modeLabel()}`}
    >
      <header class="study-head">
        <button class="icon-btn ghost" data-back title={t("srs-end-session")} aria-label={t("srs-end-session")} onClick={props.onExit}><X /></button>
        <div class="study-progress" role="progressbar" aria-valuemin="0" aria-valuemax={total} aria-valuenow={done()} aria-label={t("srs-progress", { done: done(), left: queue().length })}>
          <span style={{ width: `${total ? Math.min(100, (done() / Math.max(total, done() + queue().length)) * 100) : 0}%` }} />
        </div>
        <span class="study-left" aria-hidden="true">{num(queue().length)}</span>
        <Show when={card()} fallback={<span class="study-head-pad" />}>
          <button class="icon-btn ghost" title={t("more-actions")} aria-label={t("more-actions")} onClick={(e) => actions(e, card()!)}><Ellipsis /></button>
        </Show>
      </header>
      <Show when={card()} keyed fallback={
        <div class="study-stage">
          <div class="study-summary">
            <CircleCheck class="study-summary-icon" aria-hidden="true" />
            <h2>{done() ? t("srs-session-done") : t("srs-all-studied-today")}</h2>
            <Show when={done()}>
              <dl class="w-stats">
                <div><dt>{t("srs-sum-cards")}</dt><dd>{num(done())}</dd></div>
                <div><dt>{t("srs-sum-accuracy")}</dt><dd>{num(accuracy())}%</dd></div>
                <div><dt>{t("srs-sum-time")}</dt><dd>{num(Math.max(1, Math.round(tally().ms / 60000)))} {t("focus-min")}</dd></div>
                <div><dt>{t("srs-sum-again")}</dt><dd>{num(tally()[1] + tally().wrong)}</dd></div>
              </dl>
            </Show>
            <div class="row wrap center">
              <button class="btn primary" onClick={props.onExit}>{t("srs-back-to-decks")}</button>
              <Show when={cardsInDeck(props.deck).length}>
                <button class="btn" onClick={() => props.onAgain("quiz")}><ListChecks />{t("srs-mode-quiz")}</button>
                <button class="btn" onClick={() => props.onAgain("cram")}><Zap />{t("srs-mode-cram")}</button>
              </Show>
            </div>
          </div>
        </div>
      }>
        {(c) => (
          <>
            <div class="study-stage">
              <Switch>
                <Match when={videoData.clips.find(x=>x.card===c.id)} keyed>{clip=><ListenCard clip={clip} shown={shown()} skip={skip}/>}</Match>
                <Match when={props.mode === "quiz"}>
                  <div class="study-flip" aria-live="polite">
                    <div class="study-face front"><div class="study-face-scroll"><CardFace card={c} side="q" flip={flip} /></div></div>
                  </div>
                  <div class="quiz-options" role="group" aria-label={t("srs-pick-answer")}>
                    <For each={options()}>
                      {(o, i) => {
                        const correct = () => picked() !== null && o === c.answer;
                        const wrongPick = () => picked() === i() && o !== c.answer;
                        return (
                          <button class="quiz-option" classList={{ correct: correct(), wrong: wrongPick() }} disabled={picked() !== null} onClick={() => pick(i())}>
                            <kbd>{num(i() + 1)}</kbd>
                            <span class="markdown-body" dir="auto" innerHTML={renderMarkdown(o)} />
                            <Show when={correct()}><CircleCheck aria-hidden="true" /></Show>
                            <Show when={wrongPick()}><CircleX aria-hidden="true" /></Show>
                          </button>
                        );
                      }}
                    </For>
                  </div>
                </Match>
                <Match when={true}>
                  <div
                    class="study-flip"
                    classList={{ flipped: shown() }}
                    aria-live="polite"
                    onClick={(e) => { if (!shown() && !(e.target as HTMLElement).closest("button, input, a")) reveal(); }}
                  >
                    <div class="study-face front" aria-hidden={shown()}>
                      <div class="study-face-scroll">
                        <Show when={srs.state.showContext && c.context}><p class="study-context muted sm" dir="auto">{c.context}</p></Show>
                        <CardFace card={c} side="q" flip={flip} />
                        <Show when={c.hint && !shown()}>
                          <Show when={hint()} fallback={<button class="study-hint-btn" onClick={() => setHint(true)}>{t("srs-hint")}</button>}>
                            <p class="hint" dir="auto">{c.hint}</p>
                          </Show>
                        </Show>
                      </div>
                      <Show when={srs.state.typeAnswers && !c.occlusion}>
                        <input class="input study-type" dir="auto" placeholder={t("srs-type-answer")} aria-label={t("srs-type-answer")} value={typed()} disabled={shown()} onInput={(e) => setTyped(e.currentTarget.value)} />
                      </Show>
                    </div>
                    <div class="study-face back" aria-hidden={!shown()}>
                      <div class="study-face-scroll">
                        <Show when={shown()}>
                          <div class="study-q-mini"><CardFace card={c} side="q" flip={flip} /></div>
                          <Show when={diff()}>
                            <p class="typed-diff" aria-label={t("srs-accuracy", { pct: Math.round(diff()!.accuracy) })}>
                              <For each={diff()!.segments}>{(s) => <span class={`seg-${s.status}`}>{s.text}</span>}</For>
                              <span class="muted"> · {Math.round(diff()!.accuracy)}%</span>
                            </p>
                          </Show>
                          <CardFace card={c} side="a" flip={flip} />
                        </Show>
                      </div>
                    </div>
                  </div>
                </Match>
              </Switch>
            </div>
            <footer class="study-dock">
              <Switch>
                <Match when={props.mode === "quiz"}>
                  <Show when={picked() !== null} fallback={<span class="study-dock-pad" />}>
                    <button class="btn primary block study-main" onClick={() => advance(false)}>{t("srs-next-card")}</button>
                  </Show>
                </Match>
                <Match when={!shown()}>
                  <button class="btn primary block study-main" onClick={reveal}>{t("srs-show-answer")}<kbd>Space</kbd></button>
                </Match>
                <Match when={true}>
                  <div class="ratings" role="group" aria-label={t("srs-rate")}>
                    <For each={RATINGS}>
                      {(r) => (
                        <button class={`btn rate-${r}`} disabled={!ready()} onClick={() => rate(r)} aria-keyshortcuts={String(r)}>
                          <small>{scheduled ? preview()?.[r] : num(r)}</small>
                          <span>{ratingLabel(r)}</span>
                        </button>
                      )}
                    </For>
                  </div>
                </Match>
              </Switch>
            </footer>
          </>
        )}
      </Show>
    </div>
  );
  // Full screen is drawn on top of the whole app (outside panels that would
  // otherwise clip a fixed layer), so the bottom bar and tabs are hidden too.
  return <Show when={focusMode()} fallback={view()}><Portal>{view()}</Portal></Show>;
}

// ---------- Browse ----------

type Filter = "all" | CardStage | "due" | "leech";
const FILTERS: Filter[] = ["all", "due", "new", "learning", "young", "mature", "suspended", "leech"];

function Browse() {
  const [q, setQ] = createSignal("");
  const [filter, setFilter] = createSignal<Filter>("all");
  const [deck, setDeck] = createSignal<string>("");
  const list = createMemo(() => {
    const s = q().trim().toLowerCase();
    const now = Date.now();
    const f = filter();
    return cardsInDeck(deck() || null)
      .filter((c) => !s || c.question.toLowerCase().includes(s) || c.answer.toLowerCase().includes(s) || c.sourcePath.toLowerCase().includes(s))
      .filter((c) => f === "all" || (f === "due" ? (stateOf(c)?.reps ?? 0) > 0 && !stateOf(c)?.suspended && stateOf(c)!.dueAt <= now : f === "leech" ? isLeech(c) : stageOf(c) === f))
      .slice(0, 500);
  });
  const dueText = (c: Flashcard) => {
    const st = stateOf(c);
    if (st?.suspended) return t("srs-suspended");
    if (!st?.reps) return t("srs-new");
    return new Date(st.dueAt).toLocaleDateString(locale(), { month: "short", day: "numeric" });
  };
  return (
    <div class="stack">
      <CardFilters />
      <div class="browse-bar">
        <input class="input" type="search" placeholder={t("srs-search")} aria-label={t("srs-search")} value={q()} onInput={(e) => setQ(e.currentTarget.value)} />
        <select class="select" aria-label={t("srs-deck")} value={deck()} onChange={(e) => setDeck(e.currentTarget.value)}>
          <option value="">{t("srs-all-cards")}</option>
          <For each={decks()}>{(d) => <option value={d}>{deckLabel(d)}</option>}</For>
        </select>
      </div>
      <div class="chip-row" role="radiogroup" aria-label={t("srs-filter")}>
        <For each={FILTERS}>{(f) => <button class="chip" role="radio" aria-checked={filter() === f} onClick={() => setFilter(f)}>{t(`srs-filter-${f}` as MessageKey)}</button>}</For>
      </div>
      <p class="muted sm">{t("srs-browse-count", { count: list().length })}</p>
      <ul class="card-list">
        <For each={list()}>
          {(c) => {
            const st = () => stateOf(c);
            return (
              <li class="card-row" classList={{ muted: !!st()?.suspended }} onContextMenu={(e) => { e.preventDefault(); openMenu(e, [
                { label: t("srs-edit-card"), icon: <Pencil />, run: () => openCardEditor(c) },
                { label: t("srs-open-source"), icon: <FileText />, run: () => { openNote(c.sourcePath); revealLine(c.sourcePath, Math.max(0, c.lineNumber - 1)); } },
                { label: st()?.suspended ? t("srs-unsuspend") : t("srs-suspend"), icon: <Pause />, run: () => setCardFlag(c, "suspended", !st()?.suspended) },
                { label: t("srs-reset"), icon: <RotateCcw />, run: () => resetCard(c) },
                { label: t("srs-set-language"), icon: <Languages />, sep: true, run: () => pickMeta(e, "lang", srs.state.cardLangs?.[c.id], srs.state.cardLangs?.[c.id] ? undefined : cardLang(c), (v) => setMeta("cardLangs", c.id, v)) },
                { label: t("srs-set-level"), icon: <Gauge />, run: () => pickMeta(e, "level", srs.state.cardLevels?.[c.id], srs.state.cardLevels?.[c.id] ? undefined : cardLevel(c), (v) => setMeta("cardLevels", c.id, v)) },
              ]); }}>
                <span class={`stage-dot st-${stageOf(c)}`} title={t(`srs-filter-${stageOf(c)}` as MessageKey)} aria-hidden="true" />
                <div class="card-row-text">
                  <span class="card-row-q" dir="auto">{plain(c.question).slice(0, 140)}</span>
                  <span class="card-row-a" dir="auto">{plain(c.answer).slice(0, 140)}</span>
                </div>
                <MetaBadges lang={cardLang(c)} level={cardLevel(c)} />
                <span class="card-row-meta" title={st()?.reps ? t("srs-card-stats", { reps: st()!.reps, lapses: st()!.lapses }) : undefined}>{dueText(c)}</span>
                <button class="icon-btn sm" title={t("srs-edit-card")} aria-label={t("srs-edit-card")} onClick={() => openCardEditor(c)}><Pencil /></button>
                <button class="icon-btn sm" aria-pressed={!!st()?.suspended} title={st()?.suspended ? t("srs-unsuspend") : t("srs-suspend")} aria-label={t("srs-suspend")} onClick={() => setCardFlag(c, "suspended", !st()?.suspended)}><Pause /></button>
              </li>
            );
          }}
        </For>
      </ul>
    </div>
  );
}

// ---------- Statistics ----------

function Stats() {
  const heat = createMemo(() => computeContributionHeatmap(srs.state.logs.map((l) => ({ ...l })), 140));
  const streak = createMemo(() => computeStreakWithFreeze(srs.state.logs.map((l) => ({ ...l })), { ...srs.state.freeze, restWeekdays: [...srs.state.freeze.restWeekdays] }));
  const retention = createMemo(() => computeTrueRetention(srs.state.logs.map((l) => ({ ...l }))));
  const forecast = createMemo(() => computeWorkloadForecast(allCards(), JSON.parse(JSON.stringify(srs.state.states)), 30));
  const peak = () => Math.max(1, ...forecast().map((f) => f.count));
  const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return srs.state.logs.filter((l) => l.timestamp >= d.getTime()).length; };
  const stages = createMemo(() => {
    const out: Record<CardStage, number> = { new: 0, learning: 0, young: 0, mature: 0, suspended: 0 };
    for (const c of allCards()) out[stageOf(c)]++;
    return out;
  });
  const recent = createMemo(() => srs.state.logs.filter((l) => l.timestamp > Date.now() - 30 * 86_400_000));
  const ratings = createMemo(() => { const r = [0, 0, 0, 0]; for (const l of recent()) r[l.rating - 1]++; return r; });
  const avgSec = () => (recent().length ? Math.round(recent().reduce((n, l) => n + l.durationMs, 0) / recent().length / 1000) : 0);
  const totalCards = () => Math.max(1, allCards().length);
  const STAGES: CardStage[] = ["new", "learning", "young", "mature", "suspended"];
  return (
    <div class="stats-grid">
      <dl class="w-stats stats-wide">
        <div><dt><Clock aria-hidden="true" />{t("srs-stat-today")}</dt><dd>{num(today())} / {num(srs.state.dailyGoal)}</dd></div>
        <div><dt><Sparkles aria-hidden="true" />{t("srs-stat-streak")}</dt><dd>{num(streak().currentStreak)}</dd></div>
        <div><dt><Repeat aria-hidden="true" />{t("srs-stat-longest")}</dt><dd>{num(streak().longestStreak)}</dd></div>
        <div><dt><CircleCheck aria-hidden="true" />{t("srs-stat-retention")}</dt><dd>{retention().total ? `${num(retention().rate)}%` : "—"}</dd></div>
        <div><dt><Clock aria-hidden="true" />{t("srs-stat-avg-time")}</dt><dd>{avgSec() ? t("srs-seconds", { n: avgSec() }) : "—"}</dd></div>
      </dl>
      <section class="card glass-soft">
        <h3 class="section-title">{t("srs-stat-stages")}</h3>
        <div class="stage-bar" role="img" aria-label={STAGES.map((s) => `${t(`srs-filter-${s}` as MessageKey)}: ${stages()[s]}`).join(", ")}>
          <For each={STAGES}>{(s) => <span class={`st-${s}`} style={{ width: `${(stages()[s] / totalCards()) * 100}%` }} />}</For>
        </div>
        <ul class="stage-legend">
          <For each={STAGES}>{(s) => <li><span class={`stage-dot st-${s}`} aria-hidden="true" />{t(`srs-filter-${s}` as MessageKey)} <strong>{num(stages()[s])}</strong></li>}</For>
        </ul>
      </section>
      <section class="card glass-soft">
        <h3 class="section-title">{t("srs-stat-answers")}</h3>
        <div class="rating-bars">
          <For each={RATINGS}>{(r) => (
            <div class={`rating-bar rate-${r}`}>
              <span>{t(`srs-rating-${r}`)}</span>
              <div class="meter"><span style={{ width: `${(ratings()[r - 1] / Math.max(1, recent().length)) * 100}%` }} /></div>
              <strong>{num(ratings()[r - 1])}</strong>
            </div>
          )}</For>
        </div>
      </section>
      <section class="card glass-soft stats-wide">
        <h3 class="section-title">{t("srs-heatmap")}</h3>
        <div class="heatmap" role="img" aria-label={t("srs-heatmap")}>
          <For each={heat()}>{(d) => <span class={`hm l${d.level}`} title={`${d.date}: ${d.count}`} />}</For>
        </div>
      </section>
      <section class="card glass-soft stats-wide">
        <h3 class="section-title">{t("srs-forecast")}</h3>
        <div class="bars" role="img" aria-label={t("srs-forecast")}>
          <For each={forecast()}>{(f) => <span class="bar" style={{ height: `${(f.count / peak()) * 100}%` }} title={`${f.label}: ${f.count}`} />}</For>
        </div>
      </section>
    </div>
  );
}

// ---------- Settings ----------

/** Folders whose notes give cards (none: the whole vault). */
function SourceFolders() {
  const [adding, setAdding] = createSignal("");
  const left = createMemo(() => tree.folders.filter((f) => !cardSources().includes(f)).sort((a, b) => a.localeCompare(b)));
  return (
    <section class="stack srs-sources">
      <h3 class="section-title">{t("srs-sources")}</h3>
      <p class="muted sm">{cardSources().length ? t("srs-sources-hint") : t("srs-sources-all")}</p>
      <Show when={cardSources().length}>
        <div class="row wrap">
          <For each={cardSources()}>
            {(f) => (
              <span class="chip srs-source">
                <Folder aria-hidden="true" /><span dir="auto">{f}</span>
                <button class="chip-x" aria-label={t("srs-sources-remove", { name: f })} title={t("srs-sources-remove", { name: f })} onClick={() => setCardSources(cardSources().filter((x) => x !== f))}><X /></button>
              </span>
            )}
          </For>
        </div>
      </Show>
      <div class="row">
        <select class="select" value={adding()} onChange={(e) => setAdding(e.currentTarget.value)} aria-label={t("srs-sources-add")}>
          <option value="">{t("srs-sources-pick")}</option>
          <For each={left()}>{(f) => <option value={f}>{shortPath(f)}</option>}</For>
        </select>
        <button class="btn sm" disabled={!adding()} onClick={() => { setCardSources([...cardSources(), adding()]); setAdding(""); }}><Plus />{t("srs-sources-add")}</button>
        <Show when={cardSources().length}><button class="btn ghost sm" onClick={() => setCardSources([])}>{t("srs-sources-clear")}</button></Show>
      </div>
    </section>
  );
}

function Settings() {
  const exportCsv = async () => { if (await backend.saveText("flashcards.csv", exportCardsToCsv(allCards()), "csv")) toast(t("export-done")); };
  const exportApkg = async () => {
    const blob = await exportCardsToApkgBlob(allCards(), "NoSidian");
    if (await backend.saveBytes("NoSidian.apkg", new Uint8Array(await blob.arrayBuffer()), "apkg")) toast(t("export-done"));
  };
  const importFile = (kind: "csv" | "apkg") => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = kind === "csv" ? ".csv,text/csv" : ".apkg,.zip";
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      try {
        if (kind === "csv") {
          const name = f.name.replace(/\.csv$/i, "");
          await createNote(name, "Flashcards", importCsvToMarkdownNote(await f.text(), name));
        } else {
          const r = await importApkgArrayBuffer(await f.arrayBuffer());
          await createNote(r.deckName, "Flashcards", r.markdown);
          toast(t("import-done", { count: r.count }));
        }
      } catch { toast(t("srs-import-failed"), true); }
    };
    input.click();
  };
  return (
    <div class="stack settings-form">
      <label class="field"><span>{t("srs-default-preset")}</span>
        <select class="select" value={srs.state.defaultPreset} onChange={(e) => { const v = e.currentTarget.value; srs.update((s) => { s.defaultPreset = v; }); }}>
          <For each={presets()}>{(p) => <option value={p.id}>{presetName(p.id)} · {t(`srs-algo-${p.algorithm}`)}</option>}</For>
        </select>
      </label>
      <Show when={decks().filter((d) => !d.startsWith("#")).length > 1}>
        <h3 class="section-title">{t("srs-deck-presets")}</h3>
        <For each={decks().filter((d) => !d.startsWith("#"))}>
          {(d) => (
            <label class="field inline"><span dir="auto">{deckLabel(d)}</span>
              <select class="select sm" value={srs.state.deckPresets[d] ?? ""} onChange={(e) => { const v = e.currentTarget.value; srs.update((s) => { if (v) s.deckPresets[d] = v; else delete s.deckPresets[d]; }); }}>
                <option value="">{t("srs-use-default")}</option>
                <For each={presets()}>{(p) => <option value={p.id}>{presetName(p.id)}</option>}</For>
              </select>
            </label>
          )}
        </For>
      </Show>
      <label class="field inline"><span>{t("srs-daily-goal")}</span><input class="input sm num" type="number" min="5" max="1000" value={srs.state.dailyGoal} onChange={(e) => { const v = Number(e.currentTarget.value) || 30; srs.update((s) => { s.dailyGoal = v; }); }} /></label>
      <label class="field inline"><span>{t("srs-session-limit")}</span>
        <select class="select sm" value={String(srs.state.sessionLimit)} onChange={(e) => { const v = Number(e.currentTarget.value); srs.update((s) => { s.sessionLimit = v; }); }}>
          <For each={[0, 10, 20, 30, 50, 100]}>{(n) => <option value={n}>{n ? num(n) : t("srs-no-limit")}</option>}</For>
        </select>
      </label>
      <SourceFolders />
      <section class="stack">
        <h3 class="section-title">{t("srs-lang-level")}</h3>
        <p class="muted sm">{t("srs-lang-level-help")}</p>
        <label class="field"><span>{t("srs-levels")}</span>
          <input class="input" dir="auto" value={(srs.state.levels ?? DEFAULT_LEVELS).join(", ")} onChange={(e) => {
            const list = [...new Set(e.currentTarget.value.split(/[,،\n]/).map((x) => x.trim()).filter(Boolean))];
            srs.update((s) => { s.levels = list.length ? list : undefined; });
          }} />
        </label>
      </section>
      <label class="field inline"><span>{t("srs-cards-note")}</span><input class="input sm" value={srs.state.cardsNote} onChange={(e) => { const v = e.currentTarget.value.trim() || "Flashcards.md"; srs.update((s) => { s.cardsNote = v.endsWith(".md") ? v : `${v}.md`; }); }} /></label>
      <Toggle label={t("srs-focus-review")} checked={srs.state.focusReview !== false} onChange={(v) => srs.update((s) => { s.focusReview = v; })} />
      <Toggle label={t("srs-type-answers")} checked={srs.state.typeAnswers} onChange={(v) => srs.update((s) => { s.typeAnswers = v; })} />
      <Toggle label={t("srs-read-aloud-auto")} checked={srs.state.readAloud} onChange={(v) => srs.update((s) => { s.readAloud = v; })} />
      <h3 class="section-title">{t("srs-extract")}</h3>
      <Toggle label={t("srs-extract-headers")} checked={srs.state.extraction.headers} onChange={(v) => srs.update((s) => { s.extraction.headers = v; })} />
      <Toggle label={t("srs-extract-bullets")} checked={srs.state.extraction.bullets} onChange={(v) => srs.update((s) => { s.extraction.bullets = v; })} />
      <Toggle label={t("srs-extract-tables")} checked={srs.state.extraction.tables} onChange={(v) => srs.update((s) => { s.extraction.tables = v; })} />
      <Toggle label={t("srs-extract-highlights")} checked={!!srs.state.extraction.highlights} onChange={(v) => srs.update((s) => { s.extraction.highlights = v; })} />
      <p class="muted sm">{t("srs-syntax-help")}</p>
      <SrsSettingsExtra />
      <h3 class="section-title">{t("srs-import-export")}</h3>
      <div class="row wrap">
        <button class="btn sm" onClick={() => void exportCsv()}><Download />CSV</button>
        <button class="btn sm" onClick={() => void exportApkg()}><Download />Anki (.apkg)</button>
        <button class="btn sm" onClick={() => importFile("csv")}><Upload />{t("srs-import-csv")}</button>
        <button class="btn sm" onClick={() => importFile("apkg")}><Upload />{t("srs-import-apkg")}</button>
      </div>
    </div>
  );
}

// ---------- Page ----------

export default function Flashcards() {
  const [tab, setTab] = createSignal<Tab>("decks");
  const [deck, setDeck] = createSignal<string | null>(null);
  const [mode, setMode] = createSignal<Mode>("review");
  const [session, setSession] = createSignal(0);
  onMount(async () => {
    await loadAllNotes();
    const p = pendingStudy();
    if (p !== undefined) { study(p.deck, p.mode); clearPendingStudy(); }
  });
  // Other panels (the note review box, commands) can open a tab or a study session here.
  createEffect(on(pendingTab, (name) => { if (name) { setTab(name as Tab); clearPendingTab(); } }));
  createEffect(on(pendingStudy, (p) => { if (p !== undefined && allCards().length) { study(p.deck, p.mode); clearPendingStudy(); } }, { defer: true }));
  const deckRows = createMemo(deckTree);
  // A deck shows when every folder above it is open.
  const visibleDecks = createMemo(() => deckRows().filter((r) => {
    const body = r.tag ? r.key.slice(1) : r.key;
    const parts = body.split("/");
    for (let i = 1; i < parts.length; i++) if (!deckOpen().has((r.tag ? "#" : "") + parts.slice(0, i).join("/"))) return false;
    return true;
  }));
  // Pinned decks sit above the tree, in the order they were pinned or dragged.
  const pinnedRows = createMemo(() => {
    const rows = new Map(deckRows().map((r) => [r.key, r]));
    return pinnedDecks().filter((k) => rows.has(k)).map((k) => ({ ...rows.get(k)!, depth: 0 }));
  });
  const [drag, setDrag] = createSignal<{ key: string; pinned: boolean } | null>(null);
  const [dropAt, setDropAt] = createSignal<{ key: string; after: boolean } | null>(null);
  /** Decks this row can be moved among: the pins, or decks under the same parent. */
  const peers = (key: string, pinned: boolean) => (pinned ? pinnedDecks().filter((k) => deckRows().some((r) => r.key === k)) : siblingsOf(deckRows(), key));
  const place = (key: string, pinned: boolean, index: number) => {
    const list = peers(key, pinned);
    if (pinned) { const rest = list.filter((k) => k !== key); rest.splice(Math.max(0, Math.min(index, rest.length)), 0, key); setPinned([...rest, ...pinnedDecks().filter((k) => !list.includes(k))]); }
    else setDeckOrder(moveDeck(deckOrder(), list, key, index));
  };
  const shift = (key: string, pinned: boolean, by: number) => {
    const i = peers(key, pinned).indexOf(key);
    if (i >= 0) place(key, pinned, i + by);
  };
  const DeckLine = (p: { row: DeckRow | null; pinned?: boolean }) => {
    const row = p.row;
    const d = row?.key ?? null;
    const c = createMemo(() => countDeck(d));
    const open = () => !!row && deckOpen().has(row.key);
    const tree = !p.pinned && !!row?.hasChildren;
    const toggle = () => { if (!row || !tree) return; setDeckOpen((x) => { const n = new Set(x); if (n.has(row.key)) n.delete(row.key); else n.add(row.key); return n; }); };
    const lang = () => (d ? srs.state.deckLangs?.[d] : undefined);
    const level = () => (d ? srs.state.deckLevels?.[d] : undefined);
    const pos = () => (row ? peers(row.key, !!p.pinned) : []);
    const more = (e: MouseEvent) => openMenu(e, [
      { label: t("srs-mode-cram"), icon: <Zap />, disabled: !cardsInDeck(d).length, run: () => study(d, "cram") },
      { label: t("srs-mode-reverse"), icon: <Repeat />, disabled: !cardsInDeck(d).length, run: () => study(d, "reverse") },
      { label: t("srs-mode-quiz"), icon: <ListChecks />, disabled: !cardsInDeck(d).length, run: () => study(d, "quiz") },
      ...(row ? [
        { label: pinnedDecks().includes(row.key) ? t("srs-unpin") : t("srs-pin"), icon: pinnedDecks().includes(row.key) ? <PinOff /> : <Pin />, sep: true, run: () => togglePin(row.key) },
        { label: t("srs-move-up"), icon: <ArrowUp />, disabled: pos().indexOf(row.key) <= 0, run: () => shift(row.key, !!p.pinned, -1) },
        { label: t("srs-move-down"), icon: <ArrowDown />, disabled: pos().indexOf(row.key) >= pos().length - 1, run: () => shift(row.key, !!p.pinned, 1) },
        { label: t("srs-deck-language"), icon: <Languages />, sep: true, run: () => pickMeta(e, "lang", lang(), undefined, (v) => setMeta("deckLangs", row.key, v)) },
        { label: t("srs-deck-level"), icon: <Gauge />, run: () => pickMeta(e, "level", level(), undefined, (v) => setMeta("deckLevels", row.key, v)) },
      ] : []),
    ]);
    // Drag a deck onto another deck at the same level (or another pin) to put it there.
    const canDrop = () => { const g = drag(); return !!row && !!g && g.key !== row.key && g.pinned === !!p.pinned && pos().includes(g.key); };
    return (
      <div class="deck-row" role="treeitem" aria-level={(row?.depth ?? -1) + 2} aria-expanded={tree ? open() : undefined}
        classList={{ all: !row, tag: !!row?.tag, pinned: !!p.pinned, dragging: !!row && drag()?.key === row.key && drag()?.pinned === !!p.pinned, "drop-before": !!row && dropAt()?.key === row.key && !dropAt()!.after, "drop-after": !!row && dropAt()?.key === row.key && dropAt()!.after }}
        style={{ "--depth": row?.depth ?? 0 }}
        draggable={!!row}
        onDragStart={(e) => { if (!row) return; setDrag({ key: row.key, pinned: !!p.pinned }); e.dataTransfer?.setData("text/x-nosidian-deck", row.key); if (e.dataTransfer) e.dataTransfer.effectAllowed = "move"; }}
        onDragOver={(e) => { if (!canDrop()) return; e.preventDefault(); const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setDropAt({ key: row!.key, after: e.clientY > r.top + r.height / 2 }); }}
        onDragLeave={() => { if (dropAt()?.key === row?.key) setDropAt(null); }}
        onDrop={(e) => {
          const g = drag(); const at = dropAt();
          if (!g || !at || !canDrop()) return;
          e.preventDefault();
          const list = pos().filter((k) => k !== g.key);
          place(g.key, g.pinned, list.indexOf(at.key) + (at.after ? 1 : 0));
          setDrag(null); setDropAt(null);
        }}
        onDragEnd={() => { setDrag(null); setDropAt(null); }}
        onContextMenu={(e) => { e.preventDefault(); more(e); }}>
        <button class="deck-caret" tabIndex={-1} aria-label={row?.name} aria-expanded={tree ? open() : undefined} aria-hidden={!tree} disabled={!tree} onClick={toggle}>
          <Show when={tree}>{open() ? <ChevronDown /> : <ChevronRight class="flip-rtl" />}</Show>
        </button>
        <button class="deck-name" onClick={() => (tree ? toggle() : c().total > c().suspended && study(d))} title={row?.key ?? t("srs-all-cards")}>
          {!row ? <Library aria-hidden="true" /> : p.pinned ? <Pin aria-hidden="true" /> : row.tag ? <Hash aria-hidden="true" /> : row.hasChildren ? (open() ? <FolderOpen aria-hidden="true" /> : <Folder aria-hidden="true" />) : <Layers aria-hidden="true" />}
          <span dir="auto">{row ? (row.key === "Root" ? t("srs-root-deck") : row.name.replace(/\.md$/i, "")) : t("srs-all-cards")}</span>
        </button>
        <div class="deck-details">
          <MetaBadges lang={lang()} level={level()} />
          <span class="deck-counts">
            <span class="dc due" title={t("srs-filter-due")}><Clock aria-hidden="true" />{num(c().due)}</span>
            <span class="dc fresh" title={t("srs-filter-new")}><Sparkles aria-hidden="true" />{num(c().fresh)}</span>
            <span class="dc total" title={t("srs-total")}><Layers aria-hidden="true" />{num(c().total)}</span>
          </span>
        </div>
        <button class="btn sm primary deck-study" aria-label={t("srs-study")} disabled={c().total <= c().suspended} onClick={() => study(d)}><Play /><span class="deck-study-label">{t("srs-study")}</span></button>
        <button class="icon-btn sm" title={t("more-actions")} aria-label={t("more-actions")} onClick={more}><Ellipsis /></button>
      </div>
    );
  };
  const study = (d: string | null, m: Mode = "review") => { setDeck(d); setMode(m); setSession((n) => n + 1); setTab("study"); };
  const TABS: { id: Tab; icon: typeof Brain }[] = [
    { id: "decks", icon: LayoutGrid }, { id: "study", icon: GraduationCap }, { id: "notes", icon: NotebookText }, { id: "mark", icon: Highlighter }, { id: "browse", icon: List }, { id: "stats", icon: BarChart3 }, { id: "settings", icon: Settings2 },
  ];
  const reviewedToday = createMemo(() => { const from = startOfStudyDay(); return srs.state.logs.filter((l) => l.timestamp >= from && !l.cram).length; });
  return (
    <div class="flashcards page">
      <header class="page-head">
        <h1>{t("view-flashcards")}</h1>
        <Show when={languageEnabled()}><button class="btn sm" onClick={()=>void switchView("language")}><ListenIcon/>{t("view-language")}</button></Show>
        <div class="segmented" role="tablist">
          <For each={TABS}>{(x) => <button role="tab" aria-selected={tab() === x.id} title={t(`srs-tab-${x.id}`)} onClick={() => setTab(x.id)}><x.icon aria-hidden="true" /><span class="seg-label">{t(`srs-tab-${x.id}`)}</span></button>}</For>
        </div>
        <button class="btn primary" onClick={() => openCardEditor()}><Plus />{t("srs-new-card")}</button>
      </header>
      <Switch>
        <Match when={tab() === "decks"}>
          <Show when={allCards().length} fallback={<div class="empty-state"><ObsidianBanner /><Brain /><p>{t("srs-no-cards")}</p><p class="muted">{t("srs-syntax-help")}</p><button class="btn primary" onClick={() => openCardEditor()}><Plus />{t("srs-new-card")}</button></div>}>
            <ObsidianBanner />
            <div class="goal-strip">
              <Clock aria-hidden="true" />
              <span>{t("srs-goal-today", { done: reviewedToday(), goal: srs.state.dailyGoal })}</span>
              <div class="meter"><span style={{ width: `${Math.min(100, (reviewedToday() / Math.max(1, srs.state.dailyGoal)) * 100)}%` }} /></div>
            </div>
            <CardFilters />
            <div class="deck-tree" role="tree" aria-label={t("srs-deck")}>
              <DeckLine row={null} />
              <Show when={pinnedRows().length}>
                <div class="deck-group-label" role="presentation"><Pin aria-hidden="true" />{t("srs-pinned")}</div>
                <For each={pinnedRows()}>{(row) => <DeckLine row={row} pinned />}</For>
                <div class="deck-group-label" role="presentation"><Layers aria-hidden="true" />{t("srs-all-decks")}</div>
              </Show>
              <For each={visibleDecks()}>{(row) => <DeckLine row={row} />}</For>
            </div>
          </Show>
        </Match>
        <Match when={tab() === "study"}>
          <Show when={session()} keyed>
            {(_s) => <Study deck={deck()} mode={mode()} onExit={() => setTab("decks")} onAgain={(m) => study(deck(), m)} />}
          </Show>
          <Show when={!session()}>
            <div class="empty-state"><GraduationCap /><p>{t("srs-pick-deck")}</p><button class="btn primary" onClick={() => study(null)}><Play />{t("srs-study-all")}</button></div>
          </Show>
        </Match>
        <Match when={tab() === "notes"}><NoteReviewTab /></Match>
        <Match when={tab() === "mark"}><FindMark /></Match>
        <Match when={tab() === "browse"}><Browse /></Match>
        <Match when={tab() === "stats"}><Stats /></Match>
        <Match when={tab() === "settings"}><Settings /></Match>
      </Switch>
      <Show when={editor()} keyed>{(_e) => <CardEditor />}</Show>
    </div>
  );
}
