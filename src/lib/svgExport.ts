// Save an on-screen SVG as a standalone .svg or .png: styles that come from
// the app's CSS (theme colours, fonts) are copied onto the elements, so the
// file looks the same outside the app.
import { backend } from "../backend";

const PROPS = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-opacity", "stroke-dasharray", "stroke-linecap", "stroke-linejoin", "opacity", "font-size", "font-family", "font-weight", "font-style", "color", "text-anchor", "dominant-baseline"];

export interface SvgBox { x: number; y: number; width: number; height: number }

/** Copy of `svg` with inline styles, cropped to `box` (world units) plus a margin. */
export function standaloneSvg(svg: SVGSVGElement, box: SvgBox, opts: { background?: string; margin?: number; transformRoot?: Element | null } = {}): string {
  const m = opts.margin ?? 24;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const src = [svg, ...svg.querySelectorAll("*")];
  const dst = [clone, ...clone.querySelectorAll("*")];
  src.forEach((el, i) => {
    const out = dst[i] as SVGElement;
    if (!(out instanceof SVGElement)) return;
    const cs = getComputedStyle(el);
    const style = PROPS.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(";");
    out.setAttribute("style", style);
    out.removeAttribute("class");
  });
  // Drop the pan and zoom: the export shows the whole drawing at scale 1.
  const rootIndex = opts.transformRoot ? src.indexOf(opts.transformRoot) : -1;
  if (rootIndex > 0) dst[rootIndex].removeAttribute("transform");
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("viewBox", `${box.x - m} ${box.y - m} ${box.width + m * 2} ${box.height + m * 2}`);
  clone.setAttribute("width", String(Math.ceil(box.width + m * 2)));
  clone.setAttribute("height", String(Math.ceil(box.height + m * 2)));
  clone.removeAttribute("style");
  if (opts.background) {
    const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    bg.setAttribute("x", String(box.x - m)); bg.setAttribute("y", String(box.y - m));
    bg.setAttribute("width", String(box.width + m * 2)); bg.setAttribute("height", String(box.height + m * 2));
    bg.setAttribute("fill", opts.background);
    clone.insertBefore(bg, clone.firstChild);
  }
  return new XMLSerializer().serializeToString(clone);
}

/** Render SVG text to PNG bytes at `scale`. */
export async function svgToPng(svgText: string, scale = 2): Promise<Uint8Array> {
  const url = URL.createObjectURL(new Blob([svgText], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("svg")); img.src = url; });
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.width * scale));
    c.height = Math.max(1, Math.round(img.height * scale));
    const ctx = c.getContext("2d")!;
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
    return new Uint8Array(await (blob ?? new Blob()).arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function saveSvgAs(kind: "svg" | "png", name: string, svgText: string): Promise<boolean> {
  if (kind === "svg") return backend.saveText(`${name}.svg`, svgText, "svg");
  return backend.saveBytes(`${name}.png`, await svgToPng(svgText), "png");
}

export const themeBackground = () => getComputedStyle(document.documentElement).getPropertyValue("--bg-primary").trim() || "#16181d";
