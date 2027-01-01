import { FluentBundle, FluentResource } from "@fluent/bundle";
import { createMemo, createRoot, createSignal } from "solid-js";
import type { MessageArgs, MessageKey } from "./keys.gen";
import { languageInfo, type LanguageCode } from "./languages";

export type { MessageKey } from "./keys.gen";

// One file per language, read when that language is first needed: all fourteen
// together are several megabytes that would stay in memory for nothing.
const files = import.meta.glob("../../locales/*.ftl", { query: "?raw", import: "default" }) as Record<string, () => Promise<string>>;

/** A language's texts. Each message is parsed when it is first shown, since a
 * session uses a small part of the thousands there are. */
class Catalogue {
  // useIsolating wraps arguments in Unicode bidi isolates so Latin names
  // inside Persian/Arabic sentences (and vice versa) render in order.
  readonly bundle: FluentBundle;
  private starts: number[] = [];
  private order = new Map<string, number>();
  constructor(private code: string, private src: string) {
    this.bundle = new FluentBundle(code, { useIsolating: true });
    for (const m of src.matchAll(/^([a-zA-Z][\w-]*) *=/gm)) { this.order.set(m[1], this.starts.length); this.starts.push(m.index); }
  }
  getMessage(key: string) {
    const known = this.bundle.getMessage(key);
    if (known) return known;
    const i = this.order.get(key);
    if (i === undefined) return undefined;
    const errors = this.bundle.addResource(new FluentResource(this.src.slice(this.starts[i], this.starts[i + 1])));
    if (errors.length) console.error(`[i18n] ${this.code}:`, errors);
    return this.bundle.getMessage(key);
  }
}

const catalogues = new Map<string, Catalogue>();
const loading = new Map<string, Promise<void>>();
/** Goes up when a language arrives, for texts that were waiting for it. */
const [arrived, setArrived] = createRoot(() => createSignal(0));

/** Load a language's texts; `t` and `format` can use it once this is done. */
export function loadLocale(code: string): Promise<void> {
  if (catalogues.has(code)) return Promise.resolve();
  const busy = loading.get(code);
  if (busy) return busy;
  const file = files[`../../locales/${code}.ftl`];
  const job = (file ? file() : Promise.reject(new Error(`no language ${code}`)))
    .then((src) => { catalogues.set(code, new Catalogue(code, src)); setArrived((n) => n + 1); })
    .finally(() => loading.delete(code));
  loading.set(code, job);
  return job;
}

type ArgsFor<K extends MessageKey> = K extends MessageKey
  ? MessageArgs[K] extends undefined ? [] : [MessageArgs[K]]
  : never;

/** Format a message in a language that is loaded. Falls back to English, then the key. */
export function format<K extends MessageKey>(code: string, key: K, ...args: ArgsFor<K>): string {
  for (const c of [code, "en"]) {
    const from = catalogues.get(c);
    const msg = from?.getMessage(key);
    if (from && msg?.value) {
      const errors: Error[] = [];
      const out = from.bundle.formatPattern(msg.value, (args[0] ?? null) as never, errors);
      if (errors.length) console.warn(`[i18n] ${c}/${key}:`, errors);
      return out;
    }
  }
  if (!catalogues.has("en")) { arrived(); void loadLocale("en").catch(() => undefined); }
  else console.warn(`[i18n] missing key ${key}`);
  return key;
}

const i18n = createRoot(() => {
  const [locale, setLocaleSignal] = createSignal<LanguageCode>("en");
  const dir = createMemo(() => languageInfo(locale()).dir);
  return { locale, setLocaleSignal, dir };
});

export const locale = i18n.locale;
export const dir = i18n.dir;

/** Reactive translate: re-runs wherever it is used when the language changes. */
export function t<K extends MessageKey>(key: K, ...args: ArgsFor<K>): string {
  return format(i18n.locale(), key, ...args);
}

/** Like t(), without the invisible bidi marks around arguments: for text written into files and file names. */
export function tPlain<K extends MessageKey>(key: K, ...args: ArgsFor<K>): string {
  return t(key, ...args).replace(/[\u2066-\u2069]/g, "");
}

let wantedCode: LanguageCode = "en";
/** Switch language and update <html lang dir> so the whole UI flips direction.
 * The interface keeps the old language until the new one's texts are loaded. */
export function setLocale(code: LanguageCode): Promise<void> {
  wantedCode = code;
  const apply = () => {
    if (wantedCode !== code) return;
    i18n.setLocaleSignal(code);
    const info = languageInfo(code);
    if (typeof document !== "undefined") {
      document.documentElement.lang = info.code;
      document.documentElement.dir = info.dir;
    }
  };
  if (catalogues.has(code)) { apply(); return Promise.resolve(); }
  // Without its texts (offline in the browser version) the language still applies, with English words.
  return loadLocale(code).catch((e) => { console.error(e); return loadLocale("en").catch(() => undefined); }).then(apply);
}
