// A footnote opened beside its reference (click or tap): a small card with
// the note's rendered text that closes on Escape, a click elsewhere or scroll.
let open: { el: HTMLElement; close: () => void } | null = null;

export function closeFootnote(): void {
  open?.close();
}

/** Show `html` (already sanitized) in a card next to `anchor`; `jump` goes to the full list. */
export function showFootnote(anchor: HTMLElement, html: string, label: string, jump?: { text: string; run: () => void }): void {
  const again = open?.el.dataset.for === anchor.id && anchor.id;
  closeFootnote();
  if (again) return; // a second click on the same reference closes it
  const card = document.createElement("div");
  card.className = "fn-pop markdown-body";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", label);
  card.dir = "auto";
  card.dataset.for = anchor.id;
  card.innerHTML = html;
  for (const b of card.querySelectorAll(".fn-back")) b.remove();
  if (jump) {
    const a = document.createElement("button");
    a.type = "button";
    a.className = "link-btn fn-pop-jump";
    a.textContent = jump.text;
    a.addEventListener("click", () => { closeFootnote(); jump.run(); });
    card.append(a);
  }
  document.body.append(card);
  const r = anchor.getBoundingClientRect();
  const w = Math.min(360, window.innerWidth - 16);
  card.style.maxInlineSize = `${w}px`;
  const cw = card.offsetWidth, ch = card.offsetHeight;
  const left = Math.max(8, Math.min(window.innerWidth - cw - 8, r.left + r.width / 2 - cw / 2));
  const below = r.bottom + 6 + ch <= window.innerHeight - 8;
  card.style.left = `${left}px`;
  card.style.top = `${below ? r.bottom + 6 : Math.max(8, r.top - ch - 6)}px`;

  const onDown = (e: Event) => { if (!card.contains(e.target as Node) && e.target !== anchor && !anchor.contains(e.target as Node)) closeFootnote(); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { closeFootnote(); anchor.focus(); } };
  const onScroll = (e: Event) => { if (!card.contains(e.target as Node)) closeFootnote(); };
  document.addEventListener("pointerdown", onDown, true);
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("scroll", onScroll, true);
  window.addEventListener("resize", closeFootnote);
  open = {
    el: card,
    close: () => {
      card.remove();
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", closeFootnote);
      open = null;
    },
  };
}
