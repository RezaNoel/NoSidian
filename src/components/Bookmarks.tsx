// Bookmarks: save links, ideas, pictures and files in a second (paste, type,
// drop or pick), see each one as a preview with its name and the day it was
// saved, sort them with stars, tags and lists, select many to change them at
// once, keep a page's text for reading offline, and turn any of them into a
// real note in the folder the note system uses.
import { For, Show, createMemo, createResource, createSignal, onCleanup, onMount, type JSX } from "solid-js";
import {
  Archive, ArchiveRestore, Bookmark as BookmarkIcon, BookOpen, Check, CheckCheck, Ellipsis, ExternalLink, File as FileIcon, FilePlus2, Hash, Image as ImageIcon,
  Copy, LayoutGrid, Link2, List, ListPlus, MailOpen, Paperclip, RefreshCw, Search, Star, StickyNote, Trash2, Upload, X,
} from "lucide-solid";
import { locale, t, type MessageKey } from "../i18n";
import { backend } from "../backend";
import { renderMarkdown } from "../lib/markdown";
import { blobUrl } from "../lib/attachments";
import { savedDate, type Bookmark, type BookmarkKind } from "../core/bookmarks";
import {
  bookmarkAt, bookmarkIntoNote, bookmarkLists, bookmarkTags, bookmarks, bookmarksFolder, deleteBookmark, deleteBookmarks, duplicates, keepPageText, loadBookmarks,
  mergeDuplicates, noteDestinations, refreshPreview, updateBookmark, updateBookmarks,
} from "../state/bookmarks";
import { appDoc } from "../state/persist";
import { hasOsFiles } from "../state/dropFiles";
import { openNote } from "../state/vault";
import { CaptureBar, captureFiles, clipboardFiles, openPath, pickBookmarkFiles, setOpenPath } from "./BookmarkCapture";
import { askConfirm, askText, toast } from "../state/ui";
import { openMenu, type MenuItem } from "./ContextMenu";
import { Modal } from "./Modal";

type Filter = "inbox" | "favorites" | "all" | "archive";
type KindFilter = "any" | BookmarkKind;
const FILTERS: Filter[] = ["inbox", "favorites", "all", "archive"];
const KINDS: KindFilter[] = ["any", "link", "text", "image", "file"];
const view = appDoc<{ filter: Filter; layout: "grid" | "list"; dest: string; kind?: KindFilter }>("bookmarks-view", () => ({ filter: "inbox", layout: "grid", dest: "" }));

const KIND_ICON: Record<BookmarkKind, () => JSX.Element> = {
  link: () => <Link2 aria-hidden="true" />,
  text: () => <StickyNote aria-hidden="true" />,
  image: () => <ImageIcon aria-hidden="true" />,
  file: () => <FileIcon aria-hidden="true" />,
};

/** "Today, 14:05", "Yesterday", "3 Dec", "3 Dec 2025". */
function whenText(saved: string): string {
  const d = savedDate(saved);
  if (!d) return "";
  const now = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  const time = d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  if (diff === 0) return t("bm-today-at", { time });
  if (diff === 1) return t("bm-yesterday");
  return d.toLocaleDateString(locale(), d.getFullYear() === now.getFullYear() ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
}
const fullDate = (saved: string) => savedDate(saved)?.toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" }) ?? "";

/** The vault file or web address of the bookmark's picture, as something an <img> can show. */
function useImage(b: () => Bookmark) {
  const [url] = createResource(() => b().image, (src) => (/^(https?:|data:)/i.test(src) ? Promise.resolve(src) : blobUrl(src).catch(() => "")));
  return url;
}

/** The preview on a card: the page's picture, the image itself, a PDF's first page, or a tile for ideas and other files. */
function Thumb(props: { b: Bookmark; big?: boolean }) {
  const [broken, setBroken] = createSignal(false);
  const url = useImage(() => props.b);
  const ext = () => (props.b.file?.split(".").pop() ?? "").toUpperCase();
  return (
    <Show when={props.b.image && url() && !broken()} fallback={
      <Show when={props.b.kind === "text"} fallback={
        <div class={`bm-thumb tile k-${props.b.kind}`} aria-hidden="true">
          {KIND_ICON[props.b.kind]()}
          <span dir="ltr">{props.b.kind === "file" ? ext() : props.b.site?.slice(0, 28)}</span>
        </div>
      }>
        <div class="bm-thumb paper" aria-hidden="true"><p dir="auto">{props.b.notes.slice(0, 220)}</p></div>
      </Show>
    }>
      <img class="bm-thumb" classList={{ contain: props.b.kind === "image" && props.big }} src={url()!} alt="" loading="lazy" draggable={false} referrerpolicy="no-referrer" onError={() => setBroken(true)} />
    </Show>
  );
}

/** Open what the bookmark points to: the page, or the kept file inside NoSidian. */
function openTarget(b: Bookmark) {
  if (b.file) openNote(b.file);
  else if (b.url) void backend.openUrl(b.url);
  else setOpenPath(b.path);
}
const canOpen = (b: Bookmark) => !!(b.url || b.file);

function menuFor(b: Bookmark, e: MouseEvent) {
  openMenu(e, [
    { label: t("bm-details"), icon: <BookOpen />, run: () => setOpenPath(b.path) },
    ...(canOpen(b) ? [{ label: b.file ? t("bm-open-file") : t("bm-open-link"), icon: <ExternalLink />, run: () => openTarget(b) }] : []),
    { label: b.favorite ? t("bm-unstar") : t("bm-star"), icon: <Star />, run: () => updateBookmark(b.path, { favorite: !b.favorite }) },
    { label: b.archived ? t("bm-unarchive") : t("bm-archive"), icon: b.archived ? <ArchiveRestore /> : <Archive />, run: () => updateBookmark(b.path, { archived: !b.archived, unread: b.archived ? b.unread : false }) },
    { label: t("bm-select"), icon: <Check />, run: () => toggleSelect(b.path) },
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

// ---------- Selection (bulk edit) ----------
const [selected, setSelected] = createSignal<string[]>([]);
const isSelected = (p: string) => selected().includes(p);
function toggleSelect(p: string) { setSelected(isSelected(p) ? selected().filter((x) => x !== p) : [...selected(), p]); }
const clearSelection = () => setSelected([]);

/** Add the chosen bookmarks to a list: an existing one or a new one. */
function listMenu(ev: MouseEvent, paths: string[]) {
  const items: MenuItem[] = bookmarkLists().map((l) => ({ label: l.list, icon: <List />, run: () => updateBookmarks(paths, (b) => ({ lists: [...new Set([...b.lists, l.list])] })) }));
  items.push({ label: t("bm-list-new"), icon: <ListPlus />, sep: items.length > 0, run: async () => {
    const name = (await askText(t("bm-list-new"), "", t("action-add")))?.trim();
    if (name) updateBookmarks(paths, (b) => ({ lists: [...new Set([...b.lists, name])] }));
  } });
  openMenu(ev, items);
}

async function tagMany(paths: string[]) {
  const v = await askText(t("bm-tag-selected"), "", t("action-add"));
  const more = (v ?? "").split(/[,\s]+/).map((x) => x.replace(/^#/, "").trim()).filter(Boolean);
  if (more.length) updateBookmarks(paths, (b) => ({ tags: [...new Set([...b.tags, ...more])] }));
}

function BulkBar(props: { visible: string[] }) {
  const items = () => selected().map((p) => bookmarkAt(p)).filter((b): b is Bookmark => !!b);
  const allStarred = () => items().every((b) => b.favorite);
  const allArchived = () => items().every((b) => b.archived);
  const removeAll = async () => {
    if (!(await askConfirm(t("bm-delete-many-title", { count: items().length }), t("bm-delete-many-body"), t("action-delete")))) return;
    await deleteBookmarks(selected());
    clearSelection();
  };
  const more = (ev: MouseEvent) => openMenu(ev, [
    { label: t("bm-mark-read"), icon: <MailOpen />, run: () => updateBookmarks(selected(), () => ({ unread: false })) },
    { label: t("bm-mark-unread"), icon: <BookmarkIcon />, run: () => updateBookmarks(selected(), () => ({ unread: true, archived: false })) },
    ...(bookmarkLists().length ? [{ label: t("bm-list-remove"), icon: <X />, sep: true, run: () => updateBookmarks(selected(), () => ({ lists: [] })) }] : []),
    { label: t("bm-tags-clear"), icon: <Hash />, run: () => updateBookmarks(selected(), () => ({ tags: [] })) },
    { label: t("action-delete"), icon: <Trash2 />, danger: true, sep: true, run: () => void removeAll() },
  ]);
  return (
    <Show when={selected().length}>
      <div class="bm-bulk" role="toolbar" aria-label={t("bm-selected", { count: selected().length })}>
        <button class="icon-btn sm" title={t("bm-select-none")} aria-label={t("bm-select-none")} onClick={clearSelection}><X /></button>
        <strong class="bm-bulk-count">{t("bm-selected", { count: selected().length })}</strong>
        <button class="btn ghost sm bm-bulk-all" title={props.visible.length === selected().length ? t("bm-select-none") : t("bm-select-all")} onClick={() => setSelected(props.visible.length === selected().length ? [] : [...props.visible])}><CheckCheck />{props.visible.length === selected().length ? t("bm-select-none") : t("bm-select-all")}</button>
        <span class="tb-fill" />
        <button class="btn sm" title={allStarred() ? t("bm-unstar") : t("bm-star")} onClick={() => updateBookmarks(selected(), () => ({ favorite: !allStarred() }))}><Star />{allStarred() ? t("bm-unstar") : t("bm-star")}</button>
        <button class="btn sm" title={allArchived() ? t("bm-unarchive") : t("bm-archive")} onClick={() => { const back = allArchived(); updateBookmarks(selected(), (b) => ({ archived: !back, unread: back ? b.unread : false })); clearSelection(); }}>{allArchived() ? <ArchiveRestore /> : <Archive />}{allArchived() ? t("bm-unarchive") : t("bm-archive")}</button>
        <button class="btn sm" title={t("bm-tag")} onClick={() => void tagMany(selected())}><Hash />{t("bm-tag")}</button>
        <button class="btn sm" title={t("bm-add-to-list")} aria-haspopup="menu" onClick={(e) => listMenu(e, selected())}><ListPlus />{t("bm-add-to-list")}</button>
        <button class="icon-btn sm" title={t("bm-more")} aria-label={t("bm-more")} aria-haspopup="menu" onClick={more}><Ellipsis /></button>
      </div>
    </Show>
  );
}

function Card(props: { b: Bookmark }) {
  const b = () => props.b;
  let pressTimer = 0;
  const click = (e: MouseEvent) => {
    if (selected().length || e.ctrlKey || e.metaKey || e.shiftKey) { e.preventDefault(); toggleSelect(b().path); return; }
    setOpenPath(b().path);
  };
  // Long press on phones starts selecting.
  const press = (e: PointerEvent) => {
    if (e.pointerType !== "touch") return;
    pressTimer = window.setTimeout(() => { pressTimer = -1; toggleSelect(b().path); navigator.vibrate?.(12); }, 480);
  };
  const release = (e: Event) => { if (pressTimer === -1) e.preventDefault(); window.clearTimeout(pressTimer); };
  const sub = () => [b().kind === "file" ? b().description : b().site, whenText(b().saved)].filter(Boolean).join(" · ");
  return (
    <article class="bm-card" classList={{ unread: b().unread && !b().archived, selected: isSelected(b().path), selecting: selected().length > 0 }}
      onContextMenu={(e) => { e.preventDefault(); menuFor(b(), e); }}>
      <div class="bm-media">
        <button class="bm-open" onClick={click} onPointerDown={press} onPointerUp={release} onPointerLeave={() => window.clearTimeout(pressTimer)} onPointerCancel={() => window.clearTimeout(pressTimer)} aria-label={b().title}>
          <Thumb b={b()} />
        </button>
        <label class="bm-check" title={t("bm-select")}>
          <input type="checkbox" checked={isSelected(b().path)} aria-label={t("bm-select-one", { name: b().title })} onChange={() => toggleSelect(b().path)} />
          <Check aria-hidden="true" />
        </label>
        <span class="bm-kind" title={t(`bm-kind-${b().kind}` as MessageKey)}>{KIND_ICON[b().kind]()}</span>
        <Show when={b().favorite}><span class="bm-fav" title={t("bm-filter-favorites")}><Star aria-hidden="true" /></span></Show>
      </div>
      <div class="bm-body">
        <button class="bm-name" onClick={click} dir="auto" title={b().title}>{b().title}</button>
        <span class="bm-sub" title={fullDate(b().saved)}><span dir="auto">{sub()}</span></span>
        <Show when={b().description && b().kind === "link"}><p class="bm-desc" dir="auto">{b().description}</p></Show>
        <Show when={b().tags.length || b().lists.length || b().pageText}>
          <div class="bm-tags">
            <For each={b().lists.slice(0, 2)}>{(l) => <span class="bm-tag list" dir="auto"><List aria-hidden="true" />{l}</span>}</For>
            <For each={b().tags.slice(0, 3)}>{(tg) => <span class="bm-tag" dir="auto">#{tg}</span>}</For>
            <Show when={b().pageText}><span class="bm-tag kept" title={t("bm-kept")}><BookOpen aria-label={t("bm-kept")} /></span></Show>
          </div>
        </Show>
      </div>
      <div class="bm-foot">
        <button class="icon-btn sm" classList={{ on: b().favorite }} aria-pressed={b().favorite} title={b().favorite ? t("bm-unstar") : t("bm-star")} aria-label={b().favorite ? t("bm-unstar") : t("bm-star")} onClick={() => updateBookmark(b().path, { favorite: !b().favorite })}><Star /></button>
        <Show when={canOpen(b())}><button class="icon-btn sm" title={b().file ? t("bm-open-file") : t("bm-open-link")} aria-label={b().file ? t("bm-open-file") : t("bm-open-link")} onClick={() => openTarget(b())}><ExternalLink /></button></Show>
        <button class="icon-btn sm" title={b().archived ? t("bm-unarchive") : t("bm-archive")} aria-label={b().archived ? t("bm-unarchive") : t("bm-archive")} onClick={() => updateBookmark(b().path, { archived: !b().archived, unread: b().archived ? b().unread : false })}>{b().archived ? <ArchiveRestore /> : <Archive />}</button>
        <button class="icon-btn sm" title={t("bm-more")} aria-label={t("bm-more")} aria-haspopup="menu" onClick={(e) => menuFor(b(), e)}><Ellipsis /></button>
      </div>
    </article>
  );
}

/** Chips with an × and an input to add more (tags and lists). */
function ChipEdit(props: { values: string[]; onChange: (v: string[]) => void; label: string; placeholder: string; prefix?: string; icon?: JSX.Element }) {
  const [text, setText] = createSignal("");
  const add = () => {
    const more = text().split(props.prefix ? /[,\s]+/ : /,/).map((x) => x.replace(/^#/, "").trim()).filter(Boolean);
    if (!more.length) return;
    props.onChange([...new Set([...props.values, ...more])]);
    setText("");
  };
  return (
    <div class="row wrap bm-tag-edit">
      <For each={props.values}>
        {(v) => (
          <span class="chip srs-source">{props.icon}<span dir="auto">{props.prefix ?? ""}{v}</span>
            <button class="chip-x" aria-label={t("bm-remove-tag", { name: v })} onClick={() => props.onChange(props.values.filter((x) => x !== v))}><X /></button>
          </span>
        )}
      </For>
      <input class="input sm" dir="auto" placeholder={props.placeholder} aria-label={props.label} value={text()} onInput={(e) => setText(e.currentTarget.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} onBlur={add} />
    </div>
  );
}

function Details() {
  const b = createMemo(() => (openPath() ? bookmarkAt(openPath()!) : undefined));
  const [reading, setReading] = createSignal(false);
  const [busy, setBusy] = createSignal("");
  const [dest, setDest] = createSignal(view.state.dest || noteDestinations()[0] || "");
  const run = async (what: string, fn: () => Promise<boolean>, ok: MessageKey) => {
    setBusy(what);
    const done = await fn();
    setBusy("");
    toast(done ? t(ok) : t("bm-offline"), !done);
  };
  return (
    <Show when={b()} keyed>
      {(item) => {
        const more = (e: MouseEvent) => openMenu(e, [
          ...(item.url ? [
            { label: t("bm-refresh"), icon: <RefreshCw />, run: () => void run("meta", () => refreshPreview(item.path), "bm-refreshed") },
            { label: item.pageText ? t("bm-keep-again") : t("bm-keep-text"), icon: <BookOpen />, run: () => void run("text", () => keepPageText(item.path), "bm-kept") },
          ] : []),
          { label: item.unread ? t("bm-mark-read") : t("bm-mark-unread"), icon: <MailOpen />, run: () => updateBookmark(item.path, { unread: !item.unread }) },
          { label: t("action-delete"), icon: <Trash2 />, danger: true, sep: true, run: () => void remove(item) },
        ]);
        return (
          <Modal title={item.title} onClose={() => setOpenPath(null)} class="bm-details" hideTitle>
            <div class="stack">
              <Show when={item.image || item.kind === "text" || item.kind === "file"}>
                <button class="bm-hero" classList={{ [`k-${item.kind}`]: true }} title={canOpen(item) ? (item.file ? t("bm-open-file") : t("bm-open-link")) : undefined} onClick={() => canOpen(item) && openTarget(item)}>
                  <Thumb b={item} big />
                </button>
              </Show>
              <div class="bm-d-head">
                <span class="bm-d-kind">{KIND_ICON[item.kind]()}{item.kind === "file" ? [item.site, item.description].filter(Boolean).join(" · ") : t(`bm-kind-${item.kind}` as MessageKey)}<span class="muted" title={fullDate(item.saved)}>· {t("bm-saved-on", { date: fullDate(item.saved) || "-" })}</span></span>
                <input class="input bm-d-title" dir="auto" value={item.title} aria-label={t("bm-title")} onChange={(e) => updateBookmark(item.path, { title: e.currentTarget.value.trim() || item.title })} />
                <Show when={item.url}>
                  <div class="bm-url row">
                    <Link2 aria-hidden="true" />
                    <a href={item.url} dir="ltr" onClick={(e) => { e.preventDefault(); void backend.openUrl(item.url!); }}>{item.url}</a>
                  </div>
                </Show>
                <Show when={item.description && item.kind !== "file"}><p class="muted" dir="auto">{item.description}</p></Show>
              </div>
              <div class="bm-d-actions">
                <Show when={canOpen(item)}><button class="btn sm primary" onClick={() => openTarget(item)}><ExternalLink />{item.file ? t("bm-open-file") : t("bm-open-link")}</button></Show>
                <button class="btn sm" classList={{ on: item.favorite }} aria-pressed={item.favorite} onClick={() => updateBookmark(item.path, { favorite: !item.favorite })}><Star />{item.favorite ? t("bm-unstar") : t("bm-star")}</button>
                <button class="btn sm" onClick={() => updateBookmark(item.path, { archived: !item.archived, unread: item.archived ? item.unread : false })}>{item.archived ? <ArchiveRestore /> : <Archive />}{item.archived ? t("bm-unarchive") : t("bm-archive")}</button>
                <button class="btn sm" aria-haspopup="menu" onClick={(e) => listMenu(e, [item.path])}><ListPlus />{t("bm-add-to-list")}</button>
                <button class="icon-btn" title={t("bm-more")} aria-label={t("bm-more")} aria-haspopup="menu" disabled={!!busy()} onClick={more}><Ellipsis /></button>
              </div>
              <Show when={busy()}><p class="muted sm">{t("bm-working")}</p></Show>
              <div class="bm-d-grid">
                <div class="field"><span><Hash class="inline-ic" aria-hidden="true" />{t("bm-tags")}</span>
                  <ChipEdit values={item.tags} prefix="#" onChange={(v) => updateBookmark(item.path, { tags: v })} label={t("bm-add-tag")} placeholder={t("bm-add-tag")} />
                </div>
                <div class="field"><span><List class="inline-ic" aria-hidden="true" />{t("bm-lists")}</span>
                  <ChipEdit values={item.lists} onChange={(v) => updateBookmark(item.path, { lists: v })} label={t("bm-add-list")} placeholder={t("bm-add-list")} />
                </div>
              </div>
              <label class="field"><span>{t("bm-notes")}</span>
                <textarea class="input" rows="4" dir="auto" placeholder={t("bm-notes-placeholder")} value={item.notes} onChange={(e) => updateBookmark(item.path, { notes: e.currentTarget.value })} />
              </label>
              <Show when={item.pageText}>
                <button class="btn ghost sm bm-read-toggle" aria-expanded={reading()} onClick={() => setReading(!reading())}><BookOpen />{reading() ? t("bm-hide-text") : t("bm-read-text")}</button>
                <Show when={reading()}><div class="bm-reader markdown-body" dir="auto" innerHTML={renderMarkdown(item.pageText)} /></Show>
              </Show>
              <section class="bm-into">
                <h4><FilePlus2 class="inline-ic" aria-hidden="true" />{t("bm-into-note")}</h4>
                <p class="muted sm">{t("bm-into-note-hint")}</p>
                <div class="row">
                  <select class="select" value={dest()} onChange={(e) => { const v = e.currentTarget.value; setDest(v); view.update((s) => { s.dest = v; }); }} aria-label={t("bm-into-folder")}>
                    <For each={noteDestinations()}>{(f) => <option value={f}>{f || t("bm-vault-root")}</option>}</For>
                  </select>
                  <button class="btn sm" onClick={() => void bookmarkIntoNote(item.path, dest()).then((p) => { if (p) { toast(t("bm-made-note")); setOpenPath(null); } })}><FilePlus2 />{t("bm-make-note")}</button>
                </div>
              </section>
            </div>
          </Modal>
        );
      }}
    </Show>
  );
}

export default function Bookmarks() {
  const [query, setQuery] = createSignal("");
  const [tag, setTag] = createSignal<string | null>(null);
  const [list, setList] = createSignal<string | null>(null);
  const [dropping, setDropping] = createSignal(false);
  const kind = () => view.state.kind ?? "any";
  onMount(() => void loadBookmarks());
  onCleanup(clearSelection);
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
      if (kind() !== "any" && b.kind !== kind()) return false;
      if (tag() && !b.tags.includes(tag()!)) return false;
      if (list() && !b.lists.includes(list()!)) return false;
      if (!q) return true;
      return [b.title, b.url, b.file, b.description, b.site, b.notes, b.tags.join(" "), b.lists.join(" "), b.pageText.slice(0, 20000)].some((x) => x?.toLocaleLowerCase().includes(q));
    });
  });
  const [merging, setMerging] = createSignal(false);
  const merge = async () => {
    setMerging(true);
    clearSelection();
    const n = await mergeDuplicates().finally(() => setMerging(false));
    if (n) toast(t("bm-dupes-merged", { count: n }));
  };
  const visiblePaths = () => shown().map((b) => b.path);
  // Paste a picture or a file anywhere on the page (outside a text box) to keep it.
  const onPaste = (e: ClipboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest("input, textarea, [contenteditable=true], .modal")) return;
    const files = clipboardFiles(e);
    if (files.length) { e.preventDefault(); void captureFiles(files); }
  };
  onMount(() => document.addEventListener("paste", onPaste));
  onCleanup(() => document.removeEventListener("paste", onPaste));
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && selected().length && !openPath()) { e.preventDefault(); clearSelection(); } };
  let depth = 0;
  return (
    <div class="bookmarks page" classList={{ dropping: dropping() }} onKeyDown={onKey}
      onDragEnter={(e) => { if (!hasOsFiles(e)) return; depth++; setDropping(true); }}
      onDragOver={(e) => { if (hasOsFiles(e)) e.preventDefault(); }}
      onDragLeave={(e) => { if (!hasOsFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) setDropping(false); }}
      onDrop={(e) => { if (!hasOsFiles(e)) return; e.preventDefault(); depth = 0; setDropping(false); void captureFiles([...(e.dataTransfer?.files ?? [])]); }}>
      <header class="page-head bm-head">
        <h1>{t("view-bookmarks")}<span class="bm-total">{bookmarks().length.toLocaleString(locale())}</span></h1>
        <span class="tb-fill" />
        <button class="btn sm" onClick={pickBookmarkFiles}><Upload />{t("bm-add-file")}</button>
        <div class="segmented" role="radiogroup" aria-label={t("bm-layout")}>
          <button role="radio" aria-checked={view.state.layout === "grid"} title={t("bm-layout-grid")} aria-label={t("bm-layout-grid")} onClick={() => view.update((s) => { s.layout = "grid"; })}><LayoutGrid /></button>
          <button role="radio" aria-checked={view.state.layout === "list"} title={t("bm-layout-list")} aria-label={t("bm-layout-list")} onClick={() => view.update((s) => { s.layout = "list"; })}><List /></button>
        </div>
      </header>
      <CaptureBar />
      <p class="muted sm bm-capture-hint"><Paperclip class="inline-ic" aria-hidden="true" />{t("bm-drop-hint")}</p>
      <Show when={duplicates().length}>
        <div class="bm-dupes" role="status">
          <Copy aria-hidden="true" />
          <span>{t("bm-dupes", { count: duplicates().length })}</span>
          <button class="btn sm" disabled={merging()} onClick={() => void merge()}>{t("bm-dupes-merge")}</button>
        </div>
      </Show>

      <div class="bm-toolbar">
        <div class="segmented bm-filter" role="tablist" aria-label={t("bm-show")}>
          <For each={FILTERS}>
            {(f) => (
              <button role="tab" aria-selected={view.state.filter === f} onClick={() => { view.update((s) => { s.filter = f; }); clearSelection(); }}>
                <span class="seg-label">{t(`bm-filter-${f}` as MessageKey)}</span><span class="bm-count">{counts()[f]}</span>
              </button>
            )}
          </For>
        </div>
        <label class="fm-input bm-search">
          <Search aria-hidden="true" />
          <input class="input" type="search" dir="auto" placeholder={t("bm-search")} aria-label={t("bm-search")} value={query()} onInput={(e) => setQuery(e.currentTarget.value)} />
        </label>
      </div>

      <div class="bm-chips" role="group" aria-label={t("bm-narrow")}>
        <For each={KINDS}>
          {(k) => (
            <button class="chip" aria-pressed={kind() === k} onClick={() => view.update((s) => { s.kind = k; })}>
              {k === "any" ? <LayoutGrid aria-hidden="true" /> : KIND_ICON[k]()}{t(`bm-kind-${k}` as MessageKey)}
            </button>
          )}
        </For>
        <Show when={bookmarkLists().length}>
          <span class="bm-chip-sep" aria-hidden="true" />
          <For each={bookmarkLists()}>
            {(x) => <button class="chip" aria-pressed={list() === x.list} onClick={() => setList(list() === x.list ? null : x.list)} dir="auto"><List aria-hidden="true" />{x.list} <span class="count">{x.count}</span></button>}
          </For>
        </Show>
        <Show when={bookmarkTags().length}>
          <span class="bm-chip-sep" aria-hidden="true" />
          <For each={bookmarkTags().slice(0, 16)}>
            {(x) => <button class="chip" aria-pressed={tag() === x.tag} onClick={() => setTag(tag() === x.tag ? null : x.tag)} dir="auto">#{x.tag} <span class="count">{x.count}</span></button>}
          </For>
        </Show>
      </div>

      <Show when={shown().length} fallback={
        <div class="empty-state"><BookmarkIcon /><p>{bookmarks().length ? t("bm-none-here") : t("bm-empty")}</p><p class="muted sm">{t("bm-folder-hint", { name: bookmarksFolder() })}</p></div>
      }>
        <div class={view.state.layout === "grid" ? "bm-grid" : "bm-list"}>
          <For each={shown()}>{(b) => <Card b={b} />}</For>
        </div>
      </Show>
      <BulkBar visible={visiblePaths()} />
      <Show when={dropping()}>
        <div class="bm-drop" aria-hidden="true"><Upload /><strong>{t("bm-drop-here")}</strong></div>
      </Show>
      <Details />
    </div>
  );
}
