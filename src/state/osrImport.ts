// Moving from Obsidian's Spaced Repetition plugin: read its settings from
// the vault (`.obsidian/plugins/obsidian-spaced-repetition/data.json`) and
// switch flashcards to its syntax, algorithm and review habits. The review
// history needs no copying: it stays in the notes, where NoSidian reads it.
import { createResource, createRoot } from "solid-js";
import { backend } from "../backend";
import { readOsrSettings, type OsrImport } from "../core/osr";
import { allCards, srs } from "./srs";
import { reviewNotes } from "./noteReview";
import { vault } from "./vault";

export const OSR_DATA = ".obsidian/plugins/obsidian-spaced-repetition/data.json";

/** The plugin's `data.json` in this vault, or null. */
export async function readPluginData(): Promise<unknown | null> {
  try {
    const bytes = await backend.fileRead(OSR_DATA);
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

/** Whether the open vault has the plugin's settings file (checked once per vault). */
export const pluginFound = createRoot(() => {
  const [found] = createResource(() => vault()?.root ?? false, async () => (await readPluginData()) !== null, { initialValue: false });
  return found;
});

/** Apply what the plugin's settings say (or its defaults, without a file). */
export function applyOsrSettings(imp: OsrImport): void {
  srs.update((s) => {
    s.extraction = { ...s.extraction, profile: "obsidian", highlights: false, osr: { ...imp.syntax, allNotes: imp.foldersAsDecks } };
    s.presetOverrides = {
      ...(s.presetOverrides ?? {}),
      "obsidian-sr": {
        algorithm: imp.algorithm,
        baseEase: imp.params.baseEase,
        hardFactor: imp.params.hardFactor,
        easyBonus: imp.params.easyBonus,
        maxIntervalDays: imp.params.maxInterval,
        loadBalanceEnabled: imp.params.loadBalance,
        desiredRetention: imp.desiredRetention,
        burySiblings: imp.burySiblings,
        order: imp.order,
      },
    };
    s.defaultPreset = "obsidian-sr";
    s.dayStartHour = imp.dayStartHour;
    // The plugin keeps schedules in the notes; keep doing so, so both apps stay in step.
    s.storeInNotes = true;
    s.srSameLine = imp.sameLine;
    s.srCallouts = imp.callouts;
    s.showContext = imp.showContext;
    s.buttonDelayMs = imp.buttonDelayMs;
    const labels = Object.fromEntries(Object.entries(imp.ratingLabels).filter(([, v]) => !!v));
    s.ratingLabels = Object.keys(labels).length ? labels : undefined;
    s.noteReview = { ...imp.noteReview };
    s.osrImportedAt = Date.now();
  });
}

/** Read the plugin's settings and switch to them. `fromFile` takes a picked `data.json` instead. */
export async function importFromObsidian(fromFile?: unknown): Promise<{ found: boolean; imp: OsrImport }> {
  const data = fromFile ?? (await readPluginData());
  const imp = readOsrSettings(data ?? {});
  applyOsrSettings(imp);
  return { found: data !== null, imp };
}

/** Go back to NoSidian's own card syntax (schedules already read are kept). */
export function useNosidianSyntax(): void {
  srs.update((s) => { s.extraction = { ...s.extraction, profile: "nosidian" }; });
}

/** What came over: cards with a review history from notes, and notes under review. */
export function importSummary(): { cards: number; withHistory: number; notes: number; scheduledNotes: number } {
  const cards = allCards();
  const notes = reviewNotes();
  return {
    cards: cards.length,
    withHistory: cards.filter((c) => c.osr?.schedule).length,
    notes: notes.length,
    scheduledNotes: notes.filter((n) => n.schedule).length,
  };
}
