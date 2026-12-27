// Cinema and books: a shelf of covers, what you are reading or watching now
// with one-tap progress, a yearly reading goal, and a detail view for status,
// seasons and episodes, rating, linked titles, highlights or quotes and notes.
import { For, Show, createEffect, createMemo, createResource, createSignal, onCleanup, type JSX } from "solid-js";
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpDown, BookmarkPlus, CalendarDays, Camera, Check, Clapperboard, Dices, Ellipsis, FileStack, FileText,
  Film, Hash, Hourglass, ImagePlus, Layers, Library, Link, ListChecks, ListVideo, Minus, MonitorPlay, NotebookPen, PenLine, Plus, Quote,
  Search, Share2, SkipForward, Star, Tablet, Target, Timer, Trash2, Trophy, Tv, Unlink, UserRound, X,
  Building2, ChevronDown, ExternalLink, Info, Repeat, CircleCheck, FilePlus, LibraryBig, ListOrdered, ListEnd, FileInput, FolderInput, MessageSquareText, Sparkle, Play, SlidersHorizontal, UserRoundPlus, Users,
} from "lucide-solid";
import { backend } from "../../backend";
import { shareImage } from "../../backend/share";
import { blobUrl } from "../../lib/attachments";
import { copyDroppedFiles } from "../../state/dropFiles";
import { coverColor, renderBestCard, renderEntryCard, safeName, scoreText, type Entry } from "./mediaCard";
import { KindIcon, StatusIcon, kindText, statusText } from "./mediaIcons";
import { locale, t, tPlain } from "../../i18n";
import {
  addBookHighlight, computeBookProgressPercent, computeSeriesProgressPercent, linkEntries, seasonCounts, seasonPosition,
  seasonWatched, setSeasonEpisode, unlinkEntries, updateBookReadingPage, updateMovieProgress, withSeasons,
  BOOK_ROLES, CINEMA_ROLES, COMPANY_ROLES, collectionsOf, createCollection, creditsOf, episodeKey, genresOf, joinGenres, moveInCollection, toggleInCollection, withCredits, splitYearRange, yearText,
} from "../../core/mediaLibrary";
import { addNext, dropNext, isDone, moveNext, openNeeds, startAgain, timesOf, toggleNeed, trackViews, viewsOf, withViews } from "../../core/mediaOrder";
import { joinInto, maybeTwins, pairKey, twinsOf } from "../../core/mediaUnique";
import type { BookChapter, BookEntry, BookReadStatus, CinemaEntry, CinemaWatchStatus, MediaCollection, MediaCredit, MediaCreditRole, MediaPartNote, MediaView } from "../../core/types";
import { createNote, markdownPaths, openNote } from "../../state/vault";
import { pref, setPref } from "../../state/prefs";
import { importMediaNotes } from "../../state/mediaSync";
import { clearPendingEntry, deleteMediaEntry, findMediaEntry, media, openMediaNote, pendingEntry } from "../../state/media";
import { newId } from "../../state/projects";
import { createPerson, peoplePaths, personByName } from "../../state/people";
import { PersonPicker } from "../people/People";
import { askConfirm, askConfirmWithCheck, askText, isMobile, toast } from "../../state/ui";
import { DatePicker } from "../DatePicker";
import { Modal } from "../Modal";
import { openMenu, type MenuItem } from "../ContextMenu";

type Kind = "books" | "cinema";
type Sort = "added" | "updated" | "title" | "rating" | "status" | "year";
const SORTS: Sort[] = ["added", "updated", "title", "rating", "status", "year"];
const MOVIE_STATUSES: CinemaWatchStatus[] = ["watchlist", "watching", "watched"];
const BOOK_STATUSES: BookReadStatus[] = ["to-read", "reading", "finished"];
const num = (n: number) => n.toLocaleString(locale());
const today = () => new Date().toISOString().slice(0, 10);
const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const fmtDate = (s?: string) => (s ? new Date(`${s}T12:00:00`).toLocaleDateString(locale(), { year: "numeric", month: "short", day: "numeric" }) : "");
const statusLabel = (kind: Kind, s: string) => statusText(kind === "books", s);
const isBookEntry = (e: Entry): e is BookEntry => "author" in e;
const kindOf = (e: Entry): Kind => (isBookEntry(e) ? "books" : "cinema");
const subOf = (e: Entry) => (isBookEntry(e) ? e.author : [yearText(e), e.director].filter(Boolean).join(" · "));
const personName = (p: string) => p.split("/").pop()!.replace(/\.md$/i, "");

/** Finishing counts a time and takes the title off "next"; taking it back undoes that. */
function tracked<T extends Entry>(next: T): T {
  const out = trackViews(findMediaEntry(next.id)?.e, next, today());
  if (isDone(out)) media.update((m) => dropNext(m, out.id));
  return out;
}
function setBook(raw: BookEntry) { const next = tracked(raw); media.update((m) => { const i = m.books.findIndex((x) => x.id === next.id); if (i >= 0) m.books[i] = next; else m.books.unshift(next); }); }
function setMovie(raw: CinemaEntry) { const next = tracked(raw); media.update((m) => { const i = m.movies.findIndex((x) => x.id === next.id); if (i >= 0) m.movies[i] = next; else m.movies.unshift(next); }); }
const setEntry = (e: Entry) => (isBookEntry(e) ? setBook(e) : setMovie(e));
const patchEntry = (e: Entry, patch: Record<string, unknown>) => setEntry({ ...copy(e), ...patch, updatedAt: Date.now() } as Entry);
async function deleteEntry(e: Entry): Promise<boolean> {
  const hasNote = !!e.linkedNotePath && markdownPaths().includes(e.linkedNotePath);
  if (!hasNote) {
    if (!(await askConfirm(t("media-delete-title"), t("media-delete-body-short", { name: e.title }), t("action-delete")))) return false;
    await deleteMediaEntry(e.id, false);
    return true;
  }
  const answer = await askConfirmWithCheck(t("media-delete-title"), t("media-delete-body-short", { name: e.title }), t("action-delete"), t("media-delete-note-too"));
  if (!answer) return false;
  await deleteMediaEntry(e.id, answer.checked);
  return true;
}

// "Best of my life": an ordered list of ids per kind; position is the personal rank.
const bestKey = (kind: Kind) => (kind === "books" ? "bestBooks" : "bestMovies") as "bestBooks" | "bestMovies";
const bestIds = (kind: Kind) => media.state[bestKey(kind)] ?? [];
const rankOf = (kind: Kind, id: string) => { const i = bestIds(kind).indexOf(id); return i < 0 ? null : i + 1; };
function toggleBest(kind: Kind, id: string) {
  media.update((m) => {
    const k = bestKey(kind);
    const list = m[k] ?? [];
    m[k] = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  });
}
function moveBest(kind: Kind, id: string, by: number) {
  media.update((m) => {
    const k = bestKey(kind);
    const list = [...(m[k] ?? [])];
    const i = list.indexOf(id), j = i + by;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    m[k] = list;
  });
}
const bestEntries = (kind: Kind): Entry[] => {
  const all: Entry[] = kind === "books" ? media.state.books : media.state.movies;
  return bestIds(kind).map((id) => all.find((x) => x.id === id)).filter((x): x is Entry => !!x);
};

async function shareCard(bytes: Promise<Uint8Array>, name: string) {
  try {
    if ((await shareImage(safeName(name, "share"), await bytes)) === "saved") toast(t("pet-card-saved"));
  } catch { toast(t("pet-card-failed"), true); }
}
const shareEntry = (e: Entry) => shareCard(renderEntryCard(e, rankOf(kindOf(e), e.id)), e.title);
const shareBest = (kind: Kind) => shareCard(renderBestCard(bestEntries(kind), kind === "books" ? "books" : "films"), t(kind === "books" ? "best-card-books" : "best-card-films"));

/** Copy an image file into the vault's covers folder. */
async function storeCover(f: File): Promise<string | null> {
  const [path] = await copyDroppedFiles([f], "attachments/covers", true);
  return path ?? null;
}
/** Ask for an image file and copy it into the vault as a cover. */
function pickCover(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = async () => {
      const f = input.files?.[0];
      resolve(f ? await storeCover(f) : null);
    };
    input.click();
  });
}
async function chooseCover(e: Entry) {
  const path = await pickCover();
  if (path) patchEntry(e, { cover: path });
}
function clearCover(e: Entry) {
  const next = { ...copy(e), updatedAt: Date.now() };
  delete next.cover;
  setEntry(next);
}
const imageFrom = (list?: FileList | null) => [...(list ?? [])].find((f) => f.type.startsWith("image/")) ?? null;

function setBookStatus(b: BookEntry, s: BookReadStatus) {
  const next = { ...copy(b), status: s, updatedAt: Date.now() };
  if (s === "reading" && !next.startedDate) next.startedDate = today();
  if (s === "finished") { next.currentPage = next.totalPages; next.finishedDate ||= today(); }
  setBook(next);
}
function setMovieStatus(m: CinemaEntry, s: CinemaWatchStatus) {
  const next = { ...copy(m), status: s, updatedAt: Date.now() };
  if (s === "watched") { next.episodesWatched = next.episodesTotal; next.watchedDate ||= today(); }
  setMovie(next);
}
const setStatus = (e: Entry, s: string) => (isBookEntry(e) ? setBookStatus(e, s as BookReadStatus) : setMovieStatus(e, s as CinemaWatchStatus));

/** Short progress line for a shelf tile: "S2 · E3" for a series in progress, "61%" for a book. */
function progressText(e: Entry): string {
  if (isBookEntry(e)) return e.status === "reading" ? (computeBookProgressPercent(e) / 100).toLocaleString(locale(), { style: "percent" }) : statusText(true, e.status);
  if (e.mediaType === "series" && e.status === "watching") { const p = seasonPosition(e); return t("media-se-short", { season: p.season, episode: p.episode }); }
  return statusText(false, e.status);
}

function Stars(props: { value: number; onChange?: (v: number) => void; label: string; small?: boolean }) {
  return (
    <div class="stars" classList={{ sm: props.small }} role={props.onChange ? "radiogroup" : "img"} aria-label={props.onChange ? props.label : t("media-rated", { n: props.value })}>
      <For each={[1, 2, 3, 4, 5]}>{(n) => props.onChange
        ? <button type="button" role="radio" aria-checked={props.value === n} aria-label={String(n)} class="star" classList={{ on: props.value >= n }} onClick={(e) => { e.stopPropagation(); props.onChange!(props.value === n ? 0 : n); }}><Star /></button>
        : <Star class="star" classList={{ on: props.value >= n }} aria-hidden="true" />}</For>
    </div>
  );
}

/** Personal score out of ten, with a slider. */
function ScoreField(props: { e: Entry }) {
  return (
    <label class="score-field">
      <span>{t("media-score")}</span>
      <input type="range" min="0" max="10" step="0.5" value={props.e.score ?? 0} aria-label={t("media-score")} onInput={(ev) => patchEntry(props.e, { score: Math.round(Math.max(0, Math.min(10, Number(ev.currentTarget.value))) * 10) / 10 || undefined })} />
      <strong class="score-num">{props.e.score ? scoreText(props.e.score) : "–"}<span class="muted"> / {num(10)}</span></strong>
    </label>
  );
}

/** A generated cover: a calm colour field with the title set in type, or the chosen image. */
function Cover(props: { title: string; sub?: string; kind: Kind; series?: boolean; progress?: number; image?: string }) {
  const [url] = createResource(() => props.image, (p) => blobUrl(p).catch(() => ""));
  return (
    <div class="cover" classList={{ poster: props.kind === "cinema", "has-image": !!props.image && !!url() }} style={{ "--cover": coverColor(props.title || "?") }} aria-hidden="true">
      <Show when={props.image && url()}>{(u) => <img class="cover-img" src={u()} alt="" draggable={false} />}</Show>
      <strong dir="auto">{props.title}</strong>
      <Show when={props.sub}><span class="cover-sub" dir="auto">{props.sub}</span></Show>
      <Show when={props.progress !== undefined && props.progress > 0 && props.progress < 100}><span class="cover-progress" style={{ width: `${props.progress}%` }} /></Show>
    </div>
  );
}
// "Next": what to read or watch, in order.
const nextIds = (kind: Kind) => media.state[kind === "books" ? "nextBooks" : "nextMovies"] ?? [];
const inNext = (e: Entry) => nextIds(kindOf(e)).includes(e.id);
function toggleNext(e: Entry) {
  if (inNext(e)) return media.update((m) => dropNext(m, e.id));
  let extra: Entry[] = [];
  media.update((m) => { extra = addNext(m, e.id).map((x) => ({ ...x })); });
  toast(extra.length ? t("media-next-with", { name: extra.map((x) => x.title).join("، ") }) : t("media-next-added"));
}
const setAgain = (e: Entry, on: boolean) => { const next = { ...copy(e), updatedAt: Date.now() }; if (on) next.again = true; else delete next.again; setEntry(next); };
const EntryCover = (props: { e: Entry; sub?: boolean; progress?: boolean }) => (
  <Cover title={props.e.title} sub={props.sub ? subOf(props.e) : undefined} kind={kindOf(props.e)} series={!isBookEntry(props.e) && props.e.mediaType === "series"} image={props.e.cover}
    progress={props.progress ? (isBookEntry(props.e) ? computeBookProgressPercent(props.e) : props.e.mediaType === "series" ? computeSeriesProgressPercent(props.e) : undefined) : undefined} />
);

/** A form field with a small icon before its label. */
function F(props: { icon: JSX.Element; label: string; children: JSX.Element; class?: string }) {
  return <label class={`field mf ${props.class ?? ""}`}><span>{props.label}</span>{props.children}</label>;
}

/** A film's year, or a series' first and last year ("2022 – 2024"). Typing "2022-2024" in the first box also works. */
function YearField(props: { series: boolean; year: string; yearEnd?: string; onChange: (year: string, yearEnd: string) => void; live?: boolean }) {
  const set = (year: string, end: string) => {
    const r = splitYearRange(year);
    props.onChange(r.year, r.yearEnd ?? end);
  };
  const ev = (f: (v: string) => void) => props.live
    ? { onInput: (e: InputEvent & { currentTarget: HTMLInputElement }) => f(e.currentTarget.value) }
    : { onChange: (e: Event & { currentTarget: HTMLInputElement }) => f(e.currentTarget.value) };
  return (
    <Show when={props.series} fallback={
      <F icon={<CalendarDays />} label={t("media-year")}><input class="input num" inputmode="numeric" value={props.year} {...ev((v) => set(v, ""))} /></F>
    }>
      <div class="field mf"><span>{t("media-years")}</span>
        <div class="year-range">
          <input class="input num" inputmode="numeric" aria-label={t("media-year-start")} placeholder={t("media-year-start")} value={props.year} {...ev((v) => set(v, props.yearEnd ?? ""))} />
          <span class="year-range-dash" aria-hidden="true">–</span>
          <input class="input num" inputmode="numeric" aria-label={t("media-year-end")} placeholder={t("media-year-end")} value={props.yearEnd ?? ""} {...ev((v) => props.onChange(props.year, v.trim()))} />
        </div>
      </div>
    </Show>
  );
}

/** Want / in progress / done, each with its icon. */
function StatusPicker(props: { kind: Kind; value: string; onPick: (s: string) => void }) {
  return (
    <div class="segmented status-seg" role="radiogroup" aria-label={t("media-status")}>
      <For each={props.kind === "books" ? BOOK_STATUSES : MOVIE_STATUSES}>{(s) => (
        <button type="button" role="radio" aria-checked={props.value === s} onClick={() => props.onPick(s)}><StatusIcon status={s} /><span>{statusLabel(props.kind, s)}</span></button>
      )}</For>
    </div>
  );
}

/** Values as removable chips; type and press Enter (or a comma) to add one. Suggestions use the themed list, like People. */
function ChipInput(props: { values: string[]; onChange: (v: string[]) => void; suggestions?: string[]; placeholder: string; label: string; chip?: (v: string, i: number) => JSX.Element }) {
  const [draft, setDraft] = createSignal("");
  const [open, setOpen] = createSignal(false);
  const [hi, setHi] = createSignal(0);
  let input!: HTMLInputElement;
  const addValues = (parts: string[]) => {
    if (!parts.length) return;
    const next = [...props.values];
    for (const x of parts) if (!next.some((y) => y.toLowerCase() === x.toLowerCase())) next.push(x);
    if (next.length !== props.values.length) props.onChange(next);
  };
  const commit = () => {
    const parts = draft().split(/[,،]/).map((x) => x.trim()).filter(Boolean);
    setDraft(""); setHi(0);
    addValues(parts);
  };
  const pick = (x: string) => { setDraft(""); setHi(0); addValues([x]); };
  const matches = createMemo(() => {
    const list = props.suggestions;
    if (!list?.length) return [];
    const q = draft().trim().toLowerCase();
    const have = new Set(props.values.map((x) => x.toLowerCase()));
    return list.filter((o) => !have.has(o.toLowerCase()) && (!q || o.toLowerCase().includes(q))).slice(0, 50);
  });
  const shown = () => open() && matches().length > 0;
  return (
    <div class="chip-input" onClick={(e) => { if (e.target === e.currentTarget) input.focus(); }}>
      <For each={props.values}>{(v, i) => props.chip ? props.chip(v, i()) : (
        <span class="ci-chip"><span dir="auto">{v}</span><button type="button" class="chip-x" title={t("media-remove-item", { name: v })} aria-label={t("media-remove-item", { name: v })} onClick={() => props.onChange(props.values.filter((_, j) => j !== i()))}><X /></button></span>
      )}</For>
      <input ref={input} class="chip-input-field" dir={draft() ? "auto" : undefined} autocomplete="off" aria-label={props.label}
        role={props.suggestions ? "combobox" : undefined} aria-expanded={props.suggestions ? shown() : undefined}
        placeholder={props.values.length ? t("media-chip-more") : props.placeholder} value={draft()}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
        onInput={(e) => { setDraft(e.currentTarget.value); setHi(0); setOpen(true); if (/[,،]\s*$/.test(e.currentTarget.value)) commit(); }}
        onKeyDown={(e) => {
          const n = matches().length;
          if (shown() && e.key === "ArrowDown") { e.preventDefault(); setHi((i) => (i + 1) % n); }
          else if (shown() && e.key === "ArrowUp") { e.preventDefault(); setHi((i) => (i - 1 + n) % n); }
          else if (e.key === "Escape" && shown()) { e.stopPropagation(); setOpen(false); }
          else if (e.key === "Enter") {
            e.preventDefault();
            const m = matches()[hi()];
            const q = draft().trim().toLowerCase();
            if (shown() && m && (!q || m.toLowerCase().includes(q))) pick(m); else commit();
          }
          else if (e.key === "Backspace" && !draft() && props.values.length) props.onChange(props.values.slice(0, -1));
        }}
        onBlur={() => { setOpen(false); commit(); }} />
      <Show when={shown()}>
        <ul class="person-suggest chip-suggest" role="listbox">
          <For each={matches()}>{(o, i) => (
            <li role="option" aria-selected={i() === hi()} classList={{ hi: i() === hi() }}
              onMouseDown={(e) => { e.preventDefault(); pick(o); }} onMouseEnter={() => setHi(i())}>
              <span dir="auto">{o}</span>
            </li>
          )}</For>
        </ul>
      </Show>
    </div>
  );
}

const allGenres = () => [...new Set([...media.state.books, ...media.state.movies].flatMap((e) => genresOf(e.genre)))].sort((a, b) => a.localeCompare(b, locale()));

const roleLabel = (r: MediaCreditRole) => t(`media-role-${r}` as "media-role-cast");

/** Names already used for a role anywhere on the shelf, plus person notes. */
function creditSuggestions(role: MediaCreditRole): string[] {
  const used = [...media.state.books, ...media.state.movies].flatMap((e) => creditsOf(e)).filter((c) => c.role === role || (COMPANY_ROLES.includes(role) && COMPANY_ROLES.includes(c.role))).map((c) => c.name);
  return [...new Set([...used, ...(COMPANY_ROLES.includes(role) ? [] : peoplePaths().map(personName))])];
}
/** A note this name already has: a person note, or the note another title links it to. */
function knownPath(name: string): string | undefined {
  const low = name.toLowerCase();
  const person = peoplePaths().find((p) => personName(p).toLowerCase() === low);
  if (person) return person;
  return [...media.state.books, ...media.state.movies].flatMap((e) => creditsOf(e)).find((c) => c.path && c.name.toLowerCase() === low && markdownPaths().includes(c.path))?.path;
}

/** People and companies by role, as chips. A name is enough; making a note for it is optional and one click. */
function CreditsEditor(props: { roles: MediaCreditRole[]; credits: MediaCredit[]; onChange: (c: MediaCredit[]) => void; hint?: boolean }) {
  const of = (r: MediaCreditRole) => props.credits.filter((c) => c.role === r);
  const setRole = (r: MediaCreditRole, names: string[]) => {
    const old = of(r);
    const next = names.map((name) => old.find((c) => c.name === name) ?? { role: r, name, ...(knownPath(name) ? { path: knownPath(name) } : {}) });
    props.onChange([...props.credits.filter((c) => c.role !== r), ...next]);
  };
  const setPath = (c: MediaCredit, path?: string) => props.onChange(props.credits.map((x) => (x === c ? { role: x.role, name: x.name, ...(path ? { path } : {}) } : x)));
  const chipMenu = (ev: MouseEvent, c: MediaCredit) => {
    const company = COMPANY_ROLES.includes(c.role);
    const items: MenuItem[] = c.path && markdownPaths().includes(c.path)
      ? [{ label: t("media-open-note"), icon: <FileText />, run: () => openNote(c.path!) }, { label: t("media-note-unlink"), icon: <Unlink />, run: () => setPath(c) }]
      : [
          { label: t("media-make-person"), icon: <UserRoundPlus />, run: async () => { const p = await createPerson(c.name, false); if (p) setPath(c, p); } },
          ...(company ? [{ label: t("media-make-note"), icon: <FilePlus />, run: async () => { const p = await createNote(c.name, tPlain("media-companies-folder"), `---\ntype: company\ntags: [company]\n---\n\n# ${c.name}\n\n`, false); if (p) setPath(c, p); } }] : []),
        ];
    items.push({ label: t("media-remove-item", { name: c.name }), icon: <X />, danger: true, sep: true, run: () => props.onChange(props.credits.filter((x) => x !== c)) });
    openMenu(ev, items);
  };
  const [shown, setShown] = createSignal<MediaCreditRole[]>([]);
  const visible = () => props.roles.filter((r, i) => i === 0 || of(r).length || shown().includes(r));
  const hidden = () => props.roles.filter((r) => !visible().includes(r));
  return (
    <div class="credits">
      <For each={visible()}>{(r) => (
        <div class="credit-row">
          <span class="credit-label">{roleLabel(r)}</span>
          <ChipInput values={of(r).map((c) => c.name)} onChange={(v) => setRole(r, v)} suggestions={creditSuggestions(r)} label={roleLabel(r)} placeholder={t("media-add-name")}
            chip={(name) => {
              const c = () => of(r).find((x) => x.name === name)!;
              const linked = () => !!c()?.path && markdownPaths().includes(c()!.path!);
              return (
                <span class="ci-chip credit-chip" classList={{ linked: linked() }}>
                  <button type="button" class="credit-main" title={linked() ? t("media-open-note") : t("media-make-note-hint")} aria-haspopup="menu" onClick={(ev) => (linked() && !ev.altKey ? openNote(c().path!) : chipMenu(ev, c()))} onContextMenu={(ev) => { ev.preventDefault(); chipMenu(ev, c()); }}>
                    {linked() ? (COMPANY_ROLES.includes(r) ? <Building2 aria-hidden="true" /> : <UserRound aria-hidden="true" />) : null}<span dir="auto">{name}</span>
                  </button>
                  <button type="button" class="chip-x" title={t("media-chip-more-actions")} aria-label={t("media-chip-more-actions")} onClick={(ev) => chipMenu(ev, c())}><ChevronDown /></button>
                </span>
              );
            }} />
        </div>
      )}</For>
      <Show when={hidden().length}>
        <div class="add-row">
          <For each={hidden()}>{(r) => <button type="button" class="btn sm ghost" onClick={() => setShown([...shown(), r])}><Plus />{roleLabel(r)}</button>}</For>
        </div>
      </Show>
      <Show when={props.hint}><p class="muted sm credits-hint">{t("media-credits-hint")}</p></Show>
    </div>
  );
}

/** One episode or chapter: number, optional title, your stars and a review that opens on demand. */
function PartRow(props: { label: string; done?: boolean; onMark?: () => void; markLabel?: string; title?: string; onTitle?: (v: string) => void; note: MediaPartNote; onChange: (n: MediaPartNote) => void; onRemove?: () => void }) {
  const [open, setOpen] = createSignal(false);
  return (
    <li class="part-row" classList={{ done: props.done, open: open() }}>
      <div class="part-head">
        <Show when={props.onMark} fallback={<span class="part-no">{props.label}</span>}>
          <button type="button" class="part-no" title={props.markLabel} aria-label={`${props.label}: ${props.markLabel}`} onClick={props.onMark}>{props.done ? <CircleCheck aria-hidden="true" /> : null}{props.label}</button>
        </Show>
        <input class="input sm part-title" dir="auto" placeholder={t("media-part-title")} aria-label={t("media-part-title")} value={props.title ?? ""} onChange={(e) => props.onTitle?.(e.currentTarget.value)} />
        <Stars small label={t("media-rating")} value={props.note.rating ?? 0} onChange={(v) => props.onChange({ ...props.note, rating: v || undefined })} />
        <button type="button" class="icon-btn sm" classList={{ on: !!props.note.review }} aria-expanded={open()} title={t("media-review")} aria-label={t("media-review")} onClick={() => setOpen(!open())}><MessageSquareText /></button>
        <Show when={props.onRemove}><button type="button" class="icon-btn sm" title={t("action-delete")} aria-label={t("action-delete")} onClick={props.onRemove}><Trash2 /></button></Show>
      </div>
      <Show when={open() || false}>
        <textarea class="input" dir="auto" rows="3" data-autofocus placeholder={t("media-review-placeholder")} aria-label={t("media-review")} value={props.note.review ?? ""} onChange={(e) => props.onChange({ ...props.note, review: e.currentTarget.value.trim() || undefined })} />
      </Show>
      <Show when={!open() && props.note.review}><p class="part-review-preview" dir="auto" onClick={() => setOpen(true)}>{props.note.review}</p></Show>
    </li>
  );
}

/** Chapters or volumes of a book, each with its own stars and review. */
function ChaptersSection(props: { b: BookEntry }) {
  const [draft, setDraft] = createSignal("");
  const list = () => props.b.chapters ?? [];
  const save = (chapters: BookChapter[]) => setBook({ ...copy(props.b), chapters, updatedAt: Date.now() });
  const add = () => { const title = draft().trim() || t("media-chapter-n", { n: list().length + 1 }); save([...list(), { id: newId("ch"), title }]); setDraft(""); };
  return (
    <section class="stack">
      <div class="section-head">
        <h3 class="section-title"><ListOrdered aria-hidden="true" />{t("media-chapters")}<Show when={list().length}><span class="count">{num(list().length)}</span></Show></h3>
      </div>
      <Show when={list().length}>
        <ul class="part-list">
          <For each={list()}>{(c, i) => (
            <PartRow label={num(i() + 1)} title={c.title} note={c} onTitle={(v) => save(list().map((x) => (x.id === c.id ? { ...x, title: v.trim() || x.title } : x)))}
              onChange={(n) => save(list().map((x) => (x.id === c.id ? { id: x.id, title: x.title, ...(n.rating ? { rating: n.rating } : {}), ...(n.review ? { review: n.review } : {}) } : x)))}
              onRemove={() => save(list().filter((x) => x.id !== c.id))} />
          )}</For>
        </ul>
      </Show>
      <form class="quick-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input class="input" dir="auto" placeholder={t("media-chapter-add-hint")} aria-label={t("media-chapter-add")} value={draft()} onInput={(e) => setDraft(e.currentTarget.value)} />
        <button class="btn sm"><Plus />{t("media-chapter-add")}</button>
      </form>
    </section>
  );
}

/** The collections (book or film series) a title belongs to, in order, with a way to add it to one. */
function CollectionSection(props: { e: Entry; onOpen: (id: string) => void }) {
  const cols = () => collectionsOf(media.state, props.e.id);
  const [picking, setPicking] = createSignal<string | null>(null);
  const addMenu = (ev: MouseEvent) => collectionMenu(ev, props.e.id);
  return (
    <section class="stack">
      <div class="section-head">
        <h3 class="section-title"><LibraryBig aria-hidden="true" />{t("media-collection")}</h3>
        <button class="btn sm" aria-haspopup="menu" onClick={addMenu}><Plus />{t("media-collection-add")}</button>
      </div>
      <For each={cols()}>{(c) => (
        <CollectionCard c={c} current={props.e.id} onOpen={props.onOpen} onPick={() => setPicking(c.id)} />
      )}</For>
      <Show when={picking()} keyed>{(cid) => (
        <TitlePicker title={t("media-collection-pick")} isOn={(id) => !!media.state.collections?.find((x) => x.id === cid)?.ids.includes(id)} toggle={(id) => media.update((m) => toggleInCollection(m, cid, id))} onClose={() => setPicking(null)} />
      )}</Show>
    </section>
  );
}

function collectionMenu(ev: MouseEvent, id: string) {
  openMenu(ev, [
    ...(media.state.collections ?? []).filter((c) => !c.ids.includes(id)).map((c) => ({ label: c.name, icon: <LibraryBig />, run: () => media.update((m) => toggleInCollection(m, c.id, id)) })),
    { label: t("media-collection-new"), icon: <Plus />, sep: !!(media.state.collections ?? []).length, run: () => void newCollection([id]) },
  ]);
}

async function newCollection(ids: string[]): Promise<void> {
  const name = await askText(t("media-collection-new"), "", t("action-add"));
  if (name?.trim()) media.update((m) => { createCollection(m, name, ids); });
}

/** One collection: name, progress, the titles in order. With `current`, also moves that title up or down. */
function CollectionCard(props: { c: MediaCollection; current?: string; onOpen: (id: string) => void; onPick: () => void }) {
  const items = () => props.c.ids.map((id) => findMediaEntry(id)?.e).filter((x): x is Entry => !!x);
  const done = () => items().filter((e) => e.status === "finished" || e.status === "watched").length;
  const menu = (ev: MouseEvent) => openMenu(ev, [
    { label: t("media-collection-pick"), icon: <Plus />, run: props.onPick },
    { label: t("media-collection-rename"), icon: <PenLine />, run: async () => { const n = await askText(t("media-collection-rename"), props.c.name, t("action-save")); if (n?.trim()) media.update((m) => { const x = m.collections?.find((y) => y.id === props.c.id); if (x) x.name = n.trim(); }); } },
    ...(props.current ? [{ label: t("media-collection-leave"), icon: <X />, run: () => media.update((m) => toggleInCollection(m, props.c.id, props.current!)) }] : []),
    { label: t("media-collection-delete"), icon: <Trash2 />, danger: true, sep: true, run: async () => { if (await askConfirm(t("media-collection-delete"), t("media-collection-delete-body", { name: props.c.name }), t("action-delete"))) media.update((m) => { m.collections = (m.collections ?? []).filter((x) => x.id !== props.c.id); }); } },
  ]);
  const at = () => (props.current ? props.c.ids.indexOf(props.current) : -1);
  return (
    <div class="collection-card">
      <div class="collection-head">
        <strong dir="auto" class="ellipsis">{props.c.name}</strong>
        <span class="muted sm">{t("media-collection-progress", { done: done(), total: items().length })}</span>
        <span class="tb-fill" />
        <Show when={props.current && at() >= 0}>
          <button class="icon-btn sm" title={t("media-collection-earlier")} aria-label={t("media-collection-earlier")} disabled={at() <= 0} onClick={() => media.update((m) => moveInCollection(m, props.c.id, props.current!, -1))}><ArrowLeft class="flip-rtl" /></button>
          <button class="icon-btn sm" title={t("media-collection-later")} aria-label={t("media-collection-later")} disabled={at() >= props.c.ids.length - 1} onClick={() => media.update((m) => moveInCollection(m, props.c.id, props.current!, 1))}><ArrowRight class="flip-rtl" /></button>
        </Show>
        <button class="icon-btn sm" title={t("media-more")} aria-label={t("media-more")} aria-haspopup="menu" onClick={menu}><Ellipsis /></button>
      </div>
      <div class="meter sm"><span style={{ width: `${items().length ? (done() / items().length) * 100 : 0}%` }} /></div>
      <ol class="collection-strip">
        <For each={items()}>{(e, i) => (
          <li classList={{ current: e.id === props.current }}>
            <button class="collection-item" title={e.title} onClick={() => props.onOpen(e.id)}>
              <EntryCover e={e} />
              <span class="collection-no">{num(i() + 1)}</span>
              <Show when={e.status === "finished" || e.status === "watched"}><span class="collection-done"><StatusIcon status={e.status} /></span></Show>
              <span class="collection-title ellipsis" dir="auto">{e.title}</span>
            </button>
          </li>
        )}</For>
        <li><button class="collection-item add" title={t("media-collection-pick")} aria-label={t("media-collection-pick")} onClick={props.onPick}><Plus /></button></li>
      </ol>
    </div>
  );
}

/** Every collection on the shelf. */
function CollectionsView(props: { open: (id: string) => void }) {
  const [picking, setPicking] = createSignal<string | null>(null);
  const list = () => media.state.collections ?? [];
  return (
    <section class="stack collections-view">
      <div class="best-head">
        <p class="muted sm">{t("media-collections-help")}</p>
        <button class="btn sm" onClick={() => void newCollection([])}><Plus />{t("media-collection-new")}</button>
      </div>
      <For each={list()} fallback={<div class="empty-state"><LibraryBig /><p>{t("media-collections-empty")}</p></div>}>{(c) => (
        <CollectionCard c={c} onOpen={props.open} onPick={() => setPicking(c.id)} />
      )}</For>
      <Show when={picking()} keyed>{(cid) => (
        <TitlePicker title={t("media-collection-pick")} isOn={(id) => !!media.state.collections?.find((x) => x.id === cid)?.ids.includes(id)} toggle={(id) => media.update((m) => toggleInCollection(m, cid, id))} onClose={() => setPicking(null)} />
      )}</Show>
    </section>
  );
}

function entryMenu(ev: MouseEvent, e: Entry, open: () => void) {
  const kind = kindOf(e);
  const series = !isBookEntry(e) && e.mediaType === "series" && e.status !== "watched";
  const items: MenuItem[] = [
    { label: t("media-details"), icon: <PenLine />, run: open },
    { label: t("media-open-note"), icon: <FileText />, run: () => void openMediaNote(isBookEntry(e) ? "book" : "movie", e) },
    ...(e.link ? [{ label: t("media-open-link"), icon: <ExternalLink />, run: () => openLink(e) }] : []),
    ...(series ? [{ label: t("media-episode-next"), icon: <SkipForward />, run: () => setMovie(updateMovieProgress(copy(e as CinemaEntry), 1)) }] : []),
    ...(kind === "books" ? BOOK_STATUSES : MOVIE_STATUSES).map((s, i) => ({ label: statusLabel(kind, s), icon: <StatusIcon status={s} />, mark: e.status === s, sep: i === 0, run: () => setStatus(e, s) })),
    ...(isDone(e) ? [
      { label: t(kind === "books" ? "media-read-again" : "media-watch-again"), icon: <Repeat />, sep: true, run: () => setEntry(startAgain(copy(e), today())) },
      { label: t(kind === "books" ? "media-want-again-books" : "media-want-again-films"), icon: <BookmarkPlus />, mark: !!e.again, run: () => setAgain(e, !e.again) },
    ] : []),
    { label: inNext(e) ? t("media-next-remove") : t("media-next-add"), icon: <ListOrdered />, sep: !isDone(e), run: () => toggleNext(e) },
    { label: rankOf(kind, e.id) ? t("media-best-remove") : t("media-best-add"), icon: <Trophy />, run: () => toggleBest(kind, e.id) },
    { label: e.cover ? t("media-cover-change") : t("media-cover-choose"), icon: <ImagePlus />, run: () => void chooseCover(e) },
    { label: t("media-share"), icon: <Share2 />, run: () => void shareEntry(e) },
    { label: t("action-delete"), icon: <Trash2 />, danger: true, sep: true, run: () => void deleteEntry(e) },
  ];
  openMenu(ev, items);
}

/** Cover box in the add form: click to choose, drop or paste an image. */
function CoverDrop(props: { kind: Kind; file: File | null; onFile: (f: File | null) => void; series: boolean }) {
  const [url, setUrl] = createSignal("");
  const [over, setOver] = createSignal(false);
  let input!: HTMLInputElement;
  createEffect(() => {
    const f = props.file;
    const u = f ? URL.createObjectURL(f) : "";
    setUrl(u);
    onCleanup(() => { if (u) URL.revokeObjectURL(u); });
  });
  return (
    <div class="cover-drop" classList={{ poster: props.kind === "cinema", over: over(), filled: !!url() }}
      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); const f = imageFrom(e.dataTransfer?.files); if (f) props.onFile(f); }}>
      <button type="button" class="cover-drop-btn" aria-label={url() ? t("media-cover-change") : t("media-cover-choose")} onClick={() => input.click()}>
        <Show when={url()} fallback={<>
          <span class="cover-drop-icon">{props.kind === "books" ? <Library /> : props.series ? <Tv /> : <Clapperboard />}</span>
          <span class="cover-drop-label"><ImagePlus aria-hidden="true" />{t("media-cover-add")}</span>
          <small>{t("media-cover-hint")}</small>
        </>}>
          <img src={url()} alt="" draggable={false} />
          <span class="cover-edit-hint"><Camera aria-hidden="true" />{t("media-cover-change")}</span>
        </Show>
      </button>
      <Show when={url()}><button type="button" class="icon-btn xs cover-drop-x" title={t("media-cover-remove")} aria-label={t("media-cover-remove")} onClick={() => props.onFile(null)}><X /></button></Show>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { const f = imageFrom(e.currentTarget.files); if (f) props.onFile(f); e.currentTarget.value = ""; }} />
    </div>
  );
}

/** Add form: a title is all it needs. Cover, people and the rest are optional, here or later. */
function AddEntry(props: { kind: Kind; onClose: () => void; onAdded: (id: string) => void }) {
  const books = props.kind === "books";
  const [title, setTitle] = createSignal("");
  const [credits, setCredits] = createSignal<MediaCredit[]>([]);
  const [genres, setGenres] = createSignal<string[]>([]);
  const [pages, setPages] = createSignal(300);
  const [series, setSeries] = createSignal(false);
  const [seasons, setSeasons] = createSignal(1);
  const [perSeason, setPerSeason] = createSignal(10);
  const [runtime, setRuntime] = createSignal("");
  const [year, setYear] = createSignal("");
  const [yearEnd, setYearEnd] = createSignal("");
  const [status, setStatus] = createSignal<string>(books ? "to-read" : "watchlist");
  const [atSeason, setAtSeason] = createSignal(1);
  const [atEpisode, setAtEpisode] = createSignal(0);
  const [atPage, setAtPage] = createSignal(0);
  const [rec, setRec] = createSignal("");
  const [cover, setCover] = createSignal<File | null>(null);
  const [busy, setBusy] = createSignal(false);
  const int = (v: string, min = 0) => Math.max(min, Math.round(Number(v) || 0));
  // One entry per work: what is typed is looked up on the shelf first.
  const twins = createMemo(() => {
    if (!title().trim()) return [];
    const base = { title: title().trim(), notes: "", credits: credits() };
    return twinsOf(media.state, books ? { ...base, author: "" } : { ...base, director: "", mediaType: series() ? "series" : "movie", year: year().trim() });
  });
  const taken = () => twins().some((x) => x.sure);
  const near = createMemo(() => {
    const q = title().trim().toLowerCase();
    if (q.length < 3 || twins().length) return [];
    return ((books ? media.state.books : media.state.movies) as Entry[]).filter((e) => e.title.toLowerCase().includes(q)).slice(0, 4);
  });
  const add = async () => {
    setBusy(true);
    const now = Date.now();
    const coverPath = cover() ? await storeCover(cover()!) : null;
    const extra = { recommendedBy: rec() || undefined, ...(coverPath ? { cover: coverPath } : {}) };
    if (books) {
      const total = Math.max(1, pages());
      let b: BookEntry = withCredits({ id: newId("book"), title: title().trim(), author: "", status: "to-read", currentPage: 0, totalPages: total, genre: joinGenres(genres()), rating: 0, highlights: [], notes: "", ...extra, createdAt: now, updatedAt: now }, credits(), now);
      setBook(b); setBookStatus(b, status() as BookReadStatus);
      if (status() === "reading" && atPage() > 0) { b = media.state.books.find((x) => x.id === b.id)!; setBook(updateBookReadingPage(copy(b), atPage())); }
      props.onAdded(b.id);
    } else {
      const counts = Array.from({ length: Math.max(1, seasons()) }, () => Math.max(1, perSeason()));
      let m: CinemaEntry = withCredits({ id: newId("mov"), title: title().trim(), mediaType: series() ? "series" : "movie", status: "watchlist", director: "", year: year().trim(), ...(series() && yearEnd().trim() ? { yearEnd: yearEnd().trim() } : {}), genre: joinGenres(genres()), runtimeMin: int(runtime()), episodesWatched: 0, episodesTotal: 1, rating: 0, favoriteQuotes: [], notes: "", ...extra, createdAt: now, updatedAt: now }, credits(), now);
      if (series()) m = withSeasons(m, counts, now);
      setMovie(m); setMovieStatus(m, status() as CinemaWatchStatus);
      if (series() && status() === "watching") { m = media.state.movies.find((x) => x.id === m.id)!; setMovie(setSeasonEpisode(copy(m), atSeason(), atEpisode())); }
      props.onAdded(m.id);
    }
    props.onClose();
  };
  return (
    <Modal title={books ? t("media-add-book") : t("media-add-movie")} onClose={props.onClose} class="media-add">
      <form class="add-layout" onSubmit={(e) => { e.preventDefault(); if (title().trim() && !busy() && !taken()) void add(); }}
        onPaste={(e) => { const f = imageFrom(e.clipboardData?.files); if (f) { e.preventDefault(); setCover(f); } }}>
        <CoverDrop kind={props.kind} file={cover()} onFile={setCover} series={series()} />
        <div class="stack add-fields">
          <Show when={!books}>
            <div class="segmented type-seg" role="radiogroup" aria-label={t("media-type")}>
              <button type="button" role="radio" aria-checked={!series()} onClick={() => setSeries(false)}><Film />{t("media-movie")}</button>
              <button type="button" role="radio" aria-checked={series()} onClick={() => setSeries(true)}><Tv />{t("media-series")}</button>
            </div>
          </Show>
          <F icon={<PenLine />} label={t("media-title")}><input class="input" data-autofocus dir="auto" placeholder={books ? t("media-title-book-hint") : t("media-title-film-hint")} value={title()} onInput={(e) => setTitle(e.currentTarget.value)} /></F>
          <Show when={twins().length || near().length}>
            <div class="twins-inline" classList={{ warn: taken() }} role="status">
              <span>{taken() ? t(books ? "media-taken-book" : "media-taken-film") : twins().length ? t("media-taken-maybe") : t("media-taken-near")}</span>
              <For each={twins().length ? twins().map((x) => x.entry) : near()}>{(x) => <button type="button" class="chip" onClick={() => { props.onAdded(x.id); props.onClose(); }}><StatusIcon status={x.status} /><span dir="auto">{[x.title, subOf(x)].filter(Boolean).join(" · ")}</span></button>}</For>
            </div>
          </Show>
          <StatusPicker kind={props.kind} value={status()} onPick={setStatus} />
          <p class="add-hint"><Sparkle aria-hidden="true" />{t("media-add-hint")}</p>
          <details class="add-more">
            <summary><ChevronDown class="add-more-chev" aria-hidden="true" />{t("media-add-more")}<span class="muted sm">{t("media-optional")}</span></summary>
            <div class="stack add-more-body">
              <CreditsEditor roles={books ? ["author"] : ["director", "cast"]} credits={credits()} onChange={setCredits} />
              <div class="field mf"><span>{t("media-genres")}</span><ChipInput values={genres()} onChange={setGenres} suggestions={allGenres()} label={t("media-genres")} placeholder={t("media-genre-add")} /></div>
              <div class="form-grid">
                <Show when={books}><F icon={<FileStack />} label={t("media-pages")}><input class="input num" type="number" min="1" value={pages()} onInput={(e) => setPages(int(e.currentTarget.value, 1))} /></F></Show>
                <Show when={!books}><YearField live series={series()} year={year()} yearEnd={yearEnd()} onChange={(a, b) => { setYear(a); setYearEnd(b); }} /></Show>
                <Show when={!books && !series()}><F icon={<Timer />} label={t("media-runtime")}><input class="input num" type="number" min="0" value={runtime()} onInput={(e) => setRuntime(e.currentTarget.value)} /></F></Show>
                <Show when={!books && series()}>
                  <F icon={<Layers />} label={t("media-seasons-count")}><input class="input num" type="number" min="1" max="99" value={seasons()} onInput={(e) => setSeasons(Math.min(99, int(e.currentTarget.value, 1)))} /></F>
                  <F icon={<ListVideo />} label={t("media-episodes-per-season")}><input class="input num" type="number" min="1" value={perSeason()} onInput={(e) => setPerSeason(int(e.currentTarget.value, 1))} /></F>
                </Show>
                <Show when={!books && series() && status() === "watching"}>
                  <F icon={<Layers />} label={t("media-season")}>
                    <select class="select" value={atSeason()} onChange={(e) => { setAtSeason(Number(e.currentTarget.value)); setAtEpisode(0); }}>
                      <For each={Array.from({ length: Math.max(1, seasons()) }, (_, i) => i + 1)}>{(n) => <option value={n}>{t("media-season-n", { n })}</option>}</For>
                    </select>
                  </F>
                  <F icon={<ListVideo />} label={t("media-episodes-seen")}><input class="input num" type="number" min="0" max={perSeason()} value={atEpisode()} onInput={(e) => setAtEpisode(Math.min(perSeason(), int(e.currentTarget.value)))} /></F>
                </Show>
                <Show when={books && status() === "reading"}>
                  <F icon={<BookmarkPlus />} label={t("media-page-now")}><input class="input num" type="number" min="0" max={pages()} value={atPage()} onInput={(e) => setAtPage(Math.min(pages(), int(e.currentTarget.value)))} /></F>
                </Show>
                <Show when={peoplePaths().length}>
                  <F icon={<UserRound />} label={t("media-recommended-label")}>
                    <select class="select" value={rec()} onChange={(e) => setRec(e.currentTarget.value)}>
                      <option value="">{t("media-recommended-none")}</option>
                      <For each={peoplePaths()}>{(p) => <option value={p}>{personName(p)}</option>}</For>
                    </select>
                  </F>
                </Show>
              </div>
            </div>
          </details>
        </div>
        <div class="modal-actions"><button type="button" class="btn" onClick={props.onClose}>{t("action-cancel")}</button><button class="btn primary" disabled={!title().trim() || busy() || taken()}><Plus />{t("action-add")}</button></div>
      </form>
    </Modal>
  );
}

/** Who recommended it (a person note), a web link, where to watch or the book format, and tags. */
function ExtraFields(props: { e: Entry }) {
  const save = (patch: Record<string, unknown>) => patchEntry(props.e, patch);
  const pickPerson = async (name: string) => {
    const path = await personByName(name);
    if (path) save({ recommendedBy: path });
  };
  return (
    <div class="form-grid">
      <F icon={<UserRound />} label={t("media-recommended-label")}>
        <span class="input-with-btn">
          <PersonPicker class="select picker-select" icon={<UserRound />} exclude={props.e.recommendedBy ? [props.e.recommendedBy] : []}
            label={props.e.recommendedBy ? personName(props.e.recommendedBy) : t("media-recommended-none")} onPick={(n) => void pickPerson(n)} />
          <Show when={props.e.recommendedBy}><button type="button" class="icon-btn" title={t("media-recommended-none")} aria-label={t("media-recommended-none")} onClick={() => save({ recommendedBy: undefined })}><X /></button></Show>
        </span>
      </F>
      <Show when={isBookEntry(props.e)} fallback={
        <F icon={<MonitorPlay />} label={t("media-platform")}><input class="input" dir="auto" value={(props.e as CinemaEntry).platform ?? ""} onChange={(ev) => save({ platform: ev.currentTarget.value.trim() || undefined })} /></F>
      }>
        <F icon={<Tablet />} label={t("media-format")}>
          <select class="select" value={(props.e as BookEntry).format ?? ""} onChange={(ev) => save({ format: (ev.currentTarget.value || undefined) as BookEntry["format"] })}>
            <option value="">-</option>
            <option value="paper">{t("media-format-paper")}</option>
            <option value="ebook">{t("media-format-ebook")}</option>
            <option value="audio">{t("media-format-audio")}</option>
          </select>
        </F>
      </Show>
      <F icon={<Link />} label={t("media-link")}>
        <span class="input-with-btn">
          <input class="input" type="url" dir="ltr" placeholder="https://" value={props.e.link ?? ""} onChange={(ev) => save({ link: ev.currentTarget.value.trim() || undefined })} />
          <Show when={props.e.link}><button type="button" class="icon-btn" title={t("media-open-link")} aria-label={t("media-open-link")} onClick={(ev) => { ev.preventDefault(); openLink(props.e); }}><ExternalLink /></button></Show>
        </span>
      </F>
      <F icon={<Hash />} label={t("media-tags")}><input class="input" dir="auto" value={(props.e.tags ?? []).join(", ")} onChange={(ev) => save({ tags: ev.currentTarget.value.split(",").map((x) => x.trim().replace(/^#/, "")).filter(Boolean) })} /></F>
    </div>
  );
}

/** Pick titles from the whole shelf (books, films and series alike) with on/off toggles. */
function TitlePicker(props: { title: string; only?: Kind; exclude?: string; isOn: (id: string) => boolean; toggle: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = createSignal("");
  const [only, setOnly] = createSignal<"all" | Kind>(props.only ?? "all");
  const pool = createMemo(() => {
    const s = q().trim().toLowerCase();
    const all: Entry[] = [...(only() !== "cinema" ? media.state.books : []), ...(only() !== "books" ? media.state.movies : [])];
    return all.filter((e) => e.id !== props.exclude && (!s || [e.title, subOf(e), e.genre].some((x) => (x ?? "").toLowerCase().includes(s))));
  });
  return (
    <Modal title={props.title} onClose={props.onClose} class="related-picker">
      <div class="stack">
        <label class="search-field wide"><Search aria-hidden="true" /><input class="input" type="search" dir="auto" data-autofocus placeholder={t("media-search")} aria-label={t("media-search")} value={q()} onInput={(e) => setQ(e.currentTarget.value)} /></label>
        <Show when={!props.only}><div class="segmented" role="radiogroup" aria-label={t("media-type")}>
          <button type="button" role="radio" aria-checked={only() === "all"} onClick={() => setOnly("all")}>{t("media-all")}</button>
          <button type="button" role="radio" aria-checked={only() === "books"} onClick={() => setOnly("books")}><Library />{t("media-books")}</button>
          <button type="button" role="radio" aria-checked={only() === "cinema"} onClick={() => setOnly("cinema")}><Clapperboard />{t("media-movies")}</button>
        </div></Show>
        <ul class="pick-list" role="listbox" aria-multiselectable="true">
          <For each={pool()} fallback={<li class="muted sm pick-empty">{t("no-results")}</li>}>{(e) => (
            <li>
              <button type="button" class="pick-row" role="option" aria-selected={props.isOn(e.id)} onClick={() => props.toggle(e.id)}>
                <EntryCover e={e} />
                <span class="stack">
                  <strong dir="auto" class="ellipsis">{e.title}</strong>
                  <span class="muted sm ellipsis"><KindIcon entry={e} class="inline-ic" />{kindText(e)}<Show when={subOf(e)}> · <span dir="auto">{subOf(e)}</span></Show></span>
                </span>
                <span class="pick-check">{props.isOn(e.id) ? <Check /> : <Plus />}</span>
              </button>
            </li>
          )}</For>
        </ul>
        <div class="modal-actions"><button type="button" class="btn primary" onClick={props.onClose}>{t("action-done")}</button></div>
      </div>
    </Modal>
  );
}

/** Linked titles: open one, unlink it, or pick more. */
function RelatedSection(props: { e: Entry; onOpen: (id: string) => void }) {
  const [picking, setPicking] = createSignal(false);
  const list = () => (props.e.related ?? []).map((id) => findMediaEntry(id)?.e).filter((x): x is Entry => !!x);
  return (
    <section class="stack">
      <div class="section-head">
        <h3 class="section-title"><Link aria-hidden="true" />{t("media-related")}<Show when={list().length}><span class="count">{num(list().length)}</span></Show></h3>
        <button class="btn sm" onClick={() => setPicking(true)}><Plus />{t("media-related-add")}</button>
      </div>
      <Show when={list().length} fallback={<p class="muted sm">{t("media-related-empty")}</p>}>
        <ul class="related-list">
          <For each={list()}>{(r) => (
            <li class="related-item">
              <button class="related-main" onClick={() => props.onOpen(r.id)} title={r.title}>
                <EntryCover e={r} />
                <span class="stack">
                  <strong dir="auto" class="ellipsis">{r.title}</strong>
                  <span class="muted sm ellipsis"><KindIcon entry={r} class="inline-ic" />{kindText(r)}</span>
                  <span class="muted sm ellipsis"><StatusIcon status={r.status} class="inline-ic" />{statusText(isBookEntry(r), r.status)}</span>
                </span>
              </button>
              <button class="icon-btn xs" title={t("media-related-remove")} aria-label={t("media-related-remove")} onClick={() => media.update((m) => unlinkEntries(m, props.e.id, r.id))}><Unlink /></button>
            </li>
          )}</For>
        </ul>
      </Show>
      <Show when={picking()}>
        <TitlePicker title={t("media-related-pick")} exclude={props.e.id} isOn={(id) => (props.e.related ?? []).includes(id)} onClose={() => setPicking(false)}
          toggle={(id) => media.update((m) => ((props.e.related ?? []).includes(id) ? unlinkEntries(m, props.e.id, id) : linkEntries(m, props.e.id, id)))} />
      </Show>
    </section>
  );
}

/** Seasons of a series: episodes per season, progress, mark a season watched, and each episode's own stars and review. */
function SeasonsSection(props: { m: CinemaEntry }) {
  const counts = () => seasonCounts(props.m);
  const pos = () => seasonPosition(props.m);
  const [openSeason, setOpenSeason] = createSignal<number | null>(null);
  const setCounts = (next: number[]) => setMovie(withSeasons(copy(props.m), next));
  const setEpisodeNote = (season: number, ep: number, n: MediaPartNote) => {
    const key = episodeKey(season, ep);
    const notes = { ...(props.m.episodeNotes ?? {}) };
    const clean: MediaPartNote = { ...(n.title ? { title: n.title } : {}), ...(n.rating ? { rating: n.rating } : {}), ...(n.review ? { review: n.review } : {}) };
    if (Object.keys(clean).length) notes[key] = clean; else delete notes[key];
    setMovie({ ...copy(props.m), episodeNotes: notes, updatedAt: Date.now() });
  };
  return (
    <section class="stack">
      <div class="section-head">
        <h3 class="section-title"><Layers aria-hidden="true" />{t("media-seasons")}<span class="count">{num(counts().length)}</span></h3>
        <div class="row">
          <Show when={counts().length > 1}><button class="icon-btn sm" title={t("media-season-remove")} aria-label={t("media-season-remove")} onClick={() => setCounts(counts().slice(0, -1))}><Minus /></button></Show>
          <button class="btn sm" onClick={() => setCounts([...counts(), counts()[counts().length - 1] ?? 10])}><Plus />{t("media-season-add")}</button>
        </div>
      </div>
      <ul class="season-list">
        <For each={counts()}>{(count, i) => {
          const sn = () => i() + 1;
          const seen = () => seasonWatched(props.m, sn());
          const done = () => seen() >= count;
          const current = () => !done() && pos().season === sn() && props.m.status === "watching";
          const rated = () => Array.from({ length: count }, (_, k) => props.m.episodeNotes?.[episodeKey(sn(), k + 1)]?.rating ?? 0).filter(Boolean);
          const avg = () => (rated().length ? Math.round((rated().reduce((a, b) => a + b, 0) / rated().length) * 10) / 10 : 0);
          return (
            <li class="season-block" classList={{ open: openSeason() === sn() }}>
              <div class="season-row" classList={{ done: done(), current: current() }}>
                <button class="season-name" aria-expanded={openSeason() === sn()} title={t("media-season-episodes-show")} onClick={() => setOpenSeason(openSeason() === sn() ? null : sn())}>
                  <ChevronDown class="season-chev" aria-hidden="true" />
                  {done() ? <StatusIcon status="watched" /> : current() ? <StatusIcon status="watching" /> : <Layers class="season-ic" aria-hidden="true" />}
                  {t("media-season-n", { n: sn() })}
                  <Show when={avg()}><span class="season-avg"><Star aria-hidden="true" />{num(avg())}</span></Show>
                </button>
                <div class="meter sm" role="progressbar" aria-valuenow={Math.round((seen() / count) * 100)} aria-valuemin="0" aria-valuemax="100" aria-label={t("media-season-n", { n: sn() })}><span style={{ width: `${(seen() / count) * 100}%` }} /></div>
                <label class="season-count"><span class="muted sm">{num(seen())} /</span>
                  <input class="input sm num" type="number" min="1" max="999" value={count} aria-label={t("media-episodes-in-season", { n: sn() })} title={t("media-episodes-in-season", { n: sn() })} onChange={(e) => { const next = [...counts()]; next[i()] = Number(e.currentTarget.value) || 1; setCounts(next); }} />
                </label>
                <button class="icon-btn sm" classList={{ on: done() }} title={done() ? t("media-season-unwatch") : t("media-season-watched")} aria-label={done() ? t("media-season-unwatch") : t("media-season-watched")}
                  onClick={() => setMovie(setSeasonEpisode(copy(props.m), sn(), done() ? 0 : count))}><ListChecks /></button>
              </div>
              <Show when={openSeason() === sn()}>
                <ul class="part-list">
                  <For each={Array.from({ length: count }, (_, k) => k + 1)}>{(ep) => {
                    const note = () => props.m.episodeNotes?.[episodeKey(sn(), ep)] ?? {};
                    return (
                      <PartRow label={t("media-episode-short", { n: ep })} done={seen() >= ep} markLabel={t("media-watched-up-to")}
                        onMark={() => setMovie(setSeasonEpisode(copy(props.m), sn(), seen() === ep ? ep - 1 : ep))}
                        title={note().title} onTitle={(v) => setEpisodeNote(sn(), ep, { ...note(), title: v.trim() || undefined })}
                        note={note()} onChange={(n) => setEpisodeNote(sn(), ep, { ...n, title: note().title })} />
                    );
                  }}</For>
                </ul>
              </Show>
            </li>
          );
        }}</For>
      </ul>
    </section>
  );
}

/** Season picker and episode stepper for a series in the detail view. */
function EpisodeStepper(props: { m: CinemaEntry }) {
  const pos = () => seasonPosition(props.m);
  return (
    <div class="ep-stepper">
      <div class="progress-line">
        <Show when={pos().seasons > 1}>
          <label class="mini-field"><Layers aria-hidden="true" />
            <select class="select sm" aria-label={t("media-season")} value={pos().season} onChange={(e) => setMovie(setSeasonEpisode(copy(props.m), Number(e.currentTarget.value), 0))}>
              <For each={seasonCounts(props.m)}>{(_, i) => <option value={i() + 1}>{t("media-season-n", { n: i() + 1 })}</option>}</For>
            </select>
          </label>
        </Show>
        <button class="icon-btn" aria-label={t("media-episode-back")} title={t("media-episode-back")} disabled={props.m.episodesWatched <= 0} onClick={() => setMovie(updateMovieProgress(copy(props.m), -1))}><Minus /></button>
        <span class="ep-now">{t("media-season-episode", { episode: pos().episode, total: pos().total })}</span>
        <button class="icon-btn" aria-label={t("media-episode-next")} title={t("media-episode-next")} disabled={props.m.episodesWatched >= props.m.episodesTotal} onClick={() => setMovie(updateMovieProgress(copy(props.m), 1))}><Plus /></button>
      </div>
      <div class="meter" role="progressbar" aria-label={props.m.title} aria-valuenow={computeSeriesProgressPercent(props.m)} aria-valuemin="0" aria-valuemax="100"><span style={{ width: `${computeSeriesProgressPercent(props.m)}%` }} /></div>
      <span class="muted sm">{t("media-episodes", { watched: props.m.episodesWatched, total: props.m.episodesTotal })}</span>
    </div>
  );
}

function PageStepper(props: { b: BookEntry }) {
  return (
    <div class="ep-stepper">
      <div class="progress-line">
        <button class="icon-btn" aria-label={t("media-pages-back")} title={t("media-pages-back")} onClick={() => setBook(updateBookReadingPage(copy(props.b), props.b.currentPage - 10))}><Minus /></button>
        <label class="page-input">{t("media-page-label")}<input class="input sm num" type="number" min="0" max={props.b.totalPages} value={props.b.currentPage} onChange={(e) => setBook(updateBookReadingPage(copy(props.b), Number(e.currentTarget.value)))} /><span class="muted">/ {num(props.b.totalPages)}</span></label>
        <button class="icon-btn" aria-label={t("media-pages-forward")} title={t("media-pages-forward")} onClick={() => setBook(updateBookReadingPage(copy(props.b), props.b.currentPage + 10))}><Plus /></button>
      </div>
      <div class="meter" role="progressbar" aria-label={props.b.title} aria-valuenow={computeBookProgressPercent(props.b)} aria-valuemin="0" aria-valuemax="100"><span style={{ width: `${computeBookProgressPercent(props.b)}%` }} /></div>
    </div>
  );
}

/** Highlights (books, with page) or favourite lines (films and series). */
function QuotesSection(props: { e: Entry }) {
  const [quote, setQuote] = createSignal("");
  const [page, setPage] = createSignal("");
  const book = () => isBookEntry(props.e);
  const add = () => {
    if (!quote().trim()) return;
    const e = props.e;
    if (isBookEntry(e)) setBook(addBookHighlight(copy(e), quote(), Number(page()) || e.currentPage || undefined));
    else setMovie({ ...copy(e), favoriteQuotes: [quote().trim(), ...e.favoriteQuotes], updatedAt: Date.now() });
    setQuote(""); setPage("");
  };
  return (
    <section class="stack">
      <h3 class="section-title"><Quote aria-hidden="true" />{book() ? t("media-highlights") : t("media-quotes-title")}</h3>
      <form class="quick-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input class="input" dir="auto" placeholder={book() ? t("media-add-highlight") : t("media-add-quote")} aria-label={book() ? t("media-add-highlight") : t("media-add-quote")} value={quote()} onInput={(e) => setQuote(e.currentTarget.value)} />
        <Show when={book()}><input class="input sm num page-no" type="number" min="1" placeholder={t("media-page-label")} aria-label={t("media-page-label")} value={page()} onInput={(e) => setPage(e.currentTarget.value)} /></Show>
        <button class="btn sm" disabled={!quote().trim()}><Plus />{t("action-add")}</button>
      </form>
      <ul class="quote-list">
        <Show when={isBookEntry(props.e)} fallback={
          <For each={(props.e as CinemaEntry).favoriteQuotes} fallback={<li class="muted sm">{t("media-no-quotes")}</li>}>
            {(q, i) => <li><blockquote dir="auto">{q}</blockquote><span /><button class="icon-btn xs" aria-label={t("action-delete")} onClick={() => { const m = props.e as CinemaEntry; setMovie({ ...copy(m), favoriteQuotes: m.favoriteQuotes.filter((_, j) => j !== i()), updatedAt: Date.now() }); }}><Trash2 /></button></li>}
          </For>
        }>
          <For each={(props.e as BookEntry).highlights} fallback={<li class="muted sm">{t("media-no-highlights")}</li>}>
            {(h) => <li><blockquote dir="auto">{h.quote}</blockquote><span class="muted sm">{h.page ? t("media-page", { page: h.page }) : ""}</span><button class="icon-btn xs" aria-label={t("action-delete")} onClick={() => { const b = props.e as BookEntry; setBook({ ...copy(b), highlights: b.highlights.filter((x) => x.id !== h.id), updatedAt: Date.now() }); }}><Trash2 /></button></li>}
          </For>
        </Show>
      </ul>
    </section>
  );
}

const openLink = (e: Entry) => { if (e.link) void backend.openUrl(/^[a-z][\w+.-]*:/i.test(e.link) ? e.link : `https://${e.link}`); };

/** Before you start: the titles this one follows that are still open. */
function NeedsFirst(props: { e: Entry; onOpen: (id: string) => void }) {
  const open = () => (isDone(props.e) ? [] : openNeeds(media.state, props.e.id));
  return (
    <Show when={open().length}>
      <div class="needs-first" role="note">
        <Info aria-hidden="true" />
        <span>{t(kindOf(props.e) === "books" ? "media-first-books" : "media-first-films")}</span>
        <For each={open()}>{(x) => <button class="chip" dir="auto" onClick={() => props.onOpen(x.id)}>{x.title}</button>}</For>
      </div>
    </Show>
  );
}

/** How many times it was read or seen, when, and whether it is wanted again. */
function TimesSection(props: { e: Entry }) {
  const book = () => isBookEntry(props.e);
  const views = () => viewsOf(props.e);
  const [open, setOpen] = createSignal(false);
  const save = (next: MediaView[]) => setEntry(withViews(copy(props.e), next));
  const patch = (i: number, p: Partial<MediaView>) => save(views().map((v, j) => (j === i ? { ...v, ...p } : v)));
  return (
    <Show when={views().length || props.e.again}>
      <section class="stack">
        <div class="section-head">
          <h3 class="section-title"><Repeat aria-hidden="true" />{t(book() ? "media-times-books" : "media-times-films", { n: views().length })}</h3>
          <button class="btn sm ghost" aria-expanded={open()} onClick={() => setOpen(!open())}>{t(open() ? "media-times-close" : "media-times-edit")}</button>
        </div>
        <Show when={open()} fallback={<Show when={views().some((v) => v.date)}><p class="muted sm times-dates">{views().filter((v) => v.date).map((v) => fmtDate(v.date)).join(" · ")}</p></Show>}>
          <ol class="times-list">
            <For each={views().map((_, i) => i)}>{(i) => (
              <li>
                <span class="best-rank">{num(i + 1)}</span>
                <DatePicker label={t("media-times-date")} clearable value={views()[i]?.date ?? ""} onChange={(v) => patch(i, { date: v || undefined })} />
                <Stars small label={t("media-rating")} value={views()[i]?.rating ?? 0} onChange={(v) => patch(i, { rating: v || undefined })} />
                <input class="input sm times-note" dir="auto" placeholder={t("media-times-note")} aria-label={t("media-times-note")} value={views()[i]?.note ?? ""} onChange={(ev) => patch(i, { note: ev.currentTarget.value.trim() || undefined })} />
                <button class="icon-btn sm" title={t("action-delete")} aria-label={t("action-delete")} onClick={() => save(views().filter((_, j) => j !== i))}><Trash2 /></button>
              </li>
            )}</For>
          </ol>
          <button class="btn sm ghost align-start" onClick={() => save([...views(), {}])}><Plus />{t("media-times-add")}</button>
        </Show>
        <div class="row wrap">
          <Show when={isDone(props.e)}><button class="btn sm" onClick={() => setEntry(startAgain(copy(props.e), today()))}><Repeat />{t(book() ? "media-read-again" : "media-watch-again")}</button></Show>
          <button class="btn sm" aria-pressed={!!props.e.again} onClick={() => setAgain(props.e, !props.e.again)}>{props.e.again ? <Check /> : <BookmarkPlus />}{t(book() ? "media-want-again-books" : "media-want-again-films")}</button>
        </div>
      </section>
    </Show>
  );
}

/** What comes before this title, and what it comes before. */
function NeedsSection(props: { e: Entry; onOpen: (id: string) => void }) {
  const [picking, setPicking] = createSignal(false);
  const before = () => (props.e.needs ?? []).map((id) => findMediaEntry(id)?.e).filter((x): x is Entry => !!x);
  const after = () => ([...media.state.books, ...media.state.movies] as Entry[]).filter((x) => x.needs?.includes(props.e.id));
  const toggle = (id: string) => {
    let ok = true;
    media.update((m) => { ok = toggleNeed(m, props.e.id, id); });
    if (!ok) toast(t("media-needs-loop"), true);
  };
  const chip = (x: Entry, onRemove?: () => void) => (
    <span class="ci-chip needs-chip" classList={{ linked: timesOf(x) > 0 }}>
      <button type="button" class="credit-main" onClick={() => props.onOpen(x.id)}><StatusIcon status={x.status} /><span dir="auto">{x.title}</span></button>
      <Show when={onRemove}><button type="button" class="chip-x" title={t("media-remove-item", { name: x.title })} aria-label={t("media-remove-item", { name: x.title })} onClick={onRemove}><X /></button></Show>
    </span>
  );
  return (
    <section class="stack">
      <div class="section-head">
        <h3 class="section-title"><ListOrdered aria-hidden="true" />{t("media-order")}</h3>
        <button class="btn sm" onClick={() => setPicking(true)}><Plus />{t("media-needs-add")}</button>
      </div>
      <Show when={before().length || after().length} fallback={<p class="muted sm">{t("media-needs-empty")}</p>}>
        <Show when={before().length}><div class="needs-row"><span class="muted sm">{t("media-needs-before")}</span><For each={before()}>{(x) => chip(x, () => toggle(x.id))}</For></div></Show>
        <Show when={after().length}><div class="needs-row"><span class="muted sm">{t("media-needs-after")}</span><For each={after()}>{(x) => chip(x)}</For></div></Show>
      </Show>
      <Show when={picking()}><TitlePicker title={t("media-needs-pick")} exclude={props.e.id} isOn={(id) => (props.e.needs ?? []).includes(id)} toggle={toggle} onClose={() => setPicking(false)} /></Show>
    </section>
  );
}

/** What a title opens on: the cover over a soft backdrop, the main facts, one-tap actions, then the details. */
function EntryOverview(props: { e: Entry; onOpen: (id: string) => void; onEdit: () => void; more: (ev: MouseEvent) => void; dates: string }) {
  const e = () => props.e;
  const book = () => isBookEntry(e());
  const kind = () => kindOf(e());
  const mv = () => e() as CinemaEntry;
  const bk = () => e() as BookEntry;
  const series = () => !book() && mv().mediaType === "series";
  const rank = () => rankOf(kind(), e().id);
  const [bg] = createResource(() => e().cover, (p) => blobUrl(p).catch(() => ""));
  const credits = () => creditsOf(e());
  const roles = () => (book() ? BOOK_ROLES : CINEMA_ROLES).filter((r) => credits().some((c) => c.role === r));
  const facts = () => {
    const x = e();
    const out: { icon: JSX.Element; text: string }[] = [];
    if (isBookEntry(x)) {
      if (x.totalPages > 1) out.push({ icon: <FileStack />, text: t("media-pages-n", { n: x.totalPages }) });
      if (x.format) out.push({ icon: <Tablet />, text: t(`media-format-${x.format}` as "media-format-paper") });
    } else {
      if (x.year || x.yearEnd) out.push({ icon: <CalendarDays />, text: yearText(x) });
      if (x.mediaType === "series") out.push({ icon: <Layers />, text: t("media-seasons-n", { n: seasonCounts(x).length }) });
      if (x.runtimeMin) out.push({ icon: <Timer />, text: t("media-minutes", { n: x.runtimeMin }) });
      if (x.platform) out.push({ icon: <MonitorPlay />, text: x.platform });
    }
    return out;
  };
  const added = () => (e().createdAt ? new Date(e().createdAt).toLocaleDateString(locale(), { year: "numeric", month: "short", day: "numeric" }) : "");
  return (
    <div class="mo">
      <header class="mo-hero" style={{ "--cover": coverColor(e().title || "?") }}>
        <Show when={e().cover && bg()}>{(u) => <img class="mo-backdrop" src={u()} alt="" aria-hidden="true" draggable={false} />}</Show>
        <div class="mo-cover">
          <EntryCover e={e()} />
          <Show when={rank()}>{(r) => <span class="rank-badge"><Trophy aria-hidden="true" />{num(r())}</span>}</Show>
        </div>
        <div class="mo-head">
          <div class="mo-kind">
            <span><KindIcon entry={e()} class="inline-ic" />{kindText(e())}</span>
            <span class={`mo-status st-${e().status}`}><StatusIcon status={e().status} />{statusLabel(kind(), e().status)}</span>
          </div>
          <h3 class="mo-title" dir="auto">{e().title}</h3>
          <Show when={subOf(e())}><p class="mo-sub" dir="auto">{subOf(e())}</p></Show>
          <Show when={facts().length}>
            <ul class="mo-facts"><For each={facts()}>{(f) => <li dir="auto">{f.icon}<span>{f.text}</span></li>}</For></ul>
          </Show>
          <div class="mo-rate">
            <Stars label={t("media-rating")} value={e().rating} onChange={(v) => patchEntry(e(), { rating: v })} />
            <Show when={e().score}><span class="mo-score"><strong>{scoreText(e().score!)}</strong><span class="muted"> / {num(10)}</span></span></Show>
          </div>
          <Show when={genresOf(e().genre).length}>
            <div class="mo-genres"><For each={genresOf(e().genre)}>{(g) => <span class="chip" dir="auto">{g}</span>}</For></div>
          </Show>
        </div>
      </header>

      <div class="mo-actions" role="toolbar" aria-label={t("media-details")}>
        <Show when={e().link}><button class="btn sm primary" title={e().link} onClick={() => openLink(e())}><ExternalLink />{t("media-open-link")}</button></Show>
        <button class="btn sm" onClick={() => void openMediaNote(book() ? "book" : "movie", e())}><NotebookPen />{t("media-open-note")}</button>
        <button class="btn sm best-btn" classList={{ on: !!rank() }} aria-pressed={!!rank()} title={rank() ? t("media-best-rank", { rank: rank()! }) : t("media-best-add")} onClick={() => toggleBest(kind(), e().id)}>
          <Trophy /><span class="best-label">{rank() ? t("media-best-rank", { rank: rank()! }) : t("media-best-add")}</span>
        </button>
        <button class="btn sm" aria-pressed={inNext(e())} onClick={() => toggleNext(e())}><ListOrdered />{inNext(e()) ? t("media-next-in", { n: nextIds(kind()).indexOf(e().id) + 1 }) : t("media-next-add")}</button>
        <button class="btn sm" onClick={props.onEdit}><PenLine />{t("media-edit")}</button>
        <button class="icon-btn" title={t("media-more")} aria-label={t("media-more")} aria-haspopup="menu" onClick={props.more}><Ellipsis /></button>
      </div>

      <section class="mo-progress stack">
        <StatusPicker kind={kind()} value={e().status} onPick={(s) => setStatus(e(), s)} />
        <Show when={book() && e().status !== "to-read"}><PageStepper b={bk()} /></Show>
        <Show when={series()}><EpisodeStepper m={mv()} /></Show>
        <Show when={props.dates}><p class="muted sm detail-dates"><CalendarDays aria-hidden="true" />{props.dates}</p></Show>
        <NeedsFirst e={e()} onOpen={props.onOpen} />
      </section>
      <TimesSection e={e()} />
      <NeedsSection e={e()} onOpen={props.onOpen} />

      <Show when={e().notes.trim()}>
        <section class="stack">
          <h3 class="section-title"><NotebookPen aria-hidden="true" />{t("media-notes")}</h3>
          <p class="mo-notes" dir="auto">{e().notes.trim()}</p>
        </section>
      </Show>

      <Show when={roles().length}>
        <section class="stack">
          <h3 class="section-title"><Users aria-hidden="true" />{t("media-people")}</h3>
          <dl class="mo-credits">
            <For each={roles()}>{(r) => (
              <div class="mo-credit">
                <dt>{roleLabel(r)}</dt>
                <dd>
                  <For each={credits().filter((c) => c.role === r)}>{(c) => (
                    <Show when={c.path && markdownPaths().includes(c.path)} fallback={<span class="chip" dir="auto">{c.name}</span>}>
                      <button class="chip linked" onClick={() => openNote(c.path!)} title={t("media-open-note")}>
                        {COMPANY_ROLES.includes(r) ? <Building2 aria-hidden="true" /> : <UserRound aria-hidden="true" />}<span dir="auto">{c.name}</span>
                      </button>
                    </Show>
                  )}</For>
                </dd>
              </div>
            )}</For>
          </dl>
        </section>
      </Show>

      <Show when={series()}><SeasonsSection m={mv()} /></Show>
      <Show when={book() && bk().chapters?.length}><ChaptersSection b={bk()} /></Show>
      <Show when={collectionsOf(media.state, e().id).length}><CollectionSection e={e()} onOpen={props.onOpen} /></Show>
      <Show when={(e().related ?? []).length}><RelatedSection e={e()} onOpen={props.onOpen} /></Show>
      <QuotesSection e={e()} />

      <section class="stack">
        <h3 class="section-title"><Info aria-hidden="true" />{t("media-about")}</h3>
        <dl class="mo-about">
          <Show when={e().recommendedBy}>{(who) => (
            <div><dt><UserRound aria-hidden="true" />{t("media-recommended-label")}</dt><dd><button class="link-btn" onClick={() => openNote(who())} dir="auto">{personName(who())}</button></dd></div>
          )}</Show>
          <Show when={e().link}>{(l) => (
            <div><dt><Link aria-hidden="true" />{t("media-link")}</dt><dd><button class="link-btn mo-url" dir="ltr" title={l()} onClick={() => openLink(e())}>{l().replace(/^https?:\/\/(www\.)?/i, "")}</button></dd></div>
          )}</Show>
          <Show when={(e().tags ?? []).length}>
            <div><dt><Hash aria-hidden="true" />{t("media-tags")}</dt><dd class="mo-tags"><For each={e().tags}>{(tg) => <span class="chip" dir="auto">#{tg}</span>}</For></dd></div>
          </Show>
          <Show when={added()}>
            <div><dt><Plus aria-hidden="true" />{t("media-added")}</dt><dd>{added()}</dd></div>
          </Show>
        </dl>
        <button class="btn sm ghost align-start" onClick={props.onEdit}><PenLine />{t("media-edit-info")}</button>
      </section>
    </div>
  );
}

/** Book, film or series detail: everything about one title. */
function EntryDetail(props: { id: string; onClose: () => void; onOpen: (id: string) => void }) {
  const found = () => findMediaEntry(props.id)?.e;
  return (
    <Show when={found()}>
      {(e) => {
        const book = () => isBookEntry(e());
        const kind = () => kindOf(e());
        const mv = () => e() as CinemaEntry;
        const bk = () => e() as BookEntry;
        const series = () => !book() && mv().mediaType === "series";
        const rank = () => rankOf(kind(), e().id);
        const [showChapters, setShowChapters] = createSignal(false);
        const [pickingRelated, setPickingRelated] = createSignal(false);
        // Opens on a calm overview; Edit shows the full form.
        const [editing, setEditing] = createSignal(false);
        const openEdit = () => setEditing(true);
        const text = (k: string) => (ev: Event & { currentTarget: HTMLInputElement | HTMLTextAreaElement }) => patchEntry(e(), { [k]: ev.currentTarget.value });
        const more = (ev: MouseEvent) => openMenu(ev, [
          { label: e().cover ? t("media-cover-change") : t("media-cover-choose"), icon: <ImagePlus />, run: () => void chooseCover(e()) },
          ...(e().cover ? [{ label: t("media-cover-remove"), icon: <X />, run: () => clearCover(e()) }] : []),
          { label: t("media-share"), icon: <Share2 />, sep: true, run: () => void shareEntry(e()) },
          { label: t("action-delete"), icon: <Trash2 />, danger: true, sep: true, run: () => void deleteEntry(e()).then((ok) => ok && props.onClose()) },
        ]);
        const setType = (s: boolean) => {
          if (s === series()) return;
          const m = copy(mv());
          if (s) setMovie(withSeasons({ ...m, mediaType: "series", episodesWatched: m.status === "watched" ? 10 : 0 }, [10]));
          else { delete m.seasons; setMovie({ ...m, mediaType: "movie", episodesTotal: 1, episodesWatched: m.status === "watched" ? 1 : 0, updatedAt: Date.now() }); }
        };
        const metaBits = () => {
          const x = e();
          const bits: string[] = [kindText(x)];
          if (isBookEntry(x)) {
            if (x.author) bits.push(x.author);
            if (x.totalPages) bits.push(t("media-pages-n", { n: x.totalPages }));
          } else {
            if (x.year || x.yearEnd) bits.push(yearText(x));
            if (x.director) bits.push(x.director);
            if (x.mediaType === "series") bits.push(t("media-seasons-n", { n: seasonCounts(x).length }));
            else if (x.runtimeMin) bits.push(t("media-minutes", { n: x.runtimeMin }));
          }
          bits.push(...genresOf(x.genre));
          return bits;
        };
        const dates = () => {
          const x = e();
          return isBookEntry(x)
            ? [x.startedDate && t("media-started", { date: fmtDate(x.startedDate) }), x.finishedDate && t("media-finished-on", { date: fmtDate(x.finishedDate) })].filter(Boolean).join(" · ")
            : x.watchedDate ? t("media-watched-on", { date: fmtDate(x.watchedDate) }) : "";
        };
        return (
          <Modal title={e().title} onClose={props.onClose} class={`media-detail ${editing() ? "editing" : "overview"}`} hideTitle={!editing()}>
            <Show when={editing()} fallback={<EntryOverview e={e()} onOpen={props.onOpen} onEdit={openEdit} more={more} dates={dates()} />}>
            <div class="detail-top">
              <div class="detail-cover">
                <button class="cover-edit" title={e().cover ? t("media-cover-change") : t("media-cover-choose")} aria-label={e().cover ? t("media-cover-change") : t("media-cover-choose")} onClick={() => void chooseCover(e())}
                  onDragOver={(ev) => { ev.preventDefault(); ev.stopPropagation(); }}
                  onDrop={async (ev) => { ev.preventDefault(); ev.stopPropagation(); const f = imageFrom(ev.dataTransfer?.files); const p = f ? await storeCover(f) : null; if (p) patchEntry(e(), { cover: p }); }}>
                  <EntryCover e={e()} sub />
                  <span class="cover-edit-hint"><Camera aria-hidden="true" />{e().cover ? t("media-cover-change") : t("media-cover-choose")}</span>
                </button>
                <Show when={rank()}>{(r) => <span class="rank-badge">#{num(r())}</span>}</Show>
              </div>
              <div class="stack detail-main">
                <ul class="detail-meta">
                  <For each={metaBits()}>{(b) => <li dir="auto">{b}</li>}</For>
                </ul>
                <StatusPicker kind={kind()} value={e().status} onPick={(s) => setStatus(e(), s)} />
                <Show when={book()}><PageStepper b={bk()} /></Show>
                <Show when={series()}><EpisodeStepper m={mv()} /></Show>
                <div class="rate-line">
                  <Stars label={t("media-rating")} value={e().rating} onChange={(v) => patchEntry(e(), { rating: v })} />
                  <ScoreField e={e()} />
                </div>
                <div class="detail-toolbar">
                  <button class="btn sm primary" onClick={() => setEditing(false)}><Check />{t("media-edit-done")}</button>
                  <button class="btn sm" onClick={() => void openMediaNote(book() ? "book" : "movie", e())}><NotebookPen />{t("media-open-note")}</button>
                  <button class="btn sm best-btn" classList={{ on: !!rank() }} aria-pressed={!!rank()} title={rank() ? t("media-best-rank", { rank: rank()! }) : t("media-best-add")} onClick={() => toggleBest(kind(), e().id)}>
                    <Trophy /><span class="best-label">{rank() ? t("media-best-rank", { rank: rank()! }) : t("media-best-add")}</span>
                  </button>
                  <button class="icon-btn" title={t("media-more")} aria-label={t("media-more")} aria-haspopup="menu" onClick={more}><Ellipsis /></button>
                </div>
                <Show when={dates()}><p class="muted sm detail-dates"><CalendarDays aria-hidden="true" />{dates()}</p></Show>
              </div>
            </div>
            <Show when={series()}><SeasonsSection m={mv()} /></Show>
            <section class="stack">
              <h3 class="section-title"><Users aria-hidden="true" />{t("media-people")}</h3>
              <CreditsEditor roles={book() ? BOOK_ROLES : CINEMA_ROLES} credits={creditsOf(e())} onChange={(c) => setEntry(withCredits(copy(e()), c))} hint />
            </section>
            <Show when={book() && (bk().chapters?.length || showChapters())}><ChaptersSection b={bk()} /></Show>
            <Show when={collectionsOf(media.state, e().id).length}><CollectionSection e={e()} onOpen={props.onOpen} /></Show>
            <Show when={(e().related ?? []).length}><RelatedSection e={e()} onOpen={props.onOpen} /></Show>
            <Show when={(book() && !bk().chapters?.length && !showChapters()) || !collectionsOf(media.state, e().id).length || !(e().related ?? []).length}>
              <div class="add-row" role="group" aria-label={t("media-add-more")}>
                <Show when={book() && !bk().chapters?.length && !showChapters()}><button class="btn sm ghost" onClick={() => setShowChapters(true)}><Plus />{t("media-chapter-add")}</button></Show>
                <Show when={!collectionsOf(media.state, e().id).length}><button class="btn sm ghost" aria-haspopup="menu" onClick={(ev) => collectionMenu(ev, e().id)}><Plus />{t("media-collection-add")}</button></Show>
                <Show when={!(e().related ?? []).length}><button class="btn sm ghost" onClick={() => setPickingRelated(true)}><Plus />{t("media-related-add")}</button></Show>
              </div>
            </Show>
            <Show when={pickingRelated()}>
              <TitlePicker title={t("media-related-pick")} exclude={e().id} isOn={(id) => (e().related ?? []).includes(id)} onClose={() => setPickingRelated(false)}
                toggle={(id) => media.update((m) => ((e().related ?? []).includes(id) ? unlinkEntries(m, e().id, id) : linkEntries(m, e().id, id)))} />
            </Show>
            <QuotesSection e={e()} />
            <details class="detail-more" open>
              <summary><PenLine aria-hidden="true" />{t("media-edit-info")}</summary>
              <Show when={!book()}>
                <div class="segmented type-seg" role="radiogroup" aria-label={t("media-type")}>
                  <button type="button" role="radio" aria-checked={!series()} onClick={() => setType(false)}><Film />{t("media-movie")}</button>
                  <button type="button" role="radio" aria-checked={series()} onClick={() => setType(true)}><Tv />{t("media-series")}</button>
                </div>
              </Show>
              <div class="form-grid">
                <F icon={<PenLine />} label={t("media-title")}><input class="input" dir="auto" value={e().title} onChange={text("title")} /></F>
                <Show when={book()} fallback={
                  <YearField series={series()} year={mv().year} yearEnd={mv().yearEnd} onChange={(year, yearEnd) => patchEntry(e(), { year, yearEnd: yearEnd || undefined })} />
                }>
                  <F icon={<FileStack />} label={t("media-pages")}><input class="input num" type="number" min="1" value={bk().totalPages} onChange={(ev) => setBook(updateBookReadingPage({ ...copy(bk()), totalPages: Math.max(1, Number(ev.currentTarget.value) || 1) }, bk().currentPage))} /></F>
                </Show>
                <Show when={!book()}><F icon={<Timer />} label={series() ? t("media-episode-runtime") : t("media-runtime")}><input class="input num" type="number" min="0" value={mv().runtimeMin || ""} onChange={(ev) => patchEntry(e(), { runtimeMin: Math.max(0, Number(ev.currentTarget.value) || 0) })} /></F></Show>
              </div>
              <div class="field mf"><span>{t("media-genres")}</span><ChipInput values={genresOf(e().genre)} onChange={(v) => patchEntry(e(), { genre: joinGenres(v) })} suggestions={allGenres()} label={t("media-genres")} placeholder={t("media-genre-add")} /></div>
              <ExtraFields e={e()} />
              <F icon={<NotebookPen />} label={t("media-notes")}><textarea class="input" dir="auto" rows="3" value={e().notes} onChange={text("notes")} /></F>
            </details>
            </Show>
          </Modal>
        );
      }}
    </Show>
  );
}

/** "Best of my life": a ranked list with move up/down, remove and share. */
function BestList(props: { kind: Kind; open: (id: string) => void }) {
  const list = () => bestEntries(props.kind);
  return (
    <section class="best-list stack">
      <div class="best-head">
        <p class="muted sm">{t("media-best-help")}</p>
        <button class="btn sm" disabled={!list().length} onClick={() => void shareBest(props.kind)}><Share2 />{t("media-share-list")}</button>
      </div>
      <ol class="best-rows">
        <For each={list()} fallback={<li class="empty-state"><Trophy /><p>{t("media-best-empty")}</p></li>}>
          {(e, i) => (
            <li class="best-row" classList={{ top: i() < 3 }}>
              <span class="best-rank">{num(i() + 1)}</span>
              <button class="best-main" onClick={() => props.open(e.id)} onContextMenu={(ev) => entryMenu(ev, e, () => props.open(e.id))}>
                <EntryCover e={e} />
                <span class="stack">
                  <strong dir="auto" class="ellipsis">{e.title}</strong>
                  <span class="muted sm ellipsis" dir="auto">{subOf(e)}</span>
                  <Show when={e.rating}><Stars small label="" value={e.rating} /></Show>
                </span>
              </button>
              <Show when={e.score}><strong class="best-score">{scoreText(e.score!)}</strong></Show>
              <span class="best-tools">
                <button class="icon-btn sm" aria-label={t("media-best-up")} title={t("media-best-up")} disabled={i() === 0} onClick={() => moveBest(props.kind, e.id, -1)}><ArrowUp /></button>
                <button class="icon-btn sm" aria-label={t("media-best-down")} title={t("media-best-down")} disabled={i() === list().length - 1} onClick={() => moveBest(props.kind, e.id, 1)}><ArrowDown /></button>
                <button class="icon-btn sm" aria-label={t("media-best-remove")} title={t("media-best-remove")} onClick={() => toggleBest(props.kind, e.id)}><X /></button>
              </span>
            </li>
          )}
        </For>
      </ol>
    </section>
  );
}

/** "Next": the order to read or watch in. Drag a row, or use the arrows; what has to come first stays in front. */
function NextList(props: { kind: Kind; open: (id: string) => void }) {
  const list = () => nextIds(props.kind).map((id) => findMediaEntry(id)?.e).filter((x): x is Entry => !!x);
  const [picking, setPicking] = createSignal(false);
  const [drag, setDrag] = createSignal<string | null>(null);
  const move = (id: string, to: number) => {
    const before = nextIds(props.kind).join();
    media.update((m) => moveNext(m, id, to));
    if (nextIds(props.kind).join() === before) toast(t("media-next-stays"));
  };
  return (
    <section class="best-list stack">
      <div class="best-head">
        <p class="muted sm">{t("media-next-help")}</p>
        <button class="btn sm" onClick={() => setPicking(true)}><Plus />{t("media-next-pick")}</button>
      </div>
      <ol class="best-rows">
        <For each={list()} fallback={<li class="empty-state"><ListOrdered /><p>{t("media-next-empty")}</p></li>}>
          {(e, i) => (
            <li class="best-row" classList={{ top: i() === 0, dragging: drag() === e.id }} draggable={!isMobile()}
              onDragStart={(ev) => { setDrag(e.id); ev.dataTransfer?.setData("text/plain", e.title); }} onDragEnd={() => setDrag(null)}
              onDragOver={(ev) => { if (drag()) ev.preventDefault(); }} onDrop={(ev) => { const id = drag(); if (!id) return; ev.preventDefault(); setDrag(null); if (id !== e.id) move(id, i()); }}>
              <span class="best-rank">{num(i() + 1)}</span>
              <button class="best-main" onClick={() => props.open(e.id)} onContextMenu={(ev) => entryMenu(ev, e, () => props.open(e.id))}>
                <EntryCover e={e} />
                <span class="stack">
                  <strong dir="auto" class="ellipsis">{e.title}</strong>
                  <span class="muted sm ellipsis" dir="auto">{subOf(e)}</span>
                  <Show when={(e.needs ?? []).map((id) => findMediaEntry(id)?.e.title).filter(Boolean).join("، ")}>{(names) => <span class="muted sm ellipsis" dir="auto">{t("media-next-after", { name: names() })}</span>}</Show>
                </span>
              </button>
              <span class="best-tools">
                <Show when={!["reading", "watching"].includes(e.status)}><button class="icon-btn sm" aria-label={t("media-next-start")} title={t("media-next-start")} onClick={() => (isDone(e) ? setEntry(startAgain(copy(e), today())) : setStatus(e, props.kind === "books" ? "reading" : "watching"))}><Play /></button></Show>
                <button class="icon-btn sm" aria-label={t("media-best-up")} title={t("media-best-up")} disabled={i() === 0} onClick={() => move(e.id, i() - 1)}><ArrowUp /></button>
                <button class="icon-btn sm" aria-label={t("media-best-down")} title={t("media-best-down")} disabled={i() === list().length - 1} onClick={() => move(e.id, i() + 1)}><ArrowDown /></button>
                <button class="icon-btn sm" aria-label={t("media-next-remove")} title={t("media-next-remove")} onClick={() => media.update((m) => dropNext(m, e.id))}><X /></button>
              </span>
            </li>
          )}
        </For>
      </ol>
      <Show when={picking()}><TitlePicker title={t("media-next-pick")} only={props.kind} isOn={(id) => nextIds(props.kind).includes(id)} toggle={(id) => { const f = findMediaEntry(id)?.e; if (f) toggleNext(f); }} onClose={() => setPicking(false)} /></Show>
    </section>
  );
}

/** Two entries that look like the same work: join them, or say they are different. */
function TwinsNotice(props: { kind: Kind; open: (id: string) => void }) {
  const pair = createMemo(() => maybeTwins(media.state).find(([a]) => kindOf(a) === props.kind));
  const line = (e: Entry) => [subOf(e), statusLabel(kindOf(e), e.status), e.linkedNotePath ? personName(e.linkedNotePath) : ""].filter(Boolean).join(" · ");
  return (
    <Show when={pair()}>{(p) => (
      <div class="twins-note card" role="status">
        <strong>{t("media-twins-title", { name: p()[0].title })}</strong>
        <div class="twins-pair"><For each={p()}>{(e) => <button class="twins-one" onClick={() => props.open(e.id)}><EntryCover e={e} /><span dir="auto">{line(e)}</span></button>}</For></div>
        <div class="row wrap">
          <button class="btn sm primary" onClick={() => { const [a, b] = p(); media.update((m) => joinInto(m, a.id, b.id)); }}>{t("media-twins-join")}</button>
          <button class="btn sm" onClick={() => { const [a, b] = p(); media.update((m) => { m.notSame = [...(m.notSame ?? []), pairKey(a.id, b.id)]; }); }}>{t("media-twins-keep")}</button>
        </div>
      </div>
    )}</Show>
  );
}

function Stat(props: { icon: JSX.Element; value: number | string; label: string }) {
  return <div class="stat-tile">{props.icon}<strong>{typeof props.value === "number" ? num(props.value) : props.value}</strong><span>{props.label}</span></div>;
}

/** One title on the shelf: cover with its status and rank, title, progress and stars. */
function ShelfItem(props: { e: Entry; open: (id: string) => void }) {
  const kind = () => kindOf(props.e);
  const done = () => props.e.status === "finished" || props.e.status === "watched";
  return (
    <button class="shelf-item" classList={{ done: done() }} onClick={() => props.open(props.e.id)} onContextMenu={(ev) => entryMenu(ev, props.e, () => props.open(props.e.id))}>
      <EntryCover e={props.e} sub progress />
      <span class={`status-badge st-${props.e.status}`} title={statusLabel(kind(), props.e.status)}><StatusIcon status={props.e.status} /></span>
      <Show when={rankOf(kind(), props.e.id)}>{(r) => <span class="rank-badge"><Trophy aria-hidden="true" />{num(r())}</span>}</Show>
      <span class="shelf-title" dir="auto">{props.e.title}</span>
      <span class="shelf-meta">
        <span class="ellipsis">{progressText(props.e)}<Show when={timesOf(props.e) > 1}> · {t("media-times-short", { n: timesOf(props.e) })}</Show></span>
        <Show when={props.e.rating}><Stars small label="" value={props.e.rating} /></Show>
      </span>
    </button>
  );
}

/** In progress first, then planned, then finished. */
const statusRank = (e: Entry) => (["reading", "watching"].includes(e.status) ? 0 : isDone(e) ? 2 : 1);
const yearOf = (e: Entry) => parseInt(isBookEntry(e) ? (e.finishedDate ?? e.startedDate ?? "") : e.year, 10) || 0;
const collectionNames = (e: Entry) => (media.state.collections ?? []).filter((c) => c.ids.includes(e.id)).map((c) => c.name);
/** All the text a title can be found by. */
function searchText(e: Entry): string {
  const extra = isBookEntry(e) ? [e.author, e.format ?? ""] : [e.director, yearText(e), e.platform ?? "", e.mediaType];
  return [e.title, e.genre, ...extra, ...creditsOf(e).map((c) => c.name), e.recommendedBy ? personName(e.recommendedBy) : "", ...(e.tags ?? []), ...collectionNames(e)]
    .join("\n").toLowerCase();
}
type Hint = { value: string; kind: string; count: number };
/** Names, genres, tags... that start with or contain what is typed, most used first. */
function searchHints(list: Entry[], q: string): Hint[] {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  const found = new Map<string, Hint>();
  const add = (value: string, kind: string) => {
    const v = value.trim();
    if (!v || !v.toLowerCase().includes(s) || v.toLowerCase() === s) return;
    const key = `${kind}\n${v.toLowerCase()}`;
    const h = found.get(key) ?? { value: v, kind, count: 0 };
    h.count++;
    found.set(key, h);
  };
  for (const e of list) {
    for (const c of creditsOf(e)) add(c.name, roleLabel(c.role));
    if (e.recommendedBy) add(personName(e.recommendedBy), t("media-recommended-label"));
    for (const g of genresOf(e.genre)) add(g, t("media-genre"));
    for (const x of e.tags ?? []) add(x, t("media-tags"));
    if (!isBookEntry(e) && e.platform) add(e.platform, t("media-platform"));
    for (const c of collectionNames(e)) add(c, t("media-collections"));
  }
  const starts = (h: Hint) => (h.value.toLowerCase().startsWith(s) ? 0 : 1);
  return [...found.values()].sort((a, b) => starts(a) - starts(b) || b.count - a.count || a.value.localeCompare(b.value, locale())).slice(0, 8);
}

/** The shelf search with suggestions (people, genres, tags...) in the themed list. */
function SearchBox(props: { value: string; onInput: (v: string) => void; hints: Hint[] }) {
  const [open, setOpen] = createSignal(false);
  const [hi, setHi] = createSignal(-1);
  const shown = () => open() && props.hints.length > 0;
  const pick = (h: Hint) => { props.onInput(h.value); setOpen(false); setHi(-1); };
  return (
    <div class="search-field shelf-search">
      <Search aria-hidden="true" />
      <input class="input sm" type="search" dir="auto" placeholder={t("media-search")} aria-label={t("media-search")} autocomplete="off"
        role="combobox" aria-expanded={shown()} value={props.value}
        onInput={(e) => { props.onInput(e.currentTarget.value); setOpen(true); setHi(-1); }}
        onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          const n = props.hints.length;
          if (!shown()) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setHi((i) => (i + 1) % n); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi((i) => (i - 1 + n) % n); }
          else if (e.key === "Enter" && hi() >= 0) { e.preventDefault(); pick(props.hints[hi()]); }
          else if (e.key === "Escape") { e.stopPropagation(); setOpen(false); }
        }} />
      <Show when={shown()}>
        <ul class="person-suggest chip-suggest shelf-hints" role="listbox">
          <For each={props.hints}>{(h, i) => (
            <li role="option" aria-selected={i() === hi()} classList={{ hi: i() === hi() }}
              onMouseDown={(e) => { e.preventDefault(); pick(h); }} onMouseEnter={() => setHi(i())}>
              <span dir="auto">{h.value}</span><span class="muted sm">{h.kind} · {num(h.count)}</span>
            </li>
          )}</For>
        </ul>
      </Show>
    </div>
  );
}

export default function MediaShelf() {
  // Opens on the part (books or films) used last.
  const [kind, setKindSignal] = createSignal<Kind>(pref("mediaShelfKind"));
  const setKind = (k: Kind) => { setKindSignal(k); if (pref("mediaShelfKind") !== k) setPref("mediaShelfKind", k); };
  // Filter, type and sort stay as they were left (per books/films for the filter).
  const view = (k: string) => pref("mediaShelfView")[k];
  const keep = (k: string, v: string) => { if (view(k) !== v) setPref("mediaShelfView", { ...pref("mediaShelfView"), [k]: v }); };
  const storedFilter = (k: Kind) => view(`filter-${k}`) || "all";
  const [filter, setFilterSignal] = createSignal<string>(storedFilter(kind()));
  const setFilter = (f: string) => { setFilterSignal(f); keep(`filter-${kind()}`, f); };
  const [type, setTypeSignal] = createSignal<"all" | "movie" | "series">((["all", "movie", "series"] as const).find((x) => x === view("type")) ?? "all");
  const setType = (v: "all" | "movie" | "series") => { setTypeSignal(v); keep("type", v); };
  const [sort, setSortSignal] = createSignal<Sort>(SORTS.find((x) => x === view("sort")) ?? "added");
  const setSort = (v: Sort) => { setSortSignal(v); keep("sort", v); };
  const [doneLast, setDoneLastSignal] = createSignal(view("doneLast") === "1");
  const setDoneLast = (v: boolean) => { setDoneLastSignal(v); keep("doneLast", v ? "1" : ""); };
  const [q, setQ] = createSignal("");
  const [optionsOpen, setOptionsOpen] = createSignal(false);
  /** Type, sort or order differ from the defaults: the phone's options button shows a dot. */
  const optionsChanged = () => (kind() === "cinema" && type() !== "all") || sort() !== "added" || doneLast();
  const [adding, setAdding] = createSignal(false);
  const [open, setOpen] = createSignal<string | null>(null);
  const year = String(new Date().getFullYear());

  // Every word must be found somewhere: title, people, who recommended it, genre, tags, year, platform...
  const match = (e: Entry) => {
    const words = q().trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    const hay = searchText(e);
    return words.every((w) => hay.includes(w));
  };
  const sorted = <T extends Entry>(list: T[]): T[] => {
    const s = sort();
    const out = [...list];
    if (s === "updated") out.sort((a, b) => b.updatedAt - a.updatedAt);
    else if (s === "title") out.sort((a, b) => a.title.localeCompare(b.title, locale()));
    else if (s === "rating") out.sort((a, b) => (b.score ?? b.rating * 2) - (a.score ?? a.rating * 2));
    else if (s === "status") out.sort((a, b) => statusRank(a) - statusRank(b));
    else if (s === "year") out.sort((a, b) => yearOf(b) - yearOf(a));
    // Finished ones at the end, keeping the order above.
    if (doneLast()) out.sort((a, b) => Number(isDone(a)) - Number(isDone(b)));
    return out;
  };
  const books = createMemo(() => sorted(media.state.books.filter((b) => (filter() === "again" ? !!b.again : filter() === "all" || b.status === filter()) && match(b))));
  const movies = createMemo(() => sorted(media.state.movies.filter((m) => (filter() === "again" ? !!m.again : filter() === "all" || m.status === filter()) && (type() === "all" || m.mediaType === type()) && match(m))));
  const hints = createMemo(() => searchHints(kind() === "books" ? media.state.books : media.state.movies, q()));
  const nowBooks = () => media.state.books.filter((b) => b.status === "reading");
  const nowMovies = () => media.state.movies.filter((m) => m.status === "watching");
  const finishedThisYear = () => media.state.books.filter((b) => b.status === "finished" && (b.finishedDate ?? "").startsWith(year)).length;
  const pagesRead = () => media.state.books.reduce((n, b) => n + (b.status === "finished" ? b.totalPages : b.currentPage), 0);
  const episodes = () => media.state.movies.reduce((n, m) => n + (m.mediaType === "series" ? m.episodesWatched : 0), 0);
  const hours = () => Math.round(media.state.movies.reduce((n, m) => n + (m.mediaType === "series" ? m.episodesWatched * (m.runtimeMin || 0) : m.status === "watched" ? m.runtimeMin || 0 : 0), 0) / 60);
  const avgRating = () => { const r = media.state.movies.filter((m) => m.rating > 0); return r.length ? Math.round((r.reduce((n, m) => n + m.rating, 0) / r.length) * 10) / 10 : 0; };
  const count = (s: string) => (s === "collections" ? (media.state.collections ?? []).length : s === "best" ? bestIds(kind()).length : s === "next" ? nextIds(kind()).length : (kind() === "books" ? media.state.books : media.state.movies).filter((x) => s === "all" || (s === "again" ? !!x.again : x.status === s)).length);
  const goal = () => media.state.readingGoal ?? 0;
  const setGoal = async () => { const v = await askText(t("media-goal-set"), String(goal() || 12), t("action-save")); if (v !== null) media.update((m) => { m.readingGoal = Math.max(0, Math.round(Number(v) || 0)); }); };
  const switchKind = (k: Kind) => { if (k === kind()) return; setKind(k); setFilterSignal(storedFilter(k)); };
  /** Open any title, switching between books and films when needed. */
  const openEntry = (id: string) => {
    const f = findMediaEntry(id);
    if (!f) return;
    const k: Kind = f.kind === "book" ? "books" : "cinema";
    if (k !== kind()) { setKind(k); setFilterSignal(storedFilter(k)); }
    setOpen(id);
  };
  // Opened from elsewhere (People's recommended titles): go straight to that title's page.
  createEffect(() => {
    const id = pendingEntry();
    // Wait for the shelf to be read (the note's title may not be known yet).
    if (!id || !media.ready()) return;
    clearPendingEntry();
    openEntry(id);
  });
  /** Copy film or book notes from files or a folder (another vault) onto the shelf. */
  const pickImport = (folder: boolean) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    if (folder) input.webkitdirectory = true; else input.accept = ".md,text/markdown";
    input.onchange = async () => {
      const files = [...(input.files ?? [])];
      if (!files.length) return;
      const k = kind() === "books" ? "book" : "movie";
      const { added, skipped } = await importMediaNotes(files, k);
      toast(added ? t("media-import-done", { count: added, left: skipped }) : t("media-import-none"));
    };
    input.click();
  };
  const pickOne = () => {
    const pool: Entry[] = kind() === "books" ? media.state.books.filter((b) => b.status === "to-read") : media.state.movies.filter((m) => m.status === "watchlist");
    if (!pool.length) return toast(t("media-pick-empty"));
    setOpen(pool[Math.floor(Math.random() * pool.length)].id);
  };

  return (
    <div class="media page">
      <header class="page-head media-head">
        <h1>{t("view-media")}</h1>
        <div class="segmented kind-seg" role="tablist">
          <button role="tab" aria-selected={kind() === "books"} onClick={() => switchKind("books")}><Library aria-hidden="true" /><span>{t("media-books")}</span><span class="count">{num(media.state.books.length)}</span></button>
          <button role="tab" aria-selected={kind() === "cinema"} onClick={() => switchKind("cinema")}><Clapperboard aria-hidden="true" /><span>{t("media-movies")}</span><span class="count">{num(media.state.movies.length)}</span></button>
        </div>
        <button class="icon-btn" title={t("media-import")} aria-label={t("media-import")} onClick={(ev) => {
          const r = ev.currentTarget.getBoundingClientRect();
          openMenu({ clientX: r.left, clientY: r.bottom + 4 }, [
            { label: t("media-import-files"), icon: <FileInput />, run: () => pickImport(false) },
            { label: t("media-import-folder"), icon: <FolderInput />, run: () => pickImport(true) },
          ]);
        }}><FileInput /></button>
        <button class="btn primary add-btn" onClick={() => setAdding(true)} title={kind() === "books" ? t("media-add-book") : t("media-add-movie")}><Plus /><span>{kind() === "books" ? t("media-add-book") : t("media-add-movie")}</span></button>
      </header>

      <div class="stat-row media-stats">
        <Show when={kind() === "books"} fallback={<>
          <Stat icon={<Film aria-hidden="true" />} value={media.state.movies.filter((m) => m.mediaType === "movie").length} label={t("media-stat-films")} />
          <Stat icon={<Tv aria-hidden="true" />} value={media.state.movies.filter((m) => m.mediaType === "series").length} label={t("media-stat-series")} />
          <Stat icon={<ListVideo aria-hidden="true" />} value={episodes()} label={t("media-stat-episodes")} />
          <Stat icon={<Hourglass aria-hidden="true" />} value={hours()} label={t("media-stat-hours")} />
          <Stat icon={<Star aria-hidden="true" />} value={avgRating() || "–"} label={t("media-stat-rating")} />
        </>}>
          <Stat icon={<Library aria-hidden="true" />} value={media.state.books.length} label={t("media-stat-books")} />
          <Stat icon={<StatusIcon status="finished" />} value={finishedThisYear()} label={t("media-stat-this-year")} />
          <Stat icon={<FileStack aria-hidden="true" />} value={pagesRead()} label={t("media-stat-pages")} />
          <button class="stat-tile goal" onClick={() => void setGoal()} title={t("media-goal-set")}>
            <Target aria-hidden="true" />
            <Show when={goal()} fallback={<><strong>–</strong><span>{t("media-goal-none")}</span></>}>
              <strong>{num(finishedThisYear())} / {num(goal())}</strong>
              <div class="meter sm"><span style={{ width: `${Math.min(100, (finishedThisYear() / goal()) * 100)}%` }} /></div>
            </Show>
          </button>
        </Show>
      </div>

      <Show when={(kind() === "books" ? nowBooks() : nowMovies()).length && filter() === "all" && !q()}>
        <section class="stack">
          <h2 class="section-title"><StatusIcon status={kind() === "books" ? "reading" : "watching"} />{kind() === "books" ? t("media-now-reading") : t("media-now-watching")}</h2>
          <div class="now-grid">
            <Show when={kind() === "books"} fallback={
              <For each={nowMovies()}>{(m) => (
                <article class="now-card card glass-soft" onContextMenu={(e) => entryMenu(e, m, () => setOpen(m.id))}>
                  <button class="cover-btn" onClick={() => setOpen(m.id)} aria-label={m.title}><EntryCover e={m} /></button>
                  <div class="stack">
                    <strong dir="auto" class="ellipsis">{m.title}</strong>
                    <span class="muted sm ellipsis" dir="auto"><KindIcon entry={m} class="inline-ic" />{[yearText(m), m.director].filter(Boolean).join(" · ") || kindText(m)}</span>
                    <Show when={m.mediaType === "series"} fallback={<button class="btn sm align-start" onClick={() => setMovieStatus(m, "watched")}><StatusIcon status="watched" />{t("media-mark-watched")}</button>}>
                      <div class="meter sm"><span style={{ width: `${computeSeriesProgressPercent(m)}%` }} /></div>
                      <div class="row now-row">
                        <span class="sm"><Layers class="inline-ic" aria-hidden="true" />{t("media-se-long", { season: seasonPosition(m).season, episode: seasonPosition(m).episode, total: seasonPosition(m).total })}</span>
                        <span class="tb-fill" />
                        <button class="btn sm" title={t("media-episode-next")} onClick={() => setMovie(updateMovieProgress(copy(m), 1))}><SkipForward />{t("media-plus-episode")}</button>
                      </div>
                    </Show>
                  </div>
                </article>
              )}</For>
            }>
              <For each={nowBooks()}>{(b) => (
                <article class="now-card card glass-soft" onContextMenu={(e) => entryMenu(e, b, () => setOpen(b.id))}>
                  <button class="cover-btn" onClick={() => setOpen(b.id)} aria-label={b.title}><EntryCover e={b} /></button>
                  <div class="stack">
                    <strong dir="auto" class="ellipsis">{b.title}</strong>
                    <span class="muted sm ellipsis" dir="auto"><UserRound class="inline-ic" aria-hidden="true" />{b.author || "–"}</span>
                    <div class="meter sm"><span style={{ width: `${computeBookProgressPercent(b)}%` }} /></div>
                    <div class="row now-row">
                      <label class="page-input sm">{t("media-page-label")}<input class="input sm num" type="number" min="0" max={b.totalPages} value={b.currentPage} onChange={(e) => setBook(updateBookReadingPage(copy(b), Number(e.currentTarget.value)))} /><span class="muted">/ {num(b.totalPages)}</span></label>
                      <span class="tb-fill" />
                      <button class="icon-btn sm" title={t("media-add-highlight")} aria-label={t("media-add-highlight")} onClick={async () => { const v = await askText(t("media-add-highlight"), "", t("action-add")); if (v?.trim()) setBook(addBookHighlight(copy(b), v, b.currentPage || undefined)); }}><BookmarkPlus /></button>
                    </div>
                  </div>
                </article>
              )}</For>
            </Show>
          </div>
        </section>
      </Show>

      <Show when={isMobile()} fallback={
        <div class="shelf-bar">
          <div class="chip-row" role="tablist" aria-label={t("media-status")}>
            <For each={["all", ...(kind() === "books" ? BOOK_STATUSES : MOVIE_STATUSES), "again", "next", "collections", "best"]}>
              {(s) => (
                <button class="chip" classList={{ "chip-best": s === "best" }} role="tab" aria-selected={filter() === s} onClick={() => setFilter(s)}>
                  {s === "best" ? <Trophy aria-hidden="true" /> : s === "next" ? <ListOrdered aria-hidden="true" /> : s === "again" ? <Repeat aria-hidden="true" /> : s === "collections" ? <LibraryBig aria-hidden="true" /> : s === "all" ? null : <StatusIcon status={s} />}
                  <span>{s === "all" ? t("media-all") : s === "best" ? t("media-best") : s === "next" ? t("media-next") : s === "again" ? t("media-again") : s === "collections" ? t("media-collections") : statusLabel(kind(), s)}</span><span class="count">{num(count(s))}</span>
                </button>
              )}
            </For>
          </div>
          <Show when={!["best", "collections", "next"].includes(filter())}><div class="shelf-tools">
            <SearchBox value={q()} onInput={setQ} hints={hints()} />
            <Show when={kind() === "cinema"}>
              <label class="mini-field" title={t("media-type")}><Tv aria-hidden="true" />
                <select class="select sm" aria-label={t("media-type")} value={type()} onChange={(e) => setType(e.currentTarget.value as "all")}>
                  <option value="all">{t("media-type-all")}</option>
                  <option value="movie">{t("media-stat-films")}</option>
                  <option value="series">{t("media-stat-series")}</option>
                </select>
              </label>
            </Show>
            <label class="mini-field" title={t("media-sort")}><ArrowUpDown aria-hidden="true" />
              <select class="select sm" aria-label={t("media-sort")} value={sort()} onChange={(e) => setSort(e.currentTarget.value as Sort)}>
                <option value="added">{t("media-sort-added")}</option>
                <option value="updated">{t("media-sort-updated")}</option>
                <option value="title">{t("media-sort-title")}</option>
                <option value="rating">{t("media-sort-rating")}</option>
                <option value="status">{t("media-sort-status")}</option>
                <option value="year">{t("media-sort-year")}</option>
              </select>
            </label>
            <button class="icon-btn" aria-pressed={doneLast()} title={t(kind() === "books" ? "media-done-last-books" : "media-done-last-films")} aria-label={t(kind() === "books" ? "media-done-last-books" : "media-done-last-films")} onClick={() => setDoneLast(!doneLast())}><ListEnd /></button>
            <button class="icon-btn" data-sound="pick" title={t("media-pick")} aria-label={t("media-pick")} onClick={pickOne}><Dices /></button>
          </div></Show>
        </div>
      }>
        {/* Phone: search with one button for type and sort, then the shelves as a grid of large tiles. */}
        <div class="shelf-bar-m">
          <Show when={!["best", "collections", "next"].includes(filter())}>
            <div class="shelf-search-row">
              <SearchBox value={q()} onInput={setQ} hints={hints()} />
              <button class="icon-btn shelf-opt-btn" classList={{ changed: optionsChanged() }} aria-haspopup="dialog" title={t("media-view-options")} aria-label={t("media-view-options")} onClick={() => setOptionsOpen(true)}><SlidersHorizontal /></button>
              <button class="icon-btn" data-sound="pick" title={t("media-pick")} aria-label={t("media-pick")} onClick={pickOne}><Dices /></button>
            </div>
          </Show>
          <div class="shelf-tiles" role="tablist" aria-label={t("media-status")}>
            <For each={["all", ...(kind() === "books" ? BOOK_STATUSES : MOVIE_STATUSES), "again", "next", "collections", "best"]}>
              {(s) => (
                <button class="shelf-tile" classList={{ "chip-best": s === "best" }} role="tab" aria-selected={filter() === s} onClick={() => setFilter(s)}>
                  <span class="shelf-tile-ic">{s === "best" ? <Trophy aria-hidden="true" /> : s === "next" ? <ListOrdered aria-hidden="true" /> : s === "again" ? <Repeat aria-hidden="true" /> : s === "collections" ? <LibraryBig aria-hidden="true" /> : s === "all" ? <Layers aria-hidden="true" /> : <StatusIcon status={s} />}</span>
                  <span class="shelf-tile-label">{s === "all" ? t("media-all") : s === "best" ? t("media-best") : s === "next" ? t("media-next") : s === "again" ? t("media-again") : s === "collections" ? t("media-collections") : statusLabel(kind(), s)}</span>
                  <span class="count">{num(count(s))}</span>
                </button>
              )}
            </For>
          </div>
        </div>
      </Show>
      <TwinsNotice kind={kind()} open={openEntry} />
      <Show when={optionsOpen()}>
        <Modal title={t("media-view-options")} class="shelf-options" onClose={() => setOptionsOpen(false)}>
          <Show when={kind() === "cinema"}>
            <h3 class="shelf-opt-head">{t("media-type")}</h3>
            <div class="segmented shelf-opt-seg" role="radiogroup" aria-label={t("media-type")}>
              <For each={[["all", t("media-type-all")], ["movie", t("media-stat-films")], ["series", t("media-stat-series")]] as const}>
                {([v, label]) => <button type="button" role="radio" aria-checked={type() === v} onClick={() => setType(v)}>{label}</button>}
              </For>
            </div>
          </Show>
          <h3 class="shelf-opt-head">{t("media-sort")}</h3>
          <div class="shelf-opt-list" role="radiogroup" aria-label={t("media-sort")}>
            <For each={SORTS}>
              {(v) => (
                <button type="button" class="shelf-opt-row" role="radio" aria-checked={sort() === v} onClick={() => setSort(v)}>
                  <span>{t(`media-sort-${v}`)}</span><Show when={sort() === v}><Check aria-hidden="true" /></Show>
                </button>
              )}
            </For>
          </div>
          <button type="button" class="shelf-opt-row shelf-opt-switch" role="switch" aria-checked={doneLast()} onClick={() => setDoneLast(!doneLast())}>
            <ListEnd aria-hidden="true" /><span>{t(kind() === "books" ? "media-done-last-books" : "media-done-last-films")}</span><span class="switch-knob" aria-hidden="true" />
          </button>
          <div class="modal-actions">
            <button class="btn" disabled={!optionsChanged()} onClick={() => { setType("all"); setSort("added"); setDoneLast(false); }}>{t("action-reset-defaults")}</button>
            <button class="btn primary" onClick={() => setOptionsOpen(false)}>{t("action-done")}</button>
          </div>
        </Modal>
      </Show>

      <Show when={!["best", "collections", "next"].includes(filter())} fallback={filter() === "next" ? <NextList kind={kind()} open={openEntry} /> : filter() === "best" ? <BestList kind={kind()} open={openEntry} /> : <CollectionsView open={openEntry} />}>
        <div class="shelf" classList={{ posters: kind() === "cinema" }}>
          <For each={kind() === "books" ? books() : movies()} fallback={
            <div class="empty-state">
              {kind() === "books" ? <Library /> : <Clapperboard />}
              <p>{(kind() === "books" ? media.state.books : media.state.movies).length ? t("no-results") : kind() === "books" ? t("media-empty-books") : t("media-empty-cinema")}</p>
              <Show when={!(kind() === "books" ? media.state.books : media.state.movies).length}><button class="btn primary" onClick={() => setAdding(true)}><Plus />{kind() === "books" ? t("media-add-book") : t("media-add-movie")}</button></Show>
            </div>
          }>
            {(e) => <ShelfItem e={e} open={openEntry} />}
          </For>
        </div>
      </Show>

      <Show when={adding()}><AddEntry kind={kind()} onClose={() => setAdding(false)} onAdded={(id) => setTimeout(() => setOpen(id), 0)} /></Show>
      <Show when={open()} keyed>{(id) => <EntryDetail id={id} onClose={() => setOpen(null)} onOpen={openEntry} />}</Show>
    </div>
  );
}
