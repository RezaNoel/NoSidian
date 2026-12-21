import { describe, expect, it } from "vitest";
import { settings, updateSettings } from "./settings";
import { copyVaultSettings, otherVaultSettings, perVaultSettings, setPerVaultSettings, switchVaultSettings } from "./vaultSettings";

/** What session.ts does when a vault opens. */
async function open(path: string) {
  await switchVaultSettings(path);
  updateSettings((c) => { c.activeVault = path; });
}

describe("per-vault settings", () => {
  it("keeps each vault's theme and settings, and keeps language and device prefs shared", async () => {
    expect(perVaultSettings()).toBe(true);
    await open("/v/work");
    updateSettings((c) => { c.appearance.theme = "matrix"; c.prefs = { fontSize: 20, translateKey: "k1" }; c.language = "fa"; });

    await open("/v/study");
    // A vault opened for the first time starts from the settings in use.
    expect(settings.appearance.theme).toBe("matrix");
    updateSettings((c) => { c.appearance.theme = "christmas"; c.prefs = { ...c.prefs, fontSize: 13, translateKey: "k2" }; c.moduleOverrides = { canvas: false }; });

    await open("/v/work");
    expect(settings.appearance.theme).toBe("matrix");
    expect(settings.prefs.fontSize).toBe(20);
    expect(settings.prefs.translateKey).toBe("k2");
    expect(settings.moduleOverrides).toEqual({});
    expect(settings.language).toBe("fa");

    await open("/v/study");
    expect(settings.appearance.theme).toBe("christmas");
    expect(settings.moduleOverrides).toEqual({ canvas: false });
  });

  it("copies only the chosen parts from another vault", async () => {
    await open("/v/work");
    expect(otherVaultSettings().map((o) => o.path)).toContain("/v/study");
    updateSettings((c) => { c.prefs = { ...c.prefs, dailyFolder: "Journal" }; });
    expect(copyVaultSettings("/v/study", ["look"])).toBe(true);
    expect(settings.appearance.theme).toBe("christmas");
    expect(settings.prefs.fontSize).toBe(13);
    expect(settings.prefs.dailyFolder).toBe("Journal");
    expect(settings.moduleOverrides).toEqual({});

    // The copy is now this vault's own.
    await open("/v/study");
    await open("/v/work");
    expect(settings.appearance.theme).toBe("christmas");
  });

  it("shares one set of settings when turned off", async () => {
    setPerVaultSettings(false);
    await open("/v/study");
    updateSettings((c) => { c.appearance.theme = "nord-arctic"; });
    await open("/v/work");
    expect(settings.appearance.theme).toBe("nord-arctic");
    setPerVaultSettings(true);
  });
});
