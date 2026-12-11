// Media shelf: movies, series and books with progress, ratings and quotes,
// stored per vault; each entry can open or create a linked note.
import { vaultDoc } from "./persist";
import { normalizeMediaLibrary, removeEntry, buildMediaNotePath, generateBookNoteMarkdown, generateMovieNoteMarkdown, sanitizeMediaNoteSlug } from "../core/mediaLibrary";
import type { BookEntry, CinemaEntry, MediaLibraryState } from "../core/types";
import { createNote, markdownPaths, openNote, trashEntry } from "./vault";
import { forgetDeletion, markDeletedOnPurpose } from "./deletions";
import { pref } from "./prefs";
import { createSignal } from "solid-js";

/** A title the shelf should open on its own page once it shows (set from People and other places). */
const [pendingEntry, setPendingEntry] = createSignal<string | null>(null);
export { pendingEntry };
export const clearPendingEntry = () => setPendingEntry(null);
/** Remove a title from the shelf, and its note too (to the trash) when `withNote`. */
export async function deleteMediaEntry(id: string, withNote: boolean): Promise<void> {
  const found = findMediaEntry(id);
  if (!found) return;
  const note = found.e.linkedNotePath && markdownPaths().includes(found.e.linkedNotePath) ? found.e.linkedNotePath : undefined;
  media.update((m) => removeEntry(m, id));
  if (withNote && note) {
    markDeletedOnPurpose([note]);
    await trashEntry(note);
  }
}

/** Open the shelf straight on one book, film or series. */
export function openMediaEntry(id: string) {
  setPendingEntry(id);
  openNote("app:media");
}

export const media = vaultDoc<MediaLibraryState>("media", () => ({ movies: [], books: [] }));
export const normalizeMedia = (raw: Partial<MediaLibraryState> | null) => normalizeMediaLibrary(raw);

/** Find a book, film or series by id, with its kind. */
export function findMediaEntry(id: string): { kind: "book"; e: BookEntry } | { kind: "movie"; e: CinemaEntry } | null {
  const b = media.state.books.find((x) => x.id === id);
  if (b) return { kind: "book", e: b };
  const m = media.state.movies.find((x) => x.id === id);
  return m ? { kind: "movie", e: m } : null;
}

/** Wikilink targets for an entry's linked titles: their note if they have one, else the name their note will get. */
export function relatedLinkNames(entry: CinemaEntry | BookEntry): string[] {
  return (entry.related ?? [])
    .map((id) => findMediaEntry(id)?.e)
    .filter((x): x is CinemaEntry | BookEntry => !!x)
    .map((x) => (x.linkedNotePath ? x.linkedNotePath.split("/").pop()!.replace(/\.md$/i, "") : sanitizeMediaNoteSlug(x.title)));
}

export async function openMediaNote(kind: "movie" | "book", entry: CinemaEntry | BookEntry): Promise<void> {
  const folder = (kind === "movie" ? pref("mediaMoviesFolder") : pref("mediaBooksFolder")).trim();
  const path = entry.linkedNotePath && markdownPaths().includes(entry.linkedNotePath) ? entry.linkedNotePath : buildMediaNotePath(kind, entry.title, folder);
  if (!markdownPaths().includes(path)) {
    const body = kind === "movie" ? generateMovieNoteMarkdown(entry as CinemaEntry, relatedLinkNames(entry)) : generateBookNoteMarkdown(entry as BookEntry, relatedLinkNames(entry));
    const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : undefined;
    const created = await createNote(path.split("/").pop()!.replace(/\.md$/i, ""), folder, body);
    if (!created) return;
    // A note made again where a deleted title's note was: it belongs to this title now.
    forgetDeletion(created);
    media.update((m) => {
      if (m.deletedItems?.some((d) => d.path === created)) m.deletedItems = m.deletedItems.filter((d) => d.path !== created);
      const list = (kind === "movie" ? m.movies : m.books) as (CinemaEntry | BookEntry)[];
      const e = list.find((x) => x.id === entry.id);
      if (e) e.linkedNotePath = created;
    });
    openNote(created);
    return;
  }
  openNote(path);
}
