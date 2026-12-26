// Editor parts that do not depend on a note: several cursors, folding by
// level, pasting web pages as Markdown, indentation guides and text size.
import { codeFolding, foldable, foldEffect, foldedRanges, unfoldAll, unfoldEffect } from "@codemirror/language";
import { EditorState, RangeSetBuilder, type Extension } from "@codemirror/state";
import { crosshairCursor, Decoration, type DecorationSet, EditorView, rectangularSelection, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { pref, setPref } from "../state/prefs";

/** Alt+click adds a cursor; Alt+Shift+drag or the middle button selects a column, like Obsidian. */
export const manyCursors: Extension = [
  EditorState.allowMultipleSelections.of(true),
  EditorView.clickAddsSelectionRange.of((e) => e.altKey && !e.shiftKey),
  rectangularSelection({ eventFilter: (e) => (e.altKey && e.shiftKey && e.button === 0) || e.button === 1 }),
  crosshairCursor({ key: "Alt" }),
];

// ---------- Folding ----------
export const folding: Extension = codeFolding({ placeholderText: "…" });

interface Foldable { from: number; to: number; depth: number }
/** Every part of the note that can fold (sections and nested lists), with how deep it lies in the others. */
function foldables(state: EditorState): Foldable[] {
  const out: Foldable[] = [];
  const open: Foldable[] = [];
  for (let n = 1; n <= state.doc.lines; n++) {
    const l = state.doc.line(n);
    const r = foldable(state, l.from, l.to);
    if (!r) continue;
    while (open.length && open[open.length - 1].to <= r.from) open.pop();
    const f = { from: r.from, to: r.to, depth: open.length };
    open.push(f);
    out.push(f);
  }
  return out;
}
const isFolded = (state: EditorState, f: Foldable) => {
  let hit = false;
  foldedRanges(state).between(f.from, f.from, (from) => { if (from === f.from) hit = true; });
  return hit;
};

/** Fold the deepest open level, or open the outermost folded one. */
export function foldLevel(view: EditorView, more: boolean): void {
  const list = foldables(view.state).filter((f) => isFolded(view.state, f) !== more);
  if (!list.length) return;
  const depth = more ? Math.max(...list.map((f) => f.depth)) : Math.min(...list.map((f) => f.depth));
  view.dispatch({ effects: list.filter((f) => f.depth === depth).map((f) => (more ? foldEffect : unfoldEffect).of({ from: f.from, to: f.to })) });
}
export function foldEverything(view: EditorView): void {
  view.dispatch({ effects: foldables(view.state).filter((f) => !isFolded(view.state, f)).map((f) => foldEffect.of({ from: f.from, to: f.to })) });
}
export const unfoldEverything = (view: EditorView): void => { unfoldAll(view); };
/** Fold or open the section or list item the cursor is in. */
export function toggleFoldHere(view: EditorView): void {
  const pos = view.state.selection.main.head;
  const line = view.state.doc.lineAt(pos);
  const around = foldables(view.state).filter((f) => view.state.doc.lineAt(f.from).number === line.number || (f.from <= pos && f.to >= pos)).pop();
  if (!around) return;
  view.dispatch({ effects: (isFolded(view.state, around) ? unfoldEffect : foldEffect).of({ from: around.from, to: around.to }) });
}

// ---------- Paste ----------
/** Web pages and office documents on the clipboard, as Markdown; null when the HTML adds nothing to the plain text. */
export async function htmlToMarkdown(html: string): Promise<string | null> {
  if (!/<(a|b|strong|i|em|h[1-6]|ul|ol|li|table|pre|code|blockquote|img|s|del|hr|mark)\b/i.test(html)) return null;
  const [{ default: Turndown }, gfm, { default: purify }] = await Promise.all([import("turndown"), import("@truto/turndown-plugin-gfm"), import("dompurify")]);
  const td = new Turndown({ headingStyle: "atx", bulletListMarker: "-", codeBlockStyle: "fenced", hr: "---", emDelimiter: "*" });
  td.use(gfm.gfm);
  td.remove(["style", "script", "title", "meta", "link"] as never);
  td.addRule("mark", { filter: ["mark"], replacement: (c) => (c.trim() ? `==${c.trim()}==` : "") });
  // One tilde is not a strikethrough in notes.
  td.addRule("strike", { filter: ["s", "del", "strike"] as never, replacement: (c) => (c.trim() ? `~~${c.trim()}~~` : "") });
  // One space after a list mark, as everywhere else in the app.
  td.addRule("item", {
    filter: "li",
    replacement: (content, node) => {
      const parent = node.parentNode as HTMLElement | null;
      const index = parent ? [...parent.children].indexOf(node as HTMLElement) : 0;
      const mark = parent?.nodeName === "OL" ? `${Number(parent.getAttribute("start") ?? 1) + index}. ` : "- ";
      const text = content.replace(/^\n+|\n+$/g, "").replace(/\n/g, `\n${" ".repeat(4)}`);
      return `${mark}${text}${node.nextSibling ? "\n" : ""}`;
    },
  });
  // Google Docs wraps everything in a <b> that is not bold.
  const clean = purify.sanitize(html.replace(/<b\b[^>]*font-weight:\s*normal[^>]*>/gi, "<span>"), { WHOLE_DOCUMENT: false });
  const md = td.turndown(clean).replace(/\u00a0/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return md || null;
}

// ---------- Indentation guides ----------
const guide = Decoration.mark({ class: "cm-indent-guide" });
function guides(view: EditorView): DecorationSet {
  const b = new RangeSetBuilder<Decoration>();
  const size = view.state.tabSize;
  for (const { from, to } of view.visibleRanges) {
    for (let p = from; p <= to;) {
      const l = view.state.doc.lineAt(p);
      const lead = /^[ \t]*/.exec(l.text)![0];
      let at = 0, col = 0;
      for (let i = 0; i < lead.length; i++) {
        col += lead[i] === "\t" ? size - (col % size) : 1;
        if (col % size === 0) { b.add(l.from + at, l.from + i + 1, guide); at = i + 1; }
      }
      p = l.to + 1;
    }
  }
  return b.finish();
}
export const indentGuides = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = guides(view); }
  update(u: ViewUpdate) { if (u.docChanged || u.viewportChanged) this.decorations = guides(u.view); }
}, { decorations: (v) => v.decorations });

// ---------- Text size ----------
export const changeTextSize = (step: number): void => setPref("fontSize", Math.min(26, Math.max(11, pref("fontSize") + step)));
/** Ctrl+wheel over a note makes its text larger or smaller. */
export function installTextZoom(): () => void {
  let last = 0;
  const on = (e: WheelEvent) => {
    if (!(e.ctrlKey || e.metaKey) || !pref("wheelZoom") || !(e.target as HTMLElement | null)?.closest?.(".panes[data-mode=editor], .panes[data-mode=split], .panes[data-mode=reader]")) return;
    e.preventDefault();
    if (performance.now() - last < 60 || !e.deltaY) return;
    last = performance.now();
    changeTextSize(e.deltaY < 0 ? 1 : -1);
  };
  window.addEventListener("wheel", on, { passive: false });
  return () => window.removeEventListener("wheel", on);
}
