// Home widgets for the newer sections: meditation, mood, habits, sync and
// boards (canvas and mind maps).
import { For, Show, createMemo, onMount } from "solid-js";
import { Dynamic } from "solid-js/web";
import { Check, Cloud, CloudOff, Flame, Link2, Minus, Play, Plus, RefreshCw, Shapes, StickyNote, Workflow } from "lucide-solid";
import { bookmarks, loadBookmarks } from "../../state/bookmarks";
import { CaptureBar, openBookmark } from "../BookmarkCapture";
import { dayKey, currentStreak, habitStreak, habitTarget, isDone, isDue } from "../../core/wellbeing";
import { locale, t } from "../../i18n";
import { noteTitle } from "../../lib/markdown";
import { bumpHabit, habitValue, habits, setHabitValue } from "../../state/habits";
import { meditation, meditationMinutes, startMeditation } from "../../state/meditation";
import { mood, saveMood } from "../../state/mood";
import { lastSyncText, syncNow, syncPhase, syncReady } from "../../state/sync";
import { SyncProgressBar } from "../SyncProgress";
import { openSettings } from "../settings/SettingsWindow";
import { canvasOn, mindmapOn, newCanvasFile, newMindmapFile } from "../../state/boards";
import { openView } from "../../state/views";
import { openNote, tree } from "../../state/vault";
import { profile } from "../../state/workspace";
import { Heatmap } from "../wellbeing/Heatmap";
import { HABIT_ICONS } from "../wellbeing/Habits";
import { MOOD_ICONS, moodLabel } from "../wellbeing/Mood";
import { fmtMinutes, fmtNum } from "../wellbeing/parts";
import type { MoodLevel } from "../../core/wellbeing";

/** Today's minutes, the streak, a short heat map and a start button. */
export function MeditationWidget() {
  const byDay = createMemo(meditationMinutes);
  const today = () => byDay()[dayKey(new Date())] ?? 0;
  const streak = createMemo(() => currentStreak((k) => (byDay()[k] ?? 0) > 0, new Date()));
  const len = () => meditation.state.minutes || 5;
  return (
    <div class="stack w-wb">
      <div class="w-wb-row">
        <strong class="w-wb-big">{fmtMinutes(today())}</strong>
        <Show when={meditation.state.goal}><span class="muted sm">/ {fmtMinutes(meditation.state.goal)}</span></Show>
        <span class="tb-fill" />
        <Show when={streak() > 0}><span class="muted sm w-wb-streak"><Flame aria-hidden="true" />{t("wb-days", { count: streak() })}</span></Show>
      </div>
      <Heatmap values={byDay()} scale={meditation.state.goal} maxWeeks={18} label={t("med-history")} describe={(c) => fmtMinutes(c.value)} />
      <div class="row wrap">
        <button class="btn sm primary" onClick={() => { void openView("meditation"); startMeditation(len()); }}><Play />{t("widget-meditation-start", { n: len() })}</button>
        <button class="btn sm" onClick={() => void openView("meditation")}>{t("widget-open")}</button>
      </div>
    </div>
  );
}

/** Log today's mood in one tap and see the last week. */
export function MoodWidget() {
  const key = () => dayKey(new Date());
  const entry = () => mood.state.entries[key()];
  const week = createMemo(() => [6, 5, 4, 3, 2, 1, 0].map((i) => { const d = new Date(); d.setDate(d.getDate() - i); return { d, e: mood.state.entries[dayKey(d)] }; }));
  const fmtDay = createMemo(() => new Intl.DateTimeFormat(locale(), { weekday: "narrow" }));
  const set = (l: MoodLevel) => { const e = entry(); saveMood(key(), { mood: l, feelings: e?.feelings ?? [], reasons: e?.reasons ?? [], note: e?.note ?? "" }); };
  return (
    <div class="stack w-wb">
      <span class="muted sm">{entry() ? t("widget-mood-today", { name: moodLabel(entry()!.mood) }) : t("widget-mood-ask")}</span>
      <div class="w-mood-pick" role="radiogroup" aria-label={t("view-mood")}>
        <For each={[1, 2, 3, 4, 5] as MoodLevel[]}>{(l) => (
          <button role="radio" class="icon-btn" aria-checked={entry()?.mood === l} aria-label={moodLabel(l)} title={moodLabel(l)} style={{ color: `var(--mood-${l})` }} onClick={() => set(l)}>
            <Dynamic component={MOOD_ICONS[l - 1]} />
          </button>
        )}</For>
      </div>
      <div class="w-mood-week" aria-label={t("widget-mood-week")}>
        <For each={week()}>{(x) => (
          <span class="w-mood-day" title={x.e ? moodLabel(x.e.mood) : ""}>
            <Show when={x.e} fallback={<i class="w-mood-dot" />}>
              <Dynamic component={MOOD_ICONS[x.e!.mood - 1]} style={{ color: `var(--mood-${x.e!.mood})` }} aria-label={moodLabel(x.e!.mood)} />
            </Show>
            <small class="muted">{fmtDay().format(x.d)}</small>
          </span>
        )}</For>
      </div>
      <button class="btn sm wb-self-start" onClick={() => void openView("mood")}>{t("widget-mood-more")}</button>
    </div>
  );
}

/** Today's habits with their checkbox or counter. */
export function HabitsWidget() {
  const key = () => dayKey(new Date());
  const due = createMemo(() => habits.state.habits.filter((h) => !h.archived && isDue(h, new Date())));
  const done = () => due().filter((h) => isDone(h, habitValue(h.id, key()))).length;
  return (
    <div class="stack w-wb">
      <Show when={due().length} fallback={<div class="stack"><p class="empty sm">{t("widget-habits-none")}</p><button class="btn sm wb-self-start" onClick={() => void openView("habits")}><Plus />{t("habit-new")}</button></div>}>
        <span class="muted sm">{t("habit-progress", { done: done(), total: due().length })}</span>
        <div class="habit-bar" aria-hidden="true"><i style={{ "inline-size": `${(done() / due().length) * 100}%` }} /></div>
        <ul class="w-habits">
          <For each={due()}>{(h) => {
            const v = () => habitValue(h.id, key());
            const ok = () => isDone(h, v());
            const streak = () => habitStreak(h, habits.state.log[h.id] ?? {}, new Date());
            return (
              <li style={{ "--hc": h.color }} classList={{ done: ok() }}>
                <span class="habit-icon sm"><Dynamic component={HABIT_ICONS[h.icon] ?? Check} aria-hidden="true" /></span>
                <span class="wb-grow w-habit-name" dir="auto">{h.name}</span>
                <Show when={streak() > 1}><span class="muted xs w-wb-streak"><Flame aria-hidden="true" />{fmtNum(streak())}</span></Show>
                <Show when={h.kind === "count"} fallback={
                  <button class="habit-check sm" role="checkbox" aria-checked={ok()} aria-label={h.name} onClick={() => bumpHabit(h, key())}><Check aria-hidden="true" /></button>
                }>
                  <span class="w-habit-count">
                    <button class="icon-btn sm" aria-label={t("wb-less")} disabled={v() <= 0} onClick={() => setHabitValue(h.id, key(), v() - 1)}><Minus /></button>
                    <span dir="ltr">{fmtNum(v())}/{fmtNum(habitTarget(h))}</span>
                    <button class="icon-btn sm" aria-label={t("wb-more")} onClick={() => bumpHabit(h, key())}><Plus /></button>
                  </span>
                </Show>
              </li>
            );
          }}</For>
        </ul>
      </Show>
    </div>
  );
}

/** Sync state, the last run, progress while it runs, and a sync button. */
export function SyncWidget() {
  return (
    <div class="stack w-wb">
      <Show when={syncReady()} fallback={<div class="stack"><p class="empty sm">{t("widget-sync-off")}</p><button class="btn sm wb-self-start" onClick={() => openSettings("sync")}>{t("widget-sync-setup")}</button></div>}>
        <div class="w-wb-row">
          {syncPhase() === "syncing" ? <RefreshCw class="spin" aria-hidden="true" /> : syncPhase() === "idle" ? <Cloud aria-hidden="true" /> : <CloudOff aria-hidden="true" />}
          <strong>{t(`sync-phase-${syncPhase()}`)}</strong>
        </div>
        <SyncProgressBar />
        <span class="muted sm">{lastSyncText()}</span>
        <button class="btn sm wb-self-start" disabled={syncPhase() === "syncing"} onClick={() => void syncNow(true)}><RefreshCw />{t("cal-google-sync")}</button>
      </Show>
    </div>
  );
}

/** Recent canvas boards and mind maps, and buttons to start new ones. */
export function BoardsWidget() {
  const boards = createMemo(() => {
    const maps = new Set(Object.entries(profile.noteModes).filter(([, m]) => m === "mindmap").map(([p]) => p));
    return tree.notes
      .filter((n) => n.path.toLowerCase().endsWith(".canvas") || maps.has(n.path))
      .sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0))
      .slice(0, 6);
  });
  return (
    <div class="stack w-wb">
      <ul class="w-list">
        <For each={boards()} fallback={<li class="empty sm">{t("widget-boards-none")}</li>}>
          {(n) => (
            <li><button class="link-btn" onClick={() => openNote(n.path)}>
              {n.path.toLowerCase().endsWith(".canvas") ? <Shapes aria-hidden="true" /> : <Workflow aria-hidden="true" />}
              <span dir="auto">{noteTitle(n.path)}</span>
            </button></li>
          )}
        </For>
      </ul>
      <div class="row wrap">
        <Show when={canvasOn()}><button class="btn sm" onClick={() => void newCanvasFile()}><Shapes />{t("canvas-new")}</button></Show>
        <Show when={mindmapOn()}><button class="btn sm" onClick={() => void newMindmapFile()}><Workflow />{t("mindmap-new")}</button></Show>
      </div>
    </div>
  );
}

/** Save a link or idea, and the newest unread bookmarks. */
export function BookmarksWidget() {
  onMount(() => void loadBookmarks());
  const inbox = createMemo(() => bookmarks().filter((b) => !b.archived && b.unread).slice(0, 5));
  const open = (path: string) => { void openView("bookmarks"); openBookmark(path); };
  return (
    <div class="stack w-bm">
      <CaptureBar compact />
      <Show when={inbox().length} fallback={<p class="empty sm">{t("bm-inbox-empty")}</p>}>
        <ul class="w-bm-list">
          <For each={inbox()}>
            {(b) => (
              <li>
                <button class="w-bm-item" onClick={() => open(b.path)}>
                  <span class="w-bm-icon" aria-hidden="true">{b.kind === "text" ? <StickyNote /> : <Link2 />}</span>
                  <span class="w-bm-title" dir="auto">{b.title}</span>
                  <Show when={b.site}><span class="muted xs" dir="ltr">{b.site}</span></Show>
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <button class="btn sm wb-self-start" onClick={() => void openView("bookmarks")}>{t("widget-open")}</button>
    </div>
  );
}
