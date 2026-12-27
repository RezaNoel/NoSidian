// CodeMirror 6 Markdown editor. One instance per open note; mixed RTL/LTR
// lines get their own direction, and the theme follows the app tokens.
import { createEffect, createRoot, onCleanup, onMount } from "solid-js";
import { peoplePaths } from "../state/people";
import { Compartment, EditorSelection, EditorState, Prec, type Extension } from "@codemirror/state";
import { autocompletion, closeBrackets, closeBracketsKeymap, type Completion, type CompletionContext } from "@codemirror/autocomplete";
import { codeFolding, foldKeymap, indentUnit } from "@codemirror/language";
import { foldMarks } from "./headingFolds";
import { EditorView, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, placeholder } from "@codemirror/view";
import { addCursorAbove, addCursorBelow, defaultKeymap, history, historyKeymap, indentLess, indentMore, indentWithTab, redo, undo } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting, syntaxTree } from "@codemirror/language";
import { findNext, findPrevious, getSearchQuery, highlightSelectionMatches, openSearchPanel, closeSearchPanel, replaceAll, replaceNext, search, searchKeymap, SearchQuery, setSearchQuery } from "@codemirror/search";
import { findAll, type FindQuery } from "../lib/findText";
import type { Finder } from "./FindBar";
import { folding, foldEverything, foldLevel, indentGuides, manyCursors, toggleFoldHere, unfoldEverything } from "./editorKit";
import { htmlToMarkdown } from "../lib/htmlToMarkdown";
import { pluginEditor } from "../obsidian/hooks";
import { openEditorMenu, pastePlain } from "./editorMenu";
import { ownSpellcheck, ownSpelling } from "./spellcheck";
import { tagHighlighter, tags as tg } from "@lezer/highlight";
import { t, type MessageKey } from "../i18n";
import { noteTitle } from "../lib/markdown";
import { contents, setContent, indexRev } from "../state/vault";
import { backend } from "../backend";
import { formatTime, writeDate } from "../core/templates";
import { dailyNameContext } from "../state/daily";
import { createResource } from "solid-js";
import { focusedPane } from "../state/panes";
import { pref, setPref } from "../state/prefs";
import { toast } from "../state/ui";
import { bindTableTarget, openTableDialog } from "./TableDialog";
import { embedDroppedFiles, hasOsFiles } from "../state/dropFiles";
import { foldClosedCallouts, livePreview, sourceLines } from "./livePreview";
import { rewriteImage, type ImgAlign } from "../lib/images";
import { followHref, followLink } from "./Reader";
import { hrefTarget } from "../lib/markdown";
import { openWebLink } from "../state/webViewer";
import { fileKind } from "../lib/attachments";
import { openAppLink } from "../state/appLinks";
import { linkSource } from "./linkComplete";
import { cssClassesOf } from "../lib/vaultEdit";
import { linkTo } from "../state/linkText";

export const highlight = HighlightStyle.define([
  // Heading size, face and colour come from the line classes (livePreview.ts) and the type style.
  { tag: [tg.heading1, tg.heading2, tg.heading3, tg.heading4, tg.heading5, tg.heading6], fontWeight: "inherit", color: "inherit" },
  { tag: tg.strong, fontWeight: "700" },
  { tag: tg.emphasis, fontStyle: "italic" },
  { tag: tg.strikethrough, textDecoration: "line-through" },
  { tag: [tg.link, tg.url], color: "var(--accent)" },
  { tag: tg.monospace, fontFamily: "var(--font-mono)", color: "var(--code-fg)" },
  { tag: [tg.processingInstruction, tg.meta, tg.punctuation, tg.contentSeparator], color: "var(--text-muted)" },
  { tag: tg.quote, color: "var(--text-secondary)" },
]);

/** Obsidian's names for styled text, for its themes and snippets. */
const obsidianNames = tagHighlighter([
  { tag: tg.strong, class: "cm-strong" }, { tag: tg.emphasis, class: "cm-em" }, { tag: tg.strikethrough, class: "cm-strikethrough" }, { tag: tg.processingInstruction, class: "cm-formatting" }, { tag: tg.quote, class: "cm-quote" },
  { tag: tg.heading1, class: "cm-header cm-header-1" }, { tag: tg.heading2, class: "cm-header cm-header-2" }, { tag: tg.heading3, class: "cm-header cm-header-3" }, { tag: tg.heading4, class: "cm-header cm-header-4" }, { tag: tg.heading5, class: "cm-header cm-header-5" }, { tag: tg.heading6, class: "cm-header cm-header-6" },
]);

export const editorTheme = EditorView.theme({
  "&": { height: "100%", backgroundColor: "transparent", color: "var(--text-primary)", fontSize: "calc(var(--editor-font-size) * var(--note-scale, 1))" },
  // The pane around the editor scrolls (so the properties above the text scroll with it).
  ".cm-scroller": { fontFamily: "var(--font-editor)", lineHeight: "var(--editor-line-height)", overflow: "visible" },
  ".cm-content": { maxWidth: "var(--editor-max-width)", margin: "0 auto", padding: "28px 28px 40vh", caretColor: "var(--accent)" },
  ".cm-line": { padding: "0", textAlign: "start" },
  ".cm-cursor": { borderInlineStartColor: "var(--accent)", borderInlineStartWidth: "2px" },
  ".cm-activeLine": { backgroundColor: "var(--active-line)" },
  "&:not(.cm-focused) .cm-activeLine": { backgroundColor: "transparent" },
  ".cm-selectionBackground": { backgroundColor: "color-mix(in srgb, var(--accent) 22%, transparent) !important" },
  "&.cm-focused .cm-selectionBackground": { backgroundColor: "var(--selection) !important" },
  // Drawn over the lines, so code blocks, callouts and the active line never hide it.
  ".cm-selectionLayer": { zIndex: "1 !important", pointerEvents: "none" },
  ".cm-searchMatch": { backgroundColor: "var(--accent-soft)", outline: "1px solid var(--accent-border)" },
  ".cm-panels": { backgroundColor: "var(--bg-modal)", color: "var(--text-primary)", borderColor: "var(--border)" },
  ".cm-placeholder": { color: "var(--text-muted)" },
  ".cm-gutters": { backgroundColor: "transparent", border: "none", color: "var(--text-muted)", paddingBlockStart: "28px" },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--text-secondary)" },
});

/** Extensions driven by the editor preferences; reconfigured live. */
function prefExtensions(path: string): Extension[] {
  const size = pref("tabSize");
  return [
    pref("lineNumbers") ? [lineNumbers(), highlightActiveLineGutter()] : [],
    pref("autopair") ? [closeBrackets(), keymap.of(closeBracketsKeymap)] : [],
    EditorState.tabSize.of(size),
    indentUnit.of(pref("indentTabs") ? "\t" : " ".repeat(size)),
    EditorView.contentAttributes.of({ spellcheck: String(pref("spellcheck") && !ownSpelling()), ...(pref("noteDirection") === "auto" ? {} : { dir: pref("noteDirection") }) }),
    ownSpelling() ? ownSpellcheck : [],
    pref("indentGuides") ? indentGuides : [],
    pref("foldHeadings") ? [codeFolding(), foldMarks(pref("livePreview")), keymap.of(foldKeymap)] : [],
    pref("autopairMarkdown") ? markdownPairs : [],
    pref("livePreview") ? livePreview(path, (to) => followLink(to, path), openUrlFrom(path)) : sourceLines,
  ];
}
const openUrlFrom = (path: string) => (u: string) => { if (u.startsWith("#") || hrefTarget(u)) followHref(u, path); else if (!openAppLink(u)) void openWebLink(u); };

/** Vim keys, loaded only for people who use them. */
async function vimKeys(): Promise<Extension> {
  const { Vim, vim } = await import("@replit/codemirror-vim");
  const { flushAll } = await import("../state/flush");
  Vim.defineEx("write", "w", () => void flushAll());
  return Prec.highest(vim({ status: true }));
}

/** Wrap `**`, `==`, `~~` and `` ` `` around the selection when typed with text selected. */
const markdownPairs = EditorView.inputHandler.of((view, from, to, text) => {
  if (from === to || !["*", "=", "~", "`", "_"].includes(text)) return false;
  const mark = text === "*" || text === "=" || text === "~" ? text.repeat(2) : text;
  view.dispatch(view.state.changeByRange((r) => ({
    changes: [{ from: r.from, insert: mark }, { from: r.to, insert: mark }],
    range: { anchor: r.from + mark.length, head: r.to + mark.length } as never,
  })));
  return true;
});

// ---------- Autocomplete: [[links]], #tags and /commands ----------
const tagStore = createRoot(() => createResource(() => indexRev() + 1, () => backend.tags().catch(() => []), { initialValue: [] })[0]);

/** "@Name" suggests people from the people network and inserts a link to their note. */
function peopleSource(ctx: CompletionContext) {
  const m = ctx.matchBefore(/(?:^|\s)@[\p{L}\p{N}_ .-]*$/u);
  if (!m) return null;
  const people = peoplePaths();
  if (!people.length) return null;
  const from = m.from + m.text.indexOf("@");
  return {
    from,
    options: people.map((p) => { const name = p.split("/").pop()!.replace(/\.md$/i, ""); return { label: `@${name}`, detail: t("view-people"), apply: `[[${p.replace(/\.md$/i, "")}|${name}]]`, type: "variable" }; }),
    validFor: /^@[\p{L}\p{N}_ .-]*$/u,
  };
}
function tagSource(ctx: CompletionContext) {
  const m = ctx.matchBefore(/(?:^|\s)#[\p{L}\p{N}_/-]*$/u);
  if (!m) return null;
  const from = m.from + m.text.indexOf("#") + 1;
  return { from, options: tagStore().map((x) => ({ label: x.tag, detail: String(x.count), type: "keyword" })), validFor: /^[\p{L}\p{N}_/-]*$/u };
}
const SLASH: [string, string][] = [
  ["h1", "# "], ["h2", "## "], ["h3", "### "], ["h4", "#### "], ["h5", "##### "], ["h6", "###### "], ["list", "- "], ["numbered", "1. "], ["task", "- [ ] "], ["quote", "> "],
  ["callout", "> [!note] "], ["code", "```\n\n```"], ["math", "$$\n\n$$"], ["mermaid", "```mermaid\ngraph TD\n  A --> B\n```"],
  ["divider", "---\n"], ["card", " :: "], ["cloze", "==text=="],
];
function slashSource(ctx: CompletionContext) {
  const m = ctx.matchBefore(/(?:^|\s)\/[\p{L}\p{N}\p{M}_-]*(?: [\p{L}\p{N}\p{M}_-]+)*$/u);
  if (!m) return null;
  const from = m.from + m.text.indexOf("/");
  const options: Completion[] = [
    ...SLASH.map(([id, text]) => ({ label: `/${id}`, detail: t(`slash-${id}` as "slash-h1"), apply: text, type: "function" })),
    { label: "/date", detail: t("slash-date"), apply: writeDate(new Date(), pref("dateFormat"), dailyNameContext()), type: "function" },
    { label: "/time", detail: t("slash-time"), apply: formatTime(new Date(), pref("timeFormat") || undefined), type: "function" },
    { label: "/table", detail: t("slash-table"), type: "function", apply: (view: EditorView, _c: Completion, from: number, to: number) => {
      view.dispatch({ changes: { from, to, insert: "" } });
      openTableDialog();
    } },
    // Then every command of the app that can run here.
    ...slashCommands().map((c): Completion => ({
      label: `/${c.label}`, detail: c.key, type: "function", boost: -50,
      apply: (view, _c, a, b) => { view.dispatch({ changes: { from: a, to: b, insert: "" } }); c.run(); },
    })),
  ];
  return { from, options, validFor: /^\/[\p{L}\p{N}\p{M}_ -]*$/u };
}
/** The app's commands for the "/" menu, given by the command list (which imports this file). */
let slashCommands: () => { label: string; key: string; run: () => void }[] = () => [];
export const bindSlashCommands = (fn: typeof slashCommands): void => { slashCommands = fn; };

// ---------- Formatting commands (toolbar, palette, shortcuts) ----------
export type FormatKind = "bold" | "italic" | "strike" | "highlight" | "code" | "comment" | "link" | "wikilink" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "list" | "numbered" | "task" | "toggle-task" | "quote" | "codeblock" | "math" | "table" | "callout" | "divider" | "footnote" | "math-inline" | "clear";
const WRAP: Partial<Record<FormatKind, [string, string]>> = {
  bold: ["**", "**"], italic: ["*", "*"], strike: ["~~", "~~"], code: ["`", "`"], comment: ["%%", "%%"], "math-inline": ["$", "$"], link: ["[", "](url)"], wikilink: ["[[", "]]"],
};
const PREFIX: Partial<Record<FormatKind, string>> = { h1: "# ", h2: "## ", h3: "### ", h4: "#### ", h5: "##### ", h6: "###### ", list: "- ", numbered: "1. ", task: "- [ ] ", quote: "> ", callout: "> [!note] " };
const BLOCK: Partial<Record<FormatKind, string>> = { codeblock: "```\n$\n```", math: "$$\n$\n$$", divider: "\n---\n$" };
/** The block markers a line can start with (after its indent). */
const LINE_PREFIX = /^(#{1,6} |[-*+] \[[^[\]]\] |[-*+] |\d+\. |> \[![\w-]+\][+-]? ?|> )/;

/** Selected line numbers, each once. */
function selectedLines(view: EditorView): number[] {
  const lines = new Set<number>();
  for (const r of view.state.selection.ranges) for (let l = view.state.doc.lineAt(r.from).number; l <= view.state.doc.lineAt(r.to).number; l++) lines.add(l);
  return [...lines].sort((a, b) => a - b);
}

/** Apply line changes and move every cursor past what was inserted, so typing goes after the new marker. */
function dispatchLineChanges(view: EditorView, changes: { from: number; to: number; insert: string }[]) {
  const cs = view.state.changes(changes);
  view.dispatch({ changes: cs, selection: view.state.selection.map(cs, 1), userEvent: "input.format" });
}

export function applyFormat(kind: FormatKind): boolean {
  const view = activeView;
  if (!view) return false;
  if (kind === "highlight") return applyHighlight();
  if (kind === "table") { openTableDialog(); return true; }
  if (kind === "footnote") return insertFootnote(view);
  if (kind === "clear") return clearFormat(view);
  const wrap = WRAP[kind], prefix = PREFIX[kind], block = BLOCK[kind];
  if (wrap) {
    view.dispatch(view.state.changeByRange((r) => {
      const sel = view.state.sliceDoc(r.from, r.to);
      const on = sel.startsWith(wrap[0]) && sel.endsWith(wrap[1]) && sel.length >= wrap[0].length + wrap[1].length;
      // The marks may sit just outside the selection (a word that is already bold).
      const outer = !on && view.state.sliceDoc(r.from - wrap[0].length, r.from) === wrap[0] && view.state.sliceDoc(r.to, r.to + wrap[1].length) === wrap[1] && wrap[0] !== "[";
      if (outer) {
        return { changes: [{ from: r.from - wrap[0].length, to: r.from, insert: "" }, { from: r.to, to: r.to + wrap[1].length, insert: "" }], range: EditorSelection.range(r.from - wrap[0].length, r.to - wrap[0].length) };
      }
      const insert = on ? sel.slice(wrap[0].length, sel.length - wrap[1].length) : wrap[0] + sel + wrap[1];
      // [text](url): with text selected, select "url" so it can be typed over.
      if (!on && kind === "link" && sel) return { changes: { from: r.from, to: r.to, insert }, range: EditorSelection.range(r.from + sel.length + 3, r.from + sel.length + 6) };
      return { changes: { from: r.from, to: r.to, insert }, range: EditorSelection.range(on ? r.from : r.from + wrap[0].length, on ? r.from + insert.length : r.from + wrap[0].length + sel.length) };
    }));
  } else if (kind === "toggle-task") {
    // Like Obsidian's Ctrl+L: make the line a task, then tick and untick it.
    dispatchLineChanges(view, selectedLines(view).map((n) => {
      const line = view.state.doc.line(n);
      const indent = /^\s*/.exec(line.text)![0];
      const rest = line.text.slice(indent.length);
      const box = /^[-*+] \[([^[\]])\] /.exec(rest);
      if (box) return { from: line.from + indent.length + 3, to: line.from + indent.length + 4, insert: box[1] === " " ? "x" : " " };
      const cur = LINE_PREFIX.exec(rest)?.[0] ?? "";
      return { from: line.from + indent.length, to: line.from + indent.length + cur.length, insert: "- [ ] " };
    }));
  } else if (prefix) {
    const nums = selectedLines(view);
    // Every line already has this marker: take it off; otherwise put it on all of them.
    const has = (n: number) => { const tx = view.state.doc.line(n).text; return (LINE_PREFIX.exec(tx.trimStart())?.[0] ?? "") === prefix; };
    const off = nums.every(has);
    dispatchLineChanges(view, nums.map((n, i) => {
      const line = view.state.doc.line(n);
      const indent = /^\s*/.exec(line.text)![0];
      const cur = LINE_PREFIX.exec(line.text.slice(indent.length))?.[0] ?? "";
      const insert = off ? "" : kind === "numbered" ? `${i + 1}. ` : kind === "callout" && i > 0 ? "> " : prefix;
      return { from: line.from + indent.length, to: line.from + indent.length + cur.length, insert };
    }));
  } else if (block) {
    const r = view.state.selection.main;
    const sel = view.state.sliceDoc(r.from, r.to);
    const [a, b] = block.split("$");
    view.dispatch({ changes: { from: r.from, to: r.to, insert: a + sel + b }, selection: { anchor: r.from + a.length, head: r.from + a.length + sel.length } });
  }
  view.focus();
  return true;
}

/** Make the selected lines headings of a level; 0 makes them plain text. */
export function setHeading(level: number): boolean {
  const view = activeView;
  if (!view) return false;
  dispatchLineChanges(view, selectedLines(view).map((n) => {
    const line = view.state.doc.line(n);
    const cur = LINE_PREFIX.exec(line.text)?.[0] ?? "";
    return { from: line.from, to: line.from + cur.length, insert: level ? `${"#".repeat(level)} ` : "" };
  }));
  view.focus();
  return true;
}

/** Take bold, italic, highlight and the like off the selection. */
function clearFormat(view: EditorView): boolean {
  view.dispatch(view.state.changeByRange((r) => {
    const text = view.state.sliceDoc(r.from, r.to);
    const insert = text.replace(/<\/?(?:mark|u|b|i|em|strong|s|del|ins|span|font|sub|sup|small)\b[^>]*>/gi, "").replace(/(\*\*\*|\*\*|~~|==|\+\+|%%|`)(?=\S)([^\n]*?\S)\1/g, "$2").replace(/(?<![\p{L}\p{N}\\])([*_]{1,2})(?=\S)([^\n]*?\S)\1(?![\p{L}\p{N}])/gu, "$2");
    return { changes: { from: r.from, to: r.to, insert }, range: EditorSelection.range(r.from, r.from + insert.length) };
  }));
  view.focus();
  return true;
}

/** Put a footnote reference `[^n]` after the selection (or at the cursor) with the next free number,
 *  add its `[^n]: ` line at the end of the note and move the cursor there to write the footnote. */
function insertFootnote(view: EditorView): boolean {
  const doc = view.state.doc.toString();
  let n = 1;
  for (const m of doc.matchAll(/\[\^(\d+)\]/g)) n = Math.max(n, Number(m[1]) + 1);
  let at = view.state.selection.main.to;
  const ref = `[^${n}]`;
  // The definitions sit together at the end, after one blank line.
  const tail = doc.replace(/\s+$/, "");
  at = Math.min(at, tail.length);
  const lastLine = tail.slice(tail.lastIndexOf("\n") + 1);
  const sep = !tail ? "" : /^\[\^[^\]\s]+\]:/.test(lastLine) ? "\n" : "\n\n";
  const def = `${sep}[^${n}]: `;
  const changes = [{ from: at, insert: ref }, { from: tail.length, to: doc.length, insert: def }];
  // Cursor at the end of the definition, which the reference before it pushes along.
  const end = tail.length + ref.length + def.length;
  view.dispatch({ changes, selection: EditorSelection.cursor(end), scrollIntoView: true, userEvent: "input.format" });
  view.focus();
  return true;
}

// ---------- Image alignment from the toolbar ----------
const IMG_EXT = /\.(png|jpe?g|gif|webp|svg|avif|bmp)(#.*)?$/i;
/** `![[pic.png|...]]` or `![alt](pic.png "title")`; group 1 is a wiki target, group 2 a Markdown one. */
const IMG_EMBED = /!\[\[([^\]\n|]+)(?:\|[^\]\n]*)?\]\]|!\[[^\]\n]*\]\((<[^>\n]+>|[^)\s]+)(?:\s+"[^"]*")?\)/g;

interface FoundImage { from: number; to: number; raw: string; target: string }

/** Images in a piece of text that starts at `offset`. */
function imagesIn(text: string, offset: number): FoundImage[] {
  const out: FoundImage[] = [];
  for (const m of text.matchAll(IMG_EMBED)) {
    const target = m[1] ?? m[2].replace(/^<|>$/g, "");
    if (m[1] !== undefined && !IMG_EXT.test(target)) continue; // ![[note]] is an embedded note, not a picture
    out.push({ from: offset + m.index!, to: offset + m.index! + m[0].length, raw: m[0], target });
  }
  return out;
}

/** The images the toolbar acts on: the one the cursor is in, else every image on the selected lines. */
function targetImages(view: EditorView): FoundImage[] {
  const onLines = selectedLines(view).flatMap((n) => { const l = view.state.doc.line(n); return imagesIn(l.text, l.from); });
  const ranges = view.state.selection.ranges;
  const touched = onLines.filter((im) => ranges.some((r) => r.from <= im.to && r.to >= im.from));
  return touched.length ? touched : onLines;
}

/** Align the image at the cursor (left, center or right) by writing it in the embed text, like the image menu.
 *  Choosing the alignment it already has takes it off again. */
export function alignImage(align: ImgAlign): boolean {
  const view = activeView;
  if (!view) return false;
  const found = targetImages(view);
  if (!found.length) { toast(t("img-align-no-image")); view.focus(); return false; }
  const allSet = found.every((im) => rewriteImage(im.raw, im.target, (s) => s) === rewriteImage(im.raw, im.target, (s) => ({ ...s, align })));
  const next = allSet ? undefined : align;
  const changes = found.map((im) => ({ from: im.from, to: im.to, insert: rewriteImage(im.raw, im.target, (s) => ({ ...s, align: next })) }))
    .filter((c, i) => c.insert !== found[i].raw);
  if (changes.length) view.dispatch({ changes, userEvent: "input.format" });
  view.focus();
  return true;
}

// ---------- Highlights in colours ----------
/** Highlight colours: "" is the plain ==highlight==; the rest are written as <mark style="background: ...">, like Obsidian's Highlightr. */
export const HIGHLIGHT_COLORS: { id: string; color: string; key: MessageKey }[] = [
  { id: "", color: "#f5d142", key: "hl-yellow" },
  { id: "#40c05766", color: "#40c057", key: "hl-green" },
  { id: "#4dabf766", color: "#4dabf7", key: "hl-blue" },
  { id: "#f783ac66", color: "#f783ac", key: "hl-pink" },
  { id: "#b197fc66", color: "#b197fc", key: "hl-purple" },
  { id: "#ff922b66", color: "#ff922b", key: "hl-orange" },
  { id: "#ff6b6b66", color: "#ff6b6b", key: "hl-red" },
];
export const currentHighlight = () => { const c = pref("highlightColor"); return HIGHLIGHT_COLORS.some((h) => h.id === c) ? c : ""; };
/** Next colour in the list (Alt+Shift+H). */
export function cycleHighlightColor(step = 1): void {
  const i = HIGHLIGHT_COLORS.findIndex((h) => h.id === currentHighlight());
  const next = HIGHLIGHT_COLORS[(i + step + HIGHLIGHT_COLORS.length) % HIGHLIGHT_COLORS.length];
  setPref("highlightColor", next.id);
  toast(t("hl-now", { color: t(next.key) }));
}
const MARK_RE = /^<mark style="background(?:-color)?:\s*([^";]+);?">([\s\S]*)<\/mark>$/;
const markOpen = (color: string) => `<mark style="background: ${color};">`;

/** Highlight the selection in the current colour; highlighting it again in the same colour takes it off. */
export function applyHighlight(color = currentHighlight()): boolean {
  const view = activeView;
  if (!view) return false;
  view.dispatch(view.state.changeByRange((r) => {
    let from = r.from, to = r.to;
    // Grow the selection over marks that sit just outside it.
    const before = view.state.sliceDoc(Math.max(0, from - 60), from);
    const openM = /(<mark style="[^"]*">|==)$/.exec(before);
    if (openM) {
      const close = openM[1] === "==" ? "==" : "</mark>";
      if (view.state.sliceDoc(to, to + close.length) === close) { from -= openM[1].length; to += close.length; }
    }
    const sel = view.state.sliceDoc(from, to);
    const m = MARK_RE.exec(sel);
    const plain = /^==([\s\S]*)==$/.exec(sel);
    const inner = m ? m[2] : plain ? plain[1] : sel;
    const had = m ? m[1].trim() : plain ? "" : null;
    const insert = had === color ? inner : color ? `${markOpen(color)}${inner}</mark>` : `==${inner}==`;
    const lead = had === color ? 0 : color ? markOpen(color).length : 2;
    return { changes: { from, to, insert }, range: inner ? EditorSelection.range(from + lead, from + lead + inner.length) : EditorSelection.cursor(from + lead) };
  }));
  view.focus();
  return true;
}

/** Did the editor of a note have the keyboard last (shortcuts that edit text only run then). */
export const editorHasFocus = () => !!activeView?.hasFocus && !(document.activeElement as HTMLElement | null)?.closest?.(".cm-lp-table");

/** Turn the selected lines into a callout of `type` (or change the type of the callout already there). */
export function applyCallout(type: string): boolean {
  const view = activeView;
  if (!view) return false;
  const nums = selectedLines(view);
  const first = view.state.doc.line(nums[0]);
  const head = /^> \[!([\w-]+)\][+-]?/.exec(first.text);
  if (head) {
    view.dispatch({ changes: { from: first.from + 4, to: first.from + 4 + head[1].length, insert: type }, selection: { anchor: first.to + type.length - head[1].length } });
  } else {
    dispatchLineChanges(view, nums.map((n, i) => {
      const line = view.state.doc.line(n);
      const cur = /^> /.exec(line.text)?.[0] ?? "";
      return { from: line.from, to: line.from + cur.length, insert: i === 0 ? `> [!${type}] ` : "> " };
    }));
  }
  view.focus();
  return true;
}

/** Undo, redo and indenting from the toolbar: phones have no keys for them. */
export function editStep(kind: "undo" | "redo" | "indent" | "outdent"): void {
  if (!activeView) return;
  ({ undo, redo, indent: indentMore, outdent: indentLess })[kind](activeView);
  activeView.focus();
}

/** Insert text at the cursor on its own line (attachments, embeds). */
export function insertBlockAtCursor(md: string): boolean {
  const view = activeView;
  if (!view || !md) return false;
  const at = view.state.selection.main.head;
  const line = view.state.doc.lineAt(at);
  const insert = `${at > line.from ? "\n" : ""}${md}${at < line.to ? "\n" : ""}`;
  view.dispatch({ changes: { from: at, insert }, selection: { anchor: at + insert.length } });
  view.focus();
  return true;
}

/** The selection in the note being edited (empty text when only the cursor is there), or null without an editor. */
export function selectedText(): { path: string; text: string; from: number; to: number } | null {
  if (!activeView || !activeViewPath) return null;
  const { from, to } = activeView.state.selection.main;
  return { path: activeViewPath, text: activeView.state.sliceDoc(from, to), from, to };
}

/** Replace a piece of a note, if it still reads `was` there: in the editor (so it can be undone), else in its text. */
export function replaceInEditor(path: string, at: { from: number; to: number }, was: string, insert: string): boolean {
  if (activeView && activeViewPath === path) {
    if (activeView.state.sliceDoc(at.from, at.to) !== was) return false;
    activeView.dispatch({ changes: { ...at, insert }, selection: { anchor: at.from + insert.length } });
    activeView.focus();
    return true;
  }
  const src = (contents[path] ?? "").replace(/\r\n?/g, "\n");
  if (src.slice(at.from, at.to) !== was) return false;
  setContent(path, src.slice(0, at.from) + insert + src.slice(at.to));
  return true;
}

/** Imperative handle used by the outline panel. */
/** Set by the file list when a note or file is dragged. */
const TREE_DRAG = "application/x-nosidian-path";

/** A link to `target` for a note at `from`; pictures, players and PDFs are embedded. */
export const internalLink = (target: string, from: string): string => linkTo(target, from, { embed: !!fileKind(target) });

export const videoCursor=()=>activeView?.state.selection.main.head;
let activeView: EditorView | null = null;
bindTableTarget(() => activeView);
export function editorGotoLine(line: number): boolean {
  const view = activeView;
  if (!view) return false;
  const pos = view.state.doc.line(Math.min(view.state.doc.lines, line + 1)).from;
  view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: "start", yMargin: 24 }) });
  view.focus();
  return true;
}

/** Run something on the editor in use; false when there is none. */
export function withEditor(run: (view: EditorView) => unknown): boolean {
  if (!activeView?.dom.isConnected) return false;
  run(activeView);
  return true;
}
export const editorCommands = {
  foldAll: () => withEditor(foldEverything),
  unfoldAll: () => withEditor(unfoldEverything),
  foldMore: () => withEditor((v) => foldLevel(v, true)),
  foldLess: () => withEditor((v) => foldLevel(v, false)),
  foldToggle: () => withEditor(toggleFoldHere),
  cursorUp: () => withEditor(addCursorAbove),
  cursorDown: () => withEditor(addCursorBelow),
  pastePlain: () => withEditor(pastePlain),
  copyPlace: () => withEditor((v) => { if (activeViewPath) void import("./editorMenu").then((m) => m.copyPlaceLink(activeViewPath!, v.state.doc.lineAt(v.state.selection.main.head).number - 1)); }),
};

/** The find bar's hold on the editor. */
export function editorFinder(): Finder | null {
  const view = activeView;
  if (!view?.dom.isConnected) return null;
  let q: FindQuery | null = null;
  const result = () => {
    const all = q ? findAll(view.state.doc.toString(), q) : [];
    const { from, to } = view.state.selection.main;
    return { at: all.findIndex(([a, b]) => a === from && b === to) + 1, count: all.length };
  };
  const spec = (x: FindQuery) => new SearchQuery({ search: x.text, replace: x.replace, caseSensitive: x.matchCase, regexp: x.regex, wholeWord: x.word, literal: true });
  return {
    set(next) {
      const only = q && { ...q, replace: "" }, now = { ...next, replace: "" };
      const same = JSON.stringify(only) === JSON.stringify(now);
      q = next;
      openSearchPanel(view);
      const query = spec(next);
      if (!query.eq(getSearchQuery(view.state))) view.dispatch({ effects: setSearchQuery.of(query) });
      // Go to the first match from where the cursor is.
      if (!same && query.valid && result().at === 0) {
        const all = findAll(view.state.doc.toString(), next);
        const hit = all.find(([a]) => a >= view.state.selection.main.from) ?? all[0];
        if (hit) view.dispatch({ selection: { anchor: hit[0], head: hit[1] }, effects: EditorView.scrollIntoView(hit[0], { y: "center" }) });
      }
      return result();
    },
    step(by) { (by > 0 ? findNext : findPrevious)(view); return result(); },
    replace(all) { (all ? replaceAll : replaceNext)(view); return result(); },
    close() { closeSearchPanel(view); },
  };
}

/** Line to reveal once the editor for `path` has its text (search results). */
let pending: { path: string; line: number; offset?: number } | null = null;
export function revealLine(path: string, line: number): void {
  pending = { path, line };
  if (activeView && activeViewPath === path && activeView.state.doc.length > 0) {
    pending = null;
    editorGotoLine(line);
    return;
  }
  void Promise.all([import("./NoteView"), import("./Reader")]).then(([v, r]) => {
    if (v.modeOf(path) !== "reader") return;
    if (pending?.path === path) pending = null;
    void r.revealLineInReader(path, line);
  });
}

/** Put the cursor at a character offset once the editor for `path` has its text ({{cursor}} in templates). */
export function revealOffset(path: string, offset: number): void {
  pending = { path, line: 0, offset };
  if (activeView && activeViewPath === path && activeView.state.doc.length > 0) {
    pending = null;
    editorGotoOffset(offset);
  }
}
function editorGotoOffset(offset: number): void {
  const view = activeView;
  if (!view) return;
  const pos = Math.max(0, Math.min(view.state.doc.length, offset));
  view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: "center" }) });
  view.focus();
}
let activeViewPath: string | null = null;
/** Every editor on screen, with its note. */
const views = new Map<EditorView, string>();
/** Make the editor inside an element the one that commands act on. */
export function useEditorOf(el: Element | null): void {
  for (const [view, path] of views) if (el?.contains(view.dom)) { activeView = view; activeViewPath = path; return; }
}
/** The editor that shows a note, the one in use first. */
export function editorFor(path: string): EditorView | null {
  if (activeView?.dom.isConnected && activeViewPath === path) return activeView;
  for (const [view, p] of views) if (p === path && view.dom.isConnected) return view;
  return null;
}

export function Editor(props: { path: string }) {
  let host!: HTMLDivElement;
  let view: EditorView | undefined;
  const prefsSlot = new Compartment();
  const vimSlot = new Compartment();
  const pluginSlot = new Compartment();
  let syncing = false;

  onMount(() => {
    view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: contents[props.path] ?? "",
        extensions: [
          history(),
          vimSlot.of([]),
          drawSelection(),
          manyCursors,
          folding,
          // The app's own find bar shows the search; this panel only keeps its marks on.
          search({ createPanel: () => ({ dom: Object.assign(document.createElement("div"), { hidden: true }) }) }),
          highlightActiveLine(),
          highlightSelectionMatches(),
          EditorView.lineWrapping,
          EditorView.perLineTextDirection.of(true),
          // Setext headings off: YAML front matter's closing --- would turn the last key into a heading.
          markdown({ base: markdownLanguage, extensions: { remove: ["SetextHeading"] } }),
          syntaxHighlighting(highlight),
          syntaxHighlighting(obsidianNames),
          keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap.filter((k) => !/^(Mod-f|Escape)$/.test(k.key ?? "")), indentWithTab]),
          placeholder(t("editor-label")),
          autocompletion({ override: [linkSource(() => props.path), peopleSource, tagSource, slashSource], icons: false }),
          EditorView.contentAttributes.of({ "aria-label": `${t("editor-label")}: ${noteTitle(props.path)}`, "aria-multiline": "true" }),
          editorTheme,
          prefsSlot.of(prefExtensions(props.path)),
          pluginSlot.of([]),
          EditorView.updateListener.of((u) => {
            if (u.docChanged && !syncing) setContent(props.path, u.state.doc.toString());
            if (u.focusChanged && u.view.hasFocus) { activeView = u.view; activeViewPath = props.path; }
          }),
          EditorView.domEventHandlers({
            contextmenu: (e, v) => {
              const el = e.target as HTMLElement;
              if (e.shiftKey || el.closest(".cm-lp-table, .cm-lp-imgbox img, input")) return false;
              void openEditorMenu(e, v, props.path, { note: (to) => followLink(to, props.path), url: openUrlFrom(props.path) });
              return true;
            },
            scroll: (_e, v) => { syncReaderScroll(v.scrollDOM); },
            // Files from the system: save them under attachments/ and embed them where they land.
            dragover: (e, v) => {
              if (e.dataTransfer?.types.includes(TREE_DRAG)) {
                // Show where the link will go.
                e.preventDefault();
                e.dataTransfer.dropEffect = "link";
                const pos = v.posAtCoords({ x: e.clientX, y: e.clientY });
                if (pos !== null && pos !== v.state.selection.main.head) v.dispatch({ selection: { anchor: pos } });
                return true;
              }
              if (!hasOsFiles(e)) return false;
              e.preventDefault();
              if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
              return true;
            },
            drop: (e, v) => {
              // A note or file dragged from the file list: link to it where it lands.
              const from = e.dataTransfer?.getData(TREE_DRAG);
              if (from) {
                e.preventDefault();
                let at = v.posAtCoords({ x: e.clientX, y: e.clientY }) ?? v.state.selection.main.head;
                // Dropped inside a word: put the link after that word.
                const ln = v.state.doc.lineAt(at);
                while (at < ln.to && at > ln.from && /\S/.test(v.state.sliceDoc(at - 1, at)) && /\S/.test(v.state.sliceDoc(at, at + 1))) at++;
                // Keep a space on each side so the link never sticks to a word.
                const before = at > 0 ? v.state.sliceDoc(at - 1, at) : "";
                const after = v.state.sliceDoc(at, at + 1);
                const text = `${before && !/\s/.test(before) ? " " : ""}${internalLink(from, props.path)}${after && !/\s/.test(after) ? " " : ""}`;
                v.dispatch({ changes: { from: at, insert: text }, selection: { anchor: at + text.length } });
                v.focus();
                return true;
              }
              if (!e.dataTransfer?.files.length) return false;
              e.preventDefault();
              const at = v.posAtCoords({ x: e.clientX, y: e.clientY }) ?? v.state.selection.main.head;
              void insertFiles(v, e.dataTransfer.files, at, props.path);
              return true;
            },
            paste: (e, v) => {
              const files = e.clipboardData?.files;
              const html = e.clipboardData?.getData("text/html") ?? "";
              const text = e.clipboardData?.getData("text/plain") ?? "";
              // Text copied from a page: keep its links, lists and headings. Code editors put HTML there too, for their colours.
              if (html && text && pref("pasteHtml") && !/data-vscode|vscode-editor|<meta name="?Generator"? content="?Cocoa/i.test(html) && !insideCode(v)) {
                e.preventDefault();
                void htmlToMarkdown(html).catch(() => null).then((md) => v.dispatch(v.state.replaceSelection(md ?? text), { userEvent: "input.paste", scrollIntoView: true }));
                return true;
              }
              if (!files?.length) return false;
              e.preventDefault();
              void insertFiles(v, files, v.state.selection.main.head, props.path);
              return true;
            },
          }),
        ],
      }),
    });
    views.set(view, props.path);
    // In a pane or sidebar that is not in use, the commands stay with the other editor.
    if (!activeView?.dom.isConnected || host.closest<HTMLElement>("[data-pane]")?.dataset.pane === focusedPane()) { activeView = view; activeViewPath = props.path; }
    if (view.state.doc.length) foldClosedCallouts(view);
    takePending();
  });

  const takePending = () => {
    if (!view || !pending || pending.path !== props.path || view.state.doc.length === 0) return;
    const { line, offset } = pending;
    pending = null;
    activeView = view;
    activeViewPath = props.path;
    requestAnimationFrame(() => (offset !== undefined ? editorGotoOffset(offset) : editorGotoLine(line)));
  };

  createEffect(() => {
    const ext = prefExtensions(props.path);
    view?.dispatch({ effects: prefsSlot.reconfigure(ext) });
  });

  // Extensions of Obsidian plugins; one that CodeMirror cannot take leaves the editor as it was.
  createEffect(() => {
    const make = pluginEditor();
    try { view?.dispatch({ effects: pluginSlot.reconfigure(make(props.path)) }); } catch (e) { console.error(e); }
  });

  createEffect(() => {
    if (!pref("vimMode")) { view?.dispatch({ effects: vimSlot.reconfigure([]) }); return; }
    void vimKeys().then((ext) => { if (view?.dom.isConnected && pref("vimMode")) view.dispatch({ effects: vimSlot.reconfigure(ext) }); });
  });

  // Content changed outside the editor (e.g. file reloaded): sync it in.
  createEffect(() => {
    const text = contents[props.path] ?? "";
    const doc = view?.state.doc.toString() ?? "";
    if (view && text !== doc && text.replace(/\r\n?/g, "\n") !== doc) {
      // Text loaded or changed elsewhere: don't write it back to disk.
      syncing = true;
      // Only the part that differs, so the cursor and the scroll position stay where they are.
      const next = text.replace(/\r\n?/g, "\n");
      let from = 0;
      while (from < doc.length && from < next.length && doc[from] === next[from]) from++;
      let end = 0;
      while (end < doc.length - from && end < next.length - from && doc[doc.length - 1 - end] === next[next.length - 1 - end]) end++;
      view.dispatch({ changes: { from, to: doc.length - end, insert: next.slice(from, next.length - end) } });
      syncing = false;
      if (!doc) foldClosedCallouts(view);
    }
    takePending();
  });

  onCleanup(() => {
    if (view) views.delete(view);
    if (activeView === view) { activeView = null; activeViewPath = null; }
    view?.destroy();
  });

  return <div ref={host} class={`editor-host ${cssClassesOf(contents[props.path] ?? "").join(" ")}`} />;
}

/** Is the cursor in a code block, where pasted text stays as it is? */
function insideCode(v: EditorView): boolean {
  for (let n: ReturnType<ReturnType<typeof syntaxTree>["resolveInner"]> | null = syntaxTree(v.state).resolveInner(v.state.selection.main.head, -1); n; n = n.parent) if (/^(FencedCode|CodeBlock|InlineCode)$/.test(n.name)) return true;
  return false;
}

async function insertFiles(v: EditorView, files: FileList, at: number, path: string) {
  const md = await embedDroppedFiles(Array.from(files), path);
  if (!md) return;
  const line = v.state.doc.lineAt(Math.min(at, v.state.doc.length));
  // Put embeds on their own line so they render as a block.
  const before = at > line.from ? "\n" : "";
  const after = at < line.to ? "\n" : "";
  const insert = `${before}${md}${after}`;
  v.dispatch({ changes: { from: at, insert }, selection: { anchor: at + insert.length } });
  v.focus();
}

/** Split view: keep the reader roughly aligned with the editor's top line. */
export function syncReaderScroll(sc: HTMLElement) {
  if (!pref("scrollSync")) return;
  const reader = sc.closest(".panes")?.querySelector<HTMLElement>("[data-sync=reader]");
  if (!reader) return;
  const max = sc.scrollHeight - sc.clientHeight;
  // The editor also reports scrolling of the pane around it, while it has nothing to scroll itself.
  if (max <= 0) return;
  const frac = sc.scrollTop / max;
  reader.scrollTop = frac * (reader.scrollHeight - reader.clientHeight);
}
