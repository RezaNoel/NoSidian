// The vault's tags, as a list or a tree.
import { For, Show, createMemo, createResource, createRoot, createSignal } from "solid-js";
import { ChevronRight, Hash, ListTree } from "lucide-solid";
import { t } from "../i18n";
import { backend } from "../backend";
import { indexRev } from "../state/vault";
import type { TagCount } from "../state/types";
import { tagMenu } from "./itemMenus";
import { NoteLink, SortButton } from "./listParts";

type TagSort = "count" | "name";
const [tagTree, setTagTree] = createRoot(() => createSignal(true));
/** Parents of nested tags that are open. */
const [openTags, setOpenTags] = createRoot(() => createSignal<ReadonlySet<string>>(new Set()));

interface TagNode { tag: string; name: string; count: number; paths: string[]; depth: number; kids: number }
const TAG_PAGE = 40;

/** Tags as a searchable list; each tag opens in place to show its notes, so the list never grows above the notes you are looking at. */
export function TagsPanel(props: { embedded?: boolean }) {
  const [open, setOpen] = createSignal<string | null>(null);
  const [q, setQ] = createSignal("");
  const [sort, setSort] = createSignal<TagSort>("count");
  const [all, setAll] = createSignal(false);
  const [tags] = createResource(() => indexRev() + 1, () => backend.tags(), { initialValue: [] as TagCount[] });
  const max = createMemo(() => tags().reduce((m, x) => Math.max(m, x.count), 1));
  const list = createMemo(() => {
    const s = q().trim().replace(/^#/, "").toLowerCase();
    const xs = tags().filter((x) => !s || x.tag.toLowerCase().includes(s));
    return [...xs].sort((a, b) => (sort() === "count" ? b.count - a.count || a.tag.localeCompare(b.tag) : a.tag.localeCompare(b.tag)));
  });
  /** Nested tags under their parents (`#work/calls` in `#work`); a parent counts every note under it once. */
  const rows = createMemo((): TagNode[] => {
    const plain = list().map((x): TagNode => ({ ...x, name: x.tag, depth: 0, kids: 0 }));
    if (!tagTree() || q().trim() || !tags().some((x) => x.tag.includes("/"))) return plain;
    const nodes = new Map<string, TagNode & { all: Set<string>; children: string[] }>();
    const node = (tag: string): TagNode & { all: Set<string>; children: string[] } => {
      const key = tag.toLowerCase();
      let n = nodes.get(key);
      if (n) return n;
      n = { tag, name: tag.split("/").pop()!, count: 0, paths: [], depth: tag.split("/").length - 1, kids: 0, all: new Set(), children: [] };
      nodes.set(key, n);
      const up = tag.includes("/") ? tag.slice(0, tag.lastIndexOf("/")) : "";
      if (up) node(up).children.push(key);
      return n;
    };
    for (const x of tags()) {
      const own = node(x.tag);
      own.paths = x.paths;
      for (let at = x.tag; at; at = at.includes("/") ? at.slice(0, at.lastIndexOf("/")) : "") for (const p of x.paths) node(at).all.add(p);
    }
    for (const n of nodes.values()) { n.count = n.all.size; n.paths = [...n.all]; n.kids = n.children.length; }
    const order = (keys: string[]) => keys.map((k) => nodes.get(k)!).sort((a, b) => (sort() === "count" ? b.count - a.count : 0) || a.name.localeCompare(b.name));
    const out: TagNode[] = [];
    const walk = (keys: string[]) => { for (const n of order(keys)) { out.push(n); if (openTags().has(n.tag)) walk(n.children); } };
    walk([...nodes].filter(([k]) => !k.includes("/")).map(([k]) => k));
    return out;
  });
  const flip = (tag: string) => { const s = new Set(openTags()); if (!s.delete(tag)) s.add(tag); setOpenTags(s); };
  const shown = () => (all() || q().trim() ? rows() : rows().slice(0, TAG_PAGE));
  return (
    <div classList={{ panel: !props.embedded }}>
      <Show when={!props.embedded}><div class="panel-head"><h2 class="section-title">{t("tab-tags")}</h2><span class="muted sm">{tags().length}</span></div></Show>
      <Show when={tags().length} fallback={<p class="empty">{t("no-tags")}</p>}>
        <div class="panel-pad search-bar">
          <input class="input" type="search" dir="auto" placeholder={t("tags-filter")} aria-label={t("tags-filter")} value={q()} onInput={(e) => setQ(e.currentTarget.value)} />
          <button class="icon-btn sort-btn" aria-pressed={tagTree()} title={t("tags-nested")} aria-label={t("tags-nested")} onClick={() => setTagTree(!tagTree())}><ListTree /></button>
          <SortButton value={sort()} options={[{ value: "count" as TagSort, label: t("tags-sort-count") }, { value: "name" as TagSort, label: t("tags-sort-name") }]} onChange={setSort} />
        </div>
        <ul class="tag-list">
          <For each={shown()} fallback={<li class="empty">{t("no-results")}</li>}>
            {(tag) => (
              <li style={{ "--depth": tag.depth }} class="tag-node">
                <Show when={tag.kids}><button class="icon-btn xs tag-kids" aria-expanded={openTags().has(tag.tag)} aria-label={`${t("tags-nested")}: ${tag.tag}`} onClick={() => flip(tag.tag)}><ChevronRight class="tag-caret flip-rtl" aria-hidden="true" /></button></Show>
                <button class="tag-row" aria-expanded={open() === tag.tag} onClick={() => setOpen(open() === tag.tag ? null : tag.tag)} onContextMenu={(e) => tagMenu(e, tag.tag)}>
                  <ChevronRight class="tag-caret flip-rtl" aria-hidden="true" />
                  <Hash aria-hidden="true" />
                  <span class="tag-name" dir="auto" title={tag.tag}>{tag.name}</span>
                  <span class="tag-bar" aria-hidden="true"><span style={{ width: `${Math.max(8, (tag.count / max()) * 100)}%` }} /></span>
                  <span class="count">{tag.count}</span>
                </button>
                <Show when={open() === tag.tag}>
                  <ul class="list tag-notes"><For each={tag.paths}>{(p) => <NoteLink path={p} />}</For></ul>
                </Show>
              </li>
            )}
          </For>
        </ul>
        <Show when={!all() && !q().trim() && rows().length > TAG_PAGE}>
          <button class="btn sm ghost tag-more" onClick={() => setAll(true)}>{t("tags-show-all", { n: rows().length })}</button>
        </Show>
      </Show>
    </div>
  );
}
