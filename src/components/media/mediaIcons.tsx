// Icons for the books and films shelf: one per status (want, in progress,
// done) and one per kind, so a title's state reads at a glance.
import type { Component } from "solid-js";
import { Dynamic } from "solid-js/web";
import { BookCheck, BookMarked, BookOpen, BookOpenText, Bookmark, CircleCheckBig, CirclePlay, Film, Tv } from "lucide-solid";
import { t } from "../../i18n";
import type { BookEntry, CinemaEntry } from "../../core/types";

type Icon = Component<{ class?: string; "aria-hidden"?: "true" }>;

const STATUS_ICON: Record<string, Icon> = {
  watchlist: Bookmark,
  watching: CirclePlay,
  watched: CircleCheckBig,
  "to-read": BookMarked,
  reading: BookOpenText,
  finished: BookCheck,
};

/** Status icon, coloured by stage: waiting (amber), in progress (accent), done (green). */
export function StatusIcon(props: { status: string; class?: string }) {
  return <Dynamic component={STATUS_ICON[props.status] ?? Bookmark} class={`status-ic st-${props.status} ${props.class ?? ""}`} aria-hidden="true" />;
}

export function statusText(book: boolean, status: string): string {
  return t(book ? (`media-book-${status}` as "media-book-reading") : (`media-status-${status}` as "media-status-watched"));
}

/** Book, film or series icon. */
export function KindIcon(props: { entry: BookEntry | CinemaEntry; class?: string }) {
  const icon = (): Icon => ("author" in props.entry ? BookOpen : props.entry.mediaType === "series" ? Tv : Film);
  return <Dynamic component={icon()} class={props.class} aria-hidden="true" />;
}

export function kindText(e: BookEntry | CinemaEntry): string {
  return "author" in e ? t("media-book") : e.mediaType === "series" ? t("media-series") : t("media-movie");
}
