import { describe, expect, it } from "vitest";
import { midCut, nameEnds, pathParts, shortPath } from "./shortPath";

describe("long paths", () => {
  it("keeps both ends of a long name", () => {
    expect(midCut("Meeting notes 2025 archive", 15)).toBe("Meeting…archive");
    expect(midCut("Short", 15)).toBe("Short");
  });
  it("shows the first folder and the last two", () => {
    const base = "Company wide documents/Research and development/Long running projects/Meeting notes of the team/Year ";
    const a = shortPath(`${base}2024`), b = shortPath(`${base}2025`);
    expect(a).not.toBe(b);
    expect(a.endsWith("/ Year 2024")).toBe(true);
    expect(a.startsWith("Company")).toBe(true);
    expect([...a].length).toBeLessThanOrEqual(62);
  });
  it("always shows the end of a name", () => {
    expect(nameEnds("Archive for the year 2025")).toEqual(["Archive for the", " year 2025"]);
    expect(nameEnds("یادداشت‌های‌خیلی‌بلندبدون‌فاصله")[1]).toBe("");
    expect(nameEnds("Short name")).toEqual(["Short name", ""]);
  });
  it("leaves short paths alone", () => expect(shortPath("A/B")).toBe("A / B"));
  it("skips the middle of very deep paths", () => expect(pathParts("a/b/c/d/e/f/g/h/i")).toEqual(["a", "b", "…", "f", "g", "h", "i"]));
});
