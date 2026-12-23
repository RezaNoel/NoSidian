// Bookmarks live as notes in one folder (Settings › Organize). Saving a link
// is instant; the preview (title, description, image) is filled in once the
// page has been read, and the page's text can be kept for reading offline.
import { createMemo, createRoot } from "solid-js";
import { backend } from "../backend";
import {
  IMAGE_RX, bookmarkFileName, duplicateGroups, mergeCopies, urlKey, bookmarkToNote, sizeText, pageToMarkdown, parseMeta, readBookmark, siteOf, textTitle, writeBookmark, type Bookmark,
} from "../core/bookmarks";
import { locale, t } from "../i18n";
import { copyDroppedFiles } from "./dropFiles";
import { roleFolder } from "./pkm";
import { pref } from "./prefs";
import { contents, createNote, ensureLoaded, ensureLoadedMany, markdownPaths, openNote, renameEntry, setContent, trashEntry, tree } from "./vault";

export const bookmarksFolder = () => pref("bookmarksFolder").trim().replace(/^\/+|\/+$/g, "") || "Bookmarks";
const inFolder = (p: string) => p.toLowerCase().startsWith(`${bookmarksFolder().toLowerCase()}/`) && p.toLowerCase().endsWith(".md");

const memo = createRoot(() => {
  const paths = createMemo(() => markdownPaths().filter(inFolder));
  const list = createMemo<Bookmark[]>(() => paths()
    .map((p) => (contents[p] === undefined ? null : readBookmark(p, contents[p]!)))
    .filter((b): b is Bookmark => !!b)
    .sort((a, b) => b.saved.localeCompare(a.saved) || a.title.localeCompare(b.title)));
  return { paths, list };
});

/** Every bookmark, newest first (load them first with `loadBookmarks`). */
export const bookmarks = memo.list;
export const loadBookmarks = () => ensureLoadedMany(memo.paths());
export const bookmarkAt = (path: string) => bookmarks().find((b) => b.path === path);

/** The bookmark whose details are open is not renamed under the person's hands. */
let openingDetails: string | null = null;
export const setDetailsOpen = (path: string | null) => { openingDetails = path; };

const stamp = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

function freeName(folder: string, base: string): string {
  const taken = new Set(markdownPaths().map((p) => p.toLowerCase()));
  let name = base;
  const full = (n: string) => (folder ? `${folder}/${n}.md` : `${n}.md`).toLowerCase();
  for (let i = 2; taken.has(full(name)); i++) name = `${base} ${i}`;
  return name;
}

function write(path: string, b: Omit<Bookmark, "path" | "kind">) {
  setContent(path, writeBookmark(b));
}

/** Change a bookmark's fields and save it. */
export function updateBookmark(path: string, patch: Partial<Omit<Bookmark, "path" | "kind">>): void {
  const b = bookmarkAt(path) ?? (contents[path] !== undefined ? readBookmark(path, contents[path]!) : null);
  if (!b) return;
  write(path, { ...b, ...patch });
}

const fresh = (patch: Partial<Bookmark>): Omit<Bookmark, "path" | "kind"> => ({
  title: "", tags: [], lists: [], favorite: false, archived: false, unread: true, saved: stamp(), notes: "", pageText: "", ...patch,
});

/** Links being saved right now, by address, so a double paste or click saves once. */
const saving = new Map<string, Promise<string | null>>();

/** Save a link now, then fill in its preview from the page. Returns the note path. */
export function saveLink(url: string, extra: { tags?: string[]; notes?: string } = {}): Promise<string | null> {
  const key = urlKey(url);
  const busy = saving.get(key);
  if (busy) return busy;
  const job = saveLinkOnce(url, extra).finally(() => saving.delete(key));
  saving.set(key, job);
  return job;
}

async function saveLinkOnce(url: string, extra: { tags?: string[]; notes?: string }): Promise<string | null> {
  const folder = bookmarksFolder();
  // Bookmarks not read yet (the page was never opened) count too.
  await loadBookmarks();
  const key = urlKey(url);
  const existing = bookmarks().find((b) => b.url && urlKey(b.url) === key);
  if (existing) return existing.path;
  const site = siteOf(url);
  const path = await createNote(freeName(folder, bookmarkFileName(site || url)), folder, writeBookmark(fresh({ url, title: url, site, tags: extra.tags ?? [], notes: extra.notes ?? "" })), false);
  if (path) {
    // Name the file after the page's title once it is known.
    void refreshPreview(path).then(async (ok) => {
      const b = ok ? readBookmark(path, contents[path] ?? "") : null;
      if (!b || b.title === url || openingDetails === path) return;
      const name = freeName(folder, bookmarkFileName(b.title));
      if (`${folder}/${name}.md` !== path) await renameEntry(path, name);
    });
  }
  return path;
}

/** Save a short text or idea. */
export async function saveText(text: string, tags: string[] = []): Promise<string | null> {
  const folder = bookmarksFolder();
  const title = textTitle(text) || t("bm-untitled");
  return createNote(freeName(folder, bookmarkFileName(title)), folder, writeBookmark(fresh({ title, tags, notes: text.trim() })), false);
}

/** Read the page again for its title, description and image. False when it cannot be read. */
export async function refreshPreview(path: string): Promise<boolean> {
  await ensureLoaded(path);
  const b = readBookmark(path, contents[path] ?? "");
  if (!b?.url) return false;
  const page = await backend.fetchPage(b.url);
  if (!page) return false;
  const meta = parseMeta(page.html, page.url);
  const now = readBookmark(path, contents[path] ?? "") ?? b;
  write(path, {
    ...now,
    title: now.title && now.title !== b.url ? now.title : meta.title || now.title,
    description: now.description || meta.description,
    image: now.image || meta.image,
    site: meta.site || now.site,
  });
  return true;
}

/** Keep the page's readable text in the bookmark, to read it offline. */
export async function keepPageText(path: string): Promise<boolean> {
  const b = bookmarkAt(path);
  if (!b?.url) return false;
  const page = await backend.fetchPage(b.url);
  if (!page) return false;
  const text = pageToMarkdown(page.html, page.url);
  if (!text.trim()) return false;
  updateBookmark(path, { pageText: text });
  return true;
}

/** Moves the bookmark to the trash, with the file it kept (and that file's preview). */
export async function deleteBookmark(path: string): Promise<void> {
  const b = bookmarkAt(path);
  await trashEntry(path);
  const own = (p?: string) => !!p && p.startsWith(`${bookmarkFilesFolder()}/`) && !bookmarks().some((x) => x.path !== path && (x.file === p || x.image === p));
  if (b && own(b.file)) await trashEntry(b.file!).catch(() => undefined);
  if (b && b.image !== b.file && own(b.image)) await trashEntry(b.image!).catch(() => undefined);
}

/** Folders a bookmark can become a note in: the note system's own first, then every folder. */
export function noteDestinations(): string[] {
  const own: string[] = [];
  const m = pref("pkmMethod");
  if (m === "zettel") own.push(roleFolder("literature"), roleFolder("fleeting"));
  if (m === "para") own.push(roleFolder("resources"), roleFolder("projects"), roleFolder("areas"));
  if (m === "gtd") own.push(roleFolder("reference"), roleFolder("inbox"));
  if (m === "ace") own.push(roleFolder("atlas"), roleFolder("inbox"));
  const rest = tree.folders.filter((f) => !own.includes(f) && f !== bookmarksFolder() && !f.startsWith(`${bookmarksFolder()}/`)).sort((a, b) => a.localeCompare(b));
  return [...own, "", ...rest];
}

/** Turn a bookmark into a real note in `folder`, link the two, archive the bookmark and open the note. */
export async function bookmarkIntoNote(path: string, folder: string): Promise<string | null> {
  const b = bookmarkAt(path);
  if (!b) return null;
  const note = await createNote(freeName(folder, bookmarkFileName(b.title)), folder || undefined, bookmarkToNote(b, t("bm-source")), false);
  if (!note) return null;
  const link = `[[${note.replace(/\.md$/i, "")}]]`;
  updateBookmark(path, { archived: true, unread: false, notes: b.notes.includes(link) ? b.notes : `${b.notes ? `${b.notes}\n\n` : ""}→ ${link}` });
  void openNote(note);
  return note;
}

/** Bookmarks saved more than once (same page or same file); the copy that stays comes first. */
export const duplicates = createRoot(() => createMemo(() => duplicateGroups(bookmarks())));

/** Fold every copy into one bookmark (tags, lists and notes from all of them) and move the extra copies to the trash. */
export async function mergeDuplicates(): Promise<number> {
  let n = 0;
  for (const group of duplicates()) {
    const [keep, ...extra] = group;
    write(keep.path, mergeCopies(group));
    for (const b of extra) {
      await trashEntry(b.path);
      n++;
    }
  }
  return n;
}

/** Every tag used on a bookmark, most used first. */
export function bookmarkTags(): { tag: string; count: number }[] {
  const n = new Map<string, number>();
  for (const b of bookmarks()) for (const tg of b.tags) n.set(tg, (n.get(tg) ?? 0) + 1);
  return [...n.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/** Change many bookmarks at once (bulk edit). */
export function updateBookmarks(paths: string[], fn: (b: Bookmark) => Partial<Omit<Bookmark, "path" | "kind">>): void {
  for (const p of paths) {
    const b = bookmarkAt(p);
    if (b) write(p, { ...b, ...fn(b) });
  }
}

export async function deleteBookmarks(paths: string[]): Promise<void> {
  for (const p of paths) await deleteBookmark(p);
}

/** Where files saved as bookmarks (dropped PDFs, pasted images) are kept. */
export const bookmarkFilesFolder = () => `${bookmarksFolder()}/files`;

/** A picture of a PDF's first page, for its card. Null when it cannot be drawn. */
async function pdfPreview(f: File): Promise<File | null> {
  try {
    const [lib, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
    lib.GlobalWorkerOptions.workerSrc ||= worker.default;
    const task = lib.getDocument({ data: new Uint8Array(await f.arrayBuffer()) });
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(2, 480 / base.width) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport }).promise;
    void task.destroy();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.82));
    return blob ? new File([blob], `${f.name.replace(/\.pdf$/i, "")} preview.webp`, { type: "image/webp" }) : null;
  } catch {
    return null;
  }
}

/** Save files (dropped or pasted) as bookmarks: the file is copied into the vault and the card shows a preview. */
export async function saveFiles(files: File[], extra: { tags?: string[] } = {}): Promise<number> {
  const folder = bookmarksFolder();
  let n = 0;
  for (const raw of files) {
    // Pasted screenshots come as "image.png": give them a dated name instead.
    const f = /^image\.(png|jpe?g|gif|webp)$/i.test(raw.name) ? new File([raw], `${t("bm-pasted-image")} ${stamp().replace(":", "-")}.${raw.name.split(".").pop()}`, { type: raw.type }) : raw;
    const [path] = await copyDroppedFiles([f], bookmarkFilesFolder(), true);
    if (!path) continue;
    const ext = (f.name.split(".").pop() ?? "").toUpperCase();
    let image: string | undefined;
    if (IMAGE_RX.test(path)) image = path;
    else if (/\.pdf$/i.test(path)) {
      const thumb = await pdfPreview(f);
      if (thumb) [image] = await copyDroppedFiles([thumb], `${bookmarkFilesFolder()}/previews`, true);
    }
    const title = f.name.replace(/\.[^.]+$/, "") || f.name;
    const note = await createNote(freeName(folder, bookmarkFileName(title)), folder,
      writeBookmark(fresh({ file: path, title, image, site: ext, description: sizeText(f.size, locale()), tags: extra.tags ?? [] })), false);
    if (note) n++;
  }
  return n;
}

/** Every named list, most used first. */
export function bookmarkLists(): { list: string; count: number }[] {
  const n = new Map<string, number>();
  for (const b of bookmarks()) for (const l of b.lists) n.set(l, (n.get(l) ?? 0) + 1);
  return [...n.entries()].map(([list, count]) => ({ list, count })).sort((a, b) => b.count - a.count || a.list.localeCompare(b.list));
}
