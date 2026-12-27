// Note composer, workspaces and web addresses against the in-memory vault.
import { beforeAll, describe, expect, it } from "vitest";
import { backend } from "../backend";
import "./commands";
import { flushAll } from "./flush";
import { everyTab, splitPane } from "./panes";
import { mergeNote } from "./noteComposer";
import { setPref } from "./prefs";
import { contents, createNote, enterVault, trashEntry, tree } from "./vault";
import { addWebTab, toAddress, webDoc, webTabPath } from "./webTabs";
import { profile, updateProfile } from "./workspace";
import { loadWorkspace, renameWorkspace, saveWorkspace, workspaces } from "./workspaces";

beforeAll(async () => {
  await enterVault(await backend.createVault("Documents", "Tools test"));
});

describe("merging a note into another", () => {
  it("moves the text, points links at the new place and trashes the old note", async () => {
    await createNote("Target", undefined, "Target text\n", false);
    await createNote("Source", "Sub", "Source text and [[Target]]\n", false);
    await createNote("Links", undefined, "See [[Source]], [[Source|that]] and ![[Source#Part]]. `[[Source]]`\n", false);
    expect(await mergeNote("Sub/Source.md", "Target.md", "end")).toBe(true);
    expect(contents["Target.md"]).toContain("Target text\n\nSource text");
    const links = contents["Links.md"];
    expect(links).toContain("[[Target]]");
    expect(links).toContain("[[Target|that]]");
    expect(links).toContain("![[Target#Part]]");
    expect(links).toContain("`[[Source]]`");
    expect(tree.notes.map((n) => n.path)).not.toContain("Sub/Source.md");
  });
  it("puts the text in the template", async () => {
    await createNote("Tpl", undefined, "## From {{fromTitle}}\n{{content}}", false);
    await createNote("Other", undefined, "Other text", false);
    setPref("composerTemplate", "Tpl.md");
    await mergeNote("Other.md", "Target.md", "start");
    setPref("composerTemplate", "");
    expect(contents["Target.md"].startsWith("## From Other\nOther text\n\nTarget text")).toBe(true);
  });
  it("does nothing with one note", async () => { expect(await mergeNote("Target.md", "Target.md", "end")).toBe(false); });
});

describe("workspaces", () => {
  it("brings back the tabs and panels, without files that are gone", async () => {
    await createNote("W1", undefined, "", false);
    await createNote("W2", undefined, "", false);
    updateProfile((p) => { p.openTabs = ["W1.md", "W2.md"]; p.activeTab = "W2.md"; p.leftWidth = 333; });
    saveWorkspace("Writing");
    updateProfile((p) => { p.openTabs = ["Target.md"]; p.activeTab = "Target.md"; p.leftWidth = 250; p.starred = ["Target.md"]; });
    await trashEntry("W1.md");
    await loadWorkspace("writing");
    expect([...profile.openTabs]).toEqual(["W2.md"]);
    expect(profile.activeTab).toBe("W2.md");
    expect(profile.leftWidth).toBe(333);
    expect([...profile.starred]).toEqual(["Target.md"]);
  });
  it("saves over a workspace with the same name and refuses a taken name", () => {
    saveWorkspace("WRITING");
    saveWorkspace("Reading");
    expect(workspaces.state.list.map((w) => w.name)).toEqual(["Writing", "Reading"]);
    expect(renameWorkspace("Reading", "writing")).toBe(false);
    expect(renameWorkspace("Reading", "Study")).toBe(true);
    expect(workspaces.state.active).toBe("Study");
  });
});

describe("the address field", () => {
  const go = (s: string) => toAddress(s, "https://s.test/?q=%s");
  it("tells addresses from searches", () => {
    expect(go("example.com/a")).toBe("https://example.com/a");
    expect(go("http://example.com")).toBe("http://example.com");
    expect(go("localhost:3000")).toBe("http://localhost:3000");
    expect(go("what is tea?")).toBe("https://s.test/?q=what%20is%20tea%3F");
    expect(go("tea")).toBe("https://s.test/?q=tea");
  });
  it("never opens other schemes", () => {
    for (const s of ["javascript:alert(1)", "file:///etc/passwd", "data:text/html,x", "  "]) expect(go(s)).toBeNull();
  });
  it("keeps web tabs apart from notes", () => expect(webTabPath("a")).toBe("app:web:a"));
});

it("keeps the address of a web tab that is still open when the vault opens again, and forgets closed ones", async () => {
  const v = await backend.createVault("Documents", "Web tabs test");
  await enterVault(v);
  const open = addWebTab("https://example.com/a");
  addWebTab("https://example.com/closed");
  updateProfile((p) => { p.openTabs = [open]; p.activeTab = open; });
  await flushAll();
  await enterVault(v);
  expect([...profile.openTabs]).toEqual([open]);
  expect(Object.values(webDoc.state.tabs).map((w) => w.url)).toEqual(["https://example.com/a"]);
});

it("brings split panes back, gives a split web page its own tab, and drops missing notes from every pane", async () => {
  await enterVault(await backend.createVault("Documents", "Panes test"));
  await createNote("P1", undefined, "", false);
  await createNote("P2", undefined, "", false);
  const web = addWebTab("https://example.com/a");
  updateProfile((p) => { p.openTabs = ["P1.md", "P2.md", web]; p.activeTab = web; });
  splitPane("right");
  const tabs = everyTab();
  expect(tabs).toHaveLength(4);
  expect(webDoc.state.tabs[tabs.find((x) => x.startsWith("app:web:") && x !== web)!.slice(8)].url).toBe("https://example.com/a");
  saveWorkspace("Split");
  updateProfile((p) => { p.layout = undefined; p.pane = undefined; p.openTabs = []; p.activeTab = null; });
  await trashEntry("P1.md");
  await loadWorkspace("Split");
  expect([...everyTab()].sort()).toEqual(tabs.filter((x) => x !== "P1.md").sort());
  expect(profile.layout).toBeDefined();
});

describe("bases and workspaces on the command line", () => {
  const cli = async (line: string) => (await import("./cli")).runCli({ line });
  it("queries a base and makes a note that fits it", async () => {
    await createNote("Dune", "Books", "---\nstatus: read\npages: 412\n---\n", false);
    await createNote("Emma", "Books", "---\nstatus: later\n---\n", false);
    const { newBaseFile } = await import("./baseFiles");
    await newBaseFile("", 'filters: file.inFolder("Books")\nviews:\n  - type: table\n    name: All\n    order: [file.name, pages]\n  - type: list\n    name: Read\n    filters: status == "read"\n    order: [file.name]\n', "Shelf", false);
    expect((await cli("bases")).out).toBe("Shelf.base");
    expect((await cli("base:views file=Shelf")).out).toBe("All\ttable\nRead\tlist");
    expect(JSON.parse((await cli("base:query file=Shelf")).out)).toMatchObject([{ path: "Books/Dune.md", pages: 412 }, { path: "Books/Emma.md", pages: null }]);
    expect((await cli("base:query path=Shelf.base view=read format=paths")).out).toBe("Books/Dune.md");
    expect(await cli("base:query file=Shelf view=None")).toEqual({ out: "View not found: None", code: 1 });
    expect((await cli('base:create file=Shelf view=Read name=Ulysses content="Text"')).out).toBe("Created: Books/Ulysses.md");
    expect(contents["Books/Ulysses.md"]).toMatch(/^---\nstatus: read\n---\n\s*Text$/);
    expect((await cli("base:query file=Shelf view=Read total")).out).toBe("2");
    expect((await cli("base:views file=Dune")).code).toBe(1);
  });
  it("saves, lists and deletes workspaces", async () => {
    expect((await cli("workspace:save name=Desk")).out).toBe("Saved: Desk");
    expect((await cli("workspaces")).out.split("\n")).toContain("Desk");
    expect((await cli("workspace:load name=desk")).out).toBe("Workspace: Desk");
    expect((await cli("workspace")).out).toContain("Pane 1");
    expect((await cli("workspace:delete name=Desk")).out).toBe("Deleted: Desk");
    expect((await cli("workspace:load name=Desk")).code).toBe(1);
  });
});
