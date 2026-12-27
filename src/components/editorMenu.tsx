// The editor's right-click menu: spelling, links, formatting, callouts, tasks.
import type { EditorView } from "@codemirror/view";
import { BookPlus, ClipboardPaste, ClipboardType, Copy, ExternalLink, Heading, Link, ListPlus, MessageSquareQuote, Mic, Pilcrow, Scissors, Search, SpellCheck, SquareCheck, Star, TextSelect, Type } from "lucide-solid";
import { pluginMenu } from "../obsidian/hooks";
import { t, type MessageKey } from "../i18n";
import { blocksOf, idInsert, newBlockId } from "../lib/anchors";
import { CALLOUTS, calloutName, calloutType } from "../lib/callouts";
import { headingFrag } from "../lib/linkText";
import { headings } from "../lib/markdown";
import { attachFromComputer } from "../state/dropFiles";
import { linkTo } from "../state/linkText";
import { pref } from "../state/prefs";
import { isRecording, recorderOn, toggleRecording } from "../state/recorder";
import { toggleStarItem } from "../state/stars";
import { toast } from "../state/ui";
import { contents, setContent } from "../state/vault";
import { openMenu, type MenuItem } from "./ContextMenu";
import { applyFormat, insertBlockAtCursor, setHeading, type FormatKind } from "./Editor";
import { CALLOUT_HEAD } from "./livePreview";
import { addSpellWord, misspelledAt, ownSpelling } from "./spellcheck";

/** Items other parts of the app add to the menu; they get the editor and the note. */
export const editorMenuExtras: ((view: EditorView, path: string) => MenuItem[])[] = [];

export const copyText = (text: string): void => void navigator.clipboard?.writeText(text).then(() => toast(t("copied")), () => toast(t("menu-failed")));

/** Task marks offered in the menu, with their names. */
export const TASK_STATES: [string, MessageKey][] = [[" ", "task-todo"], ["x", "task-done"], ["/", "task-half"], ["-", "task-cancelled"], [">", "task-forwarded"], ["!", "task-important"], ["?", "task-question"]];
const TASK = /^((?:\s*>)*\s*(?:[-*+]|\d+[.)])\s+\[)([^[\]])(\]\s)/;

/** The `#` part of a link to the heading or block at a line, with its text; a block without an id gets one. */
function placeAt(path: string, line: number): { frag: string; text: string } | null {
  const src = contents[path] ?? "";
  const head = headings(src).find((h) => h.line === line);
  if (head) return { frag: headingFrag(head.text), text: head.text };
  const b = blocksOf(src).find((x) => x.line <= line && x.end > line);
  if (!b) return null;
  const id = b.id ?? newBlockId();
  if (!b.id) { const at = idInsert(src, b, id); setContent(path, src.slice(0, at.at) + at.text + src.slice(at.at)); }
  return { frag: `^${id}`, text: src.split("\n")[b.line].replace(/\s\^[\w-]+$/, "").replace(/^\s*(?:[-*+>]|\d+[.)])\s+(?:\[.\]\s+)?/, "").trim().slice(0, 60) };
}
export function copyPlaceLink(path: string, line: number): void {
  const at = placeAt(path, line);
  if (at) copyText(linkTo(path, "", { frag: at.frag }));
}
/** Keep a heading or block in the Starred panel. */
export function starPlace(path: string, line: number): void {
  const at = placeAt(path, line);
  if (at) toast(t(toggleStarItem({ type: "file", path, subpath: `#${at.frag}`, title: at.text }) ? "star-added" : "star-removed"));
}
export const starPlaceLabel = (path: string, line: number): string => t(headings(contents[path] ?? "").some((h) => h.line === line) ? "star-heading" : "star-block");
export const placeLinkLabel = (path: string, line: number): string => t(headings(contents[path] ?? "").some((h) => h.line === line) ? "link-copy-heading" : "link-copy-block");

const paste = async (view: EditorView, plain: boolean) => {
  view.focus();
  try {
    if (!plain && pref("pasteHtml") && navigator.clipboard.read) {
      const items = await navigator.clipboard.read();
      const rich = items.find((i) => i.types.includes("text/html"));
      if (rich) {
        const { htmlToMarkdown } = await import("../lib/htmlToMarkdown");
        const md = await htmlToMarkdown(await (await rich.getType("text/html")).text());
        if (md) { view.dispatch(view.state.replaceSelection(md)); return; }
      }
    }
    view.dispatch(view.state.replaceSelection(await navigator.clipboard.readText()));
  } catch { if (!document.execCommand("paste")) toast(t("menu-failed")); }
};
/** Paste without turning web text into Markdown. */
export const pastePlain = (view: EditorView): void => void paste(view, true);

export async function openEditorMenu(e: MouseEvent, view: EditorView, path: string, open: { note: (target: string) => void; url: (url: string) => void }): Promise<void> {
  e.preventDefault();
  e.stopPropagation();
  const at = { clientX: e.clientX, clientY: e.clientY };
  const target = e.target as HTMLElement;
  const pos = view.posAtCoords({ x: e.clientX, y: e.clientY }) ?? view.state.selection.main.head;
  // Outside the selection the cursor goes to where the menu opens, so its items act there.
  if (!view.state.selection.ranges.some((r) => r.from <= pos && r.to >= pos)) view.dispatch({ selection: { anchor: pos } });
  view.focus();
  const line = view.state.doc.lineAt(pos);
  const sel = view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to);
  const more = (label: string, icon: MenuItem["icon"], items: () => MenuItem[], sep = false): MenuItem => ({ label: `${label}…`, icon, sep, run: () => queueMicrotask(() => openMenu(at, items())) });
  const f = (kind: FormatKind, label: MessageKey = `fmt-${kind}` as MessageKey): MenuItem => ({ label: t(label), run: () => applyFormat(kind) });

  const word = ownSpelling() ? await misspelledAt(view, pos) : null;
  const swap = (s: string) => view.dispatch({ changes: { from: word!.from, to: word!.to, insert: s }, userEvent: "input.spell" });
  const spelling: MenuItem[] = word ? [
    ...(word.suggestions.length ? word.suggestions.map((s) => ({ label: s, icon: <SpellCheck />, run: () => swap(s) })) : [{ label: t("spell-none"), disabled: true, run: () => undefined }]),
    { label: t("spell-add"), icon: <BookPlus />, run: () => addSpellWord(word.word) },
  ] : [];

  const link = target.closest<HTMLElement>("[data-target]")?.dataset.target;
  const href = target.closest<HTMLElement>("[data-href]")?.dataset.href;
  const links: MenuItem[] = link ? [{ label: t("menu-open"), icon: <ExternalLink />, run: () => open.note(link) }]
    : href ? [{ label: t("menu-open"), icon: <ExternalLink />, run: () => open.url(href) }, { label: t("menu-copy-link-as"), icon: <Link />, run: () => copyText(href) }] : [];

  // The callout around this line: its first line is the nearest `> [!type]` above.
  let head = line;
  while (/^\s*>/.test(head.text) && !CALLOUT_HEAD.test(head.text) && head.number > 1) head = view.state.doc.line(head.number - 1);
  const callout = /^\s*>/.test(line.text) ? CALLOUT_HEAD.exec(head.text) : null;
  const setCallout = (type: string) => { const i = head.from + head.text.indexOf("[!") + 2; view.dispatch({ changes: { from: i, to: i + callout![1].length, insert: type }, userEvent: "input.format" }); };
  const task = TASK.exec(line.text);

  const items: MenuItem[] = [
    ...spelling,
    ...links.map((x, i) => (i === 0 ? { ...x, sep: spelling.length > 0 } : x)),
    { label: t("menu-cut"), icon: <Scissors />, sep: spelling.length + links.length > 0, disabled: !sel, run: () => { view.focus(); document.execCommand("cut"); } },
    { label: t("menu-copy"), icon: <Copy />, disabled: !sel, run: () => { view.focus(); document.execCommand("copy"); } },
    { label: t("menu-paste"), icon: <ClipboardPaste />, run: () => void paste(view, false) },
    { label: t("menu-paste-plain"), icon: <ClipboardType />, run: () => void paste(view, true) },
    { label: t("menu-select-all"), icon: <TextSelect />, run: () => { view.focus(); view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } }); } },
    more(t("fmt-label"), <Type />, () => [f("bold"), f("italic"), f("strike"), f("highlight"), f("code"), f("math-inline"), f("comment"), { ...f("clear"), sep: true }], true),
    more(t("menu-paragraph"), <Pilcrow />, () => [f("list"), f("numbered"), f("task"), f("quote"),
      ...([1, 2, 3, 4, 5, 6] as const).map((n) => ({ label: t(`fmt-h${n}`), icon: <Heading />, sep: n === 1, run: () => setHeading(n) })), { label: t("fmt-body"), run: () => setHeading(0) }]),
    more(t("menu-insert"), <ListPlus />, () => [f("link"), f("wikilink"), f("table"), f("callout"), f("codeblock"), f("math"), f("footnote"), f("divider"), { label: t("fmt-attach"), run: async () => insertBlockAtCursor(await attachFromComputer()) }]),
    ...(recorderOn() ? [{ label: t(isRecording() ? "recorder-stop" : "recorder-start"), icon: <Mic />, run: toggleRecording }] : []),
    ...(callout ? [more(t("callout-type"), <MessageSquareQuote />, () => CALLOUTS.map((c) => ({ label: t(`callout-${c}` as MessageKey) || calloutName(c), icon: <span class={`callout-dot callout-${c}`} aria-hidden="true" />, mark: calloutType(callout[1]) === c, run: () => setCallout(c) })))]
      : []),
    ...(task ? [more(t("task-state"), <SquareCheck />, () => TASK_STATES.map(([s, key]) => ({ label: t(key), mark: task[2].toLowerCase() === s, run: () => view.dispatch({ changes: { from: line.from + task[1].length, to: line.from + task[1].length + 1, insert: s } }) })))] : []),
    { label: placeLinkLabel(path, line.number - 1), icon: <Link />, sep: true, disabled: !line.text.trim(), run: () => copyPlaceLink(path, line.number - 1) },
    { label: starPlaceLabel(path, line.number - 1), icon: <Star />, disabled: !line.text.trim(), run: () => starPlace(path, line.number - 1) },
    ...(sel.trim() ? [{ label: t("menu-search-selection"), icon: <Search />, run: () => window.dispatchEvent(new CustomEvent("nosidian:search", { detail: sel.trim().split("\n")[0] })) }] : []),
    ...[...editorMenuExtras.flatMap((fn) => fn(view, path)), ...pluginMenu("editor", [path])].map((x, i) => (i === 0 ? { ...x, sep: true } : x)),
  ];
  openMenu(at, items);
}
