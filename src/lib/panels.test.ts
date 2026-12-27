import { expect, it } from "vitest";
import { footnotesOf } from "./footnoteList";
import { linkLines, mentionLines, mentionsIn } from "./links";
import { moveSection } from "./outline";

const src = "# A\na\n\n## B\nb\n\n## C\nc\n\n# D\nd\n";
it("moves a section with everything under it", () => {
  expect(moveSection(src, 1, 2, "after")).toBe("# A\na\n\n## C\nc\n\n## B\nb\n\n# D\nd\n");
  expect(moveSection(src, 3, 0, "before")).toBe("# D\nd\n\n# A\na\n\n## B\nb\n\n## C\nc\n");
  expect(moveSection(src, 0, 3, "after")).toBe("# D\nd\n\n# A\na\n\n## B\nb\n\n## C\nc\n");
  expect(moveSection(src, 0, 3, "inside")).toBe("# D\nd\n\n## A\na\n\n### B\nb\n\n### C\nc\n");
  expect(moveSection(src, 2, 3, "after")).toBe("# A\na\n\n## B\nb\n\n# D\nd\n\n# C\nc\n");
  expect(moveSection(src, 0, 1, "after")).toBeNull();
});
it("lists footnotes with where they are used", () => {
  expect(footnotesOf("One[^1] two^[inline *x*] three[^b]\nagain[^1]\n\n[^1]: Text\n  more\n[^2]: unused")).toEqual([
    { id: "1", text: "Text more", uses: [0, 1], line: 3 }, { id: "^1", text: "inline *x*", uses: [0], line: 0 },
    { id: "b", text: "", uses: [0], line: -1 }, { id: "2", text: "unused", uses: [], line: 5 },
  ]);
});
it("finds every link and mention", () => {
  const paths = ["Target note.md", "x/Other.md", "Me.md"];
  const me = "---\na: Other\n---\n[[Target note]] and [[Target note|x]]\nTarget Note here\nsee other\n`Other` [[x/Other]]\n[t](Target%20note.md)";
  expect(linkLines(me, "Me.md", "Target note.md", paths).map((x) => x.line)).toEqual([3, 7]);
  expect(mentionLines(me, ["Target note"]).map((x) => x.line)).toEqual([4]);
  expect(mentionsIn(me, "Me.md", [{ name: "Target note", path: paths[0] }, { name: "Other", path: paths[1] }, { name: "Me", path: "Me.md" }]).map((x) => [x.path, x.line])).toEqual([[paths[0], 4], [paths[1], 5]]);
});
