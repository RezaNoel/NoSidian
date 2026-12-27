import { describe, expect, it } from "vitest";
import { NAV_DEFAULT, moved, navBar, readBar, swipeOf } from "./bars";

const known = (x: string) => NAV_DEFAULT.split(",").includes(x);

describe("bars", () => {
  it("drops unknown and doubled ids and keeps commands", () => {
    expect(readBar("files, nope,files,cmd:search,", known)).toEqual(["files", "cmd:search"]);
  });
  it("keeps the way to settings on the phone's bar", () => {
    expect(navBar("files,cmd:search", known)).toEqual(["files", "cmd:search", "more"]);
    expect(navBar("more,files", known)).toEqual(["more", "files"]);
    expect(navBar("cmd:a,cmd:b,cmd:c,cmd:d,cmd:e,cmd:f,more", known)).toEqual(["cmd:a", "cmd:b", "cmd:c", "cmd:d", "cmd:e", "more"]);
  });
  it("moves one item", () => {
    expect(moved([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(moved([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
  });
  it("tells swipes from scrolling, in both reading directions", () => {
    expect(swipeOf(120, 10, 200, false, true)).toBe("forward");
    expect(swipeOf(120, 10, 200, true, true)).toBe("back");
    expect(swipeOf(120, 90, 200, false, true)).toBeNull();
    expect(swipeOf(5, 140, 300, false, true)).toBe("down");
    expect(swipeOf(5, 140, 300, false, false)).toBeNull();
  });
});
