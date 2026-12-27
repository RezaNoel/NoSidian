// Hold Ctrl over a note or a canvas in the explorer to see a small preview
// beside the mouse. A canvas shows a picture of the board.
import { PathText } from "./PathText";
import { Show, createResource, createRoot, createSignal, onCleanup, onMount } from "solid-js";
import { Portal } from "solid-js/web";
import { backend } from "../backend";
import { contents } from "../state/vault";
import { sectionOf } from "../lib/anchors";
import { noteTitle } from "../lib/markdown";
import { withoutComments } from "../lib/noteParts";
import { tabTitle } from "../state/views";
import { t } from "../i18n";

interface Hover { path: string; /** The heading or block a link points to. */ frag?: string; x: number; y: number; /** From a tab: shown under it without holding Ctrl. */ tab?: boolean }

const st = createRoot(() => {
  const [over, setOver] = createSignal<Hover | null>(null);
  const [ctrl, setCtrl] = createSignal(false);
  return { over, setOver, ctrl, setCtrl };
});

/** Rows call these on mouse move and leave. */
export function hoverRow(e: MouseEvent, path: string, frag = ""): void {
  if (st.over()?.tab) return;
  if (!/\.(md|canvas)$/i.test(path)) { st.setOver(null); return; }
  st.setOver({ path, frag, x: e.clientX, y: e.clientY });
  st.setCtrl(e.ctrlKey || e.metaKey);
}
export const leaveRow = () => st.setOver(null);

let tabTimer: ReturnType<typeof setTimeout> | undefined;
/** Tabs: after a short rest of the mouse, a preview of the tab's note shows under it. */
export function hoverTab(el: HTMLElement, path: string): void {
  clearTimeout(tabTimer);
  if (st.over()?.tab) { st.setOver(null); }
  tabTimer = setTimeout(() => {
    if (!el.isConnected || !el.matches(":hover")) return;
    const r = el.getBoundingClientRect();
    st.setOver({ path, x: r.left, y: r.bottom + 2, tab: true });
  }, 450);
}
export function leaveTab(): void {
  clearTimeout(tabTimer);
  if (st.over()?.tab) st.setOver(null);
}

const plain = (md: string) =>
  withoutComments(md).replace(/\s\^[A-Za-z0-9-]+$/gm, "").replace(/^---\n[\s\S]*?\n---\n?/, "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[\[([^\]|]+)\|?([^\]]*)\]\]/g, (_: string, a: string, b: string) => b || a)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_`>~]|^\s*[-+]\s+\[[ xX]\]\s*/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

export function HoverPreview() {
  const key = (e: KeyboardEvent) => st.setCtrl(e.ctrlKey || e.metaKey);
  onMount(() => { window.addEventListener("keydown", key); window.addEventListener("keyup", key); window.addEventListener("blur", () => st.setCtrl(false)); });
  onCleanup(() => { window.removeEventListener("keydown", key); window.removeEventListener("keyup", key); });
  const shown = () => (st.over()?.tab || st.ctrl() ? st.over() : null);
  const [text] = createResource(
    () => (shown() ? `${shown()!.path}#${shown()!.frag ?? ""}` : null),
    async () => {
      const { path, frag = "" } = shown()!;
      if (/\.canvas$/i.test(path)) {
        const raw = contents[path] ?? (await backend.read(path).catch(() => ""));
        const [{ boardSvg }, { parseBoard }] = await Promise.all([import("./canvas/CanvasView"), import("../core/canvasDoc")]);
        const svg = boardSvg(parseBoard(raw), getComputedStyle(document.documentElement));
        return svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : "";
      }
      if (!/\.md$/i.test(path)) return "";
      const src = contents[path] ?? (await backend.read(path).catch(() => ""));
      const text = plain(sectionOf(src, frag) ?? src);
      // A first line that only repeats the title is left out.
      const title = noteTitle(path).trim();
      return (text.split("\n")[0].trim() === title ? text.slice(text.indexOf("\n") + 1).trim() : text).slice(0, 900);
    },
  );
  return (
    <Show when={shown()}>
      {(h) => {
        const pos = () => {
          const w = 320, hgt = 260, pad = 14;
          if (h().tab) return { left: `${Math.max(8, Math.min(h().x, window.innerWidth - w - 8))}px`, top: `${h().y + 4}px` };
          const left = h().x + pad + w > window.innerWidth ? h().x - w - pad : h().x + pad;
          const top = Math.min(h().y + pad, window.innerHeight - hgt - 8);
          return { left: `${Math.max(8, left)}px`, top: `${Math.max(8, top)}px` };
        };
        return (
          <Portal>
            <div class="hover-preview glass-modal" classList={{ "tab-preview": !!h().tab }} style={pos()} aria-hidden="true">
              <strong dir="auto">{h().tab ? tabTitle(h().path) : noteTitle(h().path)}</strong>
              <Show when={h().tab && h().path.includes("/")}><span class="hp-path" dir="auto"><PathText path={h().path.slice(0, h().path.lastIndexOf("/"))} /></span></Show>
              <Show when={/\.md$/i.test(h().path)}><p dir="auto">{text() || t("tab-preview-empty")}</p></Show>
              <Show when={/\.canvas$/i.test(h().path)}>
                <Show when={text()} fallback={<p dir="auto">{t("canvas-empty-export")}</p>}><img class="hover-board" src={text()} alt="" /></Show>
              </Show>
            </div>
          </Portal>
        );
      }}
    </Show>
  );
}
