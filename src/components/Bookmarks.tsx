// Bookmarks: save links and quick ideas in a second, see them with a preview,
// tag, star and archive them, keep a page's text for reading offline, write
// notes on each one, and turn any of them into a real note in the folder the
// note system uses (PARA Resources, Zettelkasten Literature, or any folder).
import { For, Show, createMemo, createSignal, onMount } from "solid-js";
import {
  Archive, ArchiveRestore, Bookmark as BookmarkIcon, BookOpen, Ellipsis, ExternalLink, FilePlus2, LayoutGrid, Link2, List, RefreshCw,
  Search, Star, StickyNote, Trash2, X,
} from "lucide-solid";
import { t, type MessageKey } from "../i18n";
import { backend } from "../backend";
import { renderMarkdown } from "../lib/markdown";
import type { Bookmark } from "../core/bookmarks";
import {
  bookmarkAt, bookmarkIntoNote, bookmarkTags, bookmarks, bookmarksFolder, deleteBookmark, keepPageText, loadBookmarks, noteDestinations,
  refreshPreview, updateBookmark,
} from "../state/bookmarks";
import { appDoc } from "../state/persist";
import { CaptureBar, openPath, setOpenPath } from "./BookmarkCapture";
import { askConfirm, toast } from "../state/ui";
import { openMenu } from "./ContextMenu";
import { Modal } from "./Modal";

type Filter = "inbox" | "favorites" | "all" | "archive";
const FILTERS: Filter[] = ["inbox", "favorites", "all", "archive"];
const view = appDoc<{ filter: Filter; layout: "grid" | "list"; dest: string }>("bookmarks-view", () => ({ filter: "inbox", layout: "grid", dest: "" }));

function Thumb(props: { b: Bookmark }) {
  const [broken, setBroken] = createSignal(false);
  return (
    <Show when={props.b.image && !broken()} fallback={<div class="bm-thumb empty" classList={{ note: props.b.kind === "text" }} aria-hidden="true">{props.b.kind === "text" ? <StickyNote /> : <Link2 />}</div>}>
      <img class="bm-thumb" src={props.b.image} alt="" loading="lazy" referrerpolicy="no-referrer" onError={() => setBroken(true)} />
    </Show>
  );
}

function menuFor(b: Bookmark, e: MouseEvent) {
  openMenu(e, [
    { label: t("bm-details"), icon: <BookOpen />, run: () => setOpenPath(b.path) },
    ...(b.url ? [{ label: t("bm-open-link"), icon: <ExternalLink />, run: () => void backend.openUrl(b.url!) }] : []),
    { label: b.favorite ? t("bm-unstar") : t("bm-star"), icon: <Star />, run: () => updateBookmark(b.path, { favorite: !b.favorite }) },
    { label: b.archived ? t("bm-unarchive") : t("bm-archive"), icon: b.archived ? <ArchiveRestore /> : <Archive />, run: () => updateBookmark(b.path, { archived: !b.archived, unread: b.archived ? b.unread : false }) },
    ...(b.url ? [
      { label: t("bm-refresh"), icon: <RefreshCw />, sep: true, run: () => void refreshPreview(b.path).then((ok) => { if (!ok) toast(t("bm-offline"), true); }) },
      { label: t("bm-keep-text"), icon: <BookOpen />, run: () => void keepPageText(b.path).then((ok) => toast(ok ? t("bm-kept") : t("bm-offline"), !ok)) },
    ] : []),
    { label: t("bm-into-note"), icon: <FilePlus2 />, sep: !b.url, run: () => setOpenPath(b.path) },
    { label: t("action-delete"), icon: <Trash2 />, danger: true, sep: true, run: () => void remove(b) },
  ]);
}

async function remove(b: Bookmark) {
  if (await askConfirm(t("bm-delete-title"), t("bm-delete-body", { name: b.title }), t("action-delete"))) {
    await deleteBookmark(b.path);
    if (openPath() === b.path) setOpenPath(null);
  }
}

function Card(props: { b: Bookmark }) {
  const b = () => props.b;
  return (
    <article class="bm-card" classList={{ unread: b().unread && !b().archived }} onContextMenu={(e) => { e.preventDefault(); menuFor(b(), e); }}>
      <button class="bm-open" onClick={() => setOpenPath(b().path)} aria-label={b().title}>
        <Thumb b={b()} />
        <div class="bm-text">
          <h3 dir="auto">{b().title}</h3>
          <Show when={b().site}><span class="bm-site" dir="ltr">{b().site}</span></Show>
          <Show when={b().description || (b().kind === "text" && b().notes.trim() !== b().title)}><p class="bm-desc" dir="auto">{b().description || b().notes}</p></Show>
        </div>
      </button>
      <div class="bm-foot">
        <div class="bm-tags">
          <For each={b().tags.slice(0, 4)}>{(tg) => <span class="bm-tag" dir="auto">#{tg}</span>}</For>
          <Show when={b().pageText}><span class="bm-tag kept" title={t("bm-kept")}><BookOpen aria-label={t("bm-kept")} /></span></Show>
        </div>
        <button class="icon-btn sm" classList={{ on: b().favorite }} aria-pressed={b().favorite} title={b().favorite ? t("bm-unstar") : t("bm-star")} aria-label={b().favorite ? t("bm-unstar") : t("bm-star")} onClick={() => updateBookmark(b().path, { favorite: !b().favorite })}><Star /></button>
        <Show when={b().url}><button class="icon-btn sm" title={t("bm-open-link")} aria-label={t("bm-open-link")} onClick={() => void backend.openUrl(b().url!)}><ExternalLink /></button></Show>
        <button class="icon-btn sm" title={b().archived ? t("bm-unarchive") : t("bm-archive")} aria-label={b().archived ? t("bm-unarchive") : t("bm-archive")} onClick={() => updateBookmark(b().path, { archived: !b().archived, unread: b().archived ? b().unread : false })}>{b().archived ? <ArchiveRestore /> : <Archive />}</button>
        <button class="icon-btn sm" title={t("bm-more")} aria-label={t("bm-more")} onClick={(e) => menuFor(b(), e)}><Ellipsis /></button>
      </div>
    </article>
  );
}

function Details() {
  const b = createMemo(() => (openPath() ? bookmarkAt(openPath()!) : undefined));
  const [reading, setReading] = createSignal(false);
  const [busy, setBusy] = createSignal("");
  const [dest, setDest] = createSignal(view.state.dest || noteDestinations()[0] || "");
  const [tagText, setTagText] = createSignal("");
  const run = async (what: string, fn: () => Promise<boolean>, ok: MessageKey) => {
    setBusy(what);
    const done = await fn();
    setBusy("");
    toast(done ? t(ok) : t("bm-offline"), !done);
  };
  const addTags = () => {
    const more = tagText().split(/[,\s]+/).map((x) => x.replace(/^#/, "").trim()).filter(Boolean);
    if (!more.length || !b()) return;
    updateBookmark(b()!.path, { tags: [...new Set([...b()!.tags, ...more])] });
    setTagText("");
  };
  return (
    <Show when={b()} keyed>
      {(item) => (
        <Modal title={item.title} onClose={() => setOpenPath(null)} class="bm-details">
          <div class="stack">
            <Show when={item.image}><img class="bm-hero" src={item.image} alt="" referrerpolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = "none")} /></Show>
            <label class="field"><span>{t("bm-title")}</span>
              <input class="input" dir="auto" value={item.title} onChange={(e) => updateBookmark(item.path, { title: e.currentTarget.value.trim() || item.title })} />
            </label>
            <Show when={item.url}>
              <div class="bm-url row">
                <Link2 aria-hidden="true" />
                <a href={item.url} dir="ltr" onClick={(e) => { e.preventDefault(); void backend.openUrl(item.url!); }}>{item.url}</a>
              </div>
            </Show>
            <Show when={item.description}><p class="muted" dir="auto">{item.description}</p></Show>
            <div class="field">
              <span>{t("bm-tags")}</span>
              <div class="row wrap bm-tag-edit">
                <For each={item.tags}>
                  {(tg) => (
                    <span class="chip srs-source"><span dir="auto">#{tg}</span>
                      <button class="chip-x" aria-label={t("bm-remove-tag", { name: tg })} onClick={() => updateBookmark(item.path, { tags: item.tags.filter((x) => x !== tg) })}><X /></button>
                    </span>
                  )}
                </For>
                <input class="input sm" dir="auto" placeholder={t("bm-add-tag")} aria-label={t("bm-add-tag")} value={tagText()} onInput={(e) => setTagText(e.currentTarget.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTags(); } }} onBlur={addTags} />
              </div>
            </div>
            <label class="field"><span>{t("bm-notes")}</span>
              <textarea class="input" rows="5" dir="auto" placeholder={t("bm-notes-placeholder")} value={item.notes} onChange={(e) => updateBookmark(item.path, { notes: e.currentTarget.value })} />
            </label>
            <div class="row wrap">
              <Show when={item.url}>
                <button class="btn sm" onClick={() => void backend.openUrl(item.url!)}><ExternalLink />{t("bm-open-link")}</button>
                <button class="btn sm" disabled={!!busy()} onClick={() => void run("text", () => keepPageText(item.path), "bm-kept")}><BookOpen />{busy() === "text" ? t("bm-working") : item.pageText ? t("bm-keep-again") : t("bm-keep-text")}</button>
                <button class="btn sm" disabled={!!busy()} onClick={() => void run("meta", () => refreshPreview(item.path), "bm-refreshed")}><RefreshCw />{t("bm-refresh")}</button>
              </Show>
              <button class="btn sm" onClick={() => updateBookmark(item.path, { favorite: !item.favorite })}><Star />{item.favorite ? t("bm-unstar") : t("bm-star")}</button>
              <button class="btn sm" onClick={() => updateBookmark(item.path, { archived: !item.archived, unread: item.archived ? item.unread : false })}>{item.archived ? <ArchiveRestore /> : <Archive />}{item.archived ? t("bm-unarchive") : t("bm-archive")}</button>
              <button class="btn sm danger" onClick={() => void remove(item)}><Trash2 />{t("action-delete")}</button>
            </div>
            <Show when={item.pageText}>
              <button class="btn ghost sm bm-read-toggle" aria-expanded={reading()} onClick={() => setReading(!reading())}><BookOpen />{reading() ? t("bm-hide-text") : t("bm-read-text")}</button>
              <Show when={reading()}><div class="bm-reader markdown-body" dir="auto" innerHTML={renderMarkdown(item.pageText)} /></Show>
            </Show>
            <section class="bm-into">
              <h4>{t("bm-into-note")}</h4>
              <p class="muted sm">{t("bm-into-note-hint")}</p>
              <div class="row">
                <select class="select" value={dest()} onChange={(e) => { const v = e.currentTarget.value; setDest(v); view.update((s) => { s.dest = v; }); }} aria-label={t("bm-into-folder")}>
                  <For each={noteDestinations()}>{(f) => <option value={f}>{f || t("bm-vault-root")}</option>}</For>
                </select>
                <button class="btn primary sm" onClick={() => void bookmarkIntoNote(item.path, dest()).then((p) => { if (p) { toast(t("bm-made-note")); setOpenPath(null); } })}><FilePlus2 />{t("bm-make-note")}</button>
              </div>
            </section>
          </div>
        </Modal>
      )}
    </Show>
  );
}

export default function Bookmarks() {
  const [query, setQuery] = createSignal("");
  const [tag, setTag] = createSignal<string | null>(null);
  onMount(() => void loadBookmarks());
  const counts = createMemo(() => {
    const all = bookmarks();
    return {
      inbox: all.filter((b) => !b.archived && b.unread).length,
      favorites: all.filter((b) => b.favorite).length,
      all: all.filter((b) => !b.archived).length,
      archive: all.filter((b) => b.archived).length,
    };
  });
  const shown = createMemo(() => {
    const q = query().trim().toLocaleLowerCase();
    const f = view.state.filter;
    return bookmarks().filter((b) => {
      if (f === "inbox" && (b.archived || !b.unread)) return false;
      if (f === "favorites" && !b.favorite) return false;
      if (f === "all" && b.archived) return false;
      if (f === "archive" && !b.archived) return false;
      if (tag() && !b.tags.includes(tag()!)) return false;
      if (!q) return true;
      return [b.title, b.url, b.description, b.site, b.notes, b.tags.join(" "), b.pageText.slice(0, 20000)].some((x) => x?.toLocaleLowerCase().includes(q));
    });
  });
  return (
    <div class="bookmarks page">
      <header class="page-head">
        <h1>{t("view-bookmarks")}</h1>
        <div class="segmented" role="tablist" aria-label={t("bm-show")}>
          <For each={FILTERS}>
            {(f) => (
              <button role="tab" aria-selected={view.state.filter === f} onClick={() => view.update((s) => { s.filter = f; })}>
                <span class="seg-label">{t(`bm-filter-${f}` as MessageKey)}</span><span class="bm-count">{counts()[f]}</span>
              </button>
            )}
          </For>
        </div>
        <div class="segmented" role="radiogroup" aria-label={t("bm-layout")}>
          <button role="radio" aria-checked={view.state.layout === "grid"} title={t("bm-layout-grid")} aria-label={t("bm-layout-grid")} onClick={() => view.update((s) => { s.layout = "grid"; })}><LayoutGrid /></button>
          <button role="radio" aria-checked={view.state.layout === "list"} title={t("bm-layout-list")} aria-label={t("bm-layout-list")} onClick={() => view.update((s) => { s.layout = "list"; })}><List /></button>
        </div>
      </header>
      <CaptureBar />
      <div class="bm-filters row wrap">
        <label class="fm-input bm-search">
          <Search aria-hidden="true" />
          <input class="input" type="search" dir="auto" placeholder={t("bm-search")} aria-label={t("bm-search")} value={query()} onInput={(e) => setQuery(e.currentTarget.value)} />
        </label>
        <Show when={bookmarkTags().length}>
          <div class="bm-tag-row" role="group" aria-label={t("bm-tags")}>
            <For each={bookmarkTags().slice(0, 16)}>
              {(x) => <button class="chip" aria-pressed={tag() === x.tag} onClick={() => setTag(tag() === x.tag ? null : x.tag)} dir="auto">#{x.tag} <span class="count">{x.count}</span></button>}
            </For>
          </div>
        </Show>
      </div>
      <Show when={shown().length} fallback={
        <div class="empty-state"><BookmarkIcon /><p>{bookmarks().length ? t("bm-none-here") : t("bm-empty")}</p><p class="muted sm">{t("bm-folder-hint", { name: bookmarksFolder() })}</p></div>
      }>
        <div class={view.state.layout === "grid" ? "bm-grid" : "bm-list"}>
          <For each={shown()}>{(b) => <Card b={b} />}</For>
        </div>
      </Show>
      <Details />
    </div>
  );
}
