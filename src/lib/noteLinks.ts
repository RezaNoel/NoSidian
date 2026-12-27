// Links between notes as they stand in the source: [[wikilinks]], ![[embeds]]
// and Markdown links, in the text and in the properties.
import { hrefTarget, resolveHref, resolveLink } from "./markdown";
import { stripCode } from "./noteParts";
import { fromTop } from "./linkText";

export interface LinkSpan {
  kind: "wiki" | "md";
  embed: boolean;
  /** The file part, decoded, without `#...`. */
  target: string;
  /** The part after `#`, as written ("" without one). */
  frag: string;
  /** Where the link starts. */
  at: number;
  /** Where the file part stands in the source. */
  start: number;
  end: number;
  /** A Markdown destination in `<...>`, where spaces are written as they are. */
  angle?: boolean;
}

const WIKI = /(!?)\[\[([^\]|#\n]*)(#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]/g;
const DEST = String.raw`(<[^<>\n]*>|(?:[^\s()<>]|\([^\s()]*\))+)`;
const MD = new RegExp(String.raw`(!?)\[(?:[^\[\]\\\n]|\\.|\[[^\]\n]*\])*\]\(\s*${DEST}(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)`, "g");
const DEF = new RegExp(String.raw`^( {0,3})\[[^\]\n^][^\]\n]*\]:[ \t]*${DEST}`, "gm");

/** Every link in a note to something inside the vault, in order. */
export function linkSpans(src: string): LinkSpan[] {
  if (!src.includes("[")) return [];
  const text = stripCode(src);
  const out: LinkSpan[] = [];
  for (const m of text.matchAll(WIKI)) {
    // In a table the bar before an alias is written `\|`.
    const raw = m[2].replace(/\\$/, "");
    const target = raw.trim();
    if (!target) continue;
    const start = m.index! + m[1].length + 2 + raw.indexOf(target);
    out.push({ kind: "wiki", embed: !!m[1], target, frag: (m[3] ?? "").slice(1), at: m.index!, start, end: start + target.length });
  }
  const md = (m: RegExpMatchArray, embed: boolean, dest: string) => {
    const angle = dest.startsWith("<");
    const inner = angle ? dest.slice(1, -1) : dest;
    const t = hrefTarget(inner);
    if (!t) return;
    const start = m.index! + m[0].lastIndexOf(dest) + (angle ? 1 : 0);
    const file = inner.split("#")[0];
    out.push({ kind: "md", embed, target: t.path, frag: inner.slice(file.length + 1), at: m.index!, start, end: start + file.length, ...(angle ? { angle } : {}) });
  };
  if (text.includes("](")) for (const m of text.matchAll(MD)) md(m, !!m[1], m[2]);
  if (text.includes("]:")) for (const m of text.matchAll(DEF)) md(m, false, m[2]);
  return out.sort((a, b) => a.at - b.at);
}

/** Can a Markdown link to this file be a link to a note? */
export const isNoteTarget = (target: string) => /\.(md|markdown)$/i.test(target) || !/\.[a-z0-9]{1,8}$/i.test(target);

export interface NoteLink { target: string; path: string | null; at: number }

/** Links from the note at `from` to other notes: what each says and the note it opens. */
export function noteLinks(src: string, from: string, paths: string[], aliases?: Map<string, string>): NoteLink[] {
  const out: NoteLink[] = [];
  for (const s of linkSpans(src)) {
    if (s.kind === "wiki") { out.push({ target: s.target, path: resolveLink(fromTop(s.target, from), paths, aliases), at: s.at }); continue; }
    if (s.embed || !isNoteTarget(s.target)) continue;
    const path = resolveHref(s.target, from, paths);
    // `[text](word)` without .md is only a note link when there is such a note.
    if (path || /\.md$/i.test(s.target)) out.push({ target: s.target, path, at: s.at });
  }
  return out;
}
