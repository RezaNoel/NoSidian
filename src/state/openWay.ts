// Where the note behind a click opens: here, or with Ctrl in a new tab, with
// Ctrl+Alt beside this pane, with Ctrl+Alt+Shift in a window of its own. The
// middle button is a new tab. Asked by openNote, so every link and list has it.
export type Way = "here" | "tab" | "beside" | "window";

let last: { way: Way; at: number } = { way: "here", at: 0 };
const wayOf = (e: MouseEvent | KeyboardEvent): Way => {
  const mod = e.ctrlKey || e.metaKey;
  return !mod ? "here" : e.altKey ? (e.shiftKey ? "window" : "beside") : "tab";
};

/** The way of the click that is being handled now. Links that wait for a file ask a moment later. */
export function clickWay(): Way {
  return Date.now() - last.at < 900 ? last.way : "here";
}

const OPENS = "a.wikilink, a[data-target], .cm-lp-link, .list-row, .line-match, .tree-row:not(.folder)";

export function installOpenWays(): () => void {
  const click = (e: MouseEvent) => { last = { way: wayOf(e), at: Date.now() }; };
  const key = (e: KeyboardEvent) => { if (e.key === "Enter") last = { way: wayOf(e), at: Date.now() }; else last.at = 0; };
  const middle = (e: MouseEvent) => {
    const el = e.button === 1 ? (e.target as HTMLElement).closest?.<HTMLElement>(OPENS) : null;
    if (!el) return;
    e.preventDefault();
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true, clientX: e.clientX, clientY: e.clientY }));
  };
  // The middle button would start scrolling instead.
  const down = (e: MouseEvent) => { if (e.button === 1 && (e.target as HTMLElement).closest?.(OPENS)) e.preventDefault(); };
  window.addEventListener("click", click, true);
  window.addEventListener("mousedown", down, true);
  window.addEventListener("keydown", key, true);
  window.addEventListener("auxclick", middle);
  return () => {
    window.removeEventListener("click", click, true);
    window.removeEventListener("mousedown", down, true);
    window.removeEventListener("keydown", key, true);
    window.removeEventListener("auxclick", middle);
  };
}
