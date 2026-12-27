import { describe, expect, it } from "vitest";
import { cssClassesOf, modernProps, renamePropIn, renameTagIn } from "./vaultEdit";

describe("vault-wide edits", () => {
  it("renames a tag and the tags inside it, but not code or longer names", () => {
    const src = "---\ntags: [work, work/calls, home]\n---\n#work and #Work/x #workshop `#work`\n\n```\n#work\n```\n%% #work %%\n";
    expect(renameTagIn(src, "work", "job")).toBe("---\ntags: [job, job/calls, home]\n---\n#job and #job/x #workshop `#work`\n\n```\n#work\n```\n%% #work %%\n");
    expect(renameTagIn("no tags", "work", "job")).toBe("no tags");
    expect(renameTagIn("---\ntags:\n  - کار\n  - job\n---\n#کار", "کار", "job")).toBe("---\ntags:\n  - job\n---\n#job");
  });
  it("renames a property and joins lists when both names are there", () => {
    expect(renamePropIn("---\nauthor: A # x\nyear: 1\n---\nb", "author", "writer")).toBe("---\nwriter: A # x\nyear: 1\n---\nb");
    expect(renamePropIn("---\na: [x]\nb: [y]\n---\n", "a", "b")).toBe("---\nb: [y, x]\n---\n");
    expect(renamePropIn("---\na: 1\nb: 2\n---\n", "a", "b")).toBe("---\na: 1\nb: 2\n---\n");
  });
  it("brings old property names up to date", () => {
    expect(modernProps("---\ntag: a, b\nalias: Me\n---\nx")).toBe("---\ntags: [a, b]\naliases: [Me]\n---\nx");
    expect(modernProps("---\ntags: [a]\n---\nx")).toBe("---\ntags: [a]\n---\nx");
    expect(cssClassesOf("---\ncssclasses: [wide, big text, '1no']\n---\n")).toEqual(["wide", "big", "text"]);
  });
});
