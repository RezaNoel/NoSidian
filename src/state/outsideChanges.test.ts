// Files changed by other apps while a note is open here, and links after a move.
import { describe, expect, it } from "vitest";
import { backend } from "../backend";
import { merge3, parseConflictPath } from "../core/merge";
import { contents, createNote, ensureLoaded, enterVault, moveEntry, noticeChanges, renameEntry, rescanVault, setContent, tree } from "./vault";
import { profile } from "./workspace";
import { setPref } from "./prefs";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const paths = async () => (await backend.scan()).notes.map((n) => n.path);
const open = async () => enterVault(await backend.createVault("Documents", "Outside"));

describe("merge3", () => {
  it("joins separate changes and refuses touching ones", () => {
    expect(merge3("a\nb\nc\nd", "A\nb\nc\nd", "a\nb\nc\nD\ne")).toBe("A\nb\nc\nD\ne");
    expect(merge3("a\nb", "x\nb", "y\nb")).toBeNull();
    expect(merge3("a\nb", "x\nb", "x\nb")).toBe("x\nb");
    expect(merge3("a\r\nb\r\nc", "a\nb\nC", "A\r\nb\r\nc")).toBe("A\nb\nC");
    expect(merge3("a", "a", "b")).toBe("b");
  });
});

describe("changes made by other apps", () => {
  it("shows them in an open note, and new and deleted files in the list", async () => {
    await open();
    await createNote("One", undefined, "first");
    await backend.write("One.md", "from outside");
    await noticeChanges([{ path: "One.md", exists: true }]);
    expect(contents["One.md"]).toBe("from outside");
    await backend.write("Two.md", "new");
    await noticeChanges([{ path: "Two.md", exists: true }]);
    expect(tree.notes.map((n) => n.path)).toContain("Two.md");
    await backend.trash("One.md");
    await noticeChanges([{ path: "One.md", exists: false }]);
    expect(tree.notes.map((n) => n.path)).toEqual(["Two.md"]);
    expect(profile.openTabs).not.toContain("One.md");
    expect(contents["One.md"]).toBeUndefined();
  });

  it("finds them without a watcher too", async () => {
    await ensureLoaded("Two.md");
    await wait(5);
    await backend.write("Two.md", "changed while away");
    await rescanVault();
    expect(contents["Two.md"]).toBe("changed while away");
  });

  it("joins an edit here with one made elsewhere", async () => {
    await createNote("Both", undefined, "top\n\nmiddle\n\nend");
    setContent("Both.md", "top here\n\nmiddle\n\nend");
    await backend.write("Both.md", "top\n\nmiddle\n\nend there");
    await noticeChanges([{ path: "Both.md", exists: true }]);
    await wait(700);
    expect(await backend.read("Both.md")).toBe("top here\n\nmiddle\n\nend there");
    expect(contents["Both.md"]).toBe("top here\n\nmiddle\n\nend there");
    expect(await paths()).toEqual(["Both.md", "Two.md"]);
  });

  it("keeps both versions when they clash", async () => {
    setContent("Both.md", "mine");
    await backend.write("Both.md", "theirs");
    await wait(700);
    expect(await backend.read("Both.md")).toBe("mine");
    const copy = (await paths()).find((p) => parseConflictPath(p)?.original === "Both.md");
    expect(copy).toBeTruthy();
    expect(await backend.read(copy!)).toBe("theirs");
  });
});

describe("links follow a renamed or moved file", () => {
  it("in every note, loaded or not", async () => {
    await open();
    await backend.write("Log.md", "see [[Idea#Why|why]] and [i](Work/Idea.md)");
    await createNote("Idea", "Work", "[l](../Log.md)", false);
    await renameEntry("Work/Idea.md", "Plan");
    await wait(700);
    expect(await backend.read("Log.md")).toBe("see [[Plan#Why|why]] and [i](Work/Plan.md)");
    await moveEntry("Work/Plan.md", "");
    await wait(700);
    expect(await backend.read("Log.md")).toBe("see [[Plan#Why|why]] and [i](Plan.md)");
    expect(await backend.read("Plan.md")).toBe("[l](Log.md)");
  });

  it("unless that is turned off", async () => {
    setPref("autoUpdateLinks", false);
    await renameEntry("Plan.md", "Other");
    await wait(700);
    expect(await backend.read("Log.md")).toContain("[[Plan#Why|why]]");
    setPref("autoUpdateLinks", true);
  });
});
