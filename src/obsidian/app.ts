// The `App` that Obsidian plugins are given: workspace, panes, views, commands
// and the plugin class itself, over this app's own tabs, sidebars and palette.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { language } from "@codemirror/language";
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { createEffect, createRoot, on, untrack } from "solid-js";
import type { MenuItem as Row } from "../components/ContextMenu";
import { editorFor, withEditor } from "../components/Editor";
import { renderInto } from "../components/Reader";
import { setDynamicCommands, commandLabel, COMMANDS, commandById, type Command as AppCommand } from "../state/commands";
import { everyTab, lastNote, paneActive, paneIds } from "../state/panes";
import { pref } from "../state/prefs";
import { isMobile } from "../state/ui";
import { COMMAND_IDS } from "../lib/obsidianConfig";
import { flushAll } from "../state/flush";
import { settings } from "../state/settings";
import { showPanel } from "../state/sidePanels";
import type { PanelId } from "../state/types";
import { activePath, closeTab, contents, openNote, setContent, vault as openVault } from "../state/vault";
import { profile, updateProfile } from "../state/workspace";
import { Component, Events, Keymap, Scope, addIcon, normalizePath, setIcon, stringifyYaml, type Any, type EventRef } from "./base";
import { makeEl } from "./dom";
import { MarkdownEmbed } from "./embedEditor";
import { Editor, infoFor } from "./editor";
import { FileManager, MetadataCache, TFile, Vault, TFolder, follow } from "./files";
import "./skin";
import { fileViews, hooks, redrawReading, showFileAs, setPluginEditor, setPluginPanes, setPluginRibbon, setPluginStatus, type PluginPane } from "./hooks";
import { Menu, PopoverSuggest, SettingTab, current, secrets } from "./ui";

const PLUGIN_VIEW = "app:plugin:";
/** What the running plugins have added. */
const added = {
  extensions: [] as { plugin: Any; ext: Extension }[],
  suggests: [] as EditorSuggest[],
  processors: [] as { fn: Any; order: number }[],
  code: new Map<string, Any>(),
  views: new Map<string, (leaf: WorkspaceLeaf) => View>(),
  types: new Map<string, string>(),
  protocol: new Map<string, Any>(),
  tabs: new Map<string, SettingTab>(),
};
export const settingTabOf = (id: string): SettingTab | undefined => added.tabs.get(id);

// ---------- views ----------
export class View extends Component {
  app: Any; icon = "file"; navigation = false; containerEl: HTMLElement; scope: Scope | null = null; leaf: WorkspaceLeaf;
  constructor(leaf: WorkspaceLeaf) { super(); this.leaf = leaf; this.app = current.app; this.containerEl = makeEl("div", "workspace-leaf-content"); }
  onOpen(): Any { /* for plugins */ }
  onClose(): Any { /* for plugins */ }
  getViewType(): string { return ""; }
  getDisplayText(): string { return this.getViewType(); }
  getState(): Any { return {}; }
  async setState(_s: Any, _r?: Any): Promise<void> { /* for plugins */ }
  getEphemeralState(): Any { return {}; }
  setEphemeralState(_s: Any): void { /* for plugins */ }
  getIcon(): string { return this.icon; }
  onResize(): void { /* for plugins */ }
  onPaneMenu(_m: Any, _s: string): void { /* for plugins */ }
}
export class ItemView extends View {
  headerEl: HTMLElement; actionsEl: HTMLElement; contentEl: HTMLElement;
  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
    this.headerEl = makeEl("div", "view-header", undefined, this.containerEl);
    this.actionsEl = makeEl("div", "view-actions", undefined, this.headerEl);
    this.contentEl = makeEl("div", "view-content", undefined, this.containerEl);
  }
  addAction(icon: string, title: string, cb: (e: MouseEvent) => unknown): HTMLElement {
    const b = makeEl("button", { cls: "clickable-icon view-action", attr: { "aria-label": title, type: "button" } });
    setIcon(b, icon);
    b.addEventListener("click", cb);
    this.actionsEl.prepend(b);
    return b;
  }
}
export class FileView extends ItemView {
  allowNoFile = false; file: TFile | null = null; navigation = true;
  getDisplayText(): string { return this.file?.basename ?? ""; }
  getState(): Any { return this.file ? { file: this.file.path } : {}; }
  async setState(s: Any, r?: Any): Promise<void> { const f = s?.file ? current.app.vault.getFileByPath(s.file) : null; if (f !== this.file) await this.loadFile(f); await super.setState(s, r); }
  async loadFile(f: TFile | null): Promise<void> { if (this.file) await this.onUnloadFile(this.file); this.file = f; if (f) await this.onLoadFile(f); }
  async onLoadFile(_f: TFile): Promise<void> { /* for plugins */ }
  async onUnloadFile(_f: TFile): Promise<void> { /* for plugins */ }
  async onRename(_f: TFile): Promise<void> { /* for plugins */ }
  canAcceptExtension(_e: string): boolean { return false; }
}
export class EditableFileView extends FileView {}
export class TextFileView extends EditableFileView {
  /** What the file held when this view last read or wrote it; plugins change `data` themselves. */
  private saved = "";
  data = ""; private timer: ReturnType<typeof setTimeout> | undefined; private heard?: EventRef;
  requestSave = (): void => { clearTimeout(this.timer); this.timer = setTimeout(() => void this.save(), 1000); };
  getViewData(): string { return this.data; }
  setViewData(d: string, _clear: boolean): void { this.data = d; }
  clear(): void { /* for plugins */ }
  async onLoadFile(f: TFile): Promise<void> {
    this.data = this.saved = await current.app.vault.read(f);
    this.setViewData(this.data, true);
    this.heard = current.app.vault.on("modify", async (x: TFile) => { if (x !== this.file) return; const now = await current.app.vault.read(x); if (now !== this.saved) { this.data = this.saved = now; this.setViewData(now, false); } });
  }
  async onUnloadFile(f: TFile): Promise<void> { if (this.heard) current.app.vault.offref(this.heard); if (this.timer) { clearTimeout(this.timer); await this.saveTo(f); } this.clear(); }
  private async saveTo(f: TFile): Promise<void> { this.timer = undefined; const d = this.getViewData(); this.data = d; if (d !== this.saved) { this.saved = d; await current.app.vault.modify(f, d); } }
  async save(_clear?: boolean): Promise<void> { clearTimeout(this.timer); if (this.file) await this.saveTo(this.file); }
}
const modeNow = (path: string) => profile.noteModes[path] ?? pref("editorDefaultMode");
/** A note in one of this app's own tabs, as a plugin sees it. */
export class MarkdownView extends TextFileView {
  editor: Editor; previewMode: Any; currentMode: Any; editMode: Any; hoverPopover = null; navigation = true;
  constructor(leaf: WorkspaceLeaf, path?: string) {
    super(leaf);
    const at = () => this.file?.path ?? "";
    this.file = path ? current.app.vault.getFileByPath(path) : null;
    this.editor = new Editor(() => editorFor(at()), () => untrack(() => contents[at()]) ?? "", (s) => setContent(at(), s));
    const reader = () => document.querySelector<HTMLElement>(".pane.focused .reader");
    this.previewMode = { get containerEl() { return reader() ?? document.createElement("div"); }, get: () => this.getViewData(), set: (s: string) => this.setViewData(s, false), clear: () => undefined, rerender: () => redrawReading(), getScroll: () => 0, applyScroll: () => undefined, renderer: { text: "" }, view: this };
    this.editMode = { get cm() { return editorFor(at()); }, editor: this.editor, get: () => this.getViewData(), getSelection: () => this.editor.getSelection(), view: this };
    this.currentMode = this.getMode() === "preview" ? this.previewMode : this.editMode;
  }
  get dom(): HTMLElement { return editorFor(this.file?.path ?? "")?.dom.closest<HTMLElement>(".pane") ?? document.querySelector<HTMLElement>(".pane.focused") ?? this.containerEl; }
  getViewType(): string { return "markdown"; }
  getIcon(): string { return "file-text"; }
  getMode(): "source" | "preview" { return modeNow(this.file?.path ?? "") === "reader" ? "preview" : "source"; }
  getState(): Any { return { file: this.file?.path, mode: this.getMode(), source: !pref("livePreview") }; }
  async setState(s: Any): Promise<void> { if (s?.mode && this.file) { const p = this.file.path; updateProfile((x) => { x.noteModes[p] = s.mode === "preview" ? "reader" : "editor"; }); } }
  getViewData(): string { return this.editor?.getValue() ?? ""; }
  setViewData(d: string, _clear?: boolean): void { this.editor?.setValue(d); }
  async save(): Promise<void> { /* the app saves by itself */ }
  showSearch(replace = false): void { void import("../components/FindBar").then((m) => m.openFind(replace)); }
}
export class MarkdownEditView {}

// ---------- panes ----------
let leafId = 0;
export class WorkspaceItem extends Events { parent: Any = null; getRoot(): Any { return current.app.workspace.rootSplit; } getContainer(): Any { return current.app.workspace.rootSplit; } }
export class WorkspaceParent extends WorkspaceItem { children: Any[] = []; containerEl = makeEl("div", "workspace-split"); insertChild(at: number, x: Any): void { x.parent = this; this.children.splice(at, 0, x); if (x.containerEl) this.containerEl.append(x.containerEl); } removeChild(x: Any): void { this.children = this.children.filter((c) => c !== x); x.containerEl?.remove?.(); } }
export class WorkspaceSplit extends WorkspaceParent { collapsed = false; }
export class WorkspaceTabs extends WorkspaceParent {}
export class WorkspaceContainer extends WorkspaceSplit { win = window; doc = document; }
export class WorkspaceRoot extends WorkspaceContainer {}
export class WorkspaceFloating extends WorkspaceParent {}
export class WorkspaceWindow extends WorkspaceContainer {}
export class WorkspaceSidedock extends WorkspaceSplit {
  constructor(public side: "left" | "right") { super(); }
  // @ts-expect-error the state is the app's, so it is read each time
  get collapsed(): boolean { return !profile.panels[this.side]; }
  set collapsed(_v: boolean) { /* the app's own state decides */ }
  expand(): void { updateProfile((p) => { p.panels[this.side] = true; }); }
  collapse(): void { updateProfile((p) => { p.panels[this.side] = false; }); }
  toggle(): void { updateProfile((p) => { p.panels[this.side] = !p.panels[this.side]; }); }
}
export class WorkspaceMobileDrawer extends WorkspaceParent {}
export class WorkspaceRibbon {}

export class WorkspaceLeaf extends WorkspaceItem {
  id = `leaf-${++leafId}`; view: Any; hoverPopover = null; isDeferred = false; /** A leaf that only finds out what a plugin would show. */ probe: string | null = null; /** Shows a file in a plugin's view, in that file's tab. */ own = false; pinned = false; containerEl = makeEl("div", "workspace-leaf"); side: "left" | "right" | "main" = "main"; path = ""; tabHeaderEl = makeEl("div", "workspace-tab-header"); tabHeaderInnerTitleEl = makeEl("div");
  private unload?: () => void;
  constructor() { super(); this.view = new EmptyView(this); }
  get app(): Any { return current.app; }
  async openFile(f: TFile, o: Any = {}): Promise<void> {
    const type = added.types.get(f.extension);
    if (type) { await this.setViewState({ type, state: { file: f.path } }); return; }
    openNote(f.path, this.path || this.side !== "main" ? "tab" : (this as Any).how ?? "here");
    this.path = f.path;
    // A plugin that shows this file its own way needs a moment to put its view up.
    if (fileView(f.path)) for (let i = 0; i < 40 && !current.app.workspace.noteLeaf(f.path).own; i++) await new Promise((r) => setTimeout(r, 50));
    this.view = current.app.workspace.noteLeaf(f.path).view;
    if (o.state?.mode || o.eState) { await this.view.setState?.(o.state ?? {}); if (o.eState) this.setEphemeralState(o.eState); }
  }
  getViewState(): Any { return { type: this.view.getViewType(), state: this.view.getState(), active: current.app.workspace.activeLeaf === this, pinned: this.pinned }; }
  async setViewState(v: Any, e?: Any): Promise<void> {
    if (this.probe !== null) { this.probe = v.type; return; }
    // In a file's own tab: change what the tab shows it as.
    if (this.path && !this.path.startsWith("app:") && (v.type === "markdown" ? this.own : added.views.has(v.type))) { showFileAs(this.path, v.type); return; }
    if (v.type === "markdown" || v.type === "canvas" || v.type === "pdf" || v.type === "image") {
      if (this.view instanceof MarkdownView && v.state?.file === this.view.file?.path) { await this.view.setState(v.state); return; }
      const f = v.state?.file && current.app.vault.getFileByPath(v.state.file);
      if (f) await this.openFile(f, { state: v.state, eState: e });
      return;
    }
    if (v.type === "empty") { this.detach(); return; }
    const make = added.views.get(v.type);
    if (!make) return;
    await this.close();
    this.view = make(this);
    this.view.leaf = this;
    current.app.workspace.stand(this);
    this.view.load();
    if (v.state) await this.view.setState(v.state, { history: false });
    await Promise.resolve(this.view.onOpen()).catch((x: unknown) => console.error(x));
    this.unload = () => { void Promise.resolve(this.view.onClose()).catch((x: unknown) => console.error(x)); this.view.unload(); };
    current.app.workspace.renew();
    if (v.active !== false) await current.app.workspace.revealLeaf(this);
    if (e) this.setEphemeralState(e);
    current.app.workspace.trigger("layout-change");
  }
  async open(view: View): Promise<View> { this.view = view; current.app.workspace.stand(this); view.load(); await view.onOpen(); current.app.workspace.renew(); return view; }
  async close(): Promise<void> { this.unload?.(); this.unload = undefined; }
  getEphemeralState(): Any { return this.view.getEphemeralState(); }
  setEphemeralState(s: Any): void {
    if (this.view instanceof MarkdownView && typeof s?.line === "number") void import("../components/Editor").then((m) => m.revealLine(this.view.file.path, s.line));
    else if (this.view instanceof MarkdownView && s?.subpath) void import("../components/Reader").then((m) => m.showAnchor(this.view.file.path, String(s.subpath).replace(/^#/, "")));
    else this.view.setEphemeralState(s);
  }
  togglePinned(): void { this.pinned = !this.pinned; }
  setPinned(v: boolean): void { this.pinned = v; }
  setGroup(): void { /* tabs here are not grouped */ }
  setGroupMember(): void { /* tabs here are not grouped */ }
  getDisplayText(): string { return this.view.getDisplayText(); }
  getIcon(): string { return this.view.getIcon(); }
  updateHeader(): void { current.app.workspace.renew(); }
  onResize(): void { this.view.onResize(); }
  async loadIfDeferred(): Promise<void> { /* views are never put off */ }
  rebuildView(): Promise<void> { return this.setViewState(this.getViewState()); }
  getRoot(): Any { const w = current.app.workspace; return this.side === "left" ? w.leftSplit : this.side === "right" ? w.rightSplit : w.rootSplit; }
  detach(): void {
    if (this.view instanceof MarkdownView) { if (this.path) closeTab(this.path); return; }
    void this.close();
    current.app.workspace.drop(this);
  }
}
class EmptyView extends ItemView { getViewType(): string { return "empty"; } getDisplayText(): string { return ""; } }

export class Workspace extends Events {
  layoutReady = false; rootSplit = new WorkspaceRoot(); leftSplit = new WorkspaceSidedock("left"); rightSplit = new WorkspaceSidedock("right"); leftRibbon = new WorkspaceRibbon(); rightRibbon = new WorkspaceRibbon();
  containerEl = document.body; requestSaveLayout = Object.assign(() => undefined, { run: () => undefined, cancel: () => undefined }); editorSuggest = { suggests: added.suggests };
  floatingSplit = new WorkspaceFloating();
  private notes = new Map<string, WorkspaceLeaf>();
  private own: WorkspaceLeaf[] = [];
  private waiting: (() => unknown)[] = [];

  onLayoutReady(cb: () => unknown): void { if (this.layoutReady) queueMicrotask(() => { try { cb(); } catch (e) { console.error(e); } }); else this.waiting.push(cb); }
  ready(): void { this.layoutReady = true; for (const f of this.waiting.splice(0)) { try { f(); } catch (e) { console.error(e); } } this.trigger("layout-ready"); }

  /** The leaf that stands for a note's tab. */
  noteLeaf(path: string): WorkspaceLeaf {
    let l = this.notes.get(path);
    if (l && (l.own || l.view.file?.path === path)) return l;
    l = new WorkspaceLeaf();
    l.path = path;
    l.parent = this.rootSplit;
    const f = current.app.vault.getFileByPath(path);
    if (/\.md$/i.test(path)) l.view = new MarkdownView(l, path);
    else { const v = new FileView(l); v.file = f; v.getViewType = () => (/\.canvas$/i.test(path) ? "canvas" : /\.pdf$/i.test(path) ? "pdf" : "file"); l.view = v; }
    this.notes.set(path, l);
    return l;
  }
  /** Show a file in a plugin's view. */
  async showFile(type: string, path: string, host: HTMLElement): Promise<() => void> {
    const l = new WorkspaceLeaf();
    l.path = path; l.own = true; l.parent = this.rootSplit; l.containerEl = host;
    this.notes.set(path, l);
    const view: Any = (l.view = added.views.get(type)!(l));
    view.leaf = l;
    host.append(view.containerEl);
    view.load();
    await Promise.resolve(view.onOpen()).catch((x: unknown) => console.error(x));
    await view.setState({ file: path }, { history: false }).catch((x: unknown) => console.error(x));
    const size = new ResizeObserver(() => { try { view.onResize(); } catch (e) { console.error(e); } });
    size.observe(host);
    this.trigger("active-leaf-change", l);
    this.trigger("layout-change");
    return () => {
      size.disconnect();
      if (this.notes.get(path) === l) this.notes.delete(path);
      const f = view.file as TFile | null;
      void (async () => { if (f) await view.onUnloadFile?.(f); const closed = view.onClose(); view.unload(); await closed; })().catch((x: unknown) => console.error(x)).finally(() => { view.unload(); view.containerEl.remove(); });
    };
  }
  private open(): WorkspaceLeaf[] { return untrack(() => everyTab().filter((p) => !p.startsWith("app:")).map((p) => this.noteLeaf(p))); }
  get activeLeaf(): WorkspaceLeaf | null {
    const p = untrack(activePath);
    if (!p) return null;
    if (p.startsWith(PLUGIN_VIEW)) return this.own.find((l) => l.path === p) ?? null;
    if (p.startsWith("app:")) { const n = untrack(lastNote); return n ? this.noteLeaf(n) : null; }
    return this.noteLeaf(p);
  }
  set activeLeaf(_l: WorkspaceLeaf | null) { /* the app's tabs decide */ }
  private editing: Any = null;
  /** A plugin with an editor of its own says so here; another tab ends that. */
  set activeEditor(v: Any) { this.editing = v ? { v, at: untrack(activePath) } : null; }
  get activeEditor(): Any { if (this.editing?.at === untrack(activePath)) return this.editing.v; const v = this.activeLeaf?.view; return v instanceof MarkdownView ? v : null; }
  get activeTabGroup(): Any { return this.rootSplit; }
  getActiveFile(): TFile | null { const p = untrack(activePath); const n = p && !p.startsWith("app:") ? p : untrack(lastNote); return n ? current.app.vault.getFileByPath(n) : null; }
  getActiveViewOfType(C: Any): Any { const v = this.activeLeaf?.view; return v instanceof C ? v : null; }
  getActiveFileView(): Any { return this.getActiveViewOfType(FileView); }
  getMostRecentLeaf(): WorkspaceLeaf | null { return this.activeLeaf ?? this.open()[0] ?? null; }
  getLeaf(how?: Any): WorkspaceLeaf {
    const way = how === true || how === "tab" ? "tab" : how === "split" ? "beside" : how === "window" ? "window" : "here";
    const l = new WorkspaceLeaf() as Any;
    l.how = way;
    l.parent = this.rootSplit;
    if (way === "here" && this.activeLeaf) l.view = this.activeLeaf.view;
    return l;
  }
  getUnpinnedLeaf(): WorkspaceLeaf { return this.getLeaf(false); }
  createLeafBySplit(): WorkspaceLeaf { return this.getLeaf("split"); }
  splitActiveLeaf(): WorkspaceLeaf { return this.getLeaf("split"); }
  createLeafInParent(): WorkspaceLeaf { return this.getLeaf("tab"); }
  duplicateLeaf(l: WorkspaceLeaf): Promise<WorkspaceLeaf> { const n = this.getLeaf("split"); return n.setViewState(l.getViewState()).then(() => n); }
  openPopoutLeaf(): WorkspaceLeaf { return this.getLeaf("window"); }
  moveLeafToPopout(): void { /* views stay in the window they are in */ }
  private sideLeaf(side: "left" | "right"): WorkspaceLeaf { const l = new WorkspaceLeaf(); l.side = side; l.parent = side === "left" ? this.leftSplit : this.rightSplit; return l; }
  getLeftLeaf(): WorkspaceLeaf { return this.sideLeaf("left"); }
  getRightLeaf(): WorkspaceLeaf { return this.sideLeaf("right"); }
  async ensureSideLeaf(type: string, side: "left" | "right", o: Any = {}): Promise<WorkspaceLeaf> {
    let l = this.getLeavesOfType(type)[0];
    if (!l) { l = this.sideLeaf(side); await l.setViewState({ type, state: o.state, active: o.active ?? false }); }
    if (o.reveal !== false) await this.revealLeaf(l);
    return l;
  }
  getLeavesOfType(type: string): WorkspaceLeaf[] { return type === "markdown" || type === "canvas" || type === "pdf" ? this.open().filter((l) => l.view.getViewType() === type) : this.own.filter((l) => l.view.getViewType() === type); }
  detachLeavesOfType(type: string): void { for (const l of this.getLeavesOfType(type)) l.detach(); }
  getLeafById(id: string): WorkspaceLeaf | null { return [...this.own, ...this.open()].find((l) => l.id === id) ?? null; }
  iterateAllLeaves(cb: (l: WorkspaceLeaf) => unknown): void { for (const l of [...this.open(), ...this.own]) cb(l); }
  iterateRootLeaves(cb: (l: WorkspaceLeaf) => unknown): void { for (const l of [...this.open(), ...this.own.filter((x) => x.side === "main")]) cb(l); }
  iterateLeaves(a: Any, b?: Any): boolean { this.iterateAllLeaves(typeof a === "function" ? a : b); return false; }
  getGroupLeaves(): WorkspaceLeaf[] { return []; }
  setActiveLeaf(l: WorkspaceLeaf, o?: Any): void { void this.revealLeaf(l); if (typeof o === "object" ? o.focus : o) l.view.editor?.focus(); }
  async revealLeaf(l: WorkspaceLeaf): Promise<void> {
    if (l.side !== "main") showPanel(`view:${l.view.getViewType()}` as PanelId);
    else if (l.path) openNote(l.path, untrack(everyTab).includes(l.path) ? undefined : "tab");
  }
  /** Give a plugin's view its place: a panel in a sidebar, or a tab. */
  stand(l: WorkspaceLeaf): void {
    const type = l.view.getViewType();
    // One of each kind: the newest takes the place of the one before.
    for (const x of this.own.filter((x) => x !== l && x.view.getViewType() === type && (l.side !== "main" || x.view.getState()?.file === l.view.getState()?.file))) { void x.close(); this.own = this.own.filter((y) => y !== x); }
    if (!this.own.includes(l)) this.own.push(l);
    if (l.side === "main") l.path = `${PLUGIN_VIEW}${type}`;
  }
  drop(l: WorkspaceLeaf): void { this.own = this.own.filter((x) => x !== l); if (l.side === "main" && l.path) closeTab(l.path); this.renew(); this.trigger("layout-change"); }
  /** Tell the app which views there are. */
  renew(): void {
    setPluginPanes(this.own.map((l): PluginPane => ({
      type: l.view.getViewType(), side: l.side, title: () => l.view.getDisplayText() || l.view.getViewType(), icon: (el) => setIcon(el, l.view.getIcon()),
      mount: (host) => {
        host.append(l.view.containerEl);
        l.containerEl = host;
        const size = new ResizeObserver(() => { try { l.view.onResize(); } catch (e) { console.error(e); } });
        size.observe(host);
        return () => { size.disconnect(); if (l.view.containerEl.parentNode === host) l.view.containerEl.remove(); };
      },
    })));
  }
  /** Put back the views that were open when the app closed. */
  async restore(type: string, side: "left" | "right" | "main"): Promise<void> {
    if (this.own.some((l) => l.view.getViewType() === type) || !added.views.has(type)) return;
    const l = side === "main" ? this.getLeaf("tab") : this.sideLeaf(side);
    await l.setViewState({ type, active: false });
  }
  async openLinkText(link: string, from: string, how?: Any): Promise<void> {
    const way = how === true || how === "tab" ? "tab" : how === "split" ? "beside" : how === "window" ? "window" : undefined;
    if (way) { const f = current.app.metadataCache.getFirstLinkpathDest(link.split("#")[0], from); if (f) { openNote(f.path, way as Any); return; } }
    (await import("../components/Reader")).followLink(link, from || null);
  }
  getLastOpenFiles(): string[] { return untrack(() => profile.recent.map((r) => r.path)); }
  getLayout(): Any {
    const leaf = (l: WorkspaceLeaf) => ({ id: l.id, type: "leaf", state: l.getViewState() });
    const side = (x: "left" | "right") => ({ id: x, type: "split", children: [{ id: `${x}-tabs`, type: "tabs", children: this.own.filter((l) => l.side === x).map(leaf) }], direction: "horizontal", width: 300 });
    return { main: { id: "main", type: "split", children: [{ id: "tabs", type: "tabs", children: [...this.open(), ...this.own.filter((l) => l.side === "main")].map(leaf) }], direction: "vertical" }, left: side("left"), right: side("right"), active: this.activeLeaf?.id, lastOpenFiles: this.getLastOpenFiles() };
  }
  changeLayout(): Promise<void> { return Promise.resolve(); }
  updateOptions(): void { refreshEditors(); }
  saveLayout(): Promise<void> { return Promise.resolve(); }
  handleLinkContextMenu(): void { /* the app's own link menu shows */ }
  registerObsidianProtocolHandler(a: string, f: Any): void { added.protocol.set(a, f); }
  registerHoverLinkSource(): void { /* previews work everywhere here */ }
  unregisterHoverLinkSource(): void { /* see above */ }
}

/** The plugin view that a file opens in: the one chosen for it, the one for its type, or the one a plugin would put in place of the note. */
function fileView(path: string): string | null {
  const chosen = fileViews()[path];
  if (chosen) return added.views.has(chosen) ? chosen : null;
  const byType = added.types.get(path.split(".").pop()!.toLowerCase());
  if (byType) return added.views.has(byType) ? byType : null;
  if (!added.views.size || !/\.md$/i.test(path)) return null;
  // Plugins such as Kanban change Obsidian's own "open a note" on its way.
  const leaf = new WorkspaceLeaf();
  leaf.probe = "markdown";
  try { void Promise.resolve(leaf.setViewState({ type: "markdown", state: { file: path, mode: "source" } })).catch(() => undefined); } catch { return null; }
  const got = leaf.probe as string;
  return got !== "markdown" && added.views.has(got) ? got : null;
}
function openFile(type: string, path: string, host: HTMLElement): () => void {
  const off = current.app.workspace.showFile(type, path, host) as Promise<() => void>;
  return () => void off.then((f) => f());
}

/** Some plugins put a language of their own in place of Markdown, for colours only; the live preview could not read the note then. */
function fits(ext: Extension): boolean {
  try { return EditorState.create({ extensions: [ext, markdown({ base: markdownLanguage })] }).facet(language)?.name === markdownLanguage.name; } catch (e) { console.error(e); return false; }
}

function refreshEditors(): void {
  const list = added.extensions.map((x) => x.ext).filter(fits);
  setPluginEditor((path) => {
    const view = current.app.workspace.noteLeaf(path).view;
    return [infoFor(view, pref("livePreview")), suggesting(path), EditorView.updateListener.of((u) => { if (u.docChanged && u.view.hasFocus) current.app.workspace.trigger("editor-change", view.editor, view); }),
      EditorView.domEventHandlers({
        paste: (e) => { current.app.workspace.trigger("editor-paste", e, view.editor, view); return e.defaultPrevented; },
        drop: (e) => { current.app.workspace.trigger("editor-drop", e, view.editor, view); return e.defaultPrevented; },
      }), ...list];
  });
}

// ---------- suggestions at the cursor ----------
export class EditorSuggest<T = Any> extends PopoverSuggest<T> {
  context: Any = null; limit = 100;
  setInstructions(): void { /* the list shows without a footer */ }
  onTrigger(_c: Any, _e: Any, _f: Any): Any { return null; }
  getSuggestions(_c: Any): Any { return []; }
  close(): void { super.close(); this.context = null; }
}
let suggestRun = 0;
function suggesting(path: string): Extension {
  return [
    EditorView.updateListener.of((u) => {
      if (!added.suggests.length || !(u.docChanged || u.selectionSet) || !u.view.hasFocus) return;
      if (!u.docChanged && !added.suggests.some((s) => s.isOpen)) return;
      setTimeout(() => void suggest(u.view, path), 0);
    }),
    EditorView.domEventHandlers({ blur: () => { for (const s of added.suggests) s.close(); } }),
  ];
}
async function suggest(view: EditorView, path: string): Promise<void> {
  const run = ++suggestRun;
  const md = current.app.workspace.noteLeaf(path).view as MarkdownView, file = current.app.vault.getFileByPath(path), cursor = md.editor.getCursor();
  let shown: EditorSuggest | null = null;
  for (const s of added.suggests) {
    try {
      const hit = s.onTrigger(cursor, md.editor, file);
      if (!hit) continue;
      s.context = { ...hit, editor: md.editor, file };
      const list = ((await s.getSuggestions(s.context)) ?? []).slice(0, s.limit > 0 ? s.limit : undefined);
      if (run !== suggestRun) return;
      if (!list.length) continue;
      s.chooser.setSuggestions(list);
      s.open();
      const at = view.coordsAtPos(md.editor.posToOffset(hit.start));
      if (at) s.placeAt(at);
      shown = s;
      break;
    } catch (e) { console.error(e); }
  }
  for (const s of added.suggests) if (s !== shown) s.close();
}

// ---------- rendered notes ----------
export class MarkdownRenderChild extends Component { constructor(public containerEl: HTMLElement) { super(); } }
export class MarkdownRenderer extends MarkdownRenderChild {
  app = current.app; hoverPopover = null;
  static async render(_app: Any, md: string, el: HTMLElement, path: string, component?: Component): Promise<void> {
    el.classList.add("markdown-rendered", "markdown-body");
    const off = await renderInto(el, md, path);
    component?.register?.(off);
  }
  static renderMarkdown(md: string, el: HTMLElement, path: string, component?: Component): Promise<void> { return MarkdownRenderer.render(current.app, md, el, path, component); }
}
/** Notes shown inside a drawing: plugins ask Obsidian's canvas for these, and get the rendered note. */
const noteCards = () => ({
  canvas: {
    nodes: new Map(), removeNode: (n: Any) => n?.detach?.(),
    createFileNode: ({ file, subpath }: Any) => {
      const containerEl = makeEl("div", "canvas-node"), inner = makeEl("div", "canvas-node-content markdown-embed", undefined, containerEl);
      const part = new Component();
      const node = {
        containerEl, contentEl: inner, isEditing: false, child: { editor: null, showPreview: () => undefined }, isEditable: () => false, startEditing: () => undefined,
        setFilePath: (path: string, sub: string) => { file = current.app.vault.getFileByPath(path); subpath = sub; },
        render: () => { part.load(); inner.replaceChildren(); if (file) void MarkdownRenderer.render(current.app, `![[${file.path}${subpath ?? ""}]]`, inner, file.path, part); },
        detach: () => { part.unload(); containerEl.remove(); },
      };
      return node;
    },
  },
});
export class MarkdownPreviewView extends MarkdownRenderer {}
export class MarkdownPreviewRenderer {
  static registerPostProcessor(fn: Any, order = 0): void { added.processors.push({ fn, order }); added.processors.sort((a, b) => a.order - b.order); redrawReading(); }
  static unregisterPostProcessor(fn: Any): void { added.processors = added.processors.filter((x) => x.fn !== fn); redrawReading(); }
  static createCodeBlockPostProcessor(lang: string, handler: Any): Any { return (el: HTMLElement, ctx: Any) => { for (const c of el.querySelectorAll<HTMLElement>(`code.language-${CSS.escape(lang)}`)) { const box = makeEl("div", `block-language-${lang}`); (c.closest("pre") ?? c).replaceWith(box); handler(c.textContent ?? "", box, ctx); } }; }
}
const rendered = new WeakMap<HTMLElement, Component>();
function context(path: string, owner: Component, text?: { start: number; end: number }): Any {
  const src = untrack(() => contents[path]) ?? "";
  return {
    docId: path, sourcePath: path, get frontmatter() { return current.app.metadataCache.getCache(path)?.frontmatter; },
    addChild: (c: Component) => { owner.addChild(c); },
    getSectionInfo: (el: HTMLElement) => {
      if (text) return { text: src, lineStart: text.start, lineEnd: text.end };
      // Sections are found again by what they say.
      const want = (el.textContent ?? "").trim().slice(0, 60);
      const lines = src.split("\n");
      const s = (current.app.metadataCache.getCache(path)?.sections ?? []).find((x: Any) => want && lines.slice(x.position.start.line, x.position.end.line + 1).join("\n").replace(/[*_`[\]#>]/g, "").includes(want.split("\n")[0]));
      return s ? { text: src, lineStart: s.position.start.line, lineEnd: s.position.end.line } : null;
    },
    containerEl: null, el: null,
  };
}
async function process(root: HTMLElement, path: string): Promise<void> {
  // The same page can be handed in twice; the mark says that it was done.
  if (root.lastChild?.nodeType === Node.COMMENT_NODE && root.lastChild.nodeValue === "ob") return;
  rendered.get(root)?.unload();
  if (!added.code.size && !added.processors.length) return;
  root.append(document.createComment("ob"));
  const owner = new Component();
  owner.load();
  rendered.set(root, owner);
  const src = (untrack(() => contents[path]) ?? "").split("\n");
  let from = 0;
  for (const block of [...root.querySelectorAll<HTMLElement>(".code-block")]) {
    const lang = block.querySelector(".code-lang")?.textContent?.trim().toLowerCase() ?? "";
    const handler = added.code.get(lang);
    if (!handler) continue;
    const text = (block.querySelector("code")?.textContent ?? "").replace(/\n$/, "");
    let start = src.findIndex((l, i) => i >= from && new RegExp(`^\\s*(>\\s*)*(\`{3,}|~{3,})\\s*${lang.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(l) && (src[i + 1] ?? "").trim() === (text.split("\n")[0] ?? "").trim());
    if (start < 0) start = 0; else from = start + 1;
    const box = makeEl("div", `block-language-${lang} ob-scope`);
    block.replaceWith(box);
    try { await handler(text, box, context(path, owner, { start, end: start + text.split("\n").length + 1 })); } catch (e) { box.append(makeEl("pre", { cls: "mermaid-error", text: String((e as Error)?.message ?? e) })); console.error(e); }
  }
  if (!added.processors.length) return;
  // Obsidian hands over one block at a time.
  for (const child of [...root.children]) {
    if (!(child instanceof HTMLElement)) continue;
    const el = makeEl("div");
    child.replaceWith(el);
    el.append(child);
    const ctx = context(path, owner);
    for (const p of added.processors) { try { await p.fn(el, ctx); } catch (e) { console.error(e); } }
    el.replaceWith(...el.childNodes);
  }
}

// ---------- commands ----------
const MODS: Record<string, string> = { Mod: "Mod", Ctrl: "Ctrl", Meta: "Meta", Shift: "Shift", Alt: "Alt" };
/** Obsidian's own commands that this app has too, by the ids that plugins call them by. */
function coreCommands(): Record<string, Any> {
  const out: Record<string, Any> = { "editor:save-file": { id: "editor:save-file", name: "Save", core: true, callback: () => { void flushAll(); } } };
  for (const [id, mine] of Object.entries(COMMAND_IDS)) { const c = commandById(mine); if (c) out[id] = { id, name: commandLabel(c), core: true, callback: () => void c.run() }; }
  return out;
}
class Commands {
  commands: Record<string, Any> = coreCommands(); editorCommands: Record<string, Any> = {};
  addCommand(c: Any): void { this.commands[c.id] = c; this.renew(); }
  removeCommand(id: string): void { delete this.commands[id]; this.renew(); }
  listCommands(): Any[] { return [...Object.values(this.commands), ...COMMANDS.filter((c) => !c.id.startsWith("plugin:")).map((c) => ({ id: c.id, name: commandLabel(c) }))]; }
  findCommand(id: string): Any { return this.commands[id] ?? null; }
  executeCommandById(id: string): boolean { const c = this.commands[id]; if (c) return this.executeCommand(c); const mine = commandById(id); if (mine) { void mine.run(); return true; } return false; }
  executeCommand(c: Any): boolean { if (!this.can(c)) return false; this.run(c); return true; }
  private view(): MarkdownView | null { const v = current.app.workspace.activeLeaf?.view; return v instanceof MarkdownView && modeNow(v.file?.path ?? "") !== "reader" ? v : null; }
  private can(c: Any): boolean {
    try {
      if (c.editorCheckCallback) { const v = this.view(); return !!v && !!c.editorCheckCallback(true, v.editor, v); }
      if (c.editorCallback) return !!this.view();
      return c.checkCallback ? !!c.checkCallback(true) : true;
    } catch { return false; }
  }
  private run(c: Any): void {
    try {
      const v = this.view();
      const r = c.editorCheckCallback ? v && c.editorCheckCallback(false, v.editor, v) : c.editorCallback ? v && c.editorCallback(v.editor, v) : c.checkCallback ? c.checkCallback(false) : c.callback?.();
      r?.catch?.((e: unknown) => console.error(e));
    } catch (e) { console.error(e); }
  }
  renew(): void {
    setDynamicCommands("plugin:", Object.values(this.commands).filter((c) => !c.core).map((c): AppCommand => ({
      id: `plugin:${c.id}`, label: "cmd-readable-line", text: () => c.name, when: () => this.can(c), run: () => this.run(c),
      defaultKey: (c.hotkeys ?? []).map((k: Any) => [...["Mod", "Ctrl", "Meta", "Alt", "Shift"].filter((m) => k.modifiers?.includes(m)).map((m) => MODS[m]), k.key.length === 1 ? k.key.toUpperCase() : k.key.replace(/^Arrow/, "")].join("+")).filter((k: string) => k && !COMMANDS.some((x) => !x.id.startsWith("plugin:") && x.defaultKey === k)).join(" "),
    })));
  }
}

const LOCAL = "nosidian.plugin-local.";
export class App {
  vault: Vault; metadataCache: MetadataCache; fileManager: FileManager; workspace: Workspace; keymap = new Keymap(); scope = this.keymap.getRootScope(); commands = new Commands(); lastEvent: Any = null; secretStorage = Object.assign(new Events(), secrets); renderContext = { hoverPopover: null };
  plugins: Any = { plugins: {}, manifests: {}, enabledPlugins: new Set<string>(), getPlugin: (id: string) => this.plugins.plugins[id] ?? null };
  internalPlugins: Any = (() => {
    const plugins: Any = {
      "daily-notes": { enabled: true, instance: { get options() { return { format: pref("dailyFormat"), folder: pref("dailyFolder"), template: pref("dailyTemplate") }; } } },
      templates: { enabled: true, instance: { get options() { return { folder: pref("templatesFolder"), dateFormat: "YYYY-MM-DD", timeFormat: "HH:mm" }; } } },
      canvas: { enabled: true, _loaded: true, load: async () => undefined, instance: { options: {} }, views: { canvas: noteCards } },
    };
    return { plugins, config: { "daily-notes": true, templates: true }, getPluginById: (id: string) => plugins[id] ?? null, getEnabledPluginById: (id: string) => plugins[id]?.instance ?? null };
  })();
  embedRegistry: Any = { embedByExtension: { md: (ctx: Any, file: Any) => new MarkdownEmbed(ctx, file) }, registerExtension: () => undefined, registerExtensions: () => undefined, unregisterExtension: () => undefined, unregisterExtensions: () => undefined, isExtensionRegistered: (e: string) => e === "md", getEmbedCreator: () => null };
  dragManager: Any = Object.fromEntries(["draggable", ...["handleDrag", "handleDrop", "dragFile", "dragFiles", "dragFolder", "dragLink", "onDragStart", "onDragEnd", "setAction", "showOverlay", "hideOverlay", "updateHover"]].map((k) => [k, k === "draggable" ? undefined : () => null]));
  mobileToolbar: Any = { update: () => undefined };
  setting: Any = { open: () => void import("../components/settings/SettingsWindow").then((m) => m.openSettings("community")), openTabById: (id: string) => void import("../components/PluginSettings").then((m) => m.openPluginSettings(id)), close: () => undefined, activeTab: null, pluginTabs: [], settingTabs: [] };
  isMobile = isMobile(); appId = "nosidian"; loadProgress = null;
  hotkeyManager: Any = { getHotkeys: () => undefined, getDefaultHotkeys: () => undefined, customKeys: {}, defaultKeys: {}, bakedIds: [], bakedHotkeys: [], addDefaultHotkeys: () => undefined, removeDefaultHotkeys: () => undefined, setHotkeys: () => undefined, removeHotkeys: () => undefined, bake: () => undefined, save: () => undefined, load: () => undefined, onRawKey: () => undefined, printHotkeyForCommand: () => "" };
  viewRegistry: Any = { viewByType: {}, typeByExtension: {}, getTypeByExtension: (e: string) => added.types.get(e) ?? (e === "md" ? "markdown" : undefined), isExtensionRegistered: (e: string) => added.types.has(e) || e === "md", getViewCreatorByType: (x: string) => added.views.get(x) };
  metadataTypeManager: Any = { properties: {}, setType: () => undefined, unsetType: () => undefined, getAssignedType: () => null, getAssignedWidget: () => null, on: () => ({}), off: () => undefined, offref: () => undefined, trigger: () => undefined, getPropertyInfo: () => null, getAllProperties: () => ({}), registeredTypeWidgets: {} };
  foldManager: Any = {}; dom: Any = { appContainerEl: document.body };
  constructor() {
    this.vault = new Vault();
    this.metadataCache = new MetadataCache(this.vault);
    this.fileManager = new FileManager(this);
    this.workspace = new Workspace();
    this.keymap.scopes = [];
  }
  isDarkMode(): boolean { return document.documentElement.dataset.scheme !== "light"; }
  getTheme(): string { return this.isDarkMode() ? "obsidian" : "moonstone"; }
  getAccentColor(): string { return settings.appearance.accent; }
  loadLocalStorage(k: string): Any { try { return JSON.parse(localStorage.getItem(`${LOCAL}${openVault()?.root}.${k}`) ?? "null"); } catch { return null; } }
  saveLocalStorage(k: string, v: unknown): void { const key = `${LOCAL}${openVault()?.root}.${k}`; if (v === null || v === undefined) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(v)); }
  openWithDefaultApp(path: string): void { void import("../components/noteActions").then((m) => (m as Any).openInDefaultApp?.(path)); }
}

// ---------- plugins ----------
let ribbon: Any[] = [], status: HTMLElement[] = [];
export class Plugin extends Component {
  settings?: unknown; _data: Any;
  constructor(public app: App, public manifest: Any) { super(); }
  addRibbonIcon(icon: string, title: string, cb: (e: MouseEvent) => unknown): HTMLElement {
    const el = makeEl("div", { cls: "ribbon-plugin-icon", attr: { "aria-label": title } });
    setIcon(el, icon);
    const b = { id: `${this.manifest.id}:${title}`, title, el, run: (e: MouseEvent) => { try { (cb(e) as Any)?.catch?.((x: unknown) => console.error(x)); } catch (x) { console.error(x); } } };
    ribbon = [...ribbon, b];
    setPluginRibbon(ribbon);
    const off = () => { ribbon = ribbon.filter((x) => x !== b); setPluginRibbon(ribbon); };
    el.remove = off;
    this.register(off);
    return el;
  }
  addStatusBarItem(): HTMLElement {
    const el = makeEl("div", `status-item status-bar-item plugin-${this.manifest.id}`);
    status = [...status, el];
    setPluginStatus(status);
    this.register(() => { status = status.filter((x) => x !== el); setPluginStatus(status); });
    return el;
  }
  addCommand(c: Any): Any {
    const full = Object.assign(c, { id: c.id.startsWith(`${this.manifest.id}:`) ? c.id : `${this.manifest.id}:${c.id}`, name: `${this.manifest.name}: ${c.name}` });
    if (c.mobileOnly && !isMobile()) return full;
    this.app.commands.addCommand(full);
    this.register(() => this.app.commands.removeCommand(full.id));
    return full;
  }
  removeCommand(id: string): void { this.app.commands.removeCommand(`${this.manifest.id}:${id}`); }
  addSettingTab(tab: SettingTab): void { added.tabs.set(this.manifest.id, tab); this.app.setting.pluginTabs.push(tab); this.register(() => { added.tabs.delete(this.manifest.id); this.app.setting.pluginTabs = this.app.setting.pluginTabs.filter((x: Any) => x !== tab); }); }
  registerView(type: string, make: (l: WorkspaceLeaf) => View): void { added.views.set(type, make); refreshEditors(); this.register(() => { this.app.workspace.detachLeavesOfType(type); added.views.delete(type); refreshEditors(); }); }
  registerExtensions(ext: string[], type: string): void { for (const e of ext) added.types.set(e.toLowerCase(), type); this.register(() => { for (const e of ext) added.types.delete(e.toLowerCase()); }); }
  registerHoverLinkSource(): void { /* previews work everywhere here */ }
  registerPropertyType(): void { /* the app keeps its own property types */ }
  registerBasesView(): boolean { return false; }
  registerCliHandler(): void { /* the command line works without the app */ }
  registerMarkdownPostProcessor(fn: Any, order = 0): Any { MarkdownPreviewRenderer.registerPostProcessor(fn, order); this.register(() => MarkdownPreviewRenderer.unregisterPostProcessor(fn)); return fn; }
  registerMarkdownCodeBlockProcessor(lang: string, fn: Any): Any { const l = lang.toLowerCase(); added.code.set(l, fn); redrawReading(); refreshEditors(); this.register(() => { added.code.delete(l); redrawReading(); refreshEditors(); }); return fn; }
  registerEditorExtension(ext: Extension): void { const x = { plugin: this, ext }; added.extensions.push(x); refreshEditors(); this.register(() => { added.extensions = added.extensions.filter((y) => y !== x); refreshEditors(); }); }
  registerEditorSuggest(s: EditorSuggest): void { added.suggests.push(s); refreshEditors(); this.register(() => { s.close(); added.suggests.splice(added.suggests.indexOf(s), 1); }); }
  registerObsidianProtocolHandler(a: string, f: Any): void { added.protocol.set(a, f); this.register(() => added.protocol.delete(a)); }
  async loadData(): Promise<Any> { try { return JSON.parse(await this.app.vault.adapter.read(`${this.manifest.dir}/data.json`)); } catch { return null; } }
  async saveData(d: Any): Promise<void> { await this.app.vault.adapter.write(`${this.manifest.dir}/data.json`, JSON.stringify(d, null, 2)); }
  onUserEnable(): void { /* for plugins */ }
  onExternalSettingsChange(): void { /* for plugins */ }
}

/** Start the app that plugins see. */
export function startApp(): App {
  const app = new App();
  current.app = app;
  const w = window as Any;
  w.app = app;
  const stop = follow(app.vault, app.metadataCache);
  hooks.process = process;
  hooks.drawsCode = (l) => added.code.has(l.toLowerCase());
  hooks.protocol = (action, params) => { const f = added.protocol.get(action); if (!f) return false; try { f({ action, ...params }); } catch (e) { console.error(e); } return true; };
  hooks.fileView = fileView;
  hooks.openFile = openFile;
  hooks.key = (e) => { try { return app.keymap.handle(e, app.workspace.activeLeaf?.view?.scope); } catch (x) { console.error(x); return false; } };
  hooks.menu = (kind, paths): Row[] => {
    const menu = new Menu();
    const files = paths.map((p) => app.vault.getAbstractFileByPath(p)).filter(Boolean);
    if (!files.length) return [];
    if (kind === "editor") { const v = app.workspace.noteLeaf(paths[0]).view as MarkdownView; app.workspace.trigger("editor-menu", menu, v.editor, v); }
    else if (kind === "files") app.workspace.trigger("files-menu", menu, files, "file-explorer-context-menu");
    else app.workspace.trigger("file-menu", menu, files[0], "file-explorer-context-menu", app.workspace.activeLeaf);
    return menu.rows();
  };
  const track = (e: Event) => { app.lastEvent = e; };
  for (const x of ["click", "keydown", "contextmenu"]) window.addEventListener(x, track, true);
  createRoot(() => {
    let was: string | null = null;
    createEffect(on(activePath, () => queueMicrotask(() => {
      app.workspace.trigger("active-leaf-change", app.workspace.activeLeaf);
      const f = app.workspace.getActiveFile();
      if (f && f.path !== was) { was = f.path; app.workspace.trigger("file-open", f); }
    }), { defer: true }));
    createEffect(on(() => paneIds().map((id) => `${id}:${paneActive(id)}`).join("|") + everyTab().join("|") + JSON.stringify(profile.noteModes), () => queueMicrotask(() => app.workspace.trigger("layout-change")), { defer: true }));
    createEffect(on(() => [settings.appearance.theme, pref("obsidianMode")], () => queueMicrotask(() => app.workspace.trigger("css-change")), { defer: true }));
  });
  window.addEventListener("resize", () => app.workspace.trigger("resize"));
  window.addEventListener("beforeunload", () => { app.workspace.trigger("quit", { add: () => undefined, addPromise: () => undefined }); stop(); });
  window.addEventListener("nosidian:css", () => app.workspace.trigger("css-change"));
  refreshEditors();
  return app;
}
export { TFolder, addIcon, normalizePath, stringifyYaml, withEditor };
