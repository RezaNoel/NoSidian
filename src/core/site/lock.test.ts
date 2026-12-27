import { describe, expect, it } from "vitest";
import { lockKeys, lockSite } from "./lock";

const options = { password: "رمز", salt: "AAECAwQFBgcICQoLDA0ODw==", language: "fa", title: "T", accent: "#3b7ddd", baseUrl: "" };

describe("site password", () => {
  it("hides every text, keeps unchanged files the same and opens again", async () => {
    const files = [{ path: "index.html", text: "<h1>secret words</h1>" }, { path: "d.json", text: '{"secret":1}' }, { path: "sitemap.xml", text: "secret" }];
    const read = async () => new Uint8Array();
    const out = await lockSite(files, options, read);
    expect(await lockSite(files, options, read)).toEqual(out);
    expect(out.map((f) => f.path).sort()).toEqual(["d.json", "index.html", "site-lock.js"]);
    for (const f of out) expect("text" in f ? f.text : new TextDecoder("latin1").decode(f.bytes)).not.toContain("secret");
    const data = out.find((f) => f.path === "d.json");
    if (!data || !("bytes" in data)) throw new Error("not sealed");
    const { data: key } = await lockKeys(options.password, options.salt);
    const open = await crypto.subtle.decrypt({ name: "AES-GCM", iv: new Uint8Array(data.bytes.slice(4, 16)) }, key, new Uint8Array(data.bytes.slice(16)));
    expect(new TextDecoder().decode(open)).toBe('{"secret":1}');
  });
});
