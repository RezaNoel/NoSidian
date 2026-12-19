import { describe, expect, it } from "vitest";
import { ageOn, dailyNamePath, dailyNamesRepeat, dayOfLife, formatDailyName, isoWeekYear, DAILY_FORMATS, isoWeek, fromJalali, jalaliMonthLength, monthGrid, shiftMonth, toJalali } from "./dates";

describe("jalali", () => {
  it("converts known dates both ways", () => {
    expect(toJalali(2026, 3, 21)).toEqual({ jy: 1405, jm: 1, jd: 1 });
    expect(toJalali(2026, 11, 21)).toEqual({ jy: 1405, jm: 8, jd: 30 });
    expect(fromJalali(1403, 12, 30)).toEqual({ gy: 2025, gm: 3, gd: 20 });
    for (let i = 0; i < 800; i += 7) {
      const d = new Date(2024, 0, 1 + i);
      const j = toJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
      expect(fromJalali(j.jy, j.jm, j.jd)).toEqual({ gy: d.getFullYear(), gm: d.getMonth() + 1, gd: d.getDate() });
    }
  });
  it("knows month lengths and leap Esfand", () => {
    expect(jalaliMonthLength(1403, 1)).toBe(31);
    expect(jalaliMonthLength(1403, 7)).toBe(30);
    expect(jalaliMonthLength(1403, 12)).toBe(30);
    expect(jalaliMonthLength(1404, 12)).toBe(29);
  });
});

describe("month grid", () => {
  it("pads to whole weeks starting on the given weekday", () => {
    const g = monthGrid({ kind: "gregorian", year: 2026, month: 11 }, 0);
    // 1 Nov 2026 is a Sunday: no lead when weeks start on Sunday, six on Monday.
    expect(g[0][0]?.getDate()).toBe(1);
    const mon = monthGrid({ kind: "gregorian", year: 2026, month: 11 }, 1);
    expect(mon[0].slice(0, 6)).toEqual([null, null, null, null, null, null]);
    expect(mon.every((w) => w.length === 7)).toBe(true);
  });
  it("wraps months across years", () => {
    expect(shiftMonth({ kind: "persian", year: 1405, month: 12 }, 1)).toEqual({ kind: "persian", year: 1406, month: 1 });
    expect(shiftMonth({ kind: "gregorian", year: 2026, month: 1 }, -1)).toEqual({ kind: "gregorian", year: 2025, month: 12 });
  });
});

describe("daily names", () => {
  it("formats tokens and strips separators", () => {
    const d = new Date(2026, 0, 5);
    expect(formatDailyName(d, "YYYY-MM-DD")).toBe("2026-01-05");
    expect(formatDailyName(d, "DD.MM.YY")).toBe("05.01.26");
    expect(formatDailyName(d, "YYYY/MM/DD")).toBe("2026-01-05");
    expect(formatDailyName(d, "YYYY-MM-DD dddd")).toBe("2026-01-05 Monday");
    expect(formatDailyName(d, "dddd, D MMMM YYYY")).toBe("Monday, 5 January 2026");
    expect(formatDailyName(d, "YYYY-[W]WW-ddd")).toBe("2026-W02-Mon");
    expect(formatDailyName(d, "jYYYY-jMM-jDD")).toBe("1404-10-15");
    expect(formatDailyName(d, "YYYY-MM-DD [Day] LIFE", { birthday: "2026-01-01" })).toBe("2026-01-05 Day 5");
    expect(formatDailyName(d, "YYYY-MM-DD [Day] LIFE")).toBe("2026-01-05 Day");
    expect(formatDailyName(d, "DDDD")).toBe("5");
    expect(isoWeek(new Date(2026, 0, 1))).toBe(1);
    expect(dayOfLife(new Date(2026, 0, 1), "2026-01-02")).toBeNull();
  });
});

describe("calendar setting", () => {
  it("picks the calendar apart from the language", async () => {
    const { calendarFor, secondCalendar, intlLocale, secondDayLabel, dualDate, setCalendarMode } = await import("./dates");
    expect(calendarFor("fa", "auto")).toBe("persian");
    expect(calendarFor("en", "auto")).toBe("gregorian");
    expect(calendarFor("fa", "gregorian")).toBe("gregorian");
    expect(calendarFor("en", "persian+gregorian")).toBe("persian");
    expect(secondCalendar("gregorian+persian")).toBe("persian");
    expect(secondCalendar("persian")).toBeNull();
    expect(intlLocale("fa", "gregorian")).toBe("fa-u-ca-gregory");
    const d = new Date(2026, 11, 11); // 20 Azar 1405
    expect(secondDayLabel(d, "en", "gregorian+persian")).toBe("20");
    expect(secondDayLabel(d, "en", "gregorian")).toBe("");
    expect(dualDate(d, "en", { dateStyle: "medium" }, "gregorian+persian")).toContain("1405");
    setCalendarMode("nonsense");
    expect(calendarFor("fa")).toBe("persian");
    setCalendarMode("gregorian");
    expect(calendarFor("fa")).toBe("gregorian");
    setCalendarMode("auto");
  });

  it("names months in the calendar the token asks for, whatever the language", () => {
    const d = new Date(2026, 11, 19);
    expect(formatDailyName(d, "D MMMM YYYY", { lang: "fa" })).toBe("19 دسامبر 2026");
    expect(formatDailyName(d, "jD jMMMM jYYYY", { lang: "fa" })).toBe("28 آذر 1405");
    expect(formatDailyName(d, "jMMMM", { lang: "en" })).toBe("Azar");
  });

  it("knows the new tokens", () => {
    const d = new Date(2026, 11, 19);
    expect(formatDailyName(d, "jYY-jMM [Q]Q")).toBe("05-09 Q4");
    expect(formatDailyName(d, "jDDDD")).toBe("274");
    expect(formatDailyName(new Date(2026, 2, 21), "jDDDD jWW")).toBe("1 01");
    expect(formatDailyName(new Date(2027, 0, 1), "GGGG-[W]WW")).toBe("2026-W53");
    expect(isoWeekYear(new Date(2024, 11, 30))).toBe(2025);
    expect(formatDailyName(d, "AGE", { birthday: "2000-12-20" })).toBe("25");
    expect(ageOn(d, "2000-12-19")).toBe(26);
    expect(formatDailyName(d, "jYYYY-jMM-jDD", { persianDigits: true })).toBe("۱۴۰۵-۰۹-۲۸");
  });

  it("makes folders from slashes only when asked", () => {
    const d = new Date(2026, 11, 19);
    expect(dailyNamePath(d, "YYYY/MM/YYYY-MM-DD")).toBe("2026-12-2026-12-19");
    expect(dailyNamePath(d, "YYYY/MM/YYYY-MM-DD", {}, true)).toBe("2026/12/2026-12-19");
    expect(dailyNamePath(d, "YYYY/[a/b] DD", {}, true)).toBe("2026/a-b 19");
  });

  it("gives every ready-made format a different name each day", () => {
    for (const f of DAILY_FORMATS) expect(dailyNamesRepeat(f, { birthday: "1990-01-01" }, false, new Date(2026, 11, 1)), f).toBe(false);
    expect(dailyNamesRepeat("dddd")).toBe(true);
    expect(dailyNamesRepeat("MM-DD")).toBe(true);
  });
});

