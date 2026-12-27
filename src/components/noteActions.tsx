// What can be done with a note or file from a menu or a command: copy, move,
// delete, copy its path, show it elsewhere.
import { Dynamic } from "solid-js/web";
import { AppWindow, Copy, CopyPlus, ExternalLink, Folder, FolderInput, FolderSearch, Link2, ListTree, PanelRight, Pencil, SplitSquareHorizontal, SplitSquareVertical, Trash2, Waypoints } from "lucide-solid";
import { pluginMenu } from "../obsidian/hooks";
import { t, tPlain } from "../i18n";
import { backend } from "../backend";
import { setProp } from "../lib/frontmatter";
import { linkTo } from "../state/linkText";
import { noteTitle } from "../lib/markdown";
import { inTauri } from "../state/backend";
import { splitPane } from "../state/panes";
import { roleOfFolder } from "../state/pkm";
import { pref } from "../state/prefs";
import { keepInSidebar } from "../state/sidePanels";
import { askConfirm, isMobile, setTitleEdit, toast } from "../state/ui";
import { canMoveInto, contents, createNote, moveEntry, trashEntry, tree, vault } from "../state/vault";
import { noteUri } from "../lib/appUri";
import { canPopOut, openInWindow } from "../state/windows";
import { pathLabel, openMenu, type MenuItem } from "./ContextMenu";
import { entryStyle } from "./EntryStyle";
import { canOpenExternally, openInDefaultApp } from "./FileView";
import { roleIcon } from "./pkmIcons";

type Point = MouseEvent | { clientX: number; clientY: number };
const nameOf = (path: string) => path.split("/").pop()!;
const middle = (): Point => ({ clientX: Math.max(8, innerWidth / 2 - 150), clientY: Math.round(innerHeight * 0.2) });

/** A copy next to the original ("Name copy"). A copy of a note on the personal site is not on the site: add it there by hand. */
export async function duplicateEntry(path: string): Promise<void> {
  const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : undefined;
  const text = contents[path] ?? await backend.read(path);
  if (/\.canvas$/i.test(path)) {
    const { createCanvasFile } = await import("./canvas/CanvasView");
    await createCanvasFile(`${noteTitle(path)} ${tPlain("menu-copy-suffix")}`, folder ?? "", text, true);
    return;
  }
  if (/\.base$/i.test(path)) {
    const { newBaseFile } = await import("../state/baseFiles");
    await newBaseFile(folder ?? "", text, `${noteTitle(path)} ${tPlain("menu-copy-suffix")}`);
    return;
  }
  const body = /^---/.test(text) && /^publish\s*:/m.test(text) ? setProp(text, "publish", undefined) : text;
  await createNote(`${noteTitle(path)} ${tPlain("menu-copy-suffix")}`, folder, body, true, true);
}

export async function confirmTrash(paths: string[]): Promise<void> {
  if (!paths.length) return;
  const to = pref("deleteTo");
  const ask = paths.length === 1
    ? t(to === "vault" ? "confirm-delete-body" : `confirm-delete-body-${to}`, { name: nameOf(paths[0]) })
    : t(to === "permanent" ? "confirm-delete-many-permanent" : "confirm-delete-many", { count: paths.length });
  if (!pref("confirmDelete") || await askConfirm(t("confirm-delete-title"), ask, t("action-delete"), true, paths.length > 1 ? paths.slice(0, 12).map(nameOf) : undefined)) for (const p of paths) await trashEntry(p);
}

/** Without the entries that lie in a folder that is in the list too. */
export const topmost = (paths: string[]): string[] => paths.filter((p) => !paths.some((q) => q !== p && p.startsWith(`${q}/`)));

/** Folder list to move into: small rows, a search field on top, the root first. */
export function moveMenu(paths: string[], at: Point = middle(), done?: (folder: string) => void): void {
  openMenu(at, ["", ...[...tree.folders].sort((a, b) => a.localeCompare(b))].filter((f) => paths.some((p) => canMoveInto(p, f)) && paths.every((p) => f !== p && !f.startsWith(`${p}/`))).map((f) => {
    const role = f ? roleOfFolder(f) : null;
    return {
      ...(f ? pathLabel(f) : { label: `/ ${t("files-root")}` }),
      icon: role ? <Dynamic component={roleIcon(role)} /> : <Folder style={{ color: entryStyle(f)?.color }} />,
      run: () => { void (async () => { for (const p of paths) await moveEntry(p, f); done?.(f); })(); },
    };
  }), { search: true, compact: true });
}

export const copyText = (text: string): void => void navigator.clipboard?.writeText(text).then(() => toast(t("copied")), () => toast(t("menu-failed")));
/** The address that opens the note from anywhere on this computer. */
export const copyAppLink = (path: string): void => copyText(noteUri(vault()?.meta.name ?? "", path));
export const copyFullPath = (path: string): void => void backend.absPath(path).then(copyText);

/** Where else a note can be shown. */
export function openElsewhere(path: string): MenuItem[] {
  if (isMobile()) return [];
  return [
    { label: t("pane-split-right"), icon: <SplitSquareHorizontal />, run: () => splitPane("right", path) },
    { label: t("pane-split-down"), icon: <SplitSquareVertical />, run: () => splitPane("bottom", path) },
    ...(canPopOut() ? [{ label: t("pane-window"), icon: <AppWindow />, run: () => void openInWindow(path) }] : []),
    { label: t("panel-keep-note"), icon: <PanelRight class="flip-rtl" />, run: () => keepInSidebar(path) },
  ];
}

/** The note menu's file part. */
export function fileItems(path: string, at?: Point): MenuItem[] {
  const note = /\.md$/i.test(path);
  return [
    { label: t("action-rename"), icon: <Pencil />, sep: true, run: () => setTitleEdit(path) },
    { label: t("action-move-to"), icon: <FolderInput />, run: () => queueMicrotask(() => moveMenu([path], at)) },
    ...(note ? [{ label: t("menu-duplicate"), icon: <CopyPlus />, run: () => void duplicateEntry(path) }] : []),
    { label: t("menu-copy-link"), icon: <Link2 />, run: () => copyText(linkTo(path, "")) },
    { label: t("tab-copy-path"), icon: <Copy />, run: () => copyText(path) },
    ...(canOpenExternally() ? [{ label: t("file-open-default"), icon: <ExternalLink />, run: () => void openInDefaultApp(path) }] : []),
    ...(inTauri() && !isMobile() ? [{ label: t("menu-reveal-os"), icon: <FolderSearch />, run: () => void backend.revealInOs(path).catch(() => toast(t("menu-failed"))) }] : []),
    ...pluginMenu("file", [path]).map((x, i) => (i ? x : { ...x, sep: true })),
    { label: t("action-delete"), icon: <Trash2 />, danger: true, sep: true, run: () => void confirmTrash([path]) },
  ];
}

/** Panes that follow the note in use. */
export const linkedItems = (): MenuItem[] => (isMobile() ? [] : [
  { label: t("view-linked-outline"), icon: <ListTree />, run: () => splitPane("right", "app:linked-outline") },
  { label: t("view-linked-links"), icon: <Link2 />, run: () => splitPane("right", "app:linked-links") },
  { label: t("view-linked-graph"), icon: <Waypoints />, run: () => splitPane("right", "app:linked-graph") },
]);
