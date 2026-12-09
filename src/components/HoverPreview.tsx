// Hold Ctrl over a note or a canvas in the explorer (or a link) to see a
// small preview beside the mouse. A canvas shows a picture of the board.
import { Show, createResource, createRoot, createSignal, onCleanup, onMount } from "solid-js";
import { Portal } from "solid-js/web";
import { backend } from "../backend";
import { contents } from "../state/vault";
import { noteTitle } from "../lib/markdown";
import { t } from "../i18n";

interface Hover { path: string; x: number; y: number }

const st = createRoot(() => {
  const [over, setOver] = createSignal<Hover | null>(null);
  const [ctrl, setCtrl] = createSignal(false);
  return { over, setOver, ctrl, setCtrl };
});

/** Rows call these on mouse move and leave. */
export function hoverRow(e: MouseEvent, path: string): void {
  if (!/\.(md|canvas)$/i.test(path)) { st.setOver(null); return; }
  st.setOver({ path, x: e.clientX, y: e.clientY });
  st.setCtrl(e.ctrlKey || e.metaKey);
}
export const leaveRow = () => st.setOver(null);

const plain = (md: string) =>
  md.replace(/^---\n[\s\S]*?\n---\n?/, "")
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
  const shown = () => (st.ctrl() ? st.over() : null);
  const [text] = createResource(
    () => shown()?.path,
    async (path) => {
      const raw = contents[path] ?? (await backend.read(path).catch(() => ""));
      if (!/\.canvas$/i.test(path)) return { text: plain(raw).slice(0, 900), svg: "" };
      const [{ boardSvg }, { parseBoard }] = await Promise.all([import("./canvas/CanvasView"), import("../core/canvasDoc")]);
      const svg = boardSvg(parseBoard(raw), getComputedStyle(document.documentElement));
      return { text: "", svg: svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : "" };
    },
  );
  return (
    <Show when={shown()}>
      {(h) => {
        const pos = () => {
          const w = 320, hgt = 260, pad = 14;
          const left = h().x + pad + w > window.innerWidth ? h().x - w - pad : h().x + pad;
          const top = Math.min(h().y + pad, window.innerHeight - hgt - 8);
          return { left: `${Math.max(8, left)}px`, top: `${Math.max(8, top)}px` };
        };
        return (
          <Portal>
            <div class="hover-preview glass-modal" style={pos()} aria-hidden="true">
              <strong dir="auto">{noteTitle(h().path)}</strong>
              <Show when={text()?.svg} fallback={<p dir="auto">{text()?.text || (/\.canvas$/i.test(h().path) && text() ? t("canvas-empty-export") : "…")}</p>}>
                <img class="hover-board" src={text()!.svg} alt="" />
              </Show>
            </div>
          </Portal>
        );
      }}
    </Show>
  );
}
