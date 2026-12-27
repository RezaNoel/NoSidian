// Parts of a note's source that need care before it is rendered or scanned:
// code, %%comments%% and ^block-ids.

/** Blank out fenced code blocks and inline code (keeping line positions). */
export function stripCode(src: string): string {
  return src
    .replace(/^(\s*)(```|~~~)[\s\S]*?^\s*\2.*$/gm, (m) => m.replace(/[^\n]/g, " "))
    .replace(/`[^`\n]*`/g, (m) => " ".repeat(m.length));
}

/** `%%comment%%` ranges outside code, on one line or across many. */
function commentRanges(src: string): [number, number][] {
  if (!src.includes("%%")) return [];
  return [...stripCode(src).matchAll(/%%[\s\S]*?%%/g)].map((m) => [m.index!, m.index! + m[0].length]);
}

/** The source with comments replaced by spaces, so lines and offsets stay the same. */
export function blankComments(src: string): string {
  let out = src;
  for (const [a, b] of commentRanges(src)) out = out.slice(0, a) + out.slice(a, b).replace(/[^\n]/g, " ") + out.slice(b);
  return out;
}

/** The source without its comments; a comment on lines of its own takes those lines with it. */
export function withoutComments(src: string): string {
  let out = "";
  let at = 0;
  for (const [a, b] of commentRanges(src)) {
    const start = src.lastIndexOf("\n", a - 1) + 1;
    const nl = src.indexOf("\n", b);
    const end = nl < 0 ? src.length : nl;
    const whole = start >= at && !src.slice(start, a).trim() && !src.slice(b, end).trim();
    out += src.slice(at, whole ? start : a);
    at = whole ? Math.min(src.length, end + 1) : b;
  }
  return out + src.slice(at);
}

/** `^id` at the end of a line: [text before it, id]. */
export function blockIdOf(line: string): [string, string] | null {
  const m = /^(|.*\s)\^([A-Za-z0-9-]+)\s*$/.exec(line);
  return m ? [m[1], m[2]] : null;
}

const STARTS_BLOCK = /^\s*(?:$|[-*+]\s|\d+[.)]\s|#{1,6}\s|>|```|~~~)/;
const unquoted = (l: string) => l.replace(/^(?:\s*>)+\s?/, "");
export const FENCE = /^\s*(?:>\s*)*(```|~~~)/;

/**
 * Take `^block-ids` out of the text and leave an empty anchor element in
 * their place, for links to scroll to. An id only counts at the end of a block.
 */
export function anchorBlockIds(src: string): string {
  if (!/(^|\s)\^[A-Za-z0-9-]+[ \t]*\r?$/m.test(src)) return src;
  const lines = src.split("\n");
  let fence = "";
  let math = false;
  return lines.map((line, i) => {
    const f = FENCE.exec(line)?.[1];
    if (f && (!fence || fence === f)) { fence = fence ? "" : f; return line; }
    if (fence) return line;
    const id = blockIdOf(line);
    if ((line.match(/\$\$/g)?.length ?? 0) % 2) math = !math;
    if (math || !id) return line;
    const next = lines[i + 1];
    const quoted = /^\s*>/.test(line);
    if (next !== undefined && !STARTS_BLOCK.test(quoted && /^\s*>/.test(next) ? unquoted(next) : next)) return line;
    const at = `class="block-id" id="b-${id[1].toLowerCase()}"`;
    // An id on a line of its own names the block above it (a table, a quote, a list).
    return id[0].trim() ? `${id[0].trimEnd()}<span ${at}></span>` : id[0] ? `${id[0]}<span ${at}></span>` : `\n<div ${at}></div>\n`;
  }).join("\n");
}
