// Which day a note belongs to, for the calendar: dates in its front matter
// (date, created, day…), and adding a `created` date to a note made for a day
// in the calendar when its template gave it none.
import { isoDate } from "../lib/dates";

/** Front matter keys that say which day a note is for or was made on. */
export const DAY_KEYS = ["date", "day", "created", "created_at", "createdAt", "created-at", "creation_date", "creation-date", "date_created", "date-created"];
const KEY = new RegExp(`^(${DAY_KEYS.map((k) => k.replace(/[-_]/g, "[-_]?")).join("|")})\\s*:\\s*(.*)$`, "i");
/** A date at the start of a value: 2026-12-21, "2026-12-21 10:30", [[2026-12-21]], 2026/12/21. */
const YMD = /^[\s"'[]*(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?![\d])/;

const pad = (n: string) => n.padStart(2, "0");
const front = (text: string) => /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);

/** The days (YYYY-MM-DD) a note's front matter gives it, each once. */
export function noteDates(text: string): string[] {
  const m = front(text);
  if (!m) return [];
  const out = new Set<string>();
  const lines = m[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = KEY.exec(lines[i]);
    if (!kv) continue;
    const values = kv[2].trim() ? [kv[2]] : [];
    // A block list under the key (created:\n  - 2026-12-21).
    while (!values.length && i + 1 < lines.length && /^\s+-\s*/.test(lines[i + 1])) values.push(lines[++i].replace(/^\s+-\s*/, ""));
    for (const v of values) {
      const d = YMD.exec(v);
      const mo = d ? Number(d[2]) : 0, da = d ? Number(d[3]) : 0;
      if (d && mo >= 1 && mo <= 12 && da >= 1 && da <= 31) out.add(`${d[1]}-${pad(d[2])}-${pad(d[3])}`);
    }
  }
  return [...out];
}

/**
 * A note made for `date` from the calendar: when its front matter gives it no
 * day, add `created: YYYY-MM-DD` so the calendar finds it on that day. `at`
 * (a cursor offset, -1 for none) moves with the text.
 */
export function datedText(text: string, date: Date, at = -1): { text: string; at: number } {
  if (noteDates(text).length) return { text, at };
  const line = `created: ${isoDate(date)}`;
  const m = front(text);
  if (!m) {
    const head = `---\n${line}\n---\n`;
    return { text: head + text, at: at < 0 ? at : at + head.length };
  }
  // Before the closing ---, after the last property.
  const pos = (text[3] === "\r" ? 5 : 4) + m[1].length;
  const add = `${m[1] ? "\n" : ""}${line}`;
  return { text: text.slice(0, pos) + add + text.slice(pos), at: at < pos ? at : at + add.length };
}
