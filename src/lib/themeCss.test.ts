import { describe, expect, it } from "vitest";
import { isNote, isRoot, splitSelectors } from "./themeCss";

describe("obsidian theme rules", () => {
  it("splits selectors at their own commas only", () => {
    expect(splitSelectors(".a, .b:is(.c, .d), [x=\"1,2\"]")).toEqual([".a", ".b:is(.c, .d)", "[x=\"1,2\"]"]);
  });
  it("knows rules on the page itself", () => {
    for (const s of ["body", ":root", ".theme-dark", "body.my-option", ".theme-light.is-mobile", "body:not(.x)"]) expect(isRoot(s), s).toBe(true);
    for (const s of [".workspace", "body .modal", ".callout", ".markdown-rendered", ".nav-file"]) expect(isRoot(s), s).toBe(false);
  });
  it("knows rules for the text of notes", () => {
    for (const s of [".markdown-rendered h1", "body.fancy .callout", ".cm-header-1", ".theme-dark .internal-link"]) expect(isNote(s), s).toBe(true);
    for (const s of [".workspace-tab-header", ".modal", "button"]) expect(isNote(s), s).toBe(false);
  });
});
