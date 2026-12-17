import { describe, expect, it } from "vitest";
import { filterCards, inheritFromDeck, levelList, moveDeck, orderDeckTree, siblingsOf, speechLang, withAncestors } from "./deckOrg";
import { extractFlashcardsAdvanced } from "./flashcards";
import type { Flashcard } from "./types";

const card = (id: string, extra: Partial<Flashcard> = {}): Flashcard =>
  ({ id, siblingKey: id, kind: "basic", question: id, answer: id, sourcePath: "a.md", sourceName: "a", lineNumber: 1, endLineNumber: 1, tags: [], folder: "Root", dependencies: [], ...extra });

describe("deck order", () => {
  const keys = withAncestors(["Lang/German", "Lang/English", "Math", "#vocab"]);
  it("nests decks and keeps folders before tags", () => {
    expect(orderDeckTree(keys).map((r) => `${r.depth}:${r.key}`)).toEqual(["0:Lang", "1:Lang/English", "1:Lang/German", "0:Math", "0:#vocab"]);
  });
  it("uses the saved order inside each level", () => {
    const rows = orderDeckTree(keys, ["Math", "Lang/German"]);
    expect(rows.map((r) => r.key)).toEqual(["Math", "Lang", "Lang/German", "Lang/English", "#vocab"]);
  });
  it("moves a deck among its siblings only", () => {
    const rows = orderDeckTree(keys);
    const sibs = siblingsOf(rows, "Lang/German");
    expect(sibs).toEqual(["Lang/English", "Lang/German"]);
    const order = moveDeck(["Math"], sibs, "Lang/German", 0);
    expect(order).toEqual(["Math", "Lang/German", "Lang/English"]);
    expect(orderDeckTree(keys, order).map((r) => r.key)).toEqual(["Math", "Lang", "Lang/German", "Lang/English", "#vocab"]);
  });
});

describe("which cards show", () => {
  const cards = [card("a", { tags: ["german/verbs"], lang: "de", level: "A1" }), card("b", { tags: ["english"], lang: "en", level: "B2" }), card("c")];
  const lang = (c: Flashcard) => c.lang;
  const level = (c: Flashcard) => c.level;
  it("shows everything with no picks", () => {
    expect(filterCards(cards, { tags: [], lang: "", levels: [] }, lang, level)).toHaveLength(3);
  });
  it("narrows by tag (and nested tags), language and level", () => {
    expect(filterCards(cards, { tags: ["german"], lang: "", levels: [] }, lang, level).map((c) => c.id)).toEqual(["a"]);
    expect(filterCards(cards, { tags: [], lang: "EN", levels: [] }, lang, level).map((c) => c.id)).toEqual(["b"]);
    expect(filterCards(cards, { tags: [], lang: "", levels: ["a1", "B2"] }, lang, level).map((c) => c.id)).toEqual(["a", "b"]);
    expect(filterCards(cards, { tags: ["english"], lang: "de", levels: [] }, lang, level)).toEqual([]);
  });
  it("takes a deck's setting from the nearest folder, then tags", () => {
    const map = { Lang: "de", "Lang/English": "en", "#french": "fr" };
    expect(inheritFromDeck(map, "Lang/English/Verbs", [])).toBe("en");
    expect(inheritFromDeck(map, "Lang/Other", [])).toBe("de");
    expect(inheritFromDeck(map, "Root", ["french/food"])).toBe("fr");
    expect(inheritFromDeck(map, "Root", [])).toBeUndefined();
  });
  it("lists the person's levels first, then others in use", () => {
    expect(levelList(["A1", "A2"], ["B1", "a1", "A2"])).toEqual(["A1", "A2", "B1"]);
  });
  it("maps language names to speech languages", () => {
    expect(speechLang("de")).toBe("de");
    expect(speechLang("German")).toBe("de");
    expect(speechLang("آلمانی")).toBe("de");
    expect(speechLang("Klingon")).toBeUndefined();
  });
});

describe("language and level from the note", () => {
  const note = (content: string) => ({ path: "Words/de.md", content, starred: false, createdAt: 0, updatedAt: 0, snapshots: [] });
  it("reads front matter", () => {
    const [c] = extractFlashcardsAdvanced([note("---\nlang: de\nlevel: A2\n---\nHund :: dog")]);
    expect(c).toMatchObject({ lang: "de", level: "A2" });
  });
  it("reads #lang/ and #level/ tags", () => {
    const [c] = extractFlashcardsAdvanced([note("#lang/en #level/B1\n\ncat :: Katze")]);
    expect(c).toMatchObject({ lang: "en", level: "B1" });
  });
  it("leaves cards without them alone", () => {
    const [c] = extractFlashcardsAdvanced([note("cat :: Katze")]);
    expect(c.lang).toBeUndefined();
    expect(c.level).toBeUndefined();
  });
});
