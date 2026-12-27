// Web viewer: opens pages in tabs, and drives the native web view that shows
// them in the desktop app. Phones and the browser version keep using the
// system browser, as Obsidian does on phones.
import { createEffect, createRoot, createSignal, on } from "solid-js";
import { backend } from "../backend";
import { inTauri } from "./backend";
import { isModuleOn } from "./modules";
import { pref } from "./prefs";
import { settings } from "./settings";
import { isDesktopApp } from "./ui";
import { everyTab } from "./panes";
import { openNote } from "./vault";
import { popPath } from "./windows";
import { addWebTab, isWebTab, updateWebTab, webTab, webTabId, webTabPath } from "./webTabs";

/** Not in a note's own window: pages are laid over the main one. */
export const webViewerOn = () => isDesktopApp && !popPath && isModuleOn("web-viewer", settings);

/** Open a web page in a new tab; with no address the tab asks for one. */
export function openWebTab(url = ""): void {
  openNote(addWebTab(url));
}

/** A link was clicked: the web viewer when it is on for links, else the system browser. */
export async function openWebLink(url: string): Promise<void> {
  if (/^https?:/i.test(url) && webViewerOn() && pref("webViewerLinks")) openWebTab(url);
  else await backend.openUrl(url);
}

// ---------- The native web view ----------

export interface Area { x: number; y: number; width: number; height: number }
type Action = { do: "go"; url: string } | { do: "back" | "forward" | "reload" | "stop" | "focus" | "close" };

export const hasNativeWeb = () => inTauri() && isDesktopApp && !popPath;

const st = createRoot(() => {
  const [loading, setLoading] = createSignal<Record<string, boolean>>({});
  /** Set once the system could not show a page inside the window (Wayland, for one). */
  const [failed, setFailed] = createSignal(false);
  return { loading, setLoading, failed, setFailed };
});
export const pageLoading = (id: string) => !!st.loading()[id];
export const webViewFailed = st.failed;

const invoke = async <T>(cmd: string, args: Record<string, unknown>): Promise<T> => (await import("@tauri-apps/api/core")).invoke<T>(cmd, args);
const opened = new Set<string>();
let listening: Promise<void> | null = null;

function listen(): Promise<void> {
  return (listening ??= import("@tauri-apps/api/event").then(async (m) => {
    await m.listen<{ id: string; kind: string; value: string }>("web-viewer", ({ payload: { id, kind, value } }) => {
      const path = webTabPath(id);
      if (kind === "open") openWebTab(value);
      else if (kind === "title") updateWebTab(path, { title: value });
      else if (kind === "url") {
        if (webTab(path)?.url !== value) updateWebTab(path, { url: value, title: "" });
      } else st.setLoading((s) => ({ ...s, [id]: kind === "loading" }));
    });
    // A closed tab ends its page, and so does leaving the vault.
    createRoot(() => createEffect(on(() => everyTab().filter(isWebTab).map(webTabId), (ids) => {
      for (const id of [...opened]) if (!ids.includes(id)) { opened.delete(id); void doInPage(id, { do: "close" }); }
    })));
  }));
}

// Calls run one after another: a hide sent after a show must also land after it.
let queue: Promise<unknown> = Promise.resolve();
const inOrder = <T>(fn: () => Promise<T>): Promise<T> => {
  const next = queue.then(fn, fn);
  queue = next.catch(() => undefined);
  return next;
};

/** Who shows a page now. A tab moved to another pane is shown there before the old place lets go of it. */
const owner = new Map<string, symbol>();

export function showPage(id: string, url: string, area: Area, me: symbol): Promise<void> {
  owner.set(id, me);
  opened.add(id);
  return inOrder(async () => {
    await listen();
    if (!opened.has(id)) return;
    try { await invoke("web_view_show", { id, url, area, blockAds: pref("webBlockAds") }); } catch (e) {
      console.warn(e);
      opened.delete(id);
      st.setFailed(true);
    }
  });
}
export const hidePage = (id: string, me: symbol): Promise<void> => inOrder(async () => {
  if (owner.get(id) !== me) return;
  owner.delete(id);
  await invoke<void>("web_view_hide", { id }).catch(() => undefined);
});
export const doInPage = (id: string, action: Action): Promise<void> => inOrder(() => invoke<void>("web_view_do", { id, action }).catch(() => undefined));

/** Read the address the page is at, for sites that change it without loading a page. */
export async function syncAddress(id: string): Promise<void> {
  const url = await inOrder(() => invoke<string>("web_view_url", { id }).catch(() => ""));
  const path = webTabPath(id);
  if (/^https?:/i.test(url) && webTab(path) && webTab(path)!.url !== url) updateWebTab(path, { url });
}

/** The HTML of a page: as it stands in the tab when it can be read there, else fetched again. */
export async function pageHtml(id: string, url: string): Promise<{ url: string; html: string } | null> {
  if (hasNativeWeb() && !webViewFailed()) {
    try {
      const html = await invoke<string>("web_view_html", { id });
      if (html) return { url, html };
    } catch { /* fetched below */ }
  }
  return backend.fetchPage(url);
}
