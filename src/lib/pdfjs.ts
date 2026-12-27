// Loading pdf.js once, and drawing a page with its selectable text.
import type { PDFDocumentProxy } from "pdfjs-dist";

let ready: Promise<typeof import("pdfjs-dist")> | null = null;
export function loadPdfjs() {
  ready ??= Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]).then(([lib, worker]) => {
    lib.GlobalWorkerOptions.workerSrc = worker.default;
    return lib;
  });
  return ready;
}

/** Draw page `n` into `host` at `scale`; `stale` says that the drawing is no longer wanted. */
export async function drawPage(pdf: PDFDocumentProxy, n: number, scale: number, host: HTMLElement, stale: () => boolean): Promise<void> {
  const p = await pdf.getPage(n);
  const vp = p.getViewport({ scale });
  const ratio = window.devicePixelRatio || 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(vp.width * ratio);
  canvas.height = Math.floor(vp.height * ratio);
  canvas.style.width = `${vp.width}px`;
  canvas.style.height = `${vp.height}px`;
  canvas.setAttribute("aria-hidden", "true");
  await p.render({ canvas, viewport: p.getViewport({ scale: scale * ratio }) }).promise.catch(() => undefined);
  if (stale()) return;
  const layer = document.createElement("div");
  layer.className = "textLayer";
  host.style.setProperty("--total-scale-factor", String(scale));
  host.replaceChildren(canvas, layer);
  const lib = await loadPdfjs();
  const text = new lib.TextLayer({ textContentSource: p.streamTextContent(), container: layer, viewport: vp });
  await text.render().catch(() => undefined);
  // Each piece of text knows its number, for searching and for links to a passage.
  text.textDivs.forEach((d, i) => { d.dataset.piece = String(i); });
}
