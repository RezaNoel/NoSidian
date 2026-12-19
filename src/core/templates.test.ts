import { describe, expect, it } from "vitest";
import { fileNameFrom, fillTemplate, formatTime, shiftDate, takeCursor, inFolder, nearestFolderSetting, parseField, parseRules, templateFields } from "./templates";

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

  it("fills the newer placeholders", () => {
    const date = new Date(2026, 11, 19);
    const now = new Date(2026, 11, 19, 15, 4, 9);
    const ctx = { title: "T", date, now, vault: "Notes", clipboard: "copied", dailyName: (d: Date) => `day ${d.getDate()}` };
    expect(fillTemplate("{{date+7}} {{date-1w}} {{date+1m:YYYY-MM}} {{date-1y:YYYY}}", ctx)).toBe("2026-12-26 2026-12-12 2027-01 2025");
    expect(fillTemplate("[[{{yesterday}}]] [[{{tomorrow}}]] {{yesterday:jDD}}", ctx)).toBe("[[day 18]] [[day 20]] 27");
    expect(fillTemplate("{{time}} {{time:hh:mm A}} {{id}}", ctx)).toBe("15:04 03:04 PM 20261219150409");
    expect(fillTemplate("{{vault}} {{clipboard}}", ctx)).toBe("Notes copied");
    expect(shiftDate(new Date(2026, 0, 31), 1, "m").getDate()).toBe(28);
    expect(formatTime(now, "H[h]mm")).toBe("15h04");
  });

  it("finds the cursor and reads the newer kinds", () => {
    expect(takeCursor("a {{cursor}} b {{cursor}}")).toEqual({ text: "a  b ", at: 2 });
    expect(takeCursor("none")).toEqual({ text: "none", at: -1 });
    expect(parseField("Done | yes/no")).toMatchObject({ kind: "check", initial: "false" });
    expect(parseField("Done | check | yes")).toMatchObject({ kind: "check", initial: "true" });
    expect(parseField("At | time")).toMatchObject({ kind: "time" });
  });
});

