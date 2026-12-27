// Panes of the note area. The focused pane's tabs are the profile's openTabs,
// activeTab and pinnedTabs, so everything that works on "the open note" works
// on the focused pane. The other panes rest in `profile.layout`, and trade
// places with those fields when they get the focus.
import { createMemo, createRoot, createSignal } from "solid-js";
import { leavesOf, mapLeaves, placesOf, resizeAt, splitAt, without, type PaneLeaf, type PaneNode, type Side } from "../lib/paneTree";
import type { WorkspaceProfile } from "./types";
import { isMobile } from "./ui";
import { addWebTab, isWebTab, webTab } from "./webTabs";
import { profile, updateProfile } from "./workspace";

const FIRST = "main";
const rootOf = (p: WorkspaceProfile): PaneNode => p.layout ?? { id: p.pane ?? FIRST, tabs: [], active: null };
const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

export const focusedPane = () => profile.pane ?? FIRST;

const derived = createRoot(() => {
  const places = createMemo(() => placesOf(rootOf(profile)));
  const ids = createMemo<string[]>((was) => { const now = isMobile() ? [focusedPane()] : [...places().panes.keys()]; return was && was.join() === now.join() ? was : now; }, []);
  return { places, ids };
});
/** Panes in view; phones show only the focused one. */
export const paneIds = derived.ids;
export const panePlaces = derived.places;
export const manyPanes = () => paneIds().length > 1;

/** A pane as it is now. */
export function paneNow(id: string): PaneLeaf {
  const rest = leavesOf(rootOf(profile)).find((l) => l.id === id);
  if (id === focusedPane()) return { id, tabs: profile.openTabs, active: profile.activeTab, pins: profile.pinnedTabs ?? [], stacked: rest?.stacked };
  return rest ?? { id, tabs: [], active: null };
}
export const paneTabs = (id: string) => (id === focusedPane() ? profile.openTabs : paneNow(id).tabs);
export const paneActive = (id: string) => (id === focusedPane() ? profile.activeTab : paneNow(id).active);

/** Put the focused pane's tabs back into the layout. */
function settle(p: WorkspaceProfile): PaneNode {
  const id = p.pane ?? FIRST;
  return mapLeaves(plain(rootOf(p)), (l) => (l.id === id ? { ...l, tabs: [...p.openTabs], active: p.activeTab, pins: [...(p.pinnedTabs ?? [])] } : l));
}
function take(p: WorkspaceProfile, root: PaneNode, id: string): void {
  const l = leavesOf(root).find((x) => x.id === id) ?? leavesOf(root)[0];
  p.pane = l.id;
  p.openTabs = [...l.tabs];
  p.activeTab = l.active && l.tabs.includes(l.active) ? l.active : l.tabs[l.tabs.length - 1] ?? null;
  p.pinnedTabs = [...(l.pins ?? [])];
  const only = leavesOf(root).length === 1;
  p.layout = only && !l.stacked ? undefined : root;
  if (!p.layout) p.pane = undefined;
}

export function focusPane(id: string): void {
  if (id === focusedPane() || !panePlaces().panes.has(id)) return;
  updateProfile((p) => take(p, settle(p), id));
}

const newId = () => `p${Math.random().toString(36).slice(2, 8)}`;

/** Open a new pane beside another, with one tab (or the pane's open tab again), and focus it. */
export function splitPane(side: Side, path: string | null = profile.activeTab, at = focusedPane(), moveFrom?: string): void {
  if (isMobile()) return;
  const id = newId();
  // One web page is one native view: the second pane gets a page of its own.
  if (path && !moveFrom && isWebTab(path)) path = addWebTab(webTab(path)?.url ?? "");
  updateProfile((p) => {
    let root = settle(p);
    if (moveFrom && path) root = dropTab(root, moveFrom, path);
    root = splitAt(root, at, side, { id, tabs: path ? [path] : [], active: path });
    root = prune(root, id);
    take(p, root, id);
  });
}

/** The layout without a tab in one pane. */
const dropTab = (root: PaneNode, pane: string, path: string) => mapLeaves(root, (l) => {
  if (l.id !== pane) return l;
  const i = l.tabs.indexOf(path);
  const tabs = l.tabs.filter((x) => x !== path);
  return { ...l, tabs, pins: (l.pins ?? []).filter((x) => x !== path), active: l.active === path ? tabs[Math.min(Math.max(i, 0), tabs.length - 1)] ?? null : l.active };
});
/** The layout without panes that have no tabs left, except `keep`. */
function prune(root: PaneNode, keep: string): PaneNode {
  let out = root;
  for (const l of leavesOf(root)) if (!l.tabs.length && l.id !== keep && leavesOf(out).length > 1) out = without(out, l.id) ?? out;
  return out;
}

/** Move a tab to a place in this or another pane. */
export function moveTab(path: string, from: string, to: string, index?: number): void {
  updateProfile((p) => {
    let root = settle(p);
    const source = leavesOf(root).find((l) => l.id === from);
    const pinned = !!source?.pins?.includes(path);
    const was = from === to ? source!.tabs.indexOf(path) : -1;
    root = mapLeaves(dropTab(root, from, path), (l) => {
      if (l.id !== to) return l;
      const tabs = l.tabs.filter((x) => x !== path);
      let i = index ?? tabs.length;
      if (was >= 0 && was < i) i--;
      const pins = from === to && pinned ? [...(l.pins ?? []), path] : (l.pins ?? []);
      tabs.splice(Math.max(0, Math.min(tabs.length, i)), 0, path);
      // Pinned tabs stay in front.
      return { ...l, tabs: [...tabs.filter((x) => pins.includes(x)), ...tabs.filter((x) => !pins.includes(x))], pins, active: path };
    });
    take(p, prune(root, to), to);
  });
}

/** Close a pane with its tabs. */
export function closePane(id = focusedPane()): void {
  updateProfile((p) => {
    const root = settle(p);
    const next = without(root, id);
    if (!next) return;
    const order = leavesOf(root), i = order.findIndex((l) => l.id === id);
    const near = order[i + 1] ?? order[i - 1];
    take(p, next, id === (p.pane ?? FIRST) ? near.id : p.pane ?? FIRST);
  });
}

/** Close a tab in any pane; a pane that runs empty closes too. */
export function dropPaneTab(path: string, id: string): void {
  updateProfile((p) => {
    const root = dropTab(settle(p), id, path);
    const l = leavesOf(root).find((x) => x.id === id);
    const next = l && !l.tabs.length && leavesOf(root).length > 1 ? without(root, id)! : root;
    const order = leavesOf(root), i = order.findIndex((x) => x.id === id);
    const cur = p.pane ?? FIRST;
    const kept = leavesOf(next).some((x) => x.id === cur) ? cur : (order[i + 1] ?? order[i - 1]).id;
    take(p, next, kept);
  });
}

export function setStacked(id: string, on: boolean): void {
  updateProfile((p) => {
    const root = mapLeaves(settle(p), (l) => (l.id === id ? { ...l, stacked: on || undefined } : l));
    p.pane = p.pane ?? FIRST;
    take(p, root, p.pane);
  });
}

export function resizePanes(path: number[], at: number, by: number): void {
  updateProfile((p) => { if (p.layout) p.layout = resizeAt(plain(p.layout), path, at, by); });
}

/** Rename or drop paths in every pane (files moved or deleted). `to` gives null for a path that is gone. */
export function mapPanePaths(p: WorkspaceProfile, to: (path: string) => string | null): void {
  if (!p.layout) return;
  const list = (xs: string[]) => xs.map(to).filter((x): x is string => x !== null);
  let root = mapLeaves(settle(p), (l) => {
    const tabs = list(l.tabs);
    const active = l.active === null ? null : to(l.active);
    return { ...l, tabs, pins: list(l.pins ?? []), active: active ?? tabs[0] ?? null };
  });
  root = prune(root, "");
  take(p, root, p.pane ?? FIRST);
}

/** The next pane in reading order. */
export function stepPane(by: 1 | -1): void {
  const all = paneIds();
  focusPane(all[(all.indexOf(focusedPane()) + by + all.length) % all.length]);
}

/** The note used last, also while a full-page view has the focus. */
export const lastNote = createRoot(() => createMemo<string | null>((was) => {
  const now = profile.activeTab;
  if (now && !now.startsWith("app:")) return now;
  const open = leavesOf(rootOf(profile)).flatMap((l) => (l.active && !l.active.startsWith("app:") ? [l.active] : []));
  return was && (profile.openTabs.includes(was) || open.includes(was)) ? was : open[0] ?? null;
}, null));

/** Every tab in every pane. */
export const everyTab = () => [...new Set([...profile.openTabs, ...leavesOf(rootOf(profile)).filter((l) => l.id !== focusedPane()).flatMap((l) => l.tabs)])];

/** The tab being dragged, and the pane it comes from. */
export const [tabDrag, setTabDrag] = createSignal<{ path: string; from: string } | null>(null);
