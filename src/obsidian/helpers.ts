// Small helpers for the module that plugins get.
import katex from "katex";
import { makeEl } from "./dom";

export function renderTex(src: string, display: boolean): HTMLElement {
  const el = makeEl("span", display ? "math math-block" : "math math-inline") as HTMLElement;
  katex.render(src, el, { displayMode: display, throwOnError: false, strict: "ignore" });
  return el;
}
export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: Math.round(h * 60), s: Math.round((d ? d / (1 - Math.abs(2 * l - 1)) : 0) * 100), l: Math.round(l * 100) };
}
