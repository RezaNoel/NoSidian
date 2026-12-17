import { describe, expect, it } from "vitest";
import { fileNameFrom, fillTemplate, inFolder, nearestFolderSetting, parseField, parseRules, templateFields } from "./templates";

describe("templates", () => {
  it("reads questions with kinds, choices and ready answers", () => {
    expect(parseField("Title")).toEqual({ question: "Title", kind: "text", options: [], initial: "" });
    expect(parseField("When | date")).toMatchObject({ kind: "date" });
    expect(parseField("Status | choice: Open, Done")).toMatchObject({ kind: "choice", options: ["Open", "Done"], initial: "Open" });
    expect(parseField("Place | text | Office")).toMatchObject({ kind: "text", initial: "Office" });
    expect(parseField("Place | Office")).toMatchObject({ kind: "text", initial: "Office" });
    expect(parseField("  ")).toBeNull();
  });

  it("lists each question once, in order, across name and body", () => {
    const f = templateFields("{{? Subject}}", "# {{? Subject}}\nDate: {{? Meeting date | date}}\n{{? Subject}}");
    expect(f.map((x) => x.question)).toEqual(["Subject", "Meeting date"]);
    expect(f[1].kind).toBe("date");
  });

  it("fills answers, title, folder and dates", () => {
    const date = new Date(2026, 11, 17);
    const out = fillTemplate("# {{title}}\n{{? Subject}} on {{date}} ({{date:jYYYY/jMM/jDD}}) in {{folder}} - {{? Place | Office}}", {
      title: "Weekly", folder: "Meetings", date, answers: { Subject: "Budget" },
    });
    expect(out).toBe("# Weekly\nBudget on 2026-12-17 (1405/09/26) in Meetings - Office");
    expect(fillTemplate("{{time}}", { title: "" })).toMatch(/^\d\d:\d\d$/);
  });

  it("makes safe file names", () => {
    expect(fileNameFrom("{{date}} {{? Subject}}", { date: new Date(2026, 0, 2), answers: { Subject: "a/b: c" } })).toBe("2026-01-02 a b c");
  });

  it("matches folders and finds the nearest folder setting", () => {
    expect(inFolder("Meetings/2026", "Meetings")).toBe(true);
    expect(inFolder("Meetings2", "Meetings")).toBe(false);
    expect(inFolder("x", "")).toBe(true);
    expect(nearestFolderSetting({ Meetings: "T/Meeting.md" }, "Meetings/2026/Q1")).toBe("T/Meeting.md");
    expect(nearestFolderSetting({ Meetings: "a" }, "Books")).toBeUndefined();
  });

  it("reads stored rules and ignores junk", () => {
    expect(parseRules("not json")).toEqual({});
    expect(parseRules(JSON.stringify({ "T/a.md": { folders: ["A", 3], target: "B" } }))).toEqual({ "T/a.md": { folders: ["A"], target: "B", name: "" } });
  });
});
