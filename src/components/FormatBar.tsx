// Formatting toolbar above the editor. Buttons act on the focused editor.
import { For, Show } from "solid-js";
import { AlignCenterVertical, AlignEndVertical, AlignStartVertical, ChevronDown, Paperclip, Bold, Code, Heading1, Heading2, Heading3, Highlighter, Italic, Link, List, ListChecks, ListOrdered, Minus, MessageSquareQuote, Quote, Sigma, SquareCode, Strikethrough, Superscript, Table, Brackets } from "lucide-solid";
import { t } from "../i18n";
import { rovingKeydown } from "../a11y/roving";
import { HIGHLIGHT_COLORS, alignImage, applyCallout, applyFormat, applyHighlight, currentHighlight, insertBlockAtCursor, type FormatKind } from "./Editor";
import { setPref } from "../state/prefs";
import { keyFor, formatCombo } from "../state/commands";
import { CALLOUTS } from "../lib/markdown";
import { attachFromComputer } from "../state/dropFiles";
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

/** Toolbar-only actions next to the formatting ones: aligning the image at the cursor. */
type BarKind = FormatKind | "img-left" | "img-center" | "img-right";
const IMG_ALIGN = { "img-left": "left", "img-center": "center", "img-right": "right" } as const;
const isImg = (k: BarKind): k is keyof typeof IMG_ALIGN => k in IMG_ALIGN;
const run = (k: BarKind) => (isImg(k) ? alignImage(IMG_ALIGN[k]) : applyFormat(k));

const ITEMS: [BarKind, typeof Bold][] = [
  ["bold", Bold], ["italic", Italic], ["strike", Strikethrough], ["highlight", Highlighter], ["code", Code], ["footnote", Superscript],
  ["img-left", AlignStartVertical], ["img-center", AlignCenterVertical], ["img-right", AlignEndVertical],
  ["h1", Heading1], ["h2", Heading2], ["h3", Heading3],
  ["list", List], ["numbered", ListOrdered], ["task", ListChecks], ["quote", Quote], ["callout", MessageSquareQuote],
  ["link", Link], ["wikilink", Brackets], ["codeblock", SquareCode], ["math", Sigma], ["table", Table], ["divider", Minus],
];

export function FormatBar() {
  return (
    <div class="format-bar" role="toolbar" aria-label={t("fmt-label")} onKeyDown={rovingKeydown("button", "horizontal")}>
      <For each={ITEMS}>
        {([kind, Icon], i) => (
          <Show when={kind === "highlight"} fallback={
            <button class="icon-btn sm" tabIndex={i() === 0 ? 0 : -1} title={withKey(t(`fmt-${kind}`), `fmt-${kind}`)} aria-label={t(`fmt-${kind}`)} onMouseDown={(e) => e.preventDefault()} onClick={(e) => (kind === "callout" ? calloutMenu(e) : run(kind))} aria-haspopup={kind === "callout" ? "menu" : undefined}>
              <Icon />
            </button>
          }>
            <span class="fmt-split">
              <button class="icon-btn sm fmt-hl" tabIndex={-1} title={withKey(t("fmt-highlight"), "fmt-highlight")} aria-label={t("fmt-highlight")} onMouseDown={(e) => e.preventDefault()} onClick={() => applyHighlight()}
                style={{ "--hl": HIGHLIGHT_COLORS.find((h) => h.id === currentHighlight())?.color }}>
                <Icon />
              </button>
              <button class="icon-btn sm fmt-hl-pick" tabIndex={-1} title={withKey(t("hl-pick"), "fmt-highlight-color")} aria-label={t("hl-pick")} aria-haspopup="menu" onMouseDown={(e) => e.preventDefault()} onClick={highlightMenu}>
                <ChevronDown />
              </button>
            </span>
          </Show>
        )}
      </For>
      <button class="icon-btn sm" tabIndex={-1} title={t("fmt-attach")} aria-label={t("fmt-attach")} onMouseDown={(e) => e.preventDefault()} onClick={async () => insertBlockAtCursor(await attachFromComputer())}>
        <Paperclip />
      </button>
    </div>
  );
}
