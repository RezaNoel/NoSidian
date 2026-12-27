// Formatting toolbar above the editor. Buttons act on the focused editor.
import { For, Show } from "solid-js";
import { AlignCenterVertical, AlignEndVertical, AlignStartVertical, ChevronDown, Paperclip, Bold, Code, Heading1, Heading2, Heading3, Heading4, Heading5, Heading6, Highlighter, Italic, Link, List, ListChecks, Mic, Square, ListIndentDecrease, ListIndentIncrease, ListOrdered, Minus, MessageSquareQuote, Percent, Quote, Redo2, RemoveFormatting, Sigma, SlidersHorizontal, SquareCode, Strikethrough, Superscript, Table, Undo2, Brackets } from "lucide-solid";
import { t } from "../i18n";
import { rovingKeydown } from "../a11y/roving";
import { HIGHLIGHT_COLORS, alignImage, applyCallout, applyFormat, applyHighlight, currentHighlight, editStep, insertBlockAtCursor, type FormatKind } from "./Editor";
import { readBar } from "../core/bars";
import { pref, setPref } from "../state/prefs";
import { commandIcon } from "./commandIcons";
import { commandName, keyFor, formatCombo, runCommand } from "../state/commands";
import { CALLOUTS } from "../lib/markdown";
import { attachFromComputer } from "../state/dropFiles";
import { isRecording, recorderOn, toggleRecording } from "../state/recorder";
import { openMenu } from "./ContextMenu";

/** Callout types offered in the picker, with the color each one shows in. */
const CALLOUT_PICK = ["note", "info", "tip", "important", "success", "question", "warning", "danger", "bug", "example", "quote", "abstract", "todo", "failure"] as const satisfies readonly (typeof CALLOUTS)[number][];

function calloutMenu(e: MouseEvent) {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  openMenu({ clientX: r.left, clientY: r.bottom + 4 }, CALLOUT_PICK.map((type) => ({
    label: t(`callout-${type}`),
    icon: <span class={`callout-dot callout-${type}`} aria-hidden="true" />,
    run: () => applyCallout(type),
  })));
}

/** Pick the highlight colour; the next highlights use it until it is changed again. */
function highlightMenu(e: MouseEvent) {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  openMenu({ clientX: r.left, clientY: r.bottom + 4 }, HIGHLIGHT_COLORS.map((h) => ({
    label: t(h.key),
    icon: <span class="hl-dot" style={{ background: h.color }} aria-hidden="true" />,
    mark: currentHighlight() === h.id,
    run: () => { setPref("highlightColor", h.id); applyHighlight(h.id); },
  })));
}

/** Tooltip with the shortcut, when the action has one. */
export function withKey(label: string, command: string): string {
  const k = formatCombo(keyFor(command));
  return k ? `${label} (${k})` : label;
}

/** Toolbar-only actions next to the formatting ones: aligning the image at the cursor, undo and indenting. */
type BarKind = FormatKind | "img-left" | "img-center" | "img-right" | "attach" | "record" | "undo" | "redo" | "indent" | "outdent";
const IMG_ALIGN = { "img-left": "left", "img-center": "center", "img-right": "right" } as const;

function run(k: BarKind, e: MouseEvent): void {
  if (k === "callout") calloutMenu(e);
  else if (k === "attach") void attachFromComputer().then(insertBlockAtCursor);
  else if (k === "record") toggleRecording();
  else if (k === "undo" || k === "redo" || k === "indent" || k === "outdent") editStep(k);
  else if (k in IMG_ALIGN) alignImage(IMG_ALIGN[k as keyof typeof IMG_ALIGN]);
  else applyFormat(k as FormatKind);
}

/** Every button the bar can hold; Settings > Toolbars and gestures picks which, and in what order. */
export const TOOLBAR: [BarKind, typeof Bold][] = [
  ["bold", Bold], ["italic", Italic], ["strike", Strikethrough], ["highlight", Highlighter], ["code", Code], ["footnote", Superscript],
  ["img-left", AlignStartVertical], ["img-center", AlignCenterVertical], ["img-right", AlignEndVertical],
  ["h1", Heading1], ["h2", Heading2], ["h3", Heading3], ["h4", Heading4], ["h5", Heading5], ["h6", Heading6],
  ["list", List], ["numbered", ListOrdered], ["task", ListChecks], ["quote", Quote], ["callout", MessageSquareQuote],
  ["link", Link], ["wikilink", Brackets], ["codeblock", SquareCode], ["math", Sigma], ["table", Table], ["divider", Minus], ["attach", Paperclip], ["record", Mic],
  ["undo", Undo2], ["redo", Redo2], ["indent", ListIndentIncrease], ["outdent", ListIndentDecrease], ["comment", Percent], ["clear", RemoveFormatting],
];
export const toolbarLabel = (id: string): string => (id.startsWith("cmd:") ? commandName(id.slice(4)) : id === "record" ? t(isRecording() ? "recorder-stop" : "recorder-start") : t(`fmt-${id as Exclude<BarKind, "record">}`));
export const toolbarIds = (): string[] => readBar(pref("toolbar"), (id) => TOOLBAR.some(([k]) => k === id));

/** Right-click or long-press the bar to arrange it. */
const barMenu = (e: MouseEvent) => { e.preventDefault(); openMenu(e, [{ label: t("bar-arrange"), icon: <SlidersHorizontal />, run: () => void import("./settings/SettingsWindow").then((m) => m.openSettings("bars")) }]); };

export function FormatBar() {
  return (
    <div class="format-bar" role="toolbar" aria-label={t("fmt-label")} onKeyDown={rovingKeydown("button", "horizontal")} onContextMenu={barMenu}>
      <For each={toolbarIds().filter((id) => id !== "record" || recorderOn())}>
        {(id, i) => {
          const cmd = id.startsWith("cmd:") ? id.slice(4) : "";
          const Icon = cmd ? commandIcon(cmd) : TOOLBAR.find(([k]) => k === id)![1];
          return (
            <Show when={id === "highlight"} fallback={
              <button class="icon-btn sm" tabIndex={i() === 0 ? 0 : -1} title={withKey(toolbarLabel(id), cmd || (id === "record" ? "record-start" : `fmt-${id}`))} aria-label={toolbarLabel(id)} onMouseDown={(e) => e.preventDefault()} onClick={(e) => (cmd ? runCommand(cmd) : run(id as BarKind, e))} aria-pressed={id === "record" ? isRecording() : undefined} aria-haspopup={id === "callout" ? "menu" : undefined}>
                <Show when={id === "record" && isRecording()} fallback={<Icon />}><Square /></Show>
              </button>
            }>
              <span class="fmt-split">
                <button class="icon-btn sm fmt-hl" tabIndex={i() === 0 ? 0 : -1} title={withKey(t("fmt-highlight"), "fmt-highlight")} aria-label={t("fmt-highlight")} onMouseDown={(e) => e.preventDefault()} onClick={() => applyHighlight()}
                  style={{ "--hl": HIGHLIGHT_COLORS.find((h) => h.id === currentHighlight())?.color }}>
                  <Icon />
                </button>
                <button class="icon-btn sm fmt-hl-pick" tabIndex={-1} title={withKey(t("hl-pick"), "fmt-highlight-color")} aria-label={t("hl-pick")} aria-haspopup="menu" onMouseDown={(e) => e.preventDefault()} onClick={highlightMenu}>
                  <ChevronDown />
                </button>
              </span>
            </Show>
          );
        }}
      </For>
    </div>
  );
}
