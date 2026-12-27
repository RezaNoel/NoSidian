// The formula language of bases: reads an expression, then works it out for a
// file. Follows Obsidian's documentation (help.obsidian.md, Bases syntax and
// Functions). Expressions never run as JavaScript.
import {
  DAY, DateV, DurV, FileV, HtmlV, IconV, ImageV, LinkV, TagV, ThisV, UrlV, addDur, asDate, asDur, between, compare, equal, formatDate, isEmpty, isObj, order, parseDate, parseDuration, text, timeText, truthy, typeName,
  type FileInfo, type Host, type Obj, type Value,
} from "./values";

export type ErrorCode = "syntax" | "function" | "type" | "loop" | "args" | "formula";
export class ExprError extends Error {
  constructor(readonly code: ErrorCode, readonly detail = "") { super(`${code}: ${detail}`); }
}

// ---------- Reading ----------

export type Node =
  | { k: "lit"; v: Value }
  | { k: "id"; name: string }
  | { k: "get"; of: Node; key: Node; dot: boolean }
  | { k: "call"; name: string; of: Node | null; args: Node[] }
  | { k: "un"; op: "!" | "-"; a: Node }
  | { k: "bin"; op: string; a: Node; b: Node }
  | { k: "list"; items: Node[] }
  | { k: "obj"; items: [string, Node][] };

type Tok = { t: "num"; v: number } | { t: "str"; v: string } | { t: "id"; v: string } | { t: "re"; v: RegExp } | { t: "op"; v: string } | { t: "end"; v: "" };
const OPS = ["===", "!==", "==", "!=", ">=", "<=", "&&", "||", "+", "-", "*", "/", "%", "(", ")", "[", "]", "{", "}", ",", ".", "!", "<", ">", ":"];
const ESC: Record<string, string> = { n: "\n", t: "\t", r: "\r" };

function tokens(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const operand = () => { const p = out[out.length - 1]; return !!p && (p.t !== "op" || p.v === ")" || p.v === "]" || p.v === "}"); };
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '"' || c === "'") {
      let s = "";
      for (i++; src[i] !== c; i++) {
        if (i >= src.length) throw new ExprError("syntax", c);
        if (src[i] === "\\") { i++; s += ESC[src[i]] ?? src[i] ?? ""; } else s += src[i];
      }
      i++;
      out.push({ t: "str", v: s });
      continue;
    }
    const num = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
    if (num && !(c === "." && operand())) {
      // `2.toFixed` is not a number with an empty fraction.
      const raw = /^\d+\.$/.test(num[0]) ? num[0].slice(0, -1) : num[0];
      out.push({ t: "num", v: Number(raw) });
      i += raw.length;
      continue;
    }
    const id = /^[\p{L}\p{M}_$][\p{L}\p{M}\p{N}_$\u200c]*/u.exec(src.slice(i));
    if (id) { out.push({ t: "id", v: id[0] }); i += id[0].length; continue; }
    if (c === "/" && !operand()) {
      let j = i + 1, set = false;
      for (; j < src.length && (src[j] !== "/" || set); j++) { if (src[j] === "\\") j++; else if (src[j] === "[") set = true; else if (src[j] === "]") set = false; }
      const flags = /^[a-z]*/.exec(src.slice(j + 1))![0];
      if (j >= src.length) throw new ExprError("syntax", "/");
      try { out.push({ t: "re", v: new RegExp(src.slice(i + 1, j), flags) }); } catch { throw new ExprError("syntax", src.slice(i, j + 1)); }
      i = j + 1 + flags.length;
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (!op) throw new ExprError("syntax", c);
    out.push({ t: "op", v: op === "===" ? "==" : op === "!==" ? "!=" : op });
    i += op.length;
  }
  out.push({ t: "end", v: "" });
  return out;
}

const LEVELS: string[][] = [["||"], ["&&"], ["==", "!="], ["<", ">", "<=", ">="], ["+", "-"], ["*", "/", "%"]];
const MAX_DEPTH = 200;

function read(src: string): Node {
  const ts = tokens(src);
  let i = 0;
  let depth = 0;
  const is = (v: string) => ts[i].t === "op" && ts[i].v === v;
  const eat = (v: string) => { if (!is(v)) throw new ExprError("syntax", ts[i].t === "end" ? src.trim().slice(-12) : String(ts[i].v)); i++; };
  const list = (end: string, one: () => void) => { while (!is(end)) { one(); if (!is(end)) eat(","); } i++; };
  const binary = (l: number): Node => {
    if (l === LEVELS.length) return unary();
    let a = binary(l + 1);
    while (ts[i].t === "op" && LEVELS[l].includes(ts[i].v as string)) { const op = ts[i++].v as string; a = { k: "bin", op, a, b: binary(l + 1) }; }
    return a;
  };
  const whole = (): Node => {
    if (++depth > MAX_DEPTH) throw new ExprError("syntax", "...");
    const n = binary(0);
    depth--;
    return n;
  };
  const unary = (): Node => {
    if (is("!") || is("-")) {
      if (++depth > MAX_DEPTH) throw new ExprError("syntax", "...");
      const op = ts[i++].v as "!" | "-";
      const a = unary();
      depth--;
      return { k: "un", op, a };
    }
    return postfix(primary());
  };
  const args = (): Node[] => { const out: Node[] = []; list(")", () => out.push(whole())); return out; };
  const postfix = (n: Node): Node => {
    for (;;) {
      if (is(".")) {
        i++;
        const name = ts[i++];
        if (name.t !== "id") throw new ExprError("syntax", ".");
        if (is("(")) { i++; n = { k: "call", name: name.v, of: n, args: args() }; } else n = { k: "get", of: n, key: { k: "lit", v: name.v }, dot: true };
      } else if (is("[")) { i++; const key = whole(); eat("]"); n = { k: "get", of: n, key, dot: false }; } else return n;
    }
  };
  const primary = (): Node => {
    const x = ts[i++];
    if (x.t === "num" || x.t === "str" || x.t === "re") return { k: "lit", v: x.v };
    if (x.t === "id") {
      if (x.v === "true" || x.v === "false") return { k: "lit", v: x.v === "true" };
      if (x.v === "null" || x.v === "undefined") return { k: "lit", v: null };
      if (is("(")) { i++; return { k: "call", name: x.v, of: null, args: args() }; }
      return { k: "id", name: x.v };
    }
    if (x.t === "op") {
      if (x.v === "(") { const n = whole(); eat(")"); return n; }
      if (x.v === "[") { const items: Node[] = []; list("]", () => items.push(whole())); return { k: "list", items }; }
      if (x.v === "{") {
        const items: [string, Node][] = [];
        list("}", () => {
          const key = ts[i++];
          if (key.t !== "str" && key.t !== "id" && key.t !== "num") throw new ExprError("syntax", String(key.v));
          eat(":");
          items.push([String(key.v), whole()]);
        });
        return { k: "obj", items };
      }
    }
    throw new ExprError("syntax", x.t === "end" ? src.trim().slice(-12) : String(x.v));
  };
  const n = whole();
  if (ts[i].t !== "end") throw new ExprError("syntax", String(ts[i].v));
  return n;
}

const cache = new Map<string, Node | ExprError>();
/** An expression, read once. Throws ExprError when it cannot be read. */
export function parse(src: string): Node {
  let n = cache.get(src);
  if (!n) {
    try { n = read(src); } catch (e) { n = e instanceof ExprError ? e : new ExprError("syntax"); }
    if (cache.size > 2000) cache.clear();
    cache.set(src, n);
  }
  if (n instanceof ExprError) throw n;
  return n;
}

// ---------- Working out ----------

export interface Ctx {
  host: Host;
  file: FileInfo;
  /** The file the base is shown in. */
  self: FileInfo | null;
  formulas: Record<string, string>;
  /** Results of formulas for this file, and the ones being worked out (to find circles). */
  done: Map<string, Value | ExprError>;
  busy: Set<string>;
  vars?: Obj;
}
export const context = (host: Host, file: FileInfo, self: FileInfo | null, formulas: Record<string, string>): Ctx => ({ host, file, self, formulas, done: new Map(), busy: new Set() });

const own = (o: Obj, k: string): Value => {
  if (Object.prototype.hasOwnProperty.call(o, k)) return o[k] ?? null;
  const low = k.toLowerCase();
  const hit = Object.keys(o).find((x) => x.toLowerCase() === low);
  return hit === undefined ? null : o[hit] ?? null;
};

/** The value of the formula `name` for the file. */
export function formula(name: string, c: Ctx): Value {
  const old = c.done.get(name);
  if (old instanceof ExprError) throw old;
  if (old !== undefined) return old;
  const src = Object.prototype.hasOwnProperty.call(c.formulas, name) ? c.formulas[name] : undefined;
  if (src === undefined) throw new ExprError("formula", name);
  if (c.busy.has(name)) throw new ExprError("loop", name);
  c.busy.add(name);
  try {
    const v = evaluate(parse(src), { ...c, vars: undefined });
    c.done.set(name, v);
    return v;
  } catch (e) {
    const err = e instanceof ExprError ? e : new ExprError("type", name);
    c.done.set(name, err);
    throw err;
  } finally { c.busy.delete(name); }
}

export function fileField(f: FileInfo, key: string): Value {
  switch (key) {
    case "name": return f.name;
    case "basename": return f.basename;
    case "path": return f.path;
    case "folder": return f.folder;
    case "ext": return f.ext;
    case "size": return f.size;
    case "ctime": return new DateV(f.ctime, true);
    case "mtime": return new DateV(f.mtime, true);
    case "tags": return f.tags.map((x) => new TagV(x));
    case "links": return f.links;
    case "embeds": return f.embeds;
    case "backlinks": return f.backlinks();
    case "properties": return f.props;
    case "file": return new FileV(f);
    default: return null;
  }
}

function member(v: Value, key: Value, c: Ctx): Value {
  if (v === null) return null;
  if (Array.isArray(v)) {
    if (typeof key === "number") return v[key < 0 ? v.length + key : key] ?? null;
    return key === "length" ? v.length : null;
  }
  const k = text(key);
  if (v instanceof ThisV) return k === "file" ? new FileV(v.info) : own(v.info.props, k);
  if (v instanceof FileV) return fileField(v.info, k);
  if (v instanceof DateV) {
    const d = new Date(v.ms);
    switch (k) {
      case "year": return d.getFullYear();
      case "month": return d.getMonth() + 1;
      case "day": return d.getDate();
      case "hour": return d.getHours();
      case "minute": return d.getMinutes();
      case "second": return d.getSeconds();
      case "millisecond": return d.getMilliseconds();
      default: return null;
    }
  }
  if (v instanceof DurV) {
    const size: Record<string, number> = { years: 365.25 * DAY, months: 30.4375 * DAY, weeks: 7 * DAY, days: DAY, hours: 3_600_000, minutes: 60_000, seconds: 1000, milliseconds: 1 };
    const s = size[k] ?? size[`${k}s`];
    return s ? v.total / s : null;
  }
  if (typeof v === "string" || v instanceof TagV || v instanceof UrlV) {
    const s = str(v);
    return k === "length" ? s.length : typeof key === "number" ? s[key] ?? null : null;
  }
  return isObj(v) ? own(v, k) : c && null;
}

const str = (v: Value): string => (v instanceof UrlV ? v.url : v instanceof TagV ? v.name : text(v));

function arith(op: string, a: Value, b: Value): Value {
  if (op === "+") {
    if (a instanceof DateV) { const d = asDur(b); if (d) return addDur(a, d, 1); }
    if (b instanceof DateV && a instanceof DurV) return addDur(b, a, 1);
    if (a instanceof DurV) { const d = asDur(b); if (d) return new DurV(a.months + d.months, a.days + d.days, a.ms + d.ms); }
    if (Array.isArray(a)) return a.concat(Array.isArray(b) ? b : [b]);
    const words = (v: Value) => v !== null && typeof v !== "number" && typeof v !== "boolean";
    if (words(a) || words(b)) return str(a) + str(b);
  } else if (op === "-") {
    if (a instanceof DateV) {
      const d = b instanceof DateV ? null : asDur(b);
      if (d) return addDur(a, d, -1);
      const x = asDate(b);
      return x ? between(a, x) : null;
    }
    if (b instanceof DateV) { const x = asDate(a); return x ? between(x, b) : null; }
    if (a instanceof DurV) { const d = asDur(b); return d ? new DurV(a.months - d.months, a.days - d.days, a.ms - d.ms) : null; }
  } else if (a instanceof DurV) {
    if (op === "/" && b instanceof DurV) return b.total ? a.total / b.total : null;
    if (typeof b !== "number") return null;
    const n = op === "*" ? b : op === "/" ? 1 / b : NaN;
    if (!Number.isFinite(n)) return null;
    return Number.isInteger(a.months * n) && Number.isInteger(a.days * n) ? new DurV(a.months * n, a.days * n, a.ms * n) : new DurV(0, 0, a.total * n);
  }
  if (a === null || b === null) return null;
  const x = toNum(a), y = toNum(b);
  if (x === null || y === null) return null;
  const r = op === "+" ? x + y : op === "-" ? x - y : op === "*" ? x * y : op === "/" ? x / y : x % y;
  return Number.isFinite(r) ? r : null;
}

function toNum(v: Value): number | null {
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v instanceof DateV) return v.ms;
  if (v instanceof DurV) return v.total;
  if (typeof v === "string" && v.trim() && Number.isFinite(Number(v))) return Number(v);
  return null;
}

export function evaluate(n: Node, c: Ctx): Value {
  switch (n.k) {
    case "lit": return n.v;
    case "list": return n.items.map((x) => evaluate(x, c));
    case "obj": return Object.fromEntries(n.items.map(([k, x]) => [k, evaluate(x, c)]));
    case "id": {
      if (c.vars && Object.prototype.hasOwnProperty.call(c.vars, n.name)) return c.vars[n.name];
      if (n.name === "file") return new FileV(c.file);
      if (n.name === "note") return c.file.props;
      if (n.name === "this") return c.self ? new ThisV(c.self) : null;
      return own(c.file.props, n.name);
    }
    case "get": {
      if (n.of.k === "id" && n.of.name === "formula" && !c.vars?.formula) return formula(text(evaluate(n.key, c)), c);
      return member(evaluate(n.of, c), evaluate(n.key, c), c);
    }
    case "un": {
      const a = evaluate(n.a, c);
      if (n.op === "!") return !truthy(a);
      if (a instanceof DurV) return new DurV(-a.months, -a.days, -a.ms);
      const x = toNum(a);
      return x === null ? null : -x;
    }
    case "bin": {
      if (n.op === "&&") return truthy(evaluate(n.a, c)) && truthy(evaluate(n.b, c));
      if (n.op === "||") return truthy(evaluate(n.a, c)) || truthy(evaluate(n.b, c));
      const a = evaluate(n.a, c), b = evaluate(n.b, c);
      switch (n.op) {
        case "==": return equal(a, b, c.host);
        case "!=": return !equal(a, b, c.host);
        case ">": return order(a, b) > 0;
        case "<": return order(a, b) < 0;
        case ">=": return order(a, b) >= 0;
        case "<=": return order(a, b) <= 0;
        default: return arith(n.op, a, b);
      }
    }
    case "call": return n.of ? method(n, c) : global(n, c);
  }
}

const has = (list: Value, x: Value, host: Host) => (list as Value[]).some((y) => equal(y, x, host));

function toFile(v: Value, c: Ctx): FileInfo | null {
  if (v instanceof FileV) return v.info;
  const path = v instanceof LinkV ? c.host.resolve(v.target, v.from || c.file.path) : v === null ? null : c.host.resolve(text(v).replace(/^!?\[\[|\]\]$/g, "").split("|")[0], c.file.path);
  return path === null ? null : c.host.file(path);
}

function global(n: Extract<Node, { k: "call" }>, c: Ctx): Value {
  const need = (k: number) => { if (n.args.length < k) throw new ExprError("args", n.name); };
  const arg = (i: number): Value => (n.args[i] ? evaluate(n.args[i], c) : null);
  switch (n.name) {
    case "if": need(2); return truthy(arg(0)) ? arg(1) : arg(2);
    case "now": return new DateV(Date.now(), true);
    case "today": { const d = new Date(); return new DateV(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), false); }
    case "date": { need(1); const v = arg(0); return typeof v === "number" ? new DateV(v, true) : v instanceof DateV ? v : v === null ? null : parseDate(str(v)); }
    case "duration": { need(1); const v = arg(0); return v instanceof DurV ? v : v === null ? null : parseDuration(str(v)); }
    case "number": {
      need(1);
      const v = arg(0);
      if (v === null) return null;
      const x = toNum(v);
      if (x === null) throw new ExprError("type", n.name);
      return x;
    }
    case "min": case "max": {
      const xs = n.args.flatMap((_, i) => { const v = arg(i); return Array.isArray(v) ? v : [v]; }).filter((v) => toNum(v) !== null);
      return xs.length ? xs.reduce((a, b) => ((n.name === "min" ? order(b, a) < 0 : order(b, a) > 0) ? b : a)) : null;
    }
    case "random": return Math.random();
    case "list": { const v = arg(0); return Array.isArray(v) ? v : v === null ? [] : [v]; }
    case "link": {
      need(1);
      const v = arg(0), display = n.args[1] ? arg(1) : undefined;
      if (v === null) return null;
      if (v instanceof FileV) return new LinkV(v.info.path, display ?? v.info.basename);
      if (v instanceof LinkV) return new LinkV(v.target, display ?? v.display, v.from);
      const s = str(v);
      if (/^[a-z][\w+.-]*:\/\//i.test(s)) return new UrlV(s, display);
      const m = /^\[\[([^|\]]+)(?:\|([^\]]*))?\]\]$/.exec(s);
      return new LinkV(m ? m[1] : s, display ?? m?.[2], c.file.path);
    }
    case "file": { need(1); const f = toFile(arg(0), c); return f ? new FileV(f) : null; }
    case "image": { need(1); const v = arg(0); return v === null ? null : new ImageV(v instanceof FileV ? new LinkV(v.info.path) : v); }
    case "icon": need(1); return new IconV(str(arg(0)));
    case "html": need(1); return new HtmlV(str(arg(0)));
    case "escapeHTML": need(1); return str(arg(0)).replace(/[&<>"']/g, (x) => `&#${x.charCodeAt(0)};`);
    default: throw new ExprError("function", n.name);
  }
}

/** What methods give for a value that is not there. */
const ON_NOTHING: Record<string, Value> = { isEmpty: true, isTruthy: false, toString: "", contains: false, containsAll: false, containsAny: false, startsWith: false, endsWith: false, hasTag: false, hasLink: false, hasProperty: false, inFolder: false, linksTo: false, matches: false };
export const METHODS: Record<string, readonly string[]> = {
  any: ["isTruthy", "isType", "toString", "isEmpty"],
  date: ["date", "format", "time", "relative"],
  string: ["contains", "containsAll", "containsAny", "endsWith", "startsWith", "lower", "upper", "replace", "repeat", "reverse", "slice", "split", "title", "trim"],
  number: ["abs", "ceil", "floor", "round", "toFixed"],
  list: ["contains", "containsAll", "containsAny", "filter", "flat", "join", "map", "reduce", "reverse", "slice", "sort", "unique", "sum", "mean", "min", "max", "median", "stddev"],
  link: ["asFile", "linksTo"],
  file: ["asLink", "hasLink", "hasProperty", "hasTag", "inFolder"],
  object: ["keys", "values"],
  regexp: ["matches"],
};
export const GLOBALS = ["if", "now", "today", "date", "duration", "number", "min", "max", "random", "list", "link", "file", "image", "icon", "html", "escapeHTML"] as const;
const KNOWN = new Set(Object.values(METHODS).flat());

function method(n: Extract<Node, { k: "call" }>, c: Ctx): Value {
  if (!KNOWN.has(n.name)) throw new ExprError("function", n.name);
  const v = evaluate(n.of!, c);
  const arg = (i: number): Value => (n.args[i] ? evaluate(n.args[i], c) : null);
  const args = () => n.args.map((_, i) => arg(i));
  const num = (i: number, or: number) => { const x = toNum(arg(i)); return x === null ? or : x; };
  const end = () => (n.args.length > 1 ? num(1, 0) : undefined);
  const bad = (): never => { throw new ExprError("type", n.name); };
  switch (n.name) {
    case "isTruthy": return truthy(v);
    case "isType": return typeName(v) === text(arg(0)).toLowerCase();
    case "toString": return text(v);
    case "isEmpty": return isEmpty(v);
  }
  if (v === null) return n.name in ON_NOTHING ? ON_NOTHING[n.name] : null;

  if (v instanceof DateV) switch (n.name) {
    case "date": { const d = new Date(v.ms); return new DateV(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), false); }
    case "format": return formatDate(v, text(arg(0)) || "YYYY-MM-DD");
    case "time": return timeText(v);
    case "relative": return c.host.relative(v.ms);
    default: return bad();
  }
  if (typeof v === "number") switch (n.name) {
    case "abs": return Math.abs(v);
    case "ceil": return Math.ceil(v);
    case "floor": return Math.floor(v);
    case "round": { const d = Math.max(0, Math.min(15, Math.trunc(num(0, 0)))); return Number(`${Math.round(Number(`${v}e${d}`))}e-${d}`) || (Math.abs(v) >= 1e21 ? v : 0); }
    case "toFixed": return v.toFixed(Math.max(0, Math.min(20, Math.trunc(num(0, 0)))));
    default: return bad();
  }
  if (Array.isArray(v)) return listMethod(v);
  if (v instanceof LinkV && (n.name === "asFile" || n.name === "linksTo")) {
    const f = toFile(v, c);
    if (n.name === "asFile") return f ? new FileV(f) : null;
    return !!f && has(f.links, arg(0), c.host);
  }
  if (v instanceof FileV) {
    const f = v.info;
    switch (n.name) {
      case "asLink": return new LinkV(f.path, n.args[0] ? arg(0) : f.basename);
      case "asFile": return v;
      case "hasLink": { const to = toFile(arg(0), c); return to ? f.links.some((l) => c.host.resolve(l.target, l.from) === to.path) : has(f.links, arg(0), c.host); }
      case "hasProperty": { const k = text(arg(0)).toLowerCase(); return Object.keys(f.props).some((x) => x.toLowerCase() === k); }
      case "hasTag": {
        const want = args().flatMap((x) => (Array.isArray(x) ? x : [x])).map((x) => str(x).replace(/^#/, "").toLowerCase()).filter(Boolean);
        return f.tags.some((tag) => { const low = tag.toLowerCase(); return want.some((w) => low === w || low.startsWith(`${w}/`)); });
      }
      case "inFolder": {
        const want = text(arg(0)).replace(/^\/+|\/+$/g, "").toLowerCase();
        const at = f.folder.toLowerCase();
        return !want || at === want || at.startsWith(`${want}/`);
      }
      default: return bad();
    }
  }
  if (v instanceof RegExp) return n.name === "matches" ? new RegExp(v.source, v.flags.replace(/[gy]/g, "")).test(str(arg(0))) : bad();
  if (isObj(v)) return n.name === "keys" ? Object.keys(v) : n.name === "values" ? Object.values(v) : bad();
  // The rest reads as text: words, tags, web addresses, and links by their name.
  if (typeof v === "boolean" || v instanceof DurV) return bad();
  const s = str(v);
  switch (n.name) {
    case "contains": return s.includes(str(arg(0)));
    case "containsAll": return args().every((x) => s.includes(str(x)));
    case "containsAny": return args().some((x) => s.includes(str(x)));
    case "startsWith": return s.startsWith(str(arg(0)));
    case "endsWith": return s.endsWith(str(arg(0)));
    case "lower": return s.toLowerCase();
    case "upper": return s.toUpperCase();
    case "title": return s.replace(/[\p{L}\p{N}'’\u200c]+/gu, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
    case "trim": return s.trim();
    case "reverse": return [...s].reverse().join("");
    case "repeat": { const k = Math.max(0, Math.trunc(num(0, 0))); if (k * s.length > 100_000) return bad(); return s.repeat(k); }
    case "slice": return s.slice(num(0, 0), end());
    case "replace": { const p = arg(0), to = str(arg(1)); return p instanceof RegExp ? s.replace(p, to) : str(p) === "" ? s : s.split(str(p)).join(to); }
    case "split": { const p = arg(0); return s.split(p instanceof RegExp ? p : str(p), n.args.length > 1 ? num(1, 0) : undefined).map((x) => x ?? null); }
    default: return bad();
  }

  function listMethod(l: Value[]): Value {
    const each = (value: Value, index: number, more?: Obj): Ctx => ({ ...c, vars: { ...c.vars, value, index, ...more } });
    const nums = () => l.map((x) => (typeof x === "string" ? null : toNum(x))).filter((x): x is number => x !== null);
    switch (n.name) {
      case "contains": return has(l, arg(0), c.host);
      case "containsAll": return args().every((x) => has(l, x, c.host));
      case "containsAny": return args().some((x) => has(l, x, c.host));
      case "filter": if (!n.args[0]) throw new ExprError("args", n.name); return l.filter((x, i) => truthy(evaluate(n.args[0], each(x, i))));
      case "map": if (!n.args[0]) throw new ExprError("args", n.name); return l.map((x, i) => evaluate(n.args[0], each(x, i)));
      case "reduce": if (!n.args[0]) throw new ExprError("args", n.name); return l.reduce<Value>((acc, x, i) => evaluate(n.args[0], each(x, i, { acc })), arg(1));
      case "flat": return flatten(l);
      case "join": return l.map(str).join(n.args[0] ? str(arg(0)) : ",");
      case "reverse": return [...l].reverse();
      case "slice": return l.slice(num(0, 0), end());
      case "sort": return [...l].sort((a, b) => (isEmpty(a) || isEmpty(b) ? Number(isEmpty(a)) - Number(isEmpty(b)) : compare(a, b)));
      case "unique": return unique(l, c.host);
      case "sum": case "mean": case "min": case "max": case "median": case "stddev": return stat(n.name, nums());
      default: return bad();
    }
  }
}

const flatten = (l: Value[]): Value[] => l.reduce<Value[]>((out, x) => out.concat(Array.isArray(x) ? flatten(x) : [x]), []);

export function unique(l: Value[], host: Host): Value[] {
  const seen = new Set<string>();
  return l.filter((x) => {
    const p = x instanceof LinkV ? host.resolve(x.target, x.from) : null;
    const k = `${typeName(x)}:${p ?? text(x)}`;
    return !seen.has(k) && !!seen.add(k);
  });
}

export function stat(kind: "sum" | "mean" | "min" | "max" | "median" | "stddev", xs: number[]): number | null {
  if (kind === "sum") return xs.reduce((a, b) => a + b, 0);
  if (!xs.length) return null;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  if (kind === "mean") return mean;
  if (kind === "min") return xs.reduce((a, b) => Math.min(a, b));
  if (kind === "max") return xs.reduce((a, b) => Math.max(a, b));
  if (kind === "stddev") return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
