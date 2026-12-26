// Live preview for the Markdown editor: every line reads like the reader
// (no #, **, [[ ]] or list dashes, headings at their reading size) except the
// lines the cursor or selection is on, which show their raw Markdown for
// editing. With the editor not focused, the whole note reads as rendered.
import { syntaxTree } from "@codemirror/language";
import { Facet, RangeSetBuilder, StateField, type EditorState, type Range, type Text } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from "@codemirror/view";
import { blobUrl, resolveAttachment } from "../lib/attachments";
import { liveTables } from "./liveTable";
import { applyImgSpec, parseImgSpec, rewriteImage, type ImgSpec } from "../lib/images";
import { setZoomImage } from "../state/ui";
import { openMenu } from "./ContextMenu";
import { footnoteDefs, renderMarkdown, stripCode } from "../lib/markdown";
import { blockIdOf } from "../lib/noteParts";
import { pref } from "../state/prefs";
import { t } from "../i18n";
import { showFootnote } from "./footnotePop";
import { imageMenuItems } from "./imageMenu";
import { renderFragment } from "./Reader";
import { isEmbedUrl } from "../lib/mediaEmbeds";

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

/** The note being edited, for links and embeds that start at its folder. */
const notePath = Facet.define<string, string>({ combine: (v) => v[0] ?? "" });

/** Something shown the way the reading view shows it: a note, a player, a PDF, a canvas, a web page, search results. */
class EmbedWidget extends WidgetType {
  constructor(readonly md: string, readonly path: string) { super(); }
  eq(o: EmbedWidget) { return o.md === this.md && o.path === this.path; }
  toDOM(view: EditorView) {
    const box = document.createElement("div");
    box.className = "cm-lp-embed markdown-body";
    box.contentEditable = "false";
    const body = document.createElement("div");
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "btn xs cm-lp-embed-edit";
    edit.textContent = t("table-edit-text");
    edit.addEventListener("mousedown", (e) => e.preventDefault());
    edit.addEventListener("click", (e) => { e.stopPropagation(); view.dispatch({ selection: { anchor: view.posAtDOM(box) } }); view.focus(); });
    box.append(body, edit);
    embedStops.set(box, renderFragment(body, this.md, this.path));
    return box;
  }
  destroy(dom: HTMLElement) { embedStops.get(dom)?.(); embedStops.delete(dom); }
  ignoreEvent() { return true; }
}
const embedStops = new WeakMap<HTMLElement, () => void>();

import {practiceButton} from "./practiceButton"
import {videoBody} from "../core/videoStudy"
import {activePath} from "../state/vault"
class FenceWidget extends WidgetType {
  constructor(readonly lang: string,readonly body="",readonly offset=0) { super(); }
  eq(o: FenceWidget) { return o.lang === this.lang && o.body===this.body && o.offset===this.offset; }
  toDOM() { const s = document.createElement("span"); s.className = "cm-lp-fence"; s.textContent = this.lang; const v=videoBody(this.body,activePath()||"",this.offset);if(v)s.append(practiceButton(v)); return s; }
}

/** An image with its size and alignment from the note (`![[pic|center|300]]`); its menu writes them back. */
class ImageWidget extends WidgetType {
  constructor(readonly src: string, readonly vaultPath: string | null, readonly raw: string, readonly target: string, readonly spec: ImgSpec) { super(); }
  eq(o: ImageWidget) { return o.raw === this.raw && o.vaultPath === this.vaultPath; }
  toDOM(view: EditorView) {
    const box = document.createElement("span");
    box.className = "cm-lp-imgbox";
    const img = document.createElement("img");
    img.className = "cm-lp-img";
    img.alt = this.spec.text.join(" ");
    img.loading = "lazy";
    if (/#(.*&)?invert\b/i.test(this.target)) img.classList.add("img-invert");
    if (this.vaultPath) void blobUrl(this.vaultPath).then((u) => { img.src = u; }).catch(() => undefined);
    else img.src = this.src;
    box.append(img);
    applyImgSpec(img, box, this.spec);
    if (this.spec.align || this.spec.width?.endsWith("%")) box.classList.add("block");
    if (this.spec.width) img.classList.add("sized");
    img.addEventListener("contextmenu", (e) => {
      const change = (fn: (s: ImgSpec) => ImgSpec) => {
        const pos = view.posAtDOM(box);
        if (view.state.doc.sliceString(pos, pos + this.raw.length) !== this.raw) return;
        view.dispatch({ changes: { from: pos, to: pos + this.raw.length, insert: rewriteImage(this.raw, this.target, fn) } });
      };
      openMenu(e, imageMenuItems(this.spec, change, () => setZoomImage({ src: img.src, alt: img.alt })));
    });
    return box;
  }
}

/** Footnote numbers and texts of a note, worked out once per version of the text. */
interface FnInfo { defs: Map<string, string>; num: Map<string, number>; inline: Map<number, number> }
const fnCache = new WeakMap<Text, FnInfo>();
function footnotes(doc: Text): FnInfo {
  let info = fnCache.get(doc);
  if (info) return info;
  const src = doc.toString();
  const defs = footnoteDefs(src);
  const num = new Map<string, number>(), inline = new Map<number, number>();
  if (defs.size || src.includes("^[")) {
    const code = stripCode(src);
    for (const m of code.matchAll(/\[\^([^\]\s]+)\](?!:)|\^\[([^\]\n]+)\]/g)) {
      if (m[1] !== undefined) { if (defs.has(m[1]) && !num.has(m[1])) num.set(m[1], num.size + inline.size + 1); }
      else inline.set(m.index!, num.size + inline.size + 1);
    }
  }
  info = { defs, num, inline };
  fnCache.set(doc, info);
  return info;
}

/** A footnote reference drawn as its number; a click or tap opens the note (or goes to it). */
class FootnoteWidget extends WidgetType {
  constructor(readonly n: number, readonly id: string, readonly text: string) { super(); }
  eq(o: FootnoteWidget) { return o.n === this.n && o.text === this.text; }
  toDOM(view: EditorView) {
    const sup = document.createElement("sup");
    sup.className = "cm-lp-fn";
    const a = document.createElement("button");
    a.type = "button";
    a.textContent = String(this.n);
    a.id = `cm-fnref-${this.n}`;
    a.setAttribute("aria-label", t("footnote-label", { n: String(this.n) }));
    const goToDef = () => {
      if (this.id.startsWith("^")) return;
      const at = view.state.doc.toString().search(new RegExp(`^\\[\\^${this.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\]:`, "m"));
      if (at < 0) return;
      view.dispatch({ selection: { anchor: at }, scrollIntoView: true });
      view.focus();
    };
    a.addEventListener("mousedown", (e) => e.preventDefault());
    a.addEventListener("click", (e) => {
      e.preventDefault();
      const mode = pref("footnoteMode");
      if (mode === "end" && !this.id.startsWith("^")) { goToDef(); return; }
      showFootnote(a, renderMarkdown(this.text), t("footnote-label", { n: String(this.n) }),
        mode === "both" && !this.id.startsWith("^") ? { text: t("footnote-show-all"), run: goToDef } : undefined);
    });
    sup.append(a);
    return sup;
  }
  ignoreEvent() { return true; }
}

class FootnoteLabelWidget extends WidgetType {
  constructor(readonly label: string) { super(); }
  eq(o: FootnoteLabelWidget) { return o.label === this.label; }
  toDOM() { const s = document.createElement("span"); s.className = "cm-lp-fndef"; s.textContent = this.label; return s; }
}

/** The start of a callout's first line ("> [!todo] "): its icon, and its type's name when it has no title of its own. */
class CalloutHeadWidget extends WidgetType {
  constructor(readonly type: string, readonly name: string) { super(); }
  eq(o: CalloutHeadWidget) { return o.type === this.type && o.name === this.name; }
  toDOM() {
    const s = document.createElement("span");
    s.className = "cm-callout-head";
    s.dataset.callout = this.type;
    const icon = document.createElement("span");
    icon.className = "cm-callout-icon";
    icon.dataset.callout = this.type;
    s.append(icon);
    if (this.name) { const n = document.createElement("span"); n.className = "cm-callout-name"; n.textContent = this.name; s.append(n); }
    return s;
  }
}
const CALLOUT_TYPES = ["note", "abstract", "info", "todo", "tip", "important", "success", "question", "warning", "failure", "danger", "bug", "example", "quote"];
const CALLOUT_ALIAS: Record<string, string> = {
  summary: "abstract", tldr: "abstract", hint: "tip", check: "success", done: "success", help: "question", faq: "question",
  caution: "warning", attention: "warning", fail: "failure", missing: "failure", error: "danger", cite: "quote",
};
export const calloutType = (raw: string) => { const r = raw.toLowerCase(); return CALLOUT_TYPES.includes(r) ? r : CALLOUT_ALIAS[r] ?? "note"; };
/** "> [!type]+ Title": the marker's length (through the space after it), type and title. */
export const CALLOUT_HEAD = /^>\s?\[!([\w-]+)\]([+-]?)\s?(.*)$/;

const hide = Decoration.replace({});
const mark = (cls: string) => Decoration.mark({ class: cls });
const line = (cls: string) => Decoration.line({ class: cls });
const autoDirection = Decoration.line({ attributes: { dir: "auto" } });
const IMG = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i;

/** Wikilinks, embeds and ==highlights==, which the Markdown grammar does not know. */
function inlineExtras(text: string, from: number, raw: boolean, out: Range<Decoration>[], fn: FnInfo, note: string) {
  const frame = raw ? null : /^\s*<iframe\b[^\n]*<\/iframe>\s*$/i.exec(text);
  if (frame) { out.push(Decoration.replace({ widget: new EmbedWidget(text.trim(), note) }).range(from, from + text.length)); return; }
  for (const m of text.matchAll(/(!?)\[\[([^\]\n|]+)(?:\|([^\]\n]+))?\]\]/g)) {
    const start = from + m.index!;
    const end = start + m[0].length;
    const target = m[2];
    if (m[1] && IMG.test(target.split("#")[0])) {
      if (raw) { out.push(mark("cm-lp-link").range(start, end)); continue; }
      const path = resolveAttachment(target, note);
      out.push(Decoration.replace({ widget: new ImageWidget(target, path, m[0], target, parseImgSpec(m[3] ?? "")) }).range(start, end));
      continue;
    }
    if (m[1] && !raw) { out.push(Decoration.replace({ widget: new EmbedWidget(m[0], note) }).range(start, end)); continue; }
    const linkMark = Decoration.mark({ class: "cm-lp-link", attributes: { "data-target": target } });
    if (raw) { out.push(linkMark.range(start, end)); continue; }
    // An alias shows instead of the target; otherwise the note's name without its folders.
    const shown = m[3] ? start + m[1].length + 2 + target.length + 1 : start + m[1].length + 2 + (target.split("#")[0].lastIndexOf("/") + 1);
    out.push(hide.range(start, shown));
    out.push(linkMark.range(shown, end - 2));
    out.push(hide.range(end - 2, end));
  }
  // Comments and block ids do not show in the reading view; here they are faint.
  for (const m of text.matchAll(/%%(?:(?!%%).)*%%/g)) out.push(mark("cm-lp-quiet").range(from + m.index!, from + m.index! + m[0].length));
  const id = blockIdOf(text);
  if (id) out.push(mark("cm-lp-quiet").range(from + id[0].length, from + text.trimEnd().length));
  // <mark style="background: ...">text</mark>: coloured highlights.
  for (const m of text.matchAll(/<mark style="background(?:-color)?:\s*([^";<>]+);?">([^<\n]+)<\/mark>/g)) {
    const start = from + m.index!;
    const open = m[0].indexOf(">") + 1;
    const end = start + m[0].length;
    const color = m[1].trim();
    const colored = Decoration.mark({ class: "cm-lp-mark", attributes: { style: `background-color: ${color}` } });
    if (raw) { out.push(colored.range(start + open, end - 7)); continue; }
    out.push(hide.range(start, start + open));
    out.push(colored.range(start + open, end - 7));
    out.push(hide.range(end - 7, end));
  }
  if (raw) return;
  // Footnotes: `[^id]` and `^[text]` show as their number; a `[^id]:` line starts with it.
  if (fn.defs.size || fn.inline.size) {
    const def = /^\[\^([^\]\s]+)\]:[ \t]?/.exec(text);
    if (def && fn.defs.has(def[1])) out.push(Decoration.replace({ widget: new FootnoteLabelWidget(`${fn.num.get(def[1]) ?? def[1]}.`) }).range(from, from + def[0].length));
    for (const m of text.matchAll(/\[\^([^\]\s]+)\](?!:)|\^\[([^\]\n]+)\]/g)) {
      const start = from + m.index!;
      const n = m[1] !== undefined ? fn.num.get(m[1]) : fn.inline.get(start);
      if (!n) continue;
      const widget = m[1] !== undefined ? new FootnoteWidget(n, m[1], fn.defs.get(m[1]) ?? "") : new FootnoteWidget(n, `^${n}`, m[2]);
      out.push(Decoration.replace({ widget }).range(start, start + m[0].length));
    }
  }
  for (const m of text.matchAll(/==([^=\n]+)==/g)) {
    const start = from + m.index!;
    out.push(hide.range(start, start + 2));
    out.push(mark("cm-lp-mark").range(start + 2, start + m[0].length - 2));
    out.push(hide.range(start + m[0].length - 2, start + m[0].length));
  }
}

/** Where the YAML front matter ends (after its closing line), 0 without one. */
export function frontMatterEnd(doc: EditorState["doc"]): number {
  if (doc.lines < 2 || !/^---\s*$/.test(doc.line(1).text)) return 0;
  for (let n = 2; n <= Math.min(doc.lines, 500); n++) {
    if (/^(---|\.\.\.)\s*$/.test(doc.line(n).text)) return doc.line(n).to;
  }
  return 0;
}

function build(view: EditorView, render: boolean): DecorationSet {
  const state: EditorState = view.state;
  const doc = state.doc;
  const active = activeLines(view);
  const out: Range<Decoration>[] = [];
  const lineRaw = (n: number) => !render || active.has(n);
  const isRaw = (pos: number) => lineRaw(doc.lineAt(pos).number);
  const tree = syntaxTree(state);
  const calloutHeads = new Set<number>();
  const fnInfo = footnotes(doc);
  // YAML front matter is plain text: `[Yes]` there is a list, not a link.
  const fmEnd = frontMatterEnd(doc);
  for (let n = 1; fmEnd > 0 && n <= doc.lines && doc.line(n).from < fmEnd; n++) out.push(line("cm-lp-fm").range(doc.line(n).from));

  for (const { from, to } of view.visibleRanges) {
    tree.iterate({
      from, to,
      enter: (node) => {
        if (node.from < fmEnd) return node.to <= fmEnd ? false : undefined;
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
              if (l.from === node.from && l.to > l.from) out.push(Decoration.replace({ widget: new FenceWidget(info,info.trim()==="vid"?doc.sliceString(l.to,node.node.parent!.to):"",l.from) }).range(l.from, l.to));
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
            const first = doc.lineAt(node.from);
            const head = CALLOUT_HEAD.exec(first.text);
            if (head && !calloutHeads.has(first.from)) {
              const type = calloutType(head[1]);
              const last = doc.lineAt(node.to).number;
              for (let n = first.number; n <= last; n++) {
                const l = doc.line(n);
                out.push(line(`cm-lp-callout callout-${type}${n === first.number ? " cm-lp-callout-head" : ""}${n === last ? " cm-lp-callout-end" : ""}`).range(l.from));
              }
              calloutHeads.add(first.from);
              if (!lineRaw(first.number)) {
                const markEnd = first.from + first.text.length - head[3].length;
                const name = head[3].trim() ? "" : head[1].charAt(0).toUpperCase() + head[1].slice(1);
                out.push(Decoration.replace({ widget: new CalloutHeadWidget(type, name) }).range(first.from, markEnd));
              }
              return;
            }
            for (let p = node.from; p <= node.to;) {
              const l = doc.lineAt(p);
              out.push(line("cm-lp-quote").range(l.from));
              p = l.to + 1;
            }
            return;
          }
          case "QuoteMark": {
            if (raw) return;
            // The first line of a callout is drawn by its head widget.
            if (calloutHeads.has(doc.lineAt(node.from).from)) return;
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
            // A footnote reference `[^1]` reads as a link when its note exists; it is drawn with the footnotes.
            if (doc.sliceString(node.from, node.from + 2) === "[^") return false;
            // [text](url): only the text shows, as a link.
            if (raw) { out.push(mark("cm-lp-url").range(node.from, node.to)); return; }
            const marks = node.node.getChildren("LinkMark");
            if (marks.length >= 2) {
              const url = node.node.getChild("URL");
              out.push(hide.range(marks[0].from, marks[0].to));
              out.push(Decoration.mark({ class: "cm-lp-url", attributes: url ? { "data-href": doc.sliceString(url.from, url.to).replace(/^<|>$/g, "") } : {} }).range(marks[0].to, marks[1].from));
              out.push(hide.range(marks[1].from, node.to));
            }
            return false;
          }
          case "Image": {
            if (raw) return false;
            const url = node.node.getChild("URL");
            if (!url) return false;
            const src = doc.sliceString(url.from, url.to);
            const whole = doc.sliceString(node.from, node.to);
            if (isEmbedUrl(src)) { out.push(Decoration.replace({ widget: new EmbedWidget(whole, state.facet(notePath)) }).range(node.from, node.to)); return false; }
            let decoded = src;
            try { decoded = decodeURI(src); } catch { /* keep as written */ }
            const path = /^[a-z]+:/i.test(src) ? null : resolveAttachment(decoded, state.facet(notePath));
            const alt = /^!\[([^\]\n]*)\]/.exec(whole)?.[1] ?? "";
            out.push(Decoration.replace({ widget: new ImageWidget(src, path, whole, src, parseImgSpec(alt)) }).range(node.from, node.to));
            return false;
          }
          case "Paragraph": case "SetextHeading1": case "SetextHeading2": case "TableCell": {
            break;
          }
        }
        return;
      },
    });
    // Each line uses its own first strong character for direction in both editor modes.
    for (let p = from; p <= to;) {
      const l = doc.lineAt(p);
      out.push(autoDirection.range(l.from));
      if (l.from < fmEnd) { p = l.to + 1; continue; }
      inlineExtras(l.text, l.from, lineRaw(l.number), out, fnInfo, state.facet(notePath));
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
    } else if (r.value !== autoDirection && r.from < hiddenTo) continue; // overlapping replacements
    if ((r.value.spec as { widget?: unknown }).widget || (r.value as unknown as { point?: boolean }).point) hiddenTo = Math.max(hiddenTo, r.to);
    try { b.add(r.from, r.to, r.value); } catch { /* out of order: skip */ }
  }
  return b.finish();
}

/** ```query blocks show what they find while the cursor is elsewhere; they cover whole lines, so they live in a field. */
function queryBlocks(state: EditorState): DecorationSet {
  const out: Range<Decoration>[] = [];
  const doc = state.doc;
  syntaxTree(state).iterate({
    enter: (node) => {
      if (node.name !== "FencedCode") return;
      const first = doc.lineAt(node.from), last = doc.lineAt(node.to);
      if (!/^(```|~~~)\s*query\s*$/i.test(first.text) || last.number === first.number) return false;
      if (state.selection.ranges.some((r) => r.from <= last.to && r.to >= first.from)) return false;
      out.push(Decoration.replace({ widget: new EmbedWidget(doc.sliceString(first.from, last.to), state.facet(notePath)), block: true }).range(first.from, last.to));
      return false;
    },
  });
  return Decoration.set(out, true);
}
const liveQueries = StateField.define<DecorationSet>({
  create: queryBlocks,
  update: (v, tr) => (tr.docChanged || tr.selection || syntaxTree(tr.startState) !== syntaxTree(tr.state) ? queryBlocks(tr.state) : v),
  provide: (f) => EditorView.decorations.from(f),
});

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
export function livePreview(path: string, open: (target: string) => void, openUrl: (url: string) => void) {
  return [
    notePath.of(path),
    rendered,
    liveTables,
    liveQueries,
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
