// Links to and from a note: in the context panel, and under the note itself.
import { For, Show, createEffect, createMemo, createResource, createSignal, on } from "solid-js";
import { ArrowUpRight, ChevronRight, CircleDashed, Link2, Rows3 } from "lucide-solid";
import { announce } from "../a11y/announcer";
import { backend } from "../backend";
import { t } from "../i18n";
import { fileKind } from "../lib/attachments";
import { linkLines, linkMention, mentionLines, mentionsIn, type LineRef, type PlainMention } from "../lib/links";
import { aliasesOf, linkAliases, noteTitle } from "../lib/markdown";
import { linesAround } from "../lib/query";
import { noteAliases } from "../state/aliases";
import { isExcluded } from "../state/search";
import type { Mention, NoteLinks } from "../state/types";
import { contents, createNote, ensureLoaded, ensureLoadedMany, indexRev, markdownPaths, setContent, tree } from "../state/vault";
import { revealLine } from "./Editor";
import { noteItemMenu } from "./itemMenus";
import { SortButton, openFromPanel } from "./listParts";
import { followHref } from "./Reader";

const go = (path: string, line?: number) => { openFromPanel(path); if (line !== undefined) revealLine(path, line); };

async function linkIt(path: string, line: number, target: string) {
  await Promise.all([ensureLoaded(path), ensureLoaded(target)]);
  const next = linkMention(contents[path] ?? "", line, noteTitle(target), aliasesOf(contents[target] ?? ""));
  if (next === null) return;
  setContent(path, next);
  announce(t("announce-linked", { name: noteTitle(path) }));
}

type LinkSort = "name" | "name-desc" | "modified" | "modified-asc" | "created" | "created-asc";
const SORTS: { value: LinkSort; key: Parameters<typeof t>[0] }[] = [
  { value: "name", key: "sort-name-asc" }, { value: "name-desc", key: "sort-name-desc" }, { value: "modified", key: "sort-modified-new" },
  { value: "modified-asc", key: "sort-modified-old" }, { value: "created", key: "sort-created-new" }, { value: "created-asc", key: "sort-created-old" },
];
const [filter, setFilter] = createSignal("");
const [sort, setSort] = createSignal<LinkSort>("name");
const [context, setContext] = createSignal(false);

/** Notes in the panel's order, without the ones its filter leaves out. */
function arrange(items: Mention[]): Mention[] {
  const q = filter().trim().toLocaleLowerCase();
  const times = new Map(tree.notes.map((n) => [n.path, n]));
  const [key, down] = sort().split("-") as ["name" | "modified" | "created", string?];
  const dir = down ? -1 : 1;
  return items
    .filter((m) => !q || `${m.path}\n${m.snippet}`.toLocaleLowerCase().includes(q))
    .sort((a, b) => dir * (key === "name" ? noteTitle(a.path).localeCompare(noteTitle(b.path), undefined, { numeric: true }) : (times.get(b.path)?.[key] ?? 0) - (times.get(a.path)?.[key] ?? 0)));
}

/** Longer lists start with this many notes; the rest come on request. */
const PAGE = 60;

function MentionList(props: { title: string; items: Mention[]; lines: (path: string) => LineRef[]; linkTo?: string }) {
  const [limit, setLimit] = createSignal(PAGE);
  const [closed, setClosed] = createSignal<ReadonlySet<string>>(new Set<string>());
  const list = createMemo(() => arrange(props.items));
  const flip = (p: string) => { const s = new Set(closed()); if (!s.delete(p)) s.add(p); setClosed(s); };
  // Every line that links here needs the notes' texts; the first line is known without them.
  const [ready] = createResource(() => ({ rev: indexRev(), paths: list().slice(0, limit()).map((m) => m.path) }), async ({ paths }) => { await ensureLoadedMany(paths); return true; });
  const lines = (m: Mention): LineRef[] => { const all = ready.latest ? props.lines(m.path) : []; return all.length ? all : [{ line: m.line, text: m.snippet }]; };
  return (
    <section class="ctx-section">
      <h3 class="section-title">{props.title} <span class="count">{list().length}</span></h3>
      <Show when={list().length} fallback={<p class="empty sm">{t("links-none")}</p>}>
        <ul class="list">
          <For each={list().slice(0, limit())}>
            {(m) => (
              <li class="search-hit">
                <div class="search-hit-head">
                  <button class="icon-btn xs" aria-expanded={!closed().has(m.path)} aria-label={t("search-show-lines", { name: noteTitle(m.path) })} onClick={() => flip(m.path)}><ChevronRight class="tag-caret flip-rtl" classList={{ open: !closed().has(m.path) }} /></button>
                  <button class="list-row" onClick={() => go(m.path, m.line)} onContextMenu={(e) => noteItemMenu(e, m.path)}>
                    <span class="list-title" dir="auto">{noteTitle(m.path)}</span>
                  </button>
                </div>
                <Show when={!closed().has(m.path)}>
                  <ul class="line-matches">
                    <For each={lines(m)}>
                      {(l) => (
                        <li class="mention">
                          <button class="line-match" onClick={() => go(m.path, l.line)}>
                            <Show when={context() && ready.latest} fallback={<span class="list-snippet" dir="auto">{l.text}</span>}>
                              <span class="match-context">
                                <For each={linesAround(contents[m.path] ?? "", l.line, 2).filter((x) => x.text.trim())}>{(x) => <span classList={{ muted: x.line !== l.line }} dir="auto">{x.text.slice(0, 600)}</span>}</For>
                              </span>
                            </Show>
                          </button>
                          <Show when={props.linkTo}>
                            <button class="btn sm link-btn" title={t("action-link")} aria-label={`${t("action-link")}: ${noteTitle(m.path)}`} onClick={() => void linkIt(m.path, l.line, props.linkTo!)}>
                              <Link2 aria-hidden="true" />{t("action-link")}
                            </button>
                          </Show>
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
              </li>
            )}
          </For>
        </ul>
        <Show when={list().length > limit()}><button class="btn sm ghost tag-more" onClick={() => setLimit(limit() + PAGE * 3)}>{t("search-more")}</button></Show>
      </Show>
    </section>
  );
}

const EMPTY_LINKS: NoteLinks = { backlinks: [], outgoing: [], unlinked: [] };

function useLinks(path: () => string) {
  const [links] = createResource(() => ({ path: path(), rev: indexRev() }), async ({ path }) => { await ensureLoaded(path); return backend.links(path); }, { initialValue: EMPTY_LINKS });
  const get = () => links.latest ?? EMPTY_LINKS;
  const names = createMemo(() => [noteTitle(path()), ...aliasesOf(contents[path()] ?? "")]);
  return {
    get,
    backlinks: () => get().backlinks,
    unlinked: () => get().unlinked.filter((m) => !isExcluded(m.path)),
    linkLines: (from: string) => linkLines(contents[from] ?? "", from, path(), markdownPaths(), linkAliases()),
    mentionLines: (from: string) => mentionLines(contents[from] ?? "", names()),
  };
}

function Tools() {
  return (
    <div class="search-bar links-tools">
      <input class="input" type="search" dir="auto" placeholder={t("links-filter")} aria-label={t("links-filter")} value={filter()} onInput={(e) => setFilter(e.currentTarget.value)} />
      <button class="icon-btn sort-btn" aria-pressed={context()} title={t("search-context")} aria-label={t("search-context")} onClick={() => setContext(!context())}><Rows3 /></button>
      <SortButton value={sort()} options={SORTS.map((s) => ({ value: s.value, label: t(s.key) }))} onChange={setSort} />
    </div>
  );
}

/** A linked file that is not a note, such as a base or a canvas: the link then opens it instead of making a note. */
function fileAt(target: string): string | null {
  const want = target.split("#")[0].trim().toLowerCase();
  if (!/\.(?!md$)\w+$/.test(want) || /^(image|audio|video)$/.test(fileKind(want) ?? "")) return null;
  const all = [...tree.notes, ...(tree.files ?? [])].map((f) => f.path);
  return all.find((p) => p.toLowerCase() === want) ?? all.find((p) => p.toLowerCase().endsWith(`/${want.split("/").pop()}`)) ?? null;
}

export function LinksPanel(props: { path: string }) {
  const links = useLinks(() => props.path);
  // Embedded images, audio and video are files, not notes to create.
  const out = () => links.get().outgoing.map((o) => (o.path ? o : { ...o, path: fileAt(o.target) })).filter((o) => (o.path || !/^(image|audio|video)$/.test(fileKind(o.target) ?? "")) && (!filter().trim() || o.target.toLocaleLowerCase().includes(filter().trim().toLocaleLowerCase())));
  // Other notes this one names without a link; worked out a moment after typing stops.
  const [plain, setPlain] = createSignal<PlainMention[]>([]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  createEffect(on(() => [props.path, contents[props.path], indexRev()] as const, ([path, src]) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const linked = new Set(links.get().outgoing.map((o) => o.path));
      const names = [...markdownPaths().map((p) => ({ name: noteTitle(p), path: p })), ...noteAliases().flatMap((n) => n.aliases.map((name) => ({ name, path: n.path })))];
      setPlain(mentionsIn(src ?? "", path, names.filter((n) => !linked.has(n.path) && !isExcluded(n.path))));
    }, 400);
  }));
  return (
    <>
      <Tools />
      <MentionList title={t("links-backlinks")} items={links.backlinks()} lines={links.linkLines} />
      <section class="ctx-section">
        <h3 class="section-title">{t("links-outgoing")} <span class="count">{out().length}</span></h3>
        <Show when={out().length} fallback={<p class="empty sm">{t("links-none")}</p>}>
          <ul class="list">
            <For each={out()}>
              {(o) => (
                <li>
                  <button class="list-row inline" classList={{ unresolved: !o.path }} onClick={() => (o.path ? go(o.path) : /\.md$/i.test(o.target) ? followHref(encodeURI(o.target), props.path) : void createNote(o.target))} onContextMenu={(e) => o.path && noteItemMenu(e, o.path)}>
                    {o.path ? <ArrowUpRight class="flip-rtl" aria-hidden="true" /> : <CircleDashed aria-hidden="true" />}
                    <span class="list-title" dir="auto">{o.target}</span>
                  </button>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </section>
      <Show when={plain().length}>
        <section class="ctx-section">
          <h3 class="section-title">{t("links-here-unlinked")} <span class="count">{plain().length}</span></h3>
          <ul class="list">
            <For each={plain()}>
              {(m) => (
                <li class="mention">
                  <button class="list-row" onClick={() => go(props.path, m.line)} onContextMenu={(e) => noteItemMenu(e, m.path)}>
                    <span class="list-title" dir="auto">{noteTitle(m.path)}</span>
                    <span class="list-snippet" dir="auto">{m.text}</span>
                  </button>
                  <button class="btn sm link-btn" title={t("action-link")} aria-label={`${t("action-link")}: ${noteTitle(m.path)}`} onClick={() => void linkIt(props.path, m.line, m.path)}>
                    <Link2 aria-hidden="true" />{t("action-link")}
                  </button>
                </li>
              )}
            </For>
          </ul>
        </section>
      </Show>
      <MentionList title={t("links-unlinked")} items={links.unlinked()} lines={links.mentionLines} linkTo={props.path} />
    </>
  );
}

/** Backlinks under the note's own text. */
export function NoteBacklinks(props: { path: string }) {
  const links = useLinks(() => props.path);
  return (
    <footer class="note-backlinks">
      <Show when={links.backlinks().length + links.unlinked().length > 5}><Tools /></Show>
      <MentionList title={t("links-backlinks")} items={links.backlinks()} lines={links.linkLines} />
      <Show when={links.unlinked().length}><MentionList title={t("links-unlinked")} items={links.unlinked()} lines={links.mentionLines} linkTo={props.path} /></Show>
    </footer>
  );
}
