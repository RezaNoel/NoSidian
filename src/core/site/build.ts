// Builds a static personal site from vault notes, in the spirit of Quartz:
// one page per published note, folder and tag pages, backlinks, a graph,
// full-text search, RSS and a sitemap. Pure function of its input, so the
// same code runs in the app, in the browser version and in tests. It needs a
// DOM (the app's webview or jsdom) to rewrite the rendered HTML.
//
// Every page is `<slug>/index.html` and every link is relative, so the site
// works at a domain root, under a sub-path (user.github.io/repo/) and on
// plain FTP hosts without rewrite rules.
import { FRAME_SANDBOX, YOUTUBE, parseEmbed } from "../../lib/mediaEmbeds";
import { fromTop } from "../../lib/linkText";
import { findAnchor, sectionOf, splitTarget } from "../../lib/anchors";
import { aliasesOf, aliasMap, hrefTarget, renderMarkdown, resolveHref, resolveLink, slugify, splitFrontMatter, stats, stripCode } from "../../lib/markdown";
import { isNoteTarget } from "../../lib/noteLinks";
import { getProp } from "../../lib/frontmatter";
import type { SiteComponent, SiteConfig } from "./config";
import { fill, isRtl, siteWords, websiteWords } from "./words";
import { buildWebsite, type ShellIn } from "./website";
import siteCss from "./siteStyle";
import websiteCss from "./websiteStyle";
import siteJs from "./site.client.js?raw";
import katexPkg from "katex/package.json";

export interface SiteInput {
  /** Every note in the vault (path -> Markdown). Selection happens here. */
  notes: Record<string, string>;
  /** Every other vault file (images, PDFs, audio), vault-relative. */
  files: string[];
  /** Files of the "own files" folder (vault paths), copied into the site as they are. */
  ownFiles?: string[];
  /** Last change time per path in ms, when known. */
  mtimes?: Record<string, number>;
  config: SiteConfig;
  /** Build time, for RSS and the "updated" fallback. */
  now?: number;
}

/** A file of the built site: text made here, or a vault file copied as is. */
export type SiteFile = { path: string; text: string } | { path: string; source: string };

export interface SiteBuild {
  files: SiteFile[];
  /** Published note path -> page path (for "open on site" and previews). */
  pages: Record<string, string>;
  warnings: string[];
}

interface Page {
  path: string;
  slug: string;
  title: string;
  src: string;
  body: string;
  tags: string[];
  date: number;
  description: string;
  links: Set<string>;
  html: string;
  text: string;
  minutes: number;
}

const truthy = (v: unknown) => typeof v === "string" && /^(true|yes|on|1)$/i.test(v.trim());
const falsy = (v: unknown) => typeof v === "string" && /^(false|no|off|0)$/i.test(v.trim());
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const IMAGE = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i;
const AUDIO = /\.(mp3|wav|ogg|m4a|flac|opus)$/i;
const VIDEO = /\.(mp4|webm|mov|mkv)$/i;

/** One URL-safe path segment: spaces become dashes, Latin letters lower case, other scripts kept. */
export function slugSegment(s: string): string {
  return s.trim().replace(/\s+/g, "-").replace(/[^\p{L}\p{N}\p{M}._-]/gu, "").replace(/-+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "untitled";
}

/** Is this note part of the site under the current selection rules? */
export function isPublished(path: string, src: string, cfg: SiteConfig): boolean {
  const lower = path.toLowerCase();
  if (lower.split("/").some((p) => p.startsWith("."))) return false;
  const sel = cfg.selection;
  if (sel.ignore.some((ig) => { const i = ig.trim().toLowerCase().replace(/^\/+|\/+$/g, ""); return i && (lower === i || lower.startsWith(i + "/") || lower === i + ".md"); })) return false;
  const own = cfg.code.folder.trim().replace(/^\/+|\/+$/g, "").toLowerCase();
  if (own && lower.startsWith(own + "/")) return false;
  const publish = getProp(src, "publish");
  if (falsy(publish)) return false;
  if (sel.skipDrafts && truthy(getProp(src, "draft"))) return false;
  if (sel.mode === "marked") return truthy(publish);
  if (sel.mode === "folder") {
    const f = sel.folder.trim().replace(/^\/+|\/+$/g, "").toLowerCase();
    return !f || lower.startsWith(f + "/");
  }
  return true;
}

function noteTags(src: string): string[] {
  const out = new Set<string>();
  const fm = getProp(src, "tags");
  for (const t of Array.isArray(fm) ? fm : typeof fm === "string" ? fm.split(",") : []) if (t.trim()) out.add(t.trim().replace(/^#/, ""));
  const [, body] = splitFrontMatter(src);
  for (const m of stripCode(body).matchAll(/(^|\s)#([\p{L}\p{N}_][\p{L}\p{N}_/-]*)/gu)) if (!/^\d+$/.test(m[2])) out.add(m[2]);
  return [...out];
}

function noteDate(src: string, path: string, mtimes: Record<string, number> | undefined, now: number): number {
  for (const k of ["date", "published", "created", "modified", "updated"]) {
    const v = getProp(src, k);
    if (typeof v === "string" && v) {
      const t = Date.parse(v);
      if (!Number.isNaN(t)) return t;
    }
  }
  return mtimes?.[path] ?? now;
}

/** Relative prefix from a page at `depth` folders below the root. */
const up = (depth: number) => (depth ? "../".repeat(depth) : "./");
const pageUrl = (slug: string) => (slug ? slug + "/" : "");
const depthOf = (slug: string) => (slug ? slug.split("/").length : 0);

export function buildSite(input: SiteInput): SiteBuild {
  const cfg = input.config;
  const now = input.now ?? Date.now();
  const w = siteWords(cfg.language);
  const warnings: string[] = [];
  const root = cfg.selection.mode === "folder" ? cfg.selection.folder.trim().replace(/^\/+|\/+$/g, "") : "";
  const rel = (p: string) => (root && p.toLowerCase().startsWith(root.toLowerCase() + "/") ? p.slice(root.length + 1) : p);

  // 1. Pick the notes and give each a unique slug.
  const published = Object.keys(input.notes).filter((p) => /\.md$/i.test(p) && isPublished(p, input.notes[p], cfg)).sort();
  const taken = new Set<string>(["tags", "static", "404"]);
  const site = cfg.style === "website";
  if (site) {
    for (const wp of cfg.website.pages) if (wp.slug) taken.add(wp.slug);
    if (cfg.website.blog.enabled) taken.add(cfg.website.blog.slug);
  }
  const pages = new Map<string, Page>();
  const homePath = site ? null : cfg.home && published.includes(cfg.home) ? cfg.home : published.find((p) => rel(p).toLowerCase() === "index.md") ?? null;
  for (const path of published) {
    const src = input.notes[path];
    let slug: string;
    if (path === homePath) slug = "";
    else {
      const parts = rel(path).replace(/\.md$/i, "").split("/").map(slugSegment);
      // A folder's index.md is that folder's page.
      if (parts.length > 1 && parts[parts.length - 1] === "index") parts.pop();
      slug = parts.join("/");
      let n = 2;
      const base = slug;
      while (taken.has(slug)) slug = `${base}-${n++}`;
    }
    taken.add(slug);
    const [, body] = splitFrontMatter(src);
    const titleProp = getProp(src, "title");
    const fileTitle = path.split("/").pop()!.replace(/\.md$/i, "");
    const title = (typeof titleProp === "string" && titleProp) || (path === homePath && fileTitle.toLowerCase() === "index" ? cfg.title : fileTitle);
    const desc = getProp(src, "description");
    pages.set(path, {
      path, slug, title, src, body, tags: noteTags(src), date: noteDate(src, path, input.mtimes, now),
      description: typeof desc === "string" ? desc : "", links: new Set(), html: "", text: "", minutes: stats(src).minutes,
    });
  }
  const notePaths = [...pages.keys()];
  const aliases = aliasMap([...pages.values()].map((p) => ({ path: p.path, aliases: aliasesOf(p.src) })));

  // 2. Attachments: copied on first use, under their own (slugged) path.
  const fileSet = input.files;
  const byName = new Map<string, string>();
  for (const f of fileSet) {
    const n = f.split("/").pop()!.toLowerCase();
    if (!byName.has(n)) byName.set(n, f);
  }
  const fileByLower = new Map(fileSet.map((f) => [f.toLowerCase(), f]));
  const copied = new Map<string, string>();
  const assetOf = (target: string, from: string): string | null => {
    const clean = fromTop(decodeURIComponent(target.split("#")[0].split("|")[0]).trim(), from);
    const dir = from.includes("/") ? from.slice(0, from.lastIndexOf("/") + 1) : "";
    const found = fileByLower.get((dir + clean).toLowerCase()) ?? fileByLower.get(clean.toLowerCase()) ?? byName.get(clean.split("/").pop()!.toLowerCase());
    if (!found) return null;
    let out = copied.get(found);
    if (!out) {
      const r = rel(found);
      const inside = r !== found || !root;
      const parts = r.split("/");
      const name = parts.pop()!;
      const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")).toLowerCase() : "";
      const stem = name.slice(0, name.length - ext.length);
      out = [...(inside ? [] : ["files"]), ...parts.map(slugSegment), slugSegment(stem) + ext].join("/");
      copied.set(found, out);
    }
    return out;
  };

  const pageOf = (target: string, from: string): Page | null => {
    const p = resolveLink(fromTop(target, from), notePaths, aliases);
    return p ? pages.get(p) ?? null : null;
  };
  /** Where a link's `#heading` or `#^block` part is on its page. */
  const hashOf = (page: Page, frag: string) => (frag ? `#${findAnchor(page.src, frag)?.id ?? `h-${slugify(frag.replace(/^\^/, ""))}`}` : "");

  // 3. Render each note and rewrite its links for the site.
  const renderBody = (page: Page, depth: number, nested: number): string => {
    const tpl = document.createElement("template");
    tpl.innerHTML = renderMarkdown(page.src);
    const frag = tpl.content;
    const href = (slug: string, hash = "") => up(depth) + pageUrl(slug) + hash;
    for (const a of [...frag.querySelectorAll<HTMLAnchorElement>("a.wikilink")]) {
      const raw = a.getAttribute("data-target") ?? "";
      const { name, frag: part } = splitTarget(raw);
      if (!name) { a.setAttribute("href", hashOf(page, part) || "#"); a.className = "internal"; a.removeAttribute("data-target"); continue; }
      const target = pageOf(name, page.path);
      if (!target) {
        const span = document.createElement("span");
        span.className = "broken";
        span.textContent = a.textContent;
        a.replaceWith(span);
        continue;
      }
      if (nested === 0) page.links.add(target.path);
      a.setAttribute("href", href(target.slug, hashOf(target, part)));
      a.className = "internal";
      a.setAttribute("data-slug", target.slug);
      a.removeAttribute("data-target");
    }
    // Markdown links to notes ([text](Other.md)) and to vault files.
    for (const a of [...frag.querySelectorAll<HTMLAnchorElement>("a[href]:not(.internal):not(.tag)")]) {
      const h = a.getAttribute("href") ?? "";
      if (/^([a-z]+:|#|\/\/)/i.test(h)) {
        if (/^https?:/i.test(h)) { a.setAttribute("target", "_blank"); a.setAttribute("rel", "noopener"); a.classList.add("external"); }
        continue;
      }
      const to = hrefTarget(h);
      const decoded = to?.path ?? h;
      const at = to && isNoteTarget(decoded) ? resolveHref(decoded, page.path, notePaths) : null;
      const target = at ? pages.get(at) : null;
      if (target) {
        if (nested === 0) page.links.add(target.path);
        a.setAttribute("href", href(target.slug, hashOf(target, to!.frag)));
        a.className = "internal";
        a.setAttribute("data-slug", target.slug);
        continue;
      }
      const asset = assetOf(decoded, page.path);
      if (asset) a.setAttribute("href", up(depth) + asset);
    }
    for (const a of [...frag.querySelectorAll<HTMLAnchorElement>("a.tag")]) {
      const tag = a.getAttribute("data-tag") ?? "";
      a.removeAttribute("data-tag");
      if (cfg.features.tagPages) a.setAttribute("href", up(depth) + "tags/" + tag.split("/").map(slugSegment).join("/") + "/");
      else a.removeAttribute("href");
    }
    for (const el of [...frag.querySelectorAll<HTMLElement>("span.embed")]) {
      const target = el.getAttribute("data-embed") ?? "";
      const size = el.getAttribute("data-size") ?? "";
      const alt = el.getAttribute("data-alt") ?? size;
      const { name, frag: part } = splitTarget(target);
      const asset = name ? assetOf(name, page.path) : null;
      let node: string;
      if (asset && IMAGE.test(name)) {
        const m = /^(\d+)(?:x(\d+))?$/.exec(size);
        const dims = m ? ` width="${m[1]}"${m[2] ? ` height="${m[2]}"` : ""}` : "";
        node = `<img src="${esc(up(depth) + asset)}" alt="${esc(m ? "" : alt)}" loading="lazy"${dims}>`;
      } else if (asset && AUDIO.test(name)) node = `<audio controls preload="none" src="${esc(up(depth) + asset)}"></audio>`;
      else if (asset && VIDEO.test(name)) node = `<video controls preload="metadata" src="${esc(up(depth) + asset)}"></video>`;
      else if (asset && /\.pdf$/i.test(name)) node = `<iframe class="pdf" src="${esc(up(depth) + asset)}" title="${esc(name)}" loading="lazy"></iframe>`;
      else if (asset) node = `<a href="${esc(up(depth) + asset)}" download>${esc(name.split("/").pop()!)}</a>`;
      else {
        const inner = name ? pageOf(name, page.path) : page;
        // `#heading` or `#^block` embeds only that part.
        const src = inner && nested < 1 && (part || inner !== page) ? sectionOf(inner.src, part) : null;
        if (inner && src !== null) {
          if (nested === 0) page.links.add(inner.path);
          const body = renderBody({ ...inner, src }, depth, nested + 1);
          node = `<blockquote class="transclude"><a class="transclude-title internal" href="${esc(href(inner.slug, hashOf(inner, part)))}" data-slug="${esc(inner.slug)}">${esc(inner.title)}</a>${body}</blockquote>`;
        } else if (inner) node = `<a class="internal" href="${esc(href(inner.slug))}" data-slug="${esc(inner.slug)}">${esc(inner.title)}</a>`;
        else node = `<span class="broken">${esc(name)}</span>`;
      }
      const holder = document.createElement("template");
      holder.innerHTML = node;
      el.replaceWith(holder.content);
    }
    for (const el of [...frag.querySelectorAll<HTMLElement>("span.web-embed, a.url-embed")]) {
      const url = el.getAttribute("data-src") ?? el.getAttribute("href") ?? "";
      const video = YOUTUBE.exec(url)?.[1];
      const src = video ? `https://www.youtube-nocookie.com/embed/${video}` : parseEmbed(url)?.src ?? (el.matches("a") ? "" : url);
      if (!src) continue;
      const frame = document.createElement("iframe");
      frame.setAttribute("src", src);
      frame.setAttribute("title", el.textContent ?? "");
      frame.setAttribute("loading", "lazy");
      frame.setAttribute("allowfullscreen", "");
      frame.setAttribute("sandbox", `${FRAME_SANDBOX} allow-popups`);
      const w = el.getAttribute("data-width") || "100%", h = el.getAttribute("data-height") || String(parseEmbed(url)?.height ?? 360);
      const px = (v: string) => (/^\d+$/.test(v) ? `${v}px` : v);
      frame.setAttribute("style", `border:0;max-width:100%;width:${px(w)};height:${px(h)}`);
      el.replaceWith(frame);
    }
    for (const box of frag.querySelectorAll("input.task-box")) box.setAttribute("disabled", "");
    const div = document.createElement("div");
    div.appendChild(frag);
    return div.innerHTML;
  };
  for (const page of pages.values()) {
    page.html = renderBody(page, depthOf(page.slug), 0);
    // The page shows the title above the text; a first heading that repeats it goes.
    const first = /^\s*<h1 id="[^"]*"[^>]*>([\s\S]*?)<\/h1>\s*/.exec(page.html);
    if (first && first[1].replace(/<[^>]+>/g, "").trim().toLowerCase() === page.title.trim().toLowerCase()) page.html = page.html.slice(first[0].length);
    const div = document.createElement("div");
    div.innerHTML = page.html;
    div.querySelectorAll(".katex-mathml, .code-head, script, style").forEach((n) => n.remove());
    page.text = (div.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!page.description) page.description = page.text.slice(0, 180);
  }

  // 4. Backlinks and tags.
  const backlinks = new Map<string, Page[]>();
  for (const p of pages.values()) for (const l of p.links) if (l !== p.path) {
    const list = backlinks.get(l) ?? [];
    list.push(p);
    backlinks.set(l, list);
  }
  const tagMap = new Map<string, Page[]>();
  for (const p of pages.values()) for (const t of p.tags) {
    const list = tagMap.get(t) ?? [];
    list.push(p);
    tagMap.set(t, list);
  }
  const recent = [...pages.values()].filter((p) => p.slug).sort((a, b) => b.date - a.date);
  const dateFmt = (t: number) => {
    try { return new Intl.DateTimeFormat(cfg.language, { year: "numeric", month: "long", day: "numeric" }).format(t); } catch { return new Date(t).toISOString().slice(0, 10); }
  };

  // 5. Page shell.
  const files: SiteFile[] = [];
  const rtl = isRtl(cfg.language);
  const fonts = [...new Set([cfg.theme.fonts.heading, cfg.theme.fonts.body, cfg.theme.fonts.code])].filter(Boolean);
  const fontLink = cfg.theme.googleFonts && fonts.length
    ? `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?${fonts.map((f) => "family=" + encodeURIComponent(f).replace(/%20/g, "+") + ":wght@400;600;700").join("&")}&display=swap">`
    : "";
  const absBase = cfg.baseUrl.trim() ? cfg.baseUrl.trim().replace(/\/*$/, "/") : "";


  // Shared by both page shells: <html>, <head> and the scripts at the end of <body>.
  const htmlOpen = (s: { slug: string }) =>
    `<html lang="${esc(cfg.language)}" dir="${rtl ? "rtl" : "ltr"}" data-theme-default="${cfg.theme.mode}" data-root="${up(depthOf(s.slug))}" data-slug="${esc(s.slug)}"${cfg.features.popovers ? ' data-popovers=""' : ""}${site ? ' data-style="website"' : ""}>`;
  const imageUrl = (v: string, depth: number, abs = false): string => {
    const x = v.trim();
    if (!x) return "";
    if (/^([a-z]+:|\/\/|data:)/i.test(x)) return x;
    const a = assetOf(x, "");
    if (!a) return "";
    return abs && absBase ? absBase + a : up(depth) + a;
  };
  const seo = cfg.seo;
  const analytics = [
    seo.googleAnalytics.trim() ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(seo.googleAnalytics.trim())}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag("js",new Date());gtag("config",${JSON.stringify(seo.googleAnalytics.trim())});</script>` : "",
    seo.plausible.trim() ? `<script defer data-domain="${esc(seo.plausible.trim())}" src="https://plausible.io/js/script.js"></script>` : "",
  ].join("");
  const headHtml = (s: { slug: string; title: string; description: string; content: string; page?: Page; image?: string }) => {
    const depth = depthOf(s.slug);
    const r = up(depth);
    const pageTitle = s.slug ? `${s.title} | ${cfg.title}` : cfg.title;
    const canonical = absBase ? absBase + pageUrl(s.slug) : "";
    const mathCss = /class="katex/.test(s.content) ? `<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@${katexPkg.version}/dist/katex.min.css" crossorigin="anonymous">` : "";
    const og = imageUrl(s.image || seo.image, depth, true);
    const icon = imageUrl(seo.favicon, depth);
    return `<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(pageTitle)}</title>
<meta name="description" content="${esc(s.description || cfg.description)}">
<meta property="og:title" content="${esc(s.title || cfg.title)}">
<meta property="og:description" content="${esc(s.description || cfg.description)}">
<meta property="og:type" content="${s.page && s.slug ? "article" : "website"}">
<meta property="og:site_name" content="${esc(cfg.title)}">
${og ? `<meta property="og:image" content="${esc(og)}"><meta name="twitter:card" content="summary_large_image">` : ""}
${seo.twitter.trim() ? `<meta name="twitter:site" content="${esc(seo.twitter.trim())}">` : ""}
${seo.noindex ? '<meta name="robots" content="noindex">' : ""}
${icon ? `<link rel="icon" href="${esc(icon)}">` : ""}
${canonical ? `<link rel="canonical" href="${esc(canonical)}"><meta property="og:url" content="${esc(canonical)}">` : ""}
${cfg.author ? `<meta name="author" content="${esc(cfg.author)}">` : ""}
${cfg.features.rss ? `<link rel="alternate" type="application/rss+xml" title="${esc(cfg.title)}" href="${r}index.xml">` : ""}
<script>(function(){var d=document.documentElement,s=null;try{s=localStorage.getItem("site-theme")}catch(e){}var m=s||d.getAttribute("data-theme-default");if(m==="auto")m=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";d.setAttribute("data-theme",m)})()</script>
${fontLink}
${mathCss}
<link rel="stylesheet" href="${r}static/site.css">
${analytics}
${cfg.head}
</head>`;
  };
  const FRAMEWORK_SCRIPTS: Record<string, string> = {
    react: '<script src="https://cdn.jsdelivr.net/npm/react@18.3.1/umd/react.production.min.js" crossorigin></script><script src="https://cdn.jsdelivr.net/npm/react-dom@18.3.1/umd/react-dom.production.min.js" crossorigin></script><script src="https://cdn.jsdelivr.net/npm/@babel/standalone@7/babel.min.js" crossorigin></script>',
    vue: '<script src="https://cdn.jsdelivr.net/npm/vue@3/dist/vue.global.prod.js" crossorigin></script>',
  };
  /** Framework libraries this page needs: the site-wide choice, plus any code section's. */
  const frameworksFor = (content: string) => {
    const need = new Set<string>();
    if (cfg.code.framework !== "none") need.add(cfg.code.framework);
    for (const m of content.matchAll(/data-framework="(react|vue)"/g)) need.add(m[1]);
    return [...need].map((f) => FRAMEWORK_SCRIPTS[f] ?? "").join("");
  };
  const bodyEnd = (s: { slug: string; content: string }) => {
    const r = up(depthOf(s.slug));
    const own = cfg.code.js.trim()
      ? (cfg.code.framework === "react" ? `<script type="text/babel" data-presets="react" src="${r}static/custom.js"></script>` : `<script src="${r}static/custom.js" defer></script>`)
      : "";
    return `${frameworksFor(s.content)}<script src="${r}static/site.js" defer></script>${own}${cfg.code.bodyEnd}`;
  };

  interface Shell { slug: string; title: string; description: string; content: string; page?: Page; listing?: boolean; headings?: { level: number; text: string; id: string }[] }

  const comp = (c: SiteComponent, s: Shell, depth: number): string => {
    const r = up(depth);
    const p = s.page;
    switch (c) {
      case "title":
        return `<a class="site-title" href="${r}">${esc(cfg.title)}</a>`;
      case "search":
        return `<button type="button" class="search-button" data-search aria-label="${esc(w.search)}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><span>${esc(w.search)}</span></button>`;
      case "darkmode":
        return `<button type="button" class="theme-button" data-theme-toggle aria-label="${esc(w.theme)}" title="${esc(w.theme)}"><svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg><svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z"/></svg></button>`;
      case "explorer":
        return `<nav class="explorer" aria-label="${esc(w.explorer)}"><h3>${esc(w.explorer)}</h3><div data-explorer></div></nav>`;
      case "graph":
        return `<section class="graph"><h3>${esc(w.graph)}</h3><div class="graph-box"><canvas data-graph="${cfg.features.globalGraph ? "global" : "local"}"></canvas><button type="button" class="graph-expand" data-graph-expand aria-label="${esc(w.fullGraph)}" title="${esc(w.fullGraph)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button></div></section>`;
      case "toc": {
        const hs = (s.headings ?? []).filter((h) => h.level <= 4);
        if (hs.length < 2) return "";
        const min = Math.min(...hs.map((h) => h.level));
        return `<nav class="toc" aria-label="${esc(w.toc)}"><h3>${esc(w.toc)}</h3><ul>${hs.map((h) => `<li class="d${h.level - min}"><a href="#${esc(h.id)}">${esc(h.text)}</a></li>`).join("")}</ul></nav>`;
      }
      case "backlinks": {
        if (!p) return "";
        const list = backlinks.get(p.path) ?? [];
        return `<section class="backlinks"><h3>${esc(w.backlinks)}</h3>${list.length ? `<ul>${list.map((b) => `<li><a class="internal" href="${r}${pageUrl(b.slug)}" data-slug="${esc(b.slug)}">${esc(b.title)}</a></li>`).join("")}</ul>` : `<p class="muted">${esc(w.noBacklinks)}</p>`}</section>`;
      }
      case "recent": {
        const list = recent.filter((x) => x !== p).slice(0, 5);
        if (!list.length) return "";
        return `<section class="recent"><h3>${esc(w.recent)}</h3><ul>${list.map((x) => `<li><a class="internal" href="${r}${pageUrl(x.slug)}" data-slug="${esc(x.slug)}">${esc(x.title)}</a>${cfg.features.dates ? `<time>${esc(dateFmt(x.date))}</time>` : ""}</li>`).join("")}</ul></section>`;
      }
      case "tags": {
        if (!cfg.features.tagPages || !tagMap.size) return "";
        const top = [...tagMap.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 30);
        return `<section class="tag-cloud"><h3>${esc(w.tags)}</h3><p>${top.map(([t]) => `<a class="tag" href="${r}tags/${t.split("/").map(slugSegment).join("/")}/">#${esc(t)}</a>`).join(" ")}</p></section>`;
      }
      case "breadcrumbs": {
        if (!s.slug) return "";
        const parts = s.slug.split("/");
        const crumbs = [`<a href="${r}">${esc(w.home)}</a>`];
        for (let i = 0; i < parts.length - 1; i++) {
          const fslug = parts.slice(0, i + 1).join("/");
          crumbs.push(cfg.features.folderPages ? `<a href="${r}${fslug}/">${esc(folderTitle(fslug))}</a>` : `<span>${esc(folderTitle(fslug))}</span>`);
        }
        return `<nav class="breadcrumbs" aria-label="breadcrumbs">${crumbs.join('<span class="sep" aria-hidden="true">›</span>')}</nav>`;
      }
      case "meta": {
        if (!p || !p.slug) return "";
        const bits: string[] = [];
        if (cfg.features.dates) bits.push(`<time datetime="${new Date(p.date).toISOString()}">${esc(dateFmt(p.date))}</time>`);
        if (cfg.features.readingTime) bits.push(esc(fill(w.minRead, { n: p.minutes.toLocaleString(cfg.language) })));
        return bits.length ? `<p class="meta">${bits.join('<span aria-hidden="true"> · </span>')}</p>` : "";
      }
      case "taglist":
        return p && p.tags.length ? `<ul class="taglist">${p.tags.map((t) => `<li><a class="tag" ${cfg.features.tagPages ? `href="${r}tags/${t.split("/").map(slugSegment).join("/")}/"` : ""}>#${esc(t)}</a></li>`).join("")}</ul>` : "";
      case "nav":
        return navHtml(depth);
    }
    return "";
  };
  const navHtml = (depth: number) => cfg.nav.length
    ? `<nav class="site-nav"><ul>${cfg.nav.map((l) => `<li><a href="${esc(linkUrl(l.url, depth))}">${esc(l.label)}</a></li>`).join("")}</ul></nav>`
    : "";
  /** Menu and footer links: a note name or path becomes its page, anything with a scheme stays as written. */
  const linkUrl = (u: string, depth: number) => {
    const v = u.trim();
    if (!v || /^([a-z]+:|#|\/\/)/i.test(v)) return v || "#";
    if (v === "/") return up(depth);
    const target = pageOf(v.replace(/^\//, ""), "");
    if (target) return up(depth) + pageUrl(target.slug);
    return up(depth) + v.replace(/^\//, "");
  };
  const folderTitle = (fslug: string) => {
    const note = [...pages.values()].find((p) => p.slug === fslug);
    if (note) return note.title;
    const real = notePaths.map((p) => rel(p).split("/")).find((parts) => parts.slice(0, -1).map(slugSegment).join("/").startsWith(fslug));
    const depth = fslug.split("/").length;
    return real ? real[depth - 1] : fslug.split("/").pop()!;
  };

  const L = cfg.layout;
  const shell = (s: Shell): string => {
    const depth = depthOf(s.slug);
    const side = (list: SiteComponent[]) => {
      const out: string[] = [];
      for (let i = 0; i < list.length; i++) {
        // Search and the theme switch side by side, like Quartz.
        if (list[i] === "search" && list[i + 1] === "darkmode") { out.push(`<div class="tools-row">${comp("search", s, depth)}${comp("darkmode", s, depth)}</div>`); i++; continue; }
        out.push(comp(list[i], s, depth));
      }
      return out.filter(Boolean).join("\n");
    };
    const left = side(L.left);
    const right = side(L.right);
    const header = L.header
      ? `<header class="site-header"><div class="header-inner">${comp("title", s, depth)}${navHtml(depth)}<div class="header-tools">${comp("search", s, depth)}${comp("darkmode", s, depth)}</div></div></header>`
      : "";
    return `<!DOCTYPE html>
${htmlOpen(s)}
${headHtml(s)}
<body class="layout-${L.preset}${L.header ? " has-header" : ""}${left ? " has-left" : ""}${right ? " has-right" : ""}">
${header}
${left ? `<div class="mobile-bar">${L.header ? "" : comp("title", s, depth)}<div class="header-tools">${L.left.includes("search") && !L.header ? comp("search", s, depth) : ""}<button type="button" class="menu-button" data-menu aria-label="${esc(w.menu)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button></div></div>` : ""}
<div class="page">
${left ? `<aside class="sidebar left">${left}</aside>` : ""}
<main class="center">
${side(L.beforeBody)}
<h1 class="article-title" dir="auto">${esc(s.title)}</h1>
<article class="content${s.listing ? " listing" : ""}">
${s.content}
</article>
${side(L.afterBody)}
</main>
${right ? `<aside class="sidebar right">${right}</aside>` : ""}
</div>
<footer class="site-footer">${cfg.footer.text ? `<p dir="auto">${esc(cfg.footer.text)}</p>` : ""}${cfg.footer.links.length ? `<ul>${cfg.footer.links.map((l) => `<li><a href="${esc(linkUrl(l.url, depth))}">${esc(l.label)}</a></li>`).join("")}</ul>` : ""}<p class="made-with">NoSidian</p></footer>
${bodyEnd(s)}
</body>
</html>
`;
  };

  const headingsOf = (html: string) => [...html.matchAll(/<h([1-6]) id="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => ({ level: +m[1], id: m[2], text: m[3].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'") }));
  const listHtml = (list: Page[], depth: number) => `<ul class="page-list">${list.map((x) => `<li><a class="internal" href="${up(depth)}${pageUrl(x.slug)}" data-slug="${esc(x.slug)}">${esc(x.title)}</a>${cfg.features.dates ? `<time>${esc(dateFmt(x.date))}</time>` : ""}${x.description ? `<p dir="auto">${esc(x.description.slice(0, 160))}</p>` : ""}</li>`).join("")}</ul>`;
  const emit = (slug: string, html: string) => files.push({ path: (slug ? slug + "/" : "") + "index.html", text: html });

  // 6. Note pages.
  const folderSlugs = new Set<string>();
  for (const p of pages.values()) {
    const parts = p.slug.split("/");
    for (let i = 1; i < parts.length; i++) folderSlugs.add(parts.slice(0, i).join("/"));
  }
  let webShell: ((s: ShellIn) => string) | null = null;
  if (site) {
    webShell = buildWebsite({
      cfg, w, ww: websiteWords(cfg.language), pages: [...pages.values()], esc, up, pageUrl, depthOf, dateFmt, slugSegment, linkUrl,
      imageUrl: (v, depth) => imageUrl(v, depth),
      renderMd: (src, depth) => renderBody({ path: "", slug: "", title: "", src, body: src, tags: [], date: 0, description: "", links: new Set(), html: "", text: "", minutes: 0 }, depth, 1),
      noteHtml: (name, depth) => {
        const target = pageOf(name, "");
        if (!target) return null;
        return depth === depthOf(target.slug) ? target.html : renderBody(target, depth, 1);
      },
      htmlOpen, headHtml, bodyEnd, headingsOf, emit,
    }).shell;
  } else {
    for (const p of pages.values()) {
      let content = p.html;
      let listing = false;
      if (!p.slug && !p.body.trim()) {
        content = `<h2>${esc(w.recent)}</h2>` + listHtml(recent.slice(0, 20), 0);
        listing = true;
      } else if (folderSlugs.has(p.slug) && cfg.features.folderPages) {
        const kids = [...pages.values()].filter((x) => x.slug.startsWith(p.slug + "/") && x.slug.split("/").length === p.slug.split("/").length + 1);
        if (kids.length) content += listHtml(kids.sort((a, b) => a.title.localeCompare(b.title, cfg.language)), depthOf(p.slug));
      }
      emit(p.slug, shell({ slug: p.slug, title: p.title, description: p.description, content, page: p, listing, headings: headingsOf(p.html) }));
    }
    if (!homePath) {
      emit("", shell({ slug: "", title: cfg.title, description: cfg.description, content: (cfg.description ? `<p dir="auto">${esc(cfg.description)}</p>` : "") + `<h2>${esc(w.recent)}</h2>` + listHtml(recent.slice(0, 20), 0), listing: true }));
    }

    // 7. Folder pages for folders without their own index note.
    if (cfg.features.folderPages) {
      for (const f of folderSlugs) {
        if ([...pages.values()].some((p) => p.slug === f)) continue;
        const depth = depthOf(f);
        const prefix = f + "/";
        const notes = [...pages.values()].filter((x) => x.slug.startsWith(prefix) && !x.slug.slice(prefix.length).includes("/"));
        const subs = [...folderSlugs].filter((s) => s.startsWith(prefix) && !s.slice(prefix.length).includes("/"));
        const subHtml = subs.length ? `<ul class="folder-list">${subs.map((s) => `<li><a href="${up(depth)}${s}/">${esc(folderTitle(s))}</a></li>`).join("")}</ul>` : "";
        const count = `<p class="muted">${esc(fill(w.notes, { n: notes.length.toLocaleString(cfg.language) }))}</p>`;
        emit(f, shell({ slug: f, title: folderTitle(f), description: "", content: count + subHtml + listHtml(notes.sort((a, b) => a.title.localeCompare(b.title, cfg.language)), depth), listing: true }));
      }
    }

    // 8. Tag pages.
    if (cfg.features.tagPages && tagMap.size) {
      const all = [...tagMap.entries()].sort((a, b) => a[0].localeCompare(b[0], cfg.language));
      emit("tags", shell({ slug: "tags", title: w.tags, description: "", listing: true, content: `<ul class="tag-index">${all.map(([t, l]) => `<li><a class="tag" href="${t.split("/").map(slugSegment).join("/")}/">#${esc(t)}</a> <span class="muted">${l.length.toLocaleString(cfg.language)}</span></li>`).join("")}</ul>` }));
      for (const [t, list] of all) {
        const slug = "tags/" + t.split("/").map(slugSegment).join("/");
        emit(slug, shell({ slug, title: fill(w.tagged, { tag: "#" + t }), description: "", listing: true, content: listHtml(list.sort((a, b) => b.date - a.date), depthOf(slug)) }));
      }
    }
  }

  // 9. Not found page: served at any depth, so it links from the site root.
  const basePath = absBase ? new URL(absBase).pathname : "/";
  const notFound = (webShell
    ? webShell({ slug: "", title: w.notFound, description: "", content: `<section class="sec align-center"><div class="wrap narrow"><h1>${esc(w.notFound)}</h1><p>${esc(w.notFoundBody)}</p><p><a class="btn btn-primary" href="./">${esc(w.home)}</a></p></div></section>` })
    : shell({ slug: "", title: w.notFound, description: "", content: `<p>${esc(w.notFoundBody)}</p><p><a href="${esc(basePath)}">${esc(w.home)}</a></p>` }))
    .replace(/(href|src)="\.\/(?!\/)/g, `$1="${basePath}`).replace('data-root="./"', `data-root="${basePath}"`);
  files.push({ path: "404.html", text: notFound });

  // 10. Search and graph index, styles, script.
  const index: Record<string, { t: string; g: string[]; l: string[]; x: string; d: number }> = {};
  const folderNames: Record<string, string> = {};
  for (const f of folderSlugs) folderNames[f] = folderTitle(f);
  for (const p of pages.values()) {
    index[p.slug] = { t: p.title, g: p.tags, l: [...p.links].map((l) => pages.get(l)!.slug), x: p.text.slice(0, 6000), d: p.date };
  }
  files.push({ path: "static/content-index.json", text: JSON.stringify({ pages: index, folders: folderNames }) });
  files.push({ path: "static/site.css", text: themeCss(cfg) + "\n" + siteCss + (site ? "\n" + websiteCss : "") + "\n/* custom */\n" + cfg.css });
  if (cfg.code.js.trim()) files.push({ path: "static/custom.js", text: cfg.code.js });
  const ww = websiteWords(cfg.language);
  files.push({ path: "static/site.js", text: siteJs.replace("__WORDS__", JSON.stringify({ search: w.search, noResults: w.noResults, copy: w.copy, copied: w.copied, close: w.close, graph: w.graph, folderPages: cfg.features.folderPages, sending: ww.sending, sent: ww.sent, sendFailed: ww.sendFailed })) });

  // 11. RSS, sitemap, host files.
  const absOr = (slug: string) => (absBase || "") + pageUrl(slug);
  if (cfg.features.rss) {
    const items = recent.slice(0, 30).map((p) => `<item><title>${esc(p.title)}</title><link>${esc(absOr(p.slug))}</link><guid>${esc(absOr(p.slug))}</guid><pubDate>${new Date(p.date).toUTCString()}</pubDate><description>${esc(p.description)}</description></item>`).join("");
    files.push({ path: "index.xml", text: `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>${esc(cfg.title)}</title><link>${esc(absBase || "./")}</link><description>${esc(cfg.description)}</description><language>${esc(cfg.language)}</language><lastBuildDate>${new Date(now).toUTCString()}</lastBuildDate>${items}</channel></rss>\n` });
  }
  if (cfg.features.sitemap && absBase) {
    files.push({ path: "sitemap.xml", text: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[...pages.values()].map((p) => `<url><loc>${esc(absBase + pageUrl(p.slug))}</loc><lastmod>${new Date(p.date).toISOString().slice(0, 10)}</lastmod></url>`).join("")}</urlset>\n` });
    files.push({ path: "robots.txt", text: `User-agent: *\n${cfg.seo.noindex ? "Disallow" : "Allow"}: /\nSitemap: ${absBase}sitemap.xml\n` });
  }
  if (cfg.deploy.target === "github") {
    files.push({ path: ".nojekyll", text: "" });
    if (cfg.deploy.github.domain.trim()) files.push({ path: "CNAME", text: cfg.deploy.github.domain.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "") + "\n" });
  }
  for (const [source, path] of copied) files.push({ path, source });

  // 12. Own files: copied as they are, over anything made above.
  const own = cfg.code.folder.trim().replace(/^\/+|\/+$/g, "");
  if (own && input.ownFiles?.length) {
    const prefix = own.toLowerCase() + "/";
    const mine = input.ownFiles.filter((f) => f.toLowerCase().startsWith(prefix)).map((f) => ({ path: f.slice(prefix.length), source: f }));
    const over = new Set(mine.map((f) => f.path.toLowerCase()));
    for (let i = files.length - 1; i >= 0; i--) if (over.has(files[i].path.toLowerCase())) files.splice(i, 1);
    files.push(...mine);
  }

  if (!pages.size) warnings.push("empty");
  const pageMap: Record<string, string> = {};
  for (const p of pages.values()) pageMap[p.path] = pageUrl(p.slug);
  return { files, pages: pageMap, warnings };
}

/** CSS custom properties for both color schemes, fonts and sizes. */
export function themeCss(cfg: SiteConfig): string {
  const t = cfg.theme;
  const vars = (p: SiteConfig["theme"]["light"]) => Object.entries(p).map(([k, v]) => `--${k}:${v};`).join("");
  const font = (f: string, fallback: string) => (f ? `"${f.replace(/"/g, "")}", ${fallback}` : fallback);
  return `:root{${vars(t.light)}--font-heading:${font(t.fonts.heading, "system-ui, sans-serif")};--font-body:${font(t.fonts.body, "system-ui, sans-serif")};--font-code:${font(t.fonts.code, "ui-monospace, monospace")};--font-size:${t.fontSize}px;--radius:${t.radius}px;--width:${cfg.layout.width}px;--site-width:${cfg.website.width}px;color-scheme:light}
:root[data-theme="dark"]{${vars(t.dark)}color-scheme:dark}`;
}

/** Notes of the vault that would be published, for the site view's list. */
export function publishedNotes(notes: Record<string, string>, cfg: SiteConfig): string[] {
  return Object.keys(notes).filter((p) => /\.md$/i.test(p) && isPublished(p, notes[p], cfg)).sort();
}

