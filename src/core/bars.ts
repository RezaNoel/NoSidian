// Bars a person arranges: the row of writing buttons and the phone's bottom
// bar. Both are kept as a comma-separated list of ids; "cmd:<id>" stands for
// any command of the palette.

export const TOOLBAR_DEFAULT = "bold,italic,strike,highlight,code,footnote,img-left,img-center,img-right,h1,h2,h3,list,numbered,task,quote,callout,link,wikilink,codeblock,math,table,divider,attach,record";
export const NAV_DEFAULT = "files,workspace,start,context,more";
/** More than this many buttons get too narrow to hit on a phone. */
export const NAV_MAX = 6;
/** Its place in the bar cannot be given up: it leads to settings and every other tool. */
export const NAV_FIXED = "more";

export function readBar(value: string, known: (id: string) => boolean): string[] {
  return [...new Set(value.split(",").map((x) => x.trim()).filter((x) => x && (x.startsWith("cmd:") || known(x))))];
}

/** The phone's bar always has "more", and never too many buttons. */
export function navBar(value: string, known: (id: string) => boolean): string[] {
  const list = readBar(value, known);
  const kept = list.filter((x) => x !== NAV_FIXED).slice(0, NAV_MAX - 1);
  const at = list.indexOf(NAV_FIXED);
  kept.splice(at < 0 ? kept.length : Math.min(at, kept.length), 0, NAV_FIXED);
  return kept;
}

export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  if (to < 0 || to >= out.length || from === to) return out;
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
}

export type Swipe = "forward" | "back" | "down" | null;

/** What a finished touch was: along the reading direction, against it, a pull down, or nothing. */
export function swipeOf(dx: number, dy: number, ms: number, rtl: boolean, atTop: boolean): Swipe {
  const x = Math.abs(dx), y = Math.abs(dy);
  if (x > 70 && x > y * 2 && ms < 700) return (dx > 0) !== rtl ? "forward" : "back";
  if (atTop && dy > 100 && y > x * 2) return "down";
  return null;
}
