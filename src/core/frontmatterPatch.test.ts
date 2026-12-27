import { describe, expect, it } from "vitest";
import { buildFrontmatter, parseFrontmatter, toggleCheckboxInMarkdown } from "./markdown";
import { updateNoteFrontmatterMetadata } from "./projectEngine";

const src = "---\n# mine\nstatus: todo\naddress:\n  city: Shiraz\npeople:\n  - A\n  - B\n---\n- [ ] x\n";

describe("features that store fields on notes", () => {
  it("rewrite only their own fields", () => {
    expect(updateNoteFrontmatterMetadata(src, { status: "done" })).toBe(src.replace("status: todo", "status: done"));
    expect(toggleCheckboxInMarkdown(src, 0, true)).toBe(src.replace("[ ]", "[x]"));
    const { props, body } = parseFrontmatter(src);
    // The same list written another way is no change.
    expect(buildFrontmatter({ ...props, people: ["A", "B"], city: "Shiraz" }, body, src)).toBe(src);
    expect(buildFrontmatter({ a: "1" }, "x")).toBe("---\na: 1\n---\nx");
  });
});
