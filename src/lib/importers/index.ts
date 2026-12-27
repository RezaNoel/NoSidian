// The apps notes can come from.
import { importEvernote, importKeep, importRoam } from "./apps";
import { importCsv } from "./csv";
import { importLogseq } from "./logseq";
import { importNotion, importPages } from "./pages";
import { unzip, type Imported, type Importer, type InFile } from "./shared";

export { nameOf } from "./shared";
export type { Imported, InFile } from "./shared";
export interface Source {
  id: "notion" | "evernote" | "onenote" | "apple" | "keep" | "roam" | "logseq" | "csv" | "pages";
  /** Product names stay as they are in every language. */
  name?: string;
  accept: string;
  run: Importer;
}

export const SOURCES: Source[] = [
  { id: "notion", name: "Notion", accept: ".zip,.md,.html,.csv", run: importNotion },
  { id: "evernote", name: "Evernote", accept: ".enex,.zip", run: importEvernote },
  { id: "onenote", name: "OneNote", accept: ".docx,.mht,.mhtml,.html,.htm,.zip", run: importPages },
  { id: "apple", name: "Apple Notes", accept: ".zip,.html,.htm,.md,.txt", run: importPages },
  { id: "keep", name: "Google Keep", accept: ".zip,.json", run: importKeep },
  { id: "roam", name: "Roam Research", accept: ".zip,.json", run: importRoam },
  { id: "logseq", name: "Logseq", accept: ".zip", run: importLogseq },
  { id: "csv", accept: ".csv,.tsv", run: importCsv },
  { id: "pages", accept: ".zip,.md,.markdown,.txt,.html,.htm,.docx,.mht,.textpack", run: importPages },
];

/** Read the picked files, opening zips, and turn them into notes. */
export async function runImport(source: Source, picked: InFile[]): Promise<Imported> {
  const files: InFile[] = [], broken: string[] = [];
  for (const f of picked) {
    if (!/\.(zip|textpack)$/i.test(f.path)) { files.push(f); continue; }
    try { files.push(...await unzip(f.bytes)); } catch { broken.push(f.path); }
  }
  const out = await source.run(files);
  return { ...out, skipped: [...broken, ...out.skipped] };
}
