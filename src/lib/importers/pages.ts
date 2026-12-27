// Folders and zips of Markdown and HTML pages: plain ones, Notion's export,
// Apple Notes and Bear exports, TextBundles, saved web pages and Word files.
import { htmlToMarkdown } from "../htmlToMarkdown";
import { parseCsv } from "./csv";
import { docxToHtml, mhtParts } from "./office";
import { extOf, folderOf, freePaths, inside, nameOf, relink, safePath, stemOf, textOf, withFront, type Imported, type Importer, type InFile } from "./shared";

/** Notion ends every name with the page's id. */
const NOTION_ID = /\s+[0-9a-f]{32}(?=(_all)?(\.[a-z0-9]+)?$)/i;
const cleanNotion = (path: string) => path.split("/").map((x) => x.replace(NOTION_ID, "").replace(/_all(?=\.csv$)/i, "")).join("/");

/** Files whose page name lies in the one folder everything is in, without that folder. */
function shortRoot(paths: string[]): (p: string) => string {
  const top = paths[0]?.split("/")[0];
  return top && paths.length > 1 && paths.every((p) => p.startsWith(`${top}/`)) ? (p) => p.slice(top.length + 1) : (p) => p;
}

/** The `Key: value` lines Notion writes under the title of a database page. */
export function notionProps(text: string): string {
  const m = /^# [^\n]*\n\n((?:[^\n:]{1,60}: [^\n]*\n)+)(?:\n|$)/.exec(text);
  if (!m) return text;
  const props: Record<string, string | string[]> = {};
  for (const line of m[1].trim().split("\n")) {
    const i = line.indexOf(": ");
    const key = line.slice(0, i).trim(), value = line.slice(i + 2).trim();
    const links = [...value.matchAll(/\[\[[^\]]+\]\]/g)].map((x) => x[0]);
    props[key.toLowerCase() === "tags" ? "tags" : key] = links.length ? (links.length > 1 ? links : links[0]) : /^tags$/i.test(key) ? value.split(/,\s*/).map((x) => x.replace(/\s+/g, "-")) : value;
  }
  const title = text.slice(0, text.indexOf("\n") + 1);
  return withFront(props, `${title}\n${text.slice(m[0].length)}`);
}

async function convert(files: InFile[], notion: boolean): Promise<Imported> {
  const skipped: string[] = [];
  const pages: { from: string; text: string }[] = [];
  const extra: InFile[] = [];
  const short = shortRoot(files.map((f) => f.path));
  for (const f of files) {
    const ext = extOf(f.path);
    try {
      // A TextBundle is a folder with text.md and its assets.
      if (/\.textbundle\/info\.json$/i.test(f.path)) continue;
      if (/^(md|markdown|txt)$/.test(ext)) pages.push({ from: f.path, text: textOf(f) });
      else if (/^(html?|xhtml)$/.test(ext)) pages.push({ from: f.path, text: await htmlPage(textOf(f)) });
      else if (ext === "docx") { const d = await docxToHtml(f.bytes, `${stemOf(f.path)} files`); pages.push({ from: f.path, text: (await htmlToMarkdown(d.html)) ?? d.text }); extra.push(...d.files.map((x) => ({ ...x, path: inside(folderOf(f.path), x.path) }))); }
      else if (/^mht(ml)?$/.test(ext)) { const m = mhtParts(f.bytes, `${stemOf(f.path)} files`); pages.push({ from: f.path, text: await htmlPage(m.html) }); extra.push(...m.files.map((x) => ({ ...x, path: inside(folderOf(f.path), x.path) }))); }
      else if (ext === "csv" && notion) {
        // The same table comes twice; the full one is `_all`.
        if (!/_all\.csv$/i.test(f.path) && files.some((x) => x.path === f.path.replace(/\.csv$/i, "_all.csv"))) continue;
        pages.push({ from: f.path, text: tableOf(textOf(f), cleanNotion(f.path).replace(/\.csv$/i, "")) });
      } else if (/^(one|onetoc2|onepkg|enex)$/.test(ext)) skipped.push(f.path);
      else extra.push(f);
    } catch { skipped.push(f.path); }
  }
  const free = freePaths();
  const places = new Map<string, string>();
  const tidy = (p: string) => safePath(short(notion ? cleanNotion(p) : p)).replace(/\.textbundle\/(text\.[a-z]+|(.*))$/i, (_, main: string, rest: string) => (rest === undefined || /^text\./i.test(main) ? "" : `/${rest}`));
  for (const p of pages) places.set(p.from, free(`${tidy(p.from).replace(/\.(md|markdown|txt|html?|xhtml|docx|mht|mhtml|csv)$/i, "")}.md`));
  for (const f of extra) places.set(f.path, free(tidy(f.path)));
  const lower = new Map([...places].map(([k, v]) => [k.toLowerCase(), v]));
  // Our own tables name pages without their id.
  const clean = new Map(notion ? [...places].map(([k, v]) => [cleanNotion(k).toLowerCase(), v]) : []);
  const place = (old: string) => places.get(old) ?? lower.get(old.toLowerCase()) ?? clean.get(old.toLowerCase());
  const notes = pages.map((p) => {
    const text = relink(p.text, p.from, place);
    return { path: places.get(p.from)!, text: notion ? notionProps(text) : text };
  });
  return { notes, files: extra.map((f) => ({ path: places.get(f.path)!, bytes: f.bytes })), skipped };

  /** A database as a table whose first column links to the rows' pages. */
  function tableOf(csv: string, folder: string): string {
    const [head, ...rows] = parseCsv(csv);
    if (!head) return "";
    const cell = (x: string) => x.replace(/\|/g, "\\|").replace(/\n/g, " ");
    const known = new Set(files.map((f) => cleanNotion(f.path)));
    const line = (r: string[]) => `| ${r.join(" | ")} |`;
    return [`# ${nameOf(folder)}`, "", line(head.map(cell)), line(head.map(() => "---")),
      ...rows.map((r) => line(head.map((_, i) => { const x = cell(r[i] ?? ""); return i === 0 && known.has(`${folder}/${r[0]}.md`) ? `[${x}](<${nameOf(folder)}/${r[0]}.md>)` : x; }))), ""].join("\n");
  }
}

async function htmlPage(html: string): Promise<string> {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const title = doc.querySelector("title")?.textContent?.trim() ?? "";
  // Notion's own frame around the page.
  doc.querySelectorAll("header .page-cover-image, .icon, script, style, nav").forEach((x) => x.remove());
  const body = (await htmlToMarkdown(doc.body.innerHTML)) ?? doc.body.textContent?.trim() ?? "";
  return title && !/^# /m.test(body.slice(0, 400)) ? `# ${title}\n\n${body}\n` : `${body}\n`;
}

export const importPages: Importer = (files) => convert(files, false);
export const importNotion: Importer = (files) => convert(files, true);
