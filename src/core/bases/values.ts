// The values a base works with: YAML's own (text, numbers, true/false, lists,
// objects, nothing) and the kinds Obsidian adds (dates, durations, links,
// files...), with how they compare and how they read as text.
import moment from "moment";

export class DateV { constructor(readonly ms: number, readonly time: boolean) {} }
/** A length of time. Months and days stay apart from milliseconds, because they are not all as long. */
export class DurV { constructor(readonly months: number, readonly days: number, readonly ms: number) {} get total() { return this.months * 30.4375 * DAY + this.days * DAY + this.ms; } }
export class LinkV { constructor(readonly target: string, readonly display?: Value, /** The file it is written in, to resolve it from there. */ readonly from = "") {} }
export class UrlV { constructor(readonly url: string, readonly display?: Value) {} }
export class TagV { constructor(readonly name: string) {} }
export class ImageV { constructor(readonly src: Value) {} }
export class IconV { constructor(readonly name: string) {} }
export class HtmlV { constructor(readonly html: string) {} }
export class FileV { constructor(readonly info: FileInfo) {} }
/** `this`: the file a base is shown in. Its properties are read directly. */
export class ThisV extends FileV {}

export type Obj = { [k: string]: Value };
export type Value = null | string | number | boolean | DateV | DurV | LinkV | UrlV | TagV | ImageV | IconV | HtmlV | FileV | RegExp | Value[] | Obj;

export interface FileInfo {
  path: string; name: string; basename: string; folder: string; ext: string; size: number; ctime: number; mtime: number;
  props: Obj;
  tags: readonly string[];
  links: LinkV[];
  embeds: LinkV[];
  backlinks(): LinkV[];
}

/** What the engine asks the vault for. */
export interface Host {
  /** Path of the file a link opens, or null. */
  resolve(target: string, from: string): string | null;
  file(path: string): FileInfo | null;
  /** "3 days ago" in the app's language. */
  relative(ms: number): string;
}

export const DAY = 86_400_000;
export const isObj = (v: Value): v is Obj => typeof v === "object" && v !== null && Object.getPrototypeOf(v) === Object.prototype;

export function typeName(v: Value): string {
  if (v === null || v === undefined) return "null";
  if (Array.isArray(v)) return "list";
  if (v instanceof DateV) return "date";
  if (v instanceof DurV) return "duration";
  if (v instanceof LinkV) return "link";
  if (v instanceof UrlV) return "url";
  if (v instanceof TagV) return "string";
  if (v instanceof ImageV) return "image";
  if (v instanceof IconV) return "icon";
  if (v instanceof HtmlV) return "html";
  if (v instanceof FileV) return "file";
  if (v instanceof RegExp) return "regexp";
  return typeof v;
}

export function truthy(v: Value): boolean {
  if (Array.isArray(v)) return v.length > 0;
  if (isObj(v)) return Object.keys(v).length > 0;
  return !!v;
}

export function isEmpty(v: Value): boolean {
  if (v === null || v === undefined || v === "") return true;
  if (Array.isArray(v)) return v.length === 0;
  return isObj(v) && Object.keys(v).length === 0;
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");
export function dateText(d: DateV): string {
  const x = new Date(d.ms);
  const day = `${pad(x.getFullYear(), 4)}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
  return d.time ? `${day} ${timeText(d)}` : day;
}
export const timeText = (d: DateV) => { const x = new Date(d.ms); return `${pad(x.getHours())}:${pad(x.getMinutes())}:${pad(x.getSeconds())}`; };

const PARTS = [[365.25 * DAY, "year"], [30.4375 * DAY, "month"], [DAY, "day"], [3_600_000, "hour"], [60_000, "minute"], [1000, "second"]] as const;
/** The largest unit of a length of time and the one right below it: 1 month 2 days. */
export function durParts(d: DurV): { n: number; unit: (typeof PARTS)[number][1] }[] {
  let ms = Math.abs(d.total);
  const out: { n: number; unit: (typeof PARTS)[number][1] }[] = [];
  for (const [size, unit] of PARTS) {
    const n = Math.floor(ms / size + 1e-9);
    if (n > 0) { out.push({ n, unit }); ms -= n * size; }
    if (out.length === 2 || (out.length && !n)) break;
  }
  return out.length ? out : [{ n: 0, unit: "second" }];
}
const durText = (d: DurV) => (d.total < 0 ? "-" : "") + durParts(d).map((p) => `${p.n} ${p.unit}${p.n === 1 ? "" : "s"}`).join(" ");

export const bareLink = (target: string) => target.replace(/#.*$/, "").split("/").pop()!.replace(/\.md$/i, "");

export function text(v: Value): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(12)));
  if (typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return v.map(text).join(", ");
  if (v instanceof DateV) return dateText(v);
  if (v instanceof DurV) return durText(v);
  if (v instanceof LinkV) return v.display !== undefined && !isEmpty(v.display) ? text(v.display) : bareLink(v.target);
  if (v instanceof UrlV) return v.display !== undefined && !isEmpty(v.display) ? text(v.display) : v.url;
  if (v instanceof TagV) return `#${v.name}`;
  if (v instanceof ImageV) return text(v.src);
  if (v instanceof IconV) return v.name;
  if (v instanceof HtmlV) return v.html;
  if (v instanceof FileV) return v.info.path;
  if (v instanceof RegExp) return String(v);
  return JSON.stringify(v, (_k, x: Value) => (isObj(x) || Array.isArray(x) || typeof x !== "object" ? x : text(x)));
}

// ---------- Reading dates and durations ----------

const ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3})\d*)?)?\s*(Z|[+-]\d{2}:?\d{2})?)?$/;
export function parseDate(s: string): DateV | null {
  const m = ISO.exec(s.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, se, ms, zone] = m;
  if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31) return null;
  if (zone) {
    const at = Date.parse(`${y}-${pad(+mo)}-${pad(+d)}T${pad(+h)}:${mi}:${se ?? "00"}${zone === "Z" ? "Z" : zone.length === 5 ? `${zone.slice(0, 3)}:${zone.slice(3)}` : zone}`);
    return Number.isNaN(at) ? null : new DateV(at, true);
  }
  const at = new Date(+y, +mo - 1, +d, +(h ?? 0), +(mi ?? 0), +(se ?? 0), +(ms ?? "0").padEnd(3, "0"));
  if (+y < 100) at.setFullYear(+y);
  return at.getDate() === +d ? new DateV(at.getTime(), h !== undefined) : null;
}

const UNITS: Record<string, [("months" | "days" | "ms"), number]> = {
  y: ["months", 12], year: ["months", 12], M: ["months", 1], month: ["months", 1], w: ["days", 7], week: ["days", 7], d: ["days", 1], day: ["days", 1],
  h: ["ms", 3_600_000], hour: ["ms", 3_600_000], m: ["ms", 60_000], minute: ["ms", 60_000], s: ["ms", 1000], second: ["ms", 1000],
};
/** "1d", "2 weeks", "1h 30m"; single letters keep their case (M is a month, m a minute). */
export function parseDuration(s: string): DurV | null {
  const parts = { months: 0, days: 0, ms: 0 };
  let rest = s.trim();
  if (!rest) return null;
  while (rest) {
    const m = /^([+-]?\s*\d+(?:\.\d+)?)\s*([a-zA-Z]+)\s*,?\s*/.exec(rest);
    const unit = m && (UNITS[m[2]] ?? (m[2].length > 1 ? UNITS[m[2].toLowerCase().replace(/s$/, "")] : undefined));
    if (!m || !unit) return null;
    let n = Number(m[1].replace(/\s/g, "")) * unit[1];
    let kind = unit[0];
    // Half a month or half a day is no whole number of them: count it as time.
    if (kind === "months" && !Number.isInteger(n)) { n *= 30.4375; kind = "days"; }
    if (kind === "days" && !Number.isInteger(n)) { n *= DAY; kind = "ms"; }
    parts[kind] += n;
    rest = rest.slice(m[0].length);
  }
  return new DurV(parts.months, parts.days, parts.ms);
}

/** From one date to another; whole days between dates without a time, also across a clock change. */
export const between = (a: DateV, b: DateV): DurV => (a.time || b.time ? new DurV(0, 0, a.ms - b.ms) : new DurV(0, Math.round((a.ms - b.ms) / DAY), 0));

export function addDur(d: DateV, by: DurV, sign: 1 | -1): DateV {
  const x = new Date(d.ms);
  if (by.months) {
    const day = x.getDate();
    x.setDate(1);
    x.setMonth(x.getMonth() + sign * by.months);
    x.setDate(Math.min(day, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate()));
  }
  if (by.days) x.setDate(x.getDate() + sign * by.days);
  return new DateV(x.getTime() + sign * by.ms, d.time || by.ms !== 0);
}

export const formatDate = (d: DateV, f: string) => moment(d.ms).format(f);

/** Properties as they are written: dates, links and web addresses are recognised in text. */
export function fromYaml(v: unknown, path: string, key = ""): Value {
  if (v === null || v === undefined) return null;
  if (typeof v === "number" || typeof v === "boolean") return v;
  if (v instanceof Date) return new DateV(v.getTime(), true);
  if (Array.isArray(v)) return v.map((x) => (/^tags?$/i.test(key) && typeof x === "string" ? new TagV(x.replace(/^#/, "")) : fromYaml(x, path)));
  if (typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, fromYaml(x, path)]));
  const s = String(v);
  const link = /^!?\[\[([^[\]|]+)(?:\|([^[\]]*))?\]\]$/.exec(s.trim());
  if (link) return new LinkV(link[1].trim(), link[2] || undefined, path);
  if (/^https?:\/\/\S+$/i.test(s)) return new UrlV(s);
  const md = /^\[([^\]]*)\]\((https?:[^)\s]+)\)$/.exec(s);
  if (md) return new UrlV(md[2], md[1]);
  return parseDate(s) ?? s;
}

// ---------- Comparing ----------

const linkKey = (l: LinkV, host: Host) => host.resolve(l.target, l.from);

export function equal(a: Value, b: Value, host: Host): boolean {
  if (a === null || b === null || a === undefined || b === undefined) return (a ?? null) === (b ?? null);
  if (a instanceof TagV || b instanceof TagV) {
    const name = (x: Value) => (x instanceof TagV ? x.name : text(x).replace(/^#/, "")).toLowerCase();
    return name(a) === name(b);
  }
  if (a instanceof FileV || b instanceof FileV) {
    const path = (x: Value) => (x instanceof FileV ? x.info.path : x instanceof LinkV ? linkKey(x, host) : typeof x === "string" ? host.resolve(x.replace(/^\[\[|\]\]$/g, ""), "") : null);
    const p = path(a);
    return p !== null && p === path(b);
  }
  if (a instanceof LinkV || b instanceof LinkV) {
    const [l, o] = a instanceof LinkV ? [a, b] : [b as LinkV, a];
    if (o instanceof LinkV) {
      const pa = linkKey(l, host), pb = linkKey(o, host);
      return pa || pb ? pa === pb : l.target.toLowerCase() === o.target.toLowerCase();
    }
    const s = text(o).replace(/^\[\[|\]\]$/g, "");
    if (s === l.target || s === text(l)) return true;
    const ps = host.resolve(s, l.from);
    return ps !== null && ps === linkKey(l, host);
  }
  if (a instanceof DateV || b instanceof DateV) {
    const x = asDate(a), y = asDate(b);
    if (!x || !y) return false;
    return x.ms === y.ms;
  }
  if (a instanceof DurV || b instanceof DurV) { const x = asDur(a), y = asDur(b); return !!x && !!y && x.total === y.total; }
  if (a instanceof UrlV || b instanceof UrlV) return (a instanceof UrlV ? a.url : text(a)) === (b instanceof UrlV ? b.url : text(b));
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => equal(x, b[i], host));
  if (typeof a === "object" || typeof b === "object") return typeof a === typeof b && text(a) === text(b);
  // Text and numbers compare as in JavaScript: "3" == 3.
  // eslint-disable-next-line eqeqeq
  return a == b;
}

export const asDate = (v: Value): DateV | null => (v instanceof DateV ? v : typeof v === "string" ? parseDate(v) : null);
export const asDur = (v: Value): DurV | null => (v instanceof DurV ? v : typeof v === "string" ? parseDuration(v) : typeof v === "number" ? new DurV(0, 0, v) : null);

/** Negative, zero or positive; NaN when the two cannot be put in order. */
export function order(a: Value, b: Value): number {
  if (a === null || b === null) return NaN;
  if (a instanceof DateV || b instanceof DateV) { const x = asDate(a), y = asDate(b); return x && y ? x.ms - y.ms : NaN; }
  if (a instanceof DurV || b instanceof DurV) { const x = asDur(a), y = asDur(b); return x && y ? x.total - y.total : NaN; }
  if (typeof a === "number" || typeof b === "number") { const x = Number(typeof a === "object" ? NaN : a), y = Number(typeof b === "object" ? NaN : b); return x - y; }
  const x = text(a), y = text(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const RANK: Record<string, number> = { boolean: 0, number: 1, duration: 2, date: 3 };
/** Order for sorting rows: like with like, text the way people read it. Empty values are placed by the caller. */
export function compare(a: Value, b: Value): number {
  const ra = RANK[typeName(a)] ?? 9, rb = RANK[typeName(b)] ?? 9;
  if (ra !== rb) return ra - rb;
  if (ra < 9) return typeof a === "boolean" ? Number(a) - Number(b) : order(a, b);
  return collator.compare(text(a), text(b));
}
