// A `.base` file: YAML with filters, formulas, property names, summaries and
// views, in Obsidian's own format. Edits go through the YAML document, so
// comments and keys this app does not know stay in the file.
import { parseDocument, type Document } from "yaml";

export type FilterNode = string | { and: FilterNode[] } | { or: FilterNode[] } | { not: FilterNode[] };
export type Conj = "and" | "or" | "not";
export interface SortBy { property: string; direction: "ASC" | "DESC" }
export type ViewType = "table" | "cards" | "list" | "kanban";
export interface ViewDef {
  /** As written; anything unknown is shown as a table. */
  type: string;
  name: string;
  filters: FilterNode | null;
  order: string[];
  sort: SortBy[];
  groupBy: SortBy | null;
  groupOrder: (string | null)[] | null;
  limit: number | null;
  summaries: Record<string, string>;
  columnSize: Record<string, number>;
  /** The view's own settings (row height, card size, markers...). */
  opt: Record<string, unknown>;
}
export interface BaseDef {
  filters: FilterNode | null;
  formulas: Record<string, string>;
  names: Record<string, string>;
  summaries: Record<string, string>;
  views: ViewDef[];
}

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const words = (v: unknown): Record<string, string> => Object.fromEntries(Object.entries(rec(v)).filter(([, x]) => x !== null && typeof x !== "object").map(([k, x]) => [k, String(x)]));

/** One id for every property: `status` and `note.status` are the same one. */
export const propId = (id: string) => (/^(file|formula|note)\./.test(id) ? id : `note.${id}`);
/** How Obsidian writes an id in the file: note properties without their prefix, when that is clear. */
export const writeId = (id: string) => (id.startsWith("note.") && !/^note\.(file|formula|note)\./.test(id) ? id.slice(5) : id);

export function readFilter(v: unknown): FilterNode | null {
  if (typeof v === "string") return v.trim() ? v : null;
  if (typeof v === "boolean" || typeof v === "number") return String(v);
  const o = rec(v);
  for (const k of ["and", "or", "not"] as const) {
    if (!(k in o)) continue;
    const list = (Array.isArray(o[k]) ? (o[k] as unknown[]) : [o[k]]).map(readFilter).filter((x): x is FilterNode => x !== null);
    return { [k]: list } as FilterNode;
  }
  return null;
}
export const conjOf = (f: Exclude<FilterNode, string>): Conj => ("and" in f ? "and" : "or" in f ? "or" : "not");
export const partsOf = (f: Exclude<FilterNode, string>): FilterNode[] => (f as Record<Conj, FilterNode[]>)[conjOf(f)];

const readSort = (v: unknown): SortBy | null => {
  const o = typeof v === "string" ? { property: v } : rec(v);
  const id = (o as { property?: unknown; column?: unknown }).property ?? (o as { column?: unknown }).column;
  return typeof id === "string" ? { property: propId(id), direction: /^desc$/i.test(String((o as { direction?: unknown }).direction ?? "")) ? "DESC" : "ASC" } : null;
};

const KEYS = new Set(["type", "name", "filters", "order", "sort", "groupBy", "groupOrder", "limit", "summaries", "columnSize"]);

function readView(v: unknown, i: number): ViewDef {
  const o = rec(v);
  const byId = <T>(x: Record<string, T>) => Object.fromEntries(Object.entries(x).map(([k, y]) => [propId(k), y]));
  return {
    type: typeof o.type === "string" ? o.type : "table",
    name: typeof o.name === "string" && o.name ? o.name : `View ${i + 1}`,
    filters: readFilter(o.filters),
    order: Array.isArray(o.order) ? [...new Set(o.order.filter((x): x is string => typeof x === "string").map(propId))] : [],
    sort: Array.isArray(o.sort) ? o.sort.map(readSort).filter((x): x is SortBy => !!x) : [],
    groupBy: readSort(o.groupBy),
    groupOrder: Array.isArray(o.groupOrder) ? o.groupOrder.map((x) => (x === null ? null : String(x))) : null,
    limit: Number(o.limit) > 0 ? Math.floor(Number(o.limit)) : null,
    summaries: byId(words(o.summaries)),
    columnSize: Object.fromEntries(Object.entries(byId(rec(o.columnSize))).filter(([, x]) => Number(x) > 0).map(([k, x]) => [k, Number(x)])),
    opt: Object.fromEntries(Object.entries(o).filter(([k]) => !KEYS.has(k))),
  };
}

/** Read a base; `error` says what is wrong with the YAML, and then nothing should be written to it. */
export function parseBase(src: string): { base: BaseDef; error: string | null } {
  const doc = parseDocument(src, { prettyErrors: true });
  let data: Record<string, unknown> = {};
  let error = doc.errors[0]?.message.split("\n")[0] ?? null;
  if (!error) {
    try {
      const raw: unknown = doc.toJS({ maxAliasCount: 50 });
      if (raw !== null && raw !== undefined && (typeof raw !== "object" || Array.isArray(raw))) error = "YAML";
      data = rec(raw);
    } catch (e) { error = String((e as Error).message); }
  }
  const views = Array.isArray(data.views) ? data.views.map(readView) : [];
  return {
    error,
    base: {
      filters: readFilter(data.filters),
      formulas: words(data.formulas),
      names: Object.fromEntries(Object.entries(rec(data.properties)).map(([k, v]) => [propId(k), rec(v).displayName]).filter((x): x is [string, string] => typeof x[1] === "string" && !!x[1])),
      summaries: words(data.summaries),
      views: views.length ? views : [readView({ type: "table", name: "Table" }, 0)],
    },
  };
}

/** Change a base's text. A file with broken YAML is returned as it is. */
export function editBase(src: string, change: (doc: Document) => void): string {
  const doc = parseDocument(src);
  if (doc.errors.length) return src;
  if (doc.contents === null || typeof (doc.contents as { set?: unknown }).set !== "function") doc.contents = doc.createNode({}) as never;
  change(doc);
  return doc.toString({ lineWidth: 0 });
}

/** Set or remove (undefined) a key, and take away parents that end up empty. */
export function put(doc: Document, path: (string | number)[], value: unknown): void {
  if (value !== undefined) { doc.setIn(path, doc.createNode(value)); return; }
  if (!doc.hasIn(path)) return;
  doc.deleteIn(path);
  const parent = path.slice(0, -1);
  const left = parent.length ? doc.getIn(parent) as { items?: unknown[] } | undefined : undefined;
  if (left?.items && !left.items.length && typeof parent[parent.length - 1] === "string") doc.deleteIn(parent);
}

/** The first views entry, made when the file has none. */
export function ensureViews(doc: Document): void {
  const v = doc.get("views") as { items?: unknown[] } | undefined;
  if (!v?.items?.length) doc.set("views", doc.createNode([{ type: "table", name: "Table" }]));
}

/** A key in a map whose keys may be written with or without `note.`. */
export function keyFor(doc: Document, path: (string | number)[], id: string): string {
  for (const k of [writeId(id), id]) if (doc.hasIn([...path, k])) return k;
  return writeId(id);
}
