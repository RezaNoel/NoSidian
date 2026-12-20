// Keeping a card's review history when its text changes. A card's id comes
// from its text (unless it has a ^block id), so an edited card looks new.
// Each state remembers where its card was (note, line, start of the
// question); a state whose card is gone passes to the most similar new card
// of the same kind at about the same place in the same note.
import type { Flashcard, SRSCardState } from './types';

/** Similarity of two texts, 0–1 (shared letter pairs). */
export function similarity(a: string, b: string): number {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const pairs = (s: string) => {
    const m = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) { const p = s.slice(i, i + 2); m.set(p, (m.get(p) ?? 0) + 1); }
    return m;
  };
  const px = pairs(x);
  const py = pairs(y);
  let both = 0;
  for (const [p, n] of px) both += Math.min(n, py.get(p) ?? 0);
  const total = Math.max(1, x.length - 1 + y.length - 1);
  return (2 * both) / total;
}

/** The part of an id that tells siblings apart (`:rev`, `:c2`, `:o1`), kept when a card is renamed. */
const suffixOf = (id: string) => id.match(/:(rev|c\d+|o\d+|h\d+:.*)$/)?.[0] ?? '';

export interface AdoptionPlan {
  /** States to move from a gone card's id to its edited card's id. */
  moves: { from: string; to: string }[];
  /** Cards whose state does not yet say where the card is. */
  anchors: { id: string; path: string; line: number; q: string }[];
}

export function adoptionPlan(states: Record<string, SRSCardState>, cards: Flashcard[]): AdoptionPlan {
  const byId = new Map(cards.map((c) => [c.id, c]));
  const anchors: AdoptionPlan['anchors'] = [];
  const orphans: [string, SRSCardState][] = [];
  for (const [id, st] of Object.entries(states)) {
    const c = byId.get(id);
    if (c) {
      if (!st.path || st.q === undefined) anchors.push({ id, path: c.sourcePath, line: c.lineNumber, q: c.question.slice(0, 120) });
    } else if (st.path && st.q !== undefined && (st.reps > 0 || st.suspended)) orphans.push([id, st]);
  }
  const moves: AdoptionPlan['moves'] = [];
  if (!orphans.length) return { moves, anchors };
  const taken = new Set<string>();
  const byPath = new Map<string, Flashcard[]>();
  for (const c of cards) {
    if (states[c.id]) continue;
    const list = byPath.get(c.sourcePath);
    if (list) list.push(c); else byPath.set(c.sourcePath, [c]);
  }
  for (const [id, st] of orphans) {
    const pool = byPath.get(st.path!) ?? [];
    const suffix = suffixOf(id);
    let best: Flashcard | null = null;
    let bestScore = 0;
    for (const c of pool) {
      if (taken.has(c.id) || suffixOf(c.id) !== suffix) continue;
      const near = st.line !== undefined && Math.abs(c.lineNumber - st.line) <= 2 ? 0.3 : 0;
      const score = similarity(st.q ?? '', c.question) + near;
      if (score > bestScore) { bestScore = score; best = c; }
    }
    if (best && bestScore >= 0.6) {
      taken.add(best.id);
      moves.push({ from: id, to: best.id });
    }
  }
  return { moves, anchors };
}
