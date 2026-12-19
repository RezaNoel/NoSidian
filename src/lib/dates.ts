// Calendar helpers: Gregorian/Jalali (Solar Hijri) conversion, month grids
// and daily-note file names. Daily-note names always use Gregorian dates so a
// vault stays portable; only the calendar display follows the calendar
// setting (by default the UI language).
import { createSignal } from "solid-js";

const div = (a: number, b: number) => Math.trunc(a / b);
const mod = (a: number, b: number) => a - Math.trunc(a / b) * b;

// Jalali algorithm from jalaali-js (MIT), valid for years -61..3177.
const BREAKS = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];

function jalCal(jy: number) {
  const gy = jy + 621;
  let leapJ = -14;
  let jp = BREAKS[0];
  let jump = 0;
  for (let i = 1; i < BREAKS.length; i++) {
    const jm = BREAKS[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ += div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }
  let n = jy - jp;
  leapJ += div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;
  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  let leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;
  return { leap, gy, march };
}

function g2d(gy: number, gm: number, gd: number) {
  let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}

function d2g(jdn: number) {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { gy, gm, gd };
}

function j2d(jy: number, jm: number, jd: number) {
  const r = jalCal(jy);
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}

function d2j(jdn: number) {
  const gy = d2g(jdn).gy;
  let jy = gy - 621;
  const r = jalCal(jy);
  const jdn1f = g2d(gy, 3, r.march);
  let k = jdn - jdn1f;
  if (k >= 0) {
    if (k <= 185) return { jy, jm: 1 + div(k, 31), jd: mod(k, 31) + 1 };
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  return { jy, jm: 7 + div(k, 30), jd: mod(k, 30) + 1 };
}

export function toJalali(y: number, m: number, d: number) {
  return d2j(g2d(y, m, d));
}

export function fromJalali(jy: number, jm: number, jd: number) {
  return d2g(j2d(jy, jm, jd));
}

export function jalaliMonthLength(jy: number, jm: number): number {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return jalCal(jy).leap === 0 ? 30 : 29;
}

export type CalendarKind = "gregorian" | "persian";

/**
 * Which calendar the app shows, picked in Settings › Calendar apart from the
 * app language: "auto" follows the language (Persian for fa), the others fix
 * one calendar, and the "+" ones show the second calendar's day numbers and
 * month names beside the first.
 */
export type CalendarMode = "auto" | "persian" | "gregorian" | "persian+gregorian" | "gregorian+persian";
export const CALENDAR_MODES: readonly CalendarMode[] = ["auto", "persian", "gregorian", "persian+gregorian", "gregorian+persian"];

// Set from the prefs by the app (see App.tsx); a signal so every calendar redraws.
const [calendarMode, setCalendarModeSignal] = createSignal<CalendarMode>("auto");
export { calendarMode };
export function setCalendarMode(mode: string): void {
  setCalendarModeSignal((CALENDAR_MODES as readonly string[]).includes(mode) ? (mode as CalendarMode) : "auto");
}

/** The main calendar for this language under the current mode. */
export function calendarFor(lang: string, mode: CalendarMode = calendarMode()): CalendarKind {
  if (mode === "auto") return lang === "fa" ? "persian" : "gregorian";
  return mode.startsWith("persian") ? "persian" : "gregorian";
}

/** The calendar shown beside the main one, or null when only one is shown. */
export function secondCalendar(mode: CalendarMode = calendarMode()): CalendarKind | null {
  if (mode === "persian+gregorian") return "gregorian";
  if (mode === "gregorian+persian") return "persian";
  return null;
}

/** First day of the week: 0 = Sunday, 1 = Monday, 6 = Saturday. */
export function weekStartFor(lang: string): number {
  if (lang === "fa" || lang === "ar") return 6;
  if (["en", "ja", "ko", "zh", "hi", "pt-BR"].includes(lang)) return 0;
  return 1;
}

/** A month in the display calendar: `year`/`month` (1-based) are in that calendar. */
export interface MonthRef { kind: CalendarKind; year: number; month: number }

export function monthOf(date: Date, kind: CalendarKind): MonthRef {
  if (kind === "persian") {
    const j = toJalali(date.getFullYear(), date.getMonth() + 1, date.getDate());
    return { kind, year: j.jy, month: j.jm };
  }
  return { kind, year: date.getFullYear(), month: date.getMonth() + 1 };
}

export function shiftMonth(m: MonthRef, by: number): MonthRef {
  const idx = m.year * 12 + (m.month - 1) + by;
  return { kind: m.kind, year: Math.floor(idx / 12), month: (idx % 12) + 1 };
}

/** Local dates of every day in the month, in order. */
export function daysOf(m: MonthRef): Date[] {
  const out: Date[] = [];
  if (m.kind === "persian") {
    const len = jalaliMonthLength(m.year, m.month);
    for (let d = 1; d <= len; d++) {
      const g = fromJalali(m.year, m.month, d);
      out.push(new Date(g.gy, g.gm - 1, g.gd));
    }
  } else {
    const len = new Date(m.year, m.month, 0).getDate();
    for (let d = 1; d <= len; d++) out.push(new Date(m.year, m.month - 1, d));
  }
  return out;
}

/** Month grid as weeks of 7 cells; null cells pad the first and last week. */
export function monthGrid(m: MonthRef, weekStart: number): (Date | null)[][] {
  const days = daysOf(m);
  const lead = (days[0].getDay() - weekStart + 7) % 7;
  const cells: (Date | null)[] = [...Array<null>(lead).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  const weeks: (Date | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** Extra facts some daily-note name formats use. */
export interface DailyNameContext {
  /** Language for weekday and month names (default English). */
  lang?: string;
  /** Birthday "YYYY-MM-DD", for the day-of-life number and the age. */
  birthday?: string;
  /** Write the numbers with Persian digits (۱۴۰۵) instead of 1405. */
  persianDigits?: boolean;
}

const DAY_MS = 86_400_000;
const utcDay = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / DAY_MS;

/** ISO week number (weeks start on Monday; week 1 holds the first Thursday). */
export function isoWeek(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.ceil(((d.getTime() - start) / DAY_MS + 1) / 7);
}

/** The year an ISO week belongs to (the year of its Thursday): 2027-01-01 is in week 53 of 2026. */
export function isoWeekYear(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  return d.getUTCFullYear();
}

/** Whole years since the birthday; null without one. */
export function ageOn(date: Date, birthday?: string): number | null {
  const m = birthday?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  let age = date.getFullYear() - +m[1];
  if (date.getMonth() + 1 < +m[2] || (date.getMonth() + 1 === +m[2] && date.getDate() < +m[3])) age--;
  return age >= 0 ? age : null;
}

/** Days since the birthday, counting the birthday itself as day 1; null without one. */
export function dayOfLife(date: Date, birthday?: string): number | null {
  const m = birthday?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const n = utcDay(date.getFullYear(), date.getMonth() + 1, date.getDate()) - utcDay(+m[1], +m[2], +m[3]) + 1;
  return n > 0 ? n : null;
}

/** Every token a daily-note name pattern understands, longest first so "MMMM" wins over "MM". */
export const DAILY_TOKENS = [
  "jYYYY", "jYY", "jMMMM", "jMMM", "jMM", "jM", "jDDDD", "jDD", "jD", "jWW", "jW",
  "GGGG", "YYYY", "YY", "MMMM", "MMM", "MM", "M", "dddd", "ddd", "DDDD", "DD", "D", "WW", "W", "Q", "LIFE", "AGE",
] as const;
const TOKEN_RE = new RegExp(`\\[([^\\]]*)\\]|${DAILY_TOKENS.join("|")}`, "g");
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

/**
 * Daily note name from a pattern. Tokens: YYYY YY MM M DD D (Gregorian),
 * jYYYY jYY jMM jM jDD jD (Persian solar calendar), jMMMM jMMM (Persian month
 * name), jDDDD (day of the Persian year), jWW jW (week of the Persian year,
 * from Saturday), dddd ddd (weekday), MMMM MMM (month name), WW W (ISO week)
 * with GGGG (the ISO week's year), Q (quarter), DDDD (day of the year), LIFE
 * (day of life) and AGE (age in years), both needing the birthday. Text in
 * [brackets] is kept as it is. Slashes and other characters a file name can't
 * hold become dashes; see dailyNamePath for patterns that make folders.
 */
export function formatDailyName(date: Date, pattern: string, ctx: DailyNameContext = {}): string {
  const y = date.getFullYear();
  const mo = date.getMonth() + 1;
  const d = date.getDate();
  const lang = ctx.lang || "en";
  const fmt = (opts: Intl.DateTimeFormatOptions, cal: "gregory" | "persian" = "gregory") => {
    // Name the calendar: some languages (fa) would otherwise give Persian month names for MMMM.
    try { return new Intl.DateTimeFormat(`${lang}-u-ca-${cal}`, opts).format(date); } catch { return new Intl.DateTimeFormat(`en-u-ca-${cal}`, opts).format(date); }
  };
  const j = toJalali(y, mo, d);
  const doy = utcDay(y, mo, d) - utcDay(y, 1, 1) + 1;
  const jStart = fromJalali(j.jy, 1, 1);
  const jdoy = utcDay(y, mo, d) - utcDay(jStart.gy, jStart.gm, jStart.gd) + 1;
  // Persian weeks start on Saturday; week 1 holds 1 Farvardin.
  const jLead = (new Date(jStart.gy, jStart.gm - 1, jStart.gd).getDay() + 1) % 7;
  const jWeek = Math.floor((jdoy - 1 + jLead) / 7) + 1;
  const life = dayOfLife(date, ctx.birthday);
  const age = ageOn(date, ctx.birthday);
  const tokens: Record<string, () => string> = {
    jYYYY: () => String(j.jy), jYY: () => pad(j.jy % 100), jMMMM: () => fmt({ month: "long" }, "persian"), jMMM: () => fmt({ month: "short" }, "persian"),
    jMM: () => pad(j.jm), jM: () => String(j.jm), jDDDD: () => String(jdoy), jDD: () => pad(j.jd), jD: () => String(j.jd), jWW: () => pad(jWeek), jW: () => String(jWeek),
    GGGG: () => String(isoWeekYear(date)), YYYY: () => String(y), YY: () => pad(y % 100),
    MMMM: () => fmt({ month: "long" }), MMM: () => fmt({ month: "short" }), MM: () => pad(mo), M: () => String(mo),
    dddd: () => fmt({ weekday: "long" }), ddd: () => fmt({ weekday: "short" }),
    DDDD: () => String(doy), DD: () => pad(d), D: () => String(d),
    WW: () => pad(isoWeek(date)), W: () => String(isoWeek(date)), Q: () => String(Math.ceil(mo / 3)),
    LIFE: () => (life === null ? "" : String(life)), AGE: () => (age === null ? "" : String(age)),
  };
  let emptied = false;
  let out = (pattern || "YYYY-MM-DD").replace(TOKEN_RE, (tok, lit?: string) => {
    if (lit !== undefined) return lit;
    const v = tokens[tok]();
    if (!v) emptied = true;
    return v;
  });
  if (ctx.persianDigits) out = out.replace(/[0-9]/g, (c) => FA_DIGITS[+c]);
  // Never let a format produce path separators or reserved characters.
  out = out.replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ").trim();
  // Separators left dangling by an empty part (LIFE without a birthday) are dropped.
  if (emptied) out = out.replace(/^[\s\-_.,·]+|[\s\-_.,·]+$/g, "");
  return out || `${y}-${pad(mo)}-${pad(d)}`;
}

/**
 * Daily note path inside the daily folder. With `folders`, each slash in the
 * pattern starts a folder ("YYYY/MM/YYYY-MM-DD" puts the note in 2026/12);
 * without it the whole pattern is one file name. Brackets may hold slashes.
 */
export function dailyNamePath(date: Date, pattern: string, ctx: DailyNameContext = {}, folders = false): string {
  if (!folders) return formatDailyName(date, pattern, ctx);
  const parts: string[] = [];
  let cur = "", inLit = false;
  for (const ch of pattern || "YYYY-MM-DD") {
    if (ch === "[") inLit = true;
    else if (ch === "]") inLit = false;
    if (ch === "/" && !inLit) { parts.push(cur); cur = ""; } else cur += ch;
  }
  parts.push(cur);
  const names = parts.map((p) => p.trim()).filter(Boolean).map((p) => formatDailyName(date, p, ctx));
  return names.length ? names.join("/") : formatDailyName(date, "", ctx);
}

/** True when the pattern gives two days of the next two years the same name. */
export function dailyNamesRepeat(pattern: string, ctx: DailyNameContext = {}, folders = false, from = new Date()): boolean {
  const seen = new Set<string>();
  for (let i = 0; i < 731; i++) {
    const name = dailyNamePath(new Date(from.getFullYear(), from.getMonth(), from.getDate() + i), pattern, ctx, folders);
    if (seen.has(name)) return true;
    seen.add(name);
  }
  return false;
}

/** Ready-made daily note name formats for Settings. */
export const DAILY_FORMATS = [
  "YYYY-MM-DD",
  "YYYY-MM-DD dddd",
  "dddd, D MMMM YYYY",
  "D MMMM YYYY",
  "YYYY-MM-DD [·] LIFE",
  "GGGG-[W]WW-ddd",
  "jYYYY-jMM-jDD",
  "jYYYY-jMM-jDD dddd",
  "dddd jD jMMMM jYYYY",
  "YYYY-MM-DD [(]jYYYY-jMM-jDD[)]",
] as const;

export function isoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Intl locale tag that renders a calendar (the main display calendar by default). */
export function intlLocale(lang: string, kind: CalendarKind = calendarFor(lang)): string {
  // Spell Gregorian out too: some languages (fa) default to their own calendar.
  return `${lang}-u-ca-${kind === "persian" ? "persian" : "gregory"}`;
}

/** Day number in the second calendar, for the small figure in calendar cells ("" when off). */
export function secondDayLabel(date: Date, lang: string, mode: CalendarMode = calendarMode()): string {
  const k = secondCalendar(mode);
  if (!k) return "";
  try { return new Intl.DateTimeFormat(intlLocale(lang, k), { day: "numeric" }).format(date); } catch { return ""; }
}

/**
 * The second calendar's months covered by a month of the main one, for the
 * calendar title: "Nov – Dec 2026" beside "Azar 1405" ("" when off).
 */
export function secondMonthTitle(days: Date[], lang: string, mode: CalendarMode = calendarMode()): string {
  const k = secondCalendar(mode);
  if (!k || !days.length) return "";
  try {
    const first = days[0], last = days[days.length - 1];
    const loc = intlLocale(lang, k);
    const mo = new Intl.DateTimeFormat(loc, { month: "short" });
    const yr = new Intl.DateTimeFormat(loc, { year: "numeric" });
    const a = mo.format(first), b = mo.format(last), ya = yr.format(first), yb = yr.format(last);
    if (a === b) return `${a} ${ya}`;
    return ya === yb ? `${a} – ${b} ${yb}` : `${a} ${ya} – ${b} ${yb}`;
  } catch { return ""; }
}

/** A full date in the main calendar, followed by the second calendar's date when both are shown. */
export function dualDate(date: Date, lang: string, opts: Intl.DateTimeFormatOptions = { dateStyle: "full" }, mode: CalendarMode = calendarMode()): string {
  const main = new Intl.DateTimeFormat(intlLocale(lang, calendarFor(lang, mode)), opts).format(date);
  const k = secondCalendar(mode);
  if (!k) return main;
  try { return `${main} · ${new Intl.DateTimeFormat(intlLocale(lang, k), { day: "numeric", month: "long", year: "numeric" }).format(date)}`; } catch { return main; }
}
