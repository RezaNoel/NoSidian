// Runs in the page when the person asks for it: reads the article, the
// selection and the marked parts. Its last value goes back to the extension.
import { Readability } from "@mozilla/readability";
import { htmlToMarkdown } from "../src/lib/htmlToMarkdown";
import type { Page } from "./note";

const abs = (root: ParentNode) => {
  for (const [sel, k] of [["a[href]", "href"], ["img[src]", "src"]] as const) for (const el of root.querySelectorAll(sel)) { try { el.setAttribute(k, new URL(el.getAttribute(k)!, document.baseURI).href); } catch { /* not an address */ } }
  return root;
};
const meta = (...names: string[]) => { for (const n of names) { const v = document.querySelector(`meta[property="${n}"], meta[name="${n}"], meta[itemprop="${n}"]`)?.getAttribute("content")?.trim(); if (v) return v; } return ""; };
const md = async (html: string) => (await htmlToMarkdown(html)) ?? new DOMParser().parseFromString(html, "text/html").body.textContent?.trim() ?? "";
function dayOf(s: string | null | undefined): string {
  if (!s) return "";
  const m = /^\d{4}-\d\d-\d\d/.exec(s);
  if (m) return m[0];
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? "" : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

async function read(): Promise<Page> {
  const copy = document.cloneNode(true) as Document;
  // Pictures that load late keep their address elsewhere.
  for (const img of copy.querySelectorAll("img")) { const late = img.getAttribute("data-src") ?? img.getAttribute("data-original"); if (late && !/^https?:/.test(img.getAttribute("src") ?? "")) img.setAttribute("src", late); }
  let a: ReturnType<Readability["parse"]> = null;
  try { a = new Readability(copy).parse(); } catch { /* the whole page is taken below */ }
  const whole = () => { const b = document.body.cloneNode(true) as HTMLElement; b.querySelectorAll("script, style, noscript, nav, header, footer, iframe, svg, form").forEach((x) => x.remove()); return (abs(b) as HTMLElement).innerHTML; };
  const sel = getSelection();
  let selection = "";
  if (sel && !sel.isCollapsed) { const box = document.createElement("div"); for (let i = 0; i < sel.rangeCount; i++) box.append(sel.getRangeAt(i).cloneContents()); selection = await md((abs(box) as HTMLElement).innerHTML); }
  const marks = ((globalThis as { __nosidianMarks?: () => string[] }).__nosidianMarks?.() ?? []);
  return {
    title: (a?.title || meta("og:title", "twitter:title") || document.title).trim(), url: location.href.replace(/#:~:text=.*$/, ""),
    site: a?.siteName || meta("og:site_name") || location.hostname.replace(/^www\./, ""),
    author: (a?.byline || meta("author", "article:author", "twitter:creator")).replace(/^by\s+/i, "").replace(/\s+/g, " ").trim(),
    published: dayOf(a?.publishedTime || meta("article:published_time", "datePublished", "date", "publish-date") || document.querySelector("time[datetime]")?.getAttribute("datetime")),
    description: meta("description", "og:description", "twitter:description"), image: meta("og:image", "twitter:image"),
    content: await md(a?.content ?? whole()), selection, highlights: await Promise.all(marks.map(md)),
  };
}
(globalThis as { __nosidianPage?: Promise<Page> }).__nosidianPage = read();
