// Flashcard deck organisation: the order of decks (drag or move up/down),
// and which cards show (tags, language, level). Pure, so it can be tested
// without the vault.
import type { Flashcard } from "./types";

export const DEFAULT_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];

/** `#lang/…` and `#level/…` set a card's language and level; they are not decks. */
export const isMetaTag = (tag: string) => /^(lang|level)(\/|$)/i.test(tag);

export interface DeckRow { key: string; name: string; depth: number; hasChildren: boolean; tag: boolean; parent: string | null }

const isTag = (k: string) => k.startsWith("#");
const bodyOf = (k: string) => (isTag(k) ? k.slice(1) : k);
export function parentOf(key: string): string | null {
  const body = bodyOf(key);
  const i = body.lastIndexOf("/");
  return i < 0 ? null : (isTag(key) ? "#" : "") + body.slice(0, i);
}

/** Every deck plus the folders and tag paths above it. */
export function withAncestors(decks: Iterable<string>): string[] {
  const keys = new Set<string>();
  for (const d of decks) {
    const parts = bodyOf(d).split("/");
    for (let i = 1; i <= parts.length; i++) keys.add((isTag(d) ? "#" : "") + parts.slice(0, i).join("/"));
  }
  return [...keys];
}

/**
 * Decks as a tree in display order: folder decks first, then tag decks; inside
 * each level, decks the person placed come in their order, the rest by name.
 */
export function orderDeckTree(keys: string[], order: string[] = []): DeckRow[] {
  const rank = new Map(order.map((k, i) => [k, i]));
  const kids = new Map<string | null, string[]>();
  const set = new Set(keys);
  for (const k of keys) {
    const p = parentOf(k);
    const at = p && set.has(p) ? p : null;
    kids.set(at, [...(kids.get(at) ?? []), k]);
  }
  const cmp = (a: string, b: string) => {
    if (isTag(a) !== isTag(b)) return isTag(a) ? 1 : -1;
    const ra = rank.get(a) ?? Infinity;
    const rb = rank.get(b) ?? Infinity;
    return ra !== rb ? ra - rb : a.localeCompare(b);
  };
  const out: DeckRow[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const k of (kids.get(parent) ?? []).sort(cmp)) {
      const body = bodyOf(k);
      out.push({ key: k, name: (isTag(k) ? "#" : "") + body.split("/").pop()!, depth, hasChildren: !!kids.get(k)?.length, tag: isTag(k), parent });
      walk(k, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

/** The decks that share a parent with `key` (itself included), in display order. */
export const siblingsOf = (rows: DeckRow[], key: string): string[] => {
  const row = rows.find((r) => r.key === key);
  return row ? rows.filter((r) => r.parent === row.parent && r.tag === row.tag).map((r) => r.key) : [];
};

/**
 * A new order with `key` moved to `index` among its siblings. The siblings
 * keep their relative order in the saved list, so other levels are untouched.
 */
export function moveDeck(order: string[], siblings: string[], key: string, index: number): string[] {
  const list = siblings.filter((k) => k !== key);
  list.splice(Math.max(0, Math.min(index, list.length)), 0, key);
  const drop = new Set(siblings);
  return [...order.filter((k) => !drop.has(k)), ...list];
}

export interface CardView {
  /** Show only cards with any of these tags (empty: every card). */
  tags: string[];
  /** Show only cards in this language ("" : every language). */
  lang: string;
  /** Show only cards at these levels (empty: every level). */
  levels: string[];
}
export const EMPTY_VIEW: CardView = { tags: [], lang: "", levels: [] };

export function filterCards(cards: Flashcard[], view: CardView, langOf: (c: Flashcard) => string | undefined, levelOf: (c: Flashcard) => string | undefined): Flashcard[] {
  if (!view.tags.length && !view.lang && !view.levels.length) return cards;
  const tags = new Set(view.tags);
  const levels = new Set(view.levels.map((l) => l.toLowerCase()));
  const lang = view.lang.toLowerCase();
  return cards.filter((c) =>
    (!tags.size || c.tags.some((tg) => tags.has(tg) || [...tags].some((s) => tg.startsWith(`${s}/`)))) &&
    (!lang || (langOf(c) ?? "").toLowerCase() === lang) &&
    (!levels.size || levels.has((levelOf(c) ?? "").toLowerCase())),
  );
}

/**
 * The setting a card takes from its decks: the nearest folder above it, then
 * any of its tags (also `#a` for a card tagged `a/b`).
 */
export function inheritFromDeck(map: Record<string, string> | undefined, folder: string, tags: string[]): string | undefined {
  if (!map) return undefined;
  for (let f: string | null = folder; f; f = parentOf(f)) if (map[f]) return map[f];
  for (const tg of tags) for (let k: string | null = `#${tg}`; k; k = parentOf(k)) if (map[k]) return map[k];
  return undefined;
}

/** Levels in the person's order, then any other level a card uses. */
export function levelList(defined: string[], used: Iterable<string>): string[] {
  const out = [...defined];
  const have = new Set(defined.map((l) => l.toLowerCase()));
  for (const l of [...new Set(used)].sort()) if (l && !have.has(l.toLowerCase())) { have.add(l.toLowerCase()); out.push(l); }
  return out;
}

const SPEECH: Record<string, string> = {
  english: "en", german: "de", deutsch: "de", french: "fr", "français": "fr", spanish: "es", "español": "es", italian: "it", russian: "ru",
  japanese: "ja", chinese: "zh", korean: "ko", arabic: "ar", turkish: "tr", portuguese: "pt", hindi: "hi", persian: "fa", farsi: "fa",
  "فارسی": "fa", "انگلیسی": "en", "آلمانی": "de", "فرانسوی": "fr", "اسپانیایی": "es", "عربی": "ar", "ترکی": "tr", "ژاپنی": "ja", "روسی": "ru", "ایتالیایی": "it", "چینی": "zh", "کره‌ای": "ko",
};
/** A speech-synthesis language for a card language like "en", "de-DE" or "German". */
export function speechLang(lang: string | undefined): string | undefined {
  if (!lang) return undefined;
  const l = lang.trim().toLowerCase();
  if (/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(l)) return lang.trim();
  return SPEECH[l];
}
