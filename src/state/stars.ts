// The Starred panel: notes, headings, blocks, folders, searches and the graph,
// in groups and in the person's order. Kept in `.nosidian/stars.json` in the
// shape Obsidian uses for its bookmarks. Which notes are starred is still
// `profile.starred`; this document adds the order and everything else.
import { vaultDoc } from "./persist";
import { profile, updateProfile } from "./workspace";

export interface StarItem {
  type: "file" | "folder" | "search" | "graph" | "group";
  ctime: number;
  title?: string;
  path?: string;
  /** "#Heading" or "#^block" inside `path`. */
  subpath?: string;
  query?: string;
  /** The graph's settings when it was kept. */
  options?: Record<string, unknown>;
  items?: StarItem[];
}

export const stars = vaultDoc<{ items: StarItem[] }>("stars", () => ({ items: [] }));

let last = 0;
/** `ctime` also tells items apart, so no two get the same. */
const now = () => (last = Math.max(Date.now(), last + 1));

/** A plain starred note, without a heading or block. */
const isNote = (x: StarItem) => x.type === "file" && !x.subpath;

/** Every item with its group (null at the top). */
export function eachStar(fn: (x: StarItem, list: StarItem[], group: StarItem | null) => void, list = stars.state.items, group: StarItem | null = null): void {
  for (const x of [...list]) { fn(x, list, group); if (x.items) eachStar(fn, x.items, x); }
}

/** What the panel shows: the kept items, then starred notes that have no place yet. */
export function starTree(): StarItem[] {
  const starred = new Set(profile.starred);
  const placed = new Set<string>();
  const clean = (list: StarItem[]): StarItem[] => list.filter((x) => !isNote(x) || (starred.has(x.path!) && !placed.has(x.path!) && !!placed.add(x.path!))).map((x) => (x.items ? { ...x, items: clean(x.items) } : x));
  const out = clean(stars.state.items);
  return [...out, ...profile.starred.filter((p) => !placed.has(p)).map((path): StarItem => ({ type: "file", path, ctime: 0 }))];
}

export const starKey = (x: StarItem) => (x.ctime ? String(x.ctime) : `note:${x.path}`);

/** Same place as an item kept already? */
const same = (a: StarItem, b: Omit<StarItem, "ctime">) => a.type === b.type && a.path === b.path && a.subpath === b.subpath && a.query === b.query && a.type !== "group" && a.type !== "graph";

export function hasStar(item: Omit<StarItem, "ctime">): boolean {
  let hit = false;
  eachStar((x) => { hit ||= same(x, item); });
  return hit;
}

/** Keep an item, or take it out when it is there. True when it was added. */
export function toggleStarItem(item: Omit<StarItem, "ctime">): boolean {
  if (hasStar(item)) { stars.update((s) => eachStar((x, list) => { if (same(x, item)) list.splice(list.indexOf(x), 1); }, s.items)); return false; }
  stars.update((s) => { s.items.push({ ...item, ctime: now() }); });
  return true;
}

export function addGroup(title: string): void {
  stars.update((s) => { s.items.push({ type: "group", title, ctime: now(), items: [] }); });
}

/** Write the notes that have no place yet into the document, so they can be ordered. */
function place(items: StarItem[]): void {
  const have = new Set<string>();
  eachStar((x) => { if (isNote(x)) have.add(x.path!); }, items);
  for (const path of profile.starred) if (!have.has(path)) items.push({ type: "file", path, ctime: now() });
}

export function updateStar(key: string, fn: (x: StarItem) => void): void {
  stars.update((s) => { place(s.items); eachStar((x) => { if (starKey(x) === key || (key.startsWith("note:") && isNote(x) && x.path === key.slice(5))) fn(x); }, s.items); });
}

/** Take an item out; a group's items move up to where it stood. */
export function removeStar(item: StarItem): void {
  if (isNote(item)) updateProfile((p) => { p.starred = p.starred.filter((x) => x !== item.path); });
  stars.update((s) => eachStar((x, list) => {
    if (starKey(x) === starKey(item) || (isNote(item) && isNote(x) && x.path === item.path)) list.splice(list.indexOf(x), 1, ...(x.items ?? []));
  }, s.items));
}

/** Move an item before or after another, or into a group ("" = the end of the list). */
export function moveStar(item: StarItem, target: StarItem | null, where: "before" | "after" | "inside"): void {
  stars.update((s) => {
    place(s.items);
    const is = (a: StarItem, b: StarItem) => (isNote(b) ? isNote(a) && a.path === b.path : starKey(a) === starKey(b));
    let moved: StarItem | undefined;
    let blocked = false;
    eachStar((x) => { if (is(x, item)) { moved = x; if (target && x.items) eachStar((y) => { blocked ||= is(y, target); }, x.items); } }, s.items);
    if (!moved || blocked || (target && is(moved, target))) return;
    const copy = JSON.parse(JSON.stringify(moved)) as StarItem;
    eachStar((x, list) => { if (is(x, item)) list.splice(list.indexOf(x), 1); }, s.items);
    if (!target) { s.items.push(copy); return; }
    let done = false;
    eachStar((x, list) => {
      if (done || !is(x, target)) return;
      done = true;
      if (where === "inside") (x.items ??= []).push(copy);
      else list.splice(list.indexOf(x) + (where === "after" ? 1 : 0), 0, copy);
    }, s.items);
    if (!done) s.items.push(copy);
  });
}

// Keep the paths right when files move.
if (typeof window !== "undefined") window.addEventListener("nosidian:moved", (e) => {
  const { from, to } = (e as CustomEvent<{ from: string; to: string }>).detail;
  const next = (p: string) => (p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p);
  let any = false;
  eachStar((x) => { any ||= !!x.path && next(x.path) !== x.path; });
  if (any) stars.update((s) => eachStar((x) => { if (x.path) x.path = next(x.path); }, s.items));
});
