// The app's own spell check: dictionaries for the languages the person picks,
// with suggestions and "add to dictionary" in the editor's menu. Without a
// picked language the system's spell check is used.
import { syntaxTree } from "@codemirror/language";
import { StateEffect } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { t } from "../i18n";
import { pref, setPref } from "../state/prefs";
import { toast } from "../state/ui";

/** Languages with a dictionary that loads in reasonable time and memory. */
export const SPELL_LANGS: { id: string; name: string }[] = [
  { id: "en", name: "English (US)" }, { id: "en-gb", name: "English (UK)" }, { id: "fa", name: "فارسی" }, { id: "de", name: "Deutsch" },
  { id: "es", name: "Español" }, { id: "fr", name: "Français" }, { id: "ru", name: "Русский" },
];
export const spellLangs = (): string[] => pref("spellLangs").split(",").filter((x) => SPELL_LANGS.some((l) => l.id === x));
export const spellWords = (): string[] => pref("spellWords").split("\n").map((x) => x.trim()).filter(Boolean);
/** Is the app's own checker on (rather than the system's)? */
export const ownSpelling = (): boolean => pref("spellcheck") && spellLangs().length > 0;

let worker: Worker | null = null;
let seq = 0;
const waiting = new Map<number, { ok: (v: unknown) => void; no: (e: Error) => void }>();
function ask<T>(m: Record<string, unknown>): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL("../lib/spell.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; out?: unknown; error?: string }>) => {
      const w = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (e.data.error) w?.no(new Error(e.data.error)); else w?.ok(e.data.out);
    };
  }
  return new Promise((ok, no) => { waiting.set(++seq, { ok: ok as (v: unknown) => void, no }); worker!.postMessage({ id: seq, ...m }); });
}

let loaded = "";
let loading: Promise<boolean> = Promise.resolve(false);
/** Known answers, thrown away when the languages or the own words change. */
let verdicts = new Map<string, boolean>();
function ready(): Promise<boolean> {
  const key = `${pref("spellLangs")}|${pref("spellWords")}`;
  if (key === loaded) return loading;
  loaded = key;
  verdicts = new Map();
  loading = ask({ do: "load", langs: spellLangs(), words: spellWords() }).then(() => true, () => { toast(t("spell-load-failed"), true); return false; });
  return loading;
}

const WORD = /[\p{L}\p{M}]+(?:['’\u200c][\p{L}\p{M}]+)*/gu;
/** Places where words are not prose. */
const SKIP = /^(InlineCode|FencedCode|CodeText|CodeBlock|URL|HTMLTag|HTMLBlock|CodeInfo|LinkMark|Autolink)$/;

function wordsIn(view: EditorView): { from: number; to: number; word: string }[] {
  const out: { from: number; to: number; word: string }[] = [];
  const tree = syntaxTree(view.state);
  const typing = view.hasFocus ? view.state.selection.main.head : -1;
  for (const { from, to } of view.visibleRanges) {
    for (let p = from; p <= to;) {
      const l = view.state.doc.lineAt(p);
      p = l.to + 1;
      // Link targets, web addresses, tags, block ids and formulas are not checked.
      const text = l.text.replace(/!?\[\[[^\]|]*\|?|https?:\S+|\S+@\S+|(^|\s)#[\p{L}\p{N}_/-]+|\^[\w-]+\s*$|\$[^$\n]+\$|\{\{[^}]*\}\}/gu, (m) => " ".repeat(m.length));
      for (const m of text.matchAll(WORD)) {
        const at = l.from + m.index!, end = at + m[0].length;
        if (m[0].length < 2 || (m[0] === m[0].toUpperCase() && m[0] !== m[0].toLowerCase())) continue;
        if (/[\d_]/.test(text[m.index! - 1] ?? "") || /[\d_]/.test(text[m.index! + m[0].length] ?? "")) continue;
        if (end === typing) continue;
        let n: ReturnType<typeof tree.resolveInner> | null = tree.resolveInner(at, 1);
        while (n && !SKIP.test(n.name)) n = n.parent;
        if (!n) out.push({ from: at, to: end, word: m[0] });
      }
    }
  }
  return out;
}

/** Sent when the own words change, so open notes are checked again. */
const WORDS = "nosidian:spell-words";
const checked = StateEffect.define<null>();
const bad = Decoration.mark({ class: "cm-misspelled" });

export const ownSpellcheck = ViewPlugin.fromClass(class {
  decorations: DecorationSet = Decoration.none;
  timer: ReturnType<typeof setTimeout> | undefined;
  gone = false;
  again = () => this.soon(50);
  constructor(readonly view: EditorView) { this.soon(50); window.addEventListener(WORDS, this.again); }
  update(u: ViewUpdate) {
    if (u.docChanged) this.decorations = this.decorations.map(u.changes);
    if (u.docChanged || u.viewportChanged || u.focusChanged || (u.selectionSet && !u.docChanged)) this.soon(350);
  }
  soon(ms: number) { clearTimeout(this.timer); this.timer = setTimeout(() => void this.check(), ms); }
  async check() {
    if (this.gone || !(await ready()) || this.gone) return;
    const doc = this.view.state.doc;
    const known = verdicts;
    const words = wordsIn(this.view);
    const news = [...new Set(words.map((w) => w.word))].filter((w) => !known.has(w));
    if (news.length) {
      const wrong = await ask<boolean[]>({ do: "check", words: news }).catch(() => null);
      if (!wrong) return;
      news.forEach((w, i) => known.set(w, wrong[i]));
    }
    if (this.gone) return;
    // Typed on meanwhile: the next round marks the words.
    if (this.view.state.doc !== doc) { this.soon(200); return; }
    this.decorations = Decoration.set(words.filter((w) => known.get(w.word)).map((w) => bad.range(w.from, w.to)), true);
    this.view.dispatch({ effects: checked.of(null) });
  }
  destroy() { window.removeEventListener(WORDS, this.again); this.gone = true; clearTimeout(this.timer); }
}, { decorations: (v) => v.decorations });

/** The misspelled word at a position, with what it may have meant. */
export async function misspelledAt(view: EditorView, pos: number): Promise<{ from: number; to: number; word: string; suggestions: string[] } | null> {
  const set = view.plugin(ownSpellcheck)?.decorations;
  let hit: { from: number; to: number } | null = null;
  set?.between(pos, pos, (from, to) => { hit = { from, to }; return false; });
  if (!hit) return null;
  const { from, to } = hit as { from: number; to: number };
  const word = view.state.sliceDoc(from, to);
  return { from, to, word, suggestions: await ask<string[]>({ do: "suggest", word }).catch(() => []) };
}

export function addSpellWord(word: string): void {
  setPref("spellWords", [...new Set([...spellWords(), word])].join("\n"));
  window.dispatchEvent(new Event(WORDS));
}
