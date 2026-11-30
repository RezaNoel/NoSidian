import { describe, expect, it } from "vitest";
import {
  isValidHexColor,
  normalizeConfig,
  pureSha256Hex,
  sanitizeFontFamilyName,
  validateLoopbackRuntimeUrl,
  validateTrustedDownloadUrl,
} from "./security";

describe("security validators and config normalization", () => {
  it("blocks CSS injection in accent colors and font names", () => {
    expect(isValidHexColor("#8b7cf6")).toBe(true);
    expect(isValidHexColor("#fff")).toBe(true);
    expect(isValidHexColor("red; background:url(https://evil.example)")).toBe(false);

    expect(sanitizeFontFamilyName("Vazirmatn")).toBe("Vazirmatn");
    expect(sanitizeFontFamilyName("Font; background:url(x)")).toBe("Font backgroundurlx");
    expect(sanitizeFontFamilyName("   ")).toBeNull();
  });

  it("normalizes untrusted localStorage config and strips removed languages", () => {
    const cfg = normalizeConfig({
      language: "de" as never,
      uiFont: "Vazir; } body { color: red",
      localRuntimeUrl: "https://remote-llm.example/v1",
      appearance: {
        theme: "obsidian-slate",
        accent: "javascript:alert(1)",
        glassBlur: 999,
        glassOpacity: 5.5,
        ambientMesh: true,
        radius: "balanced",
        density: "comfortable",
      },
    });
    expect(cfg.language).toBeNull();
    expect(cfg.appearance.accent).toBe("#8b7cf6");
    expect(cfg.appearance.glassBlur).toBe(40);
    expect(cfg.appearance.glassOpacity).toBe(0.95);
    expect(cfg.localRuntimeUrl).toBe("http://127.0.0.1:8080/v1");
  });

  it("enforces loopback-only local runtime URLs", () => {
    expect(validateLoopbackRuntimeUrl("http://127.0.0.1:8080/v1").ok).toBe(true);
    expect(validateLoopbackRuntimeUrl("http://localhost:11434/v1").ok).toBe(true);
    expect(validateLoopbackRuntimeUrl("https://api.openai.com/v1").ok).toBe(false);
    expect(validateLoopbackRuntimeUrl("http://169.254.169.254/latest/meta-data").ok).toBe(false);
    expect(validateLoopbackRuntimeUrl("javascript:alert(1)").ok).toBe(false);
  });

  it("enforces HTTPS allowlist for model downloads", () => {
    expect(validateTrustedDownloadUrl("https://huggingface.co/bartowski/gemma.gguf").ok).toBe(true);
    expect(validateTrustedDownloadUrl("http://huggingface.co/bartowski/gemma.gguf").ok).toBe(false);
    expect(validateTrustedDownloadUrl("https://untrusted.example/model.gguf").ok).toBe(false);
  });

  it("computes FIPS 180-4 SHA-256 vectors accurately", () => {
    expect(pureSha256Hex(new Uint8Array())).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    expect(pureSha256Hex(new TextEncoder().encode("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
