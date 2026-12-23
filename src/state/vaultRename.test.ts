// A save that is still waiting when a note is renamed or trashed must not
// write the old path again (that brought bookmarks back as second copies).
import { describe, expect, it } from "vitest";
import { backend } from "../backend";
import { createNote, enterVault, renameEntry, setContent, trashEntry } from "./vault";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const paths = async () => (await backend.scan()).notes.map((n) => n.path);

describe("renaming or trashing a note with an unsaved edit", () => {
  it("leaves one file, at the new name, with the edit", async () => {
    await enterVault(await backend.createVault("Documents", "Rename test"));
    const path = (await createNote("site.com", "Bookmarks", "---\ntype: bookmark\n---\n", false))!;
    setContent(path, "---\ntype: bookmark\ntitle: Page title\n---\n");
    await renameEntry(path, "Page title");
    await wait(800);
    expect((await paths()).filter((p) => p.startsWith("Bookmarks/"))).toEqual(["Bookmarks/Page title.md"]);
    expect(await backend.read("Bookmarks/Page title.md")).toContain("title: Page title");
  });

  it("does not bring a trashed note back", async () => {
    const path = (await createNote("Gone", undefined, "a", false))!;
    setContent(path, "b");
    await trashEntry(path);
    await wait(800);
    expect(await paths()).not.toContain("Gone.md");
  });
});
