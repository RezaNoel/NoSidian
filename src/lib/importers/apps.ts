// Evernote, Google Keep and Roam: one file that holds many notes.
import { htmlToMarkdown } from "../htmlToMarkdown";
import { base64Bytes, extOf, freePaths, isoTime, nameOf, safeName, stemOf, tagName, textOf, withFront, type Imported, type Importer, type InFile, type OutNote } from "./shared";
import { md5 } from "./md5";

// ---------- Evernote ----------
const enTime = (s: string | undefined) => { const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)/.exec(s ?? ""); return m ? isoTime(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])) : ""; };
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/svg+xml": "svg", "audio/mpeg": "mp3", "audio/x-m4a": "m4a", "audio/wav": "wav", "text/plain": "txt", "application/msword": "doc", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx" };

export const importEvernote: Importer = async (files) => {
  const free = freePaths(), notes: OutNote[] = [], out: InFile[] = [], skipped: string[] = [];
  for (const f of files) {
    if (extOf(f.path) !== "enex") { skipped.push(f.path); continue; }
    // A stack is written as Stack@@@Notebook in the file's name.
    const folder = stemOf(f.path).split("@@@").map((x) => safeName(x)).join("/");
    const doc = new DOMParser().parseFromString(textOf(f), "text/xml");
    const list = [...doc.getElementsByTagName("note")];
    if (!list.length) skipped.push(f.path);
    for (const n of list) {
      const text = (tag: string, from: Element = n) => from.getElementsByTagName(tag)[0]?.textContent?.trim() || undefined;
      const title = safeName(text("title") ?? "");
      const media = new Map<string, { path: string; image: boolean }>();
      for (const r of n.getElementsByTagName("resource")) {
        const data = text("data", r);
        if (!data) continue;
        const bytes = base64Bytes(data), mime = text("mime", r) ?? "", ext = EXT[mime] ?? mime.split("/")[1]?.replace(/^x-/, "") ?? "bin";
        const own = text("file-name", r), name = own ? (/\.\w+$/.test(own) ? own : `${own}.${ext}`) : `${title}.${ext}`;
        const path = free(`${folder}/attachments/${safeName(name, "file")}`);
        out.push({ path, bytes });
        media.set(md5(bytes), { path, image: /^(image|audio|video)\//.test(mime) || mime === "application/pdf" });
      }
      const page = new DOMParser().parseFromString((text("content") ?? "").replace(/<\?xml[^>]*\?>|<!DOCTYPE[^>]*>/g, "").replace(/<(en-media|en-todo)\b([^>]*?)\/>/g, "<$1$2></$1>"), "text/html");
      const hold: string[] = [];
      const put = (el: Element, md: string) => { hold.push(md); el.replaceWith(page.createTextNode(`\uE000${hold.length - 1}\uE001`)); };
      page.querySelectorAll("en-media").forEach((m) => { const x = media.get(m.getAttribute("hash") ?? ""); if (x) put(m, `${x.image ? "!" : ""}[[${x.path}]]`); else m.remove(); });
      page.querySelectorAll("en-todo").forEach((t) => put(t, `\n- [${t.getAttribute("checked") === "true" ? "x" : " "}] `));
      page.querySelectorAll("en-crypt").forEach((c) => put(c, `\n\`\`\`\n${c.textContent}\n\`\`\`\n`));
      const code = [...page.querySelectorAll<HTMLElement>("div[style*='codeblock']")];
      code.forEach((c) => { const pre = page.createElement("pre"), inner = page.createElement("code"); inner.textContent = [...c.children].map((x) => x.textContent).join("\n") || c.textContent; pre.append(inner); c.replaceWith(pre); });
      const html = page.body.innerHTML;
      const md = ((await htmlToMarkdown(`${html}<hr hidden>`)) ?? "").replace(/\n*\* \* \*$|\n*---$/, "");
      const body = md.replace(/\uE000(\d+)\uE001/g, (_, i: string) => hold[+i]).replace(/^(\s*)- +\n+- \[/gm, "$1- [").replace(/(- \[[ x]\] [^\n]*)\n{2,}(?=- \[)/g, "$1\n").replace(/^\n+/, "");
      const tags = [...n.children].filter((x) => x.localName === "tag").map((x) => tagName(x.textContent ?? "")).filter(Boolean);
      const props = { created: enTime(text("created")) || undefined, updated: enTime(text("updated")) || undefined, source: text("source-url"), author: text("author"), tags };
      notes.push({ path: free(`${folder}/${title}.md`), text: withFront(props, `${body}\n`) });
    }
  }
  return { notes, files: out, skipped };
};

// ---------- Google Keep ----------
interface KeepNote { title?: string; textContent?: string; listContent?: { text: string; isChecked: boolean }[]; labels?: { name: string }[]; attachments?: { filePath: string }[]; annotations?: { url?: string; title?: string }[]; isTrashed?: boolean; isArchived?: boolean; isPinned?: boolean; color?: string; createdTimestampUsec?: number; userEditedTimestampUsec?: number }

export const importKeep: Importer = async (files) => {
  const free = freePaths(), notes: OutNote[] = [], out: InFile[] = [], skipped: string[] = [];
  const used = new Map<InFile, string>();
  for (const f of files.filter((x) => extOf(x.path) === "json")) {
    let k: KeepNote;
    try { k = JSON.parse(textOf(f)) as KeepNote; } catch { skipped.push(f.path); continue; }
    if (k.textContent === undefined && !k.listContent && !k.attachments) continue;
    if (k.isTrashed) { skipped.push(f.path); continue; }
    const lines: string[] = [];
    if (k.textContent) lines.push(k.textContent.trim(), "");
    if (k.listContent) lines.push(...k.listContent.map((x) => `- [${x.isChecked ? "x" : " "}] ${x.text}`), "");
    for (const a of k.attachments ?? []) {
      // Takeout names .jpeg what it saves as .jpg now and then.
      const stem = stemOf(a.filePath);
      const file = files.find((x) => nameOf(x.path) === nameOf(a.filePath)) ?? files.find((x) => stemOf(x.path) === stem && !/^(json|html)$/.test(extOf(x.path)));
      if (!file) continue;
      if (!used.has(file)) { const path = free(`attachments/${safeName(nameOf(file.path), "file")}`); used.set(file, path); out.push({ path, bytes: file.bytes }); }
      lines.push(`![[${used.get(file)}]]`, "");
    }
    for (const a of k.annotations ?? []) if (a.url && !k.textContent?.includes(a.url)) lines.push(`[${a.title || a.url}](${a.url})`, "");
    const when = (us?: number) => (us ? isoTime(us / 1000) : undefined);
    const first = (k.title || k.textContent?.trim().split("\n")[0] || k.listContent?.[0]?.text || stemOf(f.path)).slice(0, 80);
    const props = { created: when(k.createdTimestampUsec), updated: when(k.userEditedTimestampUsec), color: k.color && k.color !== "DEFAULT" ? k.color.toLowerCase() : undefined, pinned: k.isPinned ? "true" : undefined, tags: (k.labels ?? []).map((l) => tagName(l.name)).filter(Boolean) };
    notes.push({ path: free(`${k.isArchived ? "Archive/" : ""}${safeName(first)}.md`), text: withFront(props, `${lines.join("\n").trim()}\n`) });
  }
  return { notes, files: out, skipped };
};

// ---------- Roam ----------
interface RoamBlock { string?: string; title?: string; uid?: string; heading?: number; children?: RoamBlock[] }
const MONTHS = "January February March April May June July August September October November December".split(" ");
/** Roam names daily pages "December 3rd, 2026". */
export function roamDate(title: string): string {
  const m = /^([A-Z][a-z]+) (\d{1,2})(?:st|nd|rd|th), (\d{4})$/.exec(title), i = m ? MONTHS.indexOf(m[1]) : -1;
  return m && i >= 0 ? `${m[3]}-${String(i + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}` : title;
}
const roamPage = (t: string) => roamDate(t).split("/").map((x) => safeName(x)).join("/");
/** What Roam writes in a block, as this app writes it. */
export function roamText(s: string): string {
  return s
    .replace(/\{\{(?:\[\[)?TODO(?:\]\])?\}\}\s*/g, "[ ] ").replace(/\{\{(?:\[\[)?DONE(?:\]\])?\}\}\s*/g, "[x] ")
    .replace(/\{\{(?:\[\[)?(?:youtube|video|audio|pdf|iframe)(?:\]\])?:\s*(\S+?)\s*\}\}/g, "![]($1)")
    .replace(/\{\{(?:\[\[)?embed(?:\]\])?:\s*\[\[(.+?)\]\]\s*\}\}/g, "![[$1]]")
    .replace(/\[([^\]]+)\]\(\[\[(.+?)\]\]\)/g, (_, l: string, p: string) => `[[${roamPage(p)}|${l}]]`)
    .replace(/#\[\[(.+?)\]\]/g, (_, t: string) => `#${tagName(t)}`)
    .replace(/(?<!\|)\[\[([^[\]|]+)\]\]/g, (_, p: string) => `[[${roamPage(p)}]]`)
    .replace(/__(.+?)__/g, "*$1*").replace(/\^\^(.+?)\^\^/g, "==$1==");
}

export const importRoam: Importer = async (files) => {
  const free = freePaths(), notes: OutNote[] = [], skipped: string[] = [];
  for (const f of files) {
    if (extOf(f.path) !== "json") { skipped.push(f.path); continue; }
    let pages: RoamBlock[];
    try { pages = JSON.parse(textOf(f)) as RoamBlock[]; if (!Array.isArray(pages)) throw 0; } catch { skipped.push(f.path); continue; }
    const where = new Map<string, { page: string; text: string }>(), asked = new Set<string>();
    const REF = /\(\(([\w-]{6,})\)\)/g;
    const scan = (b: RoamBlock, page: string) => { if (b.uid) where.set(b.uid, { page, text: b.string ?? "" }); for (const m of (b.string ?? "").matchAll(REF)) asked.add(m[1]); b.children?.forEach((c) => scan(c, page)); };
    pages.forEach((p) => scan(p, p.title ?? ""));
    const id = (uid: string) => uid.replace(/_/g, "-");
    const refs = (s: string) => s
      .replace(/\{\{(?:\[\[)?embed(?:\]\])?:\s*\(\(([\w-]+)\)\)\s*\}\}/g, (all, u: string) => { const w = where.get(u); return w ? `![[${roamPage(w.page)}#^${id(u)}]]` : all; })
      .replace(/\[([^\]]+)\]\(\(\(([\w-]+)\)\)\)/g, (all, l: string, u: string) => { const w = where.get(u); return w ? `[[${roamPage(w.page)}#^${id(u)}|${l}]]` : all; })
      .replace(REF, (all, u: string) => { const w = where.get(u); return w ? `[[${roamPage(w.page)}#^${id(u)}|${w.text.replace(/[[\]|#^\n]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || u}]]` : all; });
    const lines = (b: RoamBlock, depth: number): string[] => {
      const pad = "\t".repeat(depth), [first, ...rest] = roamText(refs(b.string ?? "")).split("\n");
      const mark = b.uid && asked.has(b.uid) ? ` ^${id(b.uid)}` : "";
      const head = b.heading ? `${"#".repeat(b.heading)} ` : "";
      const own = [`${pad}- ${head}${first}`, ...rest.map((x) => `${pad}  ${x}`)];
      own[own.length - 1] += mark;
      return [...own, ...(b.children ?? []).flatMap((c) => lines(c, depth + 1))];
    };
    for (const p of pages) if (p.title) notes.push({ path: free(`${roamPage(p.title)}.md`), text: `${(p.children ?? []).flatMap((c) => lines(c, 0)).join("\n")}\n` });
  }
  return { notes, files: [], skipped } satisfies Imported;
};
