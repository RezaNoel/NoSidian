// What a view shows: the files its filters keep, sorted, grouped and cut to
// its limit, with a summary for each column.
import { ExprError, context, evaluate, fileField, formula, parse, stat, unique, type Ctx } from "./expr";
import { DateV, between, compare, isEmpty, text, truthy, typeName, type FileInfo, type Host, type Value } from "./values";
import { conjOf, partsOf, type BaseDef, type FilterNode, type SortBy, type ViewDef } from "./doc";

export interface Row { file: FileInfo; ctx: Ctx }
export interface Group { key: string | null; value: Value; rows: Row[] }

/** The value of a column for a row; an ExprError when its formula fails. */
export function cell(row: Row, id: string): Value | ExprError {
  try {
    if (id.startsWith("formula.")) return formula(id.slice(8), row.ctx);
    if (id.startsWith("file.")) return fileField(row.file, id.slice(5));
    const key = id.replace(/^note\./, "");
    const props = row.file.props;
    if (Object.prototype.hasOwnProperty.call(props, key)) return props[key] ?? null;
    const hit = Object.keys(props).find((k) => k.toLowerCase() === key.toLowerCase());
    return hit === undefined ? null : props[hit] ?? null;
  } catch (e) { return e instanceof ExprError ? e : new ExprError("type", id); }
}
export const cellValue = (row: Row, id: string): Value => { const v = cell(row, id); return v instanceof ExprError ? null : v; };

/** A filter that fails for a file leaves the file out; the first failure is kept to show. */
export function passes(f: FilterNode | null, ctx: Ctx, fail?: (e: ExprError, src: string) => void): boolean {
  if (f === null) return true;
  if (typeof f === "string") {
    try { return truthy(evaluate(parse(f), ctx)); } catch (e) { if (e instanceof ExprError) fail?.(e, f); return false; }
  }
  const parts = partsOf(f);
  switch (conjOf(f)) {
    case "and": return parts.every((x) => passes(x, ctx, fail));
    case "or": return !parts.length || parts.some((x) => passes(x, ctx, fail));
    case "not": return !parts.some((x) => passes(x, ctx, fail));
  }
}

const by = (s: SortBy) => (a: Row, b: Row): number => {
  const x = cellValue(a, s.property), y = cellValue(b, s.property);
  // Files with nothing there come last, whichever way the rest is sorted.
  if (isEmpty(x) || isEmpty(y)) return Number(isEmpty(x)) - Number(isEmpty(y));
  return s.direction === "DESC" ? compare(y, x) : compare(x, y);
};

/** The group a value belongs to; lists group by all of their items together. */
export const groupKey = (v: Value): string | null => (isEmpty(v) ? null : text(v));

export interface Result { rows: Row[]; total: number; groups: Group[]; /** Every group there is, also hidden ones (for the group menu). */ allGroups: (string | null)[]; error: { error: ExprError; src: string } | null }

export function run(base: BaseDef, view: ViewDef, files: readonly FileInfo[], host: Host, self: FileInfo | null, search = ""): Result {
  let error: Result["error"] = null;
  const fail = (e: ExprError, src: string) => { error ??= { error: e, src }; };
  let rows: Row[] = [];
  for (const file of files) {
    const ctx = context(host, file, self, base.formulas);
    if (passes(base.filters, ctx, fail) && passes(view.filters, ctx, fail)) rows.push({ file, ctx });
  }
  const sorts = view.sort.map(by);
  const byName = by({ property: "file.name", direction: "ASC" });
  rows.sort((a, b) => { for (const s of sorts) { const r = s(a, b); if (r) return r; } return sorts.length ? 0 : byName(a, b); });
  const total = rows.length;
  if (view.limit) rows = rows.slice(0, view.limit);
  const q = search.trim().toLocaleLowerCase();
  if (q) {
    const cols = view.order.length ? view.order : ["file.name"];
    rows = rows.filter((r) => cols.some((c) => text(cellValue(r, c)).toLocaleLowerCase().includes(q)));
  }
  if (!view.groupBy) return { rows, total, groups: [{ key: null, value: null, rows }], allGroups: [], error };
  const g = view.groupBy;
  const map = new Map<string | null, Group>();
  for (const r of rows) {
    const value = cellValue(r, g.property);
    const key = groupKey(value);
    let hit = map.get(key);
    if (!hit) map.set(key, (hit = { key, value: key === null ? null : value, rows: [] }));
    hit.rows.push(r);
  }
  const auto = [...map.values()].sort((a, b) => (a.key === null || b.key === null ? Number(a.key === null) - Number(b.key === null) : g.direction === "DESC" ? compare(b.value, a.value) : compare(a.value, b.value)));
  const allGroups = auto.map((x) => x.key);
  for (const k of view.groupOrder ?? []) if (!allGroups.includes(k)) allGroups.push(k);
  const groups = view.groupOrder ? view.groupOrder.map((k) => map.get(k) ?? { key: k, value: k, rows: [] }) : auto;
  return { rows: groups.flatMap((x) => x.rows), total, groups, allGroups, error };
}

// ---------- Summaries ----------

export const SUMMARIES = ["Average", "Min", "Max", "Sum", "Range", "Median", "Stddev", "Earliest", "Latest", "Checked", "Unchecked", "Empty", "Filled", "Unique"] as const;
export type SummaryName = (typeof SUMMARIES)[number];
const FOR: Record<string, SummaryName[]> = {
  number: ["Average", "Min", "Max", "Sum", "Range", "Median", "Stddev"], date: ["Earliest", "Latest", "Range"], boolean: ["Checked", "Unchecked"],
};
export const summariesFor = (type: string): SummaryName[] => [...(FOR[type] ?? []), "Empty", "Filled", "Unique"];

export function summarize(name: string, id: string, rows: Row[], base: BaseDef, host: Host, self: FileInfo | null): Value | ExprError {
  const values = rows.map((r) => cellValue(r, id));
  const nums = values.filter((v): v is number => typeof v === "number");
  const dates = values.filter((v): v is DateV => v instanceof DateV);
  const pick = (better: (a: DateV, b: DateV) => boolean) => (dates.length ? dates.reduce((a, b) => (better(b, a) ? b : a)) : null);
  const custom = Object.prototype.hasOwnProperty.call(base.summaries, name) ? base.summaries[name] : null;
  if (custom !== null) {
    try {
      const file = rows[0]?.file ?? self;
      if (!file) return null;
      return evaluate(parse(custom), { ...context(host, file, self, base.formulas), vars: { values: values.filter((v) => !isEmpty(v)) } });
    } catch (e) { return e instanceof ExprError ? e : new ExprError("type", name); }
  }
  const round = (n: number | null) => (n === null ? null : Number(n.toFixed(2)));
  switch (name) {
    case "Average": return round(stat("mean", nums));
    case "Min": return stat("min", nums);
    case "Max": return stat("max", nums);
    case "Sum": return round(stat("sum", nums));
    case "Median": return round(stat("median", nums));
    case "Stddev": return round(stat("stddev", nums));
    case "Range": {
      if (dates.length) return between(pick((a, b) => a.ms > b.ms)!, pick((a, b) => a.ms < b.ms)!);
      return nums.length ? round(stat("max", nums)! - stat("min", nums)!) : null;
    }
    case "Earliest": return pick((a, b) => a.ms < b.ms);
    case "Latest": return pick((a, b) => a.ms > b.ms);
    case "Checked": return values.filter((v) => v === true).length;
    case "Unchecked": return values.filter((v) => v === false).length;
    case "Empty": return values.filter(isEmpty).length;
    case "Filled": return values.filter((v) => !isEmpty(v)).length;
    case "Unique": return unique(values.filter((v) => !isEmpty(v)), host).length;
    default: return new ExprError("function", name);
  }
}

/** The kind of value most files have in a column: how it is edited, filtered and summarised. */
export function columnType(id: string, files: readonly FileInfo[], rows: readonly Row[]): string {
  if (id.startsWith("file.")) {
    const k = id.slice(5);
    return k === "size" ? "number" : k === "ctime" || k === "mtime" ? "date" : ["tags", "links", "embeds", "backlinks"].includes(k) ? "list" : k === "file" ? "file" : k === "properties" ? "object" : "string";
  }
  const count = new Map<string, number>();
  let seen = 0;
  const add = (v: Value) => { if (isEmpty(v)) return; const ty = typeName(v); count.set(ty, (count.get(ty) ?? 0) + 1); seen++; };
  if (id.startsWith("formula.")) for (const r of rows) { add(cellValue(r, id)); if (seen >= 50) break; }
  else {
    const key = id.replace(/^note\./, "");
    for (const f of files) { add(f.props[key] ?? null); if (seen >= 200) break; }
  }
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "string";
}

// ---------- Copy and export ----------

export function toCsv(cols: { id: string; name: string }[], rows: Row[]): string {
  const q = (s: string) => {
    // A leading =, +, - or @ would run as a formula in a spreadsheet.
    const safe = /^[=+@\t\r]|^-(?!\d)/.test(s) ? `'${s}` : s;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return [cols.map((c) => q(c.name)).join(","), ...rows.map((r) => cols.map((c) => q(text(cellValue(r, c.id)))).join(","))].join("\r\n");
}

export function toMarkdown(cols: { id: string; name: string }[], rows: Row[]): string {
  const q = (s: string) => s.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");
  const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
  return [line(cols.map((c) => q(c.name))), line(cols.map(() => "---")), ...rows.map((r) => line(cols.map((c) => (c.id === "file.name" ? `[[${q(r.file.ext === "md" ? r.file.basename : r.file.name)}]]` : q(text(cellValue(r, c.id))))))) ].join("\n");
}
