// Keeping links right when a file gets a new name or folder. Works on source
// text alone: only the file part of a link that would point elsewhere (or
// nowhere) is rewritten; headings, block ids, aliases and sizes stay.
import { folderOf, joinPath, noteTitle, resolveLink } from "./markdown";
import { linkSpans, type LinkSpan } from "./noteLinks";
import { fromTop, relativePath } from "./linkText";

/** The vault's files at one moment: Markdown notes, and everything else. */
export interface FileSet { notes: string[]; files: string[]; aliases: Map<string, string> }

interface Lookup extends FileSet { exact: Map<string, string>; byName: Map<string, string> }

export function lookup(set: FileSet): Lookup {
  const exact = new Map<string, string>();
  const byName = new Map<string, string>();
  for (const p of [...set.notes, ...set.files]) exact.set(p.toLowerCase(), p);
  for (const p of set.files) {
    const n = p.split("/").pop()!.toLowerCase();
    if (!byName.has(n)) byName.set(n, p);
  }
  return { ...set, exact, byName };
}

const isNote = (p: string) => /\.md$/i.test(p);
const bare = (p: string) => p.replace(/\.md$/i, "");

function at(l: Lookup, path: string | null): string | null {
  if (path === null) return null;
  const k = path.toLowerCase();
  return l.exact.get(`${k}.md`) ?? l.exact.get(k) ?? null;
}

const beside = (l: Lookup, target: string, from: string) => (target.startsWith("/") ? null : at(l, joinPath(folderOf(from), target)));

/** What a wikilink or embed opens: a file by its full name, else a note. */
function openWiki(l: Lookup, written: string, from: string): string | null {
  const target = fromTop(written, from);
  const k = target.replace(/^\.\//, "").toLowerCase();
  const file = isNote(k) ? null : l.exact.get(k) ?? l.byName.get(k.split("/").pop()!);
  if (file && !isNote(file)) {
    const near = l.exact.get(k) ? null : beside(l, target, from);
    return near ?? file;
  }
  return resolveLink(target, l.notes, l.aliases);
}

function openHref(l: Lookup, target: string, from: string): string | null {
  const name = target.split("/").pop()!;
  return beside(l, target, from) ?? at(l, joinPath("", target)) ?? resolveLink(name, l.notes, NO_ALIASES) ?? l.byName.get(name.toLowerCase()) ?? null;
}
const NO_ALIASES = new Map<string, string>();

function wikiText(l: Lookup, target: string, to: string, from: string): string {
  const end = isNote(target) || !isNote(to) ? "" : ".md";
  const full = end ? bare(to) : to;
  if (/^\.\.?\//.test(target)) {
    const rel = relativePath(folderOf(from), full);
    return rel.startsWith("../") ? rel : `./${rel}`;
  }
  if (target.includes("/")) return full;
  // The name alone, unless another file has it too.
  const name = isNote(to) ? noteTitle(to) + (end ? "" : ".md") : to.split("/").pop()!;
  return openWiki(l, name, from) === to ? name : full;
}

function hrefText(src: string, s: LinkSpan, before: Lookup, to: string, oldFrom: string, from: string): string {
  const raw = src.slice(s.start, s.end);
  const fromTop = s.target.startsWith("/") || (!beside(before, s.target, oldFrom) && s.target.includes("/") && !!at(before, joinPath("", s.target)));
  let path = fromTop ? to : relativePath(folderOf(from), to);
  if (s.target.startsWith("/")) path = `/${path}`;
  else if (s.target.startsWith("./") && !path.startsWith("../")) path = `./${path}`;
  if (isNote(to) && !isNote(s.target)) path = bare(path);
  if (s.angle) return path;
  const encoded = /%[89a-f][0-9a-f]/i.test(raw) ? path.split("/").map(encodeURIComponent).join("/") : path.replace(/[\s%#?<>\\]/g, encodeURIComponent);
  return encoded.replace(/[()]/g, (c) => (c === "(" ? "%28" : "%29"));
}

/**
 * The note's text with its links pointing where they did before the move.
 * `oldFrom` and `from` are the note's own path before and after it.
 */
export function relinkText(src: string, oldFrom: string, from: string, before: Lookup, after: Lookup, move: (p: string) => string): string {
  let out = "";
  let last = 0;
  for (const s of linkSpans(src)) {
    const was = s.kind === "wiki" ? openWiki(before, s.target, oldFrom) : openHref(before, s.target, oldFrom);
    if (!was) continue;
    const to = move(was);
    let text: string;
    if (s.kind === "wiki") {
      // A link that spells out a folder has to spell out the new one.
      const stale = to !== was && s.target.includes("/") && !/^\.\.?\//.test(s.target) && at(after, s.target.replace(/^\.\//, "")) !== to;
      // So does one written from the note's own folder.
      const off = /^\.\.?\//.test(s.target) && at(before, fromTop(s.target, oldFrom)) === was && at(after, fromTop(s.target, from)) !== to;
      if (!stale && !off && openWiki(after, s.target, from) === to) continue;
      text = wikiText(after, s.target, to, from);
    } else {
      const now = beside(after, s.target, from) ?? at(after, joinPath("", s.target));
      // A link that only worked by its file name is left alone while it still does.
      const loose = to === was && from === oldFrom && !beside(before, s.target, oldFrom) && !at(before, joinPath("", s.target));
      if (now === to || (loose && openHref(after, s.target, from) === to)) continue;
      text = hrefText(src, s, before, to, oldFrom, from);
    }
    out += src.slice(last, s.start) + text;
    last = s.end;
  }
  return last ? out + src.slice(last) : src;
}

/** The same for a canvas: its file cards, and the links in its text cards. */
export function relinkCanvas(src: string, oldFrom: string, from: string, before: Lookup, after: Lookup, move: (p: string) => string): string {
  let doc: { nodes?: { type?: string; file?: unknown; text?: unknown }[] };
  try { doc = JSON.parse(src) as typeof doc; } catch { return src; }
  if (!Array.isArray(doc?.nodes)) return src;
  let changed = false;
  for (const n of doc.nodes) {
    if (typeof n.file === "string" && move(n.file) !== n.file) { n.file = move(n.file); changed = true; }
    if (typeof n.text === "string") {
      const text = relinkText(n.text, oldFrom, from, before, after, move);
      if (text !== n.text) { n.text = text; changed = true; }
    }
  }
  if (!changed) return src;
  const indent = /\n([\t ]+)"/.exec(src)?.[1];
  return JSON.stringify(doc, null, indent) + (src.endsWith("\n") ? "\n" : "");
}
