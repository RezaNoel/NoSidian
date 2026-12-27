// Tables: one note per row, with a property per column.
import { folderOf, freePaths, inside, safeName, stemOf, textOf, withFront, type Importer } from "./shared";

/** Rows of a CSV or TSV file; quoted cells can hold separators and line breaks. */
export function parseCsv(text: string): string[][] {
  const head = text.slice(0, text.indexOf("\n") >>> 0);
  const sep = [",", ";", "\t"].map((s) => [s, head.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

export const importCsv: Importer = async (files) => {
  const free = freePaths();
  const notes = [], skipped: string[] = [];
  for (const f of files) {
    if (!/\.(csv|tsv)$/i.test(f.path)) { skipped.push(f.path); continue; }
    const [head, ...rows] = parseCsv(textOf(f));
    if (!head) { skipped.push(f.path); continue; }
    const keys = head.map((h, i) => h.replace(/[:\n#[\]{}"']/g, " ").replace(/\s+/g, " ").trim() || `column ${i + 1}`);
    const folder = inside(folderOf(f.path), safeName(stemOf(f.path)));
    for (const r of rows) {
      const props: Record<string, string> = {};
      let body = "";
      // The first column names the note; long text belongs in the note itself.
      r.forEach((v, i) => { if (!keys[i]) return; if (v.includes("\n")) body += `## ${keys[i]}\n\n${v.trim()}\n\n`; else props[keys[i]] = v.trim(); });
      notes.push({ path: free(`${folder}/${safeName(r[0].split("\n")[0])}.md`), text: withFront(props, body) });
    }
  }
  return { notes, files: [], skipped };
};
