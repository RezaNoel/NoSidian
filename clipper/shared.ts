import { address, DEFAULTS, type Draft, type Page, type Prefs } from "./note";
export const msg = (k: string): string => chrome.i18n.getMessage(k) || k;
export const loadPrefs = async (): Promise<Prefs> => { const p = { ...DEFAULTS, ...((await chrome.storage.sync.get("prefs")).prefs as Partial<Prefs> | undefined) }; return p.templates.length ? p : { ...p, templates: DEFAULTS.templates }; };
export const savePrefs = (prefs: Prefs): Promise<void> => chrome.storage.sync.set({ prefs });

/** What the page has to give; rejects on pages the browser keeps for itself. */
export async function readPage(tabId: number): Promise<Page> {
  const target = { tabId };
  await chrome.scripting.executeScript({ target, files: ["marker.js"] });
  // Marks from an earlier visit are read from storage first.
  await new Promise((r) => setTimeout(r, 60));
  await chrome.scripting.executeScript({ target, files: ["page.js"] });
  const [{ result }] = await chrome.scripting.executeScript({ target, func: () => (globalThis as unknown as { __nosidianPage: Promise<unknown> }).__nosidianPage });
  if (!result) throw new Error("no page");
  return result as Page;
}
export const toggleMarker = async (tabId: number): Promise<void> => {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["marker.js"] });
  await chrome.scripting.executeScript({ target: { tabId }, func: () => (globalThis as unknown as { __nosidianMarker: { toggle: () => void } }).__nosidianMarker.toggle() });
};
/** Hand a note to the app. The page stays where it is: the address opens a program. */
export async function send(tabId: number, d: Draft, copy: (text: string) => Promise<unknown>): Promise<void> {
  const { url, clipboard } = address(d);
  if (clipboard !== null) await copy(clipboard);
  await chrome.tabs.update(tabId, { url });
}
