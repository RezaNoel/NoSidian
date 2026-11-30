import { describe, expect, it } from "vitest";
import { format, setLocale, t, dir, getBundle } from "./index";
import { MESSAGE_KEYS } from "./keys.gen";
import { LANGUAGES, detectLanguage } from "./languages";

describe("i18n runtime (English and Farsi only)", () => {
  it("exposes strictly English and Farsi", () => {
    expect(LANGUAGES.map((l) => l.code)).toEqual(["en", "fa"]);
  });

  it("formats every key in both English and Farsi without errors or English leftovers", () => {
    const allowedIdentical = new Set(["app-name", "theme-catppuccin-mocha"]);
    const enBundle = getBundle("en");
    const faBundle = getBundle("fa");
    const sampleArgs = {
      count: 3,
      language: "فارسی",
      theme: "Nord",
      detail: "io",
      license: "Apache-2.0",
      source: "huggingface.co",
      percent: 45,
    };

    for (const key of MESSAGE_KEYS) {
      const enMsg = enBundle.getMessage(key);
      const faMsg = faBundle.getMessage(key);
      expect(enMsg?.value, `en/${key}`).toBeTruthy();
      expect(faMsg?.value, `fa/${key}`).toBeTruthy();

      const enErrors: Error[] = [];
      const faErrors: Error[] = [];
      const enOut = enBundle.formatPattern(enMsg!.value!, sampleArgs, enErrors);
      const faOut = faBundle.formatPattern(faMsg!.value!, sampleArgs, faErrors);
      expect(enErrors, `en/${key}`).toEqual([]);
      expect(faErrors, `fa/${key}`).toEqual([]);
      expect(enOut.trim().length, `en/${key}`).toBeGreaterThan(0);
      expect(faOut.trim().length, `fa/${key}`).toBeGreaterThan(0);

      if (!allowedIdentical.has(key)) {
        expect(faOut.trim(), `fa/${key} must be translated`).not.toBe(enOut.trim());
      }
    }
  });

  it("switches language and text direction between English (LTR) and Farsi (RTL)", () => {
    setLocale("fa");
    expect(dir()).toBe("rtl");
    expect(document.documentElement.dir).toBe("rtl");
    expect(document.documentElement.lang).toBe("fa");
    expect(t("ribbon-settings")).toBe("زبان و ظاهر");

    setLocale("en");
    expect(dir()).toBe("ltr");
    expect(document.documentElement.dir).toBe("ltr");
    expect(document.documentElement.lang).toBe("en");
    expect(t("ribbon-settings")).toBe("Language & Appearance");
  });

  it("uses plural rules and isolates arguments for bidi safety", () => {
    const strip = (s: string) => s.replace(/[⁨⁩]/g, "");
    expect(strip(format("en", "status-modules-enabled", { count: 1 }))).toBe("1 module enabled");
    expect(strip(format("en", "status-modules-enabled", { count: 5 }))).toBe("5 modules enabled");
    expect(strip(format("fa", "status-modules-enabled", { count: 3 }))).toBe("۳ ماژول فعال است");
    expect(format("fa", "announce-theme-changed", { theme: "Nord" })).toContain("⁨Nord⁩");
  });

  it("detects Farsi or falls back to English for unsupported OS languages", () => {
    expect(detectLanguage(["fa-IR"])).toBe("fa");
    expect(detectLanguage(["fa-AF"])).toBe("fa");
    expect(detectLanguage(["de-DE"])).toBe("en");
    expect(detectLanguage(["zh-CN", "fa"])).toBe("fa");
    expect(detectLanguage(["fr-FR", "en-US"])).toBe("en");
  });
});
