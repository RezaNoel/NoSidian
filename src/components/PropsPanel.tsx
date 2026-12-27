// Every property the vault's notes use, with how many notes have it: open one
// to see its values, click a value to find its notes, right-click to rename.
import { For, Show, createMemo, createResource, createSignal } from "solid-js";
import { ArrowUpDown, ChevronRight, Pencil, Search } from "lucide-solid";
import { t } from "../i18n";
import { parseProps, type Prop } from "../lib/frontmatter";
import { loadAllNotes } from "../state/corpus";
import { contents, markdownPaths, textRev } from "../state/vault";
import { renameProp } from "../state/vaultEdit";
import { openMenu } from "./ContextMenu";
import { PropIcon } from "./Properties";

interface Entry { key: string; count: number; sample: Prop; values: Map<string, number> }

const [sort, setSort] = createSignal<"count" | "name">("count");
const find = (q: string) => window.dispatchEvent(new CustomEvent("nosidian:search", { detail: q }));
const quoted = (v: string) => (/[\s:\]"]/.test(v) ? `"${v.replace(/"/g, "")}"` : v);

export function PropsPanel() {
  const [ready] = createResource(() => loadAllNotes().then(() => true));
  const [q, setQ] = createSignal("");
  const [open, setOpen] = createSignal<string | null>(null);
  const all = createMemo(() => {
    textRev();
    const out = new Map<string, Entry>();
    if (!ready()) return out;
    for (const path of markdownPaths()) {
      const src = contents[path];
      if (!src?.startsWith("---")) continue;
      for (const p of parseProps(src)) {
        const e = out.get(p.key) ?? { key: p.key, count: 0, sample: p, values: new Map<string, number>() };
        e.count++;
        if (Array.isArray(p.value) ? p.value.length : p.value) e.sample = p;
        if (!p.complex) for (const v of Array.isArray(p.value) ? p.value : [p.value]) if (v) e.values.set(v, (e.values.get(v) ?? 0) + 1);
        out.set(p.key, e);
      }
    }
    return out;
  });
  const list = createMemo(() => {
    const s = q().trim().toLowerCase();
    return [...all().values()].filter((e) => !s || e.key.toLowerCase().includes(s)).sort((a, b) => (sort() === "count" ? b.count - a.count : 0) || a.key.localeCompare(b.key));
  });
  const values = (e: Entry) => [...e.values].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 60);
  const label = () => `${t("search-sort-label")}: ${t(sort() === "count" ? "tags-sort-count" : "tags-sort-name")}`;
  return (
    <Show when={ready() && !all().size} fallback={
      <>
        <div class="panel-pad search-bar">
          <input class="input" type="search" dir="auto" placeholder={t("props-filter")} aria-label={t("props-filter")} value={q()} onInput={(e) => setQ(e.currentTarget.value)} />
          <button class="icon-btn sort-btn" title={label()} aria-label={label()} onClick={() => setSort(sort() === "count" ? "name" : "count")}><ArrowUpDown /></button>
        </div>
        <ul class="tag-list">
          <For each={list()}>
            {(e) => (
              <li>
                <button class="tag-row prop-line" aria-expanded={open() === e.key} onClick={() => setOpen(open() === e.key ? null : e.key)}
                  onContextMenu={(ev) => openMenu(ev, [
                    { label: t("props-find-notes"), icon: <Search />, run: () => find(`[${e.key}]`) },
                    { label: t("prop-rename"), icon: <Pencil />, run: () => void renameProp(e.key) },
                  ])}>
                  <ChevronRight class="tag-caret flip-rtl" aria-hidden="true" />
                  <PropIcon p={e.sample} />
                  <span class="tag-name" dir="auto">{e.key}</span>
                  <span class="count">{e.count}</span>
                </button>
                <Show when={open() === e.key}>
                  <ul class="list tag-notes">
                    <li><button class="list-row inline" onClick={() => find(`[${e.key}]`)}><Search aria-hidden="true" /><span class="list-title">{t("props-find-notes")}</span><span class="count">{e.count}</span></button></li>
                    <For each={values(e)}>{([v, n]) => (
                      <li><button class="list-row inline" onClick={() => find(`[${e.key}:${quoted(v)}]`)}><span class="list-title" dir="auto">{v}</span><span class="count">{n}</span></button></li>
                    )}</For>
                  </ul>
                </Show>
              </li>
            )}
          </For>
        </ul>
      </>
    }><p class="empty">{t("props-none")}</p></Show>
  );
}
