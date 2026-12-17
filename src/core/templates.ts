// Note templates: placeholders and questions in a template note, and filling
// them into a new note. Pure functions, so they can be tested without the UI.
//
// Placeholders:
//   {{title}}             the new note's name
//   {{date}}              today as YYYY-MM-DD; {{date:jYYYY/jMM/jDD}} any daily-note format (slashes kept)
//   {{time}}              the time now, HH:mm
//   {{folder}}            the folder the note is made in
//   {{? Question}}        asks a question when the note is made; the same question twice gets one answer
//   {{? Question | date}} the kind of answer: text (default), long, date, number, choice: A, B, C
//   {{? Question | text | Default}}  a ready answer that can be changed
import { formatDailyName, isoDate, type DailyNameContext } from "../lib/dates";

export type FieldKind = "text" | "long" | "date" | "number" | "choice";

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
const KINDS: FieldKind[] = ["text", "long", "date", "number", "choice"];

/** One question from the text inside `{{? ... }}`. */
export function parseField(inner: string): TemplateField | null {
  const [q = "", kindPart = "", ...rest] = inner.split("|").map((s) => s.trim());
  if (!q) return null;
  let kind: FieldKind = "text";
  let options: string[] = [];
  const m = /^([a-z]+)\s*(?::\s*(.*))?$/i.exec(kindPart);
  if (m && KINDS.includes(m[1].toLowerCase() as FieldKind)) {
    kind = m[1].toLowerCase() as FieldKind;
    if (kind === "choice") options = (m[2] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  } else if (kindPart) {
    // "{{? Status | Open}}": no kind given, so the second part is the ready answer.
    rest.unshift(kindPart);
  }
  if (kind === "choice" && !options.length) kind = "text";
  let initial = rest.join("|").trim();
  if (kind === "choice" && !initial) initial = options[0];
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
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Put the answers and the date, time, title and folder into a template. */
export function fillTemplate(src: string, ctx: FillContext): string {
  const date = ctx.date ?? new Date();
  const now = new Date();
  const answers = ctx.answers ?? {};
  return src
    .replace(ASK, (_, inner: string) => {
      const f = parseField(inner);
      return f ? (answers[f.question] ?? f.initial) : "";
    })
    .replace(/\{\{\s*date\s*(?::\s*([^{}]+?))?\s*\}\}/g, (_, fmt?: string) => (fmt ? fmt.split("/").map((part) => (part ? formatDailyName(date, part, ctx.names) : "")).join("/") : isoDate(date)))
    .replace(/\{\{\s*time\s*\}\}/g, `${pad(now.getHours())}:${pad(now.getMinutes())}`)
    .replace(/\{\{\s*title\s*\}\}/g, ctx.title)
    .replace(/\{\{\s*folder\s*\}\}/g, ctx.folder ?? "");
}

/** A file name from a pattern, without characters a file name can't hold. */
export function fileNameFrom(pattern: string, ctx: Omit<FillContext, "title">): string {
  return fillTemplate(pattern, { ...ctx, title: "" }).replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim();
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
