import { expect, it, vi } from "vitest";
import { backend } from "../backend";
import { checkpoint } from "./flush";
import { createNote, enterVault, setContent } from "./vault";

it("blocks handoff after a failed write until the user successfully saves", async () => {
  await enterVault(await backend.createVault("Documents", "Native handoff"));
  const path = (await createNote("Draft", undefined, "original", false))!;
  const write = vi.spyOn(backend, "write").mockRejectedValueOnce(new Error("disk full"));
  try {
    setContent(path, "draft");
    expect(await checkpoint()).toBe(false);
    expect(await backend.read(path)).toBe("original");
    setContent(path, "سلام");
    expect(await checkpoint()).toBe(true);
    expect(await backend.read(path)).toBe("سلام");
  } finally {
    write.mockRestore();
  }
});
