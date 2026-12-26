// A web page as something to read and keep: the article's text without the
// site around it, and that text as Markdown. Loaded only when it is used.
import { Readability } from "@mozilla/readability";
// @ts-expect-error the package has no types; `gfm` is a turndown plugin.
import { gfm } from "@joplin/turndown-plugin-gfm";
import DOMPurify from "dompurify";
import TurndownService from "turndown";
import { isoDate } from "./dates";
import { withProps, type Prop } from "./frontmatter";

export interface Article { title: string; byline: string; site: string; published: string; html: string; url: string; dir: "ltr" | "rtl" | "auto" }

/** The article on a page, with every address made absolute; null when there is none to find. */
export function readArticle(html: string, url: string): Article | null {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelector("base")?.remove();
  const base = doc.createElement("base");
  base.href = url;
  doc.head.prepend(base);
  // Pictures that load on scroll keep their address in another attribute.
  for (const img of doc.querySelectorAll("img")) {
    const lazy = img.getAttribute("data-src") ?? img.getAttribute("data-original") ?? img.getAttribute("data-lazy-src");
    if (lazy && !/^https?:/i.test(img.getAttribute("src") ?? "")) img.setAttribute("src", lazy);
  }
  const art = new Readability(doc).parse();
  if (!art?.content) return null;
  const clean = DOMPurify.sanitize(art.content, { FORBID_TAGS: ["style", "form", "input", "button", "iframe", "svg"], FORBID_ATTR: ["style", "class", "id"] });
  if (!clean.replace(/<[^>]*>/g, "").trim()) return null;
  return { title: (art.title ?? "").trim(), byline: (art.byline ?? "").trim(), site: art.siteName ?? "", published: art.publishedTime ?? "", html: clean, url, dir: art.dir === "rtl" || art.dir === "ltr" ? art.dir : "auto" };
}

export function articleMarkdown(html: string): string {
  const td = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-", emDelimiter: "*", hr: "---" });
  td.use(gfm);
  return td.turndown(html).replace(/^(\s*)-\s{2,}/gm, "$1- ").trim();
}

/** The note a saved page becomes: where it came from in the properties, then its text. */
export function clipping(a: Article, now = new Date()): string {
  const published = a.published && !Number.isNaN(Date.parse(a.published)) ? isoDate(new Date(a.published)) : "";
  const props: Prop[] = [
    { key: "title", value: a.title }, { key: "source", value: a.url },
    ...(a.byline ? [{ key: "author", value: a.byline.replace(/\s+/g, " ") }] : []),
    ...(published ? [{ key: "published", value: published }] : []),
    { key: "created", value: isoDate(now) }, { key: "tags", value: ["clippings"] },
  ];
  return withProps(`${articleMarkdown(a.html)}\n`, props);
}
