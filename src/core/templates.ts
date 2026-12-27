// Note templates: placeholders and questions in a template note, and filling
// them into a new note. Pure functions, so they can be tested without the UI.
//
// Placeholders:
//   {{title}}             the new note's name
//   {{date}}              today as YYYY-MM-DD; {{date:jYYYY/jMM/jDD}} any daily-note format (slashes kept)
//   {{date+7}} {{date-1w:FMT}}  a day before or after: d days (default), w weeks, m months, y years
//   {{yesterday}} {{tomorrow}}  that day's daily note name, so [[{{yesterday}}]] links to it
//   {{time}}              the time now, HH:mm; {{time:hh:mm A}} with HH H hh h mm ss A
//   {{id}}                a unique time stamp, YYYYMMDDHHmmss (Zettelkasten ids)
//   {{folder}} {{vault}}  the folder the note is made in, the vault's name
//   {{clipboard}}         the text on the clipboard
//   {{cursor}}            where the cursor waits when the note opens
//   {{? Question}}        asks a question when the note is made; the same question twice gets one answer
//   {{? Question | date}} the kind of answer: text (default), long, date, time, number, yes/no (check), choice: A, B, C
//   {{? Question | text | Default}}  a ready answer that can be changed
import { formatDailyName, isoDate, type DailyNameContext } from "../lib/dates";

export type FieldKind = "text" | "long" | "date" | "time" | "number" | "check" | "choice";

export interface TemplateField {
  /** The question as written; also the key of its answer. */
  question: string;
  kind: FieldKind;
  /** Choices for kind "choice". */
  options: string[];
  /** Answer filled in before the person types. */
  initial: string;
}

const ASK = /\{\{\s*\?\s*([^{}]*?)\s*\}\}/g;
const KINDS: FieldKind[] = ["text", "long", "date", "time", "number", "check", "choice"];
/** Other words people may write for a kind. */
const KIND_ALIAS: Record<string, FieldKind> = { yesno: "check", checkbox: "check", bool: "check", boolean: "check", textarea: "long", list: "choice", select: "choice" };

/** One question from the text inside `{{? ... }}`. */
export function parseField(inner: string): TemplateField | null {
  const [q = "", kindPart = "", ...rest] = inner.split("|").map((s) => s.trim());
  if (!q) return null;
  let kind: FieldKind = "text";
  let options: string[] = [];
  const m = /^([a-z/]+)\s*(?::\s*(.*))?$/i.exec(kindPart);
  const word = m ? m[1].toLowerCase().replace("/", "") : "";
  const named = KINDS.includes(word as FieldKind) ? (word as FieldKind) : KIND_ALIAS[word];
  if (m && named) {
    kind = named;
    if (kind === "choice") options = (m[2] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  } else if (kindPart) {
    // "{{? Status | Open}}": no kind given, so the second part is the ready answer.
    rest.unshift(kindPart);
  }
  if (kind === "choice" && !options.length) kind = "text";
  let initial = rest.join("|").trim();
  if (kind === "choice" && !initial) initial = options[0];
  if (kind === "check") initial = /^(true|yes|1|x|on)$/i.test(initial) ? "true" : "false";
  return { question: q, kind, options, initial };
}

/** Every question in the given texts, in order, each once. */
export function templateFields(...texts: string[]): TemplateField[] {
  const out = new Map<string, TemplateField>();
  for (const text of texts) {
    for (const m of text.matchAll(ASK)) {
      const f = parseField(m[1]);
      if (!f) continue;
      const seen = out.get(f.question);
      // A later mention may add the kind or a ready answer the first one left out.
      if (!seen) out.set(f.question, f);
      else if (seen.kind === "text" && f.kind !== "text") out.set(f.question, { ...f, initial: f.initial || seen.initial });
      else if (!seen.initial && f.initial) seen.initial = f.initial;
    }
  }
  return [...out.values()];
}

export interface FillContext {
  title: string;
  folder?: string;
  date?: Date;
  answers?: Record<string, string>;
  /** Language and birthday for date formats with names in them. */
  names?: DailyNameContext;
  /** Daily note name of a day, for {{yesterday}} and {{tomorrow}} (ISO date without it). */
  dailyName?: (date: Date) => string;
  /** The time now (tests pass one). */
  now?: Date;
  /** How a date or time without a format of its own is written. */
  dateFormat?: string;
  timeFormat?: string;
  vault?: string;
  clipboard?: string;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** The time with HH H (24 hours), hh h (12 hours), mm, ss and A (AM/PM); [text] stays as it is. */
export function formatTime(d: Date, fmt = "HH:mm"): string {
  const h = d.getHours();
  const h12 = h % 12 || 12;
  const map: Record<string, string> = { HH: pad(h), H: String(h), hh: pad(h12), h: String(h12), mm: pad(d.getMinutes()), ss: pad(d.getSeconds()), A: h < 12 ? "AM" : "PM", a: h < 12 ? "am" : "pm" };
  return fmt.replace(/\[([^\]]*)\]|HH|H|hh|h|mm|ss|A|a/g, (tok, lit?: string) => (lit !== undefined ? lit : map[tok]));
}

/** A day in a format like `dddd D MMMM YYYY` (ISO without one). */
export const writeDate = (d: Date, fmt?: string, names?: DailyNameContext): string =>
  (fmt ? fmt.split("/").map((part) => (part ? formatDailyName(d, part, names) : "")).join("/") : isoDate(d));

/** `date` moved by n days, weeks, months or years. */
export function shiftDate(date: Date, n: number, unit = "d"): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (unit === "w") d.setDate(d.getDate() + n * 7);
  else if (unit === "m") { const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); }
  else if (unit === "y") d.setFullYear(d.getFullYear() + n);
  else d.setDate(d.getDate() + n);
  return d;
}

/** Where {{cursor}} sits in a filled template (-1 without one), and the text without it. */
export function takeCursor(text: string): { text: string; at: number } {
  const m = /\{\{\s*cursor\s*\}\}/.exec(text);
  if (!m) return { text, at: -1 };
  return { text: (text.slice(0, m.index) + text.slice(m.index + m[0].length)).replace(/\{\{\s*cursor\s*\}\}/g, ""), at: m.index };
}

/** Put the answers and the date, time, title and folder into a template. {{cursor}} is left for takeCursor. */
export function fillTemplate(src: string, ctx: FillContext): string {
  const date = ctx.date ?? new Date();
  const now = ctx.now ?? new Date();
  const answers = ctx.answers ?? {};
  const fmtDate = (d: Date, fmt = ctx.dateFormat) => writeDate(d, fmt, ctx.names);
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return src
    .replace(ASK, (_, inner: string) => {
      const f = parseField(inner);
      return f ? (answers[f.question] ?? f.initial) : "";
    })
    .replace(/\{\{\s*date\s*(?:([+-])\s*(\d+)\s*([dwmy])?)?\s*(?::\s*([^{}]+?))?\s*\}\}/g, (_, sign?: string, n?: string, unit?: string, fmt?: string) =>
      fmtDate(sign ? shiftDate(date, (sign === "-" ? -1 : 1) * Number(n), unit) : date, fmt))
    .replace(/\{\{\s*(yesterday|tomorrow)\s*(?::\s*([^{}]+?))?\s*\}\}/g, (_, which: string, fmt?: string) => {
      const d = shiftDate(date, which === "yesterday" ? -1 : 1);
      return fmt ? fmtDate(d, fmt) : ctx.dailyName ? ctx.dailyName(d) : isoDate(d);
    })
    .replace(/\{\{\s*time\s*(?::\s*([^{}]+?))?\s*\}\}/g, (_, fmt?: string) => formatTime(now, fmt || ctx.timeFormat || undefined))
    .replace(/\{\{\s*id\s*\}\}/g, stamp)
    .replace(/\{\{\s*title\s*\}\}/g, ctx.title)
    .replace(/\{\{\s*folder\s*\}\}/g, ctx.folder ?? "")
    .replace(/\{\{\s*vault\s*\}\}/g, ctx.vault ?? "")
    .replace(/\{\{\s*clipboard\s*\}\}/g, ctx.clipboard ?? "");
}

/** True when the text uses {{clipboard}}, so it is read only when needed. */
export const usesClipboard = (...texts: string[]) => texts.some((x) => /\{\{\s*clipboard\s*\}\}/.test(x));

/** A file name from a pattern, without characters a file name can't hold. */
export function fileNameFrom(pattern: string, ctx: Omit<FillContext, "title">): string {
  return takeCursor(fillTemplate(pattern, { ...ctx, title: "" })).text.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim();
}

/** `folder` is `parent` or inside it ("" is the vault root and holds everything). */
export function inFolder(folder: string, parent: string): boolean {
  return !parent || folder === parent || folder.startsWith(`${parent}/`);
}

/** The setting of `folder` or of its nearest parent that has one. */
export function nearestFolderSetting<T>(map: Record<string, T>, folder: string): T | undefined {
  let f = folder;
  for (;;) {
    if (f in map) return map[f];
    if (!f) return undefined;
    f = f.includes("/") ? f.slice(0, f.lastIndexOf("/")) : "";
  }
}

/** What each template is for, kept in settings. */
export interface TemplateRule {
  /** Folders whose "New from template" list shows this template ("" = every folder). */
  folders: string[];
  /** Where notes made with the shortcut or the palette go ("" = the usual new-note folder). */
  target: string;
  /** File name with placeholders; "" asks for a name. */
  name: string;
}

export function parseRules(json: string): Record<string, TemplateRule> {
  try {
    const raw = JSON.parse(json || "{}");
    const out: Record<string, TemplateRule> = {};
    if (!raw || typeof raw !== "object") return out;
    for (const [path, r] of Object.entries(raw as Record<string, Partial<TemplateRule>>)) {
      if (!r || typeof r !== "object") continue;
      out[path] = {
        folders: Array.isArray(r.folders) ? r.folders.filter((x): x is string => typeof x === "string") : [],
        target: typeof r.target === "string" ? r.target : "",
        name: typeof r.name === "string" ? r.name : "",
      };
    }
    return out;
  } catch {
    return {};
  }
}

export const emptyRule = (): TemplateRule => ({ folders: [], target: "", name: "" });
