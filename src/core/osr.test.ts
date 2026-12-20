import { describe, expect, test } from "vitest";
import {
  DEFAULT_OSR_PARAMS,
  DEFAULT_OSR_SYNTAX,
  formatSrComment,
  noteScheduleOf,
  osrExpand,
  osrQuestionParts,
  osrSchedule,
  pageRanks,
  parseSrComment,
  readOsrSettings,
  stripSr,
  tagIn,
  withSrComment,
} from "./osr";
import { extractFlashcardsAdvanced } from "./flashcards";
import { DAY_MS, scheduleCardReview, srFromState, stateFromSr, BUILTIN_PRESETS, setDayStartHour, startOfStudyDay } from "./srs";
import { adoptionPlan, similarity } from "./srsAdopt";
import type { Flashcard, Note, SRSCardState } from "./types";

const P = { ...DEFAULT_OSR_PARAMS };
const hist = (m: Record<number, number>) => (d: number) => m[d] ?? 0;

// The plugin's own scheduling tests (tests/unit/scheduling/scheduling.test.ts).
describe("plugin SM-2", () => {
  test("default settings", () => {
    expect(osrSchedule("easy", 1, 250, 0, P, hist({}))).toEqual({ ease: 270, interval: 4 });
    expect(osrSchedule("good", 1, 250, 0, P, hist({}))).toEqual({ ease: 250, interval: 3 });
    expect(osrSchedule("hard", 1, 250, 0, P, hist({}))).toEqual({ ease: 230, interval: 1 });
  });
  test("with a delay of two days", () => {
    expect(osrSchedule("easy", 10, 250, 2, P, hist({}))).toEqual({ ease: 270, interval: 42 });
    expect(osrSchedule("good", 10, 250, 2, P, hist({}))).toEqual({ ease: 250, interval: 28 });
    expect(osrSchedule("hard", 10, 250, 2, P, hist({}))).toEqual({ ease: 230, interval: 5 });
  });
  test("load balancing", () => {
    expect(osrSchedule("good", 1, 250, 0, P, hist({ 0: 1, 1: 1, 2: 1, 3: 4 }))).toEqual({ ease: 250, interval: 3 });
    expect(osrSchedule("good", 2, 250, 0, P, hist({ 5: 2 }))).toEqual({ ease: 250, interval: 5 });
    expect(osrSchedule("good", 7, 250, 0, P, hist({ 17: 4, 18: 5, 19: 3 }))).toEqual({ ease: 250, interval: 19 });
    expect(osrSchedule("good", 10, 250, 0, P, hist({ 23: 5, 26: 1 }))).toEqual({ ease: 250, interval: 25 });
    expect(osrSchedule("good", 25, 250, 0, P, hist({ 2: 5, 59: 8, 60: 9, 61: 3, 62: 5, 63: 4, 64: 4, 65: 8, 66: 2, 67: 10 }))).toEqual({ ease: 250, interval: 66 });
    expect(osrSchedule("good", 500, 250, 0, P, hist({ 1245: 7, 1246: 4, 1247: 2, 1248: 9, 1249: 5, 1250: 4, 1251: 1, 1252: 1, 1254: 1 }))).toEqual({ ease: 250, interval: 1253 });
  });
  test("again starts over today", () => {
    expect(osrSchedule("again", 30, 250, 0, P, hist({}))).toEqual({ ease: 230, interval: 0 });
  });
});

describe("schedule comments", () => {
  test("reads SM-2 and FSRS schedules, new cards as null", () => {
    const c = parseSrComment("Q::A <!--SR:!2026-12-25,3,250!2000-01-01,1,250!fsrs,2026-12-30T10:00:00.000Z,5,4.2,5.1,2,3,0,0,2026-12-25T10:00:00.000Z-->");
    expect(c?.schedules).toEqual([
      { kind: "sm2", due: "2026-12-25", interval: 3, ease: 250 },
      null,
      { kind: "fsrs", due: Date.parse("2026-12-30T10:00:00.000Z"), interval: 5, stability: 4.2, difficulty: 5.1, state: 2, reps: 3, lapses: 0, learningSteps: 0, lastReview: Date.parse("2026-12-25T10:00:00.000Z") },
    ]);
  });
  test("writes back where the plugin writes", () => {
    const comment = formatSrComment([{ kind: "sm2", due: "2026-12-25", interval: 3, ease: 250 }, null]);
    expect(comment).toBe("<!--SR:!2026-12-25,3,250!2000-01-01,1,250-->");
    expect(withSrComment("Q::A", comment)).toBe(`Q::A\n${comment}`);
    expect(withSrComment("Q::A ^abc", comment)).toBe(`Q::A ^abc\n${comment}`);
    expect(withSrComment("Q::A ^abc", comment, { sameLine: true })).toBe(`Q::A ${comment} ^abc`);
    expect(withSrComment("Q::A\n<!--SR:!2026-01-01,1,230-->", comment)).toBe(`Q::A\n${comment}`);
    expect(withSrComment("Q::A <!--SR:!2026-01-01,1,230-->", comment, { sameLine: true })).toBe(`Q::A ${comment}`);
    expect(withSrComment("Q::A\n> [!sr|card-metadata]\n> <!--SR:!2026-01-01,1,230-->", comment)).toBe(`Q::A\n> [!sr|card-metadata]\n> ${comment}`);
    expect(stripSr("Q\n?\nA\n<!--SR:!2026-01-01,1,230-->")).toBe("Q\n?\nA");
  });
  test("question parts: tag, block id, schedules", () => {
    const p = osrQuestionParts("#flashcards/science  Q2::A2 <!--SR:!2023-10-16,34,290--> ^d7cee0");
    expect(p.body).toBe("Q2::A2");
    expect(p.tag).toBe("flashcards/science");
    expect(p.blockId).toBe("d7cee0");
    expect(p.schedules).toEqual([{ kind: "sm2", due: "2023-10-16", interval: 34, ease: 290 }]);
  });
});

describe("cards", () => {
  test("expands each type", () => {
    expect(osrExpand("single", "Q::A", DEFAULT_OSR_SYNTAX)).toEqual([{ front: "Q", back: "A" }]);
    expect(osrExpand("single-rev", "Q:::A", DEFAULT_OSR_SYNTAX)).toEqual([{ front: "Q", back: "A" }, { front: "A", back: "Q" }]);
    expect(osrExpand("multi-rev", "Q\n??\nA", DEFAULT_OSR_SYNTAX)).toHaveLength(2);
    const cz = osrExpand("cloze", "Paris is the ==capital== of ==France==", DEFAULT_OSR_SYNTAX);
    expect(cz).toEqual([
      { front: "Paris is the ==[...]== of France", back: "Paris is the ==capital== of France" },
      { front: "Paris is the capital of ==[...]==", back: "Paris is the capital of ==France==" },
    ]);
  });

  const note = (path: string, content: string): Note => ({ path, content, starred: false, createdAt: 0, updatedAt: 0, snapshots: [] });
  const obs = { headers: false, bullets: false, tables: true, profile: "obsidian" as const, osr: DEFAULT_OSR_SYNTAX };

  test("obsidian syntax: only tagged notes, ?? is reversed, schedules read", () => {
    const tagged = note("Bio/Cells.md", "---\ntags:\n  - flashcards/bio\n---\n# Cells\n\nWhat is ATP? :: Energy\n<!--SR:!2026-12-25,3,250-->\n\nFront\n??\nBack\n\nThe ==mitochondria== is the powerhouse\n\n| a | b |\n|---|---|\n| x | y |\n\ntitle:: dataview field");
    const plain = note("Other.md", "Q :: A\n| a | b |\n|---|---|\n| x | y |");
    const cards = extractFlashcardsAdvanced([tagged, plain], obs);
    expect(cards.every((c) => c.sourcePath === "Bio/Cells.md")).toBe(true);
    const basic = cards.find((c) => c.question === "What is ATP?")!;
    expect(basic.answer).toBe("Energy");
    expect(basic.osr?.schedule).toEqual({ kind: "sm2", due: "2026-12-25", interval: 3, ease: 250 });
    expect(basic.context).toBe("Cells");
    expect(basic.tags).toContain("flashcards/bio");
    expect(cards.filter((c) => c.kind === "reversible").map((c) => c.question)).toEqual(["Front", "Back"]);
    expect(cards.find((c) => c.kind === "cloze")?.question).toBe("The ==[...]== is the powerhouse");
    expect(cards.filter((c) => c.kind === "table")).toHaveLength(1);
    // `title:: dataview field` is a plugin card too (as in the plugin).
    expect(cards.some((c) => c.question === "title")).toBe(true);
  });

  test("nosidian syntax keeps its own rules and reads SR comments", () => {
    const n = note("N.md", "Q :: A <!--SR:!2026-12-25,3,250-->\nFront\n??\nBack\n+++");
    const cards = extractFlashcardsAdvanced([n]);
    expect(cards[0].answer).toBe("A");
    expect(cards[0].osr?.schedule).toEqual({ kind: "sm2", due: "2026-12-25", interval: 3, ease: 250 });
    expect(cards[1].kind).toBe("multiline");
  });

  test("ignore tags and the cards note", () => {
    const a = note("A.md", "#flashcards #skip\nQ::A");
    const b = note("Flashcards.md", "Q2::A2");
    const syn = { ...DEFAULT_OSR_SYNTAX, ignoreTags: ["skip"] };
    expect(extractFlashcardsAdvanced([a, b], { ...obs, osr: syn, cardsNote: "Flashcards.md" }).map((c) => c.question)).toEqual(["Q2"]);
  });
});

describe("scheduler", () => {
  const now = new Date(2026, 11, 20, 10).getTime();
  const osrPreset = BUILTIN_PRESETS.find((p) => p.id === "obsidian-sr")!;
  test("plugin SM-2 schedules by date", () => {
    const st = scheduleCardReview(undefined, "c", 3, osrPreset, now, {}, 4000);
    expect(st.intervalDays).toBe(3);
    expect(st.ease).toBe(2.5);
    expect(new Date(st.dueAt).getDate()).toBe(23);
    const hard = scheduleCardReview(st, "c", 2, osrPreset, st.dueAt, {}, 4000);
    expect(hard.intervalDays).toBe(2); // 3 × 0.5, rounded by load balancing as in the plugin
    expect(hard.ease).toBeCloseTo(2.3);
  });
  test("a new card starts from its note's ease", () => {
    const st = scheduleCardReview(undefined, "c", 3, osrPreset, now, {}, 4000, { noteEase: 200 });
    expect(st.intervalDays).toBe(2);
  });
  test("FSRS uses learning steps, then days", () => {
    const fsrsPreset = { ...BUILTIN_PRESETS[0], fuzzEnabled: false, loadBalanceEnabled: false };
    const a = scheduleCardReview(undefined, "c", 3, fsrsPreset, now);
    expect(a.dueAt - now).toBe(10 * 60_000);
    const b = scheduleCardReview(a, "c", 3, fsrsPreset, a.dueAt);
    expect(b.intervalDays).toBeGreaterThanOrEqual(1);
    expect(b.fsrsState).toBe(2);
    const higher = scheduleCardReview(b, "c", 3, { ...fsrsPreset, desiredRetention: 0.97 }, b.dueAt);
    const lower = scheduleCardReview(b, "c", 3, { ...fsrsPreset, desiredRetention: 0.8 }, b.dueAt);
    expect(lower.intervalDays).toBeGreaterThan(higher.intervalDays);
  });
  test("schedules round-trip through the note comment", () => {
    const sm2 = stateFromSr({ kind: "sm2", due: "2026-12-25", interval: 3, ease: 250 }, "c");
    expect(srFromState(sm2)).toEqual({ kind: "sm2", due: "2026-12-25", interval: 3, ease: 250 });
    const f = { kind: "fsrs" as const, due: now, interval: 5, stability: 4.2, difficulty: 5.1, state: 2, reps: 3, lapses: 1, learningSteps: 0, lastReview: now - 5 * DAY_MS };
    expect(srFromState(stateFromSr(f, "c"))).toEqual(f);
  });
  test("day start", () => {
    setDayStartHour(4);
    expect(new Date(startOfStudyDay(new Date(2026, 11, 20, 2).getTime())).getDate()).toBe(19);
    expect(new Date(startOfStudyDay(new Date(2026, 11, 20, 5).getTime())).getHours()).toBe(4);
    setDayStartHour(0);
  });
  test("no leeches when the threshold is 0", () => {
    let st: SRSCardState | undefined;
    for (let i = 0; i < 8; i++) st = scheduleCardReview(st, "c", 1, osrPreset, now + i * DAY_MS);
    expect(st!.suspended).toBeFalsy();
  });
});

describe("other pieces", () => {
  test("tags and sub-tags", () => {
    expect(tagIn("flashcards/maths", ["flashcards"])).toBe(true);
    expect(tagIn("flashcardsx", ["flashcards"])).toBe(false);
  });
  test("note schedules in front matter", () => {
    expect(noteScheduleOf({ "sr-due": "2026-12-25", "sr-interval": "3", "sr-ease": "250" })).toEqual({ due: "2026-12-25", interval: 3, ease: 250 });
    expect(noteScheduleOf({ "sr-due": "25-12-2026", "sr-interval": "3", "sr-ease": "250" })?.due).toBe("2026-12-25");
    expect(noteScheduleOf({})).toBeNull();
  });
  test("page rank favours linked notes", () => {
    const r = pageRanks(new Map([["a", new Map([["c", 1]])], ["b", new Map([["c", 1]])]]));
    expect(r.get("c")!).toBeGreaterThan(r.get("a")!);
  });
  test("plugin settings", () => {
    const imp = readOsrSettings({ settings: { flashcardTags: ["#cards"], singleLineCardSeparator: "==>", algorithm: "FSRS", startOfDay: "04:00:00", clozePatterns: ["**[123;;]answer[;;hint]**"], flashcardAgainText: "Again!" } });
    expect(imp.syntax.flashcardTags).toEqual(["cards"]);
    expect(imp.syntax.single).toBe("==>");
    expect(imp.algorithm).toBe("fsrs");
    expect(imp.dayStartHour).toBe(4);
    expect(imp.syntax.clozePatterns).toEqual(["**[123;;]answer[;;hint]**"]);
    expect(imp.ratingLabels[1]).toBe("Again!");
    expect(readOsrSettings(null).syntax.clozePatterns).toEqual(["==[123;;]answer[;;hint]=="]);
  });
  test("an edited card keeps its history", () => {
    const card = (id: string, q: string, line: number): Flashcard => ({ id, siblingKey: id, kind: "basic", question: q, answer: "x", sourcePath: "N.md", sourceName: "N", lineNumber: line, endLineNumber: line, tags: [], folder: "Root", dependencies: [] });
    const st = { cardId: "old", reps: 3, path: "N.md", line: 4, q: "What is the capital of France?" } as SRSCardState;
    const plan = adoptionPlan({ old: st }, [card("new", "What is the capital city of France?", 4), card("other", "Something else", 9)]);
    expect(plan.moves).toEqual([{ from: "old", to: "new" }]);
    expect(similarity("abc", "xyz")).toBe(0);
  });
});
