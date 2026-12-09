import { describe, expect, it } from "vitest";
import { mixedStyle, typeStyle } from "./typeStyles";

describe("note style mix", () => {
  it("keeps the style as it is with no mix", () => {
    expect(mixedStyle("book")).toEqual({ ...typeStyle("book"), vars: typeStyle("book").vars });
  });
  it("takes parts from other styles", () => {
    const s = mixedStyle("book", { headingFont: "modern", lists: "friendly" });
    expect(s.heading).toBe(typeStyle("modern").heading);
    expect(s.body).toBe(typeStyle("book").body);
    expect(s.vars["--bullet"]).toBe(typeStyle("friendly").vars["--bullet"]);
    expect(s.vars["--h1-align"]).toBe("center");
  });
  it("adds touches on top", () => {
    const s = mixedStyle("default", { bullet: "→", headingColor: "accent", quoteLook: "box" });
    expect(s.vars["--bullet"]).toBe("'→'");
    expect(s.vars["--h-color"]).toBe("var(--accent)");
    expect(s.vars["--quote-radius"]).toBe("10px");
  });
  it("ignores unknown styles and bullets", () => {
    const s = mixedStyle("default", { headings: "nope", bullet: "<x>" });
    expect(s.vars["--bullet"]).toBeUndefined();
  });
});
