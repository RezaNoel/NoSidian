import { describe, expect, it } from "vitest";
import { datedText, noteDates } from "./dayNotes";

describe("noteDates", () => {
  it("reads day keys in many shapes", () => {
    expect(noteDates("---\ndate: 2026-12-21\n---\nx")).toEqual(["2026-12-21"]);
    expect(noteDates('---\ncreated: "2026-12-21 10:30"\nday: [[2026-1-5]]\n---\n')).toEqual(["2026-12-21", "2026-01-05"]);
    expect(noteDates("---\ncreated_at: 2026-12-21T08:00:00Z\n---\n")).toEqual(["2026-12-21"]);
    expect(noteDates("---\ncreated:\n  - 2026/12/20\n---\n")).toEqual(["2026-12-20"]);
  });
  it("ignores other keys, bad dates and the body", () => {
    expect(noteDates("---\ndue: 2026-12-21\nupdated: 2026-12-21\ndate: soon\n---\ndate: 2026-12-21")).toEqual([]);
    expect(noteDates("date: 2026-12-21")).toEqual([]);
    expect(noteDates("---\ndate: 2026-13-40\n---\n")).toEqual([]);
  });
});

describe("datedText", () => {
  const day = new Date(2026, 11, 25);
  it("keeps a note that already has a day", () => {
    const text = "---\ndate: 2026-12-25\n---\n# A";
    expect(datedText(text, day, 5)).toEqual({ text, at: 5 });
  });
  it("adds created to existing front matter and moves the cursor", () => {
    const text = "---\ntags: [a]\n---\n# A\n";
    const r = datedText(text, day, text.length - 1);
    expect(r.text).toBe("---\ntags: [a]\ncreated: 2026-12-25\n---\n# A\n");
    expect(r.text.slice(r.at)).toBe("\n");
  });
  it("adds front matter when there is none", () => {
    const r = datedText("# A", day, 0);
    expect(r.text).toBe("---\ncreated: 2026-12-25\n---\n# A");
    expect(r.text.slice(r.at)).toBe("# A");
    expect(datedText("# A", day).at).toBe(-1);
  });
});
