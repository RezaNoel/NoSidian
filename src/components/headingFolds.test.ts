import { describe, expect, it } from "vitest";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { codeFolding, foldedRanges } from "@codemirror/language";
import { StateEffect } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { renderMarkdown } from "../lib/markdown";
import { readerFolds, revealHeading } from "./headingFolds";
import { livePreview, sourceLines } from "./livePreview";

const doc = "# بخش اول\nمتن\n### کودک\n```md\n# نمونه\n```\n### هم‌سطح\nمتن دوم\n# پایان";

describe("heading folding", () => {
  it.each([true, false])("folds at the next peer or ancestor in preview=%s", (preview) => {
    const view = new EditorView({
      doc,
      parent: document.body,
      extensions: [
        markdown({ base: markdownLanguage, extensions: { remove: ["SetextHeading"] } }),
        codeFolding(),
        preview ? livePreview(() => {}, () => {}) : sourceLines,
      ],
    });
    try {
      const buttons = () => view.dom.querySelectorAll<HTMLButtonElement>(".heading-fold");
      expect(buttons()).toHaveLength(3);
      buttons()[1].click();
      const fold = foldedRanges(view.state).iter();
      expect(view.state.sliceDoc(fold.from, fold.to)).toBe("\n```md\n# نمونه\n```");
      buttons()[0].click();
      expect(buttons()).toHaveLength(1);
      expect(buttons()[0].getAttribute("aria-expanded")).toBe("false");
      expect(view.dom.textContent).toContain("پایان");
      buttons()[0].click();
      expect(buttons()[1].getAttribute("aria-expanded")).toBe("false");
      buttons()[1].click();
      expect(foldedRanges(view.state).size).toBe(0);
      expect(view.state.doc.toString()).toBe(doc);
    } finally {
      view.destroy();
    }
  });

  it("handles all six levels and the final section when folding is enabled", () => {
    const text = Array.from({ length: 6 }, (_, i) => "#".repeat(i + 1) + " Heading\nbody").join("\n");
    const extensions = [markdown({ base: markdownLanguage }), sourceLines];
    const view = new EditorView({ doc: text, parent: document.body, extensions });
    try {
      expect(view.dom.querySelector(".heading-fold")).toBeNull();
      view.dispatch({ effects: StateEffect.appendConfig.of(codeFolding()) });
      const controls = view.dom.querySelectorAll<HTMLButtonElement>(".heading-fold");
      expect(controls).toHaveLength(6);
      view.dispatch({ selection: { anchor: text.length } });
      controls[5].click();
      expect(foldedRanges(view.state).iter().to).toBe(text.length);
      expect(view.state.selection.main.head).toBe(view.state.doc.line(11).to);
    } finally {
      view.destroy();
    }
  });

  it("restores nested reader sections and reveals linked headings", () => {
    const root = document.createElement("article");
    root.innerHTML = renderMarkdown(doc);
    readerFolds(root, true);
    const buttons = root.querySelectorAll<HTMLButtonElement>(".heading-fold");
    expect(buttons).toHaveLength(3);
    buttons[1].click();
    buttons[0].click();
    expect(root.lastElementChild?.classList.contains("section-hidden")).toBe(false);
    buttons[0].click();
    expect(root.querySelector("pre")?.closest(".section-hidden")).toBeTruthy();
    buttons[0].click();
    revealHeading(root.querySelector("h3")!);
    expect(root.querySelector("h3")?.classList.contains("section-hidden")).toBe(false);
    readerFolds(root, false);
    expect(root.querySelector(".section-hidden, .heading-fold")).toBeNull();
  });
});
