// Live preview for the Markdown editor: every line reads like the reader
// (no #, **, [[ ]] or list dashes, headings at their reading size) except the
// lines the cursor or selection is on, which show their raw Markdown for
// editing. With the editor not focused, the whole note reads as rendered.
import { syntaxTree } from "@codemirror/language";
import { RangeSetBuilder, type EditorState, type Range } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from "@codemirror/view";
import { blobUrl, resolveAttachment } from "../lib/attachments";

/** Lines (numbers) that show raw Markdown: those the selection touches, while the editor has focus. */
function activeLines(view: EditorView): Set<number> {
  const out = new Set<number>();
  if (!view.hasFocus) return out;
  const doc = view.state.doc;
  for (const r of view.state.selection.ranges) {
    const a = doc.lineAt(r.from).number, b = doc.lineAt(r.to).number;
    for (let n = a; n <= b; n++) out.add(n);
  }
  return out;
}

class BulletWidget extends WidgetType {
  constructor(readonly ordered: string | null) { super(); }
  eq(o: BulletWidget) { return o.ordered === this.ordered; }
  toDOM() {
    const s = document.createElement("span");
    s.className = this.ordered ? "cm-lp-num" : "cm-lp-bullet";
    if (this.ordered) s.textContent = this.ordered;
    return s;
  }
}

class CheckWidget extends WidgetType {
  constructor(readonly checked: boolean, readonly pos: number) { super(); }
  eq(o: CheckWidget) { return o.checked === this.checked && o.pos === this.pos; }
  toDOM(view: EditorView) {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.className = "cm-lp-check";
    box.checked = this.checked;
    box.addEventListener("mousedown", (e) => e.preventDefault());
    box.addEventListener("click", (e) => {
      e.preventDefault();
      view.dispatch({ changes: { from: this.pos + 1, to: this.pos + 2, insert: this.checked ? " " : "x" } });
    });
    return box;
  }
  ignoreEvent() { return true; }
}

class RuleWidget extends WidgetType {
  eq() { return true; }
  toDOM() { const s = document.createElement("span"); s.className = "cm-lp-hr"; return s; }
}

class FenceWidget extends WidgetType {
  constructor(readonly lang: string) { super(); }
  eq(o: FenceWidget) { return o.lang === this.lang; }
  toDOM() { const s = document.createElement("span"); s.className = "cm-lp-fence"; s.textContent = this.lang; return s; }
}

class ImageWidget extends WidgetType {
  constructor(readonly src: string, readonly vaultPath: string | null) { super(); }
  eq(o: ImageWidget) { return o.src === this.src; }
  toDOM() {
    const img = document.createElement("img");
    img.className = "cm-lp-img";
    img.alt = "";
    img.loading = "lazy";
    if (this.vaultPath) void blobUrl(this.vaultPath).then((u) => { img.src = u; }).catch(() => undefined);
    else img.src = this.src;
    return img;
  }
}

const hide = Decoration.replace({});
const mark = (cls: string) => Decoration.mark({ class: cls });
const line = (cls: string) => Decoration.line({ class: cls });
const IMG = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i;

/** Wikilinks, embeds and ==highlights==, which the Markdown grammar does not know. */
function inlineExtras(text: string, from: number, raw: boolean, out: Range<Decoration>[]) {
  for (const m of text.matchAll(/(!?)\[\[([^\]\n|]+)(?:\|([^\]\n]+))?\]\]/g)) {
    const start = from + m.index!;
    const end = start + m[0].length;
    const target = m[2];
    if (m[1] && IMG.test(target.split("#")[0])) {
      if (raw) { out.push(mark("cm-lp-link").range(start, end)); continue; }
      const path = resolveAttachment(target);
      out.push(Decoration.replace({ widget: new ImageWidget(target, path) }).range(start, end));
      continue;
    }
    const linkMark = Decoration.mark({ class: "cm-lp-link", attributes: { "data-target": target } });
    if (raw) { out.push(linkMark.range(start, end)); continue; }
    // An alias shows instead of the target; otherwise the note's name without its folders.
    const shown = m[3] ? start + m[1].length + 2 + target.length + 1 : start + m[1].length + 2 + (target.split("#")[0].lastIndexOf("/") + 1);
    out.push(hide.range(start, shown));
    out.push(linkMark.range(shown, end - 2));
    out.push(hide.range(end - 2, end));
  }
  if (raw) return;
  for (const m of text.matchAll(/==([^=\n]+)==/g)) {
    const start = from + m.index!;
    out.push(hide.range(start, start + 2));
    out.push(mark("cm-lp-mark").range(start + 2, start + m[0].length - 2));
    out.push(hide.range(start + m[0].length - 2, start + m[0].length));
  }
}

function build(view: EditorView, render: boolean): DecorationSet {
  const state: EditorState = view.state;
  const doc = state.doc;
  const active = activeLines(view);
  const out: Range<Decoration>[] = [];
  const lineRaw = (n: number) => !render || active.has(n);
  const isRaw = (pos: number) => lineRaw(doc.lineAt(pos).number);
  const tree = syntaxTree(state);

  for (const { from, to } of view.visibleRanges) {
    tree.iterate({
      from, to,
      enter: (node) => {
        const name = node.name;
        const raw = isRaw(node.from);
        const h = /^ATXHeading(\d)$/.exec(name);
        if (h) {
          out.push(line(`cm-lp-h cm-lp-h${h[1]}`).range(doc.lineAt(node.from).from));
          return;
        }
        switch (name) {
          case "HeaderMark": {
            if (raw) return;
            // The # marks and the space after them.
            const next = doc.sliceString(node.to, node.to + 1);
            out.push(hide.range(node.from, node.to + (next === " " ? 1 : 0)));
            return;
          }
          case "EmphasisMark": case "StrikethroughMark":
            if (!raw) out.push(hide.range(node.from, node.to));
            return;
          case "CodeMark": {
            const parent = node.node.parent?.name;
            if (parent === "InlineCode") { if (!raw) out.push(hide.range(node.from, node.to)); return; }
            if (parent === "FencedCode") {
              const l = doc.lineAt(node.from);
              if (raw) return;
              const info = node.node.nextSibling?.name === "CodeInfo" ? doc.sliceString(node.node.nextSibling.from, node.node.nextSibling.to) : "";
              // The opening fence shows the language; the closing one shows nothing.
              if (l.from === node.from && l.to > l.from) out.push(Decoration.replace({ widget: new FenceWidget(info) }).range(l.from, l.to));
            }
            return;
          }
          case "CodeInfo": return;
          case "InlineCode": out.push(mark("cm-lp-code").range(node.from, node.to)); return;
          case "FencedCode": {
            for (let p = node.from; p <= node.to;) {
              const l = doc.lineAt(p);
              out.push(line("cm-lp-codeblock").range(l.from));
              p = l.to + 1;
            }
            return;
          }
          case "Blockquote": {
            for (let p = node.from; p <= node.to;) {
              const l = doc.lineAt(p);
              out.push(line("cm-lp-quote").range(l.from));
              p = l.to + 1;
            }
            return;
          }
          case "QuoteMark": {
            if (raw) return;
            const next = doc.sliceString(node.to, node.to + 1);
            out.push(hide.range(node.from, node.to + (next === " " ? 1 : 0)));
            return;
          }
          case "ListMark": {
            if (raw) return;
            const text = doc.sliceString(node.from, node.to);
            const item = node.node.parent;
            const task = item?.getChild("Task");
            if (task) {
              // "- [ ] ": the checkbox replaces the dash; the marker turns into the box.
              out.push(hide.range(node.from, Math.min(node.to + 1, task.from)));
              return;
            }
            const next = doc.sliceString(node.to, node.to + 1);
            out.push(Decoration.replace({ widget: new BulletWidget(/^\d/.test(text) ? text : null) }).range(node.from, node.to + (next === " " ? 1 : 0)));
            return;
          }
          case "TaskMarker": {
            const checked = /x/i.test(doc.sliceString(node.from, node.to));
            if (checked) out.push(line("cm-lp-done").range(doc.lineAt(node.from).from));
            if (raw) return;
            const next = doc.sliceString(node.to, node.to + 1);
            out.push(Decoration.replace({ widget: new CheckWidget(checked, node.from) }).range(node.from, node.to + (next === " " ? 1 : 0)));
            return;
          }
          case "HorizontalRule":
            if (!raw) out.push(Decoration.replace({ widget: new RuleWidget() }).range(node.from, node.to));
            return;
          case "Link": {
            // The inside of a [[wikilink]] is handled with the wikilinks.
            if (doc.sliceString(node.from - 1, node.from) === "[" || doc.sliceString(node.from, node.from + 2) === "[[") return false;
            // [text](url): only the text shows, as a link.
            if (raw) { out.push(mark("cm-lp-url").range(node.from, node.to)); return; }
            const marks = node.node.getChildren("LinkMark");
            if (marks.length >= 2) {
              const url = node.node.getChild("URL");
              out.push(hide.range(marks[0].from, marks[0].to));
              out.push(Decoration.mark({ class: "cm-lp-url", attributes: url ? { "data-href": doc.sliceString(url.from, url.to) } : {} }).range(marks[0].to, marks[1].from));
              out.push(hide.range(marks[1].from, node.to));
            }
            return false;
          }
          case "Image": {
            if (raw) return false;
            const url = node.node.getChild("URL");
            if (!url) return false;
            const src = doc.sliceString(url.from, url.to);
            const path = /^[a-z]+:/i.test(src) ? null : resolveAttachment(decodeURI(src));
            out.push(Decoration.replace({ widget: new ImageWidget(src, path) }).range(node.from, node.to));
            return false;
          }
          case "Paragraph": case "SetextHeading1": case "SetextHeading2": case "TableCell": {
            break;
          }
        }
        return;
      },
    });
    // Wikilinks and highlights, line by line.
    for (let p = from; p <= to;) {
      const l = doc.lineAt(p);
      inlineExtras(l.text, l.from, lineRaw(l.number), out);
      p = l.to + 1;
    }
  }
  // Ranges must be sorted, and line decorations come before marks at the same spot.
  out.sort((a, b) => a.from - b.from || (a.value.startSide - b.value.startSide));
  const b = new RangeSetBuilder<Decoration>();
  let lastLine = -1;
  let hiddenTo = -1;
  for (const r of out) {
    const isLine = r.from === r.to && (r.value.spec as { class?: string }).class !== undefined && !(r.value.spec as { widget?: unknown }).widget;
    if (isLine) {
      // One line decoration of each kind per line is enough.
      if (r.from === lastLine && (r.value.spec as { class: string }).class.startsWith("cm-lp-h")) continue;
      lastLine = r.from;
    } else if (r.from < hiddenTo) continue; // overlapping replacements
    if ((r.value.spec as { widget?: unknown }).widget || (r.value as unknown as { point?: boolean }).point) hiddenTo = Math.max(hiddenTo, r.to);
    try { b.add(r.from, r.to, r.value); } catch { /* out of order: skip */ }
  }
  return b.finish();
}

const makePlugin = (render: boolean) => ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = build(view, render); }
  update(u: ViewUpdate) {
    if (u.docChanged || u.viewportChanged || (render && (u.selectionSet || u.focusChanged)) || syntaxTree(u.startState) !== syntaxTree(u.state)) this.decorations = build(u.view, render);
  }
}, { decorations: (v) => v.decorations });
const rendered = makePlugin(true);
/** Source mode: raw Markdown everywhere, with headings at their size and styled blocks. */
export const sourceLines = makePlugin(false);

/** The live preview: rendered lines, raw Markdown on the lines being edited. `open` follows a [[link]]. */
export function livePreview(open: (target: string) => void, openUrl: (url: string) => void) {
  return [
    rendered,
    EditorView.domEventHandlers({
      mousedown: (e) => {
        const el = (e.target as HTMLElement).closest<HTMLElement>(".cm-lp-link[data-target], .cm-lp-url[data-href]");
        // Ctrl/Cmd-click always follows; a plain click follows on a rendered line.
        if (!el || e.button !== 0 || el.closest(".cm-activeLine") && !(e.ctrlKey || e.metaKey)) return false;
        e.preventDefault();
        if (el.dataset.target) open(el.dataset.target);
        else if (el.dataset.href) openUrl(el.dataset.href);
        return true;
      },
    }),
  ];
}
