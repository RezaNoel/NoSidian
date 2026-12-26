// Bases as files: making a new one and putting one in a note. Kept apart from
// the view, so the menus and commands do not load it.
import { backend } from "../backend";
import { insertBlockAtCursor } from "../components/Editor";
import { tPlain } from "../i18n";
import { isModuleOn } from "./modules";
import { settings } from "./settings";
import { toast } from "./ui";
import { activePath, freeName, openNote, refresh, tree } from "./vault";

export const basesOn = () => isModuleOn("bases", settings);

/** What a new base holds: one table of every file, as in Obsidian. */
export const newBaseText = () => `views:\n  - type: table\n    name: ${JSON.stringify(tPlain("base-view-table"))}\n    order:\n      - file.name\n`;

/** Create "Untitled base", "Untitled base 2"... in `folder` and open it. */
export async function newBaseFile(folder = "", text = "", name = "", open = true): Promise<string | null> {
  const path = `${folder ? `${folder}/` : ""}${freeName(folder || undefined, name || tPlain("base-new-name"), ".base")}.base`;
  try {
    if (folder && !tree.folders.includes(folder)) await backend.createFolder(folder).catch(() => undefined);
    await backend.createNote(path, text || newBaseText());
    await refresh();
    if (open) openNote(path);
    return path;
  } catch (e) {
    toast(String((e as { detail?: string })?.detail ?? e), true);
    return null;
  }
}

/** Make a base next to the open note and embed it at the cursor. */
export async function insertNewBase(): Promise<void> {
  const note = activePath();
  if (!note) return;
  const path = await newBaseFile(note.includes("/") ? note.slice(0, note.lastIndexOf("/")) : "", "", "", false);
  if (path) insertBlockAtCursor(`![[${path.split("/").pop()}]]`);
}
