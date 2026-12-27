import { msg } from "./shared";
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
/** Put the browser's language on the page. */
export function words(root: ParentNode = document): void {
  document.documentElement.dir = chrome.i18n.getMessage("@@bidi_dir");
  document.documentElement.lang = chrome.i18n.getUILanguage();
  for (const el of root.querySelectorAll<HTMLElement>("[data-text]")) el.textContent = msg(el.dataset.text!);
  for (const el of root.querySelectorAll<HTMLElement>("[data-label]")) { el.setAttribute("aria-label", msg(el.dataset.label!)); el.title = msg(el.dataset.label!); if ("placeholder" in el) el.setAttribute("placeholder", msg(el.dataset.label!)); }
}
