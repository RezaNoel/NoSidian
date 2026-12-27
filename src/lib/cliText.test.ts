import { describe, expect, it } from "vitest";
import { checkLine, readLine, splitLine, table } from "./cliText";

describe("command line", () => {
  it("splits like a shell", () => {
    expect(splitLine(`create name=Note content="Two words" 'x=a b' path=a\\ b ""`)).toEqual(["create", "name=Note", "content=Two words", "x=a b", "path=a b", ""]);
    expect(splitLine('append content="a \\"b\\" c\\nd"')).toEqual(["append", 'content=a "b" c\\nd']);
  });
  it("reads the vault, values and flags", () => {
    const l = readLine(["vault=My Vault", "daily:append", "content=- [ ] a=b\\nc", "path=a\\new.md", "inline"]);
    expect(l).toMatchObject({ cmd: "daily:append", vault: "My Vault", params: { content: "- [ ] a=b\nc", path: "a\\new.md" } });
    expect([...l.flags]).toEqual(["inline"]);
  });
  it("says what is wrong", () => {
    const use = "file= content=! inline";
    expect(checkLine(readLine(["append", "content=x", "inline"]), use)).toBeNull();
    expect(checkLine(readLine(["append"]), use)).toBe("Missing parameter: content=<content>");
    expect(checkLine(readLine(["append", "content=x", "fil=y"]), use)).toBe("Unknown parameter: fil");
    expect(checkLine(readLine(["append", "content=x", "nope"]), use)).toBe("Unknown flag: nope");
  });
  it("writes tables", () => {
    expect(table(["tag", "count"], [["#a", 2]])).toBe("#a\t2");
    expect(table(["tag", "count"], [['a,"b"', 2]], "csv")).toBe('tag,count\n"a,""b""",2');
    expect(JSON.parse(table(["tag"], [["#a"]], "json"))).toEqual([{ tag: "#a" }]);
  });
});
