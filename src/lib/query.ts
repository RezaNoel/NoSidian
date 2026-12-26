// The search language, the way Obsidian writes it: words, "phrases", OR,
// parentheses, -not, /regex/, file: path: content: tag: title:, line:(...)
// block:(...) section:(...), task: task-todo: task-done:, match-case:(...)
// and [property] or [property:value].
import { blocksOf } from "./anchors";
import { parseProps } from "./frontmatter";
import { aliasesOf, headings, noteTitle, splitFrontMatter, tagsOf } from "./markdown";

type Scope = "line" | "block" | "section" | "task" | "task-todo" | "task-done" | "content";
export type Node =
  | { k: "and" | "or"; xs: Node[] }
  | { k: "not"; x: Node }
  | { k: "text"; v: string }
  | { k: "re"; v: string; flags: string }
  | { k: "in"; at: Scope; x: Node }
  | { k: "name"; at: "file" | "path" | "title"; x: Node }
  | { k: "tag"; v: string }
  | { k: "case"; on: boolean; x: Node }
  | { k: "prop"; key: string; x?: Node; cmp?: { op: "<" | ">" | "<=" | ">="; v: string }; none?: boolean };

type Tok = { t: "(" | ")" | "[" | "]" | "or" | "-" } | { t: "op"; v: string } | { t: "text"; v: string; quoted?: boolean } | { t: "re"; v: string; flags: string };
const OPS = /^(file|path|title|tag|content|line|block|section|task|task-todo|task-done|match-case|ignore-case):/i;

function tokens(q: string): Tok[] {
  const out: Tok[] = [];
  let prop = 0;
  for (let i = 0; i < q.length;) {
    const c = q[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "(" || c === ")") { out.push({ t: c }); i++; continue; }
    if (c === "[" && /^\[[^\[\]]+\]/.test(q.slice(i))) { out.push({ t: "[" }); prop++; i++; continue; }
    if (c === "]" && prop) { out.push({ t: "]" }); prop--; i++; continue; }
    if (c === "-" && /\S/.test(q[i + 1] ?? "")) { out.push({ t: "-" }); i++; continue; }
    const str = /^"((?:[^"\\]|\\.)*)"?/.exec(q.slice(i));
    if (str) { out.push({ t: "text", v: str[1].replace(/\\(.)/g, "$1"), quoted: true }); i += str[0].length; continue; }
    const re = c === "/" ? /^\/((?:[^/\\\n]|\\.)+)\/([a-z]*)(?=[\s)\]]|$)/.exec(q.slice(i)) : null;
    if (re) { out.push({ t: "re", v: re[1], flags: re[2] }); i += re[0].length; continue; }
    const op = OPS.exec(q.slice(i));
    if (op) { out.push({ t: "op", v: op[1].toLowerCase() }); i += op[0].length; continue; }
    if (prop) {
      // Inside [ ]: the name up to ":" and the value after it.
      const key = /^[^:\]]+/.exec(q.slice(i));
      if (out[out.length - 1]?.t === "[" && key) { out.push({ t: "text", v: key[0].trim() }); i += key[0].length; if (q[i] === ":") i++; continue; }
    }
    const w = (prop ? /^[^\s()\]"]+/ : /^[^\s()"]+/).exec(q.slice(i));
    if (!w) { i++; continue; }
    out.push(w[0] === "OR" ? { t: "or" } : { t: "text", v: w[0] });
    i += w[0].length;
  }
  return out;
}

/** Read a search; null when it is empty. */
export function parseSearch(q: string): Node | null {
  const ts = tokens(q);
  let i = 0;
  const peek = () => ts[i];
  function or(end?: string): Node | null {
    const xs: Node[] = [];
    let cur = and(end);
    if (cur) xs.push(cur);
    while (peek()?.t === "or") { i++; cur = and(end); if (cur) xs.push(cur); }
    return xs.length > 1 ? { k: "or", xs } : xs[0] ?? null;
  }
  function and(end?: string): Node | null {
    const xs: Node[] = [];
    while (i < ts.length && peek().t !== "or" && peek().t !== end) {
      if (peek().t === ")" || peek().t === "]") { if (!end) { i++; continue; } break; }
      const x = one();
      if (x) xs.push(x);
    }
    return xs.length > 1 ? { k: "and", xs } : xs[0] ?? null;
  }
  function one(): Node | null {
    const tk = ts[i++];
    switch (tk?.t) {
      case "(": { const x = or(")"); if (peek()?.t === ")") i++; return x; }
      case "-": { const x = one(); return x && { k: "not", x }; }
      case "re": return { k: "re", v: tk.v, flags: tk.flags };
      case "text": return !tk.quoted && /^#./.test(tk.v) ? { k: "tag", v: tk.v.slice(1) } : tk.v ? { k: "text", v: tk.v } : null;
      case "op": {
        const x = i < ts.length && peek().t !== "or" && peek().t !== ")" ? one() : null;
        const v = tk.v;
        if (v === "tag") return x?.k === "text" ? { k: "tag", v: x.v.replace(/^#/, "") } : x;
        if (v === "file" || v === "path" || v === "title") return x && { k: "name", at: v, x };
        if (v === "match-case" || v === "ignore-case") return x && { k: "case", on: v === "match-case", x };
        // `task:""` finds every task.
        return { k: "in", at: v as Scope, x: x ?? { k: "text", v: "" } };
      }
      case "[": {
        const key = ts[i]?.t === "text" ? (ts[i++] as { v: string }).v : "";
        const next = peek();
        if (next?.t === "text" && !next.quoted) {
          const m = /^(<=|>=|<|>)(.*)$/.exec(next.v);
          if (m) {
            i++;
            const v = m[2] || (peek()?.t === "text" ? (ts[i++] as { v: string }).v : "");
            if (peek()?.t === "]") i++;
            return { k: "prop", key, cmp: { op: m[1] as "<", v } };
          }
          if (/^null$/i.test(next.v) && ts[i + 1]?.t === "]") { i += 2; return { k: "prop", key, none: true }; }
        }
        const x = or("]");
        if (peek()?.t === "]") i++;
        return key ? { k: "prop", key, ...(x ? { x } : {}) } : null;
      }
      default: return null;
    }
  }
  return or();
}

/** Does this search need more than the index knows (words, phrases, #tag, title:, path: and -word)? */
export function isAdvanced(q: string): boolean {
  return /(^|[\s(-])OR(\s|$)|[()]|(^|[\s-])\/.+\/[a-z]*(\s|$)|\[[^\[\]]+\]|(^|[\s(-])(file|content|line|block|section|task|task-todo|task-done|match-case|ignore-case):|-(tag|title|path|#)|(tag|title|path):"/i.test(q.replace(/"[^"]*"/g, '""'));
}

const LETTER: Record<string, string> = { ی: "[یيى]", ي: "[یيى]", ى: "[یيى]", ک: "[کك]", ك: "[کك]", ا: "[اأإآٱ]", آ: "[آا]", "\u200c": "[\\u200c ]?" };
/** A word as a pattern that finds it however it was typed: either keyboard's letters, with or without marks. */
export function wordPattern(word: string): string {
  return [...word].map((c) => LETTER[c] ?? (/[\p{L}\p{N}\s]/u.test(c) ? c : c.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&"))).join(/\p{sc=Arabic}/u.test(word) ? "[\\u064b-\\u065f\\u0670\\u0640]*" : "");
}

type Range = [number, number];
interface Place { text: string; from: number }

/** A note while it is searched; its parts are worked out when first asked for. */
class Doc {
  readonly body: Place;
  private parts = new Map<Scope, Place[]>();
  private starts: number[] | null = null;
  constructor(readonly path: string, readonly src: string) {
    const [, body] = splitFrontMatter(src);
    this.body = { text: body, from: src.length - body.length };
  }
  readonly names = () => [noteTitle(this.path), ...aliasesOf(this.src)];
  private lineStart(n: number): number {
    if (!this.starts) { this.starts = [0]; for (let i = this.src.indexOf("\n"); i >= 0; i = this.src.indexOf("\n", i + 1)) this.starts.push(i + 1); }
    return this.starts[n] ?? this.src.length;
  }
  lineOf(at: number): number {
    this.lineStart(0);
    const s = this.starts!;
    let lo = 0, hi = s.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (s[mid] <= at) lo = mid; else hi = mid - 1; }
    return lo;
  }
  lineText(n: number): string { return this.src.slice(this.lineStart(n), this.src.indexOf("\n", this.lineStart(n)) < 0 ? undefined : this.src.indexOf("\n", this.lineStart(n))); }
  lineAt(n: number): number { return this.lineStart(n); }
  get lines(): number { this.lineStart(0); return this.starts!.length; }
  scope(at: Scope): Place[] {
    let out = this.parts.get(at);
    if (out) return out;
    const cut = (a: number, b: number): Place => ({ from: this.lineStart(a), text: this.src.slice(this.lineStart(a), b >= this.lines ? undefined : this.lineStart(b)) });
    const first = this.lineOf(this.body.from);
    if (at === "content") out = [this.body];
    else if (at === "block") out = blocksOf(this.src).map((b) => cut(b.line, b.end));
    else if (at === "section") {
      const hs = headings(this.src);
      out = [cut(first, hs[0]?.line ?? this.lines), ...hs.map((h, i) => cut(h.line, hs[i + 1]?.line ?? this.lines))];
    } else {
      const all = Array.from({ length: this.lines - first }, (_, i) => cut(first + i, first + i + 1));
      if (at === "line") out = all;
      else out = all.flatMap((p) => {
        const m = /^((?:\s*>)*\s*(?:[-*+]|\d+[.)])\s+\[([^[\]])\]\s)/.exec(p.text);
        if (!m || (at === "task-todo" && m[2] !== " ") || (at === "task-done" && m[2] === " ")) return [];
        return [{ from: p.from + m[1].length, text: p.text.slice(m[1].length) }];
      });
    }
    this.parts.set(at, out);
    return out;
  }
}

interface Ctx { doc: Doc; cs: boolean; /** Names count as matches for words of the whole note. */ whole: boolean }

const cache = new Map<string, RegExp | null>();
function regex(src: string, flags: string): RegExp | null {
  const key = `${flags}/${src}`;
  if (!cache.has(key)) {
    if (cache.size > 200) cache.clear();
    let re: RegExp | null = null;
    try { re = new RegExp(src, flags); } catch { try { re = new RegExp(src, flags.replace("u", "")); } catch { /* not an expression */ } }
    cache.set(key, re);
  }
  return cache.get(key)!;
}

function hits(re: RegExp | null, p: Place): Range[] {
  const out: Range[] = [];
  if (!re) return out;
  re.lastIndex = 0;
  for (const m of p.text.matchAll(re)) { if (m[0]) out.push([p.from + m.index!, p.from + m.index! + m[0].length]); if (out.length > 2000) break; }
  return out;
}

/** Where a search matches in a place, or null when it does not. */
function run(n: Node, p: Place, c: Ctx): Range[] | null {
  switch (n.k) {
    case "and": { const all: Range[] = []; for (const x of n.xs) { const r = run(x, p, c); if (!r) return null; all.push(...r); } return all; }
    case "or": { let any: Range[] | null = null; for (const x of n.xs) { const r = run(x, p, c); if (r) any = [...(any ?? []), ...r]; } return any; }
    case "not": return run(n.x, p, c) ? null : [];
    case "case": return run(n.x, p, { ...c, cs: n.on });
    case "text": case "re": {
      if (n.k === "text" && !n.v) return [];
      const re = n.k === "text" ? regex(wordPattern(n.v), `gu${c.cs ? "" : "i"}`) : regex(n.v, `gu${c.cs ? "" : "i"}${/s/.test(n.flags) ? "s" : ""}m`);
      const out = hits(re, p);
      if (out.length) return out;
      return re && c.whole && c.doc.names().some((x) => { re.lastIndex = 0; return re.test(x); }) ? [] : null;
    }
    case "tag": { const want = n.v.toLowerCase(); return tagsOf(c.doc.src).some((x) => { const v = x.toLowerCase(); return v === want || v.startsWith(`${want}/`); }) ? [] : null; }
    case "name": {
      const list = n.at === "path" ? [c.doc.path] : n.at === "file" ? [c.doc.path.split("/").pop()!] : c.doc.names();
      return list.some((x) => run(n.x, { text: x, from: 0 }, { ...c, whole: false })) ? [] : null;
    }
    case "in": {
      let any: Range[] | null = null;
      for (const s of c.doc.scope(n.at)) {
        const r = run(n.x, s, { ...c, whole: false });
        if (r) any = [...(any ?? []), ...(r.length ? r : n.at === "content" ? [] : [[s.from, s.from + s.text.trimEnd().length] as Range])];
      }
      return any;
    }
    case "prop": {
      if (!c.doc.src.startsWith("---")) return null;
      const key = n.key.toLowerCase();
      const found = parseProps(c.doc.src).filter((x) => x.key.toLowerCase() === key);
      if (!found.length) return null;
      const vals = found.flatMap((x) => (Array.isArray(x.value) ? x.value : [x.value])).filter(Boolean);
      if (n.none) return vals.length ? null : [];
      if (n.cmp) return vals.some((v) => compare(v, n.cmp!.op, n.cmp!.v)) ? [] : null;
      return !n.x || run(n.x, { text: vals.join("\n"), from: 0 }, { ...c, whole: false }) ? [] : null;
    }
  }
}

function compare(a: string, op: "<" | ">" | "<=" | ">=", b: string): boolean {
  const x = Number(a), y = Number(b);
  const d = a.trim() && b.trim() && Number.isFinite(x) && Number.isFinite(y) ? x - y : a < b ? -1 : a > b ? 1 : 0;
  return op === "<" ? d < 0 : op === ">" ? d > 0 : op === "<=" ? d <= 0 : d >= 0;
}

export interface LineHit { line: number; text: string; /** Matches inside `text`. */ marks: Range[] }
export interface NoteHit { path: string; score: number; lines: LineHit[] }

/** Search one note; null when it does not match. */
export function searchNote(query: Node, path: string, src: string, matchCase = false): NoteHit | null {
  const doc = new Doc(path, src);
  const found = run(query, doc.body, { doc, cs: matchCase, whole: true });
  if (!found) return null;
  const lines = new Map<number, Range[]>();
  for (const [a, b] of found.sort((x, y) => x[0] - y[0])) {
    const n = doc.lineOf(a), at = doc.lineAt(n);
    lines.set(n, [...(lines.get(n) ?? []), [a - at, Math.min(b, doc.src.length) - at]]);
  }
  const names = doc.names();
  const words = plainWords(query);
  const inName = words.filter((w) => names.some((x) => regex(wordPattern(w), "iu")?.test(x))).length;
  return { path, score: Math.min(30, found.length) + inName * 25, lines: [...lines].map(([line, marks]) => ({ line, text: doc.lineText(line), marks })) };
}

/** Words a search looks for (not the ones it leaves out), to mark them elsewhere. */
export function plainWords(n: Node | null): string[] {
  if (!n) return [];
  if (n.k === "and" || n.k === "or") return n.xs.flatMap(plainWords);
  if (n.k === "text") return n.v ? [n.v] : [];
  return n.k === "in" || n.k === "case" ? plainWords(n.x) : n.k === "name" && n.at === "title" ? plainWords(n.x) : [];
}

/** The lines `from`..`to` of a note around a hit, for more context. */
export function linesAround(src: string, line: number, more: number): { line: number; text: string }[] {
  const all = src.split("\n");
  const a = Math.max(0, line - more), b = Math.min(all.length - 1, line + more);
  return all.slice(a, b + 1).map((text, i) => ({ line: a + i, text }));
}

/** One pattern for everything a search marks in its results, or null. */
export function highlightPattern(n: Node | null): RegExp | null {
  const parts: string[] = [];
  const add = (x: Node) => {
    if (x.k === "and" || x.k === "or") x.xs.forEach(add);
    else if (x.k === "text") { if (x.v) parts.push(wordPattern(x.v)); }
    else if (x.k === "re") parts.push(x.v);
    else if (x.k === "in" || x.k === "case" || (x.k === "name" && x.at !== "path")) add(x.x);
  };
  if (n) add(n);
  // A back reference or a named group could mean another group once the parts are joined.
  return parts.length ? regex(parts.filter((p) => regex(p, "giu")).map((p) => `(?:${p})`).join("|"), "giu") : null;
}
