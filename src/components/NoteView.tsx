// The open note: header (path, title, star, view mode) and the editor/reader panes.
import { FileView, isOtherFile } from "./FileView";
import { Dynamic } from "solid-js/web";
import { For, Match, Show, Switch, createEffect, createMemo, createSignal, lazy } from "solid-js";
import { ArrowLeft, ArrowRight, BookOpen, Columns2, Combine, Ellipsis, GitMerge, Kanban, Mic, SquarePen, Star, Workflow } from "lucide-solid";
import { groupConflicts } from "../core/merge";
import { t } from "../i18n";
import { rovingKeydown } from "../a11y/roving";
import { noteTitle } from "../lib/markdown";
import { activePath, renameEntry, toggleStar, tree } from "../state/vault";
import { profile, updateProfile } from "../state/workspace";
import { isMobile, setTitleEdit, titleEdit } from "../state/ui";
import type { ViewMode } from "../state/types";
import { FindBar, findOpen, openFind } from "./FindBar";
import { Editor, syncReaderScroll, withEditor } from "./Editor";
import { Crumbs } from "./PathText";
import { Reader } from "./Reader";
import { hasTitleBar } from "./TitleBar";
import { setNoteSource } from "../a11y/voice";
import { contents } from "../state/vault";
import { pref, setPref } from "../state/prefs";
import { enabledModules } from "../state/modules";
import { settings } from "../state/settings";
import { isAppView, openView } from "../state/views";
import { setSlidesFor } from "../state/ui";
import { openPrint } from "./PrintDialog";
import { askMerge, composerOn } from "../state/noteComposer";
import { isRecording, recorderOn, toggleRecording } from "../state/recorder";
import { exportHtml, exportMarkdown } from "../state/export";
import { NoteBacklinks } from "./LinksPanel";
import { focusedPane, manyPanes } from "../state/panes";
import { fileViews, hooks, pluginEditor } from "../obsidian/hooks";
import { PluginFileView } from "./PluginPane";
import { fileItems, linkedItems, openElsewhere } from "./noteActions";
import { openMenu, type MenuItem } from "./ContextMenu";
import { siteMenuItems } from "./siteMenu";
import { FormatBar, withKey } from "./FormatBar";
import { canGoBack, canGoForward, goBack, goForward } from "../state/history";
import { Properties } from "./Properties";
import { MediaNoteHero } from "./media/MediaNoteHero";
import { PersonNoteHero } from "./people/PersonNoteHero";

const PdfView = lazy(() => import("./PdfView").then((m) => ({ default: m.PdfView })));
const KanbanView = lazy(() => import("./KanbanView").then((m) => ({ default: m.KanbanView })));
const MindmapView = lazy(() => import("./MindmapView").then((m) => ({ default: m.MindmapView })));
const CanvasView = lazy(() => import("./canvas/CanvasView"));
const BaseFile = lazy(() => import("./bases/BaseView"));
const mods = () => enabledModules(settings.experienceLevel, settings.moduleOverrides);

setNoteSource(() => (activePath() ? contents[activePath()!] ?? null : null));

type PaneMode = ViewMode;
const MODES: { id: PaneMode; icon: typeof BookOpen }[] = [
  { id: "editor", icon: SquarePen },
  { id: "split", icon: Columns2 },
  { id: "reader", icon: BookOpen },
  { id: "mindmap", icon: Workflow },
  { id: "kanban", icon: Kanban },
];

export function modeOf(path: string): PaneMode {
  const m: ViewMode = profile.noteModes[path] ?? pref("editorDefaultMode");
  return m === "split" && isMobile() ? "editor" : m;
}

const modeAllowed = (m: PaneMode) => {
  const mods = enabledModules(settings.experienceLevel, settings.moduleOverrides);
  return (m !== "split" || !isMobile()) && (m !== "mindmap" || mods.has("mindmap")) && (m !== "kanban" || mods.has("kanban"));
};

/** Editor / split / reader switch for a note (in the title bar on desktop). */
export function ModeSwitch(props: { path: string; compact?: boolean }) {
  const mode = () => modeOf(props.path);
  if (isAppView(props.path) || /\.(pdf|canvas|base)$/i.test(props.path) || isOtherFile(props.path)) return null;
  const setMode = (m: PaneMode) => updateProfile((p) => { p.noteModes[props.path] = m; });
  return (
    <div class="segmented" classList={{ compact: props.compact }} role="radiogroup" aria-label={t("view-mode-label")} onKeyDown={rovingKeydown("[role=radio]", "horizontal")}>
      <For each={MODES.filter((m) => modeAllowed(m.id))}>
        {(m) => (
          <button role="radio" aria-checked={mode() === m.id} tabIndex={mode() === m.id ? 0 : -1} title={t(`mode-${m.id}`)} aria-label={t(`mode-${m.id}`)} onClick={() => setMode(m.id)}>
            <m.icon aria-hidden="true" /><Show when={!props.compact}><span class="seg-label">{t(`mode-${m.id}`)}</span></Show>
          </button>
        )}
      </For>
    </div>
  );
}

/** The same choice as one button with a menu, for narrow panes. */
function ModeButton(props: { path: string }) {
  const now = () => MODES.find((m) => m.id === modeOf(props.path)) ?? MODES[0];
  return (
    <button class="icon-btn" title={`${t("view-mode-label")}: ${t(`mode-${now().id}`)}`} aria-label={`${t("view-mode-label")}: ${t(`mode-${now().id}`)}`} aria-haspopup="menu"
      onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); openMenu({ clientX: r.left, clientY: r.bottom + 4 }, MODES.filter((m) => modeAllowed(m.id)).map((m) => ({ label: t(`mode-${m.id}`), icon: <m.icon />, mark: now().id === m.id, run: () => updateProfile((p) => { p.noteModes[props.path] = m.id; }) }))); }}>
      <Dynamic component={now().icon} />
    </button>
  );
}

function noteMenu(e: MouseEvent, path: string) {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const rtl = getComputedStyle(e.currentTarget as HTMLElement).direction === "rtl";
  const starred = profile.starred.includes(path);
  // Phones keep the header to the title and two buttons; the rest lives here.
  const phone: MenuItem[] = isMobile() ? [
    { label: starred ? t("action-unstar") : t("action-star"), icon: <Star />, run: () => toggleStar(path) },
    ...MODES.filter((m) => modeAllowed(m.id) && (m.id === "mindmap" || m.id === "kanban")).map((m) => ({ label: t(`mode-${m.id}`), icon: <m.icon />, mark: modeOf(path) === m.id, run: () => updateProfile((p) => { p.noteModes[path] = m.id; }) })),
  ] : [];
  openMenu({ clientX: rtl ? r.left : r.right - 240, clientY: r.bottom + 4 }, [
    ...phone,
    { label: t("editor-readable"), checked: pref("readableLine"), sep: phone.length > 0, run: () => setPref("readableLine", !pref("readableLine")) },
    { label: t("links-in-note"), checked: pref("backlinksInNote"), run: () => setPref("backlinksInNote", !pref("backlinksInNote")) },
    ...(["mindmap", "kanban"].includes(modeOf(path)) ? [] : [{ label: t("find-replace-title"), sep: true, run: () => openFind(true) }]),
    ...(recorderOn() ? [{ label: t(isRecording() ? "recorder-stop" : "recorder-start"), icon: <Mic />, sep: true, run: toggleRecording }] : []),
    ...(composerOn() ? [{ label: t("composer-merge"), icon: <Combine />, sep: !recorderOn(), run: () => askMerge(path) }] : []),
    { label: t("slides-present"), sep: true, run: () => setSlidesFor(path) },
    { label: t("export-md"), run: () => void exportMarkdown(path) },
    { label: t("export-html"), run: () => void exportHtml(path) },
    { label: withKey(t("export-print"), "export-pdf"), run: () => openPrint(path) },
    ...siteMenuItems(path, "markdown"),
    ...openElsewhere(path).map((x, i) => (i ? x : { ...x, sep: true })),
    ...linkedItems(),
    ...fileItems(path, { clientX: rtl ? r.left : r.right - 300, clientY: r.bottom + 4 }),
  ]);
}

/** The note's name; a click makes it a field, and Enter or leaving it renames the note. */
function NoteTitle(props: { path: string }) {
  const [editing, setEditing] = createSignal(false);
  const save = (el: HTMLInputElement) => {
    if (!editing()) return;
    const name = el.value.trim();
    setEditing(false);
    if (name && name !== noteTitle(props.path)) void renameEntry(props.path, name.replace(/[\\/:*?"<>|]/g, " ").trim());
  };
  createEffect(() => { if (titleEdit() === props.path) { setTitleEdit(null); setEditing(true); } });
  return (
    <h1 class="note-title view-header-title" dir="auto">
      <Show when={editing()} fallback={<button class="note-title-btn" dir="auto" title={withKey(t("note-rename"), "rename-note")} onClick={() => setEditing(true)}>{noteTitle(props.path)}</button>}>
        <input class="note-title-input" dir="auto" aria-label={t("note-rename")} value={noteTitle(props.path)} ref={(el) => queueMicrotask(() => { el.focus(); el.select(); })}
          onBlur={(e) => save(e.currentTarget)}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); save(e.currentTarget); withEditor((v) => v.focus()); }
            else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setEditing(false); }
          }} />
      </Show>
    </h1>
  );
}

export function NoteBody(props: { path: string; pane: string }) {
  const path = props.path;
  const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  const starred = () => profile.starred.includes(path);
  const side = props.pane === "side";
  // A sidebar is too narrow for two columns.
  const mode = () => { const m = modeOf(path); return side && m === "split" ? "editor" : m; };
  const editing = () => mode() === "editor" || mode() === "split";
  // A plugin can show a file its own way.
  const pluginView = createMemo(() => (pluginEditor() && fileViews() ? hooks.fileView?.(path) ?? null : null));
  return (
    <>
      <header class="note-header view-header">
        <Show when={!isMobile() && !side}><NavButtons /></Show>
        <div class="note-heading view-header-title-container">
          <Show when={folder}><Crumbs folder={folder} /></Show>
          <NoteTitle path={path} />
        </div>
        <Show when={!isMobile()}>
          <button class="icon-btn" aria-pressed={starred()} title={starred() ? t("action-unstar") : t("action-star")} aria-label={starred() ? t("action-unstar") : t("action-star")} onClick={() => toggleStar(path)}>
            <Star class={starred() ? "filled" : ""} />
          </button>
        </Show>
        <Show when={!/\.(pdf|canvas|base)$/i.test(path) && !isOtherFile(path)}>
          <Show when={isMobile() || side}>
            <button class="icon-btn mode-flip" title={editing() ? t("mode-reader") : t("mode-editor")} aria-label={editing() ? t("mode-reader") : t("mode-editor")} onClick={() => updateProfile((p) => { p.noteModes[path] = editing() ? "reader" : "editor"; })}>
              <Show when={editing()} fallback={<SquarePen />}><BookOpen /></Show>
            </button>
          </Show>
          <button class="icon-btn" title={t("note-more")} aria-label={t("note-more")} aria-haspopup="menu" onClick={(e) => noteMenu(e, path)}><Ellipsis /></button>
          <Show when={(!hasTitleBar() || manyPanes()) && !isMobile() && !side}><Show when={manyPanes()} fallback={<ModeSwitch path={path} />}><ModeButton path={path} /></Show></Show>
        </Show>
      </header>
      <div class="view-content">
      <Show when={!pluginView()} fallback={<Show when={pluginView()} keyed>{(type) => <PluginFileView type={type} path={path} />}</Show>}>
      <Show when={!isOtherFile(path)} fallback={<FileView path={path} />}>
      <Show when={/\.(pdf|canvas|base)$/i.test(path)} fallback={
        <>
          <Show when={editing() && pref("formatBar") && !side}><FormatBar /></Show>
          <Show when={findOpen() && focusedPane() === props.pane && mode() !== "mindmap" && mode() !== "kanban"}><FindBar path={path} editing={editing()} /></Show>
          <ConflictBanner path={path} />
          <Show when={mode() !== "mindmap" && mode() !== "kanban"}><MediaNoteHero path={path} /><PersonNoteHero path={path} /></Show>
          <div class="panes" data-mode={mode()}>
            <Switch>
              <Match when={mode() === "editor"}><EditorPane path={path} /></Match>
              <Match when={mode() === "reader"}><div class="pane-scroll markdown-reading-view"><Reader path={path} /><Show when={pref("backlinksInNote")}><NoteBacklinks path={path} /></Show></div></Match>
              <Match when={mode() === "split"}>
                <EditorPane path={path} />
                <div class="pane-scroll pane-divider markdown-reading-view" data-sync="reader"><Reader path={path} /><Show when={pref("backlinksInNote")}><NoteBacklinks path={path} /></Show></div>
              </Match>
              <Match when={mode() === "mindmap"}><MindmapView path={path} /></Match>
              <Match when={mode() === "kanban"}><KanbanView path={path} /></Match>
            </Switch>
          </div>
        </>
      }>
        <Show when={/\.base$/i.test(path)}>
          <Show when={mods().has("bases")} fallback={<div class="empty-state"><p>{t("base-module-off")}</p></div>}><BaseFile path={path} /></Show>
        </Show>
        <Show when={/\.pdf$/i.test(path)}><PdfView path={path} /></Show>
        <Show when={/\.canvas$/i.test(path)}>
          <Show when={mods().has("canvas")} fallback={<div class="empty-state"><p>{t("canvas-module-off")}</p></div>}>
            <CanvasView path={path} />
          </Show>
        </Show>
      </Show>
      </Show>
      </Show>
      </div>
    </>
  );
}

/** Back and forward through what was opened, like a browser. */
export function NavButtons() {
  const back = withKey(t("nav-back"), "nav-back"), fwd = withKey(t("nav-forward"), "nav-forward");
  return (
    <div class="nav-btns view-header-nav-buttons" role="group" aria-label={t("nav-history")}>
      <button class="icon-btn" disabled={!canGoBack()} title={back} aria-label={t("nav-back")} onClick={goBack}><ArrowLeft class="flip-rtl" /></button>
      <button class="icon-btn" disabled={!canGoForward()} title={fwd} aria-label={t("nav-forward")} onClick={goForward}><ArrowRight class="flip-rtl" /></button>
    </div>
  );
}

/** A note with versions from another device waiting to be settled. */
function ConflictBanner(props: { path: string }) {
  const group = createMemo(() => groupConflicts(tree.notes.map((n) => n.path)).find((g) => g.original === props.path || g.copies.some((c) => c.path === props.path)));
  return (
    <Show when={group()}>
      {(g) => (
        <div class="conflict-banner" role="status">
          <GitMerge aria-hidden="true" />
          <span class="wb-grow">{t("conflict-banner", { count: g().copies.length })}</span>
          <button class="btn sm primary" onClick={() => void openView("conflicts")}>{t("conflict-resolve")}</button>
        </div>
      )}
    </Show>
  );
}

function EditorPane(props: { path: string }) {
  return (
    <div class="editor-pane markdown-source-view mod-cm6 cm-s-obsidian is-folding" classList={{ "is-live-preview": pref("livePreview"), "is-readable-line-width": pref("readableLine") }} dir="auto" onScroll={(e) => syncReaderScroll(e.currentTarget)}>
      <Show when={pref("showProperties")}><Properties path={props.path} /></Show>
      <Editor path={props.path} />
      <Show when={pref("backlinksInNote") && modeOf(props.path) === "editor"}><NoteBacklinks path={props.path} /></Show>
    </div>
  );
}

/** A note kept in a sidebar. */
export function SideNote(props: { path: string }) {
  return (
    <div class="side-note">
      <Show when={tree.notes.some((n) => n.path === props.path)} fallback={<p class="empty">{t("star-missing", { name: noteTitle(props.path) })}</p>}>
        <NoteBody path={props.path} pane="side" />
      </Show>
    </div>
  );
}
