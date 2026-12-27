import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GUIDE, GUIDE_EN, loadGuide, parseGuide } from "./guide";
import { COMMANDS } from "../state/commands";

const LANGS = ["en", "fa", "ar", "de", "es", "fr", "hi", "it", "ja", "ko", "pt-BR", "ru", "tr", "zh"];
const marks = (s: string) => (s.match(/\{@?[\w-]+\}/g) ?? []).sort();

describe("the Learn guide", () => {
  const keys = new Set([...readFileSync("locales/en.ftl", "utf8").matchAll(/^([\w-]+) =/gm)].map((m) => m[1]));
  const icons = readFileSync("src/components/settings/learn.tsx", "utf8");

  it("has a text and an icon for every topic", () => {
    expect(Object.keys(GUIDE_EN).sort()).toEqual(GUIDE.map((g) => g.id).sort());
    for (const g of GUIDE) expect(icons, g.icon).toContain(g.icon);
    const known = new Set(COMMANDS.map((c) => c.id));
    for (const g of GUIDE) for (const k of g.keys ?? []) expect(known, k).toContain(k);
  });

  it.each(LANGS)("is complete in %s", async (lang) => {
    const own = parseGuide(readFileSync(`src/core/guide/${lang}.txt`, "utf8"));
    expect(Object.keys(own).sort()).toEqual(Object.keys(GUIDE_EN).sort());
    for (const [id, en] of Object.entries(GUIDE_EN)) {
      const x = own[id];
      expect(x.title, id).toBeTruthy();
      expect(x.steps.length, id).toBe(en.steps.length);
      expect(!!x.tip, id).toBe(!!en.tip);
      const all = [x.title, ...x.steps, x.tip ?? ""].join(" ");
      expect(all, id).not.toMatch(/[—!]\s|—/);
      for (const m of marks(all)) if (m.startsWith("{@")) expect(keys, m).toContain(m.slice(2, -1)); else if (/^\{[A-Z]/.test(m)) expect(icons, m).toContain(m.slice(1, -1));
    }
    expect((await loadGuide(lang)).notes.title).toBe(own.notes.title);
  });
});
