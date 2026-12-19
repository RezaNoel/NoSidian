// Save an on-screen SVG as a standalone .svg or .png: styles that come from
// the app's CSS (theme colours, fonts) are copied onto the elements, so the
// file looks the same outside the app.
import { backend } from "../backend";

const PROPS = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-opacity", "stroke-dasharray", "stroke-linecap", "stroke-linejoin", "opacity", "font-size", "font-family", "font-weight", "font-style", "color", "text-anchor", "dominant-baseline"];

/**
 * A CSS colour as plain `#rrggbb` plus a separate opacity. Messengers, image
 * viewers and design apps read SVG 1.1, which knows neither `rgb(r g b / a)`
 * nor `rgba()`, `color-mix()` or `oklch()`: written as-is those colours come
 * out black or the file is refused.
 */
export function svgPaint(color: string | undefined | null): { color: string; opacity: number } {
  const c = (color ?? "").trim();
  if (!c || c === "none" || c === "transparent") return { color: "none", opacity: 0 };
  const ctx = paintCtx();
  if (!ctx) return { color: c, opacity: 1 };
  ctx.fillStyle = "#000000";
  ctx.fillStyle = c;
  const v = String(ctx.fillStyle);
  if (v.startsWith("#")) return { color: v.slice(0, 7), opacity: 1 };
  const m = v.match(/^rgba?\(([^)]+)\)$/);
  if (!m) {
    // color(srgb ...), oklch() and the like: paint one pixel and read it back.
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    if (a === 0) return { color: "none", opacity: 0 };
    return { color: `#${[r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("")}`, opacity: Math.round((a / 255) * 1000) / 1000 };
  }
  const [r, g, b, a = "1"] = m[1].split(/[\s,/]+/).filter(Boolean);
  const hex = [r, g, b].map((x) => Math.max(0, Math.min(255, Math.round(Number(x) || 0))).toString(16).padStart(2, "0")).join("");
  const alpha = Math.max(0, Math.min(1, Number(a)));
  return { color: `#${hex}`, opacity: Number.isFinite(alpha) ? Math.round(alpha * 1000) / 1000 : 1 };
}

let paintCanvas: CanvasRenderingContext2D | null | undefined;
const paintCtx = () => (paintCanvas === undefined ? (paintCanvas = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })) : paintCanvas);

/** `fill="#rrggbb" fill-opacity=".."` (or stroke) for any CSS colour, times `opacity`. */
export function paintAttrs(attr: "fill" | "stroke", color: string | undefined | null, opacity = 1): string {
  const p = svgPaint(color);
  if (p.color === "none") return `${attr}="none"`;
  const o = Math.round(p.opacity * opacity * 1000) / 1000;
  return o >= 1 ? `${attr}="${p.color}"` : `${attr}="${p.color}" ${attr}-opacity="${o}"`;
}

/** The XML header every standalone SVG file starts with. */
export const SVG_PROLOG = '<?xml version="1.0" encoding="UTF-8"?>\n';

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
    const style = PROPS.map((p) => {
      const v = cs.getPropertyValue(p);
      if (p !== "fill" && p !== "stroke" && p !== "color") return `${p}:${v}`;
      if (/^url\(/.test(v.trim())) return `${p}:${v}`;
      const paint = svgPaint(v);
      if (p === "color" || paint.color === "none") return `${p}:${paint.color}`;
      const raw = parseFloat(cs.getPropertyValue(`${p}-opacity`));
      const own = Number.isFinite(raw) ? raw : 1;
      return `${p}:${paint.color};${p}-opacity:${Math.round(paint.opacity * own * 1000) / 1000}`;
    }).filter((x) => !/^(fill|stroke)-opacity:/.test(x)).join(";");
    out.setAttribute("style", style);
    out.removeAttribute("class");
  });
  // Drop the pan and zoom: the export shows the whole drawing at scale 1.
  const rootIndex = opts.transformRoot ? src.indexOf(opts.transformRoot) : -1;
  if (rootIndex > 0) dst[rootIndex].removeAttribute("transform");
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("version", "1.1");
  clone.setAttribute("viewBox", `${box.x - m} ${box.y - m} ${box.width + m * 2} ${box.height + m * 2}`);
  clone.setAttribute("width", String(Math.ceil(box.width + m * 2)));
  clone.setAttribute("height", String(Math.ceil(box.height + m * 2)));
  clone.removeAttribute("style");
  if (opts.background) {
    const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    bg.setAttribute("x", String(box.x - m)); bg.setAttribute("y", String(box.y - m));
    bg.setAttribute("width", String(box.width + m * 2)); bg.setAttribute("height", String(box.height + m * 2));
    const paint = svgPaint(opts.background);
    bg.setAttribute("fill", paint.color);
    if (paint.opacity < 1) bg.setAttribute("fill-opacity", String(paint.opacity));
    clone.insertBefore(bg, clone.firstChild);
  }
  return SVG_PROLOG + new XMLSerializer().serializeToString(clone);
}

// Biggest picture we make. Web views refuse canvases past ~16k pixels a side
// (the PNG came out as an empty 0-byte file), and messengers refuse or crush
// pictures much larger than this anyway.
const MAX_SIDE = 8192;
const MAX_AREA = 40_000_000;

/** Render SVG text to PNG bytes at `scale`, shrunk when the picture would be too big. */
export async function svgToPng(svgText: string, scale = 2): Promise<Uint8Array> {
  const url = URL.createObjectURL(new Blob([svgText], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("svg")); img.src = url; });
    const w = Math.max(1, img.naturalWidth || img.width), h = Math.max(1, img.naturalHeight || img.height);
    const s = Math.min(scale, MAX_SIDE / w, MAX_SIDE / h, Math.sqrt(MAX_AREA / (w * h)));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * s));
    c.height = Math.max(1, Math.round(h * s));
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("png");
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
    if (!blob || blob.size === 0) throw new Error("png");
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function saveSvgAs(kind: "svg" | "png", name: string, svgText: string): Promise<boolean> {
  if (kind === "svg") return backend.saveText(`${name}.svg`, svgText, "svg");
  return backend.saveBytes(`${name}.png`, await svgToPng(svgText), "png");
}

export const themeBackground = () => getComputedStyle(document.documentElement).getPropertyValue("--bg-primary").trim() || "#16181d";
