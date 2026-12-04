import { describe, expect, it } from "vitest";
import { applyPicks, changeCount, diffLines, groupConflicts, joinVersions, parseConflictPath } from "./merge";

describe("conflict copies", () => {
  it("reads the original name, date and device", () => {
    expect(parseConflictPath("Notes/Plan (conflict 2026-11-28 2040 Android).md")).toEqual({
      path: "Notes/Plan (conflict 2026-11-28 2040 Android).md", original: "Notes/Plan.md", when: "2026-11-28 20:40", device: "Android",
    });
    expect(parseConflictPath("Plan (conflict 2026-11-28 2040 Windows 2).md")?.device).toBe("Windows");
    expect(parseConflictPath("Plan (conflict 2026-11-28 2040 Windows 2).md")?.original).toBe("Plan.md");
    expect(parseConflictPath("Plan.md")).toBeNull();
    expect(parseConflictPath("Plan (draft).md")).toBeNull();
  });
  it("groups copies under their file", () => {
    const g = groupConflicts(["a.md", "a (conflict 2026-12-02 0910 Android).md", "a (conflict 2026-12-01 0910 Windows).md", "b.md"]);
    expect(g).toHaveLength(1);
    expect(g[0].original).toBe("a.md");
    expect(g[0].copies.map((c) => c.device)).toEqual(["Windows", "Android"]);
  });
});

describe("line diff and picks", () => {
  const ours = "# Plan\n\n- milk\n- eggs\n\nend";
  const theirs = "# Plan\n\n- milk\n- bread\n\nend\nPS";
  const segs = diffLines(ours, theirs);
  it("finds the changed blocks", () => {
    expect(changeCount(segs)).toBe(2);
    expect(segs[0]).toEqual({ kind: "same", lines: ["# Plan", "", "- milk"] });
    expect(segs[1]).toEqual({ kind: "change", ours: ["- eggs"], theirs: ["- bread"] });
  });
  it("builds the result from the picks", () => {
    expect(applyPicks(segs, ["ours", "none"])).toBe(ours);
    expect(applyPicks(segs, ["theirs", "theirs"])).toBe(theirs);
    expect(applyPicks(segs, ["both", "theirs"])).toBe("# Plan\n\n- milk\n- eggs\n- bread\n\nend\nPS");
    expect(applyPicks(segs, ["both-theirs-first"])).toBe("# Plan\n\n- milk\n- bread\n- eggs\n\nend");
  });
  it("handles identical and empty texts", () => {
    expect(changeCount(diffLines("a\nb", "a\nb"))).toBe(0);
    expect(applyPicks(diffLines("", "x"), ["theirs"])).toBe("x");
  });
});

describe("joining versions", () => {
  it("keeps the front matter once and labels each part", () => {
    const out = joinVersions([{ label: "Windows", text: "---\ntags: [a]\n---\nOne\n" }, { label: "Android", text: "---\ntags: [b]\n---\nTwo" }], true);
    expect(out).toBe("---\ntags: [a]\n---\n## Windows\n\nOne\n\n## Android\n\nTwo\n");
    expect(joinVersions([{ label: "x", text: "One" }, { label: "y", text: "Two" }], false)).toBe("One\n\n---\n\nTwo\n");
  });
});
