// Links in notes that belong to an app: this one's own (and Obsidian's) are
// answered here, the ones of other apps go to the system.
import { backend } from "../backend";
import { APPS } from "../lib/appUri";

export const APP_LINK = new RegExp(`^(?:${APPS}):`, "i");

/** Open an app's link; false when it is another kind of address. */
export function openAppLink(href: string): boolean {
  if (!APP_LINK.test(href)) return false;
  if (/^(?:obsidian|nosidian):/i.test(href)) window.dispatchEvent(new CustomEvent("nosidian:uri", { detail: href }));
  else void backend.openUrl(href);
  return true;
}
