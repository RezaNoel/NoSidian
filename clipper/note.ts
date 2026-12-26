// What the page gives and how a template makes a note of it.
export interface Page {
  title: string; url: string; site: string; author: string; published: string; description: string; image: string;
  /** Markdown of the article, of the selected part, and of each marked part. */
  content: string; selection: string; highlights: string[];
}
export interface Template {
  name: string;
  /** Addresses this template is for, one start per line. */
  match: string;
  noteName: string; folder: string;
  /** One `name: value` per line. */
  props: string;
  body: string;
  /** A note of its own, or the end of the daily note. */
  to: "new" | "daily";
}
export interface Prefs { vaults: string[]; vault: string; silent: boolean; templates: Template[] }

export const FIRST: Template = {
  name: "", match: "", noteName: "{{title}}", folder: "Clippings", to: "new", body: "{{content}}",
  props: "title: {{title}}\nsource: {{url}}\nauthor: {{author}}\npublished: {{published}}\ncreated: {{date}}\ndescription: {{description}}\ntags: clippings",
};
export const DEFAULTS: Prefs = { vaults: [], vault: "", silent: false, templates: [FIRST] };

const two = (n: number) => String(n).padStart(2, "0");
export const day = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

/** The part that is wanted: what is selected, else what is marked, else the article. */
export const part = (p: Page) => p.selection || (p.highlights.length ? p.highlights.join("\n\n---\n\n") : p.content);

export function fill(text: string, p: Page, now = new Date()): string {
  const vars: Record<string, string> = {
    ...p, content: part(p), article: p.content, highlights: p.highlights.map((h) => h.replace(/^/gm, "> ")).join("\n\n"),
    date: day(now), time: `${two(now.getHours())}:${two(now.getMinutes())}`, domain: /^https?:\/\/(?:www\.)?([^/:]+)/.exec(p.url)?.[1] ?? "",
  };
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, k: string) => vars[k] ?? all);
}

/** A name that every system takes. */
export const fileName = (s: string) => s.replace(/[\\/:*?"<>|#^[\]\n]/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+|\.+$/g, "").slice(0, 120).trim();

export const pickTemplate = (all: Template[], url: string): Template =>
  all.find((t) => t.match.split("\n").map((x) => x.trim()).filter(Boolean).some((x) => url.startsWith(x) || url.replace(/^https?:\/\/(www\.)?/, "").startsWith(x.replace(/^https?:\/\/(www\.)?/, "")))) ?? all.find((t) => !t.match.trim()) ?? all[0] ?? FIRST;

export function propLines(template: string, p: Page, now?: Date): [string, string][] {
  return template.split("\n").flatMap((l): [string, string][] => {
    const i = l.indexOf(":");
    return i > 0 ? [[l.slice(0, i).trim(), fill(l.slice(i + 1).trim(), p, now).replace(/\s+/g, " ").trim()]] : [];
  });
}
/** Properties as front matter; empty ones are left out. */
export function frontMatter(props: [string, string][]): string {
  const value = (k: string, v: string) => (k === "tags" ? `\n${v.split(/[,\s]+/).filter(Boolean).map((x) => `  - ${JSON.stringify(x.replace(/^#/, ""))}`).join("\n")}` : /^\d{4}-\d\d-\d\d$/.test(v) || /^-?\d+(\.\d+)?$/.test(v) || v === "true" || v === "false" ? ` ${v}` : ` ${JSON.stringify(v)}`);
  const lines = props.filter(([k, v]) => k && v).map(([k, v]) => `${/^[\w-]+$/.test(k) ? k : JSON.stringify(k)}:${value(k, v)}`);
  return lines.length ? `---\n${lines.join("\n")}\n---\n` : "";
}

export interface Draft { to: Template["to"]; vault: string; folder: string; name: string; text: string; silent: boolean }
/** Windows hands an address over on a command line, so a long note goes by the clipboard. */
const ROOM = 1800;
export function address(d: Draft): { url: string; clipboard: string | null } {
  const q = new Map<string, string>();
  if (d.vault) q.set("vault", d.vault);
  if (d.to === "new") q.set("file", [d.folder.replace(/^\/+|\/+$/g, ""), fileName(d.name) || "Untitled"].filter(Boolean).join("/"));
  else q.set("append", "true");
  if (d.silent) q.set("silent", "true");
  const url = `nosidian://${d.to}?${[...q].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}`;
  const whole = `${url}&content=${encodeURIComponent(d.text)}`;
  return whole.length <= ROOM ? { url: whole, clipboard: null } : { url: `${url}&clipboard=true`, clipboard: d.text };
}
export function draft(t: Template, p: Page, prefs: Prefs, now?: Date): Draft {
  const props = propLines(t.props, p, now), body = fill(t.body, p, now);
  return { to: t.to, vault: prefs.vault, folder: fill(t.folder, p, now), name: fill(t.noteName, p, now), silent: prefs.silent, text: t.to === "daily" ? body : `${frontMatter(props)}${body}` };
}
