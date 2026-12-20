import { describe, expect, it, vi } from "vitest";
import { createSignal } from "solid-js";
import type { Note } from "../core/types";

const [notes, setNotes] = createSignal<Note[]>([]);
vi.mock("./corpus", () => ({ corpus: () => notes() }));

const { allCards, buildQueue, review, srs } = await import("./srs");

const note = (path: string, n: number): Note => ({
  path, starred: false, updatedAt: 0, snapshots: [],
  content: Array.from({ length: n }, (_, i) => `q${i} :: a${i}`).join("\n"),
});

describe("study queue", () => {
  it("lets any card be studied past the daily limit and before it is due, but not twice in a day", () => {
    setNotes([note("Deck/a.md", 30)]);
    srs.update((s) => { s.states = {}; s.logs = []; });
    const cards = allCards();
    expect(cards.length).toBe(30);
    // Over the 20 new-cards limit: all 30 still come.
    expect(buildQueue("Deck").length).toBe(30);
    // Study 5 (they become not due yet): the other 25 remain, the 5 are left out for today.
    for (const c of cards.slice(0, 5)) review(c, 3, 1000);
    const q = buildQueue("Deck");
    expect(q.length).toBe(25);
    expect(q.some((c) => cards.slice(0, 5).some((d) => d.id === c.id))).toBe(false);
    // A card studied yesterday and due later comes back today.
    const id = cards[0].id;
    srs.update((s) => { for (const l of s.logs) if (l.cardId === id) l.timestamp -= 2 * 86400000; });
    expect(buildQueue("Deck").some((c) => c.id === id)).toBe(true);
  });
});
