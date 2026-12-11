// Translation for new flashcards made from selected text. Three services:
// Google's free web endpoint (no key), Google Cloud Translation (key) and
// DeepL (key, free or paid plan). This file only builds the requests and
// reads the answers; the backend sends them (the desktop app from Rust, so
// services without CORS headers still work).

export type TranslateProvider = "off" | "google" | "google-cloud" | "deepl";
export const TRANSLATE_PROVIDERS: readonly TranslateProvider[] = ["off", "google", "google-cloud", "deepl"];
export const needsKey = (p: TranslateProvider) => p === "google-cloud" || p === "deepl";

/** One HTTP request: GET without a body, POST with a JSON body. */
export interface TranslateRequest { url: string; body?: string; auth?: string }
export interface Translation { text: string; /** Language the service detected, lower case ("en"). */ detected?: string }

/** Hosts the desktop backend agrees to call for translation (and nothing else). */
export const TRANSLATE_HOSTS = ["translate.googleapis.com", "translation.googleapis.com", "api-free.deepl.com", "api.deepl.com"];

/** DeepL language codes differ a little from the app's ("pt-BR" → "PT-BR", "en" → "EN-US"). */
export function deeplTarget(lang: string): string {
  const l = lang.toLowerCase();
  if (l === "en") return "EN-US";
  if (l === "pt" || l === "pt-br") return "PT-BR";
  if (l === "zh") return "ZH-HANS";
  return l.split("-")[0].toUpperCase();
}

/** Google wants "zh-CN" and "pt" style codes. */
export function googleTarget(lang: string): string {
  const l = lang.toLowerCase();
  if (l === "zh") return "zh-CN";
  if (l === "pt-br") return "pt";
  return l;
}

export function buildRequest(provider: TranslateProvider, text: string, target: string, key = ""): TranslateRequest {
  switch (provider) {
    case "google":
      return { url: `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(googleTarget(target))}&dt=t&q=${encodeURIComponent(text)}` };
    case "google-cloud":
      return {
        url: `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(key.trim())}`,
        body: JSON.stringify({ q: text, target: googleTarget(target), format: "text" }),
      };
    case "deepl": {
      // Free-plan keys end in ":fx" and use their own host.
      const host = key.trim().endsWith(":fx") ? "api-free.deepl.com" : "api.deepl.com";
      return { url: `https://${host}/v2/translate`, body: JSON.stringify({ text: [text], target_lang: deeplTarget(target) }), auth: `DeepL-Auth-Key ${key.trim()}` };
    }
    default:
      throw new Error("translation is off");
  }
}

const decodeEntities = (s: string) => s.replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(+n)).replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

/** Read a service's answer. Throws when it holds no translation (often an error message). */
export function parseResponse(provider: TranslateProvider, body: string): Translation {
  const j = JSON.parse(body) as unknown;
  if (provider === "google") {
    const a = j as [Array<[string, ...unknown[]]> | null, unknown, string?];
    const text = (a?.[0] ?? []).map((part) => (typeof part?.[0] === "string" ? part[0] : "")).join("").trim();
    if (!text) throw new Error("empty translation");
    return { text, detected: typeof a[2] === "string" ? a[2].toLowerCase() : undefined };
  }
  if (provider === "google-cloud") {
    const r = j as { data?: { translations?: { translatedText?: string; detectedSourceLanguage?: string }[] }; error?: { message?: string } };
    const tr = r.data?.translations?.[0];
    if (!tr?.translatedText) throw new Error(r.error?.message || "empty translation");
    return { text: decodeEntities(tr.translatedText), detected: tr.detectedSourceLanguage?.toLowerCase() };
  }
  if (provider === "deepl") {
    const r = j as { translations?: { text?: string; detected_source_language?: string }[]; message?: string };
    const tr = r.translations?.[0];
    if (!tr?.text) throw new Error(r.message || "empty translation");
    return { text: tr.text, detected: tr.detected_source_language?.toLowerCase() };
  }
  throw new Error("translation is off");
}

const base = (lang: string) => lang.toLowerCase().split("-")[0];

/**
 * Translate `text` into `target`. When the text is already in the target
 * language (a Persian word with Persian as the target), it is translated into
 * English instead, so the card still gets a useful back.
 */
export async function translate(
  send: (req: TranslateRequest) => Promise<string>,
  provider: TranslateProvider,
  text: string,
  target: string,
  key = "",
): Promise<Translation> {
  const once = async (to: string) => parseResponse(provider, await send(buildRequest(provider, text, to, key)));
  const first = await once(target);
  if (first.detected && base(first.detected) === base(target) && base(target) !== "en") return once("en");
  return first;
}
