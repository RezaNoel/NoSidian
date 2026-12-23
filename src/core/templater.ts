// Templater-style code in templates, so templates written for Obsidian's
// Templater plugin work here too:
//
//   <% expression %>      puts the value in the note (promises are awaited)
//   <%* code %>           runs JavaScript; `tR` holds the text so far (tR += "..." adds)
//   <%- / -%>             drop one line break before / after the tag
//   <%_ / _%>             drop all spaces and line breaks before / after the tag
//
// Variables live across blocks, as in Templater. `tp` (file, date, system,
// frontmatter, config, hooks) and `moment` / `window.moment` are there.
//
// The app's content security policy forbids eval, so the code runs in Sval,
// a JavaScript interpreter written in JavaScript (loaded only when a template
// has code in it).

export type Segment = { kind: "text" | "out" | "exec"; value: string };

const TAG = /<%([-_]?)([*+]?)([-_]?)([\s\S]*?)([-_]?)%>/g;

/** True when the text has Templater tags. */
export const hasTemplater = (src: string) => /<%[\s\S]*?%>/.test(src);

/** Cut one line break (`-`) or all white space (`_`) off the end or start of a text piece. */
function trimEnd(s: string, how: string): string {
  if (how === "_") return s.replace(/\s+$/, "");
  if (how === "-") return s.replace(/\r?\n$/, "");
  return s;
}
function trimStart(s: string, how: string): string {
  if (how === "_") return s.replace(/^\s+/, "");
  if (how === "-") return s.replace(/^\r?\n/, "");
  return s;
}

/** The template as text pieces, values to print and code to run, with white space control applied. */
export function parseTemplater(src: string): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  let trimNext = "";
  for (const m of src.matchAll(TAG)) {
    const [, pre1, star, pre2, body, post] = m;
    let text = trimStart(src.slice(last, m.index), trimNext);
    text = trimEnd(text, pre1 || pre2);
    if (text) out.push({ kind: "text", value: text });
    const code = body.trim();
    if (code) out.push({ kind: star === "*" ? "exec" : "out", value: code });
    trimNext = post;
    last = m.index! + m[0].length;
  }
  const rest = trimStart(src.slice(last), trimNext);
  if (rest) out.push({ kind: "text", value: rest });
  return out;
}

/** One async function that builds `tR` from the pieces, in order. */
export function compileTemplater(segments: Segment[]): string {
  const lines = ['exports.done = (async () => {', 'let tR = "";'];
  for (const s of segments) {
    if (s.kind === "text") lines.push(`tR += ${JSON.stringify(s.value)};`);
    else if (s.kind === "out") lines.push(`tR += __str(await (${s.value}\n));`);
    else lines.push(`${s.value}\n;`);
  }
  lines.push("return tR;", "})();");
  return lines.join("\n");
}

// ---------- tp ----------

/** What the app gives the code: the note being made and ways to ask, read and rename. */
export interface TemplaterHost {
  /** The new note's name (no .md). */
  title: string;
  /** Folder of the new note ("" = vault root). */
  folder: string;
  /** Path of the template note. */
  templatePath: string;
  /** Text the note already has (empty for a new note). */
  content?: string;
  /** Selected text in the editor, for tp.file.selection(). */
  selection?: string;
  /** The day the note is for (a calendar day): moment(), tp.date and tp.file.creation_date use it, with the time now. */
  date?: Date;
  prompt(question: string, initial: string, multiline: boolean): Promise<string | null>;
  suggest(labels: string[], placeholder: string): Promise<number | null>;
  clipboard(): Promise<string>;
  /** Text of a note found by link, name or path; null when there is none. */
  readNote(link: string): Promise<{ path: string; text: string } | null>;
  /** Every note path, for tp.file.exists and find_tfile. */
  paths(): string[];
  /** Rename or move the made note (to = new name, or folder/name). Called once the note exists. */
  rename(path: string, to: string, move: boolean): Promise<string | null>;
  /** Make another note (tp.file.create_new). */
  createNote(name: string, folder: string, text: string, open: boolean): Promise<string | null>;
}

/** How a run ends: the text, a new name asked for before the note was made, and work for after it exists. */
export interface TemplaterResult {
  text: string;
  /** tp.file.rename/move called while the code ran: make the note under this name (and folder) instead. */
  title?: string;
  folder?: string;
  /** Call with the made note's path (null when it was not made). Runs renames and hooks the code left for later. */
  created(path: string | null): void;
}

/** Thrown by tp.system.prompt/suggester with throw_on_cancel when the person cancels. */
export class TemplaterCancel extends Error {
  constructor() { super("Cancelled"); }
}

type Moment = typeof import("moment");

const baseName = (p: string) => p.slice(p.lastIndexOf("/") + 1).replace(/\.md$/i, "");
const folderOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
/** A file object shaped like Obsidian's TFile, enough for templates that read its name and path. */
const tfile = (path: string) => ({ path, name: path.slice(path.lastIndexOf("/") + 1), basename: baseName(path), extension: path.split(".").pop() ?? "md", parent: { path: folderOf(path), name: baseName(folderOf(path)) } });
/** "[[Note]]", "[[Note|alias]]", a TFile or a path, as the text to look up. */
const linkText = (x: unknown): string => {
  if (x && typeof x === "object" && "path" in x) return String((x as { path: string }).path);
  return String(x ?? "").trim().replace(/^!?\[\[|\]\]$/g, "").split("|")[0].split("#")[0].trim();
};

/** Templater's `tp` object for one run. */
function makeTp(host: TemplaterHost, moment: Moment, state: RunState, depth: number) {
  const fmt = (m: ReturnType<Moment>, f?: string) => m.format(f || "YYYY-MM-DD");
  const now = () => moment();
  const targetPath = () => (state.folder ? `${state.folder}/` : "") + `${state.title}.md`;
  const fm = frontmatterOf(host.content ?? "");
  const afterCreate = (fn: (path: string) => Promise<unknown> | unknown) => state.created.then((p) => (p ? fn(p) : undefined));

  const doRename = async (to: string, move: boolean) => {
    const clean = String(to).trim().replace(/\.md$/i, "").replace(/^\/+/, "");
    if (!clean) return;
    if (!state.finished) {
      // Still running: the note is not made yet, so make it under the new name.
      if (move && clean.includes("/")) { state.folder = folderOf(clean); state.title = baseName(clean); }
      else if (move) { state.folder = ""; state.title = clean; }
      else state.title = clean.replace(/[\\/]/g, " ");
      state.renamed = true;
      return;
    }
    await afterCreate(async (p) => {
      const next = await host.rename(p, clean, move);
      if (next) state.path = next;
    });
  };

  return {
    file: {
      get title() { return state.title; },
      get path() { return targetPath(); },
      folder: (absolute = false) => (absolute ? state.folder : baseName(state.folder)),
      get content() { return host.content ?? ""; },
      get tags() { return [] as string[]; },
      creation_date: (f = "YYYY-MM-DD HH:mm") => now().format(f),
      last_modified_date: (f = "YYYY-MM-DD HH:mm") => now().format(f),
      cursor: (_n?: number) => "{{cursor}}",
      cursor_append: (text: string) => String(text ?? ""),
      selection: () => host.selection ?? "",
      exists: (p: string) => { const want = linkText(p).replace(/\.md$/i, "").toLowerCase(); return host.paths().some((x) => x.replace(/\.md$/i, "").toLowerCase() === want); },
      find_tfile: (name: string) => {
        const want = linkText(name).replace(/\.md$/i, "").toLowerCase();
        const hit = host.paths().find((x) => x.replace(/\.md$/i, "").toLowerCase() === want) ?? host.paths().find((x) => baseName(x).toLowerCase() === want);
        return hit ? tfile(hit) : null;
      },
      include: async (link: unknown) => {
        if (depth > 8) throw new Error("tp.file.include: templates include each other too deeply");
        const hit = await host.readNote(linkText(link));
        if (!hit) throw new Error(`tp.file.include: no note "${linkText(link)}"`);
        const sub = await runTemplaterWith(hit.text, host, moment, state, depth + 1);
        return sub;
      },
      rename: (to: string) => doRename(to, false),
      move: (to: string) => doRename(to, true),
      create_new: async (template: unknown, filename?: string, open = false, folder?: unknown) => {
        let text = "";
        if (template && typeof template === "object" && "path" in template) text = (await host.readNote(linkText(template)))?.text ?? "";
        else if (typeof template === "string" && /^\[\[.*\]\]$/.test(template.trim())) text = (await host.readNote(linkText(template)))?.text ?? "";
        else text = String(template ?? "");
        const name = String(filename || "Untitled");
        const where = folder && typeof folder === "object" && "path" in folder ? String((folder as { path: string }).path) : String(folder ?? state.folder);
        if (hasTemplater(text)) {
          const sub = await runTemplater(text, { ...host, title: name, folder: where, content: "" }, depth + 1);
          const made = await host.createNote(sub.title ?? name, sub.folder ?? where, sub.text, open);
          sub.created(made);
          return made ? tfile(made) : null;
        }
        const made = await host.createNote(name, where, text, open);
        return made ? tfile(made) : null;
      },
    },
    date: {
      now: (f?: string, offset?: number | string, reference?: string, refFormat?: string) => {
        const m = reference ? moment(reference, refFormat) : now();
        if (typeof offset === "number") m.add(offset, "days");
        else if (typeof offset === "string" && offset) m.add(moment.duration(offset));
        return fmt(m, f);
      },
      tomorrow: (f?: string) => fmt(now().add(1, "days"), f),
      yesterday: (f?: string) => fmt(now().add(-1, "days"), f),
      weekday: (f: string | undefined, weekday: number, reference?: string, refFormat?: string) => fmt((reference ? moment(reference, refFormat) : now()).weekday(weekday), f),
    },
    frontmatter: fm,
    system: {
      prompt: async (question = "", initial = "", throwOnCancel = false, multiline = false) => {
        const r = await host.prompt(String(question), String(initial ?? ""), !!multiline);
        if (r === null && throwOnCancel) throw new TemplaterCancel();
        return r;
      },
      suggester: async (labels: unknown, items: unknown[], throwOnCancel = false, placeholder = "", limit?: number) => {
        const list = Array.isArray(items) ? items : [];
        const texts = typeof labels === "function" ? list.map((x) => String((labels as (x: unknown) => unknown)(x))) : Array.isArray(labels) ? labels.map(String) : list.map(String);
        const i = await host.suggest(limit ? texts.slice(0, limit) : texts, String(placeholder ?? ""));
        if (i === null) { if (throwOnCancel) throw new TemplaterCancel(); return null; }
        return list[i];
      },
      clipboard: () => host.clipboard(),
    },
    config: {
      template_file: tfile(host.templatePath),
      get target_file() { return tfile(targetPath()); },
      run_mode: 0,
      active_file: undefined,
    },
    hooks: {
      on_all_templates_executed: (fn: () => unknown) => { void afterCreate(() => fn()); },
    },
    // Fetching from the web needs a network service; these stay empty.
    web: { daily_quote: async () => "", random_picture: async () => "", request: async () => "" },
    user: {} as Record<string, unknown>,
  };
}

/** Simple `key: value` front matter of the note, for tp.frontmatter. */
export function frontmatterOf(text: string): Record<string, unknown> {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const out: Record<string, unknown> = {};
  if (!m) return out;
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([^\s:#][^:]*):\s*(.*)$/.exec(line);
    if (kv) out[kv[1].trim()] = kv[2].trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

interface RunState {
  title: string;
  folder: string;
  renamed: boolean;
  finished: boolean;
  path: string | null;
  created: Promise<string | null>;
}

let modules: Promise<{ Sval: typeof import("sval").default; moment: Moment }> | null = null;
function load() {
  modules ??= Promise.all([import("sval"), import("moment")]).then(([s, m]) => {
    const moment = (m.default ?? m) as unknown as Moment;
    return { Sval: s.default, moment };
  });
  return modules;
}

/**
 * moment for a note made for another day: moment() with no arguments is that
 * day at the time now, so templates that work out "today" get the day picked
 * in the calendar. Everything else is moment as it is.
 */
export function datedMoment(moment: Moment, day: Date): Moment {
  const at = () => {
    const n = new Date();
    return new Date(day.getFullYear(), day.getMonth(), day.getDate(), n.getHours(), n.getMinutes(), n.getSeconds());
  };
  const call = moment as unknown as (...a: unknown[]) => ReturnType<Moment>;
  const dated = ((...a: unknown[]) => (a.length === 0 || a[0] === undefined ? moment(at()) : call(...a))) as unknown as Moment;
  // Static helpers (duration, locale, isMoment, unix…) stay as they are.
  for (const k of Object.keys(moment)) (dated as unknown as Record<string, unknown>)[k] = (moment as unknown as Record<string, unknown>)[k];
  return dated;
}

async function runTemplaterWith(src: string, host: TemplaterHost, moment: Moment, state: RunState, depth: number): Promise<string> {
  const { Sval } = await load();
  const vm = new Sval({ ecmaVer: "latest", sandBox: true });
  const tp = makeTp(host, moment, state, depth);
  // The code's `window` is Sval's own; Templater templates call window.moment(...).
  vm.run("exports.window = window;");
  (vm.exports as { window: Record<string, unknown> }).window.moment = moment;
  vm.import({ tp, moment, __str: (v: unknown) => (v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v)) });
  vm.run(compileTemplater(parseTemplater(src)));
  return String(await (vm.exports as { done: Promise<unknown> }).done);
}

/**
 * Run the code in a template. The note is made after this returns, so a
 * rename asked for while the code runs changes the name it is made with;
 * one asked for later (in a setTimeout or a hook) renames the made note.
 */
export async function runTemplater(src: string, host: TemplaterHost, depth = 0): Promise<TemplaterResult> {
  const { moment: plain } = await load();
  const moment = host.date ? datedMoment(plain, host.date) : plain;
  let resolve!: (p: string | null) => void;
  const state: RunState = { title: host.title, folder: host.folder, renamed: false, finished: false, path: null, created: new Promise((r) => { resolve = r; }) };
  const text = await runTemplaterWith(src, host, moment, state, depth);
  state.finished = true;
  return {
    text,
    title: state.renamed ? state.title : undefined,
    folder: state.renamed ? state.folder : undefined,
    created: (p) => { state.path = p; resolve(p); },
  };
}
