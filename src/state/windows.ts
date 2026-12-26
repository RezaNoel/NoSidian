// Notes in windows of their own. Such a window is the whole app with its
// panels closed and one note open (`?pop=<path>`); it saves notes and app data
// like the main window, but leaves the tabs and the layout to it. The windows
// tell each other what they saved.
import { flushAll } from "./flush";

const params = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
/** The note this window was opened for; null in the main window. */
export const popPath: string | null = params.get("pop");
const inApp = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window && !/Android|iPhone|iPad/i.test(navigator.userAgent);
export const canPopOut = () => typeof window !== "undefined" && !/Android|iPhone|iPad/i.test(navigator.userAgent);

export async function openInWindow(path: string): Promise<void> {
  // The new window reads the files, so what was typed last has to be there.
  await flushAll();
  if (inApp) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("open_note_window", { path, title: path.split("/").pop()!.replace(/\.md$/i, "") });
    return;
  }
  const url = new URL(location.href);
  url.search = `?pop=${encodeURIComponent(path)}`;
  url.hash = "";
  window.open(url, "_blank", "popup,width=900,height=760");
}

export type WindowNews = { note: string } | { doc: string };
const me = Math.random().toString(36).slice(2);
const channel = typeof BroadcastChannel !== "undefined" && !inApp ? new BroadcastChannel("nosidian-windows") : null;
const listeners: ((n: WindowNews) => void)[] = [];
const hear = (d: { from: string; news: WindowNews }) => { if (d.from !== me) for (const fn of listeners) fn(d.news); };

let started = false;
export function onWindowNews(fn: (n: WindowNews) => void): void {
  listeners.push(fn);
  if (started) return;
  started = true;
  if (channel) channel.onmessage = (e) => hear(e.data as { from: string; news: WindowNews });
  if (inApp) void import("@tauri-apps/api/event").then(({ listen }) => listen<{ from: string; news: WindowNews }>("nosidian-window-news", (e) => hear(e.payload)));
}
/** Tell the other windows that a note or a document was written. */
export function tellWindows(news: WindowNews): void {
  channel?.postMessage({ from: me, news });
  if (inApp) void import("@tauri-apps/api/event").then(({ emit }) => emit("nosidian-window-news", { from: me, news })).catch(() => undefined);
}
