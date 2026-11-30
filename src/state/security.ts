// Pure security validators and config normalizer mirroring crates/nosidian-core.
import { isSupportedLanguage, type LanguageCode } from "../i18n/languages";
import { defaultConfig, THEMES, type AppConfig, type ThemeId } from "./types";

export const TRUSTED_MODEL_HOSTS = ["huggingface.co", "hf.co"] as const;

export function isValidHexColor(value: string): boolean {
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value);
}

/** Strip characters that could inject CSS syntax or path separators. */
export function sanitizeFontFamilyName(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/[\u0000-\u001f\u007f;{}()'"\\<>/:*?|]/g, "")
    .trim();
  if (!cleaned || cleaned.length > 80) return null;
  return cleaned;
}

/** Allow only local loopback HTTP(S) URLs so chat inference never leaves the device. */
export function validateLoopbackRuntimeUrl(raw: string): { ok: true; url: string } | { ok: false; reason: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, reason: "Endpoint URL is empty." };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: "Invalid URL format." };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, reason: "Only http:// or https:// protocols are permitted." };
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1" && host !== "[::1]") {
    return {
      ok: false,
      reason: `Blocked non-loopback host "${host}". Local inference endpoints must point to 127.0.0.1 or localhost.`,
    };
  }
  return { ok: true, url: parsed.toString().replace(/\/$/, "") };
}

/** Allow only HTTPS URLs on explicitly trusted model distribution hosts. */
export function validateTrustedDownloadUrl(raw: string): { ok: true; host: string; url: string } | { ok: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { ok: false, reason: "Invalid download URL." };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, reason: "Model downloads must use HTTPS." };
  }
  const host = parsed.hostname.toLowerCase();
  const allowed = TRUSTED_MODEL_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  if (!allowed) {
    return {
      ok: false,
      reason: `Host "${host}" is not in the trusted model host allowlist (${TRUSTED_MODEL_HOSTS.join(", ")}).`,
    };
  }
  return { ok: true, host, url: parsed.toString() };
}

/** Normalize untrusted config loaded from disk or localStorage. */
export function normalizeConfig(partial: Partial<AppConfig> | null | undefined): AppConfig {
  const d = defaultConfig();
  if (!partial || typeof partial !== "object") return d;

  const rawApp = partial.appearance ?? ({} as Partial<AppConfig["appearance"]>);
  const theme: ThemeId = THEMES.includes(rawApp.theme as ThemeId) ? (rawApp.theme as ThemeId) : d.appearance.theme;
  const accent = typeof rawApp.accent === "string" && isValidHexColor(rawApp.accent)
    ? rawApp.accent
    : d.appearance.accent;
  const rawBlur = Number(rawApp.glassBlur);
  const glassBlur = Number.isFinite(rawBlur) ? Math.min(40, Math.max(0, Math.round(rawBlur))) : d.appearance.glassBlur;
  const rawOpacity = Number(rawApp.glassOpacity);
  const glassOpacity = Number.isFinite(rawOpacity)
    ? Math.min(0.95, Math.max(0.2, rawOpacity))
    : d.appearance.glassOpacity;

  const lang: LanguageCode | null = isSupportedLanguage(partial.language) ? partial.language : null;

  const uiFont = typeof partial.uiFont === "string" ? sanitizeFontFamilyName(partial.uiFont) : null;
  const persianFont = typeof partial.persianFont === "string" ? sanitizeFontFamilyName(partial.persianFont) : null;

  let localRuntimeUrl = d.localRuntimeUrl;
  if (typeof partial.localRuntimeUrl === "string" && partial.localRuntimeUrl.trim()) {
    const check = validateLoopbackRuntimeUrl(partial.localRuntimeUrl);
    if (check.ok) localRuntimeUrl = check.url;
  }

  return {
    ...d,
    ...partial,
    schemaVersion: 1,
    language: lang,
    uiFont,
    persianFont,
    localRuntimeUrl,
    onboarding: { ...d.onboarding, ...partial.onboarding },
    appearance: {
      ...d.appearance,
      ...rawApp,
      theme,
      accent,
      glassBlur,
      glassOpacity,
    },
    accessibility: { ...d.accessibility, ...partial.accessibility },
    recentVaults: Array.isArray(partial.recentVaults) ? partial.recentVaults.slice(0, 12) : [],
  };
}

/** Compute lowercase SHA-256 hex digest using Web Crypto with deterministic fallback. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  if (typeof globalThis.crypto !== "undefined" && globalThis.crypto.subtle) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const digest = await globalThis.crypto.subtle.digest("SHA-256", copy.buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return pureSha256Hex(bytes);
}

/** Pure TypeScript FIPS 180-4 SHA-256 fallback (zero external dependencies). */
export function pureSha256Hex(data: Uint8Array): string {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);

  const bitLen = data.length * 8;
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const W = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }

  return Array.from(H).map((x) => x.toString(16).padStart(8, "0")).join("");
}
