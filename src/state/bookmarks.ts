// Bookmarks live as notes in one folder (Settings › Organize). Saving a link
// is instant; the preview (title, description, image) is filled in once the
// page has been read, and the page's text can be kept for reading offline.
import { createMemo, createRoot } from "solid-js";
import { backend } from "../backend";
import {
  bookmarkFileName, bookmarkToNote, pageToMarkdown, parseMeta, readBookmark, siteOf, textTitle, writeBookmark, type Bookmark,
} from "../core/bookmarks";
import { t } from "../i18n";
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

function write(path: string, b: Bookmark) {
  setContent(path, writeBookmark(b));
}

/** Change a bookmark's fields and save it. */
export function updateBookmark(path: string, patch: Partial<Omit<Bookmark, "path" | "kind">>): void {
  const b = bookmarkAt(path) ?? (contents[path] !== undefined ? readBookmark(path, contents[path]!) : null);
  if (!b) return;
  write(path, { ...b, ...patch });
}

const fresh = (patch: Partial<Bookmark>): Omit<Bookmark, "path" | "kind"> => ({
  title: "", tags: [], favorite: false, archived: false, unread: true, saved: stamp(), notes: "", pageText: "", ...patch,
});

/** Save a link now, then fill in its preview from the page. Returns the note path. */
export async function saveLink(url: string, extra: { tags?: string[]; notes?: string } = {}): Promise<string | null> {
  const folder = bookmarksFolder();
  const existing = bookmarks().find((b) => b.url === url);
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

export async function deleteBookmark(path: string): Promise<void> {
  await trashEntry(path);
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

/** Every tag used on a bookmark, most used first. */
export function bookmarkTags(): { tag: string; count: number }[] {
  const n = new Map<string, number>();
  for (const b of bookmarks()) for (const tg of b.tags) n.set(tg, (n.get(tg) ?? 0) + 1);
  return [...n.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}
