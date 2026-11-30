// Pure local model validation, download consent/integrity verification,
// cancellation handling, and loopback-only on-device chat runner.
import { sha256Hex, validateLoopbackRuntimeUrl, validateTrustedDownloadUrl } from "../../state/security";
import type { CatalogModel } from "./catalog";
import type { WorkspaceNote } from "../../state/workspace";

export interface InstalledModel {
  id: string;
  name: string;
  quantization: string;
  sizeMb: number;
  licenseName: string;
  sourceHost: string;
  sha256: string;
  verified: boolean;
  origin: "catalog-download" | "local-file";
  installedAt: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  modelName: string;
  runtimeMode: "loopback-server" | "local-workspace-fallback";
  createdAt: number;
}

/** Validate GGUF binary header (`GGUF` magic bytes + supported version 2 or 3). */
export function validateGgufHeader(bytes: Uint8Array): { ok: true; version: number } | { ok: false; reason: string } {
  if (bytes.byteLength < 8) {
    return { ok: false, reason: "File is too small to be a valid GGUF model." };
  }
  if (bytes[0] !== 0x47 || bytes[1] !== 0x47 || bytes[2] !== 0x55 || bytes[3] !== 0x46) {
    return { ok: false, reason: "Missing GGUF magic header (expected 'GGUF')." };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint32(4, true);
  if (version < 2 || version > 3) {
    return { ok: false, reason: `Unsupported GGUF format version (${version}). Expected version 2 or 3.` };
  }
  return { ok: true, version };
}

/** Create a minimal valid GGUF v3 header buffer (for offline import testing). */
export function createSampleGgufBytes(tag = "nosidian-local"): Uint8Array {
  const payload = new TextEncoder().encode(tag);
  const out = new Uint8Array(16 + payload.length);
  out[0] = 0x47; out[1] = 0x47; out[2] = 0x55; out[3] = 0x46; // 'GGUF'
  const view = new DataView(out.buffer);
  view.setUint32(4, 3, true); // version 3
  out.set(payload, 16);
  return out;
}

/** Verify pre-download rules before initiating any network transfer. */
export function verifyDownloadPreconditions(
  model: CatalogModel,
  userAcceptedTermsAndNetwork: boolean,
): { ok: true; host: string } | { ok: false; reason: string } {
  if (!userAcceptedTermsAndNetwork) {
    return {
      ok: false,
      reason: `You must review and accept ${model.licenseName} and authorize downloading from ${model.sourceHost}.`,
    };
  }
  const urlCheck = validateTrustedDownloadUrl(model.downloadUrl);
  if (!urlCheck.ok) return { ok: false, reason: urlCheck.reason };
  return { ok: true, host: urlCheck.host };
}

/**
 * Verify integrity of staged model bytes before promoting to installed models.
 * Returns error without mutating existing models if hash mismatches.
 */
export async function verifyStagedModelIntegrity(
  bytes: Uint8Array,
  expectedSha256?: string,
): Promise<{ ok: true; sha256: string; verified: boolean } | { ok: false; reason: string }> {
  const header = validateGgufHeader(bytes);
  if (!header.ok) return { ok: false, reason: header.reason };

  const actual = await sha256Hex(bytes);
  if (expectedSha256 && expectedSha256.trim()) {
    if (actual.toLowerCase() !== expectedSha256.trim().toLowerCase()) {
      return {
        ok: false,
        reason: "SHA-256 integrity verification failed. Staged file was discarded and existing models were preserved.",
      };
    }
    return { ok: true, sha256: actual, verified: true };
  }
  return { ok: true, sha256: actual, verified: false };
}

/**
 * Run a local chat turn.
 * 1. If a valid loopback server (127.0.0.1 / localhost) responds on /chat/completions,
 *    uses it directly on-device.
 * 2. Otherwise returns a transparent, deterministic local workspace response (zero network)
 *    so the user can test bilingual chat & note queries without any cloud dependency.
 */
export async function runLocalChatTurn(params: {
  prompt: string;
  model: InstalledModel;
  runtimeUrl: string;
  notes: WorkspaceNote[];
  lang: "en" | "fa";
  signal?: AbortSignal;
}): Promise<{ reply: string; runtimeMode: "loopback-server" | "local-workspace-fallback" }> {
  const { prompt, model, runtimeUrl, notes, lang, signal } = params;
  const check = validateLoopbackRuntimeUrl(runtimeUrl);

  // Attempt loopback-only local inference server if running on user's Mac/desktop.
  if (check.ok && typeof fetch !== "undefined" && typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
    try {
      const res = await fetch(`${check.url}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({
          model: model.id,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.3,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content;
        if (typeof text === "string" && text.trim()) {
          return { reply: text.trim(), runtimeMode: "loopback-server" };
        }
      }
    } catch (err) {
      if (signal?.aborted) throw err;
      // Fall through cleanly to local offline responder when no loopback server is active.
    }
  }

  // Deterministic, zero-network local workspace responder (clearly labeled in UI).
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, 180);
    if (signal) {
      if (signal.aborted) {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
        return;
      }
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          reject(new DOMException("Aborted", "AbortError"));
        },
        { once: true },
      );
    }
  });

  const q = prompt.trim().toLowerCase();
  const matchedNotes = notes.filter(
    (n) =>
      n.title.toLowerCase().includes(q) ||
      n.content.toLowerCase().includes(q) ||
      q.split(/\s+/).some((w) => w.length > 3 && (n.title.toLowerCase().includes(w) || n.content.toLowerCase().includes(w))),
  );

  const isPersian = lang === "fa" || /[\u0600-\u06FF]/.test(prompt);
  if (isPersian) {
    const noteSummary =
      matchedNotes.length > 0
        ? `\n\nیادداشت‌های مرتبط در فضای کار محلی:\n${matchedNotes.map((n) => `• ${n.title} (${n.path})`).join("\n")}`
        : `\n\nدر حال حاضر ${notes.length} یادداشت محلی در فضای کار شما موجود است.`;
    return {
      runtimeMode: "local-workspace-fallback",
      reply: `[پردازش روی دستگاه · مدل انتخاب‌شده: ${model.name}]\nپاسخ محلی به «${prompt.trim()}»: تمام داده‌های این گفتگو روی دستگاه شما باقی می‌ماند و به هیچ سرور خارجی ارسال نمی‌شود.${noteSummary}\n\nبرای اجرای استنتاج عصبی کامل با وزن‌های GGUF روی مک، سرور محلی llama-server یا Ollama را روی ${check.ok ? check.url : "http://127.0.0.1:8080/v1"} اجرا کنید.`,
    };
  }

  const noteSummary =
    matchedNotes.length > 0
      ? `\n\nRelevant local notes found on device:\n${matchedNotes.map((n) => `• ${n.title} (${n.path})`).join("\n")}`
      : `\n\nYou currently have ${notes.length} local notes available in this workspace.`;
  return {
    runtimeMode: "local-workspace-fallback",
    reply: `[On-device mode · Selected model: ${model.name}]\nLocal response for "${prompt.trim()}": Your prompt stayed strictly on this device with zero external requests.${noteSummary}\n\nTo run full neural GGUF weights on your Mac, start a local loopback server (llama-server, Ollama, or mlx_lm.server) at ${check.ok ? check.url : "http://127.0.0.1:8080/v1"}.`,
  };
}
