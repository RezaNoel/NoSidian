// Bases on the command line: the same results a base shows in its tab.
import { createRoot } from "solid-js";
import { createCtl, type Ctl } from "../components/bases/ctl";
import { parseBase } from "../core/bases/doc";
import { cellValue, toCsv, toMarkdown } from "../core/bases/query";
import { text, type Value } from "../core/bases/values";
import { fileInfo } from "./bases";
import { loadAllNotes } from "./corpus";

export const viewsOf = (src: string): string[][] => read(src).views.map((v) => [v.name, v.type]);

function read(src: string) {
  const { base, error } = parseBase(src);
  if (error) throw new Error(`The text of this base has a mistake: ${error}`);
  return base;
}

let seq = 0;
async function withBase<T>(path: string, src: string, view: string | undefined, fn: (c: Ctl) => T | Promise<T>): Promise<T> {
  if (view !== undefined && !read(src).views.some((v) => v.name.toLowerCase() === view.toLowerCase())) throw new Error(`View not found: ${view}`);
  read(src);
  await loadAllNotes();
  return createRoot(async (dispose) => {
    // A key of its own, so a search or view chosen in an open tab does not change the answer.
    try { return await fn(createCtl({ key: `cli:${++seq}`, source: () => src, self: () => fileInfo(path), view })); } finally { dispose(); }
  });
}

const plain = (v: Value): unknown => (v === null || typeof v === "number" || typeof v === "boolean" ? v : Array.isArray(v) ? v.map(plain) : text(v));
const FORMATS = ["json", "csv", "tsv", "md", "paths"];

export function queryBase(path: string, src: string, view?: string, format = "json"): Promise<{ count: number; text: string }> {
  if (!FORMATS.includes(format)) throw new Error(`format is one of: ${FORMATS.join(", ")}`);
  return withBase(path, src, view, (c) => {
    const { rows, error } = c.result(), cols = c.cols().map((id) => ({ id, name: c.name(id) }));
    if (error) throw new Error(`A filter could not be read: ${error.src}`);
    const out = format === "paths" ? rows.map((r) => r.file.path).join("\n")
      : format === "csv" ? toCsv(cols, rows)
      : format === "md" ? toMarkdown(cols, rows)
      : format === "tsv" ? [cols.map((x) => x.name), ...rows.map((r) => cols.map((x) => text(cellValue(r, x.id))))].map((r) => r.map((s) => s.replace(/[\t\r\n]+/g, " ")).join("\t")).join("\n")
      : JSON.stringify(rows.map((r) => ({ path: r.file.path, ...Object.fromEntries(cols.map((x) => [x.name, plain(cellValue(r, x.id))])) })), null, 2);
    return { count: rows.length, text: out };
  });
}

/** A new note with the folder, tags and values the base asks for. */
export const newInBase = (path: string, src: string, view?: string, name?: string, body?: string): Promise<string | null> =>
  withBase(path, src, view, (c) => c.newNote(undefined, { name, body, open: false }));
