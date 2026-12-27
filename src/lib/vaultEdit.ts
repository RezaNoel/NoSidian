// Changes that go through every note: renaming a tag or a property, and the
// old names of properties. Each one returns the note's new text, or the same
// text when the note has nothing to change.
import { parseProps, withProps, type Prop } from "./frontmatter";
import { blankComments, stripCode } from "./noteParts";
import { splitFrontMatter } from "./markdown";

const list = (v: Prop["value"]): string[] => (Array.isArray(v) ? v : v.split(",")).map((x) => x.trim()).filter(Boolean);
const uniq = (xs: string[]) => [...new Map(xs.map((x) => [x.toLowerCase(), x])).values()];
const TAG_KEYS = /^tags?$/i;

/** Rename a tag and the tags inside it (`#work` also covers `#work/calls`). */
export function renameTagIn(src: string, from: string, to: string): string {
  const old = from.toLowerCase();
  const next = (tag: string): string | null => {
    const t = tag.toLowerCase();
    return t === old ? to : t.startsWith(`${old}/`) ? to + tag.slice(from.length) : null;
  };
  let out = src;
  const props = parseProps(src);
  if (props.some((p) => TAG_KEYS.test(p.key) && !p.complex && list(p.value).some((x) => next(x.replace(/^#/, "")) !== null))) {
    out = withProps(src, props.map((p) => {
      if (!TAG_KEYS.test(p.key) || p.complex) return p;
      const vals = list(p.value).map((x) => { const n = next(x.replace(/^#/, "")); return n === null ? x : (x.startsWith("#") ? "#" : "") + n; });
      return { ...p, value: Array.isArray(p.value) ? uniq(vals) : uniq(vals).join(", ") };
    }));
  }
  const [, body] = splitFrontMatter(out);
  const start = out.length - body.length;
  // The same length as the text, with code blanked out.
  const plain = stripCode(blankComments(body));
  let text = "", at = 0;
  for (const m of plain.matchAll(/(^|\s)#([\p{L}\p{N}\p{M}_/-]+)/gu)) {
    const n = next(m[2]);
    if (n === null) continue;
    const a = m.index! + m[1].length + 1;
    text += body.slice(at, a) + n;
    at = a + m[2].length;
  }
  return out.slice(0, start) + text + body.slice(at);
}

/** Rename a property. A note that has both names keeps one property with the values of both when they are lists; otherwise it is left as it is. */
export function renamePropIn(src: string, from: string, to: string): string {
  const props = parseProps(src);
  const i = props.findIndex((p) => p.key === from);
  if (i < 0 || from === to) return src;
  const j = props.findIndex((p) => p.key === to);
  if (j < 0) return withProps(src, props.map((p, k) => (k === i ? { ...p, key: to } : p)));
  const a = props[j], b = props[i];
  if (a.complex || b.complex) return src;
  if (!Array.isArray(a.value) && !Array.isArray(b.value) && a.value && b.value && a.value !== b.value) return src;
  const value = Array.isArray(a.value) || Array.isArray(b.value) ? uniq([...list(a.value), ...list(b.value)]) : a.value || b.value;
  return withProps(src, props.filter((_, k) => k !== i).map((p) => (p === a ? { ...a, value } : p)));
}

const PLURAL: Record<string, string> = { tag: "tags", alias: "aliases", cssclass: "cssclasses" };
/** `tag`, `alias` and `cssclass` become `tags`, `aliases` and `cssclasses`, written as lists. */
export function modernProps(src: string): string {
  let out = src;
  for (const p of parseProps(src)) {
    const to = PLURAL[p.key.toLowerCase()];
    if (!to || p.complex) continue;
    out = renamePropIn(out, p.key, to);
  }
  const props = parseProps(out);
  const plural = Object.values(PLURAL);
  if (out === src || !props.some((p) => plural.includes(p.key) && !Array.isArray(p.value))) return out;
  return withProps(out, props.map((p) => (plural.includes(p.key) && !p.complex && !Array.isArray(p.value) ? { ...p, value: list(p.value) } : p)));
}

/** CSS classes a note asks for in `cssclasses` (or the older `cssclass`). */
export function cssClassesOf(src: string): string[] {
  if (!/^cssclass(es)?\s*:/im.test(splitFrontMatter(src)[0])) return [];
  return parseProps(src).filter((p) => /^cssclass(es)?$/i.test(p.key) && !p.complex).flatMap((p) => list(p.value)).flatMap((x) => x.split(/\s+/)).filter((x) => /^-?[\p{L}_][\p{L}\p{N}_-]*$/u.test(x));
}
