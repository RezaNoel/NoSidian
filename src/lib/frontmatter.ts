// The YAML front matter reader/writer for the Properties panel and for
// features that store fields on notes (project tasks, flashcard decks).
// Reads `key: value`, `key: [a, b]` and `- item` lists; nested and multi-line
// values are shown as text. Writing changes only the properties that changed.
import { splitFrontMatter } from "./markdown";
import { patchLines, propLine, readBlock, splitBlocks, type Prop, type PropValue } from "./yamlBlocks";

export type { Prop, PropValue };

export function parseProps(src: string): Prop[] {
  const [fm] = splitFrontMatter(src);
  return fm ? splitBlocks(fm.split(/\r?\n/)).blocks.map(readBlock) : [];
}

export function serializeProps(props: Prop[]): string {
  return props.filter((p) => p.key.trim()).map((p) => propLine(p.key, p.value)).join("\n");
}

/**
 * Make `props` the front matter of `src` (removing it when nothing is left).
 * Properties that did not change keep their source lines, and so do comments.
 */
export function withProps(src: string, props: Prop[]): string {
  const [fm, rest] = splitFrontMatter(src);
  const eol = /^---\r\n/.test(src) || (!fm && /^[^\n]*\r\n/.test(src)) ? "\r\n" : "\n";
  const lines = patchLines(fm ? fm.split(/\r?\n/) : [], props);
  if (!lines.some((l) => l.trim())) return rest;
  // An empty block (`---` straight after `---`) is filled, not doubled.
  const body = fm ? rest : src.replace(/^---\r?\n(?:\r?\n)*---(?:\r?\n|$)/, "");
  return `---${eol}${lines.join(eol)}${eol}---${eol}${body}`;
}

export function getProp(src: string, key: string): PropValue | undefined {
  return parseProps(src).find((p) => p.key === key)?.value;
}

export function setProp(src: string, key: string, value: PropValue | undefined): string {
  const props = parseProps(src);
  const i = props.findIndex((p) => p.key === key);
  if (value === undefined || (Array.isArray(value) ? !value.length : value === "")) {
    if (i < 0) return src;
    props.splice(i, 1);
  } else if (i >= 0) props[i] = { key, value };
  else props.push({ key, value });
  return withProps(src, props);
}
