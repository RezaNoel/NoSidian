import list from "../../locales/languages.json";

export type LanguageCode = "en" | "fa";

export interface LanguageInfo {
  code: LanguageCode;
  /** Endonym: the language's name in itself, shown in every UI language. */
  name: string;
  dir: "ltr" | "rtl";
}

export const LANGUAGES = list as LanguageInfo[];

export function isSupportedLanguage(code: string | null | undefined): code is LanguageCode {
  return code === "en" || code === "fa";
}

export function languageInfo(code: string): LanguageInfo {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
}

/** Best match for the OS/browser language (Farsi or English only). */
export function detectLanguage(preferred: readonly string[] = typeof navigator !== "undefined" ? navigator.languages ?? [] : []): LanguageCode {
  for (const tag of preferred) {
    const base = tag.split("-")[0].toLowerCase();
    if (base === "fa" || base === "prs") return "fa";
    if (base === "en") return "en";
  }
  return "en";
}
