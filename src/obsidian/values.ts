// The values that Bases formulas hand to plugins.
/* eslint-disable @typescript-eslint/no-explicit-any */
import moment from "moment";
type Any = any;
export class Value {
  static type = "value";
  toString(): string { return ""; }
  isTruthy(): boolean { return true; }
  equals(o: Any): boolean { return this.toString() === o?.toString(); }
  looseEquals(o: Any): boolean { return this.equals(o); }
  static equals(a: Any, b: Any): boolean { return a === b || !!a?.equals(b); }
  static looseEquals(a: Any, b: Any): boolean { return Value.equals(a, b); }
  renderTo(el: HTMLElement): void { el.append(this.toString()); }
}
export class NullValue extends Value { static value = new NullValue(); isTruthy(): boolean { return false; } }
export class NotNullValue extends Value {}
export class PrimitiveValue<T> extends NotNullValue { constructor(protected data: T) { super(); } toString(): string { return String(this.data); } isTruthy(): boolean { return !!this.data; } }
export class StringValue extends PrimitiveValue<string> { static type = "string"; }
export class NumberValue extends PrimitiveValue<number> { static type = "number"; }
export class BooleanValue extends PrimitiveValue<boolean> { static type = "boolean"; }
export class HTMLValue extends StringValue {}
export class IconValue extends StringValue {}
export class ImageValue extends StringValue {}
export class TagValue extends StringValue {}
export class UrlValue extends StringValue {}
export class LinkValue extends StringValue { static parseFromString(_a: Any, s: string): LinkValue | null { const m = /^!?\[\[(.+?)]]$/.exec(s.trim()); return m ? new LinkValue(m[1]) : null; } }
export class ListValue extends NotNullValue {
  static type = "list"; private items: Value[];
  constructor(v: Any[]) { super(); this.items = v.map((x) => (x instanceof Value ? x : typeof x === "number" ? new NumberValue(x) : typeof x === "boolean" ? new BooleanValue(x) : x == null ? NullValue.value : new StringValue(String(x)))); }
  toString(): string { return this.items.join(", "); }
  isTruthy(): boolean { return this.items.length > 0; }
  includes(v: Value): boolean { return this.items.some((x) => x.equals(v)); }
  length(): number { return this.items.length; }
  get(i: number): Value { return this.items[i] ?? NullValue.value; }
  concat(o: ListValue): ListValue { return new ListValue([...this.items, ...o.items]); }
}
export class ObjectValue extends NotNullValue { constructor(private o: Record<string, Any> = {}) { super(); } toString(): string { return JSON.stringify(this.o); } isTruthy(): boolean { return Object.keys(this.o).length > 0; } isEmpty(): boolean { return !this.isTruthy(); } get(k: string): Any { return this.o[k] ?? null; } }
export class RegExpValue extends NotNullValue { constructor(private r: RegExp) { super(); } toString(): string { return String(this.r); } }
export class FileValue extends NotNullValue { constructor(public file: Any) { super(); } toString(): string { return this.file?.path ?? ""; } }
export class DurationValue extends NotNullValue {
  constructor(private ms: number) { super(); }
  toString(): string { return moment.duration(this.ms).humanize(); }
  isTruthy(): boolean { return this.ms !== 0; }
  getMilliseconds(): number { return this.ms; }
  addToDate(d: DateValue, minus = false): DateValue { return new DateValue(new Date(d.date.getTime() + (minus ? -this.ms : this.ms)), d.time); }
  static parseFromString(s: string): DurationValue | null { const m = /^\s*(\d+(?:\.\d+)?)\s*([a-z]+)\s*$/i.exec(s); const ms = m ? moment.duration(Number(m[1]), m[2] as "days").asMilliseconds() : 0; return ms ? new DurationValue(ms) : null; }
  static fromMilliseconds(ms: number): DurationValue { return new DurationValue(ms); }
}
export class DateValue extends NotNullValue {
  constructor(public date: Date, public time = true) { super(); }
  toString(): string { return moment(this.date).format(this.time ? "YYYY-MM-DDTHH:mm:ss" : "YYYY-MM-DD"); }
  dateOnly(): DateValue { return new DateValue(moment(this.date).startOf("day").toDate(), false); }
  relative(): string { return moment(this.date).fromNow(); }
  static parseFromString(s: string): DateValue | null { const m = moment(s, moment.ISO_8601, true); return m.isValid() ? new DateValue(m.toDate(), /T|\d:\d/.test(s)) : null; }
}
export class RelativeDateValue extends DateValue { toString(): string { return this.relative(); } }
