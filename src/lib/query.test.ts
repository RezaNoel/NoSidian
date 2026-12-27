import { expect, it } from "vitest";
import { isAdvanced, parseSearch, searchNote } from "./query";

const note = `---
status: Done
rating: 4
tags: [work/calls]
empty:
---
# First
Apple and pear on one line
apple alone

## Second
pear here
- [ ] call Ali
- [x] buy apple
كتاب ی
`;
const hit = (q: string, cs = false) => { const n = parseSearch(q); return n ? searchNote(n, "Folder/My note.md", note, cs) : null; };
const lines = (q: string, cs = false) => hit(q, cs)?.lines.map((l) => l.line) ?? null;

it("reads words, phrases, OR, parentheses and -", () => {
  expect(lines("apple pear")).toEqual([7, 8, 11, 13]);
  expect(lines("grape OR pear")).toEqual([7, 11]);
  expect(lines("(grape OR pear) -kiwi")).toEqual([7, 11]);
  expect(lines("apple -pear")).toBeNull();
  expect(lines('"apple alone"')).toEqual([8]);
  expect(hit("my note")).not.toBeNull();
});
it("looks inside lines, blocks, sections and tasks", () => {
  expect(lines("line:(apple pear)")).toEqual([7]);
  expect(lines("line:(apple kiwi)")).toBeNull();
  expect(lines("section:(pear ali)")).toEqual([11, 12]);
  expect(lines("section:(alone ali)")).toBeNull();
  expect(lines("block:(pear alone)")).toEqual([7, 8]);
  expect(lines("task:apple")).toEqual([13]);
  expect(lines('task-todo:""')).toEqual([12]);
  expect(lines("task-done:call")).toBeNull();
});
it("reads properties, tags, names, case and regular expressions", () => {
  expect(hit("[status:done]")).not.toBeNull();
  expect(hit("[status:open]")).toBeNull();
  expect(hit("[status:(open OR done)]")).not.toBeNull();
  expect(hit("[status]")).not.toBeNull();
  expect(hit("[empty:null]")).not.toBeNull();
  expect(hit("[rating:>3]")).not.toBeNull();
  expect(hit("[rating:<3]")).toBeNull();
  expect(hit("#work -#home")).not.toBeNull();
  expect(hit("path:folder/ file:note")).not.toBeNull();
  expect(hit("content:note")).toBeNull();
  expect(lines("Apple", true)).toEqual([7]);
  expect(lines("match-case:Apple")).toEqual([7]);
  expect(lines("/app.e a\\w+$/")).toEqual([8]);
  expect(lines("/(/")).toBeNull();
  expect(lines("کتاب ي")).toEqual([14]);
});
it("sends only plain searches to the index", () => {
  for (const q of ["apple pear", '"a (b)" -c', "#tag title:x path:y", "a/b/c"]) expect(isAdvanced(q)).toBe(false);
  for (const q of ["a OR b", "(a)", "/x/", "[a:b]", "line:x", "task:", "-#tag"]) expect(isAdvanced(q)).toBe(true);
});
