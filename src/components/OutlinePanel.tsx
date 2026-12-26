// The note's headings (filter, fold, drag to move a section) and its footnotes.
import { For, Show, createMemo, createSignal } from "solid-js";
import { ChevronRight, ChevronsDownUp, ChevronsUpDown, PencilLine } from "lucide-solid";
import { openMenu } from "./ContextMenu";
import { copyPlaceLink, copyText, placeLinkLabel } from "./editorMenu";
import { editorGotoLine, revealLine } from "./Editor";
import { modeOf } from "./NoteView";
import { scrollReaderTo } from "./Reader";
import { announce } from "../a11y/announcer";
import { t } from "../i18n";
import { footnotesOf } from "../lib/footnoteList";
import { headingFrag } from "../lib/linkText";
import { headings, type Heading } from "../lib/markdown";
import { moveSection, sectionEnd } from "../lib/outline";
import { toggleStarItem } from "../state/stars";
import { isMobile, setDrawer, toast } from "../state/ui";
import { contents, setContent } from "../state/vault";

export function OutlinePanel(props: { path: string }) {
  const hs = createMemo(() => headings(contents[props.path] ?? ""));
  const [q, setQ] = createSignal("");
  /** Folded headings by slug, so they stay folded while the text changes. */
  const [folded, setFolded] = createSignal<ReadonlySet<string>>(new Set<string>());
  const [drag, setDrag] = createSignal<number | null>(null);
  const [over, setOver] = createSignal<{ i: number; where: "before" | "after" | "inside" } | null>(null);
  const jump = (line: number, slug: string) => {
    if (isMobile()) setDrawer("none");
    if (modeOf(props.path) === "reader") scrollReaderTo(slug);
    else if (!editorGotoLine(line)) scrollReaderTo(slug);
  };
  const hasKids = (i: number) => (hs()[i + 1]?.level ?? 0) > hs()[i].level;
  const rows = createMemo(() => {
    const want = q().trim().toLocaleLowerCase();
    const all = hs().map((h, i) => ({ h, i }));
    if (want) return all.filter(({ h }) => h.text.toLocaleLowerCase().includes(want));
    const out: typeof all = [];
    let hide = 0;
    for (const x of all) {
      if (hide && x.h.level > hide) continue;
      hide = folded().has(x.h.slug) ? x.h.level : 0;
      out.push(x);
    }
    return out;
  });
  const flip = (h: Heading) => { const s = new Set(folded()); if (!s.delete(h.slug)) s.add(h.slug); setFolded(s); };
  const move = (from: number, to: number, where: "before" | "after" | "inside") => {
    const name = hs()[from]?.text;
    const next = moveSection(contents[props.path] ?? "", from, to, where);
    if (next === null) return;
    setContent(props.path, next);
    announce(t("outline-moved", { name }));
  };
  const placeAt = (e: DragEvent): "before" | "after" | "inside" => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    return y < 0.3 ? "before" : y > 0.7 ? "after" : "inside";
  };
  /** Previous or next heading of the same level under the same parent. */
  const sibling = (i: number, dir: -1 | 1) => {
    const lv = hs()[i].level;
    for (let j = i + dir; j >= 0 && j < hs().length; j += dir) { if (hs()[j].level < lv) return -1; if (hs()[j].level === lv) return j; }
    return -1;
  };
  const menu = (e: MouseEvent, h: Heading, i: number) => {
    const src = contents[props.path] ?? "";
    const up = sibling(i, -1), down = sibling(i, 1);
    openMenu(e, [
      { label: t("outline-up"), disabled: up < 0, run: () => move(i, up, "before") },
      { label: t("outline-down"), disabled: down < 0, run: () => move(i, down, "after") },
      { label: placeLinkLabel(props.path, h.line), sep: true, run: () => copyPlaceLink(props.path, h.line) },
      { label: t("outline-copy"), run: () => copyText(src.split("\n").slice(h.line, sectionEnd(hs(), i, src.split("\n").length)).join("\n").trim()) },
      { label: t("star-heading"), run: () => toast(t(toggleStarItem({ type: "file", path: props.path, subpath: `#${headingFrag(h.text)}`, title: h.text }) ? "star-added" : "star-removed")) },
    ]);
  };
  const anyOpen = () => hs().some((h, i) => hasKids(i) && !folded().has(h.slug));
  return (
    <Show when={hs().length} fallback={<p class="empty">{t("outline-empty")}</p>}>
      <div class="search-bar links-tools">
        <input class="input" type="search" dir="auto" placeholder={t("outline-filter")} aria-label={t("outline-filter")} value={q()} onInput={(e) => setQ(e.currentTarget.value)} />
        <button class="icon-btn sort-btn" title={t(anyOpen() ? "outline-collapse" : "outline-expand")} aria-label={t(anyOpen() ? "outline-collapse" : "outline-expand")} onClick={() => setFolded(anyOpen() ? new Set(hs().filter((_, i) => hasKids(i)).map((h) => h.slug)) : new Set<string>())}>
          <Show when={anyOpen()} fallback={<ChevronsUpDown />}><ChevronsDownUp /></Show>
        </button>
      </div>
      <ul class="outline">
        <For each={rows()} fallback={<li class="empty sm">{t("no-results")}</li>}>
          {({ h, i }) => (
            <li style={{ "--level": h.level - 1 }}>
              <button class="icon-btn xs outline-fold" classList={{ none: !hasKids(i) || !!q().trim() }} aria-expanded={!folded().has(h.slug)} aria-label={t("search-show-lines", { name: h.text })} onClick={() => flip(h)}><ChevronRight class="tag-caret flip-rtl" classList={{ open: !folded().has(h.slug) }} /></button>
              <button class="list-row" draggable={true} data-drop={over()?.i === i ? over()!.where : undefined}
                onClick={() => jump(h.line, h.slug)} onContextMenu={(e) => menu(e, h, i)}
                onDragStart={(e) => { setDrag(i); e.dataTransfer!.effectAllowed = "move"; e.dataTransfer!.setData("text/plain", h.text); }}
                onDragEnd={() => { setDrag(null); setOver(null); }}
                onDragOver={(e) => { if (drag() === null || drag() === i) return; e.preventDefault(); setOver({ i, where: placeAt(e) }); }}
                onDragLeave={() => over()?.i === i && setOver(null)}
                onDrop={(e) => { const from = drag(); if (from === null) return; e.preventDefault(); const where = placeAt(e); setOver(null); setDrag(null); move(from, i, where); }}>
                <span class="outline-text" dir="auto">{h.text}</span>
              </button>
            </li>
          )}
        </For>
      </ul>
    </Show>
  );
}

export function FootnotesPanel(props: { path: string }) {
  const rows = createMemo(() => footnotesOf(contents[props.path] ?? ""));
  return (
    <Show when={rows().length} fallback={<p class="empty">{t("footnotes-none")}</p>}>
      <ul class="list footnote-rows">
        <For each={rows()}>
          {(f, i) => (
            <li class="mention">
              <button class="list-row inline" onClick={() => { if (isMobile()) setDrawer("none"); revealLine(props.path, f.uses[0] ?? f.line); }}>
                <span class="count">{f.id.startsWith("^") ? i() + 1 : f.id}</span>
                <span class="list-snippet" dir="auto">{f.text || t("footnote-no-text")}</span>
                <Show when={!f.uses.length}><span class="count">{t("footnote-unused")}</span></Show>
              </button>
              <Show when={f.line >= 0 && f.uses[0] !== f.line}><button class="icon-btn xs link-btn" title={t("footnote-edit")} aria-label={t("footnote-edit")} onClick={() => revealLine(props.path, f.line)}><PencilLine /></button></Show>
            </li>
          )}
        </For>
      </ul>
    </Show>
  );
}
