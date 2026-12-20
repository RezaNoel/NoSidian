import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card, type FSRS, type Grade } from 'ts-fsrs';
import { dateKey, dateMs, osrSchedule, type SrSchedule } from './osr';
import type {
  DeckPreset,
  SRSAlgorithm,
  Flashcard,
  FlashcardReviewLog,
  Note,
  SRSCardState,
  SRSRating,
  StreakFreezeConfig
} from './types';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const MINUTE_MS = 60 * 1000;

// ---------- Day boundary ----------

let dayStartHour = 0;
/** The hour a new study day starts (0–23), like the plugin's "start of day". */
export function setDayStartHour(h: number): void {
  dayStartHour = Math.min(23, Math.max(0, Math.floor(h) || 0));
}
export const getDayStartHour = () => dayStartHour;

/** When the current study day began. */
export function startOfStudyDay(now = Date.now()): number {
  const d = new Date(now);
  if (d.getHours() < dayStartHour) d.setDate(d.getDate() - 1);
  d.setHours(dayStartHour, 0, 0, 0);
  return d.getTime();
}

/** The last moment of the current study day. */
export function getEndOfDayTs(now = Date.now()): number {
  const d = new Date(startOfStudyDay(now));
  d.setDate(d.getDate() + 1);
  return d.getTime() - 1;
}

// ---------- Presets ----------

export const DEFAULT_DECK_PRESET: DeckPreset = {
  id: 'default',
  name: 'Balanced Mastery',
  algorithm: 'fsrs',
  newPerDay: 20,
  reviewsPerDay: 120,
  difficultyMultiplier: 1.0,
  order: 'due-first',
  leechThreshold: 5,
  fuzzEnabled: true,
  loadBalanceEnabled: true,
  burySiblings: true,
  desiredRetention: 0.9,
  maxIntervalDays: 36500
};

/** "No limit" for the cards per day. */
export const NO_LIMIT = 9999;

export const BUILTIN_PRESETS: DeckPreset[] = [
  DEFAULT_DECK_PRESET,
  {
    id: 'medical-intensive',
    name: 'Medical / Exam Intensive (FSRS)',
    algorithm: 'fsrs',
    newPerDay: 45,
    reviewsPerDay: 250,
    difficultyMultiplier: 0.88,
    order: 'due-first',
    leechThreshold: 6,
    fuzzEnabled: true,
    loadBalanceEnabled: true,
    burySiblings: true,
    desiredRetention: 0.92,
    maxIntervalDays: 36500
  },
  {
    id: 'language-classic',
    name: 'Language Fluency (SM-2)',
    algorithm: 'sm2',
    newPerDay: 25,
    reviewsPerDay: 150,
    difficultyMultiplier: 1.0,
    order: 'new-first',
    leechThreshold: 4,
    fuzzEnabled: true,
    loadBalanceEnabled: true,
    burySiblings: true,
    maxIntervalDays: 36500
  },
  {
    // Works like the Obsidian Spaced Repetition plugin: its SM-2, no daily
    // limits, no leeches, load balancing instead of random fuzz.
    id: 'obsidian-sr',
    name: 'Obsidian Spaced Repetition',
    algorithm: 'osr',
    newPerDay: NO_LIMIT,
    reviewsPerDay: NO_LIMIT,
    difficultyMultiplier: 1.0,
    order: 'due-first-random',
    leechThreshold: 0,
    fuzzEnabled: false,
    loadBalanceEnabled: true,
    burySiblings: false,
    desiredRetention: 0.9,
    maxIntervalDays: 36525,
    baseEase: 250,
    hardFactor: 0.5,
    easyBonus: 1.3
  }
];

export function createInitialSRSState(
  cardId: string,
  algorithm: SRSAlgorithm = 'fsrs',
  now = Date.now(),
  partial?: Partial<SRSCardState>
): SRSCardState {
  return {
    cardId,
    algorithm,
    reps: 0,
    lapses: 0,
    intervalDays: 0,
    ease: 2.5,
    stability: 0,
    difficulty: 5.0,
    dueAt: now,
    lastReviewedAt: 0,
    avgTimeMs: 0,
    reviewCount: 0,
    updatedAt: now,
    ...partial
  };
}

function deterministicFuzz(cardId: string, reps: number, intervalDays: number): number {
  if (intervalDays < 4) return intervalDays;
  let h = 0;
  const seed = `${cardId}:${reps}`;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) | 0;
  }
  const pct = ((Math.abs(h) % 11) - 5) / 100; // -5% .. +5%
  return Math.max(1, intervalDays * (1 + pct));
}

/** Cards due on each study day (counted from today), for load balancing. */
function dueCounter(allStates: Record<string, SRSCardState>, now: number): (day: number) => number {
  const today = startOfStudyDay(now);
  const counts = new Map<number, number>();
  for (const st of Object.values(allStates)) {
    if (st.suspended || !st.reps) continue;
    const d = Math.floor((st.dueAt - today) / DAY_MS);
    counts.set(d, (counts.get(d) || 0) + 1);
  }
  return (day) => counts.get(day) || 0;
}

function loadBalanceDays(targetDays: number, allStates: Record<string, SRSCardState>, now: number): number {
  if (targetDays < 3) return targetDays;
  const dueOn = dueCounter(allStates, now);
  const window = targetDays >= 14 ? [-2, -1, 0, 1, 2] : [-1, 0, 1];
  let bestOffset = 0;
  let bestCount = dueOn(targetDays);
  for (const off of window) {
    const c = dueOn(targetDays + off);
    if (c < bestCount) {
      bestCount = c;
      bestOffset = off;
    }
  }
  return Math.max(1, targetDays + bestOffset);
}

// ---------- FSRS (ts-fsrs, the same library the Obsidian plugin uses) ----------

const fsrsCache = new Map<string, FSRS>();
function fsrsFor(preset: DeckPreset): FSRS {
  const retention = Math.min(0.99, Math.max(0.7, preset.desiredRetention ?? 0.9));
  const max = Math.max(1, preset.maxIntervalDays ?? 36500);
  const key = `${retention}:${max}`;
  let f = fsrsCache.get(key);
  if (!f) {
    f = fsrs(generatorParameters({ request_retention: retention, maximum_interval: max, enable_fuzz: false, enable_short_term: true }));
    fsrsCache.set(key, f);
  }
  return f;
}

/** A plugin-style ease (130–370 %) as an FSRS difficulty (1–10), and back. */
export const easeToDifficulty = (ease: number) => Math.min(10, Math.max(1, 10 - ((Math.min(370, Math.max(130, ease)) - 130) / 240) * 9));
export const difficultyToEase = (d: number) => Math.round(130 + ((10 - Math.min(10, Math.max(1, d))) / 9) * 240);

function toFsrsCard(st: SRSCardState | undefined, now: number): Card {
  if (!st || (st.reps === 0 && !st.fsrsState)) return createEmptyCard(new Date(now));
  const interval = Math.max(0, st.intervalDays);
  const last = st.lastReviewedAt > 0 ? st.lastReviewedAt : st.dueAt - interval * DAY_MS;
  // States from SM-2 (or the old built-in FSRS) carry on as review cards.
  const fromEase = st.algorithm !== 'fsrs' || !st.stability;
  const state = st.fsrsState ?? (interval < 1 ? State.Relearning : State.Review);
  return {
    due: new Date(st.dueAt),
    stability: fromEase ? Math.max(0.1, interval) : Math.max(0.01, st.stability),
    difficulty: fromEase ? easeToDifficulty(st.ease * 100) : Math.min(10, Math.max(1, st.difficulty)),
    elapsed_days: Math.max(0, Math.floor((now - last) / DAY_MS)),
    scheduled_days: Math.round(interval),
    learning_steps: st.learningSteps ?? 0,
    reps: Math.max(1, st.reps),
    lapses: st.lapses,
    state,
    last_review: new Date(last)
  };
}

const FSRS_GRADE: Record<SRSRating, Grade> = { 1: Rating.Again, 2: Rating.Hard, 3: Rating.Good, 4: Rating.Easy };

// ---------- The scheduler ----------

export interface ScheduleOptions {
  /** Plugin SM-2: a new card's ease from the other cards of its note (percent). */
  noteEase?: number | null;
}

export function scheduleCardReview(
  prevState: SRSCardState | undefined,
  cardId: string,
  rating: SRSRating,
  preset: DeckPreset,
  now = Date.now(),
  allStates: Record<string, SRSCardState> = {},
  durationMs = 4000,
  opts: ScheduleOptions = {}
): SRSCardState {
  const algo = preset.algorithm;
  const st = prevState ? { ...prevState } : createInitialSRSState(cardId, algo, now);
  const wasNew = !prevState || prevState.reps === 0;
  st.algorithm = algo;
  const maxDays = Math.max(1, preset.maxIntervalDays ?? 36500);

  let nextIntervalDays = 0;
  /** Set when the algorithm fixes the due time itself (FSRS learning steps, plugin dates). */
  let dueAt: number | null = null;

  if (algo === 'sm2') {
    const qMap: Record<SRSRating, number> = { 1: 1, 2: 3, 3: 4, 4: 5 };
    const q = qMap[rating];
    if (rating === 1) {
      st.reps = 0;
      st.lapses += 1;
      nextIntervalDays = 10 / (24 * 60); // 10 minutes
      st.ease = Math.max(1.3, st.ease - 0.2);
    } else {
      if (st.reps === 0) {
        nextIntervalDays = rating === 2 ? 0.5 : rating === 3 ? 1 : 4;
      } else if (st.reps === 1) {
        nextIntervalDays = rating === 2 ? 3 : rating === 3 ? 6 : 8;
      } else {
        const mult = rating === 2 ? 1.2 : rating === 3 ? st.ease : st.ease * 1.3;
        nextIntervalDays = Math.max(1, st.intervalDays * mult);
      }
      st.reps += 1;
      st.ease = Math.max(1.3, st.ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
    }
    st.stability = nextIntervalDays;
    st.difficulty = easeToDifficulty(st.ease * 100);
  } else if (algo === 'osr') {
    const params = {
      baseEase: preset.baseEase ?? 250,
      hardFactor: preset.hardFactor ?? 0.5,
      easyBonus: preset.easyBonus ?? 1.3,
      maxInterval: maxDays,
      loadBalance: preset.loadBalanceEnabled
    };
    const response = rating === 4 ? 'easy' : rating === 3 ? 'good' : rating === 2 ? 'hard' : 'again';
    const today = startOfStudyDay(now);
    const startEase = wasNew ? Math.round(opts.noteEase || params.baseEase) : Math.round(st.ease * 100);
    const interval = wasNew ? 1 : st.intervalDays;
    const late = wasNew ? 0 : Math.max(0, Math.floor((today - startOfStudyDay(st.dueAt)) / DAY_MS));
    const res = osrSchedule(response, interval, startEase, late, params, dueCounter(allStates, now));
    st.ease = res.ease / 100;
    nextIntervalDays = res.interval;
    if (rating === 1) {
      st.lapses += 1;
      st.reps = Math.max(1, st.reps);
    } else st.reps += 1;
    st.stability = Math.max(0.1, res.interval);
    st.difficulty = easeToDifficulty(res.ease);
    // The plugin schedules by date: today plus the interval (whole days).
    const d = new Date(today);
    d.setDate(d.getDate() + Math.round(res.interval));
    dueAt = d.getTime();
  } else {
    const f = fsrsFor(preset);
    const rec = f.next(toFsrsCard(prevState, now), new Date(now), FSRS_GRADE[rating]);
    const c = rec.card;
    st.stability = c.stability;
    st.difficulty = c.difficulty;
    st.reps = c.reps;
    st.lapses = c.lapses;
    st.fsrsState = c.state;
    st.learningSteps = c.learning_steps;
    st.ease = difficultyToEase(c.difficulty) / 100;
    dueAt = c.due.getTime();
    nextIntervalDays = Math.max(0, (dueAt - now) / DAY_MS);
    if (c.state === State.Review && nextIntervalDays >= 1) {
      // Long intervals take the preset's multiplier, fuzz and load balancing below.
      nextIntervalDays = c.scheduled_days;
      dueAt = null;
    }
  }

  if (dueAt === null) {
    // Apply deck preset difficulty multiplier for intervals >= 0.5 day
    if (nextIntervalDays >= 0.4) {
      nextIntervalDays = Math.max(0.5, nextIntervalDays * preset.difficultyMultiplier);
    }
    if (preset.fuzzEnabled && nextIntervalDays >= 4) {
      nextIntervalDays = deterministicFuzz(cardId, st.reps, nextIntervalDays);
    }
    if (preset.loadBalanceEnabled && nextIntervalDays >= 3) {
      nextIntervalDays = loadBalanceDays(Math.round(nextIntervalDays), allStates, now);
    }
    nextIntervalDays = Math.min(nextIntervalDays, maxDays);
    dueAt = now + nextIntervalDays * DAY_MS;
  }

  const isLeech = preset.leechThreshold > 0 && st.lapses >= preset.leechThreshold;
  st.leech = isLeech;
  if (isLeech && rating === 1) {
    st.suspended = true;
  }

  st.intervalDays = nextIntervalDays;
  st.lastReviewedAt = now;
  st.dueAt = dueAt;
  st.reviewCount += 1;
  st.avgTimeMs =
    st.reviewCount === 1
      ? durationMs
      : Math.round((st.avgTimeMs * (st.reviewCount - 1) + durationMs) / st.reviewCount);
  st.updatedAt = now;

  return st;
}

// ---------- Obsidian `<!--SR:-->` schedules ----------

/** A state from a schedule the Obsidian plugin wrote in a note. */
export function stateFromSr(s: SrSchedule, cardId: string, now = Date.now()): SRSCardState {
  if (s.kind === 'sm2') {
    const due = dateMs(s.due) + dayStartHour * 3_600_000;
    const interval = Math.max(0, s.interval);
    return createInitialSRSState(cardId, 'osr', now, {
      reps: Math.max(1, Math.round(Math.log2(interval + 1))),
      intervalDays: interval,
      ease: s.ease / 100,
      stability: Math.max(0.1, interval),
      difficulty: easeToDifficulty(s.ease),
      dueAt: due,
      lastReviewedAt: due - interval * DAY_MS,
      updatedAt: due - interval * DAY_MS
    });
  }
  const last = s.lastReview ?? s.due - s.interval * DAY_MS;
  return createInitialSRSState(cardId, 'fsrs', now, {
    reps: s.reps,
    lapses: s.lapses,
    intervalDays: s.interval,
    ease: difficultyToEase(s.difficulty) / 100,
    stability: s.stability,
    difficulty: s.difficulty,
    dueAt: s.due,
    lastReviewedAt: last,
    updatedAt: last,
    fsrsState: s.state,
    learningSteps: s.learningSteps
  });
}

/** The schedule to write in a note for a state, in the plugin's format for its algorithm. */
export function srFromState(st: SRSCardState | undefined): SrSchedule | null {
  if (!st || st.reps === 0 && !st.fsrsState) return null;
  if (st.algorithm === 'fsrs') {
    return {
      kind: 'fsrs',
      due: st.dueAt,
      interval: Math.round(st.intervalDays * 1000) / 1000,
      stability: Math.round(st.stability * 10000) / 10000,
      difficulty: Math.round(st.difficulty * 10000) / 10000,
      state: st.fsrsState ?? (st.intervalDays < 1 ? State.Relearning : State.Review),
      reps: st.reps,
      lapses: st.lapses,
      learningSteps: st.learningSteps ?? 0,
      lastReview: st.lastReviewedAt || null
    };
  }
  return {
    kind: 'sm2',
    due: dateKey(st.dueAt - dayStartHour * 3_600_000),
    interval: Math.round(st.intervalDays * 10) / 10,
    ease: Math.round(st.ease * 100)
  };
}

export function formatIntervalShort(days: number): string {
  if (days <= 0) return 'Now';
  const mins = Math.round(days * 24 * 60);
  if (mins < 60) return `${Math.max(1, mins)}m`;
  const hrs = Math.round(days * 24);
  if (hrs < 24) return `${hrs}h`;
  const d = Math.round(days);
  if (d < 30) return `${d}d`;
  if (d < 365) return `${(d / 30).toFixed(1)}mo`;
  return `${(d / 365).toFixed(1)}y`;
}

export function previewRatingIntervals(
  prevState: SRSCardState | undefined,
  cardId: string,
  preset: DeckPreset,
  now = Date.now(),
  allStates: Record<string, SRSCardState> = {},
  opts: ScheduleOptions = {}
): Record<SRSRating, string> {
  const noLoadPreset = { ...preset, loadBalanceEnabled: false, fuzzEnabled: false };
  const show = (r: SRSRating) => {
    const st = scheduleCardReview(prevState, cardId, r, noLoadPreset, now, allStates, 4000, opts);
    // Date-based schedules (the plugin's SM-2) show the days until they come due.
    return formatIntervalShort(preset.algorithm === 'osr' ? Math.max(0, st.intervalDays) : Math.max(0, (st.dueAt - now) / DAY_MS));
  };
  return { 1: show(1), 2: show(2), 3: show(3), 4: show(4) };
}

export function isCardDue(state: SRSCardState | undefined, now = Date.now()): boolean {
  if (!state) return true;
  if (state.suspended) return false;
  if (state.buriedUntil && state.buriedUntil > now) return false;
  return state.dueAt <= now;
}

export function isCardLockedByDependency(
  card: Flashcard,
  allCards: Flashcard[],
  states: Record<string, SRSCardState>
): { locked: boolean; unmet: string[] } {
  if (!card.dependencies.length) return { locked: false, unmet: [] };
  const unmet: string[] = [];
  for (const dep of card.dependencies) {
    const cleanDep = dep.replace(/^\^/, '').toLowerCase();
    const prereqs = allCards.filter(
      c =>
        c.id !== card.id &&
        (c.blockId?.toLowerCase() === cleanDep ||
          c.sourceName.toLowerCase() === cleanDep ||
          c.sourcePath.toLowerCase() === cleanDep)
    );
    if (prereqs.length > 0) {
      const mastered = prereqs.every(p => {
        const st = states[p.id];
        return st && st.reps >= 1 && st.intervalDays >= 1;
      });
      if (!mastered) unmet.push(dep);
    }
  }
  return { locked: unmet.length > 0, unmet };
}

export interface DiffSegment {
  text: string;
  status: 'match' | 'missing' | 'extra';
}

export function diffTypedAnswer(
  typed: string,
  expected: string,
  opts: { ignoreCase: boolean; ignorePunctuation: boolean; ignoreDiacritics: boolean }
): { accuracy: number; isExact: boolean; segments: DiffSegment[] } {
  const normalize = (s: string) => {
    let out = s.trim();
    if (opts.ignoreDiacritics) {
      out = out.normalize('NFD').replace(/[\u0300-\u036f\u064B-\u065F\u0670]/g, '');
    }
    if (opts.ignorePunctuation) {
      out = out.replace(/[^\p{L}\p{N}\s]/gu, '');
    }
    if (opts.ignoreCase) {
      out = out.toLowerCase();
    }
    return out.replace(/\s+/g, ' ').trim();
  };

  const cleanExpected = expected.replace(/==|\*\*|`/g, '');
  const normTyped = normalize(typed);
  const normExpected = normalize(cleanExpected);

  if (normTyped === normExpected) {
    return {
      accuracy: 100,
      isExact: true,
      segments: [{ text: cleanExpected, status: 'match' }]
    };
  }

  const a = normTyped.split(' ').filter(Boolean);
  const b = normExpected.split(' ').filter(Boolean);
  const expectedDisplayWords = cleanExpected.split(/\s+/).filter(Boolean);

  const segments: DiffSegment[] = [];
  let matches = 0;
  const maxLen = Math.max(a.length, b.length, 1);

  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const tw = a[i];
    const ew = b[i];
    const disp = expectedDisplayWords[i] || ew || '';
    if (tw && ew && tw === ew) {
      matches++;
      segments.push({ text: disp, status: 'match' });
    } else {
      if (tw && !b.includes(tw)) {
        segments.push({ text: tw, status: 'extra' });
      }
      if (ew) {
        segments.push({ text: disp, status: 'missing' });
      }
    }
  }

  const accuracy = Math.round((matches / maxLen) * 100);
  return { accuracy, isExact: false, segments };
}

export interface ContributionDay {
  date: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export function computeContributionHeatmap(
  logs: FlashcardReviewLog[],
  days = 140,
  now = Date.now()
): ContributionDay[] {
  const counts = new Map<string, number>();
  logs.forEach(l => {
    const key = new Date(l.timestamp).toISOString().slice(0, 10);
    counts.set(key, (counts.get(key) || 0) + 1);
  });

  const out: ContributionDay[] = [];
  for (let d = days - 1; d >= 0; d--) {
    const date = new Date(now - d * DAY_MS).toISOString().slice(0, 10);
    const count = counts.get(date) || 0;
    const level: 0 | 1 | 2 | 3 | 4 =
      count === 0 ? 0 : count < 5 ? 1 : count < 15 ? 2 : count < 30 ? 3 : 4;
    out.push({ date, count, level });
  }
  return out;
}

export function computeStreakWithFreeze(
  logs: FlashcardReviewLog[],
  freezeConfig: StreakFreezeConfig,
  now = Date.now()
): { currentStreak: number; longestStreak: number; freezesUsedThisWeek: number } {
  const activeDates = new Set(logs.map(l => new Date(l.timestamp).toISOString().slice(0, 10)));
  let currentStreak = 0;
  let longestStreak = 0;
  let running = 0;
  let freezesLeft = freezeConfig.freezeDaysPerWeek;
  let freezesUsed = 0;

  for (let d = 0; d < 180; d++) {
    const dt = new Date(now - d * DAY_MS);
    const iso = dt.toISOString().slice(0, 10);
    const weekday = dt.getDay();

    if (activeDates.has(iso)) {
      running++;
      longestStreak = Math.max(longestStreak, running);
    } else if (freezeConfig.restWeekdays.includes(weekday)) {
      // Scheduled rest day preserves streak
      continue;
    } else if (d === 0) {
      // Today hasn't been studied yet; don't break yesterday's active streak
      continue;
    } else if (freezesLeft > 0) {
      freezesLeft--;
      freezesUsed++;
      continue;
    } else {
      if (currentStreak === 0) currentStreak = running;
      running = 0;
    }

    if (d % 7 === 6) {
      freezesLeft = freezeConfig.freezeDaysPerWeek;
    }
  }
  if (currentStreak === 0) currentStreak = running;
  return { currentStreak, longestStreak, freezesUsedThisWeek: freezesUsed };
}

export function computeTrueRetention(logs: FlashcardReviewLog[]): {
  rate: number;
  passed: number;
  total: number;
} {
  const nonCram = logs.filter(l => !l.cram);
  if (nonCram.length === 0) return { rate: 0, passed: 0, total: 0 };
  const passed = nonCram.filter(l => l.rating >= 2).length;
  return {
    rate: Math.round((passed / nonCram.length) * 100),
    passed,
    total: nonCram.length
  };
}

export function computeWorkloadForecast(
  cards: Flashcard[],
  states: Record<string, SRSCardState>,
  days = 30,
  now = Date.now()
): Array<{ dayOffset: number; label: string; count: number }> {
  const buckets = new Array<number>(days).fill(0);
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);

  cards.forEach(c => {
    const st = states[c.id];
    if (st?.suspended) return;
    const due = st ? st.dueAt : now;
    const diff = Math.max(0, Math.floor((due - startOfToday) / DAY_MS));
    if (diff < days) {
      buckets[diff]++;
    }
  });

  return buckets.map((count, dayOffset) => {
    const d = new Date(startOfToday + dayOffset * DAY_MS);
    return {
      dayOffset,
      label: dayOffset === 0 ? 'Today' : `${d.getMonth() + 1}/${d.getDate()}`,
      count
    };
  });
}

export function computeTagBreakdown(
  cards: Flashcard[],
  states: Record<string, SRSCardState>
): Array<{ tag: string; total: number; due: number; lapses: number; avgTimeSec: number }> {
  const map = new Map<
    string,
    { total: number; due: number; lapses: number; timeSum: number; timeCnt: number }
  >();
  const now = Date.now();

  cards.forEach(c => {
    const st = states[c.id];
    const tags = c.tags.length ? c.tags : [c.folder];
    tags.forEach(tg => {
      const cur = map.get(tg) || { total: 0, due: 0, lapses: 0, timeSum: 0, timeCnt: 0 };
      cur.total++;
      if (isCardDue(st, now)) cur.due++;
      if (st) {
        cur.lapses += st.lapses;
        if (st.avgTimeMs > 0) {
          cur.timeSum += st.avgTimeMs;
          cur.timeCnt++;
        }
      }
      map.set(tg, cur);
    });
  });

  return [...map.entries()]
    .map(([tag, v]) => ({
      tag,
      total: v.total,
      due: v.due,
      lapses: v.lapses,
      avgTimeSec: v.timeCnt ? Number((v.timeSum / v.timeCnt / 1000).toFixed(1)) : 0
    }))
    .sort((a, b) => b.total - a.total);
}

export function computeNoteCardHeatmap(
  notes: Note[],
  cards: Flashcard[],
  states: Record<string, SRSCardState>,
  now = Date.now()
): Record<string, { total: number; due: number; leeches: number; masteryRatio: number }> {
  const out: Record<string, { total: number; due: number; leeches: number; masteryRatio: number }> = {};
  notes.forEach(n => {
    const noteCards = cards.filter(c => c.sourcePath === n.path);
    if (noteCards.length === 0) {
      out[n.path] = { total: 0, due: 0, leeches: 0, masteryRatio: 1 };
      return;
    }
    let due = 0;
    let leeches = 0;
    let mastered = 0;
    noteCards.forEach(c => {
      const st = states[c.id];
      if (isCardDue(st, now)) due++;
      if (st?.leech) leeches++;
      if (st && st.reps >= 2 && !isCardDue(st, now)) mastered++;
    });
    out[n.path] = {
      total: noteCards.length,
      due,
      leeches,
      masteryRatio: mastered / noteCards.length
    };
  });
  return out;
}

export function mergeSrsSyncData(
  localStates: Record<string, SRSCardState>,
  remoteStates: Record<string, SRSCardState>,
  localLogs: FlashcardReviewLog[],
  remoteLogs: FlashcardReviewLog[]
): {
  mergedStates: Record<string, SRSCardState>;
  mergedLogs: FlashcardReviewLog[];
  conflictsResolved: number;
} {
  const mergedStates: Record<string, SRSCardState> = { ...localStates };
  let conflictsResolved = 0;

  Object.entries(remoteStates).forEach(([cardId, rState]) => {
    const lState = mergedStates[cardId];
    if (!lState) {
      mergedStates[cardId] = rState;
    } else if (rState.updatedAt !== lState.updatedAt) {
      conflictsResolved++;
      if (rState.updatedAt > lState.updatedAt) {
        mergedStates[cardId] = rState;
      }
    }
  });

  const logMap = new Map<string, FlashcardReviewLog>();
  localLogs.forEach(l => logMap.set(l.id, l));
  remoteLogs.forEach(l => {
    if (!logMap.has(l.id)) logMap.set(l.id, l);
  });

  const mergedLogs = [...logMap.values()].sort((a, b) => a.timestamp - b.timestamp);
  return { mergedStates, mergedLogs, conflictsResolved };
}

export function computeFsrsRetrievability(elapsedDays: number, stability: number): number {
  return Math.pow(1 + Math.max(0, elapsedDays) / (9 * Math.max(0.4, stability)), -1);
}

export interface FsrsRetentionMetrics {
  trueRetentionRate: number;
  passedReviews: number;
  totalReviews: number;
  avgRetrievability: number | null;
  avgStabilityDays: number;
  targetRetention: number;
  matureCount: number;
  learningCount: number;
  newCount: number;
  dueNowCount: number;
  ratingCounts: { again: number; hard: number; good: number; easy: number };
}

export function computeFsrsRetentionMetrics(
  cards: Flashcard[],
  states: Record<string, SRSCardState>,
  logs: FlashcardReviewLog[],
  now = Date.now()
): FsrsRetentionMetrics {
  const tr = computeTrueRetention(logs);
  const nonCramLogs = logs.filter(l => !l.cram);
  const ratingCounts = { again: 0, hard: 0, good: 0, easy: 0 };
  nonCramLogs.forEach(l => {
    if (l.rating === 1) ratingCounts.again++;
    else if (l.rating === 2) ratingCounts.hard++;
    else if (l.rating === 3) ratingCounts.good++;
    else if (l.rating === 4) ratingCounts.easy++;
  });

  let rSum = 0;
  let rCnt = 0;
  let stabSum = 0;
  let matureCount = 0;
  let learningCount = 0;
  let newCount = 0;
  let dueNowCount = 0;

  cards.forEach(c => {
    const st = states[c.id];
    if (st?.suspended) return;
    if (isCardDue(st, now)) dueNowCount++;

    if (!st || st.reps === 0) {
      newCount++;
      return;
    }

    if (st.stability >= 21) matureCount++;
    else learningCount++;

    if (st.stability > 0 && st.lastReviewedAt > 0) {
      const elapsedDays = Math.max(0, (now - st.lastReviewedAt) / DAY_MS);
      rSum += computeFsrsRetrievability(elapsedDays, st.stability);
      stabSum += st.stability;
      rCnt++;
    }
  });

  return {
    trueRetentionRate: tr.rate,
    passedReviews: tr.passed,
    totalReviews: tr.total,
    avgRetrievability: rCnt > 0 ? Math.round((rSum / rCnt) * 100) : null,
    avgStabilityDays: rCnt > 0 ? Number((stabSum / rCnt).toFixed(1)) : 0,
    targetRetention: 90,
    matureCount,
    learningCount,
    newCount,
    dueNowCount,
    ratingCounts
  };
}

export interface FsrsForecastDay {
  dayOffset: number;
  label: string;
  scheduled: number;
  projected: number;
  total: number;
}

export function computeFsrsWorkloadForecast(
  cards: Flashcard[],
  states: Record<string, SRSCardState>,
  preset: DeckPreset,
  days = 30,
  now = Date.now()
): {
  days: FsrsForecastDay[];
  totalScheduled: number;
  totalProjected: number;
  totalReviews: number;
  peakCount: number;
  peakLabel: string;
} {
  const scheduled = new Array<number>(days).fill(0);
  const projected = new Array<number>(days).fill(0);
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  const fsrsSimPreset: DeckPreset = {
    ...preset,
    algorithm: 'fsrs',
    fuzzEnabled: false,
    loadBalanceEnabled: false
  };

  cards.forEach(c => {
    const st = states[c.id];
    if (st?.suspended) return;

    const firstDueTs = st ? st.dueAt : now;
    const firstOffset = Math.max(0, Math.floor((firstDueTs - startOfToday) / DAY_MS));
    if (firstOffset >= days) return;

    scheduled[firstOffset]++;

    // Project subsequent FSRS reviews within the 30-day horizon assuming a Good (3) rating
    let simState = st ? { ...st } : undefined;
    let simOffset = firstOffset;
    for (let step = 0; step < 6; step++) {
      const simNow = startOfToday + simOffset * DAY_MS + 12 * 60 * 60 * 1000;
      const nextSt = scheduleCardReview(simState, c.id, 3, fsrsSimPreset, simNow, {});
      const stepDays = Math.max(1, Math.round(nextSt.intervalDays));
      simOffset += stepDays;
      if (simOffset >= days) break;
      projected[simOffset]++;
      simState = nextSt;
    }
  });

  let totalScheduled = 0;
  let totalProjected = 0;
  let peakCount = 0;
  let peakLabel = 'Today';

  const resultDays: FsrsForecastDay[] = scheduled.map((sched, dayOffset) => {
    const proj = projected[dayOffset];
    const total = sched + proj;
    totalScheduled += sched;
    totalProjected += proj;
    const d = new Date(startOfToday + dayOffset * DAY_MS);
    const label = dayOffset === 0 ? 'Today' : `${d.getMonth() + 1}/${d.getDate()}`;
    if (total > peakCount) {
      peakCount = total;
      peakLabel = label;
    }
    return { dayOffset, label, scheduled: sched, projected: proj, total };
  });

  return {
    days: resultDays,
    totalScheduled,
    totalProjected,
    totalReviews: totalScheduled + totalProjected,
    peakCount,
    peakLabel
  };
}

