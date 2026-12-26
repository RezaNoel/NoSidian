// Finding the place a link's `#heading` or `#^block` part points to.
import { blankComments, blockIdOf, FENCE } from "./noteParts";
import { headings, slugify, splitFrontMatter, type Heading } from "./markdown";

export interface Anchor {
  /** Id of its element in the reading view. */
  id: string;
  /** First line, and the line after the last one (0-based). */
  line: number;
  end: number;
}

/** Split a link target at its first `#`. */
export function splitTarget(target: string): { name: string; frag: string } {
  const i = target.indexOf("#");
  return i < 0 ? { name: target.trim(), frag: "" } : { name: target.slice(0, i).trim(), frag: target.slice(i + 1).trim() };
}

// Links leave out characters a heading may have (`#`, `|`, `:`, `^`), so
// letters and digits alone decide when nothing closer matches.
const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, "");

function matchHeading(list: Heading[], want: string): Heading | undefined {
  const text = want.trim().toLowerCase();
  const slug = slugify(want);
  const key = bare(want);
  return list.find((h) => h.text.toLowerCase() === text)
    ?? (slug ? list.find((h) => h.slug === slug) : undefined)
    ?? (key ? list.find((h) => bare(h.slug) === key) : undefined);
}

function headingAnchor(src: string, frag: string): Anchor | null {
  const all = headings(src);
  let list = all;
  let hit: Heading | undefined;
  let end = src.split("\n").length;
  // `#Chapter#Part` is the "Part" inside "Chapter".
  for (const part of frag.split("#").filter((x) => x.trim())) {
    hit = matchHeading(list, part);
    if (!hit) return null;
    const after = all.slice(all.indexOf(hit) + 1);
    const stop = after.find((h) => h.level <= hit!.level);
    end = stop ? stop.line : end;
    list = after.filter((h) => h.line < end);
  }
  return hit ? { id: `h-${hit.slug}`, line: hit.line, end } : null;
}

const ITEM = /^(\s*)(?:[-*+]|\d+[.)])\s/;
const HEAD = /^#{1,6}\s/;

function blockAnchor(src: string, want: string): Anchor | null {
  const lines = src.split("\n").map((l) => l.replace(/\r$/, ""));
  const [, , start] = splitFrontMatter(src);
  const id = `b-${want.toLowerCase()}`;
  let fence = "";
  let fenceStart = -1;
  /** Fenced blocks, by their closing line. */
  const fences = new Map<number, number>();
  for (let i = start; i < lines.length; i++) {
    const f = FENCE.exec(lines[i])?.[1];
    if (f && (!fence || fence === f)) {
      if (fence) fences.set(i, fenceStart); else fenceStart = i;
      fence = fence ? "" : f;
      continue;
    }
    if (fence) continue;
    const hit = blockIdOf(lines[i]);
    if (!hit || hit[1].toLowerCase() !== want.toLowerCase()) continue;
    // On its own line the id names the block above it.
    let last = i;
    if (!hit[0].trim()) {
      last = i - 1;
      while (last > start && !lines[last].trim()) last--;
      if (last < start || !lines[last].trim()) return { id, line: i, end: i + 1 };
      if (fences.has(last)) return { id, line: fences.get(last)!, end: last + 1 };
    }
    const own = last === i;
    if (HEAD.test(lines[last])) return { id, line: last, end: last + 1 };
    let first = last;
    while (first > start && lines[first - 1].trim() && !HEAD.test(lines[first - 1]) && !fences.has(first - 1) && !(own && ITEM.test(lines[first]))) first--;
    let end = last + 1;
    const item = own ? ITEM.exec(lines[first]) : null;
    // A list item brings the items under it.
    if (item) while (end < lines.length && lines[end].trim() && /^\s*/.exec(lines[end])![0].length > item[1].length) end++;
    return { id, line: first, end };
  }
  return null;
}

/** Where `frag` (the part of a link after `#`) is in a note, or null when the note has no such place. */
export function findAnchor(src: string, frag: string): Anchor | null {
  const f = frag.trim();
  if (!f) return null;
  const text = blankComments(src);
  // `#Heading#^id` is written too; the block id alone decides.
  const block = /(?:^|#)\s*\^([A-Za-z0-9-]+)$/.exec(f);
  return block ? blockAnchor(text, block[1]) : headingAnchor(text, f);
}

/** The heading's section or the block a link points to, as Markdown; the whole note without `frag`. */
export function sectionOf(src: string, frag: string): string | null {
  if (!frag.trim()) return src;
  const a = findAnchor(src, frag);
  if (!a) return null;
  const lines = src.split("\n").slice(a.line, a.end);
  // A nested list item or quote starts at the margin when it stands alone.
  const pad = /^[ \t]*/.exec(lines[0])![0];
  return pad ? lines.map((l) => (l.startsWith(pad) ? l.slice(pad.length) : l)).join("\n") : lines.join("\n");
}
