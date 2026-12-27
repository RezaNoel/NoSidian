// Note review (as in Obsidian's Spaced Repetition plugin): notes tagged for
// review come back on a schedule. The flashcards page lists the queue by
// date; the right sidebar and the command palette rate the open note.
import { PathText } from "../PathText";
import { For, Show, createMemo, createSignal } from "solid-js";
import { CalendarClock, ChevronDown, ChevronRight, FileText, Play, Sparkles, Tag } from "lucide-solid";
import { locale, t } from "../../i18n";
import { noteBaseName } from "../../core/markdown";
import { dateMs } from "../../core/osr";
import { DAY_MS, startOfStudyDay } from "../../core/srs";
import { addReviewTag, isReviewNote, noteQueue, noteReviewSettings, openNextReviewNote, reviewNote, reviewNotes, type NoteResponse, type ReviewNote } from "../../state/noteReview";
import { openNote } from "../../state/vault";
import { toast } from "../../state/ui";
import { loadAllNotes } from "../../state/corpus";
import { openView } from "../../state/views";
import { openFlashcardsTab } from "./study-state";

const num = (n: number) => n.toLocaleString(locale());

/** "Today", "Tomorrow" or a short date for a `YYYY-MM-DD` day. */
export function dueLabel(key: string): string {
  const days = Math.round((dateMs(key) - new Date(startOfStudyDay()).setHours(0, 0, 0, 0)) / DAY_MS);
  if (days <= 0) return t("srs-notes-today");
  if (days === 1) return t("srs-notes-tomorrow");
  return new Date(dateMs(key)).toLocaleDateString(locale(), { month: "short", day: "numeric", year: days > 300 ? "numeric" : undefined });
}

function NoteRow(props: { note: ReviewNote; label?: string }) {
  return (
    <li class="card-row note-review-row" onClick={() => openNote(props.note.path)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") openNote(props.note.path); }}>
      <FileText aria-hidden="true" class="note-review-icon" />
      <div class="card-row-text">
        <span class="card-row-q" dir="auto">{noteBaseName(props.note.path)}</span>
        <Show when={props.note.path.includes("/")}><span class="card-row-a" dir="auto"><PathText path={props.note.path.slice(0, props.note.path.lastIndexOf("/"))} /></span></Show>
      </div>
      <Show when={props.label}><span class="card-row-meta">{props.label}</span></Show>
    </li>
  );
}

function Group(props: { title: string; notes: ReviewNote[]; open?: boolean; label?: (n: ReviewNote) => string | undefined }) {
  const [open, setOpen] = createSignal(props.open ?? true);
  return (
    <section class="note-review-group">
      <button class="note-review-head" aria-expanded={open()} onClick={() => setOpen(!open())}>
        {open() ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" class="flip-rtl" />}
        <span dir="auto">{props.title}</span>
        <span class="muted">{num(props.notes.length)}</span>
      </button>
      <Show when={open()}>
        <ul class="card-list"><For each={props.notes}>{(n) => <NoteRow note={n} label={props.label?.(n)} />}</For></ul>
      </Show>
    </section>
  );
}

/** The flashcards page tab: the note review queue. */
export function NoteReviewTab() {
  void loadAllNotes();
  const q = noteQueue;
  const tags = () => noteReviewSettings().tags.map((x) => `#${x}`).join(" ");
  const next = () => { if (!openNextReviewNote()) toast(t("srs-notes-caught-up")); };
  return (
    <div class="stack note-review">
      <div class="goal-strip">
        <CalendarClock aria-hidden="true" />
        <span>{t("srs-notes-summary", { due: num(q().due.length), fresh: num(q().fresh.length), total: num(reviewNotes().length) })}</span>
        <button class="btn sm primary note-review-next" disabled={!q().due.length && !q().fresh.length} onClick={next}><Play />{t("srs-notes-next")}</button>
      </div>
      <Show when={reviewNotes().length} fallback={
        <div class="empty-state"><Tag /><p>{t("srs-notes-empty", { tags: tags() })}</p></div>
      }>
        <Show when={q().due.length}><Group title={t("srs-notes-due")} notes={q().due} label={(n) => (n.schedule ? dueLabel(n.schedule.due) : undefined)} /></Show>
        <Show when={q().fresh.length}><Group title={t("srs-notes-new")} notes={q().fresh} open={!q().due.length} /></Show>
        <For each={q().later}>{(g) => <Group title={dueLabel(g.date)} notes={g.notes} open={false} />}</For>
      </Show>
    </div>
  );
}

/** Rate the open note, or put it under review. For the right sidebar. */
export function NoteReviewBox(props: { path: string }) {
  const entry = createMemo(() => reviewNotes().find((r) => r.path === props.path));
  const rate = async (r: NoteResponse) => {
    const next = await reviewNote(props.path, r);
    toast(t("srs-notes-rated", { date: dueLabel(next.due) }));
    if (noteReviewSettings().autoNext && !openNextReviewNote(props.path)) toast(t("srs-notes-caught-up"));
  };
  return (
    <section class="stack note-review-box">
      <h3 class="section-title"><CalendarClock aria-hidden="true" />{t("srs-notes-title")}</h3>
      <Show when={entry()} fallback={
        <div class="row wrap">
          <span class="muted sm">{t("srs-notes-not-tagged")}</span>
          <button class="btn sm" onClick={() => void addReviewTag(props.path)}><Tag />{t("srs-notes-add-tag", { tag: `#${noteReviewSettings().tags[0] || "review"}` })}</button>
        </div>
      }>
        {(e) => (
          <>
            <p class="muted sm">{e().schedule ? t("srs-notes-next-on", { date: dueLabel(e().schedule!.due) }) : t("srs-notes-is-new")}</p>
            <div class="ratings note-ratings" role="group" aria-label={t("srs-rate")}>
              <button class="btn rate-2" onClick={() => void rate("hard")}>{t("srs-rating-2")}</button>
              <button class="btn rate-3" onClick={() => void rate("good")}>{t("srs-rating-3")}</button>
              <button class="btn rate-4" onClick={() => void rate("easy")}>{t("srs-rating-4")}</button>
            </div>
          </>
        )}
      </Show>
      <button class="btn ghost sm" onClick={() => { openFlashcardsTab("notes"); void openView("flashcards"); }}><Sparkles />{t("srs-notes-queue")}</button>
    </section>
  );
}

export { isReviewNote };
