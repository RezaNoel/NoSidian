// The words of a command line: `append file=Note content="Two words" inline`.

/** Split a typed line the way a shell does, with quotes and backslashes before quotes. */
export function splitLine(line: string): string[] {
  const out: string[] = [];
  let word = "", open = "", any = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === "\\" && /["'\\ ]/.test(line[i + 1] ?? "") && open !== "'") { word += line[++i]; any = true; }
    else if (open) { if (c === open) open = ""; else word += c; }
    else if (c === '"' || c === "'") { open = c; any = true; }
    else if (/\s/.test(c)) { if (word || any) out.push(word); word = ""; any = false; }
    else word += c;
  }
  if (word || any) out.push(word);
  return out;
}

export interface Line { cmd: string; vault?: string; params: Record<string, string>; flags: Set<string>; words: string[] }

/** `\n` and `\t` stand for a new line and a tab; `\\` for a backslash. */
const plain = (s: string) => s.replace(/\\([nt\\])/g, (_, c: string) => (c === "n" ? "\n" : c === "t" ? "\t" : "\\"));
/** Places and patterns keep their backslashes. */
const TEXT = new Set(["content", "value", "query", "title"]);

export function readLine(args: string[]): Line {
  const line: Line = { cmd: "", params: {}, flags: new Set(), words: [] };
  for (const a of args) {
    const m = /^([a-z][\w-]*)=([\s\S]*)$/i.exec(a);
    if (m && !line.cmd && m[1] === "vault") line.vault = m[2];
    else if (!line.cmd) line.cmd = a.replace(/^--?/, "").toLowerCase();
    else if (m) line.params[m[1]] = TEXT.has(m[1]) ? plain(m[2]) : m[2];
    else { line.words.push(a); line.flags.add(a.replace(/^--/, "").toLowerCase()); }
  }
  return line;
}

/** What a command takes: "file= content=! inline", where = is a value and ! means it is needed. */
export function checkLine(line: Line, use: string): string | null {
  const takes = use.split(/\s+/).filter(Boolean);
  const names = takes.filter((x) => x.includes("=")).map((x) => x.slice(0, x.indexOf("="))), flags = takes.filter((x) => !x.includes("="));
  if (use !== "*") {
    for (const k of Object.keys(line.params)) if (!names.includes(k)) return `Unknown parameter: ${k}`;
    for (const k of line.flags) if (!flags.includes(k)) return names.includes(k) ? `${k} needs a value: ${k}=<${k}>` : `Unknown flag: ${k}`;
  }
  for (const x of takes) if (x.endsWith("=!") && !(x.slice(0, -2) in line.params)) return `Missing parameter: ${x.slice(0, -2)}=<${x.slice(0, -2)}>`;
  return null;
}

type Cell = string | number | boolean | null | undefined;
/** Rows as text: tab-separated without a header, CSV with one, or JSON. */
export function table(cols: string[], rows: Cell[][], format = "tsv"): string {
  if (format === "json") return JSON.stringify(rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i] ?? null]))), null, 2);
  const text = (v: Cell) => String(v ?? "");
  if (format === "csv") { const q = (v: Cell) => (/[",\n]/.test(text(v)) ? `"${text(v).replace(/"/g, '""')}"` : text(v)); return [cols, ...rows].map((r) => r.map(q).join(",")).join("\n"); }
  return rows.map((r) => r.map((v) => text(v).replace(/[\t\n]/g, " ")).join("\t")).join("\n");
}
