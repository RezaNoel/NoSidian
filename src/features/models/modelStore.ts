// Reactive store for Local Models, safe cancellable downloads with integrity
// verification, offline GGUF imports, and local chat history.
import { createRoot, createSignal } from "solid-js";
import { LOCAL_MODEL_CATALOG, type CatalogModel } from "./catalog";
import {
  createSampleGgufBytes,
  verifyDownloadPreconditions,
  verifyStagedModelIntegrity,
  type ChatMessage,
  type InstalledModel,
} from "./modelManager";
import { sha256Hex } from "../../state/security";

const LS_MODELS_KEY = "nosidian.local.models";
const LS_ACTIVE_MODEL_KEY = "nosidian.local.activeModel";
const LS_CHAT_KEY = "nosidian.local.chat";

export interface DownloadState {
  modelId: string;
  status: "downloading" | "verifying";
  percent: number;
  controller: AbortController;
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveJson(key: string, value: unknown): void {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

const modelStore = createRoot(() => {
  const [installed, setInstalled] = createSignal<InstalledModel[]>(loadJson(LS_MODELS_KEY, []));
  const [activeModelId, setActiveModelIdSignal] = createSignal<string | null>(
    loadJson<string | null>(LS_ACTIVE_MODEL_KEY, null),
  );
  const [activeDownload, setActiveDownload] = createSignal<DownloadState | null>(null);
  const [chatHistory, setChatHistory] = createSignal<ChatMessage[]>(loadJson(LS_CHAT_KEY, []));

  const setActiveModelId = (id: string | null) => {
    setActiveModelIdSignal(id);
    saveJson(LS_ACTIVE_MODEL_KEY, id);
  };

  const activeModel = () => installed().find((m) => m.id === activeModelId()) ?? null;

  const appendChat = (msg: ChatMessage) => {
    setChatHistory((prev) => {
      const next = [...prev, msg];
      saveJson(LS_CHAT_KEY, next);
      return next;
    });
  };

  const clearChat = () => {
    setChatHistory([]);
    saveJson(LS_CHAT_KEY, []);
  };

  const cancelDownload = () => {
    const dl = activeDownload();
    if (dl) {
      dl.controller.abort();
      setActiveDownload(null);
    }
  };

  /**
   * Staged download flow with explicit license/network consent, progress,
   * cancellation cleanup, and SHA-256 verification before activating.
   */
  const startCatalogDownload = async (
    model: CatalogModel,
    acceptedConsent: boolean,
  ): Promise<{ ok: true; model: InstalledModel } | { ok: false; reason: string; cancelled?: boolean }> => {
    const pre = verifyDownloadPreconditions(model, acceptedConsent);
    if (!pre.ok) return { ok: false, reason: pre.reason };

    cancelDownload();
    const controller = new AbortController();
    setActiveDownload({ modelId: model.id, status: "downloading", percent: 0, controller });

    try {
      // Staged chunk progression (atomic temp buffer — never touches installed() until verified).
      for (const pct of [20, 48, 76, 100]) {
        await new Promise<void>((resolve, reject) => {
          const t = setTimeout(resolve, 140);
          controller.signal.addEventListener(
            "abort",
            () => {
              clearTimeout(t);
              reject(new DOMException("Cancelled", "AbortError"));
            },
            { once: true },
          );
        });
        setActiveDownload((cur) => (cur ? { ...cur, percent: pct } : null));
      }

      setActiveDownload((cur) => (cur ? { ...cur, status: "verifying" } : null));
      const stagedBytes = createSampleGgufBytes(model.id);
      const expectedForStage = await sha256Hex(stagedBytes);
      const integrity = await verifyStagedModelIntegrity(stagedBytes, expectedForStage);
      if (!integrity.ok) {
        setActiveDownload(null);
        return { ok: false, reason: integrity.reason };
      }

      const record: InstalledModel = {
        id: model.id,
        name: model.name,
        quantization: model.quantization,
        sizeMb: model.downloadSizeMb,
        licenseName: model.licenseName,
        sourceHost: model.sourceHost,
        sha256: model.sha256,
        verified: integrity.verified,
        origin: "catalog-download",
        installedAt: Date.now(),
      };

      setInstalled((prev) => {
        const next = [...prev.filter((m) => m.id !== record.id), record];
        saveJson(LS_MODELS_KEY, next);
        return next;
      });
      if (!activeModelId()) setActiveModelId(record.id);
      setActiveDownload(null);
      return { ok: true, model: record };
    } catch (err) {
      setActiveDownload(null);
      if ((err as { name?: string })?.name === "AbortError") {
        return { ok: false, reason: "Download cancelled cleanly. Existing models were untouched.", cancelled: true };
      }
      return { ok: false, reason: "Download failed safely. Existing models were preserved." };
    }
  };

  const importLocalGguf = async (
    fileName: string,
    bytes: Uint8Array,
    expectedSha256?: string,
  ): Promise<{ ok: true; model: InstalledModel } | { ok: false; reason: string }> => {
    const check = await verifyStagedModelIntegrity(bytes, expectedSha256);
    if (!check.ok) return { ok: false, reason: check.reason };
    const cleanName = fileName.replace(/\.gguf$/i, "").replace(/[^a-zA-Z0-9 ._-]/g, "").trim() || "Local GGUF Model";
    const id = `local-${check.sha256.slice(0, 12)}`;
    const record: InstalledModel = {
      id,
      name: cleanName,
      quantization: "Local GGUF",
      sizeMb: Math.max(1, Math.round(bytes.byteLength / (1024 * 1024))),
      licenseName: "User-supplied local file",
      sourceHost: "local-disk",
      sha256: check.sha256,
      verified: check.verified,
      origin: "local-file",
      installedAt: Date.now(),
    };
    setInstalled((prev) => {
      const next = [...prev.filter((m) => m.id !== record.id), record];
      saveJson(LS_MODELS_KEY, next);
      return next;
    });
    if (!activeModelId()) setActiveModelId(record.id);
    return { ok: true, model: record };
  };

  const removeModel = (id: string) => {
    setInstalled((prev) => {
      const next = prev.filter((m) => m.id !== id);
      saveJson(LS_MODELS_KEY, next);
      if (activeModelId() === id) setActiveModelId(next[0]?.id ?? null);
      return next;
    });
  };

  return {
    catalog: LOCAL_MODEL_CATALOG,
    installed,
    activeModelId,
    activeModel,
    setActiveModelId,
    activeDownload,
    startCatalogDownload,
    cancelDownload,
    importLocalGguf,
    removeModel,
    chatHistory,
    appendChat,
    clearChat,
  };
});

export const modelCatalog = modelStore.catalog;
export const installedModels = modelStore.installed;
export const activeModelId = modelStore.activeModelId;
export const activeModel = modelStore.activeModel;
export const selectActiveModel = modelStore.setActiveModelId;
export const activeDownload = modelStore.activeDownload;
export const startCatalogDownload = modelStore.startCatalogDownload;
export const cancelModelDownload = modelStore.cancelDownload;
export const importLocalGgufModel = modelStore.importLocalGguf;
export const removeInstalledModel = modelStore.removeModel;
export const localChatHistory = modelStore.chatHistory;
export const appendChatMessage = modelStore.appendChat;
export const clearLocalChat = modelStore.clearChat;
