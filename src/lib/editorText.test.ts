import { describe, expect, it } from "vitest";
import { htmlToMarkdown } from "../components/editorKit";
import { calloutName, calloutType } from "./callouts";
import { findAll } from "./findText";
import { countWords, renderMarkdown, taskLines, toggleTask } from "./markdown";
import { findTables, moveCol, moveRow, sortRows, tableToLines } from "./tables";

const q = (text: string, more = {}) => ({ text, replace: "", matchCase: false, word: false, regex: false, ...more });

describe("find in a note", () => {
  it("matches text, case, whole words and expressions", () => {
    expect(findAll("Foo foo food", q("foo"))).toHaveLength(3);
    expect(findAll("Foo foo food", q("foo", { matchCase: true }))).toHaveLength(2);
    expect(findAll("Foo foo food", q("foo", { word: true }))).toHaveLength(2);
    expect(findAll("کتاب کتابخانه", q("کتاب", { word: true }))).toEqual([[0, 4]]);
    expect(findAll("a1 b22", q("[a-z]\\d+", { regex: true }))).toEqual([[0, 2], [3, 6]]);
    expect(findAll("a(b", q("(", { regex: true }))).toEqual([]);
    expect(findAll("a(b", q("("))).toEqual([[1, 2]]);
  });
});

describe("rendered marks", () => {
  it("keeps callout types of a snippet and knows the other names", () => {
    expect(calloutType("FAQ")).toBe("question");
    expect(calloutType("My-Type")).toBe("my-type");
    expect(calloutName("my-type")).toBe("My type");
    expect(renderMarkdown("> [!recipe] Soup\n> x")).toContain('data-callout="recipe"');
  });
  it("colours highlights by their emoji", () => {
    expect(renderMarkdown("==🔴stop==")).toContain('<mark class="hl-red">stop</mark>');
    expect(renderMarkdown("==plain==")).toContain("<mark>plain</mark>");
  });
  it("shows and unticks tasks with other marks", () => {
    const src = "- [ ] a\n- [/] b\n- [x] c\n- [-] d\n- [link](x)\n";
    const html = renderMarkdown(src);
    expect(html).toMatch(/data-task="\/"><input[^>]*data-task="1"/);
    expect(html).toMatch(/data-task="-"><input[^>]*data-task="3"/);
    expect(taskLines(src)).toEqual([0, 1, 2, 3]);
    expect(toggleTask(src, 1, false)).toContain("- [ ] b");
  });
});

it("counts words in scripts with and without spaces", () => {
  expect(countWords("Don't stop, it's 3 pm")).toBe(5);
  expect(countWords("می\u200cخواهم بروم")).toBe(2);
  expect(countWords("今天天气 is good")).toBe(6);
});

it("moves, sorts and keeps table rows and columns", () => {
  const m = findTables("| a | b |\n|---|--:|\n| 10 | x |\n| 9 | y |")[0];
  sortRows(m, 0, 1);
  expect(m.rows.map((r) => r[0])).toEqual(["9", "10"]);
  moveRow(m, 0, 1);
  moveCol(m, 1, 0);
  expect(m.header).toEqual(["b", "a"]);
  expect(m.align).toEqual(["right", ""]);
  expect(tableToLines(m)[2]).toMatch(/x.*10/);
});

it("turns web pages into Markdown", async () => {
  expect(await htmlToMarkdown("<p>just text</p>")).toBeNull();
  expect(await htmlToMarkdown('<h2>H</h2><p>A <a href="https://x.org">l</a> <strong>b</strong></p><ul><li>a<ul><li>b</li></ul></li></ul>')).toBe("## H\n\nA [l](https://x.org) **b**\n\n- a\n    - b");
});
