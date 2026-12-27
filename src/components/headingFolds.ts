import { foldable, foldedRanges, foldEffect, unfoldEffect } from "@codemirror/language";
import type { EditorState, Line } from "@codemirror/state";
import { Decoration, type EditorView, WidgetType } from "@codemirror/view";
import { t } from "../i18n";

function foldButton(expanded: boolean) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "heading-fold";
  setExpanded(button, expanded);
  return button;
}

function setExpanded(button: HTMLButtonElement, expanded: boolean) {
  button.setAttribute("aria-expanded", String(expanded));
  button.title = expanded ? t("action-collapse") : t("action-expand");
  button.setAttribute("aria-label", button.title);
}

function headingEffect(state: EditorState, line: Line) {
  const folded = foldedRanges(state).iter(line.to);
  if (folded.value && folded.from === line.to) {
    return unfoldEffect.of({ from: folded.from, to: folded.to });
  }
  const range = foldable(state, line.from, line.to);
  return range && foldEffect.of(range);
}

class HeadingToggle extends WidgetType {
  constructor(readonly expanded: boolean) { super(); }
  eq(other: HeadingToggle) { return this.expanded === other.expanded; }
  toDOM(view: EditorView) {
    const button = foldButton(this.expanded);
    button.tabIndex = -1;
    button.onmousedown = (event) => event.preventDefault();
    button.onclick = () => {
      const line = view.state.doc.lineAt(view.posAtDOM(button));
      const effect = headingEffect(view.state, line);
      if (!effect) return;
      const { from, to } = effect.value;
      const cursor = view.state.selection.main.head;
      view.dispatch({
        effects: effect,
        selection: cursor > from && cursor <= to ? { anchor: from } : undefined,
      });
    };
    return button;
  }
}

export function headingToggle(state: EditorState, line: Line) {
  const effect = headingEffect(state, line);
  if (!effect) return null;
  const widget = new HeadingToggle(effect.is(foldEffect));
  return Decoration.widget({ widget, side: -1 }).range(line.from);
}

function level(block: Element) {
  return /^H[1-6]$/.test(block.tagName) ? Number(block.tagName[1]) : 0;
}

// Keep nested toggles independent when their parent is reopened.
function updateSections(root: Element) {
  let collapsed = 0;
  for (const block of root.children) {
    const depth = level(block);
    if (depth && depth <= collapsed) collapsed = 0;
    block.classList.toggle("section-hidden", !!collapsed);
    if (!collapsed && depth && block.firstElementChild?.matches('.heading-fold[aria-expanded="false"]')) {
      collapsed = depth;
    }
  }
}

export function readerFolds(root: HTMLElement, enabled: boolean) {
  for (const block of root.children) {
    if (!level(block)) continue;
    const current = block.firstElementChild;
    if (!enabled) {
      if (current?.matches(".heading-fold")) current.remove();
      continue;
    }
    const next = block.nextElementSibling;
    if (!next || (level(next) && level(next) <= level(block)) || current?.matches(".heading-fold")) continue;
    const button = foldButton(true);
    button.onclick = () => {
      const expanded = button.getAttribute("aria-expanded") === "true";
      setExpanded(button, !expanded);
      updateSections(root);
    };
    block.prepend(button);
  }
  updateSections(root);
}

export function revealHeading(target: HTMLElement) {
  if (!target.classList.contains("section-hidden")) return;
  let depth = level(target);
  for (let block = target.previousElementSibling; block; block = block.previousElementSibling) {
    if (!level(block) || level(block) >= depth) continue;
    depth = level(block);
    block.querySelector<HTMLButtonElement>(':scope > .heading-fold[aria-expanded="false"]')?.click();
  }
}
