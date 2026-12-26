// Spell checking off the main thread, with Hunspell dictionaries kept in this device's browser storage.
import nspell from "nspell";

type Ask =
  | { id: number; do: "load"; langs: string[]; words: string[] }
  | { id: number; do: "check"; words: string[] }
  | { id: number; do: "suggest"; word: string };

interface Speller { correct(w: string): boolean; suggest(w: string): string[] }
const spellers = new Map<string, Speller>();
let mine = new Set<string>();

/** Dictionary packages (wooorm/dictionaries), at the versions this was tried with. */
const VERSIONS: Record<string, string> = { en: "4.0.0", "en-gb": "3.0.0", fa: "2.0.0", de: "3.0.0", es: "4.0.0", fr: "3.0.0", ru: "3.0.0" };
const SCRIPT: Record<string, RegExp> = { fa: /^\p{sc=Arabic}/u, ru: /^\p{sc=Cyrillic}/u };
const scriptOf = (lang: string) => SCRIPT[lang] ?? /^\p{sc=Latin}/u;

function store<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((ok, no) => {
    const open = indexedDB.open("nosidian-dictionaries", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("files");
    open.onerror = () => no(open.error);
    open.onsuccess = () => {
      const r = run(open.result.transaction("files", mode).objectStore("files"));
      r.onsuccess = () => { ok(r.result); open.result.close(); };
      r.onerror = () => { no(r.error); open.result.close(); };
    };
  });
}

async function file(lang: string, kind: "aff" | "dic"): Promise<string> {
  const key = `${lang}@${VERSIONS[lang]}.${kind}`;
  const kept = await store<string | undefined>("readonly", (s) => s.get(key)).catch(() => undefined);
  if (kept) return kept;
  const res = await fetch(`https://cdn.jsdelivr.net/npm/dictionary-${lang}@${VERSIONS[lang]}/index.${kind}`);
  if (!res.ok) throw new Error(`${res.status}`);
  const text = await res.text();
  await store("readwrite", (s) => s.put(text, key)).catch(() => undefined);
  return text;
}

const plain = (w: string) => w.replace(/’/g, "'").replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/[\u064b-\u065f\u0670]/g, "");

function wrong(raw: string): boolean {
  const w = plain(raw);
  if (mine.has(raw.toLowerCase()) || mine.has(w.toLowerCase())) return false;
  const fit = [...spellers].filter(([lang]) => scriptOf(lang).test(w)).map(([, s]) => s);
  if (!fit.length) return false;
  const known = (x: string) => fit.some((s) => s.correct(x));
  if (known(w)) return false;
  // Persian joins parts with a zero-width non-joiner: right when each part is.
  const parts = w.split("\u200c").filter(Boolean);
  return !(parts.length > 1 && parts.every((x) => x.length < 3 || known(x)));
}

self.onmessage = async (e: MessageEvent<Ask>) => {
  const m = e.data;
  try {
    let out: unknown = null;
    if (m.do === "load") {
      mine = new Set(m.words.map((w) => w.toLowerCase()));
      for (const lang of [...spellers.keys()]) if (!m.langs.includes(lang)) spellers.delete(lang);
      for (const lang of m.langs) if (!spellers.has(lang) && VERSIONS[lang]) spellers.set(lang, nspell(await file(lang, "aff"), await file(lang, "dic")) as Speller);
    } else if (m.do === "check") out = m.words.map(wrong);
    else {
      const w = plain(m.word);
      out = [...new Set([...spellers].filter(([lang]) => scriptOf(lang).test(w)).flatMap(([, s]) => s.suggest(w)))].slice(0, 6);
    }
    self.postMessage({ id: m.id, out });
  } catch (err) {
    self.postMessage({ id: m.id, error: String((err as Error)?.message ?? err) });
  }
};
