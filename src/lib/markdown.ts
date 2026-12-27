// Markdown helpers shared by the editor, reader, outline and links panels.
import { Marked } from "marked";
import DOMPurify from "dompurify";
import { cssWidth, parseImgSpec } from "./images";
import { anchorBlockIds, blankComments, blockIdOf, stripCode, withoutComments } from "./noteParts";
import { parseList } from "./yamlBlocks";
import { framedPage, isEmbedUrl } from "./mediaEmbeds";
import { calloutName, calloutType } from "./callouts";
import { APPS } from "./appUri";
import { emojiColor } from "./highlights";

export { stripCode };
export { CALLOUTS } from "./callouts";

export interface Heading { level: number; text: string; line: number; slug: string }

/** Strip YAML front matter, returning [frontMatter, body, bodyStartLine]. */
export function splitFrontMatter(src: string): [string, string, number] {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(src);
  if (!m) return ["", src, 0];
  return [m[1], src.slice(m[0].length), m[0].split("\n").length - 1];
}

export function slugify(s: string): string {
  return s.toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, "").replace(/\s+/g, "-");
}

/** A heading as it reads: link names instead of link targets, no tags or marks. */
const readsAs = (s: string) => s
  .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target: string, label?: string) => label ?? linkName(target))
  .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
  .replace(/<[^>]+>/g, "");

/** ATX headings outside fenced code blocks, with 0-based source line numbers. */
export function headings(src: string): Heading[] {
  const out: Heading[] = [];
  let fence = false;
  const lines = blankComments(src).split("\n");
  const [, , start] = splitFrontMatter(src);
  for (let i = start; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    if (fence) continue;
    const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(blockIdOf(l)?.[0].trimEnd() || l);
    if (m) out.push({ level: m[1].length, text: m[2], line: i, slug: slugify(readsAs(m[2])) });
  }
  return out;
}

/** `[[Target]]`, `[[Target|Alias]]`, `[[Target#Heading]]` targets. */
export function wikilinks(src: string): string[] {
  const out = new Set<string>();
  for (const m of stripCode(src).matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) out.add(m[1].replace(/\\$/, "").trim());
  return [...out];
}

export function noteTitle(path: string): string {
  return path.split("/").pop()!.replace(/\.(md|markdown|canvas|base)$/i, "");
}

/** Other names of notes (`aliases` in their properties), lower case, to their paths. */
let knownAliases = new Map<string, string>();
export const setLinkAliases = (m: Map<string, string>): void => { knownAliases = m; };
export const linkAliases = (): Map<string, string> => knownAliases;

/** The other names a note gives itself in its properties. */
export function aliasesOf(src: string): string[] {
  const [fm] = splitFrontMatter(src);
  return /^alias(es)?\s*:/im.test(fm) ? parseList(fm, /^alias(es)?$/i) : [];
}

/** Alias to path for many notes; the first note that uses a name keeps it. */
export function aliasMap(notes: Iterable<{ path: string; aliases: string[] }>): Map<string, string> {
  const out = new Map<string, string>();
  for (const n of notes) for (const a of n.aliases) if (!out.has(a.toLowerCase())) out.set(a.toLowerCase(), n.path);
  return out;
}

/** Resolve a wikilink target to a vault path: exact path, then title, then a note's other names. */
export function resolveLink(target: string, paths: string[], aliases = knownAliases): string | null {
  const t = target.trim().replace(/\.md$/i, "").toLowerCase();
  const found = byName(t, paths);
  if (found) return found;
  const other = aliases.get(t);
  return other !== undefined && paths.includes(other) ? other : null;
}

function byName(t: string, paths: string[]): string | null {
  // The same path list is often used for many links (backlinks of a note
  // scan every link in the vault): look those up in maps instead of
  // searching the whole list each time.
  const seen = linkMaps.get(paths);
  if (seen === undefined) linkMaps.set(paths, null);
  else {
    const maps = seen ?? buildLinkMaps(paths);
    return maps.byPath.get(t) ?? maps.byTitle.get(t.split("/").pop()!) ?? null;
  }
  return (
    paths.find((p) => p.replace(/\.md$/i, "").toLowerCase() === t) ??
    paths.find((p) => noteTitle(p).toLowerCase() === t.split("/").pop()) ??
    null
  );
}

/** `Folder/./a/../b` relative to a folder, or null when it leaves the vault. */
export function joinPath(folder: string, rel: string): string | null {
  const out = folder ? folder.split("/") : [];
  for (const part of rel.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") { if (!out.length) return null; out.pop(); } else out.push(part);
  }
  return out.join("/");
}
export const folderOf = (path: string): string => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");

/** A Markdown link's destination when it points into the vault, decoded; null for web addresses and the like. */
export function hrefTarget(href: string): { path: string; frag: string } | null {
  if (!href || /^([a-z][a-z0-9+.-]*:|\/\/|#|\?)/i.test(href)) return null;
  const i = href.indexOf("#");
  const dec = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
  const path = dec(i < 0 ? href : href.slice(0, i));
  return path.trim() ? { path, frag: i < 0 ? "" : dec(href.slice(i + 1)) } : null;
}

/** The note a Markdown link opens: beside the note it is in, then from the top of the vault, then by name. */
export function resolveHref(target: string, from: string, paths: string[]): string | null {
  const key = (p: string) => p.replace(/\.md$/i, "").toLowerCase();
  const rel = target.startsWith("/") ? null : joinPath(folderOf(from), target);
  const maps = linkMaps.get(paths) ?? buildLinkMaps(paths);
  const top = joinPath("", target);
  return (rel !== null ? maps.byPath.get(key(rel)) : undefined)
    ?? (top !== null ? maps.byPath.get(key(top)) : undefined)
    ?? maps.byTitle.get(key(target.split("/").pop()!)) ?? null;
}

interface LinkMaps { byPath: Map<string, string>; byTitle: Map<string, string> }
/** What an address in a note may start with: DOMPurify's own list and links to apps. */
const SAFE_URI = new RegExp(`^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|matrix|${APPS}):|[^a-z]|[a-z+.\\-]+(?:[^a-z+.\\-:]|$))`, "i");
const linkMaps = new WeakMap<string[], LinkMaps | null>();
function buildLinkMaps(paths: string[]): LinkMaps {
  const byPath = new Map<string, string>();
  const byTitle = new Map<string, string>();
  for (const p of paths) {
    const k = p.replace(/\.md$/i, "").toLowerCase();
    if (!byPath.has(k)) byPath.set(k, p);
    const n = noteTitle(p).toLowerCase();
    if (!byTitle.has(n)) byTitle.set(n, p);
  }
  const maps = { byPath, byTitle };
  linkMaps.set(paths, maps);
  return maps;
}

export interface Stats { words: number; chars: number; minutes: number }
const CJK = "\\p{sc=Han}\\p{sc=Hiragana}\\p{sc=Katakana}";
const LETTERS = `(?:(?![${CJK}])[\\p{L}\\p{N}\\p{M}])+`;
const WORD = new RegExp(`[${CJK}]|${LETTERS}(?:['’\\u200c]${LETTERS})*`, "gu");
/** Words in a text. Chinese and Japanese put no spaces between words, so each character counts there. */
export function countWords(text: string): number {
  return (text.match(WORD) ?? []).length;
}

export function stats(src: string): Stats {
  const [, body] = splitFrontMatter(src);
  const words = countWords(body);
  return { words, chars: body.length, minutes: Math.max(1, Math.round(words / 220)) };
}

export function tagsOf(src: string): string[] {
  const out = new Set<string>();
  const [fm, body] = splitFrontMatter(src);
  const inline = /tags:\s*\[([^\]]*)\]/.exec(fm);
  if (inline) inline[1].split(",").map((s) => s.trim().replace(/^#/, "")).filter(Boolean).forEach((s) => out.add(s));
  for (const m of stripCode(body).matchAll(/(^|\s)#([\p{L}\p{N}_/-]+)/gu)) out.add(m[2]);
  return [...out];
}

const safeDecode = (s: string) => { try { return decodeURI(s); } catch { return s; } };
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const unescapeHtml = (s: string) => s.replace(/&(amp|lt|gt|quot|#39);/g, (_, e: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[e]!);

// KaTeX and highlight.js are loaded once and used synchronously by the renderer.
import katex from "katex";
import hljs from "highlight.js/lib/common";

function mathHtml(tex: string, display: boolean): string {
  try {
    return katex.renderToString(tex, { displayMode: display, throwOnError: false, output: "htmlAndMathml", strict: "ignore" });
  } catch {
    return `<code>${escapeHtml(tex)}</code>`;
  }
}

/** Display name for a link target: last path part, no .md, "Note > Heading" for fragments. */
export function linkName(target: string): string {
  const [name, ...frags] = target.trim().split("#");
  const base = name.split("/").pop()!.replace(/\.md$/i, "") || name;
  // [[#Heading]] in the same note reads as the heading alone.
  return [base, ...frags.map((f) => f.trim().replace(/^\^/, ""))].filter(Boolean).join(" › ");
}

const marked = new Marked({ gfm: true, breaks: false });
marked.use({
  extensions: [
    {
      name: "blockMath",
      level: "block",
      start: (src: string) => src.match(/^\$\$/m)?.index,
      tokenizer(src: string) {
        const m = /^\$\$([\s\S]+?)\$\$[^\n]*(?:\n|$)/.exec(src);
        if (m) return { type: "blockMath", raw: m[0], text: m[1].trim() };
        return undefined;
      },
      renderer(tok: unknown) {
        return `<div class="math-block" dir="ltr">${mathHtml((tok as unknown as { text: string }).text, true)}</div>\n`;
      },
    },
    {
      name: "inlineMath",
      level: "inline",
      start: (src: string) => src.indexOf("$"),
      tokenizer(src: string) {
        const m = /^\$(?!\s)((?:\\\$|[^$\n])+?)(?<!\s)\$(?!\d)/.exec(src);
        if (m) return { type: "inlineMath", raw: m[0], text: m[1] };
        return undefined;
      },
      renderer(tok: unknown) {
        return `<span class="math-inline" dir="ltr">${mathHtml((tok as unknown as { text: string }).text, false)}</span>`;
      },
    },
    {
      name: "embed",
      level: "inline",
      start: (src: string) => src.indexOf("![["),
      tokenizer(src: string) {
        const m = /^!\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/.exec(src);
        if (m) return { type: "embed", raw: m[0], target: m[1].trim(), size: (m[2] ?? "").trim() };
        return undefined;
      },
      renderer(tok: unknown) {
        const t = tok as unknown as { target: string; size: string };
        return `<span class="embed" data-embed="${escapeHtml(t.target)}" data-size="${escapeHtml(t.size)}"></span>`;
      },
    },
    {
      name: "wikilink",
      level: "inline",
      start: (src: string) => src.indexOf("[["),
      tokenizer(src: string) {
        const m = /^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/.exec(src);
        // Without an alias, show the note's name, not its folder path: [[Books/Dune]] reads "Dune".
        if (m) return { type: "wikilink", raw: m[0], target: m[1].trim(), label: (m[2] ?? linkName(m[1])).trim() };
        return undefined;
      },
      renderer(tok: unknown) {
        const t = tok as unknown as { target: string; label: string };
        return `<a class="wikilink" href="#" data-target="${escapeHtml(t.target)}">${escapeHtml(t.label)}</a>`;
      },
    },
    {
      name: "mark",
      level: "inline",
      start: (src: string) => src.indexOf("=="),
      tokenizer(this: { lexer: { inlineTokens(s: string): unknown[] } }, src: string) {
        const m = /^==(?!\s)([^=\n]+?)==/.exec(src);
        if (!m) return undefined;
        const color = emojiColor(m[1]);
        return { type: "mark", raw: m[0], color: color?.color, tokens: this.lexer.inlineTokens(m[1].slice(color?.length ?? 0)) };
      },
      renderer(this: { parser: { parseInline(t: unknown[]): string } }, tok: unknown) {
        const m = tok as unknown as { tokens: unknown[]; color?: string };
        return `<mark${m.color ? ` class="hl-${m.color}"` : ""}>${this.parser.parseInline(m.tokens)}</mark>`;
      },
    },
    {
      name: "underline",
      level: "inline",
      start: (src: string) => src.indexOf("++"),
      tokenizer(this: { lexer: { inlineTokens(s: string): unknown[] } }, src: string) {
        const m = /^\+\+(?!\s)([^+\n]+?)\+\+/.exec(src);
        if (m) return { type: "underline", raw: m[0], tokens: this.lexer.inlineTokens(m[1]) };
        return undefined;
      },
      renderer(this: { parser: { parseInline(t: unknown[]): string } }, tok: unknown) {
        return `<u>${this.parser.parseInline((tok as unknown as { tokens: unknown[] }).tokens)}</u>`;
      },
    },
    {
      name: "footnoteDef",
      level: "block",
      start: (src: string) => src.match(/^\[\^[^\]\s]+\]:/m)?.index,
      tokenizer(src: string) {
        // `[^id]: text`, with following lines indented by 2+ spaces or a tab continuing it.
        const m = /^\[\^([^\]\s]+)\]:[ \t]*([^\n]*(?:\n(?: {2,}|\t)[^\n]*)*)(?:\n|$)/.exec(src);
        if (!m) return undefined;
        const id = m[1];
        if (!fn.defs.has(id)) fn.defs.set(id, m[2].replace(/\n(?: {2,}|\t)/g, "\n").trim());
        return { type: "footnoteDef", raw: m[0] };
      },
      renderer() { return ""; },
    },
    {
      name: "footnoteRef",
      level: "inline",
      start: (src: string) => { const i = src.search(/\[\^|\^\[/); return i < 0 ? undefined : i; },
      tokenizer(src: string) {
        const ref = /^\[\^([^\]\s]+)\]/.exec(src);
        if (ref) return { type: "footnoteRef", raw: ref[0], id: ref[1] };
        // ^[an inline note]: numbered with the others, its text written in place.
        const inline = /^\^\[([^\]\n]+)\]/.exec(src);
        if (inline) {
          const id = `inline-${++fn.inline}`;
          fn.defs.set(id, inline[1].trim());
          return { type: "footnoteRef", raw: inline[0], id };
        }
        return undefined;
      },
      renderer(tok: unknown) {
        const id = (tok as unknown as { id: string }).id;
        if (!fn.defs.has(id)) return escapeHtml(`[^${id}]`);
        let n = fn.order.indexOf(id) + 1;
        if (!n) { fn.order.push(id); n = fn.order.length; }
        const k = (fn.uses.get(id) ?? 0) + 1;
        fn.uses.set(id, k);
        const slug = escapeHtml(fnSlug(id));
        return `<sup class="fn-ref"><a href="#fn-${slug}" id="fnref-${slug}${k > 1 ? `-${k}` : ""}" data-fn="${slug}">${n}</a></sup>`;
      },
    },
    {
      name: "hashtag",
      level: "inline",
      start: (src: string) => { const m = /(^|\s)#[\p{L}\p{N}_]/u.exec(src); return m ? m.index + m[1].length : undefined; },
      tokenizer(src: string) {
        const m = /^#([\p{L}\p{N}_][\p{L}\p{N}_/-]*)/u.exec(src);
        if (m && !/^\d+$/.test(m[1])) return { type: "hashtag", raw: m[0], tag: m[1] };
        return undefined;
      },
      renderer(tok: unknown) {
        const tag = (tok as unknown as { tag: string }).tag;
        return `<a class="tag" href="#" data-tag="${escapeHtml(tag)}">#${escapeHtml(tag)}</a>`;
      },
    },
  ] as never,
  renderer: {
    heading({ tokens, depth }) {
      const text = this.parser.parseInline(tokens);
      const plain = text.replace(/<[^>]+>/g, "");
      return `<h${depth} id="h-${slugify(unescapeHtml(plain))}" dir="auto">${text}</h${depth}>\n`;
    },
    paragraph({ tokens }) {
      return `<p dir="auto">${this.parser.parseInline(tokens)}</p>\n`;
    },
    code({ text, lang }) {
      const language = (lang ?? "").trim().split(/\s+/)[0].toLowerCase();
      if (language === "mermaid") return `<div class="mermaid-block" data-mermaid="${encodeURIComponent(text)}"></div>\n`;
      // Notes that match a search; elsewhere (an export, the site) the search itself shows.
      if (language === "query") return `<div class="query-block" data-query="${encodeURIComponent(text.trim())}"><pre><code>${escapeHtml(text)}</code></pre></div>\n`;
      let body: string;
      try {
        body = language && hljs.getLanguage(language) ? hljs.highlight(text, { language, ignoreIllegals: true }).value : escapeHtml(text);
      } catch {
        body = escapeHtml(text);
      }
      return `<div class="code-block" dir="ltr"><div class="code-head"><span class="code-lang">${escapeHtml(language)}</span><button type="button" class="code-copy" data-copy></button></div><pre><code class="hljs">${body}</code></pre></div>\n`;
    },
    checkbox({ checked }) {
      return `<input type="checkbox" class="task-box"${checked ? " checked" : ""}> `;
    },
    image({ href, title, text }) {
      const local = !/^(https?:|data:|blob:)/i.test(href);
      const t = title ? ` title="${escapeHtml(title)}"` : "";
      if (local) return `<span class="embed" data-embed="${escapeHtml(safeDecode(href))}" data-alt="${escapeHtml(text)}"></span>`;
      if (isEmbedUrl(href)) return `<a class="url-embed" href="${escapeHtml(href)}">${escapeHtml(href)}</a>`;
      // `![alt|center|300](https://...)`: size and alignment from the alt text.
      const spec = parseImgSpec(text);
      const style = [spec.width ? `width:${cssWidth(spec.width)}` : "", spec.height && !spec.width?.endsWith("%") ? `height:${spec.height}px;object-fit:cover` : ""].filter(Boolean).join(";");
      return `<img src="${escapeHtml(href)}" alt="${escapeHtml(spec.text.join(" "))}"${t}${spec.align ? ` class="img-align-${spec.align}"` : ""}${style ? ` style="${style}"` : ""} loading="lazy">`;
    },
    blockquote({ tokens }) {
      const inner = this.parser.parse(tokens);
      const m = /^<p dir="auto">\[!([\w-]+)\]([+-]?)[ \t]*([^\n<]*)(?:<br>\n?|\n|(?=<\/p>))/.exec(inner);
      if (!m) return `<blockquote dir="auto">${inner}</blockquote>\n`;
      const raw = m[1].toLowerCase();
      const type = calloutType(raw);
      const title = m[3].trim() || calloutName(raw);
      let rest = inner.slice(m[0].length);
      rest = rest.startsWith("</p>") ? rest.slice(4) : `<p dir="auto">${rest}`;
      const body = rest.trim() ? `<div class="callout-body callout-content">${rest}</div>` : "";
      if (m[2]) {
        return `<details class="callout callout-${type}" data-callout="${type}"${m[2] === "+" ? " open" : ""}><summary class="callout-title" dir="auto">${title}</summary>${body}</details>\n`;
      }
      return `<div class="callout callout-${type}" data-callout="${type}"><div class="callout-title" dir="auto">${title}</div>${body}</div>\n`;
    },
  },
});

/** Render Markdown to sanitized HTML (math, callouts, code, tasks, embeds, footnotes). */
export function renderMarkdown(src: string, opts: { breaks?: boolean } = {}): string {
  const [, text] = splitFrontMatter(src);
  const body = anchorBlockIds(withoutComments(text));
  const outer = fn;
  fn = newFootnotes();
  try {
    let html = marked.parse(body, { async: false, breaks: opts.breaks ?? false }) as string;
    html += footnoteSection(opts.breaks ?? false);
    html = taskStates(framePlaces(html));
    return DOMPurify.sanitize(html, { ALLOWED_URI_REGEXP: SAFE_URI, ADD_ATTR: ["data-target", "dir", "target"], ADD_TAGS: ["details", "summary"] });
  } finally {
    fn = outer;
  }
}

/** Every task gets its number in the note and its state: `[ ]`, `[x]`, and any other mark such as `[/]` or `[-]`, which counts as ticked like in Obsidian. */
function taskStates(html: string): string {
  let n = 0;
  return html.replace(/<li>(<p dir="auto">)?(?:<input type="checkbox" class="task-box"( checked)?>|\[(&(?:#\d+|[a-z]+);|[^\s[\]&])\](?= ))/g, (_, p: string | undefined, checked: string | undefined, mark: string | undefined) => {
    const state = mark ?? (checked ? "x" : " ");
    return `<li class="task-list-item" data-task="${state}">${p ?? ""}<input type="checkbox" class="task-box" data-task="${n++}"${mark ? ` data-state="${mark}"` : ""}${state === " " ? "" : " checked"}>`;
  });
}

/** `<iframe>`s written in the note, as places for a view to put the page in; elsewhere they read as a link. */
function framePlaces(html: string): string {
  return html.replace(/<iframe\b((?:"[^"]*"|'[^']*'|[^'">])*)>(?:[^<]*<\/iframe\s*>)?/gi, (_, attrs: string) => {
    const get = (name: string) => { const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(attrs); return m ? unescapeHtml(m[1] ?? m[2] ?? m[3]) : ""; };
    const page = framedPage(get("src"));
    if (!page) return "";
    const size = (v: string) => (/^\d+(?:%|px)?$/.test(v.trim()) ? v.trim() : "");
    return `<span class="web-embed" data-src="${escapeHtml(page.href)}" data-width="${size(get("width"))}" data-height="${size(get("height"))}"><a href="${escapeHtml(page.href)}">${escapeHtml(get("title") || page.hostname)}</a></span>`;
  });
}

// ---------- Footnotes ----------

interface Footnotes { defs: Map<string, string>; order: string[]; uses: Map<string, number>; inline: number }
const newFootnotes = (): Footnotes => ({ defs: new Map(), order: [], uses: new Map(), inline: 0 });
/** The footnotes of the note being rendered. */
let fn = newFootnotes();
const fnSlug = (id: string) => id.replace(/[^\p{L}\p{N}_-]/gu, "_");

/** The list of footnotes under the note, in the order they are first referenced. */
function footnoteSection(breaks: boolean): string {
  if (!fn.order.length) return "";
  const done = fn;
  const items: string[] = [];
  // A footnote's own text can reference another footnote; those join the end of the list.
  for (let i = 0; i < done.order.length; i++) {
    const id = done.order[i];
    const slug = escapeHtml(fnSlug(id));
    const body = marked.parse(done.defs.get(id) ?? "", { async: false, breaks }) as string;
    const back = `<a href="#fnref-${slug}" class="fn-back" data-fn-back="${slug}" aria-label="↩">↩</a>`;
    items.push(`<li id="fn-${slug}" dir="auto">${body.replace(/<\/p>\s*$/, ` ${back}</p>`)}${/<\/p>\s*$/.test(body) ? "" : back}</li>`);
  }
  return `<section class="footnotes" role="doc-endnotes"><hr><ol>${items.join("")}</ol></section>\n`;
}

/** Footnote definitions in a note (`[^id]: text`), for the editor's live preview. */
export function footnoteDefs(src: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of stripCode(src).matchAll(/^\[\^([^\]\s]+)\]:[ \t]*([^\n]*(?:\n(?: {2,}|\t)[^\n]*)*)/gm)) {
    if (!out.has(m[1])) out.set(m[1], src.slice(m.index! + m[0].length - m[2].length, m.index! + m[0].length).replace(/\n(?: {2,}|\t)/g, "\n").trim());
  }
  return out;
}

/** Line numbers (0-based) of task list items, in document order. */
export function taskLines(src: string): number[] {
  const out: number[] = [];
  const lines = blankComments(src).split("\n");
  const [, , start] = splitFrontMatter(src);
  let fence = false;
  for (let i = start; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) fence = !fence;
    if (!fence && /^(?:\s*>)*\s*(?:[-*+]|\d+[.)])\s+\[[^[\]]\]\s/.test(`${lines[i]} `)) out.push(i);
  }
  return out;
}

/** Toggle the n-th task checkbox in the source. */
export function toggleTask(src: string, n: number, checked: boolean): string {
  const line = taskLines(src)[n];
  if (line === undefined) return src;
  const lines = src.split("\n");
  lines[line] = lines[line].replace(/\[[^[\]]\]/, checked ? "[x]" : "[ ]");
  return lines.join("\n");
}

/** Split a note into slides on lines containing only `---` (outside code and front matter). */
export function splitSlides(src: string): string[] {
  const [, body] = splitFrontMatter(src);
  const slides: string[] = [];
  let cur: string[] = [];
  let fence = false;
  for (const l of body.split("\n")) {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    if (!fence && /^\s*---\s*$/.test(l)) {
      slides.push(cur.join("\n"));
      cur = [];
    } else cur.push(l);
  }
  slides.push(cur.join("\n"));
  return slides.filter((s) => s.trim());
}
