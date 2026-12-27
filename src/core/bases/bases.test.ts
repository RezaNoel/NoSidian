import { describe, expect, it } from "vitest";
import { ExprError, context, evaluate, parse } from "./expr";
import { DateV, DurV, FileV, LinkV, UrlV, fromYaml, text, type FileInfo, type Host, type Obj, type Value } from "./values";
import { editBase, parseBase, put } from "./doc";
import { cell, run, summarize, toCsv, toMarkdown } from "./query";
import { fromRow, toRow } from "./filterRows";

const files = new Map<string, FileInfo>();
const host: Host = {
  resolve: (x) => [...files.keys()].find((p) => p === x || p === `${x}.md` || p.split("/").pop() === `${x}.md`) ?? null,
  file: (p) => files.get(p) ?? null,
  relative: () => "3 days ago",
};
function add(path: string, props: Record<string, unknown> = {}, extra: Partial<FileInfo> = {}): FileInfo {
  const name = path.split("/").pop()!;
  const f: FileInfo = {
    path, name, basename: name.replace(/\.[^.]+$/, ""), folder: path.split("/").slice(0, -1).join("/"), ext: name.split(".").pop()!, size: 10, ctime: 0, mtime: 0,
    props: Object.fromEntries(Object.entries(props).map(([k, v]) => [k, fromYaml(v, path, k)])) as Obj, tags: [], links: [], embeds: [], backlinks: () => [], ...extra,
  };
  files.set(path, f);
  return f;
}
const dune = add("Books/Dune.md", { price: 12.5, age: 5, status: "Done", tags: ["scifi"], due: "2025-01-31", author: "[[Herbert]]", pages: [3, 1, 2, 2], site: "https://dune.example/x", "my key": "yes" }, { tags: ["scifi/classic", "book"], links: [new LinkV("Herbert", undefined, "Books/Dune.md")] });
const herbert = add("People/Herbert.md", { born: 1920, hours: 3 });
const emma = add("Books/Emma.md", { price: 3, status: "Reading", due: "2024-12-01" });
const ctx = (f = dune, formulas: Record<string, string> = {}) => context(host, f, herbert, formulas);
const ev = (s: string, f?: FileInfo, formulas?: Record<string, string>): Value => evaluate(parse(s), ctx(f, formulas));
const show = (s: string) => text(ev(s));

describe("base expressions", () => {
  it("does arithmetic and logic in the usual order", () => {
    expect(ev("1 + 2 * 3 - 4 / 2")).toBe(5);
    expect(ev("(price * 2).toFixed(2) + ' dollars'")).toBe("25.00 dollars");
    expect(ev("-(5).abs() % 3")).toBe(-2);
    expect(ev("price > 10 && status == 'Done' || false")).toBe(true);
    expect(ev("!(age < 3)")).toBe(true);
    expect(ev("missing + 1")).toBeNull();
    expect(ev("missing > 1")).toBe(false);
    expect(ev("1 / 0")).toBeNull();
  });
  it("reads properties every way they can be written", () => {
    expect(ev("note.price")).toBe(12.5);
    expect(ev('note["my key"]')).toBe("yes");
    expect(ev("file.properties.age")).toBe(5);
    expect(ev("file.name")).toBe("Dune.md");
    expect(ev("this.file.name")).toBe("Herbert.md");
    expect(ev("this.born")).toBe(1920);
    expect(ev("formula.a * 2", dune, { a: "age + 1" })).toBe(12);
  });
  it("stops at circular and unknown formulas", () => {
    const code = (s: string, f: Record<string, string>) => { try { ev(s, dune, f); return ""; } catch (e) { return (e as ExprError).code; } };
    expect(code("formula.a", { a: "formula.b", b: "formula.a" })).toBe("loop");
    expect(code("formula.x", {})).toBe("formula");
    expect(code("nope(1)", {})).toBe("function");
    expect(code("price.foo()", {})).toBe("function");
    expect(code("price.lower()", {})).toBe("type");
    expect(code("1 +", {})).toBe("syntax");
    expect(code("constructor.constructor('x')", {})).toBe("function");
    expect(ev("constructor")).toBeNull();
  });
  it("handles dates and durations", () => {
    expect(show('date("2024-12-01") + "1M" + "4h" + "3m"')).toBe("2025-01-01 04:03:00");
    expect(show('due + "1 month"')).toBe("2025-02-28");
    expect(show('(due - "2w").format("DD/MM/YYYY")')).toBe("17/01/2025");
    expect(ev('(due - date("2025-01-01")).days')).toBe(30);
    expect(ev("due.year + due.month + due.day")).toBe(2057);
    expect(ev('date("2025-01-31") == due')).toBe(true);
    expect(ev('due > "2024-01-01"')).toBe(true);
    expect(show("date('2025-01-01') + duration('1d') * 2")).toBe("2025-01-03");
    expect(ev("now() > today()")).toBe(true);
    expect(show('date("2025-05-27 08:09:10").time()')).toBe("08:09:10");
    expect(ev("file.mtime.relative()")).toBe("3 days ago");
    expect(ev('date("nonsense")')).toBeNull();
  });
  it("has the text functions", () => {
    expect(ev('"hello".contains("ell") && "hello".containsAll("h","e") && "hello".containsAny("x","o")')).toBe(true);
    expect(ev('"a:b:c".replace(/:/, "-") + "a:b:c".replace(/:/g, "-") + "a:b:c".replace(":", "")')).toBe("a-b:ca-b-cabc");
    expect(ev('"John Smith".replace(/(\\w+) (\\w+)/, "$2, $1")')).toBe("Smith, John");
    expect(show('"a,b,c,d".split(",", 3)')).toBe("a, b, c");
    expect(ev('"hello world".title() + "x".repeat(2) + "abc".reverse() + "hello".slice(1, 4)')).toBe("Hello Worldxxcbaell");
    expect(ev('"".isEmpty() && missing.isEmpty() && !"a".isEmpty()')).toBe(true);
    expect(ev('/a.c/.matches("xabcx")')).toBe(true);
    expect(ev('escapeHTML("<b>")')).toBe("&#60;b&#62;");
  });
  it("has the list functions", () => {
    expect(ev("[1,2,3,4].filter(value > 2).map(value * index)")).toEqual([0, 4]);
    expect(ev("pages.reduce(acc + value, 0)")).toBe(8);
    expect(ev("pages.unique().sort()")).toEqual([1, 2, 3]);
    expect(ev("[1,[2,[3]]].flat().join('-')")).toBe("1-2-3");
    expect(ev("pages[0] + pages.length")).toBe(7);
    expect(ev('tags.contains("scifi") && tags.contains("#scifi")')).toBe(true);
    expect(ev("(2.3333).round(2) + (2.5).round()")).toBe(5.33);
    expect(ev("max(1, 7, 3) - min(4, 2)")).toBe(5);
    expect(ev('number("3.4") + number(true)')).toBe(4.4);
    expect(ev('{"a": 1}.keys().length')).toBe(1);
    expect(ev('list("x").length + list([1,2]).length')).toBe(3);
  });
  it("follows links and files", () => {
    expect(ev("author == this")).toBe(true);
    expect(ev("author.asFile().properties.born")).toBe(1920);
    expect(ev("file.hasLink(this.file) && file.links.contains(this)")).toBe(true);
    expect(ev('file.hasTag("scifi") && file.hasTag("#book") && !file.hasTag("sci")')).toBe(true);
    expect(ev('file.inFolder("Books") && !file.inFolder("Boo")')).toBe(true);
    expect(ev('file.hasProperty("price") && !file.hasProperty("x")')).toBe(true);
    expect(ev('link("https://a.example", "A")')).toEqual(new UrlV("https://a.example", "A"));
    expect(ev('file("Emma")')).toBeInstanceOf(FileV);
    expect(show('file.asLink("Book")')).toBe("Book");
    expect(ev("site.contains('dune')")).toBe(true);
    expect(ev('if(price, "$" + price.toFixed(2), "")')).toBe("$12.50");
  });
  it("reads YAML values by what they look like", () => {
    expect(fromYaml("2025-01-02", "")).toBeInstanceOf(DateV);
    expect((fromYaml("2025-01-02T10:00", "") as DateV).time).toBe(true);
    expect(fromYaml("[[A|b]]", "x.md")).toEqual(new LinkV("A", "b", "x.md"));
    expect(fromYaml("2025-02-31", "")).toBe("2025-02-31");
    expect(text(new DurV(0, 3, 0))).toBe("3 days");
  });
});

const SRC = `# my books
filters:
  and:
    - file.inFolder("Books")
formulas:
  double: price * 2
properties:
  status:
    displayName: State
summaries:
  odd: values.length + 100
views:
  - type: table
    name: All # keep me
    order: [file.name, price, note.status, formula.double]
    sort:
      - property: price
        direction: DESC
    summaries:
      price: Sum
  - type: kanban
    name: Board
    groupBy: { property: status, direction: ASC }
    groupOrder: [Reading, Later, null]
    custom: 1
`;

describe("base files", () => {
  const { base, error } = parseBase(SRC);
  const all = [...files.values()];
  it("reads Obsidian's format", () => {
    expect(error).toBeNull();
    expect(base.views.map((v) => [v.type, v.name])).toEqual([["table", "All"], ["kanban", "Board"]]);
    expect(base.views[0].order).toEqual(["file.name", "note.price", "note.status", "formula.double"]);
    expect(base.names).toEqual({ "note.status": "State" });
    expect(base.views[1].opt).toEqual({ custom: 1 });
    expect(parseBase("").base.views).toHaveLength(1);
    expect(parseBase("a: [").error).toBeTruthy();
  });
  it("filters, sorts, groups and summarises", () => {
    const r = run(base, base.views[0], all, host, null);
    expect(r.rows.map((x) => x.file.basename)).toEqual(["Dune", "Emma"]);
    expect(cell(r.rows[0], "formula.double")).toBe(25);
    expect(summarize("Sum", "note.price", r.rows, base, host, null)).toBe(15.5);
    expect(summarize("odd", "note.price", r.rows, base, host, null)).toBe(102);
    expect(text(summarize("Range", "note.due", r.rows, base, host, null) as Value)).toBe("2 months");
    expect(run(base, { ...base.views[0], limit: 1 }, all, host, null).rows).toHaveLength(1);
    expect(run(base, base.views[0], all, host, null, "emma").rows).toHaveLength(1);
    const k = run(base, base.views[1], all, host, null);
    expect(k.groups.map((g) => [g.key, g.rows.length])).toEqual([["Reading", 1], ["Later", 0], [null, 0]]);
    expect(k.allGroups).toEqual(["Done", "Reading", "Later", null]);
  });
  it("combines and/or/not, and reports a filter that fails", () => {
    const names = (y: string) => run(parseBase(y).base, parseBase(y).base.views[0], all, host, null).rows.map((x) => x.file.basename);
    expect(names('filters:\n  or:\n    - price < 5\n    - and:\n        - file.hasTag("book")\n        - "!price.isEmpty()"')).toEqual(["Dune", "Emma"]);
    expect(names('filters:\n  not:\n    - file.inFolder("Books")')).toEqual(["Herbert"]);
    const bad = parseBase("filters: nope(1)").base;
    expect(run(bad, bad.views[0], all, host, null)).toMatchObject({ rows: [], error: { src: "nope(1)" } });
  });
  it("edits only what changed", () => {
    const next = editBase(SRC, (d) => { put(d, ["views", 0, "limit"], 5); put(d, ["formulas", "double"], undefined); });
    expect(next).toContain("# my books");
    expect(next).toContain("# keep me");
    expect(next).toContain("custom: 1");
    expect(next).not.toContain("formulas:");
    expect(parseBase(next).base.views[0].limit).toBe(5);
    expect(editBase("a: [", () => { throw new Error(); })).toBe("a: [");
    expect(parseBase(editBase("", (d) => put(d, ["filters"], "x"))).base.filters).toBe("x");
  });
  it("copies as a table and as CSV", () => {
    const rows = run(base, base.views[0], all, host, null).rows;
    const cols = [{ id: "file.name", name: "Name" }, { id: "note.status", name: 'a "b"' }];
    expect(toCsv(cols, rows)).toBe('Name,"a ""b"""\r\nDune.md,Done\r\nEmma.md,Reading');
    expect(toMarkdown(cols, rows).split("\n")[2]).toBe("| [[Dune]] | Done |");
  });
});

describe("filter rows", () => {
  it("goes to a row and back", () => {
    for (const [src, type] of [['status != "done"', "string"], ["price > 2.1", "number"], ["!status.isEmpty()", "string"], ['file.hasTag("a")', "file"], ['!file.inFolder("b (c)")', "file"], ['due >= date("2025-01-01")', "date"], ["done == true", "boolean"], ['note["my key"].startsWith("x")', "string"], ['!formula.x.contains("y")', "string"], ['file.mtime > now() - "7d"', "date"], ["file.hasLink(this.file)", "file"]]) {
      const row = toRow(src);
      expect(row, src).toBeTruthy();
      expect(fromRow(row!, type)).toBe(src);
    }
  });
  it("leaves other expressions as text", () => {
    for (const s of ["price * 2 > 3", "a || b", "random()", "x ("]) expect(toRow(s)).toBeNull();
  });
});
