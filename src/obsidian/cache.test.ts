import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { parseCache } from "./cache";

const src = `---
tags: [a, b]
up: "[[Home|start]]"
---
# One #x

Text with [[Note#H|alias]], ![[pic.png]] and [m](Some%20note.md) \`[[no]]\` https://a.b ^id1

- [ ] first
    - [x] second #deep/tag
- third

\`\`\`js
[[not a link]] #nor-a-tag
\`\`\`

> [!note] Title
> [[Other]]
`;

describe("metadata of a note", () => {
  const c = parseCache(src, parse);
  it("reads properties and their links", () => {
    expect(c.frontmatter).toEqual({ tags: ["a", "b"], up: "[[Home|start]]" });
    expect(c.frontmatterLinks).toEqual([{ key: "up", link: "Home", original: "[[Home|start]]", displayText: "start" }]);
  });
  it("finds links, embeds and tags with their places", () => {
    expect(c.links?.map((x) => [x.link, x.displayText])).toEqual([["Note#H", "alias"], ["Some note.md", "m"], ["Other", "Other"]]);
    expect(c.embeds?.[0].link).toBe("pic.png");
    expect(c.tags?.map((x) => x.tag)).toEqual(["#x", "#deep/tag"]);
    const l = c.links![0];
    expect(src.slice(l.position.start.offset, l.position.end.offset)).toBe("[[Note#H|alias]]");
  });
  it("knows list items, tasks and sections", () => {
    expect(c.listItems?.map((x) => [x.task, x.parent, x.position.start.line])).toEqual([[" ", -8, 8], ["x", 8, 9], [undefined, -8, 10]]);
    expect(c.sections?.map((x) => x.type)).toEqual(["yaml", "heading", "paragraph", "list", "code", "callout"]);
    expect(c.blocks?.id1?.position.start.line).toBe(6);
  });
});
