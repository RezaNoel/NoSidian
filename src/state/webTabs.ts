// Web viewer tabs: a web page open in a tab beside the notes. The tab's path
// is `app:web:<id>`; its address and title live in a small vault document
// that stays on this device.
import { t } from "../i18n";
import { vaultDoc } from "./persist";

export interface WebTab { url: string; title: string }
interface WebDoc { tabs: Record<string, WebTab>; recent: WebTab[] }

export const webDoc = vaultDoc<WebDoc>("web-tabs", () => ({ tabs: {}, recent: [] }));

const PREFIX = "app:web:";
const RECENT_MAX = 12;
export const isWebTab = (path: string) => path.startsWith(PREFIX);
export const webTabId = (path: string) => path.slice(PREFIX.length);
export const webTabPath = (id: string) => PREFIX + id;
export const webTab = (path: string): WebTab | undefined => webDoc.state.tabs[webTabId(path)];

export const hostOf = (url: string): string => {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
};

export function webTabTitle(path: string): string {
  const w = webTab(path);
  return w?.url ? w.title || hostOf(w.url) : t("web-new-tab");
}

/** What was typed in the address field as an address: a web address, or a search for the words. */
export function toAddress(typed: string, search: string): string | null {
  const s = typed.trim();
  if (!s) return null;
  if (/^https?:\/\/\S+$/i.test(s)) return s;
  // Any other scheme (file:, javascript:) is never opened; `localhost:3000` is not a scheme.
  if (/^[a-z][\w+.-]*:(?!\d)/i.test(s) && !/\s/.test(s)) return null;
  if (!/\s/.test(s) && (/^[^/?#]+\.[a-z\u0080-\uffff]{2,}(?::\d+)?(?:[/?#]|$)/i.test(s) || /^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/|$)/i.test(s)))
    return `${/^(localhost|\d)/.test(s) ? "http" : "https"}://${s}`;
  return search.replace("%s", encodeURIComponent(s));
}

export function addWebTab(url: string): string {
  const id = Math.random().toString(36).slice(2, 10);
  webDoc.update((d) => { d.tabs[id] = { url, title: "" }; });
  return webTabPath(id);
}

/** The page in a tab went somewhere else, or its title arrived. */
export function updateWebTab(path: string, change: Partial<WebTab>): void {
  const id = webTabId(path);
  const cur = webDoc.state.tabs[id];
  if (!cur || Object.entries(change).every(([k, v]) => cur[k as keyof WebTab] === v)) return;
  webDoc.update((d) => {
    Object.assign(d.tabs[id], change);
    const { url, title } = d.tabs[id];
    if (url && title) d.recent = [{ url, title }, ...d.recent.filter((r) => r.url !== url)].slice(0, RECENT_MAX);
  });
}

/** Forget the addresses of tabs that are no longer open. */
export function pruneWebTabs(open: string[]): void {
  const keep = new Set(open.filter(isWebTab).map(webTabId));
  if (Object.keys(webDoc.state.tabs).some((id) => !keep.has(id)))
    webDoc.update((d) => { for (const id of Object.keys(d.tabs)) if (!keep.has(id)) delete d.tabs[id]; });
}
