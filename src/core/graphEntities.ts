// Links the graph finds in note properties, so things connect without a note
// in between: two films by the same director, two books by one author, a
// person and the company they work at. A value that names an existing note
// links straight to it; any other value shared by enough notes becomes a
// small "shared value" node joining them.
import { parseFrontmatter } from "./markdown";
import { getProp, setProp } from "../lib/frontmatter";

/** Properties read by default (lower case; "_" and "-" and spaces are the same). */
export const DEFAULT_LINK_FIELDS = [
  "author", "authors", "director", "directors", "creator", "creators", "writer", "writers", "cast", "actors", "actor",
  "publisher", "publishers", "translator", "translators", "studio", "network", "series", "collection", "universe", "genre", "genres",
  "recommended_by", "people", "person", "related", "with", "friends", "family",
  "company", "work", "organization", "team", "city", "country", "place", "places", "location", "project", "topic", "topics",
];

export interface FieldNote { path: string; content: string }

export interface FieldLink {
  /** The note that has the property. */
  from: string;
  /** Property name as written. */
  field: string;
  /** The value as shown. */
  value: string;
  /** Existing note the value names, if any. */
  note?: string;
}

export interface SharedValue {
  /** Stable node id: "~" plus the normalised value. */
  id: string;
  label: string;
  fields: string[];
  notes: string[];
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
export const fieldKey = (s: string) => s.trim().toLowerCase().replace(/[\s-]+/g, "_");

/** Split a property value into the separate things it names. */
export function fieldValues(v: string | string[] | undefined): string[] {
  const parts = Array.isArray(v) ? v : (v ?? "").split(/,|;| \/ /);
  const out: string[] = [];
  for (let p of parts) {
    p = p.trim().replace(/^["']|["']$/g, "").trim();
    // An unquoted [[link]] in a YAML list arrives as "[link]".
    if (/^\[[^[\]]+\]$/.test(p)) p = `[${p}]`;
    const link = /^\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]$/.exec(p);
    if (link) p = link[1].trim();
    if (!p || p.length > 80 || /^(unknown|none|n\/a|-|—|null|true|false)$/i.test(p)) continue;
    if (/^[\d.,:/\s-]+$/.test(p) || /^https?:\/\//i.test(p)) continue;
    out.push(p);
  }
  return out;
}

/** Frontmatter properties, including YAML block lists ("key:" then "  - item" lines). */
export function readProps(content: string): Record<string, string | string[]> {
  const { props, rawYaml } = parseFrontmatter(content);
  const lines = rawYaml.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = /^([^\s:#][^:]*):\s*$/.exec(lines[i]);
    if (!m) continue;
    const items: string[] = [];
    while (i + 1 < lines.length && /^\s+-\s+/.test(lines[i + 1])) items.push(lines[++i].replace(/^\s+-\s+/, "").trim());
    if (items.length) props[m[1].trim()] = items;
  }
  return props;
}

/**
 * Read the chosen properties of every note. `resolve` turns a value into an
 * existing note path (or null). Values linking a note to itself are skipped.
 */
export function readFieldLinks(notes: FieldNote[], fields: string[], resolve: (value: string) => string | null): FieldLink[] {
  const want = new Set(fields.map(fieldKey));
  const out: FieldLink[] = [];
  for (const n of notes) {
    if (!n.content.startsWith("---")) continue;
    const props = readProps(n.content);
    for (const [k, v] of Object.entries(props)) {
      if (!want.has(fieldKey(k))) continue;
      for (const value of fieldValues(v)) {
        const note = resolve(value) ?? undefined;
        if (note === n.path) continue;
        out.push({ from: n.path, field: k, value: value.split("/").pop()!.replace(/\.md$/i, ""), note });
      }
    }
  }
  return out;
}

/** Values with no note of their own, shared by at least `min` notes. */
export function sharedValues(links: FieldLink[], min = 2): SharedValue[] {
  const by = new Map<string, { label: string; fields: Set<string>; notes: Set<string> }>();
  for (const l of links) {
    if (l.note) continue;
    const key = norm(l.value);
    let e = by.get(key);
    if (!e) by.set(key, (e = { label: l.value, fields: new Set(), notes: new Set() }));
    e.fields.add(fieldKey(l.field));
    e.notes.add(l.from);
  }
  return [...by.entries()]
    .filter(([, e]) => e.notes.size >= Math.max(1, min))
    .map(([key, e]) => ({ id: `~${key}`, label: e.label, fields: [...e.fields].sort(), notes: [...e.notes].sort() }))
    .sort((a, b) => b.notes.length - a.notes.length || a.label.localeCompare(b.label));
}

/** Hand-made graph links, stored per vault. */
export interface ManualLink { a: string; b: string; label?: string }

export const linkKey = (a: string, b: string) => [a, b].sort().join("\u0000");

/** Add a link (no duplicates, no self links); returns the new list. */
export function addManualLink(list: ManualLink[], a: string, b: string, label?: string): ManualLink[] {
  if (!a || !b || a === b || list.some((l) => linkKey(l.a, l.b) === linkKey(a, b))) return list;
  return [...list, label ? { a, b, label } : { a, b }];
}

export function removeManualLink(list: ManualLink[], a: string, b: string): ManualLink[] {
  return list.filter((l) => linkKey(l.a, l.b) !== linkKey(a, b));
}

/** Keep manual links in step when a note is renamed or deleted. */
export function renameInLinks(list: ManualLink[], from: string, to: string | null): ManualLink[] {
  return list
    .map((l) => ({ ...l, a: l.a === from ? to ?? "" : l.a, b: l.b === from ? to ?? "" : l.b }))
    .filter((l) => l.a && l.b && l.a !== l.b);
}

// ---------- Links drawn in the graph, written into the notes ----------

/** The property hand-drawn graph links are written to (also read as a link field). */
export const RELATED_FIELD = "related";

const linkTarget = (v: string) => /^\[?\[([^\]|#]+)/.exec(v.trim().replace(/^["']|["']$/g, ""))?.[1]?.trim().toLowerCase() ?? v.trim().toLowerCase();

/** Does the note's `related` property already name `name` (a note title or path without .md)? */
export function hasRelated(src: string, name: string): boolean {
  const v = getProp(src, RELATED_FIELD);
  const list = Array.isArray(v) ? v : v ? [v] : [];
  const want = name.toLowerCase();
  return list.some((x) => { const t = linkTarget(x); return t === want || t.split("/").pop() === want.split("/").pop(); });
}

/** Add [[name]] to the note's `related` property (a list), keeping what is there. */
export function addRelated(src: string, name: string): string {
  if (hasRelated(src, name)) return src;
  const v = getProp(src, RELATED_FIELD);
  const list = Array.isArray(v) ? v : v ? [v] : [];
  return setProp(src, RELATED_FIELD, [...list, `[[${name}]]`]);
}

/** Take [[name]] out of the note's `related` property (the property goes when it is empty). */
export function removeRelated(src: string, name: string): string {
  if (!hasRelated(src, name)) return src;
  const v = getProp(src, RELATED_FIELD);
  const list = Array.isArray(v) ? v : v ? [v] : [];
  const want = name.toLowerCase();
  const rest = list.filter((x) => { const t = linkTarget(x); return !(t === want || t.split("/").pop() === want.split("/").pop()); });
  return setProp(src, RELATED_FIELD, rest.length ? rest : undefined);
}

// ---------- Kinds of nodes: notes, films and series, books, people ----------

/** Properties that name people or companies: one note naming them is enough to show them in the graph. */
export const PEOPLE_FIELDS = new Set([
  "author", "authors", "director", "directors", "creator", "creators", "writer", "writers", "cast", "actors", "actor",
  "publisher", "publishers", "translator", "translators", "studio", "network", "recommended_by", "mentioned_by",
  "people", "person", "with", "friends", "family",
]);
/** Credit properties every film, series and book note has, read even when the graph's list misses them. */
export const MEDIA_FIELDS = ["director", "cast", "writers", "studio", "author", "translator", "publisher", "recommended_by"];

export type NodeKind = "note" | "film" | "book" | "person";

/** What a note is, from its `type` property (written by the media shelf and people pages) or its folder. */
export function noteKind(content: string, path: string, peopleFolder = "People"): NodeKind {
  const type = /^---[\s\S]*?^type:\s*["']?([\w-]+)/m.exec(content.slice(0, 2000))?.[1]?.toLowerCase();
  if (type === "movie" || type === "series" || type === "film" || type === "tv") return "film";
  if (type === "book") return "book";
  if (type === "person" || type === "people" || type === "contact") return "person";
  if (path.toLowerCase().startsWith(`${peopleFolder.toLowerCase()}/`)) return "person";
  return "note";
}
