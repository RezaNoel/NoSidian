// Which panel stands in which sidebar, in what order.
import { pluginPanes } from "../obsidian/hooks";
import { moduleIsOn } from "./modulesOn";
import type { ModuleId, PanelId, WorkspaceProfile } from "./types";
import { isDesktopApp, isMobile } from "./ui";
import { profile, updateProfile } from "./workspace";

export type SideName = "left" | "right";
export const LEFT_PANELS = ["files", "recent", "search", "starred", "calendar"] as const;
export const RIGHT_PANELS = ["links", "outline", "footnotes", "focus", "history", "srs", "graph"] as const;
/** Panels of a feature go with it. */
const PANEL_MODULE: Record<string, ModuleId> = { calendar: "daily-calendar", recent: "recent-files", focus: "zen-focus", srs: "flashcards", graph: "knowledge-graph" };
const pluginSide = (id: string) => pluginPanes().find((x) => x.side !== "main" && `view:${x.type}` === id)?.side as SideName | undefined;
const home = (id: PanelId): SideName => pluginSide(id) ?? ((LEFT_PANELS as readonly string[]).includes(id) ? "left" : "right");

export const sideOf = (id: PanelId, p: WorkspaceProfile = profile): SideName => p.sidePanels?.[id] ?? home(id);
export const notePanel = (path: string): PanelId => `note:${path}`;
export const panelNote = (id: PanelId): string | null => (id.startsWith("note:") ? id.slice(5) : null);

/** A sidebar's panels in the person's order, hidden ones included. */
export function panelsOn(side: SideName, p: WorkspaceProfile = profile): PanelId[] {
  const all: PanelId[] = [...LEFT_PANELS, ...RIGHT_PANELS, ...(p.sideNotes ?? []).map(notePanel), ...pluginPanes().filter((x) => x.side !== "main").map((x): PanelId => `view:${x.type}`)].filter((id) => sideOf(id, p) === side && (!PANEL_MODULE[id] || moduleIsOn(PANEL_MODULE[id])));
  const order = ((side === "left" ? p.topTabs : p.rightTabs) ?? []).filter((id): id is PanelId => all.includes(id as PanelId));
  return [...order, ...all.filter((id) => !order.includes(id))];
}

/** The panel a sidebar shows: the chosen one, or its first when that one moved away. */
export function shownPanel(side: SideName): PanelId | undefined {
  const want = side === "left" ? profile.leftTab : profile.rightTab;
  if (want.startsWith("view:") && !pluginSide(want)) return panelsOn(side)[0];
  return sideOf(want) === side && (!PANEL_MODULE[want] || moduleIsOn(PANEL_MODULE[want])) && (!panelNote(want) || profile.sideNotes?.includes(panelNote(want)!)) ? want : panelsOn(side)[0];
}
export const panelOpen = (id: PanelId) => profile.panels[sideOf(id)] && shownPanel(sideOf(id)) === id;

/** Show a panel wherever it stands. */
export function showPanel(id: PanelId): void {
  updateProfile((p) => {
    const side = sideOf(id, p);
    p.panels[side] = true;
    if (side === "left") p.leftTab = id; else p.rightTab = id;
  });
}
/** Show a panel, or close its sidebar when it is showing already. */
export function togglePanel(id: PanelId): void {
  if (panelOpen(id)) updateProfile((p) => { p.panels[sideOf(id, p)] = false; });
  else showPanel(id);
}

/** Move a panel to a sidebar, before another one there or to the end. */
export function movePanel(id: PanelId, side: SideName, before?: PanelId): void {
  updateProfile((p) => {
    const list = panelsOn(side, p).filter((x) => x !== id);
    list.splice(before && list.includes(before) ? list.indexOf(before) : list.length, 0, id);
    p.sidePanels = { ...p.sidePanels, [id]: side };
    if (home(id) === side) delete p.sidePanels[id];
    if (side === "left") { p.topTabs = list; p.topTabsHidden = (p.topTabsHidden ?? []).filter((x) => x !== id); p.leftTab = id; } else { p.rightTabs = list; p.rightTab = id; }
    p.panels[side] = true;
  });
}
export const canMovePanels = () => isDesktopApp || !isMobile();

/** Keep a note in the sidebar, next to the panels. */
export function keepInSidebar(path: string): void {
  updateProfile((p) => { p.sideNotes = [...(p.sideNotes ?? []).filter((x) => x !== path), path]; });
  showPanel(notePanel(path));
}
export function dropSideNote(path: string): void {
  updateProfile((p) => {
    p.sideNotes = (p.sideNotes ?? []).filter((x) => x !== path);
    if (p.sidePanels) delete p.sidePanels[notePanel(path)];
  });
}
/** Renames and deletions; null for a path that is gone. */
export function mapSideNotes(p: WorkspaceProfile, to: (path: string) => string | null): void {
  if (!p.sideNotes?.length) return;
  const id = (x: string) => { const n = panelNote(x as PanelId); const t = n === null ? null : to(n); return n === null ? x : t === null ? null : `note:${t}`; };
  const ids = (xs?: string[]) => xs?.map(id).filter((x): x is string => x !== null);
  p.sideNotes = p.sideNotes.map(to).filter((x): x is string => x !== null);
  p.topTabs = ids(p.topTabs);
  p.rightTabs = ids(p.rightTabs);
  p.leftTab = (id(p.leftTab) ?? "files") as PanelId;
  p.rightTab = (id(p.rightTab) ?? "links") as PanelId;
  if (p.sidePanels) p.sidePanels = Object.fromEntries(Object.entries(p.sidePanels).flatMap(([k, v]) => { const n = id(k); return n ? [[n, v]] : []; }));
}
