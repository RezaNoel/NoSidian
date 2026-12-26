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
