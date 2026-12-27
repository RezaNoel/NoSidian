// Joining the texts of two notes: their properties, footnotes and bodies.
import { splitFrontMatter } from "./markdown";
import { setProp } from "./frontmatter";
import { readBlock, splitBlocks } from "./yamlBlocks";

/** Properties of `add` that `into` does not have are taken over as written; lists are joined; otherwise `into` keeps its value. */
function joinProps(into: string, add: string): string {
  const [fm] = splitFrontMatter(add);
  if (!fm) return into;
  let out = into;
  const fresh: string[] = [];
  const mine = new Map(splitBlocks((splitFrontMatter(into)[0] ?? "").split(/\r?\n/)).blocks.map((b) => { const p = readBlock(b); return [p.key, p] as const; }));
  for (const b of splitBlocks(fm.split(/\r?\n/)).blocks) {
    const p = readBlock(b);
    const have = mine.get(p.key);
    if (!have) { fresh.push(...b.lines); continue; }
    if (have.complex || p.complex) continue;
    const list = (v: string | string[]) => (Array.isArray(v) ? v : v ? [v] : []);
    if (Array.isArray(have.value) || Array.isArray(p.value)) out = setProp(out, p.key, [...new Set([...list(have.value), ...list(p.value)])]);
    else if (have.value === "" && p.value !== "") out = setProp(out, p.key, p.value);
  }
  if (!fresh.length) return out;
  const [cur, body] = splitFrontMatter(out);
  return `---\n${[cur?.trimEnd(), ...fresh].filter(Boolean).join("\n")}\n---\n${body}`;
}

const DEF = /^\[\^([^\]\s]+)\]:/gm;

/** Give footnotes of `add` whose name is taken in `into` the next free numbers. */
function freeFootnotes(into: string, add: string): string {
  const ids = (s: string) => new Set([...s.matchAll(DEF)].map((m) => m[1]));
  const taken = ids(into);
  const own = ids(add);
  const clash = [...own].filter((id) => taken.has(id));
  if (!clash.length) return add;
  let n = 1;
  const next = new Map(clash.map((id) => {
    while (taken.has(String(n)) || own.has(String(n))) n++;
    return [id, String(n++)] as const;
  }));
  return add.replace(/\[\^([^\]\s]+)\]/g, (m, id: string) => (next.has(id) ? `[^${next.get(id)}]` : m));
}

/** `add` put at the start or the end of `into`. */
export function joinNotes(into: string, add: string, at: "start" | "end"): string {
  const merged = joinProps(into, add);
  const [, body, line] = splitFrontMatter(merged);
  const head = merged.split("\n").slice(0, line).join("\n");
  const piece = freeFootnotes(body, splitFrontMatter(add)[1]).trim();
  const parts = (at === "end" ? [body.trim(), piece] : [piece, body.trim()]).filter(Boolean);
  return `${head ? `${head}\n` : ""}${parts.join("\n\n")}\n`;
}

/** Put `content` into a Note composer template. */
export function fillComposerTemplate(template: string, v: { content: string; fromTitle: string; newTitle: string; date: (format: string) => string }): string {
  const filled = template
    .replace(/\{\{\s*fromTitle\s*\}\}/gi, () => v.fromTitle)
    .replace(/\{\{\s*newTitle\s*\}\}/gi, () => v.newTitle)
    .replace(/\{\{\s*date(?::([^}]+))?\s*\}\}/gi, (_, f?: string) => v.date(f?.trim() || "YYYY-MM-DD"));
  // The content last: braces inside it are the note's own.
  return /\{\{\s*content\s*\}\}/i.test(filled) ? filled.replace(/\{\{\s*content\s*\}\}/gi, () => v.content) : `${filled.trimEnd()}\n\n${v.content}`;
}

/** A file name for extracted text: its first heading or first words. */
export function nameFor(text: string): string {
  const line = text.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  return line.replace(/^#{1,6}\s+|^(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?|^>\s*/, "")
    .replace(/!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, a: string, b?: string) => b ?? a)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~=]/g, "").replace(/[\\/:"<>|?#^[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60).replace(/[. ]+$/, "");
}
