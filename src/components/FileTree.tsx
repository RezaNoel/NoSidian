// Files explorer: toolbar (new note/folder, sort, reveal, collapse) and an
// ARIA tree with keyboard navigation and a context menu.
import { For, Show, createEffect, createMemo, createResource, createSignal, on, untrack } from "solid-js";
import {
  ArrowUpDown, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Crosshair, FilePlus, FileText, FileType,
  Combine, Table2, Copy, CopyPlus, FileStack, ExternalLink, Folder, FolderInput, FolderOpen, FolderPlus, FolderSearch, Link, Palette, Pencil, SlidersHorizontal, Star, Trash2, LayoutDashboard, Workflow, GitMerge, Search, SquareCheck, ArchiveRestore, X } from "lucide-solid";
import { inTauri } from "../state/backend";
import { locale, t, tPlain } from "../i18n";
import { buildTree, nodeId, nodesById, relativeTime, visibleNodes, type TreeNode } from "../lib/tree";
import { noteTitle } from "../lib/markdown";
import { blobUrl, resolveAttachment } from "../lib/attachments";
import { backend } from "../backend";
import { activePath, canMoveInto, indexRev, moveEntry, createFolder, createNote, openNote, renameEntry, toggleStar, tree } from "../state/vault";
import { profile, updateProfile } from "../state/workspace";
import { askText, isMobile, setDrawer, toast } from "../state/ui";
import type { NoteSummary, SortMode } from "../state/types";
import { MidName } from "./PathText";
import { openMenu, pathLabel, type MenuItem } from "./ContextMenu";
import { hasStar, toggleStarItem } from "../state/stars";
import { showPanel } from "../state/sidePanels";
import { confirmTrash, copyAppLink, duplicateEntry, moveMenu, openElsewhere, topmost } from "./noteActions";
import { openTrash } from "./TrashDialog";
import { siteMenuItems } from "./siteMenu";
import { askMerge, composerOn } from "../state/noteComposer";
import { basesOn, newBaseFile } from "../state/baseFiles";
import { Dynamic } from "solid-js/web";
import { themedIcon } from "./Christmas";
import { hoverRow, leaveRow } from "./HoverPreview";
import { ENTRY_ICONS, EntryStyleDialog, entryStyle, openEntryStyle } from "./EntryStyle";
import { pref } from "../state/prefs";
import { canOpenExternally, fileIconFor, openInDefaultApp } from "./FileView";
import { isAppView } from "../state/views";
import { copyDroppedFiles, hasOsFiles } from "../state/dropFiles";
import { activeRoles, newNoteFolder, roleOfFolder, roleOfPath, sendToRole, setRoleFolder, setupSystem } from "../state/pkm";
import { roleIcon } from "./pkmIcons";
import { groupConflicts, parseConflictPath } from "../core/merge";
import { openConflict } from "../state/conflicts";
import { folderTemplate, newFromTemplate, newNoteWithFolderTemplate, ownFolderTemplate, pickTemplate, setFolderTemplate, templateList, templatesFor } from "../state/templates";
import { openSettings } from "./settings/SettingsWindow";
import { canvasOn, mindmapOn, newCanvasFile, newMindmapFile } from "../state/boards";

/** Everything that can be made in a folder: note, note from a template, folder, canvas (also the drawing board), mind map. */
const newItems = (folder: string, e?: MouseEvent | { clientX: number; clientY: number }): MenuItem[] => [
  { label: t("action-new-note"), icon: <FilePlus />, run: () => void promptNewNote(folder || undefined) },
  ...(e ? [{ label: t("tpl-new-from"), icon: <FileStack />, run: () => queueMicrotask(() => templateMenu(e, folder)) }] : []),
  { label: t("action-new-folder"), icon: <FolderPlus />, run: () => void promptNewFolder(folder || undefined) },
  ...(canvasOn() ? [{ label: t("canvas-new"), icon: <LayoutDashboard />, run: () => void newCanvasFile(folder) }] : []),
  ...(basesOn() ? [{ label: t("base-new"), icon: <Table2 />, run: () => void newBaseFile(folder) }] : []),
  ...(mindmapOn() ? [{ label: t("mindmap-new"), icon: <Workflow />, run: () => void newMindmapFile(folder || undefined) }] : []),
];

type DisplayKey = "updated" | "last-opened" | "words" | "backlinks" | "tags" | "cover";
const DISPLAY: DisplayKey[] = ["updated", "last-opened", "words", "backlinks", "tags", "cover"];

/** A note's picture (its cover property) in place of the file icon. */
function CoverThumb(props: { cover: string; path: string }) {
  const [url] = createResource(() => [props.cover, props.path] as const, ([c, p]) => {
    if (/^https?:\/\//i.test(c)) return Promise.resolve(c);
    const file = resolveAttachment(c, p);
    return file ? blobUrl(file).catch(() => "") : Promise.resolve("");
  });
  return <Show when={url()} fallback={<FileText />}>{(u) => <img class="tree-thumb" src={u()} alt="" loading="lazy" draggable={false} />}</Show>;
}
/** Templates for a folder: the ones meant for it first, then the rest, then a way to manage them. */
function templateMenu(e: MouseEvent | { clientX: number; clientY: number }, folder: string): void {
  const { related, others } = templatesFor(folder);
  const def = folderTemplate(folder);
  const row = (p: string, sep = false): MenuItem => ({ label: noteTitle(p), icon: <FileText />, mark: p === def, sep, run: () => void newFromTemplate(p, folder) });
  openMenu(e, [
    ...related.map((p) => row(p)),
    ...(!related.length || others.length < 12 ? others.map((p, i) => row(p, i === 0 && related.length > 0)) : []),
    ...(related.length && others.length >= 12 ? [{ label: t("tpl-all"), icon: <FileStack />, sep: true, run: () => pickTemplate(folder) }] : []),
    ...(!templateList().length ? [{ label: t("tpl-none-yet"), icon: <FileStack />, disabled: true, run: () => undefined }] : []),
    { label: t("tpl-manage"), icon: <SlidersHorizontal />, sep: true, run: () => openSettings("templates") },
  ], { search: related.length + others.length > 7, compact: true });
}

/** Pick the note that "New note" fills in inside this folder: templates first, then any note. */
function defaultTemplateMenu(e: MouseEvent | { clientX: number; clientY: number }, folder: string): void {
  const own = ownFolderTemplate(folder);
  const inherited = !own ? folderTemplate(folder) : undefined;
  const tpls = templateList();
  const rest = tree.notes.filter((n) => n.kind === "markdown" && !tpls.includes(n.path)).map((n) => n.path).sort((a, b) => a.localeCompare(b));
  openMenu(e, [
    { label: inherited ? t("tpl-default-inherit", { name: noteTitle(inherited) }) : t("tpl-default-none"), icon: <FilePlus />, mark: !own, run: () => { setFolderTemplate(folder, ""); toast(t("tpl-default-cleared")); } },
    ...tpls.map((p, i) => ({ label: noteTitle(p), icon: <FileStack />, mark: p === own, sep: i === 0, run: () => { setFolderTemplate(folder, p); toast(t("tpl-default-set", { name: noteTitle(p) })); } })),
    ...rest.map((p, i) => ({ ...pathLabel(p), icon: <FileText />, mark: p === own, sep: i === 0, run: () => { setFolderTemplate(folder, p); toast(t("tpl-default-set", { name: noteTitle(p) })); } })),
  ], { search: true, compact: true });
}

const SORTS: SortMode[] = ["name-asc", "name-desc", "modified-new", "modified-old", "created-new", "created-old"];

async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); toast(t("menu-copied")); } catch { toast(t("menu-failed")); }
}

export async function promptNewNote(folder?: string) {
  // A folder with a default template makes its new notes from it.
  if (await newNoteWithFolderTemplate(folder ?? newNoteFolder() ?? "")) return;
  const name = await askText(t("prompt-note-name"), t("untitled-note"), t("action-create"));
  if (name) {
    // A taken name gets a number ("Untitled 2"), so there is never a new name to think of.
    await createNote(name, folder ?? newNoteFolder(), undefined, true, true);
    if (isMobile()) setDrawer("none");
  }
}
export async function promptNewFolder(parent?: string) {
  const name = await askText(t("prompt-folder-name"), tPlain("files-new-folder-name"), t("action-create"));
  if (name) await createFolder(name, parent);
}
async function promptRename(node: { path: string; name: string; kind: string }) {
  const current = node.kind === "markdown" ? noteTitle(node.path) : node.name;
  const name = await askText(t("action-rename"), current, t("action-rename"));
  if (name) await renameEntry(node.path, name);
}
/** Show a file or folder in the Files panel: open the panel, expand its folders and focus it. */
export function revealInFiles(path: string): void {
  updateProfile((p) => {
    const parts = path.split("/");
    const ancestors = parts.map((_, i) => parts.slice(0, i + 1).join("/"));
    p.collapsedFolders = p.collapsedFolders.filter((f) => !ancestors.includes(f));
  });
  showPanel("files");
  if (isMobile()) setDrawer("left");
  setTimeout(() => document.querySelector<HTMLElement>(`.tree [data-path="${CSS.escape(path)}"]`)?.focus(), 120);
}
if (typeof window !== "undefined") window.addEventListener("nosidian:reveal", (e) => { const d = (e as CustomEvent<string>).detail; if (d) revealInFiles(d); });

export function FileTree() {
  let list!: HTMLUListElement;
  const collapsed = createMemo(() => new Set(profile.collapsedFolders));
  // Sync conflict copies are not listed: their file shows a merge badge instead.
  const conflicts = createMemo(() => new Map(groupConflicts(tree.notes.map((n) => n.path)).map((g) => [g.original, g.copies.length])));
  const nodes = createMemo(() => {
    const known = new Set(tree.notes.map((n) => n.path));
    const notes = tree.notes.filter((n) => { const c = parseConflictPath(n.path); return !c || !known.has(c.original); });
    return buildTree(notes, tree.folders, profile.sort, pref("showAllFiles") ? tree.files ?? [] : []);
  });
  // Every save makes new nodes (times change). Rows are keyed by id and look
  // their node up, so a save updates the texts and never rebuilds the list.
  const byId = createMemo(() => nodesById(nodes()));
  const visible = createMemo(() => visibleNodes(nodes(), collapsed()));
  const [focused, setFocused] = createSignal<string | null>(null);
  // Several entries at once: Alt+click adds one, Shift+click takes everything up to it.
  const [picked, setPicked] = createSignal<ReadonlySet<string>>(new Set());
  const chosen = () => topmost(visible().map((n) => n.path).filter((p) => picked().has(p)));
  /** What an action on `path` is about: the whole selection when it is part of it. */
  const about = (path: string) => (picked().has(path) ? chosen() : [path]);
  const unpick = () => { if (picked().size) setPicked(new Set<string>()); };
  const pick = (path: string) => {
    anchor = path;
    setPicked((was) => { const next = new Set(was); if (!next.delete(path)) next.add(path); return next; });
  };
  const pickTo = (path: string) => {
    const all = visible().map((n) => n.path);
    const a = Math.max(0, all.indexOf(anchor ?? current() ?? path)), b = all.indexOf(path);
    anchor = all[a];
    setPicked(new Set(all.slice(Math.min(a, b), Math.max(a, b) + 1)));
  };
  let anchor: string | null = null;
  const current = () => focused() ?? activePath() ?? visible()[0]?.path;

  const toggle = (path: string, open?: boolean) =>
    updateProfile((p) => {
      const isOpen = !p.collapsedFolders.includes(path);
      const want = open ?? !isOpen;
      p.collapsedFolders = want ? p.collapsedFolders.filter((x) => x !== path) : [...p.collapsedFolders, path];
    });

  const activate = (n: TreeNode) => {
    if (n.kind === "folder") toggle(n.path);
    else {
      openNote(n.path);
      if (isMobile()) setDrawer("none");
    }
  };

  const focusPath = (path: string) => {
    setFocused(path);
    queueMicrotask(() => list.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"]`)?.focus());
  };

  const onKey = (e: KeyboardEvent, n: TreeNode) => {
    const items = visible();
    const i = items.findIndex((x) => x.path === n.path);
    const rtl = getComputedStyle(list).direction === "rtl";
    const fwd = rtl ? "ArrowLeft" : "ArrowRight";
    const back = rtl ? "ArrowRight" : "ArrowLeft";
    const parent = n.path.includes("/") ? n.path.slice(0, n.path.lastIndexOf("/")) : null;
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp": {
        const next = items[i + (e.key === "ArrowDown" ? 1 : -1)];
        if (!next) break;
        if (e.shiftKey) { anchor ??= n.path; pickTo(next.path); } else { anchor = null; unpick(); }
        focusPath(next.path);
        break;
      }
      case "Escape": if (!picked().size) return; unpick(); break;
      case "a": if (!(e.ctrlKey || e.metaKey)) return; setPicked(new Set(items.map((x) => x.path))); break;
      case "Home": if (items[0]) focusPath(items[0].path); break;
      case "End": focusPath(items[items.length - 1].path); break;
      case fwd:
        if (n.kind === "folder") {
          if (collapsed().has(n.path)) toggle(n.path, true);
          else if (n.children[0]) focusPath(n.children[0].path);
        }
        break;
      case back:
        if (n.kind === "folder" && !collapsed().has(n.path)) toggle(n.path, false);
        else if (parent) focusPath(parent);
        break;
      case "Enter": case " ": activate(n); break;
      case "F2": void promptRename(n); break;
      case "Delete": void confirmTrash(about(n.path)).then(unpick); break;
      case "F10": if (e.shiftKey) { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); menuFor({ clientX: r.left + 24, clientY: r.bottom }, n); } else return; break;
      default: return;
    }
    e.preventDefault();
  };

  const menuFor = (e: MouseEvent | { clientX: number; clientY: number }, n: TreeNode) => {
    if (picked().has(n.path) && picked().size > 1) return manyMenu(e);
    const isFolder = n.kind === "folder";
    const starred = profile.starred.includes(n.path);
    const desktop = inTauri();
    const sys = pref("pkmMethod") !== "none" ? activeRoles() : [];
    const role = isFolder ? roleOfFolder(n.path) : null;
    const here = roleOfPath(n.path);
    openMenu(e, [
      ...(isFolder
        ? [
            ...newItems(n.path, e),
            { label: t("tpl-default"), icon: <FileStack />, run: () => queueMicrotask(() => defaultTemplateMenu(e, n.path)) },
          ]
        : [
            { label: t("menu-open"), icon: <ExternalLink />, run: () => openNote(n.path) },
            ...(n.kind === "file" && canOpenExternally() ? [{ label: t("file-open-default"), icon: <ExternalLink />, run: () => void openInDefaultApp(n.path) }] : []),
            ...openElsewhere(n.path),
            { label: starred ? t("action-unstar") : t("action-star"), icon: <Star />, run: () => toggleStar(n.path) },
          ]),
      ...(n.kind === "markdown" || n.kind === "canvas" || n.kind === "base" ? [{ label: t("menu-duplicate"), icon: <CopyPlus />, run: () => void duplicateEntry(n.path) }] : []),
      ...(n.kind === "markdown" && composerOn() ? [{ label: t("composer-merge"), icon: <Combine />, run: () => askMerge(n.path) }] : []),
      ...(!isFolder && parseConflictPath(n.path) ? [{ label: t("conflict-resolve"), icon: <GitMerge />, run: () => openConflict(parseConflictPath(n.path)!.original) }] : []),
      ...(!isFolder && conflicts().get(n.path) ? [{ label: t("conflict-resolve"), icon: <GitMerge />, run: () => openConflict(n.path) }] : []),
      // Note system: send a note (or a folder, such as a finished project) to a role's folder.
      ...(sys.length && !role ? [{ label: t("pkm-send-to"), icon: <FolderInput />, sep: true, run: () => queueMicrotask(() => openMenu(e, sys.filter((r) => r.id !== here).map((r) => ({
        label: t(`para-${r.id}` as "para-projects"), icon: <Dynamic component={roleIcon(r.id)} />, run: () => void sendToRole(n.path, r.id),
      })), { compact: true })) }] : []),
      ...(sys.length && isFolder ? [{ label: t("pkm-folder-role"), icon: <Dynamic component={role ? roleIcon(role) : Folder} />, sep: !!role, run: () => queueMicrotask(() => openMenu(e, sys.map((r) => ({
        label: t(`para-${r.id}` as "para-projects"), icon: <Dynamic component={roleIcon(r.id)} />, mark: r.id === role,
        run: () => { setRoleFolder(r.id, n.path); void setupSystem(); toast(t("pkm-role-set", { name: t(`para-${r.id}` as "para-projects") })); },
      })), { compact: true })) }] : []),
      { label: t("menu-copy-link-as"), icon: <Link />, sep: true, run: () => queueMicrotask(() => copyMenu(e, n)) },
      ...(desktop ? [{ label: t("menu-reveal-os"), icon: <FolderSearch />, run: () => void backend.revealInOs(n.path).catch(() => toast(t("menu-failed"))) }] : []),
      ...siteMenuItems(n.path, n.kind),
      ...(isFolder ? [
        { label: t("search-in-folder"), icon: <Search />, sep: true, run: () => window.dispatchEvent(new CustomEvent("nosidian:search", { detail: `path:"${n.path}/" ` })) },
        { label: t(hasStar({ type: "folder", path: n.path }) ? "star-folder-off" : "star-folder"), icon: <Star />, run: () => void toggleStarItem({ type: "folder", path: n.path }) },
      ] : []),
      { label: t("entry-style-title"), icon: <Palette />, sep: true, run: () => openEntryStyle(n.path) },
      { label: t("action-rename"), icon: <Pencil />, run: () => void promptRename(n) },
      { label: t("files-select"), icon: <SquareCheck />, run: () => pick(n.path) },
      { label: t("action-move-to"), icon: <FolderInput />, run: () => queueMicrotask(() => moveMenu([n.path], e, (f) => f && toggle(f, true))) },
      ...(isFolder ? [
        { label: open(n.path) ? t("action-collapse") : t("action-expand"), icon: open(n.path) ? <ChevronsDownUp /> : <ChevronsUpDown />, sep: true, run: () => toggle(n.path) },
      ] : []),
      { label: t("action-delete"), icon: <Trash2 />, danger: true, sep: true, run: () => void confirmTrash([n.path]) },
    ]);
  };
  const open = (path: string) => !collapsed().has(path);
  const manyMenu = (e: MouseEvent | { clientX: number; clientY: number }) => {
    const list = chosen();
    const files = visible().filter((n) => n.kind !== "folder" && picked().has(n.path)).map((n) => n.path);
    openMenu(e, [
      ...(files.length ? [
        { label: t("files-open-tabs", { count: files.length }), icon: <ExternalLink />, run: () => { for (const p of files) openNote(p, "tab"); unpick(); } },
        { label: t("action-star"), icon: <Star />, run: () => { for (const p of files) if (!profile.starred.includes(p)) toggleStar(p); unpick(); } },
      ] : []),
      { label: t("copy-link-vault"), icon: <Copy />, run: () => void copyText(list.join("\n")) },
      { label: t("action-move-to"), icon: <FolderInput />, sep: true, run: () => queueMicrotask(() => moveMenu(list, e, (f) => { unpick(); if (f) toggle(f, true); })) },
      { label: t("action-delete"), icon: <Trash2 />, danger: true, sep: true, run: () => void confirmTrash(list).then(unpick) },
    ]);
  };

  /** Every way to copy a reference to a file or folder. */
  const copyMenu = (e: MouseEvent | { clientX: number; clientY: number }, n: TreeNode) => {
    const name = n.path.split("/").pop()!;
    const bare = n.kind === "markdown" ? n.path.replace(/\.md$/i, "") : n.path;
    const enc = n.path.split("/").map(encodeURIComponent).join("/");
    const fromActive = () => {
      const cur = activePath();
      if (!cur || cur.startsWith("app:")) return n.path;
      const from = cur.split("/").slice(0, -1), to = n.path.split("/");
      let i = 0;
      while (i < from.length && i < to.length - 1 && from[i] === to[i]) i++;
      return [...from.slice(i).map(() => ".."), ...to.slice(i)].join("/") || name;
    };
    openMenu(e, [
      ...(n.kind !== "folder" ? [
        { label: t("copy-link-wiki"), icon: <Link />, run: () => void copyText(`[[${bare}]]`) },
        { label: t("copy-link-markdown"), icon: <Link />, run: () => void copyText(`[${name.replace(/\.md$/i, "")}](${enc})`) },
        { label: t("copy-link-embed"), icon: <Link />, run: () => void copyText(`![[${n.kind === "markdown" ? bare : n.path}]]`) },
      ] : []),
      { label: t("copy-link-vault"), icon: <Copy />, sep: n.kind !== "folder", run: () => void copyText(n.path) },
      { label: t("copy-link-relative"), icon: <Copy />, run: () => void copyText(fromActive()) },
      { label: t("copy-link-absolute"), icon: <Copy />, run: () => void backend.absPath(n.path).then(copyText) },
      ...(n.kind !== "folder" ? [{ label: t("copy-app-link"), icon: <Copy />, run: () => copyAppLink(n.path) }] : []),
      { label: t("copy-link-file-url"), icon: <Copy />, run: () => void backend.absPath(n.path).then((a) => copyText(`file:///${a.replace(/\\/g, "/").replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/").replace(/^([A-Za-z])%3A/, "$1:")}`)) },
      { label: t("copy-link-name"), icon: <Copy />, run: () => void copyText(name.replace(/\.md$/i, "")) },
    ]);
  };

  const collapseAll = () => updateProfile((p) => { p.collapsedFolders = [...tree.folders]; });
  const expandAll = () => updateProfile((p) => { p.collapsedFolders = []; });
  /** Right-click on empty space in the explorer: what the tool bar above does, and more. */
  const areaMenu = (e: MouseEvent) => openMenu(e, [
    ...newItems("", e),
    { label: `${t("action-sort")}: ${t(`sort-${profile.sort}`)}`, icon: <ArrowUpDown />, sep: true, run: () => queueMicrotask(() => cycleSort(e)) },
    { label: t("explorer-display"), icon: <SlidersHorizontal />, run: () => queueMicrotask(() => displayMenu(e)) },
    ...(activePath() && !activePath()!.startsWith("app:") ? [{ label: t("action-reveal-active"), icon: <Crosshair />, run: reveal }] : []),
    { label: t("action-collapse-all"), icon: <ChevronsDownUp />, run: collapseAll },
    { label: t("action-expand-all"), icon: <ChevronsUpDown />, run: expandAll },
    { label: t("trash-title"), icon: <ArchiveRestore />, sep: true, run: openTrash },
    ...(inTauri() ? [{ label: t("menu-reveal-vault"), icon: <FolderSearch />, sep: true, run: () => void backend.revealInOs("") }] : []),
  ]);
  // Long-press opens the context menu on touch screens.
  let pressTimer: ReturnType<typeof setTimeout> | undefined;
  const onTouchStart = (e: TouchEvent, n: TreeNode) => {
    const touch = e.touches[0];
    pressTimer = setTimeout(() => menuFor({ clientX: touch.clientX, clientY: touch.clientY }, n), 520);
  };
  const cancelPress = () => clearTimeout(pressTimer);

  const reveal = () => {
    const a = activePath();
    if (!a) return;
    updateProfile((p) => {
      const parts = a.split("/").slice(0, -1);
      const ancestors = parts.map((_, i) => parts.slice(0, i + 1).join("/"));
      p.collapsedFolders = p.collapsedFolders.filter((f) => !ancestors.includes(f));
    });
    focusPath(a);
  };

  // Settings > Files: Files follows the note that opens. The keyboard focus stays where it is.
  createEffect(on(activePath, (a) => {
    if (!a || !pref("revealOpen") || isAppView(a)) return;
    const up = a.split("/").slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join("/"));
    if (up.some((f) => collapsed().has(f))) updateProfile((p) => { p.collapsedFolders = p.collapsedFolders.filter((f) => !up.includes(f)); });
    requestAnimationFrame(() => list?.querySelector(`[data-path="${CSS.escape(a)}"]`)?.scrollIntoView({ block: "nearest" }));
  }));

  const show = (k: DisplayKey) => profile.uiButtons[`explorer.${k}`] ?? (k === "updated" || k === "cover");
  const needSummaries = () => show("words") || show("backlinks") || show("tags") || show("cover");
  const [summaries] = createResource(
    () => (needSummaries() ? indexRev() + 1 : false),
    async () => new Map((await backend.summaries()).map((x) => [x.path, x])),
    { initialValue: new Map<string, NoteSummary>() },
  );
  const opened = createMemo(() => new Map(profile.recent.map((r) => [r.path, r.openedAt])));
  const metaOf = (path: string, modified: number) => {
    const parts: string[] = [];
    const sum = summaries().get(path);
    if (show("updated")) parts.push(relativeTime(modified, locale()));
    if (show("last-opened") && opened().has(path)) parts.push(`${t("explorer-last-opened")}: ${relativeTime(opened().get(path)!, locale())}`);
    if (show("words") && sum) parts.push(t("status-words", { count: sum.words }));
    if (show("backlinks") && sum?.backlinks) parts.push(t("status-backlinks", { count: sum.backlinks }));
    return parts.join(" · ");
  };
  const displayMenu = (e: MouseEvent) =>
    openMenu(e.currentTarget instanceof HTMLElement ? rectPoint(e.currentTarget) : e, DISPLAY.map((k) => ({
      label: t(`explorer-${k}`),
      checked: show(k),
      run: () => updateProfile((p) => { p.uiButtons[`explorer.${k}`] = !show(k); }),
    })));

  // Drag and drop: drag a note or folder onto a folder (or empty space for the root).
  const [dragging, setDragging] = createSignal<string | null>(null);
  const [dropOn, setDropOn] = createSignal<string | null>(null);
  const DRAG_TYPE = "application/x-nosidian-path";
  const FOLDER_DRAG = "application/x-nosidian-folder";
  const folderFor = (n: TreeNode) => (n.kind === "folder" ? n.path : n.path.includes("/") ? n.path.slice(0, n.path.lastIndexOf("/")) : "");
  const onDragStart = (e: DragEvent, n: TreeNode) => {
    // Folders only move between folders: they carry no link or text, so a note
    // or a board refuses them.
    if (n.kind === "folder") e.dataTransfer?.setData(FOLDER_DRAG, n.path);
    else {
      e.dataTransfer?.setData(DRAG_TYPE, n.path);
      e.dataTransfer?.setData("text/plain", n.path);
    }
    // "all": folders take it as a move, an open note as a link. With "move"
    // only, the editor's link drop was refused and nothing happened.
    if (e.dataTransfer) e.dataTransfer.effectAllowed = "all";
    setDragging(n.path);
  };
  const onDragOver = (e: DragEvent, folder: string) => {
    const from = dragging();
    if (!from && hasOsFiles(e)) {
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      setDropOn(folder);
      return;
    }
    if (!from || !about(from).some((p) => canMoveInto(p, folder))) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
    setDropOn(folder);
  };
  const onDrop = (e: DragEvent, folder: string) => {
    e.preventDefault();
    e.stopPropagation();
    const from = e.dataTransfer?.getData(DRAG_TYPE) || e.dataTransfer?.getData(FOLDER_DRAG) || dragging();
    setDropOn(null);
    setDragging(null);
    if (!from && e.dataTransfer?.files.length) {
      void copyDroppedFiles(e.dataTransfer.files, folder);
      if (folder) toggle(folder, true);
      return;
    }
    const going = from ? about(from).filter((p) => canMoveInto(p, folder)) : [];
    if (going.length) {
      void (async () => { for (const p of going) await moveEntry(p, folder); unpick(); })();
      if (folder) toggle(folder, true);
    }
  };
  const endDrag = () => { setDragging(null); setDropOn(null); };
  const cycleSort = (e: MouseEvent) =>
    openMenu(e.currentTarget instanceof HTMLElement ? rectPoint(e.currentTarget) : e, SORTS.map((s) => ({
      label: t(`sort-${s}`),
      mark: profile.sort === s,
      run: () => updateProfile((p) => { p.sort = s; }),
    })));

  // Folders hold their contents, with the same names on the parts as in Obsidian, so its CSS fits.
  const Row = (props: { id: string }) => {
              // A row that is about to go keeps its last node.
              const node = createMemo<TreeNode>((was) => byId().get(props.id) ?? was, byId().get(props.id)!);
              // Name, path, kind and depth never change for an id; times and children do: read those from node().
              const n = untrack(node);
              const isFolder = n.kind === "folder";
              const open = createMemo(() => isFolder && !collapsed().has(n.path));
              // Memos, so that refetched summaries do not draw an unchanged icon or picture again.
              const customIcon = createMemo(() => entryStyle(n.path)?.icon);
              // A folder with a role in the note system shows that role's icon.
              const role = createMemo(() => (isFolder && pref("pkmMethod") !== "none" ? roleOfFolder(n.path) : null));
              const cover = createMemo(() => (!isFolder && show("cover") ? summaries().get(n.path)?.cover : undefined));
              const active = () => activePath() === n.path;
              return (
                <div role="none" class="tree-item" classList={{ "nav-folder": isFolder, "nav-file": !isFolder, "is-collapsed": isFolder && !open() }}>
                <div
                  role="treeitem"
                  data-path={n.path}
                  aria-level={n.depth + 1}
                  aria-expanded={isFolder ? open() : undefined}
                  aria-selected={picked().size ? picked().has(n.path) : active()}
                  tabIndex={current() === n.path ? 0 : -1}
                  class={`tree-row tree-item-self is-clickable ${isFolder ? "nav-folder-title mod-collapsible" : "nav-file-title tappable"}`}
                  classList={{ active: active(), "is-active": active(), "has-focus": current() === n.path && focused() === n.path, picked: picked().has(n.path), folder: isFolder, "is-selected": picked().has(n.path), "is-being-dragged-over": isFolder && dropOn() === n.path, "drop-target": isFolder && dropOn() === n.path, dragging: !!dragging() && about(dragging()!).includes(n.path) }}
                  draggable={true}
                  onDragStart={(e) => onDragStart(e, n)}
                  onDragEnd={endDrag}
                  onDragOver={(e) => onDragOver(e, folderFor(n))}
                  onDrop={(e) => onDrop(e, folderFor(n))}
                  style={{ "--depth": n.depth }}
                  onClick={(e) => {
                    const other = e.ctrlKey || e.metaKey;
                    if (e.shiftKey && !other) { pickTo(n.path); return; }
                    if ((e.altKey && !other) || (isMobile() && picked().size)) { pick(n.path); return; }
                    anchor = n.path;
                    unpick();
                    setFocused(n.path);
                    activate(n);
                  }}
                  onKeyDown={(e) => onKey(e, node())}
                  onFocus={() => setFocused(n.path)}
                  onContextMenu={(e) => menuFor(e, n)}
                  onMouseMove={(e) => hoverRow(e, n.path)}
                  onMouseLeave={leaveRow}
                  onTouchStart={(e) => onTouchStart(e, n)}
                  onTouchEnd={cancelPress}
                  onTouchMove={cancelPress}
                >
                  <span class="tree-chevron" classList={{ "tree-item-icon": isFolder, "collapse-icon": isFolder, "is-collapsed": isFolder && !open() }} aria-hidden="true">
                    <Show when={isFolder}>{open() ? <ChevronDown /> : <ChevronRight class="flip-rtl" />}</Show>
                  </span>
                  <span class="tree-icon" aria-hidden="true" style={{ color: entryStyle(n.path)?.color }}>
                    {(() => {
                      const custom = customIcon();
                      const I = custom ? ENTRY_ICONS[custom] : undefined;
                      if (I) return <Dynamic component={I} />;
                      const r = role();
                      if (r) return <Dynamic component={roleIcon(r)} />;
                      const c = cover();
                      if (c) return <CoverThumb cover={c} path={n.path} />;
                      return isFolder ? (open() ? <FolderOpen /> : <Folder />) : n.kind === "pdf" ? <FileType /> : n.kind === "canvas" ? <LayoutDashboard /> : n.kind === "base" ? <Table2 /> : n.kind === "file" ? <Dynamic component={fileIconFor(n.path)} /> : <FileText />;
                    })()}
                  </span>
                  <span class="tree-label">
                    <span class={`tree-name tree-item-inner ${isFolder ? "nav-folder-title-content" : "nav-file-title-content"}`} dir="auto" style={{ color: entryStyle(n.path)?.tint ? entryStyle(n.path)?.color : undefined }}><MidName text={n.kind === "markdown" || n.kind === "canvas" || n.kind === "base" ? noteTitle(n.path) : n.name} /></span>
                    <Show when={!isFolder && n.meta && metaOf(n.path, node().modified)}>
                      <span class="tree-meta">{metaOf(n.path, node().modified)}</span>
                    </Show>
                    <Show when={!isFolder && show("tags") && summaries().get(n.path)?.tags.length}>
                      <span class="tree-tags" dir="auto">{summaries().get(n.path)!.tags.slice(0, 3).map((x) => `#${x}`).join(" ")}</span>
                    </Show>
                  </span>
                  <Show when={profile.starred.includes(n.path)}>
                    <Star class="tree-star" aria-label={t("tab-starred")} />
                  </Show>
                  <Show when={!isFolder && conflicts().get(n.path)}>
                    {(count) => (
                      <button class="tree-conflict" tabIndex={-1} title={t("conflict-needs-merge", { count: count() + 1 })} aria-label={t("conflict-needs-merge", { count: count() + 1 })}
                        onClick={(e) => { e.stopPropagation(); openConflict(n.path); }}><GitMerge /></button>
                    )}
                  </Show>
                </div>
                <Show when={open() && node().children.length}><div role="group" class="nav-folder-children tree-item-children"><For each={node().children.map(nodeId)}>{(id) => <Row id={id} />}</For></div></Show>
                </div>
              );
  };

  return (
    <div class="panel files-panel" onContextMenu={(e) => { if (!e.defaultPrevented && !(e.target as Element).closest("input, textarea")) areaMenu(e); }}>
      <EntryStyleDialog />
      <div class="panel-head tools-only nav-header">
        <h2 class="sr-only">{t("tab-files")}</h2>
        <div class="panel-tools nav-buttons-container" role="toolbar" aria-label={t("tab-files")}>
          <button class="icon-btn sm nav-action-button" title={t("action-new-note")} aria-label={t("action-new-note")} onClick={() => void promptNewNote()}><Dynamic component={themedIcon("explorer-new-note", FilePlus)} /></button>
          <button class="icon-btn sm nav-action-button" title={t("action-new-folder")} aria-label={t("action-new-folder")} onClick={() => void promptNewFolder()}><Dynamic component={themedIcon("explorer-new-folder", FolderPlus)} /></button>
          <button class="icon-btn sm nav-action-button" title={`${t("action-sort")}: ${t(`sort-${profile.sort}`)}`} aria-label={t("action-sort")} aria-haspopup="menu" onClick={cycleSort}><ArrowUpDown /></button>
          <button class="icon-btn sm nav-action-button" title={t("explorer-display")} aria-label={t("explorer-display")} aria-haspopup="menu" onClick={displayMenu}><SlidersHorizontal /></button>
          <button class="icon-btn sm nav-action-button" title={t("action-reveal-active")} aria-label={t("action-reveal-active")} onClick={reveal} disabled={!activePath()}><Crosshair /></button>
          <button class="icon-btn sm nav-action-button" title={t("action-collapse-all")} aria-label={t("action-collapse-all")} onClick={collapseAll}><Dynamic component={themedIcon("explorer-collapse", ChevronsDownUp)} /></button>
        </div>
      </div>
      <Show when={visible().length} fallback={<p class="empty">{t("links-none")}</p>}>
        <ul ref={list} class="tree nav-files-container node-insert-event" classList={{ "drop-root": dropOn() === "" }} role="tree" aria-multiselectable="true" aria-label={t("tab-files")}
          onDragOver={(e) => onDragOver(e, "")} onDragLeave={(e) => { if (e.target === e.currentTarget) setDropOn(null); }} onDrop={(e) => onDrop(e, "")}>
          <li role="none" class="nav-folder mod-root tree-item">
            <div role="none" class="nav-folder-children tree-item-children"><For each={nodes().map(nodeId)}>{(id) => <Row id={id} />}</For></div>
          </li>
        </ul>
      </Show>
      <Show when={picked().size > (isMobile() ? 0 : 1)}>
        <div class="tree-picked" role="status">
          <span>{t("files-selected", { count: chosen().length })}</span>
          <button class="icon-btn sm" title={t("action-move-to")} aria-label={t("action-move-to")} aria-haspopup="menu" onClick={(e) => { const at = rectPoint(e.currentTarget); moveMenu(chosen(), at, unpick); }}><FolderInput /></button>
          <button class="icon-btn sm" title={t("action-delete")} aria-label={t("action-delete")} onClick={() => void confirmTrash(chosen()).then(unpick)}><Trash2 /></button>
          <button class="icon-btn sm" title={t("files-unselect")} aria-label={t("files-unselect")} onClick={unpick}><X /></button>
        </div>
      </Show>
    </div>
  );
}

function rectPoint(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  const rtl = getComputedStyle(el).direction === "rtl";
  return { clientX: rtl ? r.right - 220 : r.left, clientY: r.bottom + 4 };
}
