import { describe, expect, it } from "vitest";
import { getProp, parseProps, setProp, withProps } from "./frontmatter";

describe("front matter", () => {
  const src = "---\ntitle: Hello: world\ntags: [a, \"b c\"]\naliases:\n  - x\n  - y\nempty:\n---\n# Body\n";
  it("parses scalars, inline and block lists", () => {
    expect(parseProps(src)).toEqual([
      { key: "title", value: "Hello: world" },
      { key: "tags", value: ["a", "b c"] },
      { key: "aliases", value: ["x", "y"] },
      { key: "empty", value: "" },
    ]);
  });
  it("round-trips and edits", () => {
    const again = withProps(src, parseProps(src));
    expect(parseProps(again)).toEqual(parseProps(src));
    expect(again.endsWith("# Body\n")).toBe(true);
    const s2 = setProp("# Only body", "status", "done");
    expect(s2).toBe("---\nstatus: done\n---\n# Only body");
    expect(getProp(setProp(s2, "status", undefined), "status")).toBeUndefined();
    expect(setProp(s2, "status", undefined)).toBe("# Only body");
  });
});

describe("editing one property", () => {
  const src = `---
# who and what
title: "Trip: Shiraz"   # shown on the site
rating: 4 # of 5
people:
  - "[[Ali Rezaei]]"
  # met there
  - [[Sara]]
address:
  city: Shiraz
  geo: [29.6, 52.5]
summary: |
  First line

  Second: line
steps:
- one
- two
tags: ["a, b", c]

films:
  - name: Dune
    year: 2021
code: 'it''s'
matrix: [
  1, 2,
]
# the end
---
Body
`;
  const lines = src.split("\n");
  const changed = (out: string) => out.split("\n").filter((l) => !lines.includes(l));

  it("keeps every other line", () => {
    expect(withProps(src, parseProps(src))).toBe(src);
    const out = setProp(src, "rating", "5");
    expect(out).toBe(src.replace("rating: 4 # of 5", "rating: 5 # of 5"));
    expect(setProp(src, "status", "done")).toBe(src.replace("]\n# the end", "]\nstatus: done\n# the end"));
    expect(setProp(src, "nothing", undefined)).toBe(src);
    expect(setProp(src, "title", "New")).toContain('title: "New"   # shown on the site\n');
  });
  it("reads nested and multi-line values as text", () => {
    const by = Object.fromEntries(parseProps(src).map((p) => [p.key, p]));
    expect(by.summary).toEqual({ key: "summary", value: "First line\n\nSecond: line", complex: true });
    expect(by.address).toEqual({ key: "address", value: "city: Shiraz\ngeo: [29.6, 52.5]", complex: true });
    expect(by.films.complex).toBe(true);
    expect(by.steps.value).toEqual(["one", "two"]);
    expect(by.people.value).toEqual(["[[Ali Rezaei]]", "[[Sara]]"]);
    expect(by.tags.value).toEqual(["a, b", "c"]);
    expect(by.code.value).toBe("it's");
    expect(by.matrix.value).toEqual(["1", "2"]);
    expect(by.rating.value).toBe("4");
  });
  it("edits a list in its own style", () => {
    expect(changed(setProp(src, "people", ["[[Ali Rezaei]]", "[[Sara]]", "[[Omid]]"]))).toEqual(['  - "[[Omid]]"']);
    const less = setProp(src, "people", ["[[Sara]]"]);
    expect(less).toContain("people:\n  # met there\n  - [[Sara]]\naddress:");
    expect(setProp(src, "steps", ["two"])).toContain("steps:\n- two\ntags:");
  });
  it("renames and removes only the property asked for", () => {
    const props = parseProps(src);
    const renamed = withProps(src, props.map((p) => (p.key === "summary" ? { ...p, key: "intro" } : p)));
    expect(renamed).toBe(src.replace("summary: |", "intro: |"));
    const gone = withProps(src, props.filter((p) => p.key !== "title"));
    expect(gone).toBe(src.replace(/title:.*\n/, ""));
  });
  it("keeps Windows line ends and fills an empty block", () => {
    expect(setProp("---\r\na: 1\r\nb: 2\r\n---\r\nx\r\n", "a", "3")).toBe("---\r\na: 3\r\nb: 2\r\n---\r\nx\r\n");
    expect(setProp("---\n---\nx", "a", "3")).toBe("---\na: 3\n---\nx");
    expect(setProp("---\n---\nx", "a", undefined)).toBe("---\n---\nx");
  });
  it("round-trips awkward values", () => {
    for (const v of ["-5", "a: b", "x #y", 'say "hi"', "C:\\new", "line\nbreak", "[x]", "@me", "- item", ["a, b", "[[N]]", "-1"]]) {
      expect(getProp(setProp("", "k", v), "k")).toEqual(v);
      expect(getProp(setProp("---\nk:\n  - q\nz: 1\n---\n", "k", v), "k")).toEqual(v);
    }
  });
});
