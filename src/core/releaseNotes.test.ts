import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { compareVersions, inlineHtml, notesFor, parseReleaseNotes, versionsToShow } from "./releaseNotes";

const SAMPLE = `## نسخهٔ ۱.۹.۰

معرفی کوتاه.

### آپدیت‌های جدید

- یک
- دو با \`کد\`
  ادامهٔ دو

### باگ‌های رفع‌شده

- سه

## Version 1.9.0

Short intro.

### New

- One
- **Two**

### Fixed

- Three
`;

describe("release notes", () => {
  it("splits Persian and English parts", () => {
    const { fa, en } = parseReleaseNotes(SAMPLE);
    expect(fa).toEqual({ intro: ["معرفی کوتاه."], added: ["یک", "دو با `کد` ادامهٔ دو"], fixed: ["سه"] });
    expect(en).toEqual({ intro: ["Short intro."], added: ["One", "**Two**"], fixed: ["Three"] });
    expect(notesFor(SAMPLE, "de")?.intro).toEqual(["Short intro."]);
  });

  it("files without sections put items on the new page", () => {
    expect(notesFor("## Version 1.0.1\n\n- a\n- b\n", "en")).toEqual({ intro: [], added: ["a", "b"], fixed: [] });
  });

  it("reads every shipped notes file", () => {
    for (const v of ["1.3.5", "1.4.2", "1.4.4", "1.4.6", "1.5.0"]) {
      const src = readFileSync(`docs/releases/v${v}.md`, "utf8");
      const { fa, en } = parseReleaseNotes(src);
      expect(fa!.added.length + fa!.fixed.length).toBeGreaterThan(0);
      expect(en!.added.length + en!.fixed.length).toBe(fa!.added.length + fa!.fixed.length);
    }
  });

  it("picks versions since the last one seen", () => {
    const all = ["1.4.2", "1.4.3", "1.4.4", "1.4.10", "1.3.5"];
    expect(compareVersions("1.4.10", "1.4.9")).toBeGreaterThan(0);
    expect(versionsToShow(all, "1.4.4", "")).toEqual(["1.4.4"]);
    expect(versionsToShow(all, "1.4.4", "1.4.2")).toEqual(["1.4.4", "1.4.3"]);
    expect(versionsToShow(all, "1.4.5", "1.4.2")).toEqual([]);
  });

  it("escapes HTML and keeps inline code", () => {
    expect(inlineHtml("<b> `a<b>` **x**")).toBe("&lt;b&gt; <code dir=\"ltr\">a&lt;b&gt;</code> <strong>x</strong>");
  });
});
