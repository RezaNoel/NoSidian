import { describe, expect, it } from "vitest";
import { findInPage, paintSpans, parseSelection } from "./pdfText";

const page = [{ str: "Hello world of", hasEOL: true }, { str: "words and Words. Caf" }, { str: "é sword" }];

describe("PDF text", () => {
  it("counts every match and crosses pieces and line ends", () => {
    expect(findInPage(page, "word")).toEqual([[1, 0, 1, 4], [1, 10, 1, 14], [2, 3, 2, 7]]);
    expect(findInPage(page, "of words")).toEqual([[0, 12, 1, 5]]);
    expect(findInPage(page, "cafe")).toEqual([[1, 17, 2, 1]]);
  });
  it("keeps to whole words and to the case", () => {
    expect(findInPage(page, "words", { word: true })).toHaveLength(2);
    expect(findInPage(page, "word", { word: true })).toHaveLength(0);
    expect(findInPage(page, "Words", { matchCase: true })).toEqual([[1, 10, 1, 15]]);
  });
  it("reads the passage of a link", () => {
    expect(parseSelection("page=1&selection=32,0,32,14")).toEqual([32, 0, 32, 14]);
    expect(parseSelection("page=1")).toBeNull();
  });
  it("marks part of a piece and clears it again", () => {
    const layer = document.createElement("div");
    layer.innerHTML = `<span data-piece="0">Hello world</span><span data-piece="1">again</span>`;
    const [m] = paintSpans(layer, [{ span: [0, 6, 1, 2], class: "x" }]);
    expect(m?.textContent).toBe("world");
    expect([...layer.querySelectorAll("mark")].map((x) => x.textContent)).toEqual(["world", "ag"]);
    paintSpans(layer, []);
    expect(layer.querySelectorAll("mark")).toHaveLength(0);
    expect(layer.textContent).toBe("Hello worldagain");
  });
});
