// Notes that came out of another app, written into a new folder of the vault.
import { backend } from "../backend";
import { nameOf, runImport, type Imported, type InFile, type Source } from "../lib/importers";
import { bytesTo64 } from "../lib/base64";
import { refresh, tree } from "./vault";

export interface ImportReport { folder: string; notes: number; files: number; skipped: string[] }

/** Links written from the top of the import, as links that hold inside `folder`. */
export function placeLinks(out: Imported, folder: string, others: string[]): Imported {
  const count = new Map<string, number>();
  const stem = (p: string) => p.replace(/\.md$/i, "");
  const all = [...out.notes, ...out.files].map((x) => x.path);
  for (const p of [...others, ...all]) { const k = nameOf(stem(p)).toLowerCase(); count.set(k, (count.get(k) ?? 0) + 1); }
  const to = new Map(all.map((p) => [stem(p).toLowerCase(), count.get(nameOf(stem(p)).toLowerCase()) === 1 ? nameOf(stem(p)) : `${folder}/${stem(p)}`]));
  const text = (s: string) => s.replace(/\[\[([^[\]|#]+)/g, (was, target: string) => { const x = to.get(target.toLowerCase()); return !x || x === target ? was : x === nameOf(target) || x.includes("/") ? `[[${x}` : was; });
  return { ...out, notes: out.notes.map((n) => ({ path: n.path, text: text(n.text) })) };
}

export async function importApp(source: Source, picked: InFile[], folderName: string, step: (done: number, total: number) => void): Promise<ImportReport> {
  const raw = await runImport(source, picked);
  const taken = new Set([...tree.folders, ...tree.files ?? []].map((x) => (typeof x === "string" ? x : x.path)));
  let folder = folderName;
  for (let i = 2; taken.has(folder); i++) folder = `${folderName} ${i}`;
  const out = placeLinks(raw, folder, tree.notes.map((n) => n.path));
  const total = out.notes.length + out.files.length, skipped = [...out.skipped];
  let done = 0, notes = 0, files = 0;
  const parent = (p: string) => p.slice(0, p.lastIndexOf("/"));
  for (const f of out.files) {
    const path = `${folder}/${f.path}`;
    try { await backend.fileAdd(parent(path), nameOf(path), bytesTo64(f.bytes)); files++; } catch { skipped.push(f.path); }
    step(++done, total);
  }
  const made = new Set<string>();
  for (const n of out.notes) {
    const path = `${folder}/${n.path}`;
    try {
      if (!made.has(parent(path))) { made.add(parent(path)); await backend.createFolder(parent(path)).catch(() => undefined); }
      await backend.createNote(path, n.text);
      notes++;
    } catch { skipped.push(n.path); }
    step(++done, total);
  }
  if (done) await refresh();
  return { folder, notes, files, skipped };
}
