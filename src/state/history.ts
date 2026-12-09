// Back and forward through the notes and views opened in this window, like a
// web browser or Obsidian (Ctrl+Alt+Left / Right, the mouse's side buttons,
// or the arrows in the note header).
import { createEffect, createRoot, createSignal, on } from "solid-js";
import { activePath, openNote, tree } from "./vault";
import { isAppView } from "./views";

const LIMIT = 100;

const st = createRoot(() => {
  const [list, setList] = createSignal<string[]>([]);
  const [index, setIndex] = createSignal(-1);
  let moving = false;
  createEffect(on(activePath, (path) => {
    if (!path) return;
    if (moving) { moving = false; return; }
    const cur = list()[index()];
    if (cur === path) return;
    // Opening something new drops the "forward" part, as in a browser.
    const next = [...list().slice(0, index() + 1), path].slice(-LIMIT);
    setList(next);
    setIndex(next.length - 1);
  }));
  const exists = (p: string) => isAppView(p) || tree.notes.some((n) => n.path === p);
  const go = (step: number) => {
    let i = index() + step;
    while (i >= 0 && i < list().length && !exists(list()[i])) i += step;
    if (i < 0 || i >= list().length) return;
    setIndex(i);
    moving = list()[i] !== activePath();
    openNote(list()[i]);
  };
  const canGo = (step: number) => {
    for (let i = index() + step; i >= 0 && i < list().length; i += step) if (exists(list()[i])) return true;
    return false;
  };
  return { go, canGo };
});

export const goBack = () => st.go(-1);
export const goForward = () => st.go(1);
export const canGoBack = () => st.canGo(-1);
export const canGoForward = () => st.canGo(1);

/** Mouse side buttons (back = 3, forward = 4) move through the history. */
export function installHistoryButtons(): () => void {
  const on = (e: MouseEvent) => {
    if (e.button === 3) { e.preventDefault(); goBack(); }
    else if (e.button === 4) { e.preventDefault(); goForward(); }
  };
  window.addEventListener("mouseup", on);
  return () => window.removeEventListener("mouseup", on);
}
