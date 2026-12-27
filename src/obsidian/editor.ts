// Obsidian's `Editor`: positions as { line, ch } over a CodeMirror view.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { copyLineDown, cursorCharLeft, cursorCharRight, cursorDocEnd, cursorDocStart, cursorGroupLeft, cursorGroupRight, cursorLineDown, cursorLineUp, deleteLine, indentLess, indentMore, insertNewlineAndIndent, moveLineDown, moveLineUp, redo, undo } from "@codemirror/commands";
import { toggleFold } from "@codemirror/language";
import { EditorSelection, StateField, type Extension } from "@codemirror/state";
import { EditorView, ViewPlugin } from "@codemirror/view";
import type { Any } from "./base";

interface Pos { line: number; ch: number }
type Command = (v: EditorView) => boolean;
const RUN: Record<string, Command> = {
  goUp: cursorLineUp, goDown: cursorLineDown, goLeft: cursorCharLeft, goRight: cursorCharRight, goStart: cursorDocStart, goEnd: cursorDocEnd, goWordLeft: cursorGroupLeft, goWordRight: cursorGroupRight,
  indentMore, indentLess, newlineAndIndent: insertNewlineAndIndent, swapLineUp: moveLineUp, swapLineDown: moveLineDown, deleteLine, toggleFold, duplicateLine: copyLineDown,
};

export class Editor {
  constructor(private view: () => EditorView | null, private text: () => string, private write: (s: string) => void) {}
  /** The CodeMirror view itself, which many plugins reach for. */
  get cm(): EditorView { return this.view()!; }
  get containerEl(): HTMLElement | undefined { return this.view()?.dom; }
  private get doc() { const v = this.view(); return v ? v.state.doc : null; }
  getDoc(): this { return this; }
  refresh(): void { this.view()?.requestMeasure(); }
  getValue(): string { return this.doc?.toString() ?? this.text(); }
  setValue(s: string): void { const v = this.view(); if (v) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: s } }); else this.write(s); }
  getLine(n: number): string { const d = this.doc; return d ? (n >= 0 && n < d.lines ? d.line(n + 1).text : "") : this.text().split("\n")[n] ?? ""; }
  setLine(n: number, s: string): void { this.replaceRange(s, { line: n, ch: 0 }, { line: n, ch: this.getLine(n).length }); }
  lineCount(): number { return this.doc?.lines ?? this.text().split("\n").length; }
  lastLine(): number { return this.lineCount() - 1; }
  posToOffset(p: Pos): number {
    const d = this.doc;
    if (!d) { const l = this.text().split("\n"); return l.slice(0, p.line).reduce((n, x) => n + x.length + 1, 0) + p.ch; }
    if (p.line < 0) return 0;
    if (p.line >= d.lines) return d.length;
    const l = d.line(p.line + 1);
    return Math.min(l.to, l.from + Math.max(0, p.ch));
  }
  offsetToPos(o: number): Pos {
    const d = this.doc;
    if (!d) { const b = this.text().slice(0, o).split("\n"); return { line: b.length - 1, ch: b[b.length - 1].length }; }
    const l = d.lineAt(Math.max(0, Math.min(d.length, o)));
    return { line: l.number - 1, ch: Math.max(0, Math.min(d.length, o)) - l.from };
  }
  getSelection(): string { const v = this.view(); return v ? v.state.selection.ranges.map((r) => v.state.sliceDoc(r.from, r.to)).join("\n") : ""; }
  somethingSelected(): boolean { return !!this.view()?.state.selection.ranges.some((r) => !r.empty); }
  getRange(a: Pos, b: Pos): string { return this.getValue().slice(this.posToOffset(a), this.posToOffset(b)); }
  replaceSelection(s: string): void { const v = this.view(); if (v) v.dispatch(v.state.replaceSelection(s), { userEvent: "input", scrollIntoView: true }); }
  replaceRange(s: string, a: Pos, b?: Pos): void {
    const from = this.posToOffset(a), to = b ? this.posToOffset(b) : from, v = this.view();
    if (v) v.dispatch({ changes: { from, to, insert: s } }); else { const t = this.text(); this.write(t.slice(0, from) + s + t.slice(to)); }
  }
  getCursor(side: "from" | "to" | "head" | "anchor" = "head"): Pos { const m = this.view()?.state.selection.main; return m ? this.offsetToPos(m[side]) : { line: 0, ch: 0 }; }
  listSelections(): { anchor: Pos; head: Pos }[] { return (this.view()?.state.selection.ranges ?? []).map((r) => ({ anchor: this.offsetToPos(r.anchor), head: this.offsetToPos(r.head) })); }
  setCursor(p: Pos | number, ch = 0): void { this.setSelection(typeof p === "number" ? { line: p, ch } : p); }
  setSelection(a: Pos, h: Pos = a): void { this.view()?.dispatch({ selection: { anchor: this.posToOffset(a), head: this.posToOffset(h) }, scrollIntoView: true }); }
  setSelections(list: { anchor: Pos; head?: Pos }[], main = 0): void { this.view()?.dispatch({ selection: EditorSelection.create(list.map((r) => EditorSelection.range(this.posToOffset(r.anchor), this.posToOffset(r.head ?? r.anchor))), main) }); }
  focus(): void { this.view()?.focus(); }
  blur(): void { this.view()?.contentDOM.blur(); }
  hasFocus(): boolean { return !!this.view()?.hasFocus; }
  getScrollInfo(): Any { const s = this.view()?.scrollDOM; return { top: s?.scrollTop ?? 0, left: s?.scrollLeft ?? 0, width: s?.scrollWidth ?? 0, height: s?.scrollHeight ?? 0, clientWidth: s?.clientWidth ?? 0, clientHeight: s?.clientHeight ?? 0 }; }
  scrollTo(x?: number | null, y?: number | null): void { this.view()?.scrollDOM.scrollTo({ ...(x != null ? { left: x } : {}), ...(y != null ? { top: y } : {}) }); }
  scrollIntoView(r: { from: Pos; to: Pos }, center = false): void { const at = this.posToOffset(r.from); this.view()?.dispatch({ effects: EditorView.scrollIntoView(at, { y: center ? "center" : "nearest" }) }); }
  undo(): void { const v = this.view(); if (v) undo(v); }
  redo(): void { const v = this.view(); if (v) redo(v); }
  exec(name: string): void { const v = this.view(); if (v) RUN[name]?.(v); }
  transaction(tx: Any): void {
    const v = this.view();
    if (!v) return;
    const at = (r: Any) => EditorSelection.range(this.posToOffset(r.from), this.posToOffset(r.to ?? r.from));
    if (tx.replaceSelection !== undefined) v.dispatch(v.state.replaceSelection(tx.replaceSelection));
    if (tx.changes?.length) v.dispatch({ changes: tx.changes.map((c: Any) => ({ from: this.posToOffset(c.from), to: this.posToOffset(c.to ?? c.from), insert: c.text })) });
    const sel = tx.selections ?? (tx.selection ? [tx.selection] : null);
    if (sel) v.dispatch({ selection: EditorSelection.create(sel.map(at)) });
  }
  wordAt(p: Pos): { from: Pos; to: Pos } | null { const w = this.view()?.state.wordAt(this.posToOffset(p)); return w ? { from: this.offsetToPos(w.from), to: this.offsetToPos(w.to) } : null; }
  processLines(read: Any, write: Any, skip = true): void {
    const got: [number, string, Any][] = [];
    for (let i = 0; i < this.lineCount(); i++) { const s = this.getLine(i); if (skip && !s.trim()) continue; got.push([i, s, read(i, s)]); }
    const changes = got.map(([i, s, v]) => write(i, s, v)).filter(Boolean);
    if (changes.length) this.transaction({ changes });
  }
  /** Where the cursor is on the screen. */
  coordsAtPos(p: Pos): Any { return this.view()?.coordsAtPos(this.posToOffset(p)); }
  posAtMouse(e: MouseEvent): Pos { const o = this.view()?.posAtCoords({ x: e.clientX, y: e.clientY }); return this.offsetToPos(o ?? 0); }
  getClickableTokenAt(): null { return null; }
}

// What editor extensions ask the state for.
export const editorInfoField = StateField.define<Any>({ create: () => null, update: (v) => v });
export const editorEditorField = StateField.define<Any>({ create: () => null, update: (v) => v });
export const editorLivePreviewField = StateField.define<boolean>({ create: () => true, update: (v) => v });
export const livePreviewState = ViewPlugin.define(() => ({ mousedown: false }));
export const infoFor = (info: Any, live: boolean): Extension => [
  editorInfoField.init(() => info), editorEditorField.init(() => null), editorLivePreviewField.init(() => live), livePreviewState,
];
