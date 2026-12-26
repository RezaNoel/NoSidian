// Note-taking systems. Each one gives folders a role (PARA: projects, areas,
// resources, archive; GTD: inbox, next actions...). People can point any
// role at any folder, and the file explorer offers "Send to" with the roles
// of the chosen system, so a finished project goes to the archive in two
// clicks. Zettelkasten also has time-based idea notes and finds notes that
// are not linked to anything yet.
import { createEffect, createRoot, on } from "solid-js";
import { backend } from "../backend";
import { wikilinks } from "../lib/markdown";
import { lastNote } from "./panes";
import { pref, setPref } from "./prefs";
import { contents, createNote, markdownPaths, moveEntry, refresh, tree, vault } from "./vault";

export type PkmMethod = "none" | "para" | "zettel" | "gtd" | "ace";
export const PKM_METHODS: PkmMethod[] = ["none", "para", "gtd", "ace", "zettel"];

/** A role a folder plays in a note system, with the folder it gets by default. */
export interface PkmRole { id: string; folder: string }

export const PARA = ["1 Projects", "2 Areas", "3 Resources", "4 Archive"] as const;
export type ParaFolder = (typeof PARA)[number];

export const zettelFolder = () => pref("zettelFolder").trim().replace(/^\/+|\/+$/g, "") || "Zettelkasten";
/** Zettelkasten subfolders: quick ideas, notes on sources, and finished idea notes. */
export const ZETTEL_PARTS = ["Fleeting", "Literature", "Permanent"] as const;

/** The roles of a note system, in the order they are offered. */
export function systemRoles(m: PkmMethod = pref("pkmMethod") as PkmMethod): PkmRole[] {
  switch (m) {
    case "para": return [{ id: "projects", folder: PARA[0] }, { id: "areas", folder: PARA[1] }, { id: "resources", folder: PARA[2] }, { id: "archive", folder: PARA[3] }];
    case "gtd": return [
      { id: "inbox", folder: "0 Inbox" }, { id: "next", folder: "1 Next actions" }, { id: "waiting", folder: "2 Waiting for" },
      { id: "someday", folder: "3 Someday" }, { id: "reference", folder: "4 Reference" }, { id: "archive", folder: "5 Archive" },
    ];
    case "ace": return [
      { id: "inbox", folder: "+ Inbox" }, { id: "atlas", folder: "Atlas" }, { id: "calendar", folder: "Calendar" },
      { id: "efforts", folder: "Efforts" }, { id: "archive", folder: "Archive" },
    ];
    case "zettel": { const z = zettelFolder(); return ZETTEL_PARTS.map((p) => ({ id: p.toLowerCase(), folder: `${z}/${p}` })); }
    default: return [];
  }
}

/** Folders people picked for roles, keyed "method.role". */
function roleMap(): Record<string, string> {
  try { const v = JSON.parse(pref("pkmRoles") || "{}"); return v && typeof v === "object" ? v as Record<string, string> : {}; } catch { return {}; }
}
/** The folder that plays `role` in the current (or given) system. */
export function roleFolder(role: string, m: PkmMethod = pref("pkmMethod") as PkmMethod): string {
  const own = roleMap()[`${m}.${role}`];
  return own?.trim() || systemRoles(m).find((r) => r.id === role)?.folder || "";
}
/** Point a role at another folder (empty = back to the default). */
export function setRoleFolder(role: string, folder: string, m: PkmMethod = pref("pkmMethod") as PkmMethod): void {
  const map = roleMap();
  const def = systemRoles(m).find((r) => r.id === role)?.folder;
  if (!folder || folder === def) delete map[`${m}.${role}`]; else map[`${m}.${role}`] = folder;
  // One folder plays one role: take it off any other role of this system.
  for (const r of systemRoles(m)) if (r.id !== role && map[`${m}.${r.id}`] === folder) delete map[`${m}.${r.id}`];
  setPref("pkmRoles", JSON.stringify(map));
}
/** Roles of the current system with the folders they use now. */
export const activeRoles = (): PkmRole[] => systemRoles().map((r) => ({ id: r.id, folder: roleFolder(r.id) }));
/** The role a folder plays in the current system, if any. */
export const roleOfFolder = (folder: string): string | null => activeRoles().find((r) => r.folder.toLowerCase() === folder.toLowerCase())?.id ?? null;
/** The role whose folder holds `path`, if any. */
export const roleOfPath = (path: string): string | null => activeRoles().find((r) => path.toLowerCase().startsWith(`${r.folder.toLowerCase()}/`))?.id ?? null;

/** Move a note or folder into a role's folder, creating that folder when needed. */
export async function sendToRole(path: string, role: string): Promise<void> {
  const folder = roleFolder(role);
  if (!folder) return;
  if (!tree.folders.includes(folder)) { await backend.createFolder(folder).catch(() => undefined); await refresh(); }
  await moveEntry(path, folder);
}

/** Create the folders of the current system that are missing. */
export async function setupSystem(): Promise<void> {
  const need = activeRoles().map((r) => r.folder);
  const all = new Set<string>();
  for (const f of need) { const parts = f.split("/"); parts.forEach((_, i) => all.add(parts.slice(0, i + 1).join("/"))); }
  for (const f of all) if (!tree.folders.includes(f)) await backend.createFolder(f).catch(() => undefined);
  await refresh();
}

/** PARA folders as they are set now (a role can point at another folder). */
export const paraFolders = () => systemRoles("para").map((r) => roleFolder(r.id, "para"));

/** The PARA folder a path lives in, if any. */
export const paraOf = (path: string): string | null => paraFolders().find((f) => path.toLowerCase().startsWith(`${f.toLowerCase()}/`)) ?? null;

export const paraReady = () => paraFolders().every((f) => tree.folders.includes(f));

/** Create the four PARA folders that are missing. */
export async function setupPara(): Promise<void> {
  for (const f of paraFolders()) if (!tree.folders.includes(f)) await backend.createFolder(f).catch(() => undefined);
  await refresh();
}

export const notesIn = (folder: string) => markdownPaths().filter((p) => p.toLowerCase().startsWith(`${folder.toLowerCase()}/`));

export async function moveToPara(path: string, folder: string): Promise<void> {
  if (!tree.folders.includes(folder)) await backend.createFolder(folder).catch(() => undefined);
  await moveEntry(path, folder);
}

/** Create the Zettelkasten folder and its subfolders that are missing. */
export async function setupZettel(): Promise<void> {
  const root = zettelFolder();
  for (const f of [root, ...ZETTEL_PARTS.map((p) => `${root}/${p}`)]) if (!tree.folders.includes(f)) await backend.createFolder(f).catch(() => undefined);
  await refresh();
}

/** Where new notes go for the chosen note system ("" = vault root). */
export function autoNoteFolder(): string {
  const m = pref("pkmMethod") as PkmMethod;
  if (m === "zettel") return roleFolder("fleeting");
  if (m === "para") return roleFolder("projects");
  if (m === "gtd" || m === "ace") return roleFolder("inbox");
  return "";
}

/** Folder for a new note: the one chosen in settings, else the note system's own. */
export function newNoteFolder(): string | undefined {
  if (pref("newNoteFolder") === ".") {
    const open = lastNote();
    return open?.includes("/") ? open.slice(0, open.lastIndexOf("/")) : undefined;
  }
  return pref("newNoteFolder").trim() || autoNoteFolder() || undefined;
}

/** Time-based id like 202611271430. */
export function zettelId(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}`;
}

/** Create a new Zettelkasten note; links back to `from` when given. */
export async function newZettel(title: string, from?: string, open = true): Promise<string | null> {
  const id = zettelId();
  const clean = title.trim().replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim();
  const name = clean ? `${id} ${clean}` : id;
  const back = from ? `\n\n## Links\n\n- [[${from.replace(/\.md$/i, "")}]]\n` : "\n\n## Links\n\n";
  const body = `---\nid: "${id}"\ntype: zettel\ntags: [zettel]\n---\n\n# ${clean || id}\n\n${back}`;
  const folder = roleFolder("permanent", "zettel");
  if (!tree.folders.includes(folder)) await setupZettel();
  return createNote(name, folder, body, open);
}

/** Notes in the Zettelkasten folder with no links in or out. */
export function orphanZettels(): string[] {
  const zs = notesIn(zettelFolder());
  const linked = new Set<string>();
  const names = (p: string) => [p.replace(/\.md$/i, "").toLowerCase(), p.split("/").pop()!.replace(/\.md$/i, "").toLowerCase()];
  for (const p of markdownPaths()) {
    const links = wikilinks(contents[p] ?? "").map((x) => x.toLowerCase());
    if (links.length && zs.includes(p)) linked.add(p);
    for (const z of zs) if (z !== p && names(z).some((n) => links.includes(n))) linked.add(z);
  }
  return zs.filter((z) => !linked.has(z));
}

// With Zettelkasten chosen, make sure its folders exist in every vault that opens.
createRoot(() => {
  createEffect(on(() => [vault()?.root, pref("pkmMethod"), tree.notes.length > 0] as const, ([root, m, ready]) => {
    if (!root || !ready) return;
    const z = zettelFolder();
    if (m === "zettel" && ![z, ...ZETTEL_PARTS.map((p) => `${z}/${p}`)].every((f) => tree.folders.includes(f))) void setupZettel();
    if (m === "para" && !paraReady()) void setupPara();
    if ((m === "gtd" || m === "ace") && !activeRoles().every((r) => tree.folders.includes(r.folder))) void setupSystem();
  }));
});
