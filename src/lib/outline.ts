// Moving a heading with everything under it.
import { headings, type Heading } from "./markdown";

/** Where the part under a heading ends (the line after it). */
export function sectionEnd(hs: Heading[], i: number, lines: number): number {
  return hs.slice(i + 1).find((h) => h.level <= hs[i].level)?.line ?? lines;
}

/**
 * Move the section of heading `from` to stand before or after the section of
 * heading `to`, or inside it as its last part. Its headings take the level of
 * the new place. Null when nothing would change.
 */
export function moveSection(src: string, from: number, to: number, where: "before" | "after" | "inside"): string | null {
  const hs = headings(src);
  const lines = src.split("\n");
  if (!hs[from] || !hs[to] || from === to) return null;
  const a = hs[from].line, b = sectionEnd(hs, from, lines.length);
  if (hs[to].line >= a && hs[to].line < b) return null;
  let at = where === "before" ? hs[to].line : sectionEnd(hs, to, lines.length);
  const shift = Math.min(6, hs[to].level + (where === "inside" ? 1 : 0)) - hs[from].level;
  const inside = new Set(hs.filter((h) => h.line >= a && h.line < b).map((h) => h.line));
  const part = lines.slice(a, b).map((l, i) => (shift && inside.has(a + i) ? l.replace(/^#{1,6}/, (m) => "#".repeat(Math.max(1, Math.min(6, m.length + shift)))) : l));
  const rest = [...lines.slice(0, a), ...lines.slice(b)];
  if (at >= b) at -= b - a;
  if (at === a && !shift) return null;
  // One blank line stays between the parts.
  while (part.length > 1 && !part[part.length - 1].trim()) part.pop();
  const before = rest.slice(0, at), after = rest.slice(at);
  while (before.length && !before[before.length - 1].trim() && at > 0) before.pop();
  while (after.length && !after[0].trim()) after.shift();
  const out = [...before, ...(before.length ? [""] : []), ...part, ...(after.length ? ["", ...after] : [""])].join("\n");
  return out === src ? null : out;
}
