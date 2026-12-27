// Image options written in the note itself, so they survive any editor:
// `![[pic.png|center|300]]`, `![[pic.png|right|40%]]`, `![caption|left|250x120](pic.png)`.
// Each part after the target is a size, an alignment or caption text, in any
// order; the size is written last so Obsidian still reads it.

import { blankComments } from "./noteParts";

export type ImgAlign = "left" | "center" | "right";
export interface ImgSpec {
  /** Pixels ("300"), or a percentage of the text column ("40%"). */
  width?: string;
  height?: string;
  align?: ImgAlign;
  /** The parts that are neither a size nor an alignment (alt text or caption). */
  text: string[];
}

const ALIGN: Record<string, ImgAlign> = { left: "left", center: "center", centre: "center", middle: "center", right: "right" };
const SIZE = /^(\d{1,5}(?:\.\d+)?)(%|px)?(?:\s*x\s*(\d{1,5})(?:px)?)?$/i;

/** Read the parts after `|` (or the alt text of a Markdown image). */
export function parseImgSpec(spec: string): ImgSpec {
  const out: ImgSpec = { text: [] };
  for (const raw of spec.split("|")) {
    const part = raw.trim();
    if (!part) continue;
    const a = ALIGN[part.toLowerCase()];
    if (a && !out.align) { out.align = a; continue; }
    const m = SIZE.exec(part);
    if (m && !out.width) {
      out.width = m[2] === "%" ? `${Math.min(100, Number(m[1]))}%` : String(Math.round(Number(m[1])));
      if (m[3] && m[2] !== "%") out.height = m[3];
      continue;
    }
    out.text.push(part);
  }
  return out;
}

/** Write the options back in the order other apps expect: text, alignment, size. */
export function formatImgSpec(s: ImgSpec): string {
  const size = s.width ? (s.height && !s.width.endsWith("%") ? `${s.width}x${s.height}` : s.width) : "";
  return [...s.text, s.align ?? "", size].filter(Boolean).join("|");
}

/** CSS width for a spec ("300" → 300px, "40%" stays). */
export const cssWidth = (w?: string) => (!w ? "" : w.endsWith("%") ? w : `${w}px`);

/** Apply a spec's size and alignment to an element (the image, or the box around it). */
export function applyImgSpec(img: HTMLElement, box: HTMLElement, s: ImgSpec): void {
  if (s.width) {
    // A percentage is of the text column, so it goes on the box; the image fills it.
    if (s.width.endsWith("%") && box !== img) { box.style.width = s.width; img.style.width = "100%"; }
    else img.style.width = cssWidth(s.width);
  }
  if (s.height && !s.width?.endsWith("%")) { img.style.height = `${s.height}px`; img.style.objectFit = "cover"; }
  for (const a of ["left", "center", "right"]) box.classList.toggle(`img-align-${a}`, s.align === a);
}

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Change the n-th image with this target in a note: `![[target|...]]` or
 * `![alt](target)`. Returns the note unchanged when the image is not found.
 */
export function rewriteImage(text: string, target: string, change: (s: ImgSpec) => ImgSpec, nth = 0): string {
  const t = escRe(target);
  const enc = escRe(encodeURI(target));
  const rx = new RegExp(`!\\[\\[(${t})(?:\\|([^\\]\\n]*))?\\]\\]|!\\[([^\\]\\n]*)\\]\\((${t}|${enc}|<${t}>)(\\s+"[^"]*")?\\)`, "g");
  let i = 0;
  // Pictures inside a %%comment%% are not shown, so they do not count.
  const shown = blankComments(text);
  return text.replace(rx, (whole, wiki: string | undefined, wikiSpec: string | undefined, alt: string | undefined, src: string | undefined, title: string | undefined, at: number) => {
    if (shown[at] !== "!" || i++ !== nth) return whole;
    if (wiki !== undefined) {
      const spec = formatImgSpec(change(parseImgSpec(wikiSpec ?? "")));
      return `![[${wiki}${spec ? `|${spec}` : ""}]]`;
    }
    return `![${formatImgSpec(change(parseImgSpec(alt ?? "")))}](${src}${title ?? ""})`;
  });
}

// ---------- A note's picture (its cover property) ----------

const IMG = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i;
const COVER_KEYS = ["cover", "image", "thumbnail", "banner", "poster", "photo", "picture"];

/** The picture in a note's front matter (same rules as the Rust index): cover-like keys first, then any image value. */
export function coverOf(frontMatter: string): string | undefined {
  let first: string | undefined;
  let best: [number, string] | undefined;
  for (const line of frontMatter.split("\n")) {
    if (/^[\s\-#]/.test(line)) continue;
    const at = line.indexOf(":");
    if (at < 0) continue;
    let v = line.slice(at + 1).trim().replace(/^["']|["']$/g, "").trim();
    const wiki = /^\[\[([^\]]*)\]\]$/.exec(v);
    if (wiki) v = wiki[1].split("|")[0].trim();
    else { const md = /^!\[[^\]]*\]\(([^)]*)\)$/.exec(v); if (md) v = md[1].trim(); }
    if (!v || !IMG.test(v.toLowerCase().split(/[?#]/)[0])) continue;
    const rank = COVER_KEYS.indexOf(line.slice(0, at).trim().toLowerCase());
    if (rank >= 0) { if (!best || rank < best[0]) best = [rank, v]; }
    else first ??= v;
  }
  return best?.[1] ?? first;
}
