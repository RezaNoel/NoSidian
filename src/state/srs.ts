import {cardsEnabled,videoCards} from "./videoStudy";
// Spaced repetition: cards come from note text (see core/flashcards.ts for the
// syntax), review state lives in `.nosidian/srs.json` so notes stay clean.
import { createEffect, createMemo, createRoot, on } from "solid-js";
import { extractFlashcardsAdvanced, sentenceAround, updateCardLineInNote } from "../core/flashcards";
import { BUILTIN_PRESETS, DEFAULT_DECK_PRESET, getEndOfDayTs, isCardDue, isCardLockedByDependency, scheduleCardReview, setDayStartHour, srFromState, startOfStudyDay, stateFromSr } from "../core/srs";
import { DEFAULT_OSR_SYNTAX, formatSrComment, noteCardEase, withSrComment, type OsrSyntax } from "../core/osr";
import { adoptionPlan } from "../core/srsAdopt";
import type { DeckPreset, ExtractionOptions, Flashcard, Note, FlashcardReviewLog, SRSCardState, SRSRating, StreakFreezeConfig } from "../core/types";
import { corpus } from "./corpus";
import { vaultDoc } from "./persist";
import { appendToNote, contents, ensureLoaded, setContent } from "./vault";
import { noteBaseName } from "../core/markdown";
import { DEFAULT_LEVELS, EMPTY_VIEW, isMetaTag, filterCards, inheritFromDeck, levelList, type CardView } from "../core/deckOrg";

export interface SrsDoc {
  states: Record<string, SRSCardState>;
  logs: FlashcardReviewLog[];
  /** Deck key (folder path, `#tag` or note path) → preset id. */
  deckPresets: Record<string, string>;
  customPresets: DeckPreset[];
  defaultPreset: string;
  extraction: ExtractionOptions;
  freeze: StreakFreezeConfig;
  dailyGoal: number;
  cardsNote: string;
  typeAnswers: boolean;
  /** Cards per session (0 = no limit). */
  sessionLimit: number;
  /** Read the question aloud when a card appears. */
  readAloud: boolean;
  /** Review full screen, with nothing but the card and its buttons (default on). */
  focusReview?: boolean;
  /** Folders whose notes give cards; empty means the whole vault. The cards note always counts. */
  sources?: string[];
  /** Deck keys in the order the person placed them (each level sorts by its own keys). */
  deckOrder?: string[];
  /** Decks pinned to the top of the list, in order. */
  pinnedDecks?: string[];
  /** Which cards show on the flashcards page: tags, language, levels. */
  view?: CardView;
  /** Card language and level set for a whole deck (folder or `#tag`). */
  deckLangs?: Record<string, string>;
  deckLevels?: Record<string, string>;
  /** Language and level set on one card, by card id (wins over its note and deck). */
  cardLangs?: Record<string, string>;
  cardLevels?: Record<string, string>;
  /** The levels to offer, in order (default A1 to C2). */
  levels?: string[];
  /** Changes to presets (built-in or custom), by preset id. */
  presetOverrides?: Record<string, Partial<DeckPreset>>;
  /** The hour a study day starts (0–23). */
  dayStartHour?: number;
  /** Also write review schedules into notes as `<!--SR:-->` comments (Obsidian plugin format). */
  storeInNotes?: boolean;
  /** Write the comment on the card's own line, or inside a metadata callout. */
  srSameLine?: boolean;
  srCallouts?: boolean;
  /** Show the note and headings a card comes from above its question. */
  showContext?: boolean;
  /** Milliseconds the rating buttons wait after the answer shows. */
  buttonDelayMs?: number;
  /** Own names for the four rating buttons. */
  ratingLabels?: Partial<Record<1 | 2 | 3 | 4, string>>;
  /** Tag added to a card marked "edit later". */
  editLaterTag?: string;
  /** Daily review reminder ("HH:MM"), empty for none. */
  reminder?: string;
  /** Show due cards and notes in the status bar. */
  statusCounts?: boolean;
  /** When the Obsidian plugin's settings were last brought in. */
  osrImportedAt?: number;
  /** The offer to bring in the plugin's settings was closed. */
  osrPromptHidden?: boolean;
  /** Reviewing whole notes, as the Obsidian plugin does. */
  noteReview?: NoteReviewSettings;
  /** Note review schedules kept here (when they are not written into notes). */
  noteStates?: Record<string, NoteReviewState>;
}

export interface NoteReviewSettings {
  /** Notes with one of these tags (or a sub-tag) are reviewed. Without `#`. */
  tags: string[];
  ignoreTags: string[];
  /** Folders (or glob-like paths) to leave out. */
  ignoreFolders: string[];
  /** Open the next note after rating one. */
  autoNext: boolean;
  /** Pick the next note at random instead of the first due. */
  random: boolean;
  /** Days ahead the queue lists. */
  maxDays: number;
}

export interface NoteReviewState { due: string; interval: number; ease: number; sig?: string; updatedAt: number }

export const DEFAULT_NOTE_REVIEW: NoteReviewSettings = { tags: ["review"], ignoreTags: [], ignoreFolders: [], autoNext: false, random: false, maxDays: 365 };

export const srs = vaultDoc<SrsDoc>("srs", () => ({
  states: {},
  logs: [],
  deckPresets: {},
  customPresets: [],
  defaultPreset: DEFAULT_DECK_PRESET.id,
  extraction: { headers: false, bullets: false, tables: true },
  freeze: { freezeDaysPerWeek: 1, restWeekdays: [] },
  dailyGoal: 30,
  cardsNote: "Flashcards.md",
  typeAnswers: false,
  sessionLimit: 0,
  readAloud: false,
}));

// Cards per note, cached by the corpus's Note object (it stays the same
// object until the note's text changes), so only edited notes are re-read.
const perNote = new WeakMap<Note, { key: string; cards: Flashcard[] }>();
function cardsOf(n: Note, opts: ExtractionOptions, key: string): Flashcard[] {
  const hit = perNote.get(n);
  if (hit && hit.key === key) return hit.cards;
  const cards = extractFlashcardsAdvanced([n], opts);
  perNote.set(n, { key, cards });
  return cards;
}

const memo = createRoot(() => ({
  cards: createMemo<Flashcard[]>(() => {
    const ex = srs.state.extraction;
    const opts: ExtractionOptions = { ...ex, osr: ex.osr ? { ...DEFAULT_OSR_SYNTAX, ...ex.osr, clozePatterns: [...(ex.osr.clozePatterns ?? [])], flashcardTags: [...(ex.osr.flashcardTags ?? [])], ignoreTags: [...(ex.osr.ignoreTags ?? [])] } : undefined, cardsNote: srs.state.cardsNote || "Flashcards.md" };
    const key = JSON.stringify(opts);
    const out: Flashcard[] = cardsEnabled() ? videoCards() : [];
    for (const n of corpus()) if (inSources(n.path)) for (const c of cardsOf(n, opts, key)) out.push(c);
    return out;
  }),
}));

/** Every card in the vault. */
export const allCards = memo.cards;

/** A card's language: set on the card, else its note, else its deck. */
export const cardLang = (c: Flashcard): string | undefined => srs.state.cardLangs?.[c.id] ?? c.lang ?? inheritFromDeck(srs.state.deckLangs, c.folder, c.tags);
/** A card's level (A1, B2, …): set on the card, else its note, else its deck. */
export const cardLevel = (c: Flashcard): string | undefined => srs.state.cardLevels?.[c.id] ?? c.level ?? inheritFromDeck(srs.state.deckLevels, c.folder, c.tags);
export const cardView = (): CardView => ({ ...EMPTY_VIEW, ...srs.state.view });
export function setCardView(patch: Partial<CardView>): void {
  srs.update((s) => { s.view = { ...EMPTY_VIEW, ...s.view, ...patch }; });
}

const shown = createRoot(() => createMemo(() => filterCards(allCards(), cardView(), cardLang, cardLevel)));
/** The cards the page shows: every card, narrowed by the tag, language and level picks. */
export const shownCards = shown;

/** Every language a card uses, by name. */
export const cardLanguages = createRoot(() => createMemo(() => {
  const set = new Set<string>();
  for (const c of allCards()) { const l = cardLang(c); if (l) set.add(l); }
  return [...set].sort((a, b) => a.localeCompare(b));
}));
/** The levels to offer: the person's list, then any other level a card uses. */
export const cardLevels = createRoot(() => createMemo(() => {
  const used: string[] = [];
  for (const c of allCards()) { const l = cardLevel(c); if (l) used.push(l); }
  return levelList(srs.state.levels ?? DEFAULT_LEVELS, used);
}));
/** Whether any card has a level. */
export const anyLevel = createRoot(() => createMemo(() => allCards().some((c) => !!cardLevel(c))));
/** Every tag on a card. */
export const cardTags = createRoot(() => createMemo(() => [...new Set(allCards().flatMap((c) => c.tags))].filter((tg) => !isMetaTag(tg)).sort((a, b) => a.localeCompare(b))));

type MetaKey = "deckLangs" | "deckLevels" | "cardLangs" | "cardLevels";
/** Set (or clear, with "") a deck's or card's language or level. */
export function setMeta(key: MetaKey, id: string, value: string): void {
  srs.update((s) => {
    const map = { ...(s[key] ?? {}) };
    if (value.trim()) map[id] = value.trim(); else delete map[id];
    s[key] = map;
  });
}

export const deckOrder = () => srs.state.deckOrder ?? [];
export const pinnedDecks = () => srs.state.pinnedDecks ?? [];
export function setDeckOrder(order: string[]): void { srs.update((s) => { s.deckOrder = order; }); }
export function setPinned(list: string[]): void { srs.update((s) => { s.pinnedDecks = [...new Set(list)]; }); }
export function togglePin(key: string): void {
  const now = pinnedDecks();
  setPinned(now.includes(key) ? now.filter((k) => k !== key) : [...now, key]);
}
export const cardsPath = () => srs.state.cardsNote || "Flashcards.md";

/** Card source folders (empty: the whole vault). */
export const cardSources = () => srs.state.sources ?? [];
/** Whether a note gives cards: it sits in a source folder, or it is the cards note. */
export function inSources(path: string, sources = cardSources()): boolean {
  if (!sources.length || path === cardsPath()) return true;
  return sources.some((f) => !f || path === f || path.startsWith(`${f}/`));
}
export function setCardSources(list: string[]): void {
  const clean = [...new Set(list.map((f) => f.replace(/^\/+|\/+$/g, "")).filter(Boolean))].sort();
  srs.update((s) => { s.sources = clean; });
}

// ---------- Find words in notes, then mark them or make cards ----------

export interface WordHit {
  path: string;
  /** Line index in the note's text. */
  line: number;
  start: number;
  end: number;
  text: string;
  /** Already inside ==marks==. */
  marked: boolean;
}

/** A line that is already a card in its own syntax. */
export const isCardLine = (line: string) => /\s(::|:::|<>)\s|\{\{c\d+::|^\s*\|/.test(line.replace(/`[^`]*`/g, ""));

const escapeRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Every place `query` appears in the notes (case-insensitive), skipping front matter and code blocks. */
export function findWords(query: string, opts: { wholeWord: boolean; scope: "sources" | "vault" }, limit = 400): WordHit[] {
  const q = query.trim();
  if (!q) return [];
  const rx = new RegExp(opts.wholeWord ? `(?<![\\p{L}\\p{N}_])${escapeRx(q)}(?![\\p{L}\\p{N}_])` : escapeRx(q), "giu");
  const out: WordHit[] = [];
  for (const n of corpus()) {
    if (opts.scope === "sources" && !inSources(n.path)) continue;
    if (n.path === cardsPath()) continue;
    const lines = n.content.split("\n");
    let i = 0;
    if (lines[0]?.trim() === "---") { i = lines.findIndex((l, k) => k > 0 && l.trim() === "---") + 1; if (i <= 0) i = 0; }
    let fence = false;
    let comment = false;
    for (; i < lines.length; i++) {
      const text = lines[i];
      if (/^\s*(```|~~~)/.test(text)) { fence = !fence; continue; }
      if (fence) continue;
      // Comments (image occlusion data, review state) and headings are not prose.
      if (comment) { if (text.includes("-->")) comment = false; continue; }
      if (/^\s*<!--/.test(text) && !text.includes("-->")) { comment = true; continue; }
      if (/^\s*#{1,6}\s/.test(text)) continue;
      const hidden = [...text.matchAll(/<!--[\s\S]*?-->/g)].map((c) => [c.index!, c.index! + c[0].length] as const);
      rx.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = rx.exec(text)) !== null) {
        if (hidden.some(([a, b]) => m!.index >= a && m!.index < b)) { if (!m[0].length) rx.lastIndex++; continue; }
        const before = text.slice(0, m.index);
        const marked = ((before.match(/==/g) ?? []).length % 2) === 1;
        out.push({ path: n.path, line: i, start: m.index, end: m.index + m[0].length, text, marked });
        if (out.length >= limit) return out;
        if (!m[0].length) rx.lastIndex++;
      }
    }
  }
  return out;
}

/** Wrap each hit in ==marks== in its note, so it becomes a card. Returns how many were marked. */
export async function markWords(hits: WordHit[]): Promise<number> {
  const byPath = new Map<string, WordHit[]>();
  for (const h of hits) if (!h.marked) byPath.set(h.path, [...(byPath.get(h.path) ?? []), h]);
  let count = 0;
  for (const [path, list] of byPath) {
    await ensureLoaded(path);
    const lines = (contents[path] ?? "").split("\n");
    // From the end, so earlier offsets stay right.
    for (const h of [...list].sort((a, b) => b.line - a.line || b.start - a.start)) {
      const line = lines[h.line];
      if (line === undefined || line.slice(h.start, h.end) !== h.text.slice(h.start, h.end)) continue;
      // Lines that are cards already (q :: a, cloze, tables) keep their own syntax.
      if (isCardLine(line)) continue;
      lines[h.line] = `${line.slice(0, h.start)}==${line.slice(h.start, h.end)}==${line.slice(h.end)}`;
      count++;
    }
    setContent(path, lines.join("\n"));
  }
  if (count && !srs.state.extraction.highlights) srs.update((s) => { s.extraction.highlights = true; });
  return count;
}

/** One cloze card per hit in the cards note: its sentence with the word hidden, and a link to the note. */
export async function cardsFromWords(hits: WordHit[], notePath = cardsPath()): Promise<number> {
  await ensureLoaded(notePath);
  const have = new Set((contents[notePath] ?? "").split("\n").map((l) => l.trim()));
  const lines: string[] = [];
  for (const h of hits) {
    const s = sentenceAround(h.text, h.start, h.end);
    const link = h.path === notePath ? "" : ` ([[${noteBaseName(h.path)}]])`;
    const line = `${s.before}{{c1::${s.word.replace(/==/g, "")}}}${s.after}${link}`.replace(/\s+/g, " ").trim();
    if (have.has(line)) continue;
    have.add(line);
    lines.push(line);
  }
  if (lines.length) await appendToNote(notePath, lines.join("\n"));
  return lines.length;
}

/** Every preset (built in, then the person's own), with the person's changes. */
export const presets = (): DeckPreset[] => [...BUILTIN_PRESETS, ...srs.state.customPresets].map((p) => ({ ...p, ...(srs.state.presetOverrides?.[p.id] ?? {}) }));
export function presetFor(deck: string): DeckPreset {
  const id = srs.state.deckPresets[deck] ?? srs.state.defaultPreset;
  return presets().find((p) => p.id === id) ?? presets()[0] ?? DEFAULT_DECK_PRESET;
}
/** Change a preset (only what differs is kept). */
export function setPresetField(id: string, patch: Partial<DeckPreset>): void {
  srs.update((s) => { s.presetOverrides = { ...(s.presetOverrides ?? {}), [id]: { ...(s.presetOverrides?.[id] ?? {}), ...patch } }; });
}
export function resetPreset(id: string): void {
  srs.update((s) => { if (s.presetOverrides) { const next = { ...s.presetOverrides }; delete next[id]; s.presetOverrides = next; } });
}
/** The card syntax in use: NoSidian's own, or the Obsidian plugin's. */
export const syntaxProfile = () => srs.state.extraction.profile ?? "nosidian";
export const osrSyntax = (): OsrSyntax => ({ ...DEFAULT_OSR_SYNTAX, ...(srs.state.extraction.osr ?? {}) });

/** Decks: every folder that has cards plus every tag. */
export type DeckKey = string;
export function deckOf(card: Flashcard): DeckKey { return card.folder; }
export function cardsInDeck(deck: DeckKey | null, cards = shownCards()): Flashcard[] {
  if (!deck) return cards;
  if (deck.startsWith("#")) { const tg = deck.slice(1); return cards.filter((c) => c.tags.some((x) => x === tg || x.startsWith(`${tg}/`))); }
  if (deck.toLowerCase().endsWith(".md")) return cards.filter((c) => c.sourcePath === deck);
  return cards.filter((c) => c.folder === deck || c.folder.startsWith(`${deck}/`));
}

const fromSr = new WeakMap<Flashcard, SRSCardState>();
/**
 * A card's review state. A schedule the Obsidian plugin wrote in the note
 * counts when NoSidian has none, or when it changed since NoSidian last saw
 * it (the card was reviewed in Obsidian since).
 */
export function stateOf(card: Flashcard): SRSCardState | undefined {
  const own = srs.state.states[card.id];
  const o = card.osr;
  if (o?.schedule && o.sig && (!own || (own.srSig ?? "") !== o.sig)) {
    let st = fromSr.get(card);
    if (!st) { st = { ...stateFromSr(o.schedule, card.id), srSig: o.sig }; fromSr.set(card, st); }
    // A state NoSidian made after the note's schedule was written (before any sync of the two) wins.
    if (!own || (own.srSig === undefined && own.lastReviewedAt < st.lastReviewedAt)) {
      return own ? { ...st, suspended: own.suspended, buriedUntil: own.buriedUntil } : st;
    }
  }
  return own ?? (card.inlineSrs?.dueAt ? (card.inlineSrs as SRSCardState) : undefined);
}

const startOfDay = (now = Date.now()) => startOfStudyDay(now);

export interface DeckCounts { total: number; due: number; fresh: number; learned: number; suspended: number }
export function countDeck(deck: DeckKey | null, cards = shownCards()): DeckCounts {
  const out: DeckCounts = { total: 0, due: 0, fresh: 0, learned: 0, suspended: 0 };
  const eod = getEndOfDayTs();
  for (const c of cardsInDeck(deck, cards)) {
    out.total++;
    const st = stateOf(c);
    if (st?.suspended) out.suspended++;
    else if (!st || st.reps === 0) out.fresh++;
    else { out.learned++; if (isCardDue(st, eod)) out.due++; }
  }
  return out;
}

/** Study queue for a deck: due reviews and new cards within the daily limits first (per preset order), then every other card not yet studied today. */
export function buildQueue(deck: DeckKey | null, opts: { cram?: boolean } = {}): Flashcard[] {
  const preset = presetFor(deck ?? "");
  const cards = cardsInDeck(deck);
  if (opts.cram) return [...cards].sort(() => Math.random() - 0.5);
  const now = Date.now();
  const today = startOfDay(now);
  const reviewedToday = srs.state.logs.filter((l) => l.timestamp >= today && !l.cram);
  const newDone = new Set(reviewedToday.map((l) => l.cardId).filter((id) => (srs.state.states[id]?.reviewCount ?? 0) <= 1)).size;
  const all = allCards();
  const due: Flashcard[] = [];
  const fresh: Flashcard[] = [];
  const seenSiblings = new Set<string>();
  for (const c of cards) {
    const st = stateOf(c);
    if (st?.suspended || (st?.buriedUntil ?? 0) > now) continue;
    if (isCardLockedByDependency(c, all, srs.state.states).locked) continue;
    if (preset.burySiblings) {
      if (seenSiblings.has(c.siblingKey)) continue;
      seenSiblings.add(c.siblingKey);
    }
    if (!st || st.reps === 0) fresh.push(c);
    else if (isCardDue(st, now)) due.push(c);
  }
  due.sort((a, b) => (stateOf(a)!.dueAt - stateOf(b)!.dueAt));
  const reviews = due.slice(0, Math.max(0, preset.reviewsPerDay - (reviewedToday.length - newDone)));
  const news = fresh.slice(0, Math.max(0, preset.newPerDay - newDone));
  const shuffle = <T,>(list: T[]) => [...list].sort(() => Math.random() - 0.5);
  const queue = preset.order === "random" ? shuffle([...reviews, ...news])
    : preset.order === "new-first" ? [...news, ...reviews]
    : preset.order === "new-first-random" ? [...shuffle(news), ...shuffle(reviews)]
    : preset.order === "due-first-random" ? [...shuffle(reviews), ...shuffle(news)]
    : [...reviews, ...news];
  // Any card can be studied anytime: after today's scheduled cards come the rest of the deck
  // (over the daily limit, or not due yet), skipping only cards already studied today.
  const studiedToday = new Set(srs.state.logs.filter((l) => l.timestamp >= today).map((l) => l.cardId));
  const taken = new Set(queue.map((c) => c.id));
  const left = (list: Flashcard[]) => list.filter((c) => !taken.has(c.id) && !studiedToday.has(c.id));
  const ahead = cards.filter((c) => {
    const st = stateOf(c);
    return st && st.reps > 0 && !st.suspended && !((st.buriedUntil ?? 0) > now) && !due.includes(c) && !isCardLockedByDependency(c, all, srs.state.states).locked;
  }).sort((a, b) => stateOf(a)!.dueAt - stateOf(b)!.dueAt);
  return [...queue, ...left(due), ...left(fresh), ...left(ahead)];
}

export interface ReviewUndo { cardId: string; prev: SRSCardState | undefined; logId: string }

/** The plugin's starting ease for a new card: from the scheduled cards of its note. */
export function noteEaseFor(card: Flashcard, base: number): number | null {
  const eases: number[] = [];
  for (const c of allCards()) {
    if (c.sourcePath !== card.sourcePath || c.id === card.id) continue;
    const st = stateOf(c);
    if (st && st.reps > 0) eases.push(st.ease * 100);
  }
  return noteCardEase(eases, base);
}

/** The preset a card is reviewed with: its deck's (its folder's), or the one for the deck being studied. */
export function presetOfCard(card: Flashcard, deck?: string | null): DeckPreset {
  if (deck && srs.state.deckPresets[deck]) return presetFor(deck);
  return presetFor(deckOf(card));
}

/** Where a card is, saved with its state so it can be found again after its text changes. */
const anchor = (card: Flashcard) => ({ path: card.sourcePath, line: card.lineNumber, q: card.question.slice(0, 120) });

export function review(card: Flashcard, rating: SRSRating, durationMs: number, cram = false, deck?: string | null): ReviewUndo {
  const preset = presetOfCard(card, deck);
  const prev = srs.state.states[card.id] ? (JSON.parse(JSON.stringify(srs.state.states[card.id])) as SRSCardState) : undefined;
  const logId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const now = Date.now();
  const before = stateOf(card);
  const noteEase = preset.algorithm === "osr" && (!before || before.reps === 0) ? noteEaseFor(card, preset.baseEase ?? 250) : null;
  srs.update((s) => {
    if (!cram) {
      const next = scheduleCardReview(before, card.id, rating, preset, now, s.states, durationMs, { noteEase });
      // The note's schedule comment has now been seen (or is rewritten below).
      s.states[card.id] = { ...next, srSig: card.osr?.sig, ...anchor(card) };
    }
    s.logs.push({ id: logId, cardId: card.id, deckKey: deckOf(card), tags: card.tags, timestamp: now, rating, durationMs, algorithm: preset.algorithm, cram });
    if (s.logs.length > 20000) s.logs.splice(0, s.logs.length - 20000);
  });
  if (!cram && srs.state.storeInNotes) void writeScheduleToNote(card);
  return { cardId: card.id, prev, logId };
}

/**
 * Write the schedules of a question's cards into its note, where the Obsidian
 * plugin keeps them (`<!--SR:!2026-12-25,3,250-->`). Only cards in the
 * plugin's syntax have a place for it.
 */
export async function writeScheduleToNote(card: Flashcard): Promise<boolean> {
  const o = card.osr;
  if (!o || o.first < 0) return false;
  await ensureLoaded(card.sourcePath);
  const text = contents[card.sourcePath] ?? "";
  const lines = text.split("\n");
  if (o.last >= lines.length) return false;
  const siblings = allCards().filter((c) => c.sourcePath === card.sourcePath && c.osr && c.osr.first === o.first).sort((a, b) => a.osr!.idx - b.osr!.idx);
  if (!siblings.length) return false;
  const schedules = siblings.map((c) => srFromState(stateOf(c)));
  const base = presetOfCard(card).baseEase ?? 250;
  const comment = formatSrComment(schedules, base);
  const region = lines.slice(o.first, o.last + 1).join("\n");
  const next = withSrComment(region, comment, { sameLine: srs.state.srSameLine, callout: srs.state.srCallouts });
  if (next === region) return false;
  lines.splice(o.first, o.last - o.first + 1, ...next.split("\n"));
  setContent(card.sourcePath, lines.join("\n"));
  // Each card now matches what is written for it.
  srs.update((s) => {
    siblings.forEach((c, i) => {
      const sc = schedules[i];
      const st = s.states[c.id];
      if (st && sc) s.states[c.id] = { ...st, srSig: JSON.stringify(sc) };
    });
  });
  return true;
}

/** Take back the last rating: restore the card's schedule and drop the log entry. */
export function undoReview(u: ReviewUndo): void {
  srs.update((s) => {
    if (u.prev) s.states[u.cardId] = u.prev;
    else delete s.states[u.cardId];
    const i = s.logs.findIndex((l) => l.id === u.logId);
    if (i >= 0) s.logs.splice(i, 1);
  });
}

export type CardStage = "new" | "learning" | "young" | "mature" | "suspended";
/** Where a card is in its life: new, learning (under a day), young or mature (21+ days). */
export function stageOf(card: Flashcard): CardStage {
  const st = stateOf(card);
  if (st?.suspended) return "suspended";
  if (!st || st.reps === 0) return "new";
  if (st.intervalDays < 1) return "learning";
  return st.intervalDays >= 21 ? "mature" : "young";
}
export const isLeech = (card: Flashcard) => (stateOf(card)?.lapses ?? 0) >= 6 || !!stateOf(card)?.leech;

export function setCardFlag(card: Flashcard, flag: "suspended" | "buried", on: boolean): void {
  srs.update((s) => {
    const st = s.states[card.id] ?? scheduleBase(card);
    if (flag === "suspended") st.suspended = on;
    else st.buriedUntil = on ? getEndOfDayTs() : undefined;
    s.states[card.id] = st;
  });
}
function scheduleBase(card: Flashcard): SRSCardState {
  const now = Date.now();
  return { cardId: card.id, algorithm: "fsrs", reps: 0, lapses: 0, intervalDays: 0, ease: 2.5, stability: 0, difficulty: 5, dueAt: now, lastReviewedAt: 0, avgTimeMs: 0, reviewCount: 0, updatedAt: now };
}

export function resetCard(card: Flashcard): void {
  // A schedule in the note would bring the old one back, so a reset card keeps a blank state.
  srs.update((s) => { s.states[card.id] = { ...scheduleBase(card), srSig: card.osr?.sig, ...anchor(card) }; });
  if (srs.state.storeInNotes) void writeScheduleToNote(card);
}

/** The lines (0-based, first and last) a card is written on, when it owns them. */
function cardLines(card: Flashcard, lines: string[]): [number, number] | null {
  if (card.osr && card.osr.first >= 0) return [card.osr.first, card.osr.last];
  if (!["basic", "reversible", "multiline", "cloze"].includes(card.kind) || /:h\d+:/.test(card.id)) return null;
  const first = card.lineNumber - 1;
  let last = Math.max(first, card.endLineNumber - 1);
  if (card.kind === "multiline" && lines[last]?.trim() === "+++") last--;
  // Its schedule, hint and extra lines go with it.
  while (last + 1 < lines.length && /^>?\s*(?:<!--\s*(?:SR:|hint:|extra:|an-srs)|\[!sr\|card-metadata\])/i.test(lines[last + 1].trim())) last++;
  return first >= 0 && last < lines.length ? [first, last] : null;
}

/** Remove a card's text from its note (and its review state). False when the card has no lines of its own. */
export async function deleteCard(card: Flashcard): Promise<boolean> {
  await ensureLoaded(card.sourcePath);
  const lines = (contents[card.sourcePath] ?? "").split("\n");
  const span = cardLines(card, lines);
  if (!span) return false;
  lines.splice(span[0], span[1] - span[0] + 1);
  setContent(card.sourcePath, lines.join("\n"));
  srs.update((s) => { for (const c of allCards()) if (c.siblingKey === card.siblingKey && c.sourcePath === card.sourcePath) delete s.states[c.id]; });
  return true;
}

/** Add the "edit later" tag to a card's first line, so it is easy to find. */
export async function markEditLater(card: Flashcard): Promise<boolean> {
  await ensureLoaded(card.sourcePath);
  const lines = (contents[card.sourcePath] ?? "").split("\n");
  const span = cardLines(card, lines);
  const at = span ? span[0] : card.lineNumber - 1;
  const line = lines[at];
  if (line === undefined) return false;
  const tag = `#${(srs.state.editLaterTag || "edit-later").replace(/^#/, "")}`;
  if (line.split(/\s+/).includes(tag)) return true;
  const m = line.match(/(\s<!--SR:.+?-->)?(\s\^[a-zA-Z0-9-]+)?\s*$/);
  const cut = m ? line.length - m[0].length : line.length;
  lines[at] = `${line.slice(0, cut)} ${tag}${line.slice(cut)}`;
  setContent(card.sourcePath, lines.join("\n"));
  return true;
}

export type NewCardKind = "basic" | "both" | "cloze";
/** Add a card in the right syntax to a note (the cards note by default). */
export async function addCard(kind: NewCardKind, front: string, back: string, notePath = cardsPath()): Promise<void> {
  const one = (x: string) => x.replace(/\s*\n+\s*/g, " ").trim();
  const obsidian = syntaxProfile() === "obsidian";
  const syn = osrSyntax();
  const sep = obsidian ? (kind === "both" ? syn.singleRev : syn.single) : kind === "both" ? ":::" : "::";
  let line = kind === "cloze" ? one(front) : `${one(front)} ${sep} ${one(back)}`;
  // The plugin's clozes follow its first cloze pattern (a highlight by default), not {{c1::}}.
  const pattern = syn.clozePatterns[0];
  if (obsidian && kind === "cloze" && pattern) {
    line = line.replace(/\{\{c(\d+)::(.+?)(?:::(.+?))?\}\}/g, (_m, n: string, a: string, h?: string) =>
      pattern.replace("[123;;]", `${n};;`).replace("[;;hint]", h ? `;;${h}` : "").replace("answer", a));
  }
  await appendToNote(notePath, line);
}

/** Change a card's question and answer in its note. */
export async function editCard(card: Flashcard, question: string, answer: string): Promise<boolean> {
  if (card.id.startsWith("listen-") || !["basic", "reversible", "multiline"].includes(card.kind)) return false;
  await ensureLoaded(card.sourcePath);
  const content = contents[card.sourcePath] ?? "";
  const next = updateCardLineInNote(content, card, question, answer);
  if (next === content) return false;
  setContent(card.sourcePath, next);
  return true;
}

/** Append a `question :: answer` card to the vault's cards note. */
export async function appendCard(question: string, answer: string): Promise<void> {
  const q = question.replace(/\n+/g, " ").trim();
  const a = answer.replace(/\n+/g, " ").trim();
  await appendToNote(cardsPath(), `${q} :: ${a}`);
}

// ---------- Keeping history when a card's text changes ----------

createRoot(() => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  createEffect(on(allCards, (cards) => {
    clearTimeout(timer);
    if (!srs.ready() || !cards.length) return;
    timer = setTimeout(() => {
      const plan = adoptionPlan(srs.state.states, allCards());
      if (!plan.moves.length && !plan.anchors.length) return;
      srs.update((s) => {
        for (const a of plan.anchors) { const st = s.states[a.id]; if (st) s.states[a.id] = { ...st, path: a.path, line: a.line, q: a.q }; }
        for (const m of plan.moves) {
          const st = s.states[m.from];
          if (!st || s.states[m.to]) continue;
          const card = allCards().find((c) => c.id === m.to);
          s.states[m.to] = { ...st, cardId: m.to, ...(card ? anchor(card) : {}), srSig: card?.osr?.sig };
          delete s.states[m.from];
          for (const key of ["cardLangs", "cardLevels"] as const) {
            const map = s[key];
            if (map?.[m.from] !== undefined) { s[key] = { ...map, [m.to]: map[m.from] }; delete s[key]![m.from]; }
          }
        }
      });
    }, 1500);
  }, { defer: true }));
  // The study day starts at the hour the person picked.
  createEffect(() => setDayStartHour(srs.state.dayStartHour ?? 0));
});

/** Review cards due by the end of today, across the vault (for the status bar). */
const dueMemo = createRoot(() => createMemo(() => countDeck(null, allCards()).due));
export const dueCount = () => dueMemo();
