// Bookmarks: links and quick ideas saved as plain Markdown notes in one
// folder. Front matter keeps the address, preview and state (inbox,
// favourite, archived); the body is the person's own notes on the item,
// and an optional copy of the page's text follows a marker so the page can
// be read offline.
import { parseProps, serializeProps, type Prop } from "../lib/frontmatter";
import { splitFrontMatter } from "../lib/markdown";

export type BookmarkKind = "link" | "text" | "image" | "file";

export interface Bookmark {
  path: string;
  kind: BookmarkKind;
  url?: string;
  /** A file kept with the bookmark (a dropped PDF, a pasted image): its vault path. */
  file?: string;
  title: string;
  description?: string;
  image?: string;
  site?: string;
  tags: string[];
  /** Named lists the person sorted it into (reading list, gifts...). */
  lists: string[];
  favorite: boolean;
  archived: boolean;
  /** Read later: still in the inbox. */
  unread: boolean;
  saved: string;
  /** The person's notes, without the saved page text. */
  notes: string;
  /** Text of the page saved for reading offline. */
  pageText: string;
}

export interface PageMeta {
  url: string;
  title?: string;
  description?: string;
  image?: string;
  site?: string;
}

export const IMAGE_RX = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;

/** The kind of a bookmark from what it holds. */
export const kindOf = (b: { url?: string; file?: string }): BookmarkKind => (b.file ? (IMAGE_RX.test(b.file) ? "image" : "file") : b.url ? "link" : "text");

/** "2026-12-03 20:00" (the saved stamp) as a date, or null. */
export function savedDate(saved: string): Date | null {
  const m = saved.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0)) : null;
}

/** File size for people: "840 KB", "2.4 MB". */
export function sizeText(bytes: number, locale = "en"): string {
  const units = ["B", "KB", "MB", "GB"];
  let n = bytes, i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toLocaleString(locale, { maximumFractionDigits: i > 1 ? 1 : 0 })} ${units[i]}`;
}

export const SAVED_MARK = "<!-- saved-page -->";

const URL_RX = /^https?:\/\/[^\s<>"]+$/i;
export const isUrl = (s: string) => URL_RX.test(s.trim());

/** Every web address in pasted text, in order, without repeats. */
export function urlsIn(text: string): string[] {
  const found = text.match(/https?:\/\/[^\s<>"'()]+[^\s<>"'().,;:!?]/gi) ?? [];
  return [...new Set(found)];
}

export function siteOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

const absolute = (href: string | null | undefined, base: string) => {
  if (!href) return undefined;
  try { return new URL(href.trim(), base).toString(); } catch { return undefined; }
};
const clean = (s: string | null | undefined) => s?.replace(/\s+/g, " ").trim() || undefined;

/** Title, description, preview image and site name from a page's HTML. */
export function parseMeta(html: string, url: string): PageMeta {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const meta = (...names: string[]) => {
    for (const n of names) {
      const el = doc.querySelector(`meta[property="${n}"], meta[name="${n}"]`);
      const v = clean(el?.getAttribute("content"));
      if (v) return v;
    }
    return undefined;
  };
  return {
    url,
    title: meta("og:title", "twitter:title") ?? clean(doc.querySelector("title")?.textContent) ?? clean(doc.querySelector("h1")?.textContent),
    description: meta("og:description", "twitter:description", "description"),
    image: absolute(meta("og:image", "og:image:url", "twitter:image", "twitter:image:src"), url),
    site: meta("og:site_name", "application-name") ?? siteOf(url),
  };
}

/** The readable part of a page as Markdown: headings, paragraphs, lists, quotes and code. */
export function pageToMarkdown(html: string, url: string, limit = 60_000): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script, style, noscript, iframe, svg, form, nav, header, footer, aside, button, [role=navigation], [aria-hidden=true]").forEach((el) => el.remove());
  // The block with the most paragraph text is usually the article.
  const candidates = [...doc.querySelectorAll("article, main, [role=main], .post, .article, .content, #content")];
  const score = (el: Element) => [...el.querySelectorAll("p")].reduce((n, p) => n + (p.textContent?.length ?? 0), 0);
  const root = candidates.sort((a, b) => score(b) - score(a))[0] ?? doc.body;
  if (!root) return "";
  const out: string[] = [];
  const inline = (el: Element): string => {
    let s = "";
    el.childNodes.forEach((n) => {
      if (n.nodeType === 3) s += n.textContent ?? "";
      else if (n.nodeType === 1) {
        const e = n as Element;
        const inner = inline(e);
        const tag = e.tagName;
        if (tag === "A") { const href = absolute(e.getAttribute("href"), url); s += href && inner.trim() && !href.startsWith("javascript:") ? `[${inner.trim()}](${href})` : inner; }
        else if (tag === "STRONG" || tag === "B") s += inner.trim() ? `**${inner.trim()}**` : "";
        else if (tag === "EM" || tag === "I") s += inner.trim() ? `*${inner.trim()}*` : "";
        else if (tag === "CODE") s += inner ? `\`${inner}\`` : "";
        else if (tag === "BR") s += "\n";
        else if (tag === "IMG") { const src = absolute(e.getAttribute("src"), url); if (src && !src.startsWith("data:")) s += `![${e.getAttribute("alt") ?? ""}](${src})`; }
        else s += inner;
      }
    });
    return s.replace(/[ \t ]+/g, " ");
  };
  const walk = (el: Element) => {
    for (const child of [...el.children]) {
      const tag = child.tagName;
      const text = () => inline(child).trim();
      if (/^H[1-6]$/.test(tag)) { const t = text(); if (t) out.push(`${"#".repeat(Math.min(6, Number(tag[1]) + 1))} ${t}`); }
      else if (tag === "P") { const t = text(); if (t) out.push(t); }
      else if (tag === "UL" || tag === "OL") {
        const items = [...child.children].filter((li) => li.tagName === "LI").map((li, i) => `${tag === "OL" ? `${i + 1}.` : "-"} ${inline(li).trim()}`).filter((l) => l.length > 2);
        if (items.length) out.push(items.join("\n"));
      } else if (tag === "BLOCKQUOTE") { const t = text(); if (t) out.push(t.split("\n").map((l) => `> ${l}`).join("\n")); }
      else if (tag === "PRE") { const t = child.textContent ?? ""; if (t.trim()) out.push(`\`\`\`\n${t.replace(/\n+$/, "")}\n\`\`\``); }
      else if (tag === "IMG") { const src = absolute(child.getAttribute("src"), url); if (src && !src.startsWith("data:")) out.push(`![${child.getAttribute("alt") ?? ""}](${src})`); }
      else if (tag === "FIGURE") { const t = text(); if (t) out.push(t); }
      else if (tag === "TABLE") { const t = clean(child.textContent); if (t) out.push(t); }
      else walk(child);
      if (out.join("\n\n").length > limit) return;
    }
  };
  walk(root);
  if (!out.length) { const t = clean(root.textContent); if (t) out.push(t); }
  const md = out.join("\n\n");
  return md.length > limit ? `${md.slice(0, limit)}…` : md;
}

const str = (v: unknown) => (Array.isArray(v) ? v.join(", ") : typeof v === "string" ? v : "");
const yes = (v: unknown) => /^(true|yes|1)$/i.test(str(v));

/** Read a bookmark note. Notes without `type: bookmark` are not bookmarks. */
export function readBookmark(path: string, content: string): Bookmark | null {
  const props = Object.fromEntries(parseProps(content).map((p) => [p.key, p.value]));
  if (str(props.type) !== "bookmark") return null;
  const [, body] = splitFrontMatter(content);
  const at = body.indexOf(SAVED_MARK);
  const url = str(props.url) || undefined;
  const listOf = (v: unknown) => (Array.isArray(v) ? v : str(v).split(",")).map((x) => String(x).trim()).filter(Boolean);
  const tags = listOf(props.tags);
  const file = str(props.file) || undefined;
  const name = path.split("/").pop()!.replace(/\.md$/i, "");
  return {
    path,
    kind: kindOf({ url, file }),
    url,
    file,
    title: str(props.title) || name,
    description: str(props.description) || undefined,
    image: str(props.image) || undefined,
    site: str(props.site) || (url ? siteOf(url) : undefined),
    tags: tags.map((x) => x.replace(/^#/, "")),
    lists: listOf(props.lists),
    favorite: yes(props.favorite),
    archived: yes(props.archived),
    unread: props.read === undefined ? !yes(props.archived) : !yes(props.read),
    saved: str(props.saved),
    notes: (at >= 0 ? body.slice(0, at) : body).trim(),
    pageText: at >= 0 ? body.slice(at + SAVED_MARK.length).trim() : "",
  };
}

/** Write a bookmark back as note text. */
export function writeBookmark(b: Omit<Bookmark, "path" | "kind" | "lists"> & { lists?: string[] }): string {
  const props: Prop[] = [{ key: "type", value: "bookmark" }];
  const add = (key: string, value: string | string[] | undefined) => { if (value && (!Array.isArray(value) || value.length)) props.push({ key, value }); };
  add("url", b.url);
  add("file", b.file);
  add("title", b.title);
  add("description", b.description);
  add("image", b.image);
  add("site", b.site);
  add("tags", b.tags);
  add("lists", b.lists);
  add("saved", b.saved);
  if (b.favorite) add("favorite", "true");
  if (b.archived) add("archived", "true");
  add("read", b.unread ? "false" : "true");
  const body = [b.notes.trim(), b.pageText.trim() ? `${SAVED_MARK}\n\n${b.pageText.trim()}` : ""].filter(Boolean).join("\n\n");
  return `---\n${serializeProps(props)}\n---\n${body ? `\n${body}\n` : ""}`;
}

/** A file name from a title: no path characters, not too long. */
export function bookmarkFileName(title: string): string {
  const s = title.replace(/[\\/:*?"<>|#^[\]\n\r\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80).trim();
  return s || "Bookmark";
}

/** A title for a text capture: its first line, shortened. */
export function textTitle(text: string): string {
  const first = text.trim().split("\n")[0].replace(/^#+\s*/, "").trim();
  return first.length > 60 ? `${first.slice(0, 57).trim()}…` : first;
}

/**
 * A new note from a bookmark (for PARA folders or a Zettelkasten): a link to
 * the source, the description as a quote, and the person's notes.
 */
export function bookmarkToNote(b: Bookmark, sourceLabel: string): string {
  const props: Prop[] = [];
  if (b.url) props.push({ key: "source", value: b.url });
  if (b.tags.length) props.push({ key: "tags", value: b.tags });
  const lines: string[] = [];
  if (b.url) lines.push(`${sourceLabel}: [${b.title.replace(/[[\]]/g, "")}](${b.url})`);
  if (b.file) lines.push(`![[${b.file}]]`);
  if (b.description) lines.push(b.description.split("\n").map((l) => `> ${l}`).join("\n"));
  if (b.notes) lines.push(b.notes);
  const body = lines.join("\n\n");
  return props.length ? `---\n${serializeProps(props)}\n---\n\n${body}\n` : `${body}\n`;
}

const TRACKING_RX = /^(utm_[a-z]+|fbclid|gclid|mc_cid|mc_eid|igshid|si)$/i;

/**
 * One key for every way of writing the same address: "http://www.Site.com/a/"
 * and "https://site.com/a?utm_source=x" are the same page. Not a web address: the text itself.
 */
export function urlKey(url: string): string {
  const raw = url.trim();
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const port = u.port && !["80", "443"].includes(u.port) ? `:${u.port}` : "";
    const params = [...u.searchParams.entries()].filter(([k]) => !TRACKING_RX.test(k));
    const query = params.length ? `?${new URLSearchParams(params).toString()}` : "";
    const path = u.pathname.replace(/\/+$/, "");
    return `${host}${port}${path}${query}${u.hash.length > 1 ? u.hash : ""}`;
  } catch {
    return raw.toLowerCase();
  }
}

/** What makes two bookmarks the same thing: the page they point at, or the file they keep. */
const sameKey = (b: Bookmark) => (b.url ? `url:${urlKey(b.url)}` : b.file ? `file:${b.file.toLowerCase()}` : null);

/** Bookmarks saved more than once, in groups; the copy to keep comes first in each. */
export function duplicateGroups(list: Bookmark[]): Bookmark[][] {
  const by = new Map<string, Bookmark[]>();
  for (const b of list) {
    const k = sameKey(b);
    if (k) by.set(k, [...(by.get(k) ?? []), b]);
  }
  const named = (b: Bookmark) => (b.title && b.title !== b.url ? 1 : 0);
  return [...by.values()].filter((g) => g.length > 1).map((g) => [...g].sort((a, b) =>
    named(b) - named(a)
    || (b.notes.length + b.pageText.length) - (a.notes.length + a.pageText.length)
    || (a.saved || "9").localeCompare(b.saved || "9")
    || a.path.length - b.path.length
    || a.path.localeCompare(b.path)));
}

/** One bookmark from all its copies: nothing the person added to any copy is lost. */
export function mergeCopies(group: Bookmark[]): Omit<Bookmark, "path" | "kind"> {
  const [keep, ...rest] = group;
  const all = [keep, ...rest];
  const uniq = (xs: string[]) => [...new Set(xs)];
  const notes = uniq(all.map((b) => b.notes.trim()).filter(Boolean));
  const saved = all.map((b) => b.saved).filter(Boolean).sort()[0] ?? keep.saved;
  const { path: _p, kind: _k, ...base } = keep;
  return {
    ...base,
    title: keep.title,
    description: keep.description ?? rest.find((b) => b.description)?.description,
    image: keep.image ?? rest.find((b) => b.image)?.image,
    site: keep.site ?? rest.find((b) => b.site)?.site,
    tags: uniq(all.flatMap((b) => b.tags)),
    lists: uniq(all.flatMap((b) => b.lists)),
    favorite: all.some((b) => b.favorite),
    archived: all.every((b) => b.archived),
    unread: all.every((b) => b.unread),
    saved,
    notes: notes.filter((n) => !notes.some((m) => m !== n && m.includes(n))).join("\n\n"),
    pageText: all.map((b) => b.pageText).sort((a, b) => b.length - a.length)[0] ?? "",
  };
}
