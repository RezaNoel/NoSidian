// The "What's new" panel: opens once after the app is updated, with the release
// notes bundled from docs/releases (so each release's notes ship with it).
// "Got it" remembers this version; "Don't show again" turns the panel off
// (Settings › You can turn it back on and open it any time).
import { createSignal } from "solid-js";
import { compareVersions, notesFor, versionsToShow, type VersionNotes } from "../core/releaseNotes";
import { pref, setPref } from "./prefs";

const files = import.meta.glob("../../docs/releases/v*.md", { query: "?raw", import: "default" }) as Record<string, () => Promise<string>>;
const byVersion = new Map(Object.entries(files).map(([path, load]) => [/v([\d.]+)\.md$/.exec(path)?.[1] ?? "", load]));

/** The version this build is (same number on desktop, Android and the web app). */
export const appVersion = (): string => __APP_VERSION__;
/** True when this build has release notes to show. */
export const hasNotes = (): boolean => byVersion.has(appVersion());

/** "auto" after an update, "manual" from settings or the palette, null when closed. */
const [open, setOpen] = createSignal<"auto" | "manual" | null>(null);
export const whatsNewOpen = open;

/** Opens the panel for the installed version (from settings or the palette). */
export function openWhatsNew(): void { if (hasNotes()) setOpen("manual"); }

/** Whether the panel should open by itself now: the app was updated since it last showed. */
export function whatsNewDue(): boolean {
  if (pref("whatsNewOff") || !hasNotes()) return false;
  const seen = pref("whatsNewSeen");
  return !seen || compareVersions(seen, appVersion()) < 0;
}

/** A new install has nothing to catch up on: mark this version as seen. */
export function markWhatsNewSeen(): void { setPref("whatsNewSeen", appVersion()); }

/** Closes the panel; `never` also stops it from opening after later updates. */
export function closeWhatsNew(never = false): void {
  markWhatsNewSeen();
  if (never) setPref("whatsNewOff", true);
  setOpen(null);
}

export function showWhatsNewIfDue(): void { if (whatsNewDue() && !open()) setOpen("auto"); }

/** Notes for every version since the last one seen (the installed one when opened by hand), newest first. */
export async function loadWhatsNew(lang: string, all: boolean): Promise<VersionNotes[]> {
  const seen = all ? "" : pref("whatsNewSeen");
  const versions = versionsToShow([...byVersion.keys()], appVersion(), seen);
  const out: VersionNotes[] = [];
  for (const v of versions) {
    try {
      const part = notesFor(await byVersion.get(v)!(), lang);
      if (part) out.push({ version: v, ...part });
    } catch { /* a missing file only drops that version */ }
  }
  return out;
}
