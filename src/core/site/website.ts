// The "website" style of the personal site: a regular site with a landing
// page made of sections, extra pages, a blog with pages of cards, tag pages,
// a contact form and a full header and footer. Notes are rendered by the
// shared builder (build.ts); this file only lays out the pages.
import type { SiteConfig, SitePage, SiteSection } from "./config";
import { fill, type SiteWords, type WebsiteWords } from "./words";

export interface WebPage {
  path: string;
  slug: string;
  title: string;
  html: string;
  tags: string[];
  date: number;
  description: string;
  minutes: number;
  src: string;
}

export interface WebsiteCtx {
  cfg: SiteConfig;
  w: SiteWords;
  ww: WebsiteWords;
  pages: WebPage[];
  esc: (s: string) => string;
  up: (depth: number) => string;
  pageUrl: (slug: string) => string;
  depthOf: (slug: string) => number;
  dateFmt: (t: number) => string;
  slugSegment: (s: string) => string;
  /** Menu link target: a note name, a site path or a full address. */
  linkUrl: (u: string, depth: number) => string;
  /** Vault path or web address of an image, as seen from a page at `depth`. */
  imageUrl: (v: string, depth: number) => string;
  /** Markdown of a section, rendered and with its links made site links. */
  renderMd: (src: string, depth: number) => string;
  /** A vault note's rendered body, if the note is published. */
  noteHtml: (name: string, depth: number) => string | null;
  htmlOpen: (s: { slug: string }) => string;
  headHtml: (s: { slug: string; title: string; description: string; content: string; image?: string }) => string;
  bodyEnd: (s: { slug: string; content: string }) => string;
  headingsOf: (html: string) => { level: number; text: string; id: string }[];
  emit: (slug: string, html: string) => void;
}

const ICONS: Record<string, string> = {
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7Z"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/>',
  code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2Z"/><path d="M4 19V5"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16Z"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4Z"/><circle cx="12" cy="13" r="3.5"/>',
  music: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  shield: '<path d="M12 3 5 6v6c0 4.5 3 7.6 7 9 4-1.4 7-4.5 7-9V6Z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
  rocket: '<path d="M12 15 9 12c1.5-5 5-8 11-9-1 6-4 9.5-9 11ZM9 12l-4 1-2 3 5 .5M12 15l-1 4-3 2-.5-5"/>',
  cup: '<path d="M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5Z"/><path d="M17 10h2a2 2 0 0 1 0 4h-2M8 3v2M12 3v2"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  idea: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  phone: '<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2Z"/>',
  pin: '<path d="M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  rss: '<path d="M5 5a14 14 0 0 1 14 14M5 11a8 8 0 0 1 8 8"/><circle cx="6" cy="18" r="1.5"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
};
export const SECTION_ICONS = Object.keys(ICONS).filter((k) => !["arrow", "up"].includes(k));
const icon = (name: string, cls = "icon") => (ICONS[name] ? `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>` : "");

export const SOCIAL_NAMES: Record<string, string> = {
  github: "GitHub", gitlab: "GitLab", linkedin: "LinkedIn", x: "X", mastodon: "Mastodon", bluesky: "Bluesky", telegram: "Telegram",
  instagram: "Instagram", youtube: "YouTube", facebook: "Facebook", whatsapp: "WhatsApp", discord: "Discord", dribbble: "Dribbble",
  behance: "Behance", medium: "Medium", email: "Email", phone: "Phone", rss: "RSS", website: "Website",
};
const SOCIAL_ICON: Record<string, string> = { email: "mail", phone: "phone", rss: "rss", website: "globe" };

export function buildWebsite(ctx: WebsiteCtx): { shell: (s: ShellIn) => string } {
  const { cfg, w, ww, esc, up, pageUrl, depthOf } = ctx;
  const W = cfg.website;
  const blogSlug = W.blog.slug;
  const pagesBySlug = new Map(W.pages.map((p) => [p.slug, p]));

  // Posts: notes in the blog folder (or every note when no folder is set).
  const folder = W.blog.folder.trim().replace(/^\/+|\/+$/g, "").toLowerCase();
  const posts = W.blog.enabled
    ? ctx.pages.filter((p) => p.slug && (!folder || p.path.toLowerCase().startsWith(folder + "/"))).sort((a, b) => b.date - a.date)
    : [];
  const isPost = new Set(posts.map((p) => p.path));

  const cover = (p: WebPage, depth: number) => {
    const m = /^---\r?\n[\s\S]*?^(?:cover|image|banner)\s*:\s*["']?([^"'\r\n]+)/m.exec(p.src);
    if (m) return ctx.imageUrl(m[1].trim(), depth);
    const img = /<img[^>]+src="([^"]+)"/.exec(p.html);
    if (!img) return "";
    // Page html links images from the page's own depth; rebase to `depth`.
    const own = up(depthOf(p.slug));
    return img[1].startsWith(own) ? up(depth) + img[1].slice(own.length) : img[1];
  };

  // ---------- header and footer ----------
  type MenuLink = { label: string; url: string; slug: string | null };
  const menu: MenuLink[] = [
    ...W.pages.filter((p) => p.menu).map((p) => ({ label: p.title || (p.slug ? p.slug : w.home), url: "", slug: p.slug })),
    ...(W.blog.enabled && W.blog.menu ? [{ label: W.blog.title || ww.blog, url: "", slug: blogSlug }] : []),
    ...cfg.nav.map((l) => ({ label: l.label, url: l.url, slug: null })),
  ];
  const menuHtml = (depth: number, current: string, cls: string) => `<ul class="${cls}">${menu.map((m) => {
    const href = m.slug !== null ? up(depth) + pageUrl(m.slug) : ctx.linkUrl(m.url, depth);
    const active = m.slug !== null && (current === m.slug || (m.slug && current.startsWith(m.slug + "/")));
    return `<li><a href="${esc(href)}"${active ? ' aria-current="page"' : ""}>${esc(m.label)}</a></li>`;
  }).join("")}</ul>`;
  const btnClass = (i: number) => (i === 0 ? "btn btn-primary" : "btn btn-ghost");
  const buttons = (list: { label: string; url: string }[], depth: number) => (list.filter((b) => b.label.trim()).length
    ? `<div class="btns">${list.filter((b) => b.label.trim()).map((b, i) => `<a class="${btnClass(i)}" href="${esc(ctx.linkUrl(b.url, depth))}">${esc(b.label)}</a>`).join("")}</div>`
    : "");
  const socialHtml = (depth: number) => (W.social.some((x) => x.url.trim())
    ? `<ul class="social">${W.social.filter((x) => x.url.trim()).map((x) => {
        const name = SOCIAL_NAMES[x.kind] ?? x.kind;
        const href = x.kind === "email" && !/^mailto:/i.test(x.url) ? `mailto:${x.url.trim()}` : x.kind === "phone" && !/^tel:/i.test(x.url) ? `tel:${x.url.trim().replace(/\s+/g, "")}` : ctx.linkUrl(x.url, depth);
        return `<li><a href="${esc(href)}" rel="me noopener" target="${/^https?:/i.test(href) ? "_blank" : "_self"}">${icon(SOCIAL_ICON[x.kind] ?? "link")}<span>${esc(name)}</span></a></li>`;
      }).join("")}</ul>`
    : "");

  const header = (slug: string) => {
    const depth = depthOf(slug);
    const r = up(depth);
    const logo = ctx.imageUrl(W.header.logo, depth);
    const h = W.header;
    return `<a class="skip" href="#main">${esc(ww.skip)}</a>
<header class="w-header${h.sticky ? " sticky" : ""}${h.transparent ? " clear" : ""}"><div class="wrap header-row">
<a class="brand" href="${r}">${logo ? `<img src="${esc(logo)}" alt="${h.showTitle ? "" : esc(cfg.title)}">` : ""}${h.showTitle || !logo ? `<span>${esc(cfg.title)}</span>` : ""}</a>
<nav class="w-nav" id="w-nav" aria-label="${esc(w.menu)}">${menuHtml(depth, slug, "nav-list")}${h.cta.label.trim() ? `<a class="btn btn-primary nav-cta" href="${esc(ctx.linkUrl(h.cta.url, depth))}">${esc(h.cta.label)}</a>` : ""}</nav>
<div class="w-tools">${h.search ? `<button type="button" class="icon-button" data-search aria-label="${esc(w.search)}" title="${esc(w.search)}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></button>` : ""}${h.themeToggle ? `<button type="button" class="icon-button theme-button" data-theme-toggle aria-label="${esc(w.theme)}" title="${esc(w.theme)}"><svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg><svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z"/></svg></button>` : ""}${menu.length || h.cta.label.trim() ? `<button type="button" class="icon-button nav-toggle" data-nav-toggle aria-controls="w-nav" aria-expanded="false" aria-label="${esc(w.menu)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>` : ""}</div>
</div></header>`;
  };

  const footer = (slug: string) => {
    const depth = depthOf(slug);
    const f = W.footer;
    const year = new Date().getFullYear();
    const copy = f.copyright.trim() ? fill(f.copyright.replace(/\[(year|title|author)\]/g, "{$1}"), { year, title: cfg.title, author: cfg.author || cfg.title }) : `© ${year} ${cfg.author || cfg.title}`;
    const about = f.about.trim() ? `<p dir="auto">${esc(f.about)}</p>` : "";
    const social = f.social ? socialHtml(depth) : "";
    const links = cfg.footer.links.length ? `<ul class="footer-links">${cfg.footer.links.map((l) => `<li><a href="${esc(ctx.linkUrl(l.url, depth))}">${esc(l.label)}</a></li>`).join("")}</ul>` : "";
    return `<footer class="w-footer"><div class="wrap footer-grid">
<div class="footer-about"><a class="brand" href="${up(depth)}"><span>${esc(cfg.title)}</span></a>${about}${social}</div>
${f.menu && menu.length ? `<nav class="footer-menu" aria-label="${esc(w.menu)}">${menuHtml(depth, slug, "footer-links")}</nav>` : ""}
${links ? `<nav class="footer-extra">${links}</nav>` : ""}
</div><div class="wrap footer-bottom"><p dir="auto">${esc(copy)}</p>${cfg.footer.text ? `<p dir="auto">${esc(cfg.footer.text)}</p>` : ""}</div></footer>
${W.backToTop ? `<a class="to-top" href="#top" data-to-top aria-label="${esc(ww.backToTop)}" title="${esc(ww.backToTop)}">${icon("up")}</a>` : ""}`;
  };

  const shell = (s: ShellIn) => {
    const cls = ["w-site", `btn-${W.buttons}`, s.bodyClass ?? ""].filter(Boolean).join(" ");
    return `<!DOCTYPE html>
${ctx.htmlOpen(s)}
${ctx.headHtml(s)}
<body class="${cls}" id="top"${W.animations ? " data-animate" : ""}>
${header(s.slug)}
<main id="main">
${s.content}
</main>
${footer(s.slug)}
${ctx.bodyEnd(s)}
</body>
</html>
`;
  };

  // ---------- cards and lists ----------
  const postCard = (p: WebPage, depth: number, view = W.blog.view) => {
    const href = up(depth) + pageUrl(p.slug);
    const img = W.blog.covers ? cover(p, depth) : "";
    const meta = [cfg.features.dates ? `<time datetime="${new Date(p.date).toISOString()}">${esc(ctx.dateFmt(p.date))}</time>` : "", cfg.features.readingTime ? esc(fill(w.minRead, { n: p.minutes.toLocaleString(cfg.language) })) : ""].filter(Boolean).join('<span aria-hidden="true"> · </span>');
    return `<article class="card post-card${view === "list" ? " row" : ""} reveal">${img ? `<a class="card-media" href="${esc(href)}" tabindex="-1" aria-hidden="true"><img src="${esc(img)}" alt="" loading="lazy"></a>` : ""}<div class="card-body">${meta ? `<p class="meta">${meta}</p>` : ""}<h3 dir="auto"><a href="${esc(href)}">${esc(p.title)}</a></h3>${W.blog.excerpts && p.description ? `<p dir="auto">${esc(p.description.slice(0, 180))}</p>` : ""}${p.tags.length ? `<p class="chips">${p.tags.slice(0, 4).map((t) => `<a class="chip" href="${up(depth)}tags/${t.split("/").map(ctx.slugSegment).join("/")}/">#${esc(t)}</a>`).join("")}</p>` : ""}</div></article>`;
  };
  const postGrid = (list: WebPage[], depth: number, view = W.blog.view) => (list.length
    ? `<div class="${view === "list" ? "post-list" : "grid cols-3"}">${list.map((p) => postCard(p, depth, view)).join("")}</div>`
    : `<p class="muted">${esc(ww.noPosts)}</p>`);

  // ---------- sections ----------
  const md = (s: string, depth: number) => (s.trim() ? `<div class="prose content" dir="auto">${ctx.renderMd(s, depth)}</div>` : "");
  const head = (sec: SiteSection, depth: number, tag = "h2") => (sec.title || sec.subtitle
    ? `<div class="sec-head">${sec.subtitle ? `<p class="eyebrow" dir="auto">${esc(sec.subtitle)}</p>` : ""}${sec.title ? `<${tag} dir="auto">${esc(sec.title)}</${tag}>` : ""}</div>${sec.type !== "hero" && sec.type !== "cta" && sec.type !== "about" && sec.type !== "text" ? md(sec.text, depth) : ""}`
    : sec.type !== "hero" && sec.type !== "cta" && sec.type !== "about" && sec.type !== "text" ? md(sec.text, depth) : "");

  const section = (sec: SiteSection, depth: number, first: boolean): string => {
    if (sec.hidden) return "";
    const img = ctx.imageUrl(sec.image, depth);
    const bg = sec.background;
    const style = bg === "image" && img ? ` style="--bg-image:url('${esc(img.replace(/'/g, "%27"))}')"` : "";
    const cls = ["sec", `sec-${sec.type}`, `bg-${bg}`, `align-${sec.align}`, sec.variant ? `v-${sec.variant}` : ""].filter(Boolean).join(" ");
    const id = sec.anchor.trim() ? ` id="${esc(ctx.slugSegment(sec.anchor))}"` : "";
    const cols = ` cols-${sec.columns}`;
    let inner = "";
    switch (sec.type) {
      case "hero": {
        const split = sec.variant === "split" && img && bg !== "image";
        const text = `<div class="hero-text">${sec.subtitle ? `<p class="eyebrow" dir="auto">${esc(sec.subtitle)}</p>` : ""}${sec.title ? `<${first ? "h1" : "h2"} dir="auto">${esc(sec.title)}</${first ? "h1" : "h2"}>` : ""}${md(sec.text, depth)}${buttons(sec.buttons, depth)}</div>`;
        inner = split ? `<div class="split">${text}<div class="hero-media"><img src="${esc(img)}" alt="" ${first ? "" : 'loading="lazy"'}></div></div>` : `${text}${img && bg !== "image" ? `<div class="hero-media wide"><img src="${esc(img)}" alt="" ${first ? "" : 'loading="lazy"'}></div>` : ""}`;
        break;
      }
      case "about": {
        const text = `<div class="about-text">${head({ ...sec, text: "" }, depth)}${md(sec.text, depth)}${buttons(sec.buttons, depth)}</div>`;
        inner = img ? `<div class="split${sec.variant === "image-end" ? " reverse" : ""}"><div class="about-media"><img src="${esc(img)}" alt="" loading="lazy"></div>${text}</div>` : text;
        break;
      }
      case "text":
        inner = `${head({ ...sec, text: "" }, depth)}${md(sec.text, depth)}${buttons(sec.buttons, depth)}`;
        break;
      case "features":
        inner = `${head(sec, depth)}<div class="grid${cols}">${sec.items.map((it) => {
          const body = `${it.meta && ICONS[it.meta] ? `<span class="feature-icon">${icon(it.meta)}</span>` : ""}${it.image ? `<img class="feature-img" src="${esc(ctx.imageUrl(it.image, depth))}" alt="" loading="lazy">` : ""}<h3 dir="auto">${esc(it.title)}</h3>${md(it.text, depth)}`;
          return it.url.trim() ? `<a class="card feature reveal link-card" href="${esc(ctx.linkUrl(it.url, depth))}">${body}</a>` : `<div class="card feature reveal">${body}</div>`;
        }).join("")}</div>${buttons(sec.buttons, depth)}`;
        break;
      case "stats":
        inner = `${head(sec, depth)}<dl class="stats grid${cols}">${sec.items.map((it) => `<div class="stat reveal"><dt dir="auto">${esc(it.text)}</dt><dd>${esc(it.title)}</dd></div>`).join("")}</dl>`;
        break;
      case "posts": {
        const list = posts.slice(0, sec.count);
        inner = `${head(sec, depth)}${postGrid(list, depth, sec.variant === "list" ? "list" : "cards")}${W.blog.enabled && posts.length > list.length ? `<div class="btns center"><a class="btn btn-ghost" href="${up(depth)}${pageUrl(blogSlug)}">${esc(ww.allPosts)}${icon("arrow", "icon flip-rtl")}</a></div>` : ""}`;
        break;
      }
      case "projects":
        inner = `${head(sec, depth)}<div class="grid${cols}">${sec.items.map((it) => {
          const href = it.url.trim() ? ctx.linkUrl(it.url, depth) : "";
          const pic = it.image ? `<div class="card-media"><img src="${esc(ctx.imageUrl(it.image, depth))}" alt="" loading="lazy"></div>` : "";
          const tags = it.meta.trim() ? `<p class="chips">${it.meta.split(",").map((t) => t.trim()).filter(Boolean).map((t) => `<span class="chip">${esc(t)}</span>`).join("")}</p>` : "";
          return `<article class="card project reveal">${pic}<div class="card-body"><h3 dir="auto">${href ? `<a href="${esc(href)}"${/^https?:/i.test(href) ? ' target="_blank" rel="noopener"' : ""}>${esc(it.title)}</a>` : esc(it.title)}</h3>${md(it.text, depth)}${tags}</div></article>`;
        }).join("")}</div>${buttons(sec.buttons, depth)}`;
        break;
      case "testimonials":
        inner = `${head(sec, depth)}<div class="grid${cols}">${sec.items.map((it) => `<figure class="card quote reveal"><blockquote dir="auto">${esc(it.text)}</blockquote><figcaption>${it.image ? `<img src="${esc(ctx.imageUrl(it.image, depth))}" alt="" loading="lazy">` : ""}<span><strong dir="auto">${esc(it.title)}</strong>${it.meta ? `<small dir="auto">${esc(it.meta)}</small>` : ""}</span></figcaption></figure>`).join("")}</div>`;
        break;
      case "timeline":
        inner = `${head(sec, depth)}<ol class="timeline">${sec.items.map((it) => `<li class="reveal"><span class="when" dir="auto">${esc(it.meta)}</span><div><h3 dir="auto">${it.url.trim() ? `<a href="${esc(ctx.linkUrl(it.url, depth))}">${esc(it.title)}</a>` : esc(it.title)}</h3>${md(it.text, depth)}</div></li>`).join("")}</ol>`;
        break;
      case "skills":
        inner = sec.variant === "tags"
          ? `${head(sec, depth)}<p class="chips big">${sec.items.map((it) => `<span class="chip" dir="auto">${esc(it.title)}</span>`).join("")}</p>`
          : `${head(sec, depth)}<ul class="skills grid cols-2">${sec.items.map((it) => {
              const n = Math.min(100, Math.max(0, parseInt(it.meta, 10) || 0));
              return `<li class="reveal"><span class="skill-name" dir="auto">${esc(it.title)}</span>${it.meta.trim() ? `<span class="bar" role="img" aria-label="${n}%"><span style="inline-size:${n}%"></span></span>` : ""}</li>`;
            }).join("")}</ul>`;
        break;
      case "faq":
        inner = `${head(sec, depth)}<div class="faq">${sec.items.map((it) => `<details class="reveal"><summary dir="auto">${esc(it.title)}</summary>${md(it.text, depth)}</details>`).join("")}</div>`;
        break;
      case "cta":
        inner = `<div class="cta-box">${sec.title ? `<h2 dir="auto">${esc(sec.title)}</h2>` : ""}${md(sec.text, depth)}${buttons(sec.buttons, depth)}</div>`;
        break;
      case "contact": {
        const f = sec.form;
        const details = [
          f.email.trim() ? `<li>${icon("mail")}<a href="mailto:${esc(f.email.trim())}">${esc(f.email.trim())}</a></li>` : "",
          f.phone.trim() ? `<li>${icon("phone")}<a href="tel:${esc(f.phone.trim().replace(/\s+/g, ""))}" dir="ltr">${esc(f.phone.trim())}</a></li>` : "",
          f.address.trim() ? `<li>${icon("pin")}<span dir="auto">${esc(f.address.trim())}</span></li>` : "",
        ].join("");
        const form = f.enabled && (f.endpoint.trim() || f.email.trim())
          ? `<form class="card contact-form" data-contact${f.endpoint.trim() ? ` action="${esc(f.endpoint.trim())}" method="post"` : ` data-mailto="${esc(f.email.trim())}"`}>
<label><span>${esc(ww.name)}</span><input name="name" autocomplete="name" required></label>
<label><span>${esc(ww.email)}</span><input name="email" type="email" autocomplete="email" required dir="ltr"></label>
<label><span>${esc(ww.message)}</span><textarea name="message" rows="5" required></textarea></label>
<input type="text" name="_gotcha" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
<button class="btn btn-primary" type="submit">${esc(ww.send)}</button>
<p class="form-status" role="status" aria-live="polite"></p></form>`
          : "";
        inner = `<div class="contact-grid${form ? "" : " single"}"><div class="contact-info">${head({ ...sec, text: "" }, depth)}${md(sec.text, depth)}${details ? `<ul class="contact-list">${details}</ul>` : ""}${socialHtml(depth)}</div>${form}</div>`;
        break;
      }
      case "gallery":
        inner = `${head(sec, depth)}<div class="gallery grid${cols}">${sec.items.filter((it) => it.image).map((it) => {
          const src = ctx.imageUrl(it.image, depth);
          return `<figure class="reveal"><a href="${esc(it.url.trim() ? ctx.linkUrl(it.url, depth) : src)}"><img src="${esc(src)}" alt="${esc(it.title)}" loading="lazy"></a>${it.title ? `<figcaption dir="auto">${esc(it.title)}</figcaption>` : ""}</figure>`;
        }).join("")}</div>`;
        break;
      case "note": {
        const html = sec.note ? ctx.noteHtml(sec.note, depth) : null;
        inner = `${head(sec, depth)}${html ? `<div class="prose content" dir="auto">${html}</div>` : ""}`;
        break;
      }
      case "code": {
        const c = sec.code;
        const rootId = `code-${esc(sec.id)}`;
        const fw = c.framework;
        const js = c.js.trim()
          ? fw === "react"
            ? `<script type="text/babel" data-presets="react" data-framework="react">(function(){const root=document.getElementById(${JSON.stringify(rootId)});\n${c.js.replace(/<\/script/gi, "<\\/script")}\n;if(typeof App!=="undefined")ReactDOM.createRoot(root).render(React.createElement(App));})();</script>`
            : fw === "vue"
              ? `<script data-framework="vue">document.addEventListener("DOMContentLoaded",function(){const root=document.getElementById(${JSON.stringify(rootId)});\n${c.js.replace(/<\/script/gi, "<\\/script")}\n;if(typeof App!=="undefined")Vue.createApp(App).mount(root);});</script>`
              : `<script>document.addEventListener("DOMContentLoaded",function(){const root=document.getElementById(${JSON.stringify(rootId)});\n${c.js.replace(/<\/script/gi, "<\\/script")}\n});</script>`
          : "";
        inner = `${head(sec, depth)}<div class="code-root" id="${rootId}">${c.html}</div>${c.css.trim() ? `<style>${c.css.replace(/<\/style/gi, "<\\/style")}</style>` : ""}${js}`;
        break;
      }
    }
    return `<section class="${cls}"${id}${style}><div class="wrap${sec.type === "text" || sec.type === "note" || sec.type === "faq" ? " narrow" : ""}">${inner}</div></section>`;
  };

  const pageContent = (p: SitePage) => {
    const depth = depthOf(p.slug);
    const visible = p.sections.filter((x) => !x.hidden);
    const startsWithHero = visible[0]?.type === "hero";
    const title = !startsWithHero && p.slug ? `<div class="page-head"><div class="wrap"><h1 dir="auto">${esc(p.title)}</h1></div></div>` : "";
    return title + visible.map((x, i) => section(x, depth, i === 0)).join("\n");
  };

  // ---------- emit pages ----------
  for (const p of W.pages) {
    const content = pageContent(p);
    const firstHero = p.sections.find((x) => !x.hidden && x.type === "hero");
    ctx.emit(p.slug, shell({ slug: p.slug, title: p.slug ? p.title : cfg.title, description: p.slug ? "" : cfg.description, content, image: firstHero?.image, bodyClass: firstHero && W.header.transparent ? "over-hero" : "" }));
  }

  // Blog index, paged.
  if (W.blog.enabled) {
    const per = W.blog.perPage;
    const total = Math.max(1, Math.ceil(posts.length / per));
    for (let n = 1; n <= total; n++) {
      const slug = n === 1 ? blogSlug : `${blogSlug}/page/${n}`;
      const depth = depthOf(slug);
      const list = posts.slice((n - 1) * per, n * per);
      const pager = total > 1
        ? `<nav class="pager" aria-label="${esc(fill(ww.pageN, { n }))}">${n > 1 ? `<a class="btn btn-ghost" href="${up(depth)}${pageUrl(n === 2 ? blogSlug : `${blogSlug}/page/${n - 1}`)}">${esc(ww.newer)}</a>` : "<span></span>"}<span class="muted">${esc(fill(ww.pageN, { n: n.toLocaleString(cfg.language) }))}</span>${n < total ? `<a class="btn btn-ghost" href="${up(depth)}${pageUrl(`${blogSlug}/page/${n + 1}`)}">${esc(ww.older)}</a>` : "<span></span>"}</nav>`
        : "";
      const tags = [...new Set(posts.flatMap((p) => p.tags))].sort((a, b) => a.localeCompare(b, cfg.language));
      const chips = tags.length && cfg.features.tagPages ? `<p class="chips">${tags.slice(0, 30).map((t) => `<a class="chip" href="${up(depth)}tags/${t.split("/").map(ctx.slugSegment).join("/")}/">#${esc(t)}</a>`).join("")}</p>` : "";
      const title = W.blog.title || ww.blog;
      const content = `<div class="page-head"><div class="wrap"><h1 dir="auto">${esc(title)}</h1>${chips}</div></div><section class="sec"><div class="wrap">${postGrid(list, depth)}${pager}</div></section>`;
      ctx.emit(slug, shell({ slug, title: n === 1 ? title : `${title} · ${fill(ww.pageN, { n })}`, description: "", content }));
    }
  }

  // Note pages: posts get the full post layout, other notes a plain page.
  const prevNextOf = (p: WebPage) => {
    const i = posts.indexOf(p);
    return { newer: i > 0 ? posts[i - 1] : null, older: i >= 0 && i < posts.length - 1 ? posts[i + 1] : null };
  };
  for (const p of ctx.pages) {
    if (!p.slug && W.pages.length) continue;
    const depth = depthOf(p.slug);
    const r = up(depth);
    const post = isPost.has(p.path);
    const meta = [cfg.features.dates ? `<time datetime="${new Date(p.date).toISOString()}">${esc(ctx.dateFmt(p.date))}</time>` : "", cfg.features.readingTime ? esc(fill(w.minRead, { n: p.minutes.toLocaleString(cfg.language) })) : ""].filter(Boolean).join('<span aria-hidden="true"> · </span>');
    const img = post && W.blog.covers ? cover(p, depth) : "";
    const showCover = img && /^---\r?\n[\s\S]*?^(?:cover|image|banner)\s*:/m.test(p.src);
    const tags = p.tags.length ? `<p class="chips">${p.tags.map((t) => `<a class="chip" ${cfg.features.tagPages ? `href="${r}tags/${t.split("/").map(ctx.slugSegment).join("/")}/"` : ""}>#${esc(t)}</a>`).join("")}</p>` : "";
    const share = post && W.blog.share ? `<div class="share" data-share><span>${esc(ww.share)}</span><a data-share-to="x" target="_blank" rel="noopener">X</a><a data-share-to="telegram" target="_blank" rel="noopener">Telegram</a><a data-share-to="linkedin" target="_blank" rel="noopener">LinkedIn</a><a data-share-to="whatsapp" target="_blank" rel="noopener">WhatsApp</a><a data-share-to="email">${esc(ww.email)}</a><button type="button" data-share-copy data-done="${esc(ww.linkCopied)}">${esc(ww.copyLink)}</button></div>` : "";
    const nav = post && W.blog.prevNext ? (() => {
      const { newer, older } = prevNextOf(p);
      if (!newer && !older) return "";
      return `<nav class="prev-next">${older ? `<a class="card" href="${r}${pageUrl(older.slug)}"><small>${esc(ww.prev)}</small><span dir="auto">${esc(older.title)}</span></a>` : "<span></span>"}${newer ? `<a class="card next" href="${r}${pageUrl(newer.slug)}"><small>${esc(ww.next)}</small><span dir="auto">${esc(newer.title)}</span></a>` : "<span></span>"}</nav>`;
    })() : "";
    const related = post && W.blog.related ? (() => {
      const list = posts.filter((x) => x !== p).map((x) => ({ x, n: x.tags.filter((t) => p.tags.includes(t)).length })).filter((o) => o.n > 0).sort((a, b) => b.n - a.n || b.x.date - a.x.date).slice(0, 3).map((o) => o.x);
      return list.length ? `<section class="related"><h2>${esc(ww.related)}</h2>${postGrid(list, depth)}</section>` : "";
    })() : "";
    const c = W.blog.comments;
    const comments = post && c.repo.trim() && c.repoId.trim() && c.categoryId.trim()
      ? `<section class="comments"><h2>${esc(ww.comments)}</h2><script src="https://giscus.app/client.js" data-repo="${esc(c.repo.trim())}" data-repo-id="${esc(c.repoId.trim())}" data-category="${esc(c.category.trim())}" data-category-id="${esc(c.categoryId.trim())}" data-mapping="pathname" data-reactions-enabled="1" data-input-position="top" data-theme="preferred_color_scheme" data-lang="${esc(cfg.language.split("-")[0])}" crossorigin="anonymous" async></script></section>`
      : "";
    const crumbs = post && W.blog.enabled ? `<a class="back" href="${r}${pageUrl(blogSlug)}">${icon("arrow", "icon flip")}${esc(W.blog.title || ww.blog)}</a>` : "";
    const content = `<article class="post"><div class="wrap narrow">
${crumbs}
<header class="post-head">${post && meta ? `<p class="meta">${meta}</p>` : ""}<h1 dir="auto">${esc(p.title)}</h1>${post ? tags : ""}</header>
${showCover ? `<figure class="post-cover"><img src="${esc(img)}" alt=""></figure>` : ""}
<div class="prose content" dir="auto">${p.html}</div>
${post ? "" : tags}
${share}${nav}${related}${comments}
</div></article>`;
    ctx.emit(p.slug, shell({ slug: p.slug, title: p.title, description: p.description, content, image: showCover ? img : undefined, bodyClass: post ? "is-post" : "is-page" }));
  }

  // Tag pages, with the same cards as the blog.
  if (cfg.features.tagPages) {
    const tagMap = new Map<string, WebPage[]>();
    for (const p of ctx.pages) for (const t of p.tags) tagMap.set(t, [...(tagMap.get(t) ?? []), p]);
    if (tagMap.size) {
      const all = [...tagMap.entries()].sort((a, b) => a[0].localeCompare(b[0], cfg.language));
      const tagSlug = (t: string) => "tags/" + t.split("/").map(ctx.slugSegment).join("/");
      ctx.emit("tags", shell({ slug: "tags", title: w.tags, description: "", content: `<div class="page-head"><div class="wrap"><h1>${esc(w.tags)}</h1></div></div><section class="sec"><div class="wrap"><p class="chips big">${all.map(([t, l]) => `<a class="chip" href="${up(1)}${tagSlug(t)}/">#${esc(t)} <small>${l.length.toLocaleString(cfg.language)}</small></a>`).join("")}</p></div></section>` }));
      for (const [t, list] of all) {
        const slug = tagSlug(t);
        const title = fill(w.tagged, { tag: "#" + t });
        ctx.emit(slug, shell({ slug, title, description: "", content: `<div class="page-head"><div class="wrap"><h1 dir="auto">${esc(title)}</h1></div></div><section class="sec"><div class="wrap">${postGrid([...list].sort((a, b) => b.date - a.date), depthOf(slug))}</div></section>` }));
      }
    }
  }

  // Home when no pages were made: a hero with the title and the latest posts.
  if (!pagesBySlug.has("")) {
    const content = `<section class="sec sec-hero align-center"><div class="wrap"><div class="hero-text"><h1 dir="auto">${esc(cfg.title)}</h1>${cfg.description ? `<p dir="auto">${esc(cfg.description)}</p>` : ""}</div></div></section><section class="sec"><div class="wrap"><div class="sec-head"><h2>${esc(ww.latest)}</h2></div>${postGrid(posts.slice(0, 9), 0)}</div></section>`;
    ctx.emit("", shell({ slug: "", title: cfg.title, description: cfg.description, content }));
  }

  return { shell };
}

export interface ShellIn { slug: string; title: string; description: string; content: string; image?: string; bodyClass?: string }
