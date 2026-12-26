// Where the app meets Obsidian plugins: the lists they add to. This file is
// small on purpose, since the app loads it always and the rest of this folder
// only once a plugin is turned on.
import type { Extension } from "@codemirror/state";
import { createRoot, createSignal } from "solid-js";
import type { MenuItem } from "../components/ContextMenu";

export type Processor = (el: HTMLElement, path: string, root: HTMLElement) => void | Promise<void>;
export interface PluginButton { id: string; title: string; el: HTMLElement; run: (e: MouseEvent) => void }
/** A view of a plugin that stands in a sidebar or in a tab (`app:plugin:<type>`). */
export interface PluginPane { type: string; side: "left" | "right" | "main"; title: () => string; icon: (el: HTMLElement) => void; mount: (host: HTMLElement) => () => void }

const s = createRoot(() => {
  const [editor, setEditor] = createSignal<(path: string) => Extension>(() => []);
  const [ribbon, setRibbon] = createSignal<PluginButton[]>([]);
  const [status, setStatus] = createSignal<HTMLElement[]>([]);
  const [panes, setPanes] = createSignal<PluginPane[]>([]);
  const [reading, setReading] = createSignal(0);
  const [fileViews, setFileViews] = createSignal<Record<string, string>>({});
  return { editor, setEditor, ribbon, setRibbon, status, setStatus, panes, setPanes, reading, setReading, fileViews, setFileViews };
});

/** Editor extensions of plugins, for the note at `path`. */
export const pluginEditor = s.editor;
export const setPluginEditor = (fn: (path: string) => Extension): void => { s.setEditor(() => fn); };
export const pluginRibbon = s.ribbon;
export const setPluginRibbon = s.setRibbon;
export const pluginStatus = s.status;
export const setPluginStatus = s.setStatus;
export const pluginPanes = s.panes;
export const setPluginPanes = s.setPanes;

/** Changes when rendered notes have to be drawn again because a plugin came or went. */
export const readingRev = s.reading;
export const redrawReading = (): void => { s.setReading((n) => n + 1); };

/** What the person or a plugin chose to show a file as: a plugin's view, or "markdown". */
export const fileViews = s.fileViews;
export const showFileAs = (path: string, type: string): void => { s.setFileViews((m) => ({ ...m, [path]: type })); };

export const hooks: {
  /** Runs over a rendered note. */
  process: ((root: HTMLElement, path: string) => Promise<void>) | null;
  /** Rows that plugins add to a menu. */
  menu: ((kind: "file" | "files" | "editor", paths: string[]) => MenuItem[]) | null;
  /** A code block language that a plugin draws. */
  drawsCode: ((lang: string) => boolean) | null;
  /** An obsidian:// or nosidian:// action that a plugin takes. */
  protocol: ((action: string, params: Record<string, string>) => boolean) | null;
  /** The plugin view that shows a file, when one does. */
  fileView: ((path: string) => string | null) | null;
  /** Lets plugins see a key first; true when they take it. */
  key: ((e: KeyboardEvent) => boolean) | null;
  openFile: ((type: string, path: string, host: HTMLElement) => () => void) | null;
} = { process: null, menu: null, drawsCode: null, protocol: null, fileView: null, key: null, openFile: null };

export const pluginMenu = (kind: "file" | "files" | "editor", paths: string[]): MenuItem[] => {
  try { return hooks.menu?.(kind, paths) ?? []; } catch (e) { console.error(e); return []; }
};
