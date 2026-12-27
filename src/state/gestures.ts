// Finger gestures on phones: swipe across the page for the sidebars, pull
// down from the top of it for a command the person picks.
import { createSignal } from "solid-js";
import { swipeOf } from "../core/bars";
import { runCommand } from "./commands";
import { pref } from "./prefs";
import { drawer, isMobile, setDrawer } from "./ui";

/** How far the page is pulled down, 0 to 1; 1 runs the command when let go. */
export const [pull, setPull] = createSignal(0);
const PULL = 100;

/** Things that use the finger themselves: boards, graphs, sliders, players and rows that scroll sideways. */
const OWN = "canvas, input, select, video, audio, iframe, .board, .graph-view, .mindmap, .lightbox, .modal-scrim, .context-menu, .resize-handle, [draggable=true], [data-noswipe]";

function scrollsSideways(el: Element | null, root: Element): boolean {
  for (let e = el; e && e !== root; e = e.parentElement) {
    if (e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true;
  }
  return false;
}
function atTop(el: Element | null, root: Element): boolean {
  for (let e = el; e && e !== root.parentElement; e = e.parentElement) if (e.scrollTop > 0) return false;
  return true;
}

/** Watch `root` (the workspace). Returns a function that stops. */
export function installGestures(root: HTMLElement): () => void {
  let from: { x: number; y: number; at: number; top: boolean } | null = null;
  const start = (e: TouchEvent) => {
    from = null;
    const target = e.target as Element | null;
    if (!isMobile() || e.touches.length !== 1 || !target || target.closest(OWN) || scrollsSideways(target, root)) return;
    if (!document.getSelection()?.isCollapsed) return;
    // A finger on the bars or in a drawer only swipes; pulling is for the page.
    const page = !!target.closest("#main") && drawer() === "none" && !!pref("pullDown");
    from = { x: e.touches[0].clientX, y: e.touches[0].clientY, at: Date.now(), top: page && atTop(target, root) };
  };
  const move = (e: TouchEvent) => {
    if (!from) return;
    if (e.touches.length !== 1) { from = null; setPull(0); return; }
    const dx = Math.abs(e.touches[0].clientX - from.x), dy = e.touches[0].clientY - from.y;
    setPull(from.top && dy > 24 && dy > dx * 2 ? Math.min(1, dy / PULL) : 0);
  };
  const end = (e: TouchEvent) => {
    const f = from;
    from = null;
    setPull(0);
    if (!f || e.type === "touchcancel") return;
    const p = e.changedTouches[0];
    // A long press that selected text is not a swipe.
    if (!document.getSelection()?.isCollapsed) return;
    const kind = swipeOf(p.clientX - f.x, p.clientY - f.y, Date.now() - f.at, document.documentElement.dir === "rtl", f.top);
    if (kind === "down") { runCommand(pref("pullDown")); return; }
    if (!kind || !pref("swipeSidebars")) return;
    const open = drawer();
    if (kind === "forward") setDrawer(open === "right" ? "none" : open === "none" ? "left" : open);
    else setDrawer(open === "left" ? "none" : open === "none" ? "right" : open);
  };
  const on = { passive: true } as const;
  root.addEventListener("touchstart", start, on);
  root.addEventListener("touchmove", move, on);
  root.addEventListener("touchend", end, on);
  root.addEventListener("touchcancel", end, on);
  return () => {
    root.removeEventListener("touchstart", start);
    root.removeEventListener("touchmove", move);
    root.removeEventListener("touchend", end);
    root.removeEventListener("touchcancel", end);
  };
}
