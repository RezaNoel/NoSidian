// Workspaces: named layouts of a vault. One holds the open tabs, the panels
// with their widths, and how each open note is shown.
import { createEffect, createRoot, createSignal } from "solid-js";
import { t } from "../i18n";
import { setDynamicCommands } from "./commands";
import { isModuleOn } from "./modules";
import { vaultDoc } from "./persist";
import { settings } from "./settings";
import type { WorkspaceProfile } from "./types";
import { toast } from "./ui";
import { everyTab } from "./panes";
import { dropMissingTabs, ensureLoadedMany, tree } from "./vault";
import { isAppView } from "./views";
import { isWebTab, webDoc, webTab, webTabId, type WebTab } from "./webTabs";
import { profile, updateProfile } from "./workspace";

/** The parts of the workspace profile that make up a layout. Stars, recent notes and other data are left out on purpose. */
const LAYOUT_KEYS = ["focusProfile", "panels", "leftTab", "rightTab", "leftWidth", "rightWidth", "openTabs", "pinnedTabs", "activeTab"] as const satisfies readonly (keyof WorkspaceProfile)[];
/** Split panes and moved side panels: optional profile fields that belong to a layout too. A workspace saved without them clears them. */
const PANE_KEYS = ["layout", "pane", "sideNotes", "sidePanels", "topTabs", "topTabsHidden", "rightTabs", "rightTabsHidden"] as const;
type Layout = Pick<WorkspaceProfile, (typeof LAYOUT_KEYS)[number]> & { noteModes: WorkspaceProfile["noteModes"]; web: Record<string, WebTab>; panes?: Record<string, unknown> };
export interface SavedWorkspace { name: string; savedAt: number; layout: Layout }

export const workspaces = vaultDoc<{ list: SavedWorkspace[]; active: string | null }>("workspaces", () => ({ list: [], active: null }));
export const workspacesOn = () => isModuleOn("workspaces", settings);

const [managing, setManaging] = createRoot(() => createSignal(false));
export { managing as managingWorkspaces, setManaging as setManagingWorkspaces };

const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
export const workspaceNamed = (name: string) => workspaces.state.list.find((w) => same(w.name, name));

function currentLayout(): Layout {
  const open = new Set(everyTab());
  const all = profile as unknown as Record<string, unknown>;
  return plain({
    panes: Object.fromEntries(PANE_KEYS.filter((k) => all[k] !== undefined).map((k) => [k, all[k]])),
    ...(Object.fromEntries(LAYOUT_KEYS.map((k) => [k, profile[k]])) as Omit<Layout, "noteModes" | "web" | "panes">),
    noteModes: Object.fromEntries(Object.entries(profile.noteModes).filter(([p]) => open.has(p))),
    web: Object.fromEntries([...open].filter((p) => isWebTab(p) && webTab(p)).map((p) => [webTabId(p), webTab(p)!])),
  });
}

/** Save the layout as it is now; a workspace with this name is updated. */
export function saveWorkspace(name: string): void {
  const clean = name.trim();
  if (!clean) return;
  const next: SavedWorkspace = { name: workspaceNamed(clean)?.name ?? clean, savedAt: Date.now(), layout: currentLayout() };
  workspaces.update((d) => {
    const i = d.list.findIndex((w) => same(w.name, clean));
    if (i >= 0) d.list[i] = next; else d.list.push(next);
    d.active = next.name;
  });
  toast(t("workspace-saved", { name: next.name }));
}

export async function loadWorkspace(name: string): Promise<void> {
  const w = workspaceNamed(name);
  if (!w) return;
  const layout = plain(w.layout);
  const here = new Set(tree.notes.map((n) => n.path).concat((tree.files ?? []).map((f) => f.path)));
  const ok = (p: string) => (isWebTab(p) ? !!layout.web[webTabId(p)] : isAppView(p) || here.has(p));
  webDoc.update((d) => { Object.assign(d.tabs, layout.web); });
  const tabs = layout.openTabs.filter(ok);
  updateProfile((p) => {
    for (const k of LAYOUT_KEYS) if (layout[k] !== undefined) (p as unknown as Record<string, unknown>)[k] = layout[k];
    for (const k of PANE_KEYS) {
      if (layout.panes?.[k] !== undefined) (p as unknown as Record<string, unknown>)[k] = layout.panes[k];
      else delete (p as unknown as Record<string, unknown>)[k];
    }
    p.openTabs = tabs;
    p.pinnedTabs = (layout.pinnedTabs ?? []).filter(ok);
    p.activeTab = layout.activeTab && ok(layout.activeTab) ? layout.activeTab : tabs[0] ?? null;
    Object.assign(p.noteModes, layout.noteModes);
    dropMissingTabs(p);
  });
  workspaces.update((d) => { d.active = w.name; });
  toast(t("workspace-loaded", { name: w.name }));
  await ensureLoadedMany([...everyTab(), ...(profile.sideNotes ?? [])]);
}

/** Give a workspace another name; false when the name is empty or taken. */
export function renameWorkspace(name: string, to: string): boolean {
  const clean = to.trim();
  const taken = workspaceNamed(clean);
  if (!clean || (taken && taken.name !== name)) return false;
  workspaces.update((d) => {
    const w = d.list.find((x) => x.name === name);
    if (w) w.name = clean;
    if (d.active === name) d.active = clean;
  });
  return true;
}

export function deleteWorkspace(name: string): void {
  workspaces.update((d) => {
    d.list = d.list.filter((w) => w.name !== name);
    if (d.active === name) d.active = null;
  });
}

const CMD = "workspace:";
/** One command per workspace, so each can have a shortcut and shows in the palette. */
export function installWorkspaces(): void {
  createRoot(() => createEffect(() => {
    const names = workspacesOn() ? workspaces.state.list.map((w) => w.name) : [];
    setDynamicCommands(CMD, names.map((name) => ({
      id: CMD + name, label: "module-workspaces" as const, text: () => t("workspace-load-named", { name }), run: () => loadWorkspace(name),
    })));
  }));
}
