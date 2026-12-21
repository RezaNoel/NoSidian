// Release notes (docs/releases/vX.Y.Z.md) read for the "What's new" panel that
// opens after an update. Each file has a Persian part ("## نسخهٔ ...") and an
// English part ("## Version ..."); each part has an intro paragraph and
// "###" sections of "- " items. Sections about fixes go on the fixes page,
// every other section on the new page.

export interface NotesPart {
  /** Paragraphs before the first section. */
  intro: string[];
  /** Items from sections that are not about fixes ("New", "Improved", a patch list...). */
  added: string[];
  fixed: string[];
}

export interface VersionNotes extends NotesPart { version: string }

const FIX_HEADING = /fix|رفع|باگ|bug/i;
const PERSIAN = /[\u0600-\u06FF]/;

function parsePart(lines: string[]): NotesPart {
  const out: NotesPart = { intro: [], added: [], fixed: [] };
  let list: string[] | null = null;
  let para: string[] = [];
  let last: { list: string[]; i: number } | null = null;
  const flushPara = () => {
    if (para.length) out.intro.push(para.join(" "));
    para = [];
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const h = /^###\s+(.*)$/.exec(line);
    if (h) {
      flushPara();
      list = FIX_HEADING.test(h[1]) ? out.fixed : out.added;
      last = null;
      continue;
    }
    const item = /^\s*[-*]\s+(.*)$/.exec(line);
    if (item) {
      flushPara();
      const target = list ?? out.added;
      target.push(item[1].trim());
      last = { list: target, i: target.length - 1 };
      continue;
    }
    if (!line.trim()) { flushPara(); last = null; continue; }
    // A wrapped item line continues the item above it; otherwise it is intro text.
    if (last && /^\s+/.test(raw)) { last.list[last.i] += " " + line.trim(); continue; }
    if (!list) para.push(line.trim());
  }
  flushPara();
  return out;
}

/** Splits one release notes file into its Persian and English parts. */
export function parseReleaseNotes(src: string): { fa: NotesPart | null; en: NotesPart | null } {
  const parts: { head: string; lines: string[] }[] = [];
  for (const line of src.replace(/\r\n?/g, "\n").split("\n")) {
    const h = /^##\s+(.*)$/.exec(line);
    if (h && !line.startsWith("###")) parts.push({ head: h[1], lines: [] });
    else if (parts.length) parts[parts.length - 1].lines.push(line);
  }
  let fa: NotesPart | null = null, en: NotesPart | null = null;
  for (const p of parts) {
    const parsed = parsePart(p.lines);
    if (PERSIAN.test(p.head)) fa ??= parsed;
    else en ??= parsed;
  }
  return { fa, en };
}

/** The part for the app language: Persian for "fa", English for everything else (falls back to the other). */
export function notesFor(src: string, lang: string): NotesPart | null {
  const { fa, en } = parseReleaseNotes(src);
  return lang === "fa" ? fa ?? en : en ?? fa;
}

/** Compares "1.4.10" and "1.4.9" as versions; a leading "v" is ignored. */
export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/, "").split(/[.-]/).map((x) => Number(x) || 0);
  const pb = b.replace(/^v/, "").split(/[.-]/).map((x) => Number(x) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/**
 * The versions to show after an update: newer than the last one seen, up to and
 * including the installed one, newest first, at most `max` of them. With no
 * last-seen version only the installed one is shown.
 */
export function versionsToShow(available: string[], installed: string, lastSeen: string, max = 3): string[] {
  if (!available.some((v) => compareVersions(v, installed) === 0)) return [];
  if (!lastSeen) return [installed];
  return available
    .filter((v) => compareVersions(v, lastSeen) > 0 && compareVersions(v, installed) <= 0)
    .sort((a, b) => compareVersions(b, a))
    .slice(0, max);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Inline Markdown of one item (`code`, **bold**, *em*) as safe HTML. */
export function inlineHtml(text: string): string {
  return text
    .split(/(`[^`]+`)/)
    .map((chunk) => chunk.startsWith("`") && chunk.endsWith("`") && chunk.length > 1
      ? `<code dir="ltr">${esc(chunk.slice(1, -1))}</code>`
      : esc(chunk)
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
        .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>'))
    .join("");
}
