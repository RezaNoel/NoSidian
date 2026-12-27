// What Obsidian keeps about a note (`CachedMetadata`): its properties,
// headings, links, tags, sections and list items, each with its place.
export interface Loc { line: number; col: number; offset: number }
export interface Pos { start: Loc; end: Loc }
export interface LinkItem { link: string; original: string; displayText?: string; position: Pos }
export interface Cache {
  links?: LinkItem[]; embeds?: LinkItem[];
  tags?: { tag: string; position: Pos }[];
  headings?: { heading: string; level: number; position: Pos }[];
  footnotes?: { id: string; position: Pos }[]; footnoteRefs?: { id: string; position: Pos }[];
  sections?: { type: string; id?: string; position: Pos }[];
  listItems?: { id?: string; task?: string; parent: number; position: Pos }[];
  blocks?: Record<string, { id: string; position: Pos }>;
  frontmatter?: Record<string, unknown>; frontmatterPosition?: Pos;
  frontmatterLinks?: { key: string; link: string; original: string; displayText?: string }[];
}

const TAG = /(^|[\s(,;>])#([\p{L}\p{N}\p{M}\p{Extended_Pictographic}\u200d\ufe0f_/-]+)/gu;
const WIKI = /(!?)\[\[([^\]\n|]+)(?:\|([^\]\n]*))?\]\]/g;
const MD = /(!?)\[([^\]\n]*)\]\((<[^>\n]+>|[^)\s]+)(?:\s+"[^"\n]*")?\)/g;
const BLOCK_ID = /(?:^|\s)\^([\p{L}\p{N}-]+)\s*$/u;

/** Blank out code, comments and formulas but keep every offset. */
const mask = (s: string) => s.replace(/(`+)[^`\n]*?\1|\$[^$\n]+\$|%%[^\n]*?%%|<!--.*?-->/g, (m) => " ".repeat(m.length));

export function parseCache(src: string, yaml: (s: string) => unknown): Cache {
  const out: Cache = {};
  const lines = src.split("\n");
  const starts: number[] = [];
  let off = 0;
  for (const l of lines) { starts.push(off); off += l.length + 1; }
  const at = (line: number, col: number): Loc => ({ line, col, offset: starts[line] + col });
  const span = (a: number, b: number): Pos => ({ start: at(a, 0), end: at(b, lines[b].length) });
  const bare = (i: number) => lines[i].replace(/\r$/, "");
  const push = <K extends keyof Cache>(k: K, v: unknown) => { ((out as Record<string, unknown[]>)[k] ??= []).push(v); };

  let i = 0;
  if (/^---\s*$/.test(bare(0))) {
    const end = lines.findIndex((_, n) => n > 0 && /^(---|\.\.\.)\s*$/.test(bare(n)));
    if (end > 0) {
      try {
        const fm = yaml(lines.slice(1, end).join("\n"));
        if (fm && typeof fm === "object" && !Array.isArray(fm)) out.frontmatter = fm as Record<string, unknown>;
      } catch { /* broken properties count as none */ }
      out.frontmatterPosition = span(0, end);
      push("sections", { type: "yaml", position: span(0, end) });
      const walk = (v: unknown, key: string) => {
        if (typeof v === "string") { const m = /^\s*(!?)\[\[([^\]|]+)(?:\|([^\]]*))?\]\]\s*$/.exec(v); if (m) push("frontmatterLinks", { key, link: m[2], original: v, displayText: m[3] ?? m[2] }); }
        else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, `${key}.${k}`);
      };
      for (const [k, v] of Object.entries(out.frontmatter ?? {})) walk(v, k);
      i = end + 1;
    }
  }

  const block = (id: string, position: Pos) => { (out.blocks ??= {})[id.toLowerCase()] = { id, position }; };
  /** Links and tags inside one line of text. */
  const inline = (n: number) => {
    const text = mask(bare(n));
    let rest = text;
    for (const re of [WIKI, MD]) for (const m of text.matchAll(re)) {
      const raw = lines[n].slice(m.index, m.index + m[0].length);
      if (re === MD && /^<?[a-z][a-z0-9+.-]*:/i.test(m[3])) continue;
      const link = re === WIKI ? m[2] : (() => { const u = m[3].replace(/^<|>$/g, ""); try { return decodeURI(u); } catch { return u; } })();
      push(m[1] ? "embeds" : "links", { link, original: raw, displayText: (re === WIKI ? m[3] : m[2]) || link, position: { start: at(n, m.index), end: at(n, m.index + m[0].length) } });
      rest = rest.slice(0, m.index) + " ".repeat(m[0].length) + rest.slice(m.index + m[0].length);
    }
    for (const m of rest.matchAll(TAG)) {
      if (/^\d+$/.test(m[2])) continue;
      const col = m.index + m[1].length;
      push("tags", { tag: `#${m[2]}`, position: { start: at(n, col), end: at(n, col + m[2].length + 1) } });
    }
    for (const m of rest.matchAll(/\[\^([^\]\s]+)\](?!:)/g)) push("footnoteRefs", { id: m[1], position: { start: at(n, m.index), end: at(n, m.index + m[0].length) } });
  };

  const special = /^(\s{0,3}(#{1,6}\s|```|~~~|>|\$\$)|\s*([-*+]|\d+[.)])\s)/;
  while (i < lines.length) {
    const l = bare(i);
    if (!l.trim()) { i++; continue; }
    const start = i;
    let m: RegExpExecArray | null;
    if ((m = /^\s{0,3}(```+|~~~+)/.exec(l))) {
      const close = new RegExp(`^\\s{0,3}${m[1][0]}{${m[1].length},}\\s*$`);
      i++;
      while (i < lines.length && !close.test(bare(i))) i++;
      i = Math.min(i, lines.length - 1);
      push("sections", { type: "code", position: span(start, i) });
      i++;
      continue;
    }
    if (/^\s*\$\$/.test(l) && !/^\s*\$\$.+\$\$\s*$/.test(l)) {
      i++;
      while (i < lines.length && !/\$\$\s*$/.test(bare(i))) i++;
      i = Math.min(i, lines.length - 1);
      push("sections", { type: "math", position: span(start, i) });
      i++;
      continue;
    }
    if ((m = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/.exec(l))) {
      push("headings", { heading: m[2].replace(BLOCK_ID, "").trim(), level: m[1].length, position: span(i, i) });
      push("sections", { type: "heading", position: span(i, i) });
      inline(i);
      i++;
      continue;
    }
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(l)) { push("sections", { type: "thematicBreak", position: span(i, i) }); i++; continue; }
    if ((m = /^\[\^([^\]\s]+)\]:/.exec(l))) {
      inline(i);
      i++;
      while (i < lines.length && /^(\s{2,}|\t)\S/.test(lines[i])) { inline(i); i++; }
      push("footnotes", { id: m[1], position: span(start, i - 1) });
      push("sections", { type: "footnoteDefinition", position: span(start, i - 1) });
      continue;
    }
    if (/^\s*([-*+]|\d+[.)])(\s|$)/.test(l)) {
      // A list: every item, with the line of the one it hangs under (negative for the outermost, as Obsidian has it).
      const stack: { indent: number; line: number }[] = [];
      let open: { item: NonNullable<Cache["listItems"]>[number]; indent: number } | null = null;
      while (i < lines.length) {
        const x = bare(i);
        const it = /^(\s*)([-*+]|\d+[.)])(?:\s+(?:\[(.)\](?=\s|$))?|$)/.exec(x);
        if (it) {
          const indent = it[1].replace(/\t/g, "    ").length;
          while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
          const id = BLOCK_ID.exec(x)?.[1];
          const position: Pos = { start: at(i, it[1].length), end: at(i, x.length) };
          const item = { parent: stack.length ? stack[stack.length - 1].line : -(start || 1), position, ...(it[3] !== undefined ? { task: it[3] } : {}), ...(id ? { id } : {}) };
          push("listItems", item);
          if (id) block(id, position);
          stack.push({ indent, line: i });
          open = { item, indent };
          inline(i);
        } else if (!x.trim()) {
          // One blank line keeps the list when it goes on after it.
          const next = lines[i + 1];
          if (next === undefined || !/^\s*([-*+]|\d+[.)])\s|^(\s{2,}|\t)\S/.test(next)) break;
        } else if (/^(\s{2,}|\t)/.test(x) || (open && !special.test(x))) { inline(i); if (open) open.item.position.end = at(i, x.length); }
        else break;
        i++;
      }
      let end = i - 1;
      while (end > start && !bare(end).trim()) end--;
      push("sections", { type: "list", position: span(start, end) });
      continue;
    }
    const quote = /^\s{0,3}>/.test(l);
    const table = !quote && l.includes("|") && i + 1 < lines.length && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(bare(i + 1)) && bare(i + 1).includes("-");
    const html = !quote && /^\s{0,3}<(?!https?:)[a-z!/]/i.test(l);
    while (i < lines.length && bare(i).trim() && (quote || i === start || table || !special.test(bare(i)))) {
      if (quote && !/^\s{0,3}>/.test(bare(i)) && special.test(bare(i))) break;
      inline(i);
      i++;
    }
    const id = BLOCK_ID.exec(bare(i - 1))?.[1];
    const position = span(start, i - 1);
    push("sections", { type: quote ? (/^\s*>\s*\[!/.test(l) ? "callout" : "blockquote") : table ? "table" : html ? "html" : "paragraph", ...(id ? { id } : {}), position });
    if (id) block(id, position);
  }
  return out;
}
