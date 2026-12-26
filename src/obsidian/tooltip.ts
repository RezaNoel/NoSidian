/** Plugins name their buttons with `aria-label` alone; this shows that name on hover, as Obsidian does. */
export function attachTo(el: HTMLElement): void { const text = el.getAttribute("aria-label"); if (text && !el.title) el.title = text; }

let on = false;
/** Titles for everything with an `aria-label` inside a plugin's own area. */
export function watchTooltips(): void {
  if (on) return;
  on = true;
  document.addEventListener("pointerover", (e) => { const el = (e.target as Element | null)?.closest?.<HTMLElement>(".ob-scope [aria-label]"); if (el) attachTo(el); }, { passive: true });
}
