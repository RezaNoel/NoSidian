import { draft, pickTemplate } from "./note";
import { loadPrefs, msg, readPage, send, toggleMarker } from "./shared";

/** Save the page as its template says, without the popup. */
async function quick(tab: { id: number; url: string }): Promise<void> {
  try {
    const page = await readPage(tab.id), prefs = await loadPrefs();
    await send(tab.id, draft(pickTemplate(prefs.templates, page.url), page, prefs), (text) => chrome.scripting.executeScript({
      target: { tabId: tab.id }, args: [text],
      func: async (s: string) => {
        try { await navigator.clipboard.writeText(s); } catch {
          const box = Object.assign(document.createElement("textarea"), { value: s });
          document.body.append(box); box.select(); document.execCommand("copy"); box.remove();
        }
      },
    }));
  } catch {
    // The browser's own pages cannot be read.
    await chrome.action.setBadgeText({ tabId: tab.id, text: "!" }).catch(() => undefined);
  }
}
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "quick", title: msg("save"), contexts: ["page", "selection", "link", "image"] });
    chrome.contextMenus.create({ id: "highlight", title: msg("highlight"), contexts: ["page", "selection"] });
  });
});
chrome.contextMenus.onClicked.addListener((info: { menuItemId: string }, tab: { id: number; url: string }) => void (info.menuItemId === "highlight" ? toggleMarker(tab.id) : quick(tab)));
chrome.commands.onCommand.addListener(async (command: string, given?: { id: number; url: string }) => {
  const tab = given ?? (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (command === "quick") await quick(tab);
  if (command === "highlight") await toggleMarker(tab.id).catch(() => undefined);
});
