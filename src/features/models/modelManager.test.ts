import { describe, expect, it } from "vitest";
import { LOCAL_MODEL_CATALOG } from "./catalog";
import {
  createSampleGgufBytes,
  validateGgufHeader,
  verifyDownloadPreconditions,
  verifyStagedModelIntegrity,
} from "./modelManager";
import { pureSha256Hex } from "../../state/security";

describe("local model manager and integrity verification", () => {
  it("includes lightweight Gemma models with transparent metadata", () => {
    const gemma = LOCAL_MODEL_CATALOG.find((m) => m.id === "gemma-3-1b-it-q4km");
    expect(gemma).toBeDefined();
    expect(gemma!.licenseName).toContain("Gemma");
    expect(gemma!.downloadSizeMb).toBeLessThan(1000);
    expect(gemma!.sourceHost).toBe("huggingface.co");
  });

  it("blocks download until license and network consent are accepted", () => {
    const gemma = LOCAL_MODEL_CATALOG[0];
    expect(verifyDownloadPreconditions(gemma, false).ok).toBe(false);
    expect(verifyDownloadPreconditions(gemma, true).ok).toBe(true);
  });

  it("validates GGUF headers and rejects corrupted or tampered downloads", async () => {
    const valid = createSampleGgufBytes("gemma-3-1b");
    expect(validateGgufHeader(valid).ok).toBe(true);
    expect(validateGgufHeader(new TextEncoder().encode("NOT_A_MODEL")).ok).toBe(false);

    const hash = pureSha256Hex(valid);
    const pass = await verifyStagedModelIntegrity(valid, hash);
    expect(pass.ok).toBe(true);
    if (pass.ok) expect(pass.verified).toBe(true);

    const mismatch = await verifyStagedModelIntegrity(valid, "0".repeat(64));
    expect(mismatch.ok).toBe(false);
  });
});
