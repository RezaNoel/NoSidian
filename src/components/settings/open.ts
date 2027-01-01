// Opening the settings window, apart from the window itself: its code (every
// settings page) is loaded only when somebody opens it.
import { createSignal } from "solid-js";
import { isMobile, setOverlay } from "../../state/ui";
import type { TabId } from "./entries";
import { categoryOf, type CategoryId } from "./sections";

/** Older code and commands still ask for the previous tab names. */
const LEGACY: Record<string, TabId> = { general: "you", workspace: "appearance", pet: "companion", mcp: "ai", modules: "features", developer: "advanced" };

export const [tab, setTab] = createSignal<CategoryId>("appearance");
/** Phones show the list of sections first; a section opens its own page. */
export const [mobileDetail, setMobileDetail] = createSignal(false);
/** Bring a section's heading into view once its category is showing. */
export function revealSection(id: string, tries = 120): void {
  requestAnimationFrame(() => {
    const el = document.getElementById(`ssec-${id}`);
    // The window's code may still be loading the first time.
    if (!el) { if (tries > 0) revealSection(id, tries - 1); return; }
    const box = el.closest(".settings-scroll")!;
    box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top;
  });
}
/** Open settings at a category or at any section (old tab names work too). */
export function openSettings(at?: TabId | CategoryId | string): void {
  // The general settings button opens the list of sections on phones.
  if (at === "home") at = isMobile() ? undefined : "appearance";
  setMobileDetail(!!at);
  if (at) {
    const id = LEGACY[at] ?? at;
    const cat = categoryOf(id as TabId);
    setTab(cat.id);
    if (cat.sections.length > 1 && cat.id !== id) revealSection(id);
  }
  setOverlay("settings");
}
