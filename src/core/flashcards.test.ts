import { describe, expect, it } from "vitest";
import { extractFlashcardsAdvanced, highlightCards, sentenceAround } from "./flashcards";

const note = (path: string, content: string) => ({ path, content, starred: false, createdAt: 0, updatedAt: 0, snapshots: [] });

describe("highlighted words as cards", () => {
  it("hides each mark in its own sentence", () => {
    const h = highlightCards("- First line. The cat is ==ubiquitous== here! Another ==word== there.");
    expect(h).toHaveLength(2);
    expect(h[0]).toMatchObject({ question: "The cat is [...] here!", answer: "ubiquitous", sentence: "The cat is ==ubiquitous== here!" });
    expect(h[1].question).toBe("Another [...] there.");
  });
  it("leaves existing cards alone", () => {
    expect(highlightCards("==a== :: b")).toEqual([]);
    expect(highlightCards("{{c1::x}} and ==y==")).toEqual([]);
  });
  it("only extracts marks when the option is on", () => {
    const notes = [note("Words/en.md", "I ==reckon== so.\n\nplain line")];
    expect(extractFlashcardsAdvanced(notes, { headers: false, bullets: false, tables: false })).toHaveLength(0);
    const cards = extractFlashcardsAdvanced(notes, { headers: false, bullets: false, tables: false, highlights: true });
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ question: "I [...] so.", answer: "reckon", sourcePath: "Words/en.md", folder: "Words" });
  });
});

describe("sentence around a word", () => {
  it("cuts at sentence stops and drops list markers", () => {
    const line = "- One. Two ==three== four? Five.";
    const at = line.indexOf("four");
    expect(sentenceAround(line, at, at + 4)).toEqual({ before: "Two three ", word: "four", after: "?" });
    expect(sentenceAround("plain word", 6, 10)).toEqual({ before: "plain ", word: "word", after: "" });
  });
});
