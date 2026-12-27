// Finding text in a note: one pattern for the editor's and the reading view's search.
export interface FindQuery { text: string; replace: string; matchCase: boolean; word: boolean; regex: boolean }

/** The search as a regular expression, or null when it is empty or not a valid expression. */
export function findPattern(q: FindQuery): RegExp | null {
  if (!q.text) return null;
  const body = q.regex ? q.text : q.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  try {
    return new RegExp(q.word ? `(?<![\\p{L}\\p{N}_])(?:${body})(?![\\p{L}\\p{N}_])` : body, `gu${q.matchCase ? "" : "i"}`);
  } catch {
    return null;
  }
}

/** Every match as [start, end], empty matches left out. */
export function findAll(text: string, q: FindQuery, max = 5000): [number, number][] {
  const re = findPattern(q);
  const out: [number, number][] = [];
  if (!re) return out;
  for (const m of text.matchAll(re)) {
    if (m[0]) out.push([m.index!, m.index! + m[0].length]);
    if (out.length >= max) break;
  }
  return out;
}
