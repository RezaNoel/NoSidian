// Link analysis for the context panel: backlinks, outgoing links, unlinked mentions.
import { aliasesOf, noteTitle, splitFrontMatter, stripCode } from "./markdown";
import { noteLinks } from "./noteLinks";

export interface Mention { path: string; snippet: string }
export interface Outgoing { target: string; path: string | null }

function lineAround(text: string, index: number): string {
  const start = text.lastIndexOf("\n", index) + 1;
  const end = text.indexOf("\n", index);
  return text.slice(start, end < 0 ? undefined : end).trim().slice(0, 160);
}

export function backlinks(path: string, contents: Record<string, string>, paths: string[], aliases?: Map<string, string>): Mention[] {
  const out: Mention[] = [];
  for (const p of paths) {
    if (p === path) continue;
    const src = contents[p] ?? "";
    const hit = noteLinks(src, p, paths, aliases).find((l) => l.path === path);
    if (hit) out.push({ path: p, snippet: lineAround(src, hit.at) });
  }
  return out;
}

export function outgoing(path: string, contents: Record<string, string>, paths: string[], aliases?: Map<string, string>): Outgoing[] {
  const seen = new Set<string>();
  return noteLinks(contents[path] ?? "", path, paths, aliases)
    .filter((l) => !seen.has(l.target) && !!seen.add(l.target))
    .map(({ target, path: to }) => ({ target, path: to }));
}

/** Notes that mention this note's title (or another of its names) as plain text without linking to it. */
export function unlinkedMentions(path: string, contents: Record<string, string>, paths: string[], aliases?: Map<string, string>): Mention[] {
  const needles = [noteTitle(path), ...aliasesOf(contents[path] ?? "")].filter((x) => x.length >= 3).map((x) => x.toLocaleLowerCase());
  if (!needles.length) return [];
  const linked = new Set(backlinks(path, contents, paths, aliases).map((m) => m.path));
  const out: Mention[] = [];
  for (const p of paths) {
    if (p === path || linked.has(p)) continue;
    const [, body] = splitFrontMatter(contents[p] ?? "");
    const plain = stripCode(body).replace(/\[\[[^\]]*\]\]/g, " ");
    const lower = plain.toLocaleLowerCase();
    const at = needles.map((n) => lower.indexOf(n)).find((i) => i >= 0);
    if (at !== undefined) out.push({ path: p, snippet: lineAround(plain, at) });
  }
  return out;
}

/** Turn the first plain mention of `title` (or of one of its other names) on `line` into a wikilink. */
export function linkMention(src: string, line: number, title: string, aliases: string[] = []): string | null {
  const lines = src.split("\n");
  const text = lines[line];
  if (text === undefined) return null;
  const esc = [title, ...aliases].map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  // Skip text already inside [[...]] or `code`.
  const re = new RegExp(`\\[\\[[^\\]]*\\]\\]|\`[^\`]*\`|(?<![\\p{L}\\p{N}])(${esc})(?![\\p{L}\\p{N}])`, "giu");
  let done = false;
  const next = text.replace(re, (whole, hit: string | undefined) => {
    if (done || hit === undefined) return whole;
    done = true;
    return hit === title ? `[[${title}]]` : `[[${title}|${hit}]]`;
  });
  if (!done) return null;
  lines[line] = next;
  return lines.join("\n");
}

export interface LineRef { line: number; text: string }
const lineAt = (src: string, at: number): LineRef => ({ line: src.slice(0, at).split("\n").length - 1, text: lineAround(src, at) });
const onePerLine = (xs: LineRef[]) => xs.filter((x, i) => xs.findIndex((y) => y.line === x.line) === i);

/** Every line of the note at `from` that links to the note at `to`. */
export function linkLines(src: string, from: string, to: string, paths: string[], aliases?: Map<string, string>): LineRef[] {
  return onePerLine(noteLinks(src, from, paths, aliases).filter((l) => l.path === to).map((l) => lineAt(src, l.at)));
}

/** Every line that says one of `names` as plain text. */
export function mentionLines(src: string, names: string[]): LineRef[] {
  const [, body] = splitFrontMatter(src);
  const off = src.length - body.length;
  const plain = stripCode(body).replace(/!?\[\[[^\]]*\]\]/g, (m) => " ".repeat(m.length));
  const esc = names.filter((x) => x.length >= 3).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!esc.length) return [];
  return onePerLine([...plain.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])(?:${esc.join("|")})(?![\\p{L}\\p{N}])`, "giu"))].map((m) => lineAt(src, off + m.index!)));
}

export interface PlainMention { path: string; name: string; line: number; text: string }

/** Names of other notes that a note says as plain text, without linking to them. */
export function mentionsIn(src: string, self: string, names: { name: string; path: string }[]): PlainMention[] {
  const byName = new Map<string, string>();
  let most = 1;
  const words = /[\p{L}\p{N}][\p{L}\p{N}\p{M}'’\u200c_-]*/gu;
  for (const n of names) {
    if (n.name.length < 3 || n.path === self) continue;
    const key = n.name.toLocaleLowerCase();
    if (!byName.has(key)) byName.set(key, n.path);
    most = Math.max(most, Math.min(10, (n.name.match(words) ?? []).length));
  }
  const [, body] = splitFrontMatter(src);
  const off = src.length - body.length;
  const blank = (m: string) => m.replace(/[^\n]/g, "\u0001");
  const plain = stripCode(body).replace(/!?\[\[[^\]\n]*\]\]|\[[^\]\n]*\]\([^)\n]*\)|https?:\/\/\S+|#[\p{L}\p{N}_/-]+/gu, blank);
  const lower = plain.toLocaleLowerCase();
  if (lower.length !== plain.length) return [];
  const spots = [...lower.matchAll(words)].map((m) => [m.index!, m.index! + m[0].length] as const);
  const out: PlainMention[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < spots.length; i++) {
    for (let n = Math.min(most, spots.length - i); n > 0; n--) {
      const [a, b] = [spots[i][0], spots[i + n - 1][1]];
      const path = byName.get(lower.slice(a, b));
      if (!path) continue;
      if (!seen.has(path)) { seen.add(path); out.push({ path, name: plain.slice(a, b), ...lineAt(src, off + a) }); }
      i += n - 1;
      break;
    }
  }
  return out;
}
