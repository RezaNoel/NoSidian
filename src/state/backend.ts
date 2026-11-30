// Thin bridge to the Rust commands. Outside Tauri (plain browser dev server
// or tests) it falls back to sanitized localStorage so the UI runs offline.
import { normalizeConfig } from "./security";
import { defaultConfig, type AppConfig, type CommandError } from "./types";

export const inTauri = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function invokeCommand<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

const LS_KEY = "nosidian.config";

export async function loadConfig(): Promise<AppConfig> {
  if (inTauri()) {
    const raw = await invokeCommand<AppConfig>("get_config");
    return normalizeConfig(raw);
  }
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? normalizeConfig(JSON.parse(raw)) : defaultConfig();
  } catch {
    return defaultConfig();
  }
}

export async function saveConfig(config: AppConfig): Promise<AppConfig> {
  const normalized = normalizeConfig(config);
  if (inTauri()) return invokeCommand<AppConfig>("save_config", { config: normalized });
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(normalized));
  } catch {
    /* storage unavailable: keep in memory only */
  }
  return normalized;
}

export function isCommandError(e: unknown): e is CommandError {
  return typeof e === "object" && e !== null && "code" in e && "detail" in e;
}
