import { describe, expect, it } from "vitest";
import {
  currentStreak, dayKey, habitBestStreak, habitDayState, habitsDoneShare, habitWeekdayRates, habitRate, habitStreak, heatGrid, heatLevel, keyDate, longestStreak,
  minutesByDay, secondsLeft, summarizeMood, timeCrossed, type Habit, type MoodEntry,
} from "./wellbeing";

const habit = (p: Partial<Habit> = {}): Habit => ({
  id: "h", name: "Water", icon: "droplet", color: "#3b7ddd", kind: "check", target: 1, unit: "",
  days: [], reminders: [], archived: false, created: "2026-01-01", ...p,
});

describe("day keys", () => {
  it("round-trips local dates", () => {
    expect(dayKey(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(dayKey(keyDate("2026-11-28"))).toBe("2026-11-28");
  });
});

describe("heat map", () => {
  it("ends with the week holding today and marks later days", () => {
    const today = new Date(2026, 10, 25); // Wednesday
    const grid = heatGrid({ "2026-11-25": 10, "2026-11-24": 5 }, today, 3, 0);
    expect(grid).toHaveLength(3);
    expect(grid.every((w) => w.length === 7)).toBe(true);
    const last = grid[2];
    expect(last[0].key).toBe("2026-11-22"); // Sunday
    expect(last[3]).toMatchObject({ key: "2026-11-25", value: 10, level: 4, future: false });
    expect(last[2].level).toBe(2);
    expect(last[4].future).toBe(true);
  });

  it("starts rows on the chosen weekday", () => {
    const grid = heatGrid({}, new Date(2026, 10, 25), 1, 6);
    expect(grid[0][0].date.getDay()).toBe(6);
  });

  it("scales against a goal", () => {
    expect(heatLevel(0, 10)).toBe(0);
    expect(heatLevel(1, 10)).toBe(1);
    expect(heatLevel(10, 10)).toBe(4);
    expect(heatLevel(30, 10)).toBe(4);
  });
});

describe("streaks", () => {
  const set = new Set(["2026-11-25", "2026-11-26", "2026-11-27"]);
  it("keeps a streak alive while today is still empty", () => {
    expect(currentStreak((k) => set.has(k), new Date(2026, 10, 28))).toBe(3);
    expect(currentStreak((k) => set.has(k), new Date(2026, 10, 29))).toBe(0);
  });
  it("finds the longest run", () => {
    expect(longestStreak(["2026-01-01", "2026-01-02", "2026-01-04", "2026-01-05", "2026-01-06"])).toBe(3);
    expect(longestStreak(["2026-02-28", "2026-03-01"])).toBe(2);
  });
});

describe("meditation", () => {
  it("adds minutes per local day", () => {
    const at = (d: number, h: number) => new Date(2026, 10, d, h).getTime();
    const m = minutesByDay([{ id: "a", start: at(1, 8), seconds: 240 }, { id: "b", start: at(1, 21), seconds: 360 }, { id: "c", start: at(2, 7), seconds: 90 }]);
    expect(m).toEqual({ "2026-11-01": 10, "2026-11-02": 1.5 });
  });
  it("counts down from a fixed end time", () => {
    expect(secondsLeft(10_000, 4_100)).toBe(6);
    expect(secondsLeft(10_000, 12_000)).toBe(0);
  });
});

describe("habits", () => {
  const today = new Date(2026, 10, 28); // Saturday
  it("skips days the habit is not due", () => {
    // Due on weekdays only; done Wed, Thu, Fri; today is Saturday.
    const h = habit({ days: [1, 2, 3, 4, 5] });
    const log = { "2026-11-25": 1, "2026-11-26": 1, "2026-11-27": 1, "2026-11-24": 1, "2026-11-23": 1 };
    expect(habitStreak(h, log, today)).toBe(5);
  });
  it("needs the full count for a counter", () => {
    const h = habit({ kind: "count", target: 8 });
    const log = { "2026-11-27": 8, "2026-11-26": 5, "2026-11-28": 3 };
    expect(habitStreak(h, log, today)).toBe(1);
    expect(habitRate(h, log, today, 3)).toBe(0.5);
  });
  it("does not count days before the habit existed", () => {
    const h = habit({ created: "2026-11-27" });
    expect(habitRate(h, { "2026-11-27": 1 }, today, 30)).toBe(1);
    expect(habitBestStreak(h, { "2026-11-27": 1, "2026-11-28": 1 }, today)).toBe(2);
  });
});

describe("reminders", () => {
  it("fires once when the time is crossed", () => {
    const a = new Date(2026, 10, 28, 8, 59, 40);
    const b = new Date(2026, 10, 28, 9, 0, 10);
    expect(timeCrossed("09:00", a, b)).toBe(true);
    expect(timeCrossed("09:00", b, new Date(2026, 10, 28, 9, 0, 40))).toBe(false);
    expect(timeCrossed("bad", a, b)).toBe(false);
  });
  it("works across midnight", () => {
    expect(timeCrossed("00:00", new Date(2026, 10, 28, 23, 59, 50), new Date(2026, 10, 29, 0, 0, 20))).toBe(true);
  });
});

describe("mood summary", () => {
  const e = (mood: MoodEntry["mood"], reasons: string[], feelings: string[] = []): MoodEntry => ({ mood, reasons, feelings, note: "", at: 0 });
  it("averages and ranks reasons with their mood", () => {
    const s = summarizeMood({
      "2026-11-01": e(5, ["friends", "sleep"], ["happy"]),
      "2026-11-02": e(2, ["work"], ["stressed"]),
      "2026-11-03": e(4, ["friends"], ["happy", "calm"]),
      "2026-10-01": e(1, ["work"]),
    }, "2026-11-01", "2026-11-30");
    expect(s.days).toBe(3);
    expect(s.average).toBeCloseTo(11 / 3);
    expect(s.counts).toEqual([0, 1, 0, 1, 1]);
    expect(s.reasons[0]).toEqual({ id: "friends", count: 2, average: 4.5 });
    expect(s.feelings[0]).toEqual({ id: "happy", count: 2 });
  });
});

describe("habit statistics", () => {
  const today = new Date(2026, 11, 3); // a Thursday
  const base = { id: "a", name: "A", icon: "check", color: "#000", kind: "check" as const, target: 1, unit: "", days: [] as number[], reminders: [], archived: false, created: "2026-11-01" };
  it("tells each day's state", () => {
    const log = { "2026-12-02": 1 };
    expect(habitDayState(base, log, new Date(2026, 11, 2), today)).toBe("done");
    expect(habitDayState(base, log, new Date(2026, 11, 1), today)).toBe("missed");
    expect(habitDayState(base, log, today, today)).toBe("today");
    expect(habitDayState(base, log, new Date(2026, 11, 4), today)).toBe("future");
    expect(habitDayState(base, log, new Date(2026, 9, 1), today)).toBe("before");
    expect(habitDayState({ ...base, days: [1] }, log, new Date(2026, 11, 1), today)).toBe("off");
    expect(habitDayState({ ...base, kind: "count", target: 3 }, { "2026-12-01": 1 }, new Date(2026, 11, 1), today)).toBe("partial");
  });
  it("shares done habits per day and per weekday", () => {
    const b = { ...base, id: "b" };
    const share = habitsDoneShare([base, b], { a: { "2026-12-02": 1 }, b: {} }, today, 3);
    expect(share["2026-12-02"]).toBe(0.5);
    expect(share["2026-12-03"]).toBeUndefined();
    const rates = habitWeekdayRates(base, { "2026-12-02": 1 }, today, 7);
    expect(rates[3]).toBe(1); // Wednesday
    expect(rates[2]).toBe(0);
    expect(rates[4]).toBe(-1); // today does not count yet
  });
});
