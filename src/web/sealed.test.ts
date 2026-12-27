import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { keyFromText, openBytes, openPath, sealPath, sealedRemote, sealBytes, unlockKey, onVaultPassword, KEY_FILE } from "./sealed";
import type { Remote, RemoteEntry } from "./remote";

const fixture = (n: string) => readFileSync(`crates/nosidian-core/tests/${n}`, "utf8").trim();
const text = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
const path = "Notes/سلام.md";

describe("encrypted vaults", () => {
  it("reads what the app wrote", async () => {
    const k = await keyFromText(text);
    expect(await sealPath(k, path)).toBe(fixture("sealed-path.txt"));
    expect(await openPath(k, fixture("sealed-path.txt"))).toBe(path);
    const sealed = Uint8Array.from(atob(fixture("sealed-file.txt")), (c) => c.charCodeAt(0));
    expect(new TextDecoder().decode(await openBytes(k, path, sealed))).toBe("# سلام\n");
    expect((await unlockKey(fixture("sealed-key.json"), "گنجینه 1"))?.text).toBe(text);
    expect(await unlockKey(fixture("sealed-key.json"), "no")).toBeNull();
  });

  it("asks once, then lists, downloads and sends sealed files", async () => {
    const store = new Map<string, Uint8Array>([[KEY_FILE, new TextEncoder().encode(fixture("sealed-key.json"))]]);
    const k = await keyFromText(text);
    store.set(await sealPath(k, "A.md"), await sealBytes(k, "A.md", new TextEncoder().encode("first")));
    const entry = (p: string): RemoteEntry => ({ path: p, rev: String(store.get(p)!.length), ref: p, size: store.get(p)!.length, modified: 1, created: 1 });
    const inner: Remote = {
      list: async () => ({ files: new Map([...store.keys()].map((p) => [p, entry(p)])), folders: [".sealed"] }),
      download: async (e) => store.get(e.ref)!,
      push: async (puts) => puts.map((p) => { store.set(p.path, p.bytes); return entry(p.path); }),
    };
    const answers = ["wrong", "گنجینه 1"];
    onVaultPassword(async () => answers.shift() ?? null);
    const r = sealedRemote(inner, "test");
    const { files } = await r.list();
    expect([...files.keys()]).toEqual(["A.md"]);
    expect(new TextDecoder().decode(await r.download(files.get("A.md")!))).toBe("first");
    const [sent] = await r.push([{ path: "پوشه/B.md", bytes: new TextEncoder().encode("second"), text: true }], []);
    expect(sent.path).toBe("پوشه/B.md");
    expect([...store.keys()].every((p) => p.startsWith(".sealed/"))).toBe(true);
    const again = await r.list();
    expect(again.folders).toEqual(["پوشه"]);
    expect(new TextDecoder().decode(await r.download(again.files.get("پوشه/B.md")!))).toBe("second");
  });
});
