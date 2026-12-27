import { describe, expect, it } from "vitest";
import { fitCss, fitSelector, splitSelectors } from "./themeCss";

const W = ":not(#\\#)";
describe("CSS written for Obsidian", () => {
  it("splits selectors at their own commas only", () => {
    expect(splitSelectors(".a, .b:is(.c, .d), [x=\"1,2\"]")).toEqual([".a", ".b:is(.c, .d)", "[x=\"1,2\"]"]);
  });
  it("gives every rule for a part of the window the same extra weight", () => {
    expect(fitSelector('.nav-folder-title[data-path="Work, 2025"] .x, body.theme-dark')).toBe(`${W}.nav-folder-title[data-path="Work, 2025"] .x,body${W}.theme-dark`);
  });
  it("leaves rules for bare elements light, so they do not cover the app's own parts", () => {
    expect(fitSelector("a:hover")).toBe("a:hover");
    expect(fitSelector(".theme-dark h1")).toBe(".theme-dark h1");
  });
  it("adds this app's name for a part, but not inside strings", () => {
    expect(fitSelector(".clickable-icon:hover")).toBe(`${W}:is(.clickable-icon,.icon-btn,.tb-btn):hover`);
    expect(fitSelector('[data-x=".clickable-icon"].y')).toBe(`${W}[data-x=".clickable-icon"].y`);
  });
  it("keeps rules for buttons away from icons", () => {
    expect(fitSelector("button:not(.a)")).toMatch(/^button(:not\(#\\#\))?:where\(\.btn/);
  });
  it("keeps values, comments, frames and nested rules as they are", () => {
    const css = `/* @settings\nname: x */\n@import url("a;b");@media (min-width: 1px) { .a { background: url(data:image/svg+xml;utf8,<svg>{}</svg>); &:hover { color: red } } }\n@keyframes k { from { top: 0 } to { top: 1px } }\n:root{--x:"}";--y:1}`;
    const out = fitCss(css);
    expect(out).toContain("/* @settings\nname: x */");
    expect(out).not.toContain("@import");
    expect(out).toContain("url(data:image/svg+xml;utf8,<svg>{}</svg>)");
    expect(out).toContain(`${W}.a{`);
    expect(out).toContain("&:hover{ color: red }");
    expect(out).toContain("@keyframes k { from { top: 0 } to { top: 1px } }");
    expect(out).toContain(`${W}:root{--x:"}";--y:1}`);
  });
});
