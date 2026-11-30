import { describe, expect, it } from "vitest";
import {
  buildManagedFontTargetPath,
  createSampleValidTtfBytes,
  detectFontFormat,
  validateFontUpload,
} from "./fontValidation";

function makeHeader(magic: number[], size = 128): Uint8Array {
  const b = new Uint8Array(size);
  magic.forEach((v, i) => { b[i] = v; });
  return b;
}

describe("font validation and macOS permission rules", () => {
  it("detects valid TTF, OTF, WOFF, and WOFF2 headers", () => {
    expect(detectFontFormat(createSampleValidTtfBytes())).toBe("ttf");
    expect(detectFontFormat(makeHeader([0x4f, 0x54, 0x54, 0x4f]))).toBe("otf");
    expect(detectFontFormat(makeHeader([0x77, 0x4f, 0x46, 0x46]))).toBe("woff");
    expect(detectFontFormat(makeHeader([0x77, 0x4f, 0x46, 0x32]))).toBe("woff2");
    expect(detectFontFormat(makeHeader([0x4d, 0x5a, 0x90, 0x00]))).toBeNull(); // PE executable
  });

  it("rejects spoofed extensions, path traversal, and undersized payloads", async () => {
    const woff2 = makeHeader([0x77, 0x4f, 0x46, 0x32]);
    const spoofed = await validateFontUpload({
      fileName: "Vazir.ttf",
      familyName: "Vazir",
      bytes: woff2,
      scope: "app",
      explicitConfirmation: false,
    });
    expect(spoofed.ok).toBe(false);

    const traversal = await validateFontUpload({
      fileName: "../../etc/passwd.ttf",
      familyName: "Evil",
      bytes: createSampleValidTtfBytes(),
      scope: "app",
      explicitConfirmation: false,
    });
    expect(traversal.ok).toBe(false);

    const tiny = await validateFontUpload({
      fileName: "tiny.ttf",
      familyName: "Tiny",
      bytes: makeHeader([0x00, 0x01, 0x00, 0x00], 16),
      scope: "app",
      explicitConfirmation: false,
    });
    expect(tiny.ok).toBe(false);
  });

  it("enforces explicit confirmation and TTF/OTF-only for macOS ~/Library/Fonts", async () => {
    const ttf = createSampleValidTtfBytes();
    const unconfirmed = await validateFontUpload({
      fileName: "Vazirmatn.ttf",
      familyName: "Vazirmatn",
      bytes: ttf,
      scope: "macos-user",
      explicitConfirmation: false,
    });
    expect(unconfirmed.ok).toBe(false);
    if (!unconfirmed.ok) expect(unconfirmed.code).toBe("confirmation-required");

    const woff2 = makeHeader([0x77, 0x4f, 0x46, 0x32]);
    const badMacFormat = await validateFontUpload({
      fileName: "Vazirmatn.woff2",
      familyName: "Vazirmatn",
      bytes: woff2,
      scope: "macos-user",
      explicitConfirmation: true,
    });
    expect(badMacFormat.ok).toBe(false);

    const confirmed = await validateFontUpload({
      fileName: "Vazirmatn.ttf",
      familyName: "Vazirmatn",
      bytes: ttf,
      scope: "macos-user",
      explicitConfirmation: true,
    });
    expect(confirmed.ok).toBe(true);
    if (confirmed.ok) {
      expect(buildManagedFontTargetPath(confirmed.familyName, confirmed.sha256, confirmed.format, "macos-user"))
        .toContain("~/Library/Fonts/NoSidian-Vazirmatn-");
    }
  });
});
