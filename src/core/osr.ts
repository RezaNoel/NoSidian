// Compatibility with the Obsidian "Spaced Repetition" plugin
// (github.com/st3v3nmw/obsidian-spaced-repetition, MIT): its card syntax,
// the review schedules it keeps in notes as `<!--SR:...-->` comments and
// `sr-*` front matter, its SM-2 variant and its settings file.
//
// The parser and the scheduling formulas follow the plugin's own code
// (src/parser.ts, src/scheduling/algorithms/osr/srs-algorithm-osr.ts) so a
// vault behaves the same in both apps. Everything here is pure.
import { ClozeCrafter } from "clozecraft";

export const SR_CALLOUT = "> [!sr|card-metadata]";
/** The date the plugin writes for a card of a question that was never reviewed. */
export const NEW_CARD_DATE = "2000-01-01";
const DAY = 86_400_000;

// ---------- Syntax ----------

export const HIGHLIGHT_CLOZE = "==[123;;]answer[;;hint]==";
export const BOLD_CLOZE = "**[123;;]answer[;;hint]**";
export const CURLY_CLOZE = "{{[123;;]answer[;;hint]}}";

export interface OsrSyntax {
  single: string;
  singleRev: string;
  multi: string;
  multiRev: string;
  /** Line that ends a multi-line card; empty: a blank line ends it. */
  endMarker: string;
  /** Cloze patterns in the plugin's format (`==[123;;]answer[;;hint]==`). */
  clozePatterns: string[];
  /** Notes need one of these tags (or a sub-tag) to give cards. Without `#`. */
  flashcardTags: string[];
  /** Notes with one of these tags give no cards. */
  ignoreTags: string[];
  /** Every note gives cards, no tag needed (the plugin's "folders as decks"). */
  allNotes?: boolean;
}

export const DEFAULT_OSR_SYNTAX: OsrSyntax = {
  single: "::",
  singleRev: ":::",
  multi: "?",
  multiRev: "??",
  endMarker: "",
  clozePatterns: [HIGHLIGHT_CLOZE],
  flashcardTags: ["flashcards"],
  ignoreTags: [],
};

export type OsrCardType = "single" | "single-rev" | "multi" | "multi-rev" | "cloze";

export interface OsrQuestion {
  type: OsrCardType;
  /** The question's text as written, schedule comment included. */
  text: string;
  /** Zero-based line numbers in the parsed text. */
  first: number;
  last: number;
}

function inInlineCode(text: string, marker: string, at: number): boolean {
  let before = 0;
  let after = 0;
  for (let i = at - 1; i >= 0; i--) if (text[i] === "`") before++;
  for (let i = at + marker.length; i < text.length; i++) if (text[i] === "`") after++;
  return before % 2 === 1 && after % 2 === 1;
}

function hasInlineMarker(text: string, marker: string): boolean {
  if (!marker) return false;
  const at = text.indexOf(marker);
  return at >= 0 && !inInlineCode(text, marker, at);
}

const crafters = new Map<string, ClozeCrafter>();
function crafter(patterns: string[]): ClozeCrafter {
  const key = patterns.join("\n");
  let c = crafters.get(key);
  if (!c) { c = new ClozeCrafter(patterns); crafters.set(key, c); }
  return c;
}

/**
 * The questions in `text`, found the way the plugin finds them. Pass the
 * note with its front matter blanked out (lines kept) so line numbers match.
 */
export function osrParse(text: string, syntax: OsrSyntax): OsrQuestion[] {
  const inline = [
    { sep: syntax.single, type: "single" as const },
    { sep: syntax.singleRev, type: "single-rev" as const },
  ].sort((a, b) => b.sep.length - a.sep.length);
  const cloze = syntax.clozePatterns.length ? crafter(syntax.clozePatterns) : null;
  const out: OsrQuestion[] = [];
  let cardText = "";
  let type: OsrCardType | null = null;
  let first = 0;
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    // Everything in an HTML comment is skipped (but not schedule comments).
    if (line.startsWith("<!--") && !line.startsWith("<!--SR:")) {
      while (i + 1 < lines.length && !lines[i].includes("-->")) i++;
      continue;
    }
    const empty = trimmed.length === 0;
    const endMark = !!syntax.endMarker && trimmed === syntax.endMarker;
    if ((empty && !syntax.endMarker) || (empty && type === null) || endMark) {
      if (type) out.push({ type, text: cardText.trimEnd(), first, last: i - 1 });
      type = null;
      cardText = "";
      first = i + 1;
      continue;
    }
    if (cardText.length) cardText += "\n";
    cardText += line.trimEnd();
    for (const { sep, type: t } of inline) {
      if (hasInlineMarker(line, sep)) { type = t; break; }
    }
    if (type === "single" || type === "single-rev") {
      cardText = line;
      first = i;
      if (i + 1 < lines.length && lines[i + 1].startsWith("<!--SR:")) {
        cardText += `\n${lines[i + 1]}`;
        i++;
      } else if (i + 1 < lines.length && lines[i + 1].startsWith(SR_CALLOUT)) {
        for (let j = i + 1; j < lines.length; j++) {
          cardText += `\n${lines[j]}`;
          i++;
          if (lines[j].includes("<!--SR:")) break;
        }
      }
      out.push({ type, text: cardText, first, last: i });
      type = null;
      cardText = "";
    } else if (trimmed === syntax.multi) {
      if (cardText.length > 1) type = "multi";
    } else if (trimmed === syntax.multiRev) {
      if (cardText.length > 1) type = "multi-rev";
    } else if (line.startsWith("```") || line.startsWith("~~~")) {
      const close = line.match(/`+|~+/)![0];
      while (i + 1 < lines.length && !lines[i + 1].startsWith(close)) {
        i++;
        cardText += `\n${lines[i]}`;
      }
      cardText += `\n${close}`;
      i++;
    } else if (type === null && cloze?.isClozeNote(line)) {
      type = "cloze";
    }
  }
  if (type && cardText) out.push({ type, text: cardText.trimEnd(), first, last: lines.length - 1 });
  return out;
}

export interface OsrSide { front: string; back: string }

export interface OsrQuestionParts {
  /** The question text without its tag, schedule or block id. */
  body: string;
  /** A tag at the start of the question (its own deck), without `#`. */
  tag?: string;
  blockId?: string;
  /** Schedules written in the question's comment, one per card. */
  schedules: (SrSchedule | null)[];
  /** The comment as written (to tell when another app changed it). */
  comment?: string;
}

/** Split a question into its text, tag, block id and schedules, as the plugin does. */
export function osrQuestionParts(text: string): OsrQuestionParts {
  const sr = parseSrComment(text);
  let body = stripSr(text).trimEnd();
  let blockId: string | undefined;
  const blk = body.match(/ \^([a-zA-Z0-9-]+)$/);
  if (blk) { blockId = blk[1]; body = body.slice(0, -blk[0].length).trimEnd(); }
  let tag: string | undefined;
  const lead = body.trimStart().match(/^#[^\s#]+/);
  if (lead) {
    tag = lead[0].slice(1);
    body = body.trimStart().slice(lead[0].length).trimStart();
  }
  return { body, tag, blockId, schedules: sr?.schedules ?? [], comment: sr?.raw };
}

/** How cloze parts show: the asked part, the answer, and the other parts. */
const CLOZE_MD = {
  asking: (_a: string, hint?: string) => `==[${hint || "..."}]==`,
  showingAnswer: (a: string) => `==${a}==`,
  hiding: (_a: string, hint?: string) => `[${hint || "..."}]`,
};

/** The cards of a question: front and back of each, in the plugin's order. */
export function osrExpand(type: OsrCardType, body: string, syntax: OsrSyntax): OsrSide[] {
  const splitLine = (sep: string) => {
    const at = body.indexOf(sep);
    return { front: body.slice(0, at), back: body.slice(at + sep.length) };
  };
  const splitBlock = (sep: string) => {
    const lines = body.split("\n");
    const at = lines.findIndex((l) => l.trim() === sep);
    return { front: lines.slice(0, at).join("\n"), back: lines.slice(at + 1).join("\n") };
  };
  switch (type) {
    case "single": return [splitLine(syntax.single)];
    case "single-rev": { const s = splitLine(syntax.singleRev); return [s, { front: s.back, back: s.front }]; }
    case "multi": return [splitBlock(syntax.multi)];
    case "multi-rev": { const s = splitBlock(syntax.multiRev); return [s, { front: s.back, back: s.front }]; }
    case "cloze": {
      const note = crafter(syntax.clozePatterns).createClozeNote(body);
      if (!note) return [];
      const out: OsrSide[] = [];
      for (let i = 0; i < note.numCards; i++) out.push({ front: note.getCardFront(i, CLOZE_MD), back: note.getCardBack(i, CLOZE_MD) });
      return out;
    }
  }
}

/** Whether a tag is one of `list` or under one of them (`flashcards/maths` for `flashcards`). */
export function tagIn(tag: string, list: string[]): boolean {
  const t = tag.replace(/^#/, "").toLowerCase();
  return list.some((x) => {
    const l = x.replace(/^#/, "").toLowerCase();
    return !!l && (t === l || t.startsWith(`${l}/`));
  });
}

// ---------- Schedule comments ----------

export type SrSchedule =
  | { kind: "sm2"; due: string; interval: number; ease: number }
  | {
      kind: "fsrs";
      due: number;
      interval: number;
      stability: number;
      difficulty: number;
      state: number;
      reps: number;
      lapses: number;
      learningSteps: number;
      lastReview: number | null;
    };

const SR_RX = /<!--SR:(.+?)-->/;

/** The schedules in a text's `<!--SR:...-->` comment (null for a card never reviewed). */
export function parseSrComment(text: string): { raw: string; schedules: (SrSchedule | null)[] } | null {
  const m = text.match(SR_RX);
  if (!m) return null;
  const schedules = m[1].split("!").map((s) => s.trim()).filter(Boolean).map(parseSrSegment);
  return { raw: m[0], schedules };
}

function parseTs(s: string | undefined): number | null {
  if (!s || s === "-") return null;
  const v = Date.parse(s);
  return Number.isFinite(v) ? v : null;
}

export function parseSrSegment(seg: string): SrSchedule | null {
  const f = seg.split(",").map((x) => x.trim());
  if (f[0] === "fsrs") {
    const due = parseTs(f[1]);
    if (due === null) return null;
    return {
      kind: "fsrs", due, interval: parseFloat(f[2]) || 0, stability: parseFloat(f[3]) || 0, difficulty: parseFloat(f[4]) || 0,
      state: parseInt(f[5]) || 0, reps: parseInt(f[6]) || 0, lapses: parseInt(f[7]) || 0, learningSteps: parseInt(f[8]) || 0, lastReview: parseTs(f[9]),
    };
  }
  const [due, interval, ease] = f;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due ?? "") || due === NEW_CARD_DATE) return null;
  return { kind: "sm2", due, interval: parseFloat(interval) || 0, ease: parseInt(ease) || 250 };
}

export function formatSrSegment(s: SrSchedule | null, baseEase = 250): string {
  if (!s) return `!${NEW_CARD_DATE},1,${baseEase}`;
  if (s.kind === "sm2") return `!${s.due},${s.interval},${s.ease}`;
  const iso = (n: number | null) => (n === null ? "-" : new Date(n).toISOString());
  return `!fsrs,${iso(s.due)},${s.interval},${s.stability},${s.difficulty},${s.state},${s.reps},${s.lapses},${s.learningSteps},${iso(s.lastReview)}`;
}

export function formatSrComment(list: (SrSchedule | null)[], baseEase = 250): string {
  return `<!--SR:${list.map((s) => formatSrSegment(s, baseEase)).join("")}-->`;
}

/** The text without its schedule comment (and the callout that may hold it). */
export function stripSr(text: string): string {
  return text
    .split("\n")
    .filter((l) => l.trim() !== SR_CALLOUT.trim() && !/^>\s*<!--SR:.+?-->\s*$/.test(l) && !/^<!--SR:.+?-->\s*$/.test(l))
    .join("\n")
    .replace(/\s?<!--SR:.+?-->/g, "");
}

/**
 * The question's text with `comment` as its schedule, written where the
 * plugin writes it: on the next line (default), on the same line, or in a
 * metadata callout. A block id stays at the end of the question line.
 */
export function withSrComment(text: string, comment: string, opts: { sameLine?: boolean; callout?: boolean } = {}): string {
  const hadCallout = text.split("\n").some((l) => l.trim() === SR_CALLOUT.trim());
  let body = stripSr(text).trimEnd();
  let blockId = "";
  const blk = body.match(/ (\^[a-zA-Z0-9-]+)$/);
  if (blk) { blockId = blk[1]; body = body.slice(0, -blk[0].length).trimEnd(); }
  const callout = opts.callout || hadCallout;
  const sameLine = !!opts.sameLine && !body.endsWith("```");
  if (callout) return `${body}${blockId ? ` ${blockId}` : ""}\n${SR_CALLOUT}\n> ${comment}`;
  if (sameLine) return `${body} ${comment}${blockId ? ` ${blockId}` : ""}`;
  return `${body}${blockId ? ` ${blockId}` : ""}\n${comment}`;
}

// ---------- Dates ----------

/** Local date `YYYY-MM-DD` of a time. */
export function dateKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Local midnight of a `YYYY-MM-DD` date. */
export function dateMs(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1).getTime();
}

// ---------- The plugin's SM-2 ----------

export interface OsrParams {
  /** Ease in percent (250 = 2.5). */
  baseEase: number;
  /** Hard multiplies the interval by this (the plugin's "lapses interval change"). */
  hardFactor: number;
  easyBonus: number;
  maxInterval: number;
  loadBalance: boolean;
}

export const DEFAULT_OSR_PARAMS: OsrParams = { baseEase: 250, hardFactor: 0.5, easyBonus: 1.3, maxInterval: 36525, loadBalance: true };

export type OsrResponse = "easy" | "good" | "hard" | "again";

/**
 * The plugin's schedule step: the next interval (days) and ease (percent).
 * `daysLate` is how many days after its due date the item was reviewed.
 * `dueOn(day)` counts items already due `day` days from today, for load balancing.
 */
export function osrSchedule(response: OsrResponse, interval: number, ease: number, daysLate: number, p: OsrParams, dueOn?: (day: number) => number): { interval: number; ease: number } {
  const late = Math.max(0, Math.floor(daysLate));
  let ivl = Math.max(1, interval);
  if (response === "easy") {
    ease += 20;
    ivl = ((ivl + late) * ease) / 100;
    ivl *= p.easyBonus;
  } else if (response === "good") {
    ivl = ((ivl + late / 2) * ease) / 100;
  } else if (response === "hard") {
    ease = Math.max(130, ease - 20);
    ivl = Math.max(1, (ivl + late / 4) * p.hardFactor);
  } else {
    ease = Math.max(130, ease - 20);
    ivl = 0;
  }
  if (p.loadBalance && dueOn) {
    ivl = Math.round(ivl);
    if (ivl > 7) {
      const fuzz = ivl <= 21 ? 1 : ivl <= 180 ? Math.min(3, Math.floor(ivl * 0.05)) : Math.min(7, Math.floor(ivl * 0.025));
      ivl = leastUsedDay(ivl, fuzz, dueOn);
    }
  }
  ivl = Math.min(ivl, p.maxInterval);
  return { interval: Math.round(ivl * 10) / 10, ease };
}

/** The day in `center ± fuzz` with the fewest items due, searched outwards as the plugin does. */
function leastUsedDay(center: number, fuzz: number, dueOn: (day: number) => number): number {
  if (!dueOn(center)) return center;
  let best = center;
  for (let i = 1; i <= fuzz; i++) {
    for (const d of [center - i, center + i]) {
      if (!dueOn(d)) return d;
      if (dueOn(d) < dueOn(best)) best = d;
    }
  }
  return best;
}

/**
 * A new card's ease from the cards of its note that have a schedule: their
 * average, weighted towards the base ease when there are few of them.
 */
export function noteCardEase(eases: number[], baseEase: number): number | null {
  if (!eases.length) return null;
  const avg = eases.reduce((a, b) => a + b, 0) / eases.length;
  const w = Math.min(1, Math.log(eases.length + 0.5) / Math.log(64));
  return avg * w + baseEase * (1 - w);
}

// ---------- Note review ----------

export interface NoteSchedule { due: string; interval: number; ease: number }

/** A note's `sr-due`, `sr-interval` and `sr-ease` front matter. */
export function noteScheduleOf(props: Record<string, string | string[]>): NoteSchedule | null {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.toString().trim().replace(/^["']|["']$/g, "");
  const due = first(props["sr-due"]);
  const interval = parseFloat(first(props["sr-interval"]) ?? "");
  const ease = parseFloat(first(props["sr-ease"]) ?? "");
  if (!due || !Number.isFinite(interval) || !Number.isFinite(ease)) return null;
  // The plugin's own date format, and older ones (DD-MM-YYYY, ddd MMM DD YYYY).
  let key = due;
  const dmy = due.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (dmy) key = `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) {
    const t = Date.parse(due);
    if (!Number.isFinite(t)) return null;
    key = dateKey(t);
  }
  return { due: key, interval, ease };
}

/**
 * Page rank of each note in a link graph (links counted per pair), scaled
 * like the plugin's (×10 000). Notes without outgoing links share their rank.
 */
export function pageRanks(links: Map<string, Map<string, number>>, damping = 0.85, epsilon = 1e-6): Map<string, number> {
  const nodes = new Set<string>();
  for (const [from, to] of links) { nodes.add(from); for (const t of to.keys()) nodes.add(t); }
  const list = [...nodes];
  const n = list.length;
  const out = new Map<string, number>();
  if (!n) return out;
  const weightOut = new Map<string, number>();
  for (const [from, to] of links) weightOut.set(from, [...to.values()].reduce((a, b) => a + b, 0));
  let rank = new Map(list.map((k) => [k, 1 / n]));
  for (let iter = 0; iter < 100; iter++) {
    let dangling = 0;
    for (const k of list) if (!weightOut.get(k)) dangling += rank.get(k)!;
    const next = new Map(list.map((k) => [k, (1 - damping) / n + (damping * dangling) / n]));
    for (const [from, to] of links) {
      const total = weightOut.get(from) || 0;
      if (!total) continue;
      const r = rank.get(from)!;
      for (const [t, w] of to) next.set(t, next.get(t)! + (damping * r * w) / total);
    }
    let delta = 0;
    for (const k of list) delta += Math.abs(next.get(k)! - rank.get(k)!);
    rank = next;
    if (delta < epsilon) break;
  }
  for (const k of list) out.set(k, rank.get(k)! * 10000);
  return out;
}

/**
 * A note's first ease, as the plugin works it out: from the eases of the
 * notes it links with (weighted by their page rank), mixed with the base
 * ease, then averaged with the ease of the note's own cards.
 */
export function newNoteEase(
  path: string,
  incoming: Map<string, Map<string, number>>,
  outgoing: Map<string, number>,
  ranks: Map<string, number>,
  easeOf: (path: string) => number | null,
  p: { baseEase: number; maxLinkFactor?: number },
): number {
  let linkTotal = 0;
  let pgTotal = 0;
  let count = 0;
  const add = (other: string, n: number) => {
    const e = easeOf(other);
    if (!e) return;
    const pr = ranks.get(other) ?? 0;
    linkTotal += n * pr * e;
    pgTotal += pr * n;
    count += n;
  };
  for (const [from, n] of incoming.get(path) ?? []) add(from, n);
  for (const [to, n] of outgoing) add(to, n);
  const factor = (p.maxLinkFactor ?? 1) * Math.min(1, Math.log(count + 0.5) / Math.log(64));
  let ease = (1 - factor) * p.baseEase + (count > 0 && pgTotal > 0 ? (factor * linkTotal) / pgTotal : factor * p.baseEase);
  const own = easeOf(path);
  if (own) ease = (ease + own) / 2;
  return Math.round(ease);
}

// ---------- The plugin's settings file ----------

/** What the plugin's `data.json` says, in NoSidian's terms. */
export interface OsrImport {
  syntax: OsrSyntax;
  algorithm: "osr" | "fsrs";
  params: OsrParams;
  desiredRetention: number;
  burySiblings: boolean;
  order: "due-first" | "due-first-random" | "new-first" | "new-first-random" | "random";
  dayStartHour: number;
  sameLine: boolean;
  callouts: boolean;
  showContext: boolean;
  buttonDelayMs: number;
  ratingLabels: { 1?: string; 2?: string; 3?: string; 4?: string };
  foldersAsDecks: boolean;
  noteReview: { tags: string[]; ignoreTags: string[]; ignoreFolders: string[]; autoNext: boolean; random: boolean; maxDays: number };
}

const strList = (v: unknown, fallback: string[]): string[] =>
  Array.isArray(v) ? v.map((x) => String(x).trim().replace(/^#/, "")).filter(Boolean) : typeof v === "string" ? v.split(/[\s,]+/).map((x) => x.replace(/^#/, "")).filter(Boolean) : fallback;
const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : fallback);
const str = (v: unknown, fallback: string) => (typeof v === "string" ? v : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);

/** Read the plugin's `data.json` (its `settings`), filling gaps with the plugin's defaults. */
export function readOsrSettings(data: unknown): OsrImport {
  const root = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const s = (root.settings && typeof root.settings === "object" ? root.settings : root) as Record<string, unknown>;
  let clozePatterns: string[];
  if (Array.isArray(s.clozePatterns)) clozePatterns = s.clozePatterns.map(String).filter((x) => x.trim());
  else {
    clozePatterns = [];
    if (bool(s.convertHighlightsToClozes, true)) clozePatterns.push(HIGHLIGHT_CLOZE);
    if (bool(s.convertBoldTextToClozes, false)) clozePatterns.push(BOLD_CLOZE);
    if (bool(s.convertCurlyBracketsToClozes, false)) clozePatterns.push(CURLY_CLOZE);
  }
  const orderMap: Record<string, OsrImport["order"]> = {
    NewFirstSequential: "new-first", NewFirstRandom: "new-first-random",
    DueFirstSequential: "due-first", DueFirstRandom: "due-first-random", EveryCardRandomDeckAndCard: "random",
  };
  const start = str(s.startOfDay, "00:00:00").split(":");
  const hour = Math.min(23, Math.max(0, parseInt(start[0] ?? "0") || 0));
  const label = (k: string, def: string) => { const v = str(s[k], "").trim(); return v && v !== def ? v : undefined; };
  return {
    syntax: {
      single: str(s.singleLineCardSeparator, "::") || "::",
      singleRev: str(s.singleLineReversedCardSeparator, ":::") || ":::",
      multi: str(s.multilineCardSeparator, "?") || "?",
      multiRev: str(s.multilineReversedCardSeparator, "??") || "??",
      endMarker: str(s.multilineCardEndMarker, ""),
      clozePatterns,
      flashcardTags: strList(s.flashcardTags, ["flashcards"]),
      ignoreTags: strList(s.flashcardTagsToIgnore, []),
    },
    algorithm: str(s.algorithm, "SM-2-OSR") === "FSRS" ? "fsrs" : "osr",
    params: {
      baseEase: num(s.baseEase, 250),
      hardFactor: num(s.lapsesIntervalChange, 0.5),
      easyBonus: num(s.easyBonus, 1.3),
      maxInterval: num(s.maximumInterval, 36525),
      loadBalance: bool(s.loadBalance, true),
    },
    desiredRetention: num(s.fsrsDesiredRetention, 0.9),
    burySiblings: bool(s.burySiblingCards, false),
    order: orderMap[str(s.flashcardCardOrder, "DueFirstRandom")] ?? (s.randomizeCardOrder === false ? "due-first" : "due-first-random"),
    dayStartHour: hour,
    sameLine: bool(s.cardCommentOnSameLine, false),
    callouts: bool(s.useCalloutsForSchedulingComments, false),
    showContext: bool(s.showContextInCards, true),
    buttonDelayMs: Math.max(0, num(s.reviewButtonDelay, 0)),
    ratingLabels: { 1: label("flashcardAgainText", "Reset"), 2: label("flashcardHardText", "Hard"), 3: label("flashcardGoodText", "Good"), 4: label("flashcardEasyText", "Easy") },
    foldersAsDecks: bool(s.convertFoldersToDecks, false),
    noteReview: {
      tags: strList(s.tagsToReview, ["review"]),
      ignoreTags: strList(s.noteTagsToIgnore, []),
      ignoreFolders: strList(s.noteFoldersToIgnore, []).filter((f) => f !== "**/*.excalidraw.md"),
      autoNext: bool(s.autoNextNote, false),
      random: bool(s.openRandomNote, false),
      maxDays: num(s.maxNDaysNotesReviewQueue, 365),
    },
  };
}

/** Whole days from `from` to `to` (local dates). */
export function daysBetween(from: number, to: number): number {
  return Math.round((dateMs(dateKey(to)) - dateMs(dateKey(from))) / DAY);
}
