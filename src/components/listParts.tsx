// Rows and buttons shared by the side panels' lists.
import { For, Show, createMemo } from "solid-js";
import { ArrowUpDown } from "lucide-solid";
import { openMenu, type MenuItem } from "./ContextMenu";
import { hoverRow, leaveRow } from "./HoverPreview";
import { noteItemMenu } from "./itemMenus";
import { t } from "../i18n";
import { noteTitle } from "../lib/markdown";
import { parseSearch, highlightPattern } from "../lib/query";
import { activePath, openNote } from "../state/vault";
import { isMobile, setDrawer } from "../state/ui";

export const openFromPanel = (path: string) => {
  openNote(path);
  if (isMobile()) setDrawer("none");
};

export function NoteLink(props: { path: string; meta?: string; snippet?: string; extra?: MenuItem[] }) {
  return (
    <li>
      <button class="list-row" classList={{ active: activePath() === props.path }} onClick={() => openFromPanel(props.path)} onContextMenu={(e) => noteItemMenu(e, props.path, props.extra)} onMouseMove={(e) => hoverRow(e, props.path)} onMouseLeave={leaveRow}>
        <span class="list-title" dir="auto">{noteTitle(props.path)}</span>
        <Show when={props.meta}><span class="list-meta">{props.meta}</span></Show>
        <Show when={props.snippet}><span class="list-snippet" dir="auto">{props.snippet}</span></Show>
      </button>
    </li>
  );
}

/** What a search looks for, as one pattern to mark in the results. */
export const searchMarks = (q: string): RegExp | null => highlightPattern(parseSearch(q));

/** Text with the parts a search found marked. */
export function Highlighted(props: { text: string; marks: RegExp | null }) {
  const parts = createMemo(() => {
    const out: { text: string; hit: boolean }[] = [];
    let at = 0;
    if (props.marks) for (const m of props.text.matchAll(props.marks)) {
      if (!m[0]) continue;
      if (m.index! > at) out.push({ text: props.text.slice(at, m.index!), hit: false });
      out.push({ text: m[0], hit: true });
      at = m.index! + m[0].length;
    }
    if (at < props.text.length) out.push({ text: props.text.slice(at), hit: false });
    return out;
  });
  return <For each={parts()}>{(p) => (p.hit ? <mark>{p.text}</mark> : <>{p.text}</>)}</For>;
}

/** Sort order as a small button beside the search field, so the field keeps its width. */
export function SortButton<T extends string>(props: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const current = () => props.options.find((o) => o.value === props.value)?.label ?? "";
  return (
    <button class="icon-btn sort-btn" title={`${t("search-sort-label")}: ${current()}`} aria-label={`${t("search-sort-label")}: ${current()}`} aria-haspopup="menu"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        openMenu({ clientX: r.left, clientY: r.bottom + 4 }, props.options.map((o) => ({ label: o.label, mark: o.value === props.value, run: () => props.onChange(o.value) })), { anchorTop: r.top - 4 });
      }}>
      <ArrowUpDown />
    </button>
  );
}
