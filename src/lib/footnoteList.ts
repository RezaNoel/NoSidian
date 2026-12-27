// The footnotes of a note, for the footnotes panel.
import { stripCode } from "./noteParts";

export interface FootnoteRow {
  id: string;
  /** What the footnote says ("" when it is used but not written). */
  text: string;
  /** Lines where it is used. */
  uses: number[];
  /** Line of its text, or -1. */
  line: number;
}

export function footnotesOf(src: string): FootnoteRow[] {
  const rows = new Map<string, FootnoteRow>();
  const row = (id: string) => { let r = rows.get(id.toLowerCase()); if (!r) rows.set(id.toLowerCase(), (r = { id, text: "", uses: [], line: -1 })); return r; };
  const lines = stripCode(src).split("\n");
  let inline = 0;
  lines.forEach((l, i) => {
    const def = /^ {0,3}\[\^([^\]\s]+)\]:\s?(.*)$/.exec(l);
    if (def) {
      const r = row(def[1]);
      if (r.line >= 0) return;
      const more: string[] = [];
      for (let j = i + 1; j < lines.length && /^(\s{2,}|\t)\S/.test(lines[j]); j++) more.push(lines[j].trim());
      r.line = i;
      r.text = [def[2], ...more].join(" ").trim();
    }
    for (const m of (def ? def[2] : l).matchAll(/\[\^([^\]\s]+)\]|\^\[((?:[^[\]]|\[[^\]]*\])+)\]/g)) {
      if (m[1]) { const r = row(m[1]); if (!r.uses.includes(i)) r.uses.push(i); }
      else { const r = row(`^${++inline}`); r.text = m[2]; r.line = i; r.uses.push(i); }
    }
  });
  return [...rows.values()].sort((a, b) => (a.uses[0] ?? a.line) - (b.uses[0] ?? b.line));
}
