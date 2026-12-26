// A Logseq graph: pages, journals and assets.
import { extOf, freePaths, nameOf, safeName, stemOf, tagName, textOf, withFront, type Importer, type InFile, type OutNote } from "./shared";

const TASKS: Record<string, string> = { TODO: " ", LATER: " ", WAITING: " ", WAIT: " ", DOING: "/", NOW: "/", "IN-PROGRESS": "/", DONE: "x", CANCELED: "-", CANCELLED: "-" };
/** Names on disk stand for a page: `___` and `%2F` are a folder. */
const pageOf = (stem: string) => { let s = stem.replace(/___/g, "/"); try { s = decodeURIComponent(s); } catch { /* as it is */ } return s.split("/").map((x) => safeName(x)).join("/"); };
const day = (stem: string) => (/^\d{4}[_-]\d\d[_-]\d\d$/.test(stem) ? stem.replace(/_/g, "-") : stem);
const list = (v: string) => v.split(",").map((x) => x.trim().replace(/^\[\[(.*)\]\]$/, "$1").replace(/^#/, "")).filter(Boolean);
const HIDDEN = /^(id|collapsed|heading|background-color|logseq\..*|ls-type|hl-.*|card-.*)$/i;

export const importLogseq: Importer = async (files) => {
  const free = freePaths(), notes: OutNote[] = [], out: InFile[] = [], skipped: string[] = [];
  const pages: { f: InFile; path: string; text: string }[] = [];
  const assets = new Map<string, string>();
  for (const f of files) {
    const parts = f.path.split("/"), kind = parts.slice(0, -1).reverse().find((x) => /^(pages|journals|assets|whiteboards|logseq|bak|\.recycle)$/.test(x));
    if (parts.includes("logseq") || kind === "whiteboards" || kind === ".recycle" || kind === "bak") { if (kind === "whiteboards") skipped.push(f.path); continue; }
    const ext = extOf(f.path);
    if ((kind === "pages" || kind === "journals") && ext === "md") {
      const stem = stemOf(f.path);
      pages.push({ f, path: kind === "journals" ? `Journals/${day(stem)}` : pageOf(stem), text: textOf(f) });
    } else if (kind === "assets") { const p = free(`assets/${safeName(nameOf(f.path), "file")}`); assets.set(nameOf(f.path), p); if (ext !== "edn") out.push({ path: p, bytes: f.bytes }); }
    else skipped.push(f.path);
  }
  // Where each block with an id is, so that ((id)) can become a link.
  const blocks = new Map<string, { page: string; text: string }>();
  for (const p of pages) {
    const ls = p.text.split("\n");
    ls.forEach((l, i) => { const m = /^\s*(?:- )?id:: ([0-9a-f-]{36})/.exec(l); if (m) { let j = i; while (j > 0 && !/^\s*- /.test(ls[j])) j--; blocks.set(m[1], { page: p.path, text: ls[j].replace(/^\s*- /, "") }); } });
  }
  const short = (id: string) => id.slice(0, 8);
  const plain = (s: string) => s.replace(/[[\]|#^]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  const names = new Map(pages.map((p) => [p.path.toLowerCase(), p.path]));
  const text = (s: string) => s
    .replace(/\{\{embed\s+\(\(([0-9a-f-]{36})\)\)\s*\}\}/g, (all, id: string) => { const b = blocks.get(id); return b ? `![[${b.page}#^${short(id)}]]` : all; })
    .replace(/\{\{embed\s+(\[\[.+?\]\])\s*\}\}/g, "!$1")
    .replace(/\{\{(?:video|youtube|audio)\s+(\S+?)\s*\}\}/g, "![]($1)")
    .replace(/\[([^\]]+)\]\(\(\(([0-9a-f-]{36})\)\)\)/g, (all, l: string, id: string) => { const b = blocks.get(id); return b ? `[[${b.page}#^${short(id)}|${l}]]` : all; })
    .replace(/\(\(([0-9a-f-]{36})\)\)/g, (all, id: string) => { const b = blocks.get(id); return b ? `[[${b.page}#^${short(id)}|${plain(b.text) || short(id)}]]` : all; })
    .replace(/\[([^\]]+)\]\(\[\[(.+?)\]\]\)/g, (_, l: string, p: string) => `[[${p}|${l}]]`)
    .replace(/#\[\[(.+?)\]\]/g, (_, t: string) => `#${tagName(t)}`)
    .replace(/!?\[([^\]]*)\]\((?:\.\.\/)?assets\/([^)]+)\)(?:\{[^}]*\})?/g, (all, l: string, n: string) => { let k = n; try { k = decodeURIComponent(n); } catch { /* as it is */ } const to = assets.get(k); return !to ? all : all.startsWith("!") ? `![[${to}]]` : `[[${to}|${l || nameOf(to)}]]`; })
    .replace(/\[\[([^[\]|#]+)(?=[|#\]])/g, (all, p: string) => { const real = names.get(pageOf(p).toLowerCase()); return real && real !== p ? `[[${real}` : all; });
  for (const p of pages) {
    const props: Record<string, string | string[]> = {}, body: string[] = [];
    let started = false, fence = false, query = false;
    for (const raw of p.text.split("\n")) {
      const prop = fence ? null : /^(\s*)(- )?([\w./-]+):: ?(.*)$/.exec(raw);
      if (!started && prop && !prop[1]) {
        const key = prop[3].toLowerCase();
        if (HIDDEN.test(key)) continue;
        if (key === "tags") props.tags = list(prop[4]).map(tagName); else if (key === "alias") props.aliases = list(prop[4]); else if (key !== "title" || safeName(prop[4]) !== p.path) props[key] = text(prop[4].trim());
        continue;
      }
      if (!raw.trim() && !started) continue;
      started = true;
      if (/^\s*(- )?(```|~~~)/.test(raw)) fence = !fence;
      if (fence) { body.push(raw); continue; }
      if (prop) {
        if (prop[3] === "id") { let j = body.length - 1; while (j > 0 && !/^\s*- /.test(body[j])) j--; if (j >= 0) body[j] += ` ^${short(prop[4].trim())}`; }
        else if (!HIDDEN.test(prop[3])) body.push(`${prop[1]}${prop[2] ?? ""}[${prop[3]}:: ${text(prop[4])}]`);
        continue;
      }
      if (/^\s*:LOGBOOK:|^\s*CLOCK:|^\s*:END:/.test(raw)) continue;
      const org = /^(\s*(?:- )?)#\+(BEGIN|END)_(\w+)/i.exec(raw);
      if (org) {
        const kind = org[3].toUpperCase(), begin = org[2].toUpperCase() === "BEGIN";
        if (kind === "QUERY" || kind === "SRC" || kind === "EXAMPLE") { body.push(`${org[1]}\`\`\``); fence = begin; }
        else { query = begin; if (begin) body.push(`${org[1]}> [!${kind === "QUOTE" ? "quote" : kind.toLowerCase()}]`); }
        continue;
      }
      if (query) { body.push(raw.replace(/^(\s*)/, "$1> ")); continue; }
      const when = /^\s*(SCHEDULED|DEADLINE): <(\d{4}-\d\d-\d\d)[^>]*>/.exec(raw);
      if (when) { if (body.length) body[body.length - 1] += ` ${when[1] === "DEADLINE" ? "📅" : "⏳"} ${when[2]}`; continue; }
      body.push(text(raw.replace(/^(\s*- )(#{1,6} )?(TODO|LATER|WAITING|WAIT|DOING|NOW|IN-PROGRESS|DONE|CANCELL?ED) /, (_, a: string, h: string | undefined, t: string) => `${a}[${TASKS[t]}] ${h ?? ""}`).replace(/ \[#([ABC])\] /, (_, x: string) => ` ${{ A: "🔺", B: "🔼", C: "🔽" }[x]} `)));
    }
    notes.push({ path: free(`${p.path}.md`), text: withFront(props, `${body.join("\n").trimEnd()}\n`) });
  }
  return { notes, files: out, skipped };
};
