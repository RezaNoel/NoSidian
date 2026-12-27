// The front matter as blocks of source lines, one block per top-level
// property. A change rewrites only the lines of the property that changed;
// everything else (comments, nested values, multi-line text, quoting, blank
// lines) stays exactly as the person or another app wrote it.

export type PropValue = string | string[];
export interface Prop {
  key: string;
  value: PropValue;
  /** A nested or multi-line value: `value` is its text to show, and it is only changed in the note itself. */
  complex?: boolean;
}

export interface Block {
  /** Comments and blank lines above the property. */
  lead: string[];
  /** The property's own lines: its key and everything that belongs to it. */
  lines: string[];
}
export interface Blocks { blocks: Block[]; /** Comments and blank lines after the last property. */ tail: string[] }

const KEY = /^("[^"]*"|'[^']*'|(?!- )[^\s:#][^:]*?)\s*:(?:\s+(.*)|(.*))$/;
const isBlank = (l: string) => /^\s*$/.test(l);
const isComment = (l: string) => /^\s*#/.test(l);
const firstLine = (l: string): { key: string; rest: string } | null => {
  const m = KEY.exec(l);
  return m ? { key: unquote(m[1]), rest: (m[2] ?? m[3] ?? "").trim() } : null;
};

export function unquote(s: string): string {
  const t = s.trim();
  if (t.length < 2) return t;
  if (t.startsWith('"') && t.endsWith('"')) {
    try { const v = JSON.parse(t) as unknown; if (typeof v === "string") return v; } catch { /* not JSON: a lone backslash, for example */ }
    return t.slice(1, -1);
  }
  if (t.startsWith("'") && t.endsWith("'")) return t.slice(1, -1).replace(/''/g, "'");
  return t;
}

/** Split `value # note` into the value and its comment. */
function splitComment(rest: string): [string, string] {
  const q = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*')(\s+#.*)?$/.exec(rest);
  if (q) return [q[1], q[2] ?? ""];
  if (/^["'#]/.test(rest)) return [rest, ""];
  const m = /\s+#(?=\s|$).*$/.exec(rest);
  return m ? [rest.slice(0, m.index), m[0]] : [rest, ""];
}

/** How many brackets a line leaves open, ignoring quoted text. */
function openBrackets(s: string): number {
  let depth = 0;
  for (const c of s.replace(/"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'/g, "")) {
    if (c === "[" || c === "{") depth++;
    else if (c === "]" || c === "}") depth--;
  }
  return depth;
}

export function splitBlocks(lines: string[]): Blocks {
  const blocks: Block[] = [];
  let lead: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const head = firstLine(lines[i]);
    if (!head) { lead.push(lines[i]); continue; }
    const own = [lines[i]];
    const [value] = splitComment(head.rest);
    let open = /^[[{]/.test(value) ? openBrackets(value) : 0;
    const list = value === "";
    // Take the lines that belong to this property; blank lines and comments
    // only when more of the property follows them.
    for (let j = i + 1; j < lines.length; j++) {
      const l = lines[j];
      const more = open > 0 || (!isBlank(l) && /^\s/.test(l)) || (list && /^-(\s|$)/.test(l));
      if (!more) { if (isBlank(l) || isComment(l)) continue; break; }
      own.push(...lines.slice(i + own.length, j + 1));
      if (open > 0) open += openBrackets(l);
    }
    i += own.length - 1;
    blocks.push({ lead, lines: own });
    lead = [];
  }
  return { blocks, tail: lead };
}

/** Split the inside of `[a, "b, c", [[d]]]` at its own commas. */
function splitItems(inner: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = "";
  let cur = "";
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i];
    if (quote) {
      if (c === "\\" && quote === '"') { cur += c + (inner[++i] ?? ""); continue; }
      if (c === quote) quote = "";
    } else if ((c === '"' || c === "'") && !cur.trim()) quote = c;
    else if (c === "[" || c === "{") depth++;
    else if (c === "]" || c === "}") depth--;
    else if (c === "," && depth <= 0) { out.push(cur); cur = ""; continue; }
    cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

const dedent = (lines: string[]) => {
  const pad = Math.min(...lines.filter((l) => !isBlank(l)).map((l) => /^\s*/.exec(l)![0].length));
  return lines.map((l) => l.slice(Number.isFinite(pad) ? pad : 0));
};
const WIKI = /^\[\[[^[\]]+\]\]$/;

/** The items of a `- a` list with their source lines, or null when it holds anything but plain values. */
function listItems(lines: string[]): { value: string; lines: string[] }[] | null {
  const items: { value: string; lines: string[] }[] = [];
  let above: string[] = [];
  let indent = -1;
  for (const l of lines) {
    if (isBlank(l) || isComment(l)) { above.push(l); continue; }
    const m = /^(\s*)-(?:\s+(.*))?$/.exec(l);
    if (!m || (indent >= 0 && m[1].length !== indent)) return null;
    indent = m[1].length;
    const [raw] = splitComment((m[2] ?? "").trim());
    // An item that is itself a map, a list or a text block.
    if (/^[^\s"'[{][^"']*:(\s|$)|^[|>][+-]?\d?$|^- /.test(raw) || (/^[[{]/.test(raw) && !/^\[\[/.test(raw))) return null;
    items.push({ value: unquote(raw), lines: [...above, l] });
    above = [];
  }
  return items;
}

export function readBlock(b: Block): Prop {
  const { key, rest } = firstLine(b.lines[0])!;
  const [value] = splitComment(rest);
  const more = b.lines.slice(1);
  const complex = (text: string): Prop => ({ key, value: text, complex: true });
  if (/^[|>][+-]?\d?[+-]?$/.test(value) && more.length) {
    const text = dedent(more);
    return complex(value[0] === "|" ? text.join("\n").trimEnd() : text.join("\n").trim().replace(/([^\n])\n(?=[^\n])/g, "$1 "));
  }
  if (more.length && value === "") {
    const items = listItems(more);
    if (items?.length) return { key, value: items.map((x) => x.value).filter(Boolean) };
    if (!items) return complex(dedent(more).join("\n").trimEnd());
    return { key, value: "" };
  }
  if (WIKI.test(value)) return { key, value };
  if (/^\[/.test(value)) {
    const whole = [value, ...more.map((l) => splitComment(l.trim())[0]).filter((l) => !isComment(l))].join(" ").trim();
    if (whole.endsWith("]")) {
      const items = splitItems(whole.slice(1, -1));
      if (items.some((x) => /^[[{]/.test(x) && !/^\[\[/.test(x))) return complex(whole);
      return { key, value: items.map(unquote).filter(Boolean) };
    }
  }
  if (more.length) return complex([value, ...dedent(more)].filter(Boolean).join("\n").trimEnd());
  return { key, value: unquote(value) };
}

const needsQuote = (s: string) => s === "" || /^[\s,[\]{}#&*!|>'"%@`]|^[-?:](\s|$)|:(\s|$)|\s#|\s$|[\n\r\t]/.test(s);
const quote = (s: string) => (needsQuote(s) ? JSON.stringify(s) : s);
const quoteItem = (s: string) => (needsQuote(s) || /[,[\]{}]/.test(s) ? JSON.stringify(s) : s);

export const propLine = (key: string, value: PropValue): string =>
  Array.isArray(value) ? `${key}: [${value.map(quoteItem).join(", ")}]` : `${key}: ${quote(value)}`;

/** Where the key of a property line ends (its colon). */
const keyEnd = (line: string) => line.indexOf(":", /^["']/.test(line) ? line.indexOf(line[0], 1) + 1 : 0);

/** The property's lines with a new value, in the style it was written in. */
function writeValue(b: Block, value: PropValue): string[] {
  const [old, comment] = splitComment(firstLine(b.lines[0])!.rest);
  const name = b.lines[0].slice(0, keyEnd(b.lines[0]));
  const more = b.lines.slice(1);
  if (Array.isArray(value)) {
    const items = old === "" && more.length ? listItems(more) : null;
    if (items?.length && value.length) {
      // A `- item` list stays one; items that did not change keep their lines.
      const pad = /^\s*/.exec(items[0].lines[items[0].lines.length - 1])![0];
      const left = [...items];
      return [b.lines[0], ...value.flatMap((v) => {
        const at = left.findIndex((x) => x.value === v);
        return at >= 0 ? left.splice(at, 1)[0].lines : [`${pad}- ${quote(v)}`];
      })];
    }
    return [propLine(name, value) + (more.length ? "" : comment)];
  }
  const text = /^["']/.test(old) && value !== "" ? JSON.stringify(value) : quote(value);
  return [`${name}: ${text}${more.length ? "" : comment}`];
}

function rename(b: Block, key: string): string[] {
  const line = b.lines[0];
  return [(needsQuote(key) || key.includes(":") ? JSON.stringify(key) : key) + line.slice(keyEnd(line)), ...b.lines.slice(1)];
}

const same = (a: PropValue, b: PropValue) => JSON.stringify(a) === JSON.stringify(b);

/** Front matter lines that say `next`, keeping every line the change does not touch. */
export function patchLines(lines: string[], next: Prop[]): string[] {
  const { blocks, tail } = splitBlocks(lines);
  const old = blocks.map(readBlock);
  const wanted = next.filter((p) => p.key.trim());
  // Which old property each wanted one is: by name, else by place when only the name changed.
  const from: number[] = wanted.map(() => -1);
  const used = new Set<number>();
  const take = (i: number, j: number) => { from[i] = j; used.add(j); };
  wanted.forEach((p, i) => { const j = old.findIndex((o, k) => o.key === p.key && !used.has(k)); if (j >= 0) take(i, j); });
  wanted.forEach((p, i) => {
    if (from[i] >= 0) return;
    if (next.length === old.length && !used.has(next.indexOf(p))) take(i, next.indexOf(p));
  });
  // A removed property leaves the comments above it where they were.
  const leads = blocks.map((b) => b.lead);
  let end = tail;
  for (let j = blocks.length - 1; j >= 0; j--) {
    if (used.has(j)) continue;
    const to = blocks.findIndex((_, k) => k > j && used.has(k));
    if (to >= 0) leads[to] = [...leads[j], ...leads[to]]; else end = [...leads[j], ...end];
  }
  const out: string[] = [];
  wanted.forEach((p, i) => {
    const j = from[i];
    if (j < 0) { out.push(propLine(p.key, p.value)); return; }
    let b: Block = { lead: [], lines: blocks[j].lines };
    if (old[j].key !== p.key) b = { lead: [], lines: rename(b, p.key) };
    out.push(...leads[j], ...(same(old[j].value, p.value) ? b.lines : writeValue(b, p.value)));
  });
  return [...out, ...end];
}

/**
 * Front matter lines with some properties set to text written as it is given
 * (null removes one). Used by the features that keep values unparsed.
 */
export function patchRaw(lines: string[], changes: Map<string, PropValue | null>): string[] {
  const { blocks, tail } = splitBlocks(lines);
  const left = new Map(changes);
  const raw = (k: string, v: PropValue) => (Array.isArray(v) ? `${k}: [${v.join(", ")}]` : `${k}: ${v}`);
  const out: string[] = [];
  for (const b of blocks) {
    out.push(...b.lead);
    const { key, value } = readBlock(b);
    if (!left.has(key)) { out.push(...b.lines); continue; }
    const v = left.get(key)!;
    left.delete(key);
    if (v !== null) out.push(...(same(value, v) ? b.lines : [raw(key, v)]));
  }
  for (const [k, v] of left) if (v !== null) out.push(raw(k, v));
  return [...out, ...tail];
}

/** The values of a list property (`[a, b]`, `- a` lines or `a, b`) whose name matches `key`. */
export function parseList(fm: string, key: RegExp): string[] {
  const out: string[] = [];
  for (const b of splitBlocks(fm.split(/\r?\n/)).blocks) {
    const p = readBlock(b);
    if (!key.test(p.key) || p.complex) continue;
    out.push(...(Array.isArray(p.value) ? p.value : p.value.split(",")).map((x) => x.trim()).filter(Boolean));
  }
  return [...new Set(out)];
}
