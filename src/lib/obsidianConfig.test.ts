import { expect, it } from "vitest";
import { readGraph, readHotkeys, readSettings, readTypes } from "./obsidianConfig";

it("reads Obsidian's settings", () => {
  expect(readSettings({
    app: { useMarkdownLinks: true, newFileLocation: "current", attachmentFolderPath: "./img", trashOption: "local", userIgnoreFilters: ["Old/", "/x/"], showLineNumber: false },
    templates: { folder: "/Tpl/", timeFormat: "HH" },
    daily: { folder: "Day", format: "YYYY/MM/DD", template: "Tpl/Day" },
  })).toEqual({
    useWikilinks: false, newNoteFolder: ".", attachmentFolder: "./img", deleteTo: "vault", excluded: "Old/\n/x/", lineNumbers: false,
    templatesFolder: "Tpl", timeFormat: "HH", dailyFolder: "Day", dailyFormat: "YYYY/MM/DD", dailyFolders: true, dailyTemplate: "Tpl/Day.md",
  });
  expect(readSettings({})).toEqual({});
});

it("reads shortcuts and property types", () => {
  const known = (id: string) => id !== "present";
  expect(readHotkeys({
    "editor:toggle-bold": [{ modifiers: ["Shift", "Mod"], key: "b" }, { modifiers: ["Alt"], key: "ArrowUp" }],
    "graph:open": [], "slides:start": [{ modifiers: [], key: "F5" }], "some-plugin:x": [{ modifiers: ["Mod"], key: "J" }],
  }, known)).toEqual({ "fmt-bold": "Mod+Shift+B Alt+Up", "open-graph": "" });
  expect(readTypes({ types: { due: "datetime", kinds: "multitext", tags: "tags", odd: "x" } })).toEqual({ due: "datetime", kinds: "list" });
});

it("the graph's colours and switches", () => {
  expect(readGraph({ colorGroups: [{ query: "tag:#a", color: { a: 1, rgb: 255 } }, { query: "" }], showArrow: true, hideUnresolved: true, scale: 1 }))
    .toEqual({ colorGroups: [{ query: "tag:#a", color: "#0000ff" }], arrows: true, showMissing: false });
});
