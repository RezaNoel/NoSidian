// Find (and replace) in the open note, in the editor and in the reading view.
import { Show, createEffect, createRoot, createSignal, on, onCleanup, onMount } from "solid-js";
import { CaseSensitive, ChevronDown, ChevronUp, Regex, Replace, ReplaceAll, WholeWord, X } from "lucide-solid";
import { t } from "../i18n";
import { findAll, findPattern, type FindQuery } from "../lib/findText";
import { contents } from "../state/vault";
import { editorFinder } from "./Editor";

const state = createRoot(() => {
  const [open, setOpen] = createSignal<{ replace: boolean; at: number } | null>(null);
  const [query, setQuery] = createSignal<FindQuery>({ text: "", replace: "", matchCase: false, word: false, regex: false });
  return { open, setOpen, query, setQuery };
});
export const findOpen = () => state.open() !== null;
let seq = 0;

/** Open the bar, with the selected text already in it. */
export function openFind(replace = false): void {
  const sel = (window.getSelection()?.toString() ?? "").trim();
  if (sel && !sel.includes("\n") && sel.length < 200) state.setQuery((q) => ({ ...q, text: sel, regex: false }));
  state.setOpen({ replace: replace || (state.open()?.replace ?? false), at: ++seq });
}

/** What the bar works on: the editor or a rendered note. */
export interface Finder {
  /** Mark every match; returns how many there are and which one is current (0 when none is). */
  set(q: FindQuery): { at: number; count: number };
  step(by: 1 | -1): { at: number; count: number };
  replace?(all: boolean): { at: number; count: number };
  close(): void;
}

interface Highlights { set(k: string, v: unknown): void; delete(k: string): void }
/** Search in the reading view: matches are marked without touching the page. */
function readerFinder(): Finder | null {
  const root = document.querySelector<HTMLElement>(".pane-scroll .reader");
  if (!root) return null;
  const marks = (CSS as unknown as { highlights?: Highlights }).highlights;
  const Mark = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  let ranges: Range[] = [];
  let at = -1;
  const collect = (q: FindQuery) => {
    ranges = [];
    const nodes: Text[] = [];
    const starts: number[] = [];
    let text = "";
    let block: Element | null = null;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
      const el = n.parentElement;
      if (!el || el.closest(".katex-mathml, .code-head, script, style")) continue;
      // Words in different paragraphs never form one match.
      const b = el.closest("p, li, td, th, h1, h2, h3, h4, h5, h6, pre, summary, div");
      if (b !== block) { text += "\n"; block = b; }
      starts.push(text.length);
      nodes.push(n);
      text += n.data;
    }
    const place = (pos: number, end: boolean): [Text, number] => {
      let lo = 0, hi = starts.length - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] < pos || (!end && starts[mid] === pos)) lo = mid; else hi = mid - 1; }
      return [nodes[lo], Math.min(nodes[lo].length, Math.max(0, pos - starts[lo]))];
    };
    for (const [a, b] of findAll(text, q)) {
      const r = document.createRange();
      r.setStart(...place(a, false));
      r.setEnd(...place(b, true));
      ranges.push(r);
    }
  };
  const paint = () => {
    if (marks && Mark) {
      marks.set("nosidian-find", new Mark(...ranges));
      if (ranges[at]) marks.set("nosidian-find-now", new Mark(ranges[at])); else marks.delete("nosidian-find-now");
    } else if (ranges[at]) {
      const s = window.getSelection();
      s?.removeAllRanges();
      s?.addRange(ranges[at]);
    }
    const now = ranges[at];
    const el = now?.startContainer.parentElement;
    if (!el) return;
    for (let d = el.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
    const box = now.getBoundingClientRect(), pane = root.closest(".pane-scroll")!.getBoundingClientRect();
    if (box.top < pane.top + 40 || box.bottom > pane.bottom - 20) el.scrollIntoView({ block: "center" });
  };
  const result = () => ({ at: at + 1, count: ranges.length });
  return {
    set(q) {
      collect(q);
      const top = root.closest(".pane-scroll")!.getBoundingClientRect().top;
      at = ranges.length ? Math.max(0, ranges.findIndex((r) => r.getBoundingClientRect().bottom > top)) : -1;
      paint();
      return result();
    },
    step(by) { if (ranges.length) at = (at + by + ranges.length) % ranges.length; paint(); return result(); },
    close() { marks?.delete("nosidian-find"); marks?.delete("nosidian-find-now"); },
  };
}

export function FindBar(props: { path: string; editing: boolean }) {
  let box!: HTMLInputElement;
  let finder: Finder | null = null;
  const [found, setFound] = createSignal({ at: 0, count: 0 });
  const q = state.query;
  const patch = (p: Partial<FindQuery>) => state.setQuery((x) => ({ ...x, ...p }));
  const bad = () => !!q().text && !findPattern(q());
  const refresh = () => { finder ??= props.editing ? editorFinder() : readerFinder(); if (finder) setFound(finder.set(q())); };
  const drop = () => { finder?.close(); finder = null; };
  // A change of the note, or of how it is shown, needs a new look at it.
  createEffect(on(() => [props.path, props.editing] as const, () => { drop(); setTimeout(refresh, 60); }));
  createEffect(on(q, refresh, { defer: true }));
  createEffect(on(() => contents[props.path], () => { if (!props.editing) { const h = setTimeout(refresh, 200); onCleanup(() => clearTimeout(h)); } }, { defer: true }));
  createEffect(on(() => state.open()?.at, () => queueMicrotask(() => { box?.focus(); box?.select(); })));
  onMount(() => box.focus());
  onCleanup(drop);
  const close = () => {
    drop();
    state.setOpen(null);
    document.querySelector<HTMLElement>(props.editing ? ".editor-host .cm-content" : ".pane-scroll .reader")?.focus({ preventScroll: true });
  };
  const step = (by: 1 | -1) => { if (!finder) refresh(); if (finder) setFound(finder.step(by)); };
  const replace = (all: boolean) => { if (finder?.replace) setFound(finder.replace(all)); };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "Enter") { e.preventDefault(); if ((e.target as HTMLElement).dataset.replace) replace(e.ctrlKey || e.metaKey || e.altKey); else step(e.shiftKey ? -1 : 1); }
    else if (e.key === "F3") { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
  };
  const flag = (k: "matchCase" | "word" | "regex", Icon: typeof X, label: string) => (
    <button class="icon-btn sm" aria-pressed={q()[k]} title={label} aria-label={label} onClick={() => patch({ [k]: !q()[k] })}><Icon /></button>
  );
  return (
    <div class="find-bar" role="search" aria-label={t("find-title")} onKeyDown={onKey}>
      <div class="find-row">
        <input ref={box} class="input" type="text" dir="auto" placeholder={t("find-title")} aria-label={t("find-title")} aria-invalid={bad()} value={q().text} onInput={(e) => patch({ text: e.currentTarget.value })} />
        <span class="find-count" aria-live="polite">{q().text ? t("find-count", { at: found().at, count: found().count }) : ""}</span>
        {flag("matchCase", CaseSensitive, t("find-case"))}
        {flag("word", WholeWord, t("find-word"))}
        {flag("regex", Regex, t("find-regex"))}
        <button class="icon-btn sm" disabled={!found().count} title={t("find-prev")} aria-label={t("find-prev")} onClick={() => step(-1)}><ChevronUp /></button>
        <button class="icon-btn sm" disabled={!found().count} title={t("find-next")} aria-label={t("find-next")} onClick={() => step(1)}><ChevronDown /></button>
        <button class="icon-btn sm" title={t("action-close")} aria-label={t("action-close")} onClick={close}><X /></button>
      </div>
      <Show when={props.editing && state.open()?.replace}>
        <div class="find-row">
          <input class="input" type="text" dir="auto" data-replace="1" placeholder={t("find-replace-with")} aria-label={t("find-replace-with")} value={q().replace} onInput={(e) => patch({ replace: e.currentTarget.value })} />
          <button class="btn sm" disabled={!found().count} onClick={() => replace(false)}><Replace />{t("find-replace")}</button>
          <button class="btn sm" disabled={!found().count} onClick={() => replace(true)}><ReplaceAll />{t("find-replace-all")}</button>
        </div>
      </Show>
    </div>
  );
}
