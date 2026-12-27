// Filters as rows of property, operator and value, and back to the
// expressions Obsidian writes. An expression that does not fit a row stays
// text.
import { ExprError, parse, type Node } from "./expr";
import { parseDate } from "./values";
import { propId, writeId } from "./doc";

export type Op = "is" | "isNot" | "gt" | "lt" | "gte" | "lte" | "contains" | "notContains" | "starts" | "ends" | "empty" | "notEmpty" | "hasTag" | "notTag" | "inFolder" | "notFolder" | "linksTo" | "notLink" | "hasProp" | "notProp";
export interface FilterRow { prop: string; op: Op; /** What is typed; an expression when `expr` is set. */ value: string; expr?: boolean }

export const NO_VALUE: readonly Op[] = ["empty", "notEmpty"];
/** Operators offered for a kind of property. "file" is the file itself. */
export function opsFor(type: string): Op[] {
  switch (type) {
    case "file": return ["hasTag", "notTag", "inFolder", "notFolder", "linksTo", "notLink", "hasProp", "notProp"];
    case "number": return ["is", "isNot", "gt", "lt", "gte", "lte", "empty", "notEmpty"];
    case "date": return ["is", "gt", "lt", "gte", "lte", "empty", "notEmpty"];
    case "boolean": return ["is", "isNot"];
    case "list": return ["contains", "notContains", "empty", "notEmpty"];
    default: return ["is", "isNot", "contains", "notContains", "starts", "ends", "empty", "notEmpty"];
  }
}

const FILE_CALL: Record<string, [Op, Op]> = { hasTag: ["hasTag", "notTag"], inFolder: ["inFolder", "notFolder"], hasLink: ["linksTo", "notLink"], hasProperty: ["hasProp", "notProp"] };
const PROP_CALL: Record<string, [Op, Op | null]> = { contains: ["contains", "notContains"], isEmpty: ["empty", "notEmpty"], startsWith: ["starts", null], endsWith: ["ends", null] };
const CMP: Record<string, Op> = { "==": "is", "!=": "isNot", ">": "gt", "<": "lt", ">=": "gte", "<=": "lte" };
const SIGN = Object.fromEntries(Object.entries(CMP).map(([k, v]) => [v, k])) as Partial<Record<Op, string>>;

const PLAIN = /^[\p{L}_][\p{L}\p{M}\p{N}_\u200c]*$/u;
/** A property as an expression: `status`, `note["my key"]`, `formula.total`. */
export function refText(id: string): string {
  const m = /^(file|formula|note)\.([\s\S]+)$/.exec(propId(id))!;
  if (m[1] === "note" && PLAIN.test(m[2]) && !["file", "formula", "note", "this", "true", "false", "null", "value", "index", "acc", "values"].includes(m[2])) return m[2];
  return PLAIN.test(m[2]) ? `${m[1]}.${m[2]}` : `${m[1]}[${JSON.stringify(m[2])}]`;
}
function refOf(n: Node): string | null {
  if (n.k === "id") return n.name === "file" || n.name === "this" || n.name === "note" || n.name === "formula" ? null : `note.${n.name}`;
  if (n.k === "get" && n.of.k === "id" && ["file", "formula", "note"].includes(n.of.name) && n.key.k === "lit" && typeof n.key.v === "string") return `${n.of.name}.${n.key.v}`;
  return null;
}

/** The source of an argument: its plain value, or the expression itself. */
function valueOf(n: Node, src: string): Pick<FilterRow, "value" | "expr"> {
  if (n.k === "lit" && n.v !== null && typeof n.v !== "object") return { value: String(n.v) };
  if (n.k === "un" && n.op === "-" && n.a.k === "lit" && typeof n.a.v === "number") return { value: `-${n.a.v}` };
  if (n.k === "call" && !n.of && n.name === "date" && n.args.length === 1 && n.args[0].k === "lit" && typeof n.args[0].v === "string") return { value: n.args[0].v };
  return { value: src.trim(), expr: true };
}

export function toRow(src: string): FilterRow | null {
  let n: Node;
  try { n = parse(src); } catch (e) { if (e instanceof ExprError) return null; throw e; }
  let not = false;
  if (n.k === "un" && n.op === "!") { not = true; n = n.a; }
  if (n.k === "call" && n.of) {
    const inner = src.slice(src.indexOf("(", src.indexOf(`.${n.name}`)) + 1, src.lastIndexOf(")"));
    if (n.of.k === "id" && n.of.name === "file" && FILE_CALL[n.name] && n.args.length === 1) return { prop: "file.file", op: FILE_CALL[n.name][Number(not)]!, ...valueOf(n.args[0], inner) };
    const prop = refOf(n.of), pair = PROP_CALL[n.name];
    const op = pair?.[Number(not)];
    if (!prop || !op) return null;
    if (n.name === "isEmpty") return { prop, op, value: "" };
    return n.args.length === 1 ? { prop, op, ...valueOf(n.args[0], inner) } : null;
  }
  if (n.k === "bin" && CMP[n.op] && !not) {
    const prop = refOf(n.a);
    if (!prop) return null;
    const at = src.indexOf(n.op);
    if (n.b.k === "lit" && n.b.v === null) return n.op === "==" ? { prop, op: "empty", value: "" } : n.op === "!=" ? { prop, op: "notEmpty", value: "" } : null;
    return { prop, op: CMP[n.op], ...valueOf(n.b, src.slice(at + n.op.length).replace(/^=/, "")) };
  }
  return null;
}

/** A typed value as it is written in an expression for a property of this kind. */
function literal(r: FilterRow, type: string): string {
  const v = r.value.trim();
  if (r.expr) return v || '""';
  if (type === "number" && v !== "" && Number.isFinite(Number(v))) return v;
  if (type === "boolean" && /^(true|false)$/.test(v)) return v;
  if (type === "date" && parseDate(v)) return `date(${JSON.stringify(v)})`;
  return JSON.stringify(r.value);
}

export function fromRow(r: FilterRow, type: string): string {
  const v = literal(r, r.prop === "file.file" ? "string" : type);
  for (const [fn, [yes, no]] of Object.entries(FILE_CALL)) if (r.op === yes || r.op === no) return `${r.op === no ? "!" : ""}file.${fn}(${v})`;
  const p = refText(writeId(r.prop));
  if (r.op === "empty") return `${p}.isEmpty()`;
  if (r.op === "notEmpty") return `!${p}.isEmpty()`;
  if (SIGN[r.op]) return `${p} ${SIGN[r.op]} ${v}`;
  for (const [fn, [yes, no]] of Object.entries(PROP_CALL)) if (r.op === yes || r.op === no) return `${r.op === no ? "!" : ""}${p}.${fn}(${v})`;
  return "true";
}
