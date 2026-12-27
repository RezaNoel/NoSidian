// Reviewing whole notes, as the Obsidian Spaced Repetition plugin does:
// notes with a review tag (#review by default) come back on a schedule, rated
// Easy, Good or Hard. The schedule is the note's `sr-due`, `sr-interval` and
// `sr-ease` front matter (the plugin's own), or kept in srs.json when
// schedules are not written into notes.
import { createMemo, createRoot } from "solid-js";
import type { Note } from "../core/types";
import { aliasesOf } from "../lib/markdown";
import { extractTags, extractWikilinks, noteBaseName, parseFrontmatter } from "../core/markdown";
import { DAY_MS, startOfStudyDay } from "../core/srs";
import { dateKey, dateMs, newNoteEase, noteCardEase, noteScheduleOf, osrSchedule, pageRanks, tagIn, type NoteSchedule } from "../core/osr";
import { getProp, setProp } from "../lib/frontmatter";
import { corpus } from "./corpus";
import { DEFAULT_NOTE_REVIEW, allCards, presetFor, srs, stateOf, type NoteReviewSettings } from "./srs";
import { contents, ensureLoaded, openNote, setContent } from "./vault";

export const noteReviewSettings = (): NoteReviewSettings => ({ ...DEFAULT_NOTE_REVIEW, ...(srs.state.noteReview ?? {}) });
export function setNoteReview(patch: Partial<NoteReviewSettings>): void {
  srs.update((s) => { s.noteReview = { ...DEFAULT_NOTE_REVIEW, ...(s.noteReview ?? {}), ...patch }; });
}

// Whether a path is in a folder (`Templates`) or matches a glob pattern
// (`Archive/**`, `*.excalidraw.md`).
export function pathMatches(path: string, pattern: string): boolean {
  const p = pattern.trim().replace(/^\/+|\/+$/g, "");
  if (!p) return false;
  if (!/[*?]/.test(p)) return path === p || path.startsWith(`${p}/`);
  const rx = p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*\/?/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]").replace(/\u0000/g, "(?:.*/)?");
  const re = new RegExp(`^${rx}(?:/.*)?$`);
  // A pattern without a folder (`*.excalidraw.md`) matches the file name anywhere.
  return re.test(path) || (!p.includes("/") && re.test(path.split("/").pop() ?? ""));
}

interface NoteInfo { tags: string[]; front: NoteSchedule | null }
const info = new WeakMap<Note, NoteInfo>();
function infoOf(n: Note): NoteInfo {
  let i = info.get(n);
  if (!i) {
    i = { tags: extractTags(n), front: noteScheduleOf(parseFrontmatter(n.content).props) };
    info.set(n, i);
  }
  return i;
}

const sigOf = (s: NoteSchedule) => `${s.due},${s.interval},${s.ease}`;

export interface ReviewNote { path: string; schedule: NoteSchedule | null }

/** The schedule of a note: in its front matter, or the newer one NoSidian keeps. */
function scheduleOf(path: string, front: NoteSchedule | null): NoteSchedule | null {
  const own = srs.state.noteStates?.[path];
  if (own && (!front || own.sig === sigOf(front))) return { due: own.due, interval: own.interval, ease: own.ease };
  return front;
}

const m = createRoot(() => {
  const notes = createMemo<ReviewNote[]>(() => {
    const cfg = noteReviewSettings();
    const out: ReviewNote[] = [];
    for (const n of corpus()) {
      if (cfg.ignoreFolders.some((f) => pathMatches(n.path, f))) continue;
      const i = infoOf(n);
      if (!i.tags.some((tg) => tagIn(tg, cfg.tags)) || i.tags.some((tg) => tagIn(tg, cfg.ignoreTags))) continue;
      out.push({ path: n.path, schedule: scheduleOf(n.path, i.front) });
    }
    return out;
  });
  // Links between notes (counted), for the plugin's page-rank-weighted ease.
  const graph = createMemo(() => {
    const byName = new Map<string, string>();
    for (const n of corpus()) { byName.set(noteBaseName(n.path).toLowerCase(), n.path); byName.set(n.path.replace(/\.md$/i, "").toLowerCase(), n.path); }
    for (const n of corpus()) for (const a of aliasesOf(n.content)) if (!byName.has(a.toLowerCase())) byName.set(a.toLowerCase(), n.path);
    const out = new Map<string, Map<string, number>>();
    const incoming = new Map<string, Map<string, number>>();
    for (const n of corpus()) {
      const targets = new Map<string, number>();
      if (!n.content.includes("[[")) continue;
      for (const raw of extractWikilinks(n.content)) {
        const to = byName.get(raw.toLowerCase());
        if (!to || to === n.path) continue;
        const count = n.content.split(`[[${raw}`).length - 1 || 1;
        targets.set(to, (targets.get(to) ?? 0) + count);
      }
      if (!targets.size) continue;
      out.set(n.path, targets);
      for (const [to, c] of targets) {
        const inc = incoming.get(to) ?? new Map<string, number>();
        inc.set(n.path, c);
        incoming.set(to, inc);
      }
    }
    return { out, incoming };
  });
  const ranks = createMemo(() => pageRanks(graph().out));
  return { notes, graph, ranks };
});

/** Notes under review (tagged for it and not left out). */
export const reviewNotes = m.notes;
export const isReviewNote = (path: string) => reviewNotes().some((r) => r.path === path);

const todayKey = () => dateKey(startOfStudyDay());
export const isNoteDue = (r: ReviewNote) => !!r.schedule && r.schedule.due <= todayKey();

export interface NoteQueue { fresh: ReviewNote[]; due: ReviewNote[]; later: { date: string; notes: ReviewNote[] }[] }

/** The review queue: new notes (most linked first), due notes, and later dates. */
export const noteQueue = createRoot(() => createMemo<NoteQueue>(() => {
  const cfg = noteReviewSettings();
  const rank = m.ranks();
  const byRank = (a: ReviewNote, b: ReviewNote) => (rank.get(b.path) ?? 0) - (rank.get(a.path) ?? 0);
  const today = todayKey();
  const last = dateKey(startOfStudyDay() + cfg.maxDays * DAY_MS);
  const fresh = reviewNotes().filter((r) => !r.schedule).sort(byRank);
  const due = reviewNotes().filter((r) => r.schedule && r.schedule.due <= today).sort((a, b) => a.schedule!.due.localeCompare(b.schedule!.due) || byRank(a, b));
  const groups = new Map<string, ReviewNote[]>();
  for (const r of reviewNotes()) {
    if (!r.schedule || r.schedule.due <= today || r.schedule.due > last) continue;
    groups.set(r.schedule.due, [...(groups.get(r.schedule.due) ?? []), r]);
  }
  const later = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, notes]) => ({ date, notes: notes.sort(byRank) }));
  return { fresh, due, later };
}));

/** The note to review next: a due one, else a new one (first, or at random). */
export function nextReviewNote(skip?: string): string | null {
  const q = noteQueue();
  const pick = (list: ReviewNote[]) => {
    const l = list.filter((r) => r.path !== skip);
    if (!l.length) return null;
    return (noteReviewSettings().random ? l[Math.floor(Math.random() * l.length)] : l[0]).path;
  };
  return pick(q.due) ?? pick(q.fresh);
}

/** Open the next note to review; false when nothing is left. */
export function openNextReviewNote(skip?: string): boolean {
  const p = nextReviewNote(skip);
  if (p) openNote(p);
  return !!p;
}

/** A note's ease: its own schedule's, mixed with its cards' (as the plugin does). */
function easeOf(path: string, base: number): number | null {
  const r = reviewNotes().find((x) => x.path === path);
  const noteEase = r?.schedule?.ease ?? null;
  const eases: number[] = [];
  for (const c of allCards()) {
    if (c.sourcePath !== path) continue;
    const st = stateOf(c);
    if (st && st.reps > 0) eases.push(st.ease * 100);
  }
  const cards = noteCardEase(eases, base);
  return cards && noteEase ? (cards + noteEase) / 2 : cards ?? noteEase;
}

export type NoteResponse = "easy" | "good" | "hard";

/** Rate a note; its next date follows the plugin's SM-2. */
export async function reviewNote(path: string, response: NoteResponse): Promise<NoteSchedule> {
  const preset = presetFor("");
  const params = {
    baseEase: preset.baseEase ?? 250,
    hardFactor: preset.hardFactor ?? 0.5,
    easyBonus: preset.easyBonus ?? 1.3,
    maxInterval: preset.maxIntervalDays ?? 36525,
    loadBalance: preset.loadBalanceEnabled,
  };
  const today = startOfStudyDay();
  const current = reviewNotes().find((r) => r.path === path)?.schedule ?? null;
  const counts = new Map<number, number>();
  for (const r of reviewNotes()) {
    if (!r.schedule || r.path === path) continue;
    const d = Math.round((dateMs(r.schedule.due) - dateMs(dateKey(today))) / DAY_MS);
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  const dueOn = (d: number) => counts.get(d) ?? 0;
  let res: { interval: number; ease: number };
  if (!current) {
    const g = m.graph();
    const ease = newNoteEase(path, g.incoming, g.out.get(path) ?? new Map(), m.ranks(), (p) => easeOf(p, params.baseEase), { baseEase: params.baseEase });
    res = osrSchedule(response, 1, ease, 0, params, dueOn);
  } else {
    const late = Math.max(0, Math.round((dateMs(dateKey(today)) - dateMs(current.due)) / DAY_MS));
    res = osrSchedule(response, current.interval, current.ease, late, params, dueOn);
  }
  const d = new Date(dateMs(dateKey(today)));
  d.setDate(d.getDate() + Math.round(res.interval));
  const next: NoteSchedule = { due: dateKey(d.getTime()), interval: res.interval, ease: Math.round(res.ease) };
  // The front matter this state follows: the one written now, or the one it was made from.
  const note = corpus().find((n) => n.path === path);
  const front = note ? infoOf(note).front : null;
  const sig = srs.state.storeInNotes ? sigOf(next) : front ? sigOf(front) : undefined;
  srs.update((s) => { s.noteStates = { ...(s.noteStates ?? {}), [path]: { ...next, sig, updatedAt: Date.now() } }; });
  if (srs.state.storeInNotes) {
    await ensureLoaded(path);
    let text = contents[path] ?? "";
    text = setProp(text, "sr-due", next.due);
    text = setProp(text, "sr-interval", String(next.interval));
    text = setProp(text, "sr-ease", String(next.ease));
    setContent(path, text);
  }
  return next;
}

/** Put a note under review by adding the first review tag to its front matter. */
export async function addReviewTag(path: string): Promise<void> {
  await ensureLoaded(path);
  const text = contents[path] ?? "";
  const tag = noteReviewSettings().tags[0] || "review";
  const now = getProp(text, "tags");
  const list = Array.isArray(now) ? now : now ? now.split(/[,\s]+/).filter(Boolean) : [];
  if (list.some((x) => x.replace(/^#/, "") === tag)) return;
  setContent(path, setProp(text, "tags", [...list, tag]));
}

/** Notes due now (today's and overdue). */
export const dueNoteCount = () => noteQueue().due.length;
