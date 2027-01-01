// Which of the rarely used windows are open. Kept apart from the windows, so
// that their code loads only when one of them opens (see App.tsx).
import { createSignal } from "solid-js";

/** "Import from another app". */
export const [importOpen, setImportOpen] = createSignal(false);
export const openImport = (): void => { setImportOpen(true); };

/** The list of plugins or themes to pick new ones from, and the settings of one plugin (by id). */
export const [pluginStore, setPluginStore] = createSignal<"plugins" | "themes" | null>(null);
export const openStore = (kind: "plugins" | "themes"): void => { setPluginStore(kind); };
export const [pluginSettingsOf, setPluginSettingsOf] = createSignal<string | null>(null);
export const openPluginSettings = (id: string): void => { setPluginSettingsOf(id); };

/** The terminal drawer. */
export const [terminalOpen, setTerminalOpen] = createSignal(false);
if (typeof window !== "undefined") window.addEventListener("nosidian:terminal", () => setTerminalOpen((v) => !v));
