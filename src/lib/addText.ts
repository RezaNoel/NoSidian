// Adding text to a note from outside its editor: at the top or the end of the
// note or of one section, with the properties of both put together.
import { headings, slugify, splitFrontMatter } from "./markdown";
import { sectionEnd } from "./outline";
import { propLine, readBlock, splitBlocks } from "./yamlBlocks";

export interface AddOptions {
  where: "append" | "prepend";
  /** Only this section; it is made at the end of the note when missing. */
  heading?: string;
  /** What stands between the old and the new text: a blank line, a line break or nothing. */
  spacing?: "auto" | "newline" | "inline";
}

/**
 * The properties at the top of `from` put into `src`. What the note says
 * stays; lists get the new items; properties it does not have, or has empty,
 * are taken over as they are written.
 */
export function mergeProps(src: string, from: string): string {
  const [more] = splitFrontMatter(from);
  if (!more.trim()) return src;
  const [own, body] = splitFrontMatter(src);
  const rest = own ? body : src.replace(/^---\r?\n(?:\r?\n)*---(?:\r?\n|$)/, "");
  const { blocks, tail } = splitBlocks(own ? own.split(/\r?\n/) : []);
  const mine = new Map(blocks.map((b, i) => [readBlock(b).key.toLowerCase(), i]));
  const added: string[] = [];
  for (const b of splitBlocks(more.split(/\r?\n/)).blocks) {
    const p = readBlock(b);
    const i = mine.get(p.key.toLowerCase());
    if (i === undefined) { added.push(...b.lines); continue; }
    const now = readBlock(blocks[i]);
    if (now.complex || p.complex) continue;
    const list = (v: string | string[]) => (Array.isArray(v) ? v : v.trim() ? [v.trim()] : []);
    if (!list(now.value).length) { blocks[i] = { ...blocks[i], lines: b.lines }; continue; }
    if (!Array.isArray(now.value) && !Array.isArray(p.value)) continue;
    const all = [...new Set([...list(now.value), ...list(p.value)])];
    if (all.length > list(now.value).length) blocks[i] = { ...blocks[i], lines: [propLine(now.key, all)] };
  }
  const lines = [...blocks.flatMap((b) => [...b.lead, ...b.lines]), ...added, ...tail];
  return `---\n${lines.join("\n")}\n---\n${rest}`;
}

const GAP = { auto: "\n\n", newline: "\n", inline: "" };

/** `src` with `text` added. A front matter in `text` goes into the note's own. */
export function addToNote(src: string, text: string, { where, heading, spacing = "auto" }: AddOptions): string {
  const [, plain] = splitFrontMatter(text);
  const merged = mergeProps(src, text);
  const add = plain.replace(/^\n+|\s+$/g, "");
  if (!add) return merged;
  const gap = GAP[spacing];
  const [, body] = splitFrontMatter(merged);
  const top = merged.length - body.length;
  if (heading) {
    const want = heading.replace(/^#+\s*/, "").trim();
    const hs = headings(merged);
    const i = hs.findIndex((h) => h.text.toLowerCase() === want.toLowerCase() || h.slug === slugify(want));
    if (i < 0) return `${addToNote(merged, `## ${want}\n\n${add}`, { where: "append" })}`;
    const lines = merged.split("\n");
    const at = hs[i].line + 1, end = sectionEnd(hs, i, lines.length);
    const inside = lines.slice(at, end).join("\n").replace(/^\n+|\s+$/g, "");
    const both = !inside ? add : where === "append" ? `${inside}${gap}${add}` : `${add}${gap}${inside}`;
    const after = lines.slice(end).join("\n").replace(/^\n+/, "");
    return `${lines.slice(0, at).join("\n")}\n\n${both}\n${after ? `\n${after}` : ""}`;
  }
  const old = body.replace(/\s+$/, "");
  if (!old.trim()) return `${merged.slice(0, top)}${add}\n`;
  if (where === "append") return `${merged.slice(0, top)}${old}${gap}${add}\n`;
  return `${merged.slice(0, top)}${add}${gap}${body.replace(/^\n+/, "")}`;
}
