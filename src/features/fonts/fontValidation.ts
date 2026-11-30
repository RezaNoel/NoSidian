// Pure font validation & metadata helpers mirroring crates/nosidian-core/src/fonts.rs.
import { sanitizeFontFamilyName, sha256Hex } from "../../state/security";

export type FontFormat = "ttf" | "otf" | "woff" | "woff2";
export type FontScope = "app" | "macos-user";

export const MIN_FONT_BYTES = 64;
export const MAX_FONT_BYTES = 25 * 1024 * 1024;

export interface InstalledFontRecord {
  id: string;
  familyName: string;
  fileName: string;
  format: FontFormat;
  scope: FontScope;
  sizeBytes: number;
  sha256: string;
  installedAt: number;
  targetPath: string;
  managedByApp: true;
}

export type FontValidationResult =
  | { ok: true; format: FontFormat; familyName: string; sha256: string; sizeBytes: number }
  | { ok: false; code: "invalid-font" | "confirmation-required"; reason: string };

export function detectFontFormat(bytes: Uint8Array): FontFormat | null {
  if (bytes.length < 4) return null;
  const b0 = bytes[0], b1 = bytes[1], b2 = bytes[2], b3 = bytes[3];
  // TrueType: 00 01 00 00 or 'true'
  if (
    (b0 === 0x00 && b1 === 0x01 && b2 === 0x00 && b3 === 0x00) ||
    (b0 === 0x74 && b1 === 0x72 && b2 === 0x75 && b3 === 0x65)
  ) {
    return "ttf";
  }
  // OpenType CFF: 'OTTO'
  if (b0 === 0x4f && b1 === 0x54 && b2 === 0x54 && b3 === 0x4f) return "otf";
  // WOFF: 'wOFF'
  if (b0 === 0x77 && b1 === 0x4f && b2 === 0x46 && b3 === 0x46) return "woff";
  // WOFF2: 'wOF2'
  if (b0 === 0x77 && b1 === 0x4f && b2 === 0x46 && b3 === 0x32) return "woff2";
  return null;
}

export function supportsMacosSystemInstall(format: FontFormat): boolean {
  return format === "ttf" || format === "otf";
}

export async function validateFontUpload(params: {
  fileName: string;
  familyName: string;
  bytes: Uint8Array;
  scope: FontScope;
  explicitConfirmation: boolean;
}): Promise<FontValidationResult> {
  const { fileName, familyName, bytes, scope, explicitConfirmation } = params;

  if (fileName.includes("..") || fileName.includes("/") || fileName.includes("\\")) {
    return { ok: false, code: "invalid-font", reason: "File name contains invalid path characters." };
  }
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  if (!["ttf", "otf", "woff", "woff2"].includes(ext)) {
    return { ok: false, code: "invalid-font", reason: "Unsupported extension. Use .ttf, .otf, .woff, or .woff2." };
  }
  if (bytes.byteLength < MIN_FONT_BYTES || bytes.byteLength > MAX_FONT_BYTES) {
    return {
      ok: false,
      code: "invalid-font",
      reason: `Font file size must be between ${MIN_FONT_BYTES} bytes and 25 MB.`,
    };
  }

  const detected = detectFontFormat(bytes);
  if (!detected) {
    return {
      ok: false,
      code: "invalid-font",
      reason: "File header does not match a valid TrueType, OpenType, WOFF, or WOFF2 font.",
    };
  }
  if (detected !== ext) {
    return {
      ok: false,
      code: "invalid-font",
      reason: `File extension (.${ext}) does not match detected binary format (${detected.toUpperCase()}).`,
    };
  }

  const safeFamily = sanitizeFontFamilyName(familyName);
  if (!safeFamily) {
    return { ok: false, code: "invalid-font", reason: "Please enter a valid display family name." };
  }

  if (scope === "macos-user") {
    if (!supportsMacosSystemInstall(detected)) {
      return {
        ok: false,
        code: "invalid-font",
        reason: "macOS ~/Library/Fonts installation supports TTF and OTF files only. Use App-only scope for WOFF/WOFF2.",
      };
    }
    if (!explicitConfirmation) {
      return {
        ok: false,
        code: "confirmation-required",
        reason: "Explicit user confirmation is required before installing into ~/Library/Fonts.",
      };
    }
  }

  const sha256 = await sha256Hex(bytes);
  return { ok: true, format: detected, familyName: safeFamily, sha256, sizeBytes: bytes.byteLength };
}

export function buildManagedFontTargetPath(familyName: string, sha256: string, format: FontFormat, scope: FontScope): string {
  const slug = familyName.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "") || "CustomFont";
  const fileName = `NoSidian-${slug}-${sha256.slice(0, 8)}.${format}`;
  return scope === "macos-user" ? `~/Library/Fonts/${fileName}` : `app-data/fonts/${fileName}`;
}

/** Generate a minimal valid-header TrueType buffer for interactive validation tests. */
export function createSampleValidTtfBytes(): Uint8Array {
  const bytes = new Uint8Array(256);
  // TrueType sfnt version 0x00010000
  bytes[0] = 0x00;
  bytes[1] = 0x01;
  bytes[2] = 0x00;
  bytes[3] = 0x00;
  // numTables = 1
  bytes[4] = 0x00;
  bytes[5] = 0x01;
  // Tag 'head'
  bytes[12] = 0x68;
  bytes[13] = 0x65;
  bytes[14] = 0x61;
  bytes[15] = 0x64;
  return bytes;
}
