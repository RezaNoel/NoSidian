// The small Markdown editor that Obsidian uses inside other views. Plugins
// such as Kanban take its class from there and build their own on it.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { autocompletion } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { syntaxHighlighting } from "@codemirror/language";
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView, keymap, type ViewUpdate } from "@codemirror/view";
import { editorTheme, highlight } from "../components/Editor";
import { linkSource } from "../components/linkComplete";
import { livePreview } from "../components/livePreview";
import { followLink } from "../components/Reader";
import { backend } from "../backend";
import { pref } from "../state/prefs";
import { Component, type Any } from "./base";
import { makeEl } from "./dom";
import { Editor } from "./editor";

export class MarkdownEditorBase extends Component {
  editorEl: HTMLElement; containerEl: HTMLElement; cm: EditorView; editor: Editor; cleanupLivePreview = null; private built = false;
  constructor(public app: Any, el: HTMLElement, public owner: Any) {
    super();
    this.containerEl = el;
    this.editorEl = makeEl("div", "markdown-source-view cm-s-obsidian mod-cm6 is-live-preview", undefined, el);
    this.cm = new EditorView({ parent: this.editorEl, state: EditorState.create({ doc: "" }) });
    this.editor = new Editor(() => this.cm, () => "", () => undefined);
    this.register(() => { this.cm.destroy(); this.editorEl.remove(); });
  }
  get activeCM(): EditorView { return this.cm; }
  get file(): Any { return this.owner?.file ?? null; }
  get path(): string { return this.file?.path ?? ""; }
  private extensions(): Extension[] {
    return [EditorView.updateListener.of((u) => { if (u.docChanged || u.selectionSet || u.focusChanged) this.onUpdate(u, u.docChanged); }), ...this.buildLocalExtensions(), ...this.getDynamicExtensions()];
  }
  /** What a plugin adds to; its own come before the usual keys. */
  buildLocalExtensions(): Extension[] {
    const usual: Extension[] = [history(), EditorView.lineWrapping, EditorView.perLineTextDirection.of(true), markdown({ base: markdownLanguage, extensions: { remove: ["SetextHeading"] } }), syntaxHighlighting(highlight), editorTheme, autocompletion({ override: [linkSource(() => this.path)], icons: false })];
    if (pref("livePreview")) usual.push(livePreview(this.path, (to) => followLink(to, this.path), (url) => void backend.openUrl(url)));
    return usual;
  }
  getDynamicExtensions(): Extension[] { return [keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab])]; }
  onUpdate(_u: ViewUpdate, _changed: boolean): void { /* for plugins */ }
  updateOptions(): void { /* the settings are read when it is made */ }
  updateBottomPadding(): void { /* it grows with its text */ }
  /** The first text comes once the plugin has set itself up, and with it what the plugin adds. */
  set(text: string, _clear?: boolean): void {
    if (!this.built) { this.built = true; this.cm.setState(EditorState.create({ doc: text ?? "", extensions: this.extensions() })); return; }
    this.cm.dispatch({ changes: { from: 0, to: this.cm.state.doc.length, insert: text ?? "" } });
  }
  get(): string { return this.cm.state.doc.toString(); }
  get value(): string { return this.get(); }
  clear(): void { this.set(""); }
  focus(): void { this.cm.focus(); }
  getSelection(): string { return this.editor.getSelection(); }
  getScroll(): number { return this.cm.scrollDOM.scrollTop; }
  applyScroll(n: number): void { this.cm.scrollDOM.scrollTop = n; }
  destroy(): void { this.unload(); }
}
class EmbedEditMode extends MarkdownEditorBase {}

/** An embedded note, as far as a plugin needs it to find the editor above. */
export class MarkdownEmbed extends Component {
  editable = false; editMode: MarkdownEditorBase | null = null; containerEl: HTMLElement;
  constructor(private ctx: Any, public file: Any) { super(); this.containerEl = ctx.containerEl; }
  showEditor(): void { this.editMode ??= this.addChild(new EmbedEditMode(this.ctx.app, this.containerEl, this)); }
  loadFile(): void { /* the app shows embeds itself */ }
}
