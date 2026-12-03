// Habits: tick checkbox habits, count things like glasses of water, see
// streaks and a heat map per habit, and get reminded at set times.
import { For, Show, createMemo, createSignal } from "solid-js";
import { Dynamic } from "solid-js/web";
import {
  Apple, Archive, ArchiveRestore, BedDouble, Bell, Bike, BookOpen, Brain, Check, ChevronLeft, ChevronRight, Coffee, Droplet, Dumbbell,
  Flame, Footprints, Heart, Leaf, Minus, Music, Pencil, Pill, Plus, Sun, Trash2,
} from "lucide-solid";
import { addDays, dayKey, habitBestStreak, habitRate, habitStreak, habitTarget, isDone, isDue, keyDate, type Habit } from "../../core/wellbeing";
import { locale, t, type MessageKey } from "../../i18n";
import { intlLocale, weekStartFor } from "../../lib/dates";
import { HABIT_COLORS, bumpHabit, deleteHabit, habitValue, habits, newHabit, saveHabit, setHabitValue } from "../../state/habits";
import { ensureNotifyPermission } from "../../state/reminders";
import { askConfirm } from "../../state/ui";
import { Modal } from "../Modal";
import { Heatmap } from "./Heatmap";
import { HabitStats } from "./HabitStats";
import { Stat, Stepper, TimeField, fmtNum } from "./parts";

export const HABIT_ICONS: Record<string, typeof Check> = {
  check: Check, droplet: Droplet, book: BookOpen, dumbbell: Dumbbell, walk: Footprints, bike: Bike, sleep: BedDouble,
  apple: Apple, pill: Pill, pencil: Pencil, music: Music, sun: Sun, heart: Heart, leaf: Leaf, coffee: Coffee, brain: Brain,
};
const iconOf = (h: Habit) => HABIT_ICONS[h.icon] ?? Check;

/** Ready-made habits for a quick start; names are translated when added. */
const TEMPLATES: { key: MessageKey; p: Partial<Habit>; unit?: MessageKey }[] = [
  { key: "habit-tpl-water", p: { icon: "droplet", kind: "count", target: 8, color: "#3b7ddd" }, unit: "habit-unit-glasses" },
  { key: "habit-tpl-read", p: { icon: "book", color: "#c08a1e" } },
  { key: "habit-tpl-walk", p: { icon: "walk", color: "#4f9a3a" } },
  { key: "habit-tpl-sleep", p: { icon: "sleep", color: "#8a63d2" } },
  { key: "habit-tpl-vitamins", p: { icon: "pill", color: "#c9476b" } },
  { key: "habit-tpl-journal", p: { icon: "pencil", color: "#2f9e8f" } },
];

const weekdayNames = () => {
  const f = new Intl.DateTimeFormat(intlLocale(locale()), { weekday: "short" });
  const ws = weekStartFor(locale());
  // Jan 4 2026 is a Sunday.
  return [0, 1, 2, 3, 4, 5, 6].map((i) => { const day = (ws + i) % 7; return { day, label: f.format(new Date(2026, 0, 4 + day)) }; });
};

function Editor(props: { habit: Habit; onClose: () => void }) {
  const [h, setH] = createSignal<Habit>(JSON.parse(JSON.stringify(props.habit)));
  const set = (p: Partial<Habit>) => setH({ ...h(), ...p });
  const isNew = () => !habits.state.habits.some((x) => x.id === props.habit.id);
  const save = () => {
    if (!h().name.trim()) return;
    saveHabit(h());
    if (h().reminders.length) void ensureNotifyPermission();
    props.onClose();
  };
  const remove = async () => {
    if (await askConfirm(t("habit-delete"), h().name, t("action-delete"))) { deleteHabit(h().id); props.onClose(); }
  };
  return (
    <Modal title={isNew() ? t("habit-new") : t("habit-edit")} onClose={props.onClose} class="wb-modal">
      <form class="wb-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label class="wb-field"><span>{t("habit-name")}</span>
          <input class="input" dir="auto" required maxLength={80} value={h().name} placeholder={t("habit-name-hint")} data-autofocus onInput={(e) => set({ name: e.currentTarget.value })} />
        </label>
        <div class="wb-field"><span>{t("habit-kind")}</span>
          <div class="segmented" role="radiogroup" aria-label={t("habit-kind")}>
            <button type="button" role="radio" aria-checked={h().kind === "check"} onClick={() => set({ kind: "check", target: 1 })}><Check />{t("habit-kind-check")}</button>
            <button type="button" role="radio" aria-checked={h().kind === "count"} onClick={() => set({ kind: "count", target: Math.max(2, h().target) })}><Plus />{t("habit-kind-count")}</button>
          </div>
        </div>
        <Show when={h().kind === "count"}>
          <div class="wb-field-row">
            <div class="wb-field"><span>{t("habit-target")}</span>
              <Stepper value={habitTarget(h())} min={1} max={999} label={t("habit-target")} onChange={(v) => set({ target: v })} />
            </div>
            <label class="wb-field wb-grow"><span>{t("habit-unit")}</span>
              <input class="input" dir="auto" maxLength={24} value={h().unit} placeholder={t("habit-unit-glasses")} onInput={(e) => set({ unit: e.currentTarget.value })} />
            </label>
          </div>
        </Show>
        <div class="wb-field"><span>{t("habit-days")}</span>
          <div class="chip-grid" role="group" aria-label={t("habit-days")}>
            <button type="button" class="chip" aria-pressed={!h().days.length} onClick={() => set({ days: [] })}>{t("habit-every-day")}</button>
            <For each={weekdayNames()}>{(w) => (
              <button type="button" class="chip" aria-pressed={h().days.includes(w.day)}
                onClick={() => { const d = h().days.includes(w.day) ? h().days.filter((x) => x !== w.day) : [...h().days, w.day]; set({ days: d.length === 7 ? [] : d }); }}>{w.label}</button>
            )}</For>
          </div>
        </div>
        <div class="wb-field"><span><Bell aria-hidden="true" />{t("habit-reminders")}</span>
          <div class="wb-times">
            <For each={h().reminders}>{(r, i) => (
              <TimeField value={r} label={t("habit-reminders")} clearable onChange={(v) => {
                const list = [...h().reminders];
                if (v) list[i()] = v; else list.splice(i(), 1);
                set({ reminders: list });
              }} />
            )}</For>
            <button type="button" class="btn sm" onClick={() => set({ reminders: [...h().reminders, "09:00"] })}><Plus />{t("habit-add-reminder")}</button>
          </div>
        </div>
        <div class="wb-field"><span>{t("habit-look")}</span>
          <div class="habit-icons" role="radiogroup" aria-label={t("habit-icon")}>
            <For each={Object.entries(HABIT_ICONS)}>{([id, Icon]) => (
              <button type="button" role="radio" class="icon-btn" aria-checked={h().icon === id} aria-label={id} style={{ "--hc": h().color }} onClick={() => set({ icon: id })}><Icon /></button>
            )}</For>
          </div>
          <div class="habit-colors" role="radiogroup" aria-label={t("habit-color")}>
            <For each={HABIT_COLORS}>{(c) => (
              <button type="button" role="radio" class="habit-color" aria-checked={h().color === c} aria-label={c} style={{ background: c }} onClick={() => set({ color: c })} />
            )}</For>
          </div>
        </div>
        <div class="modal-actions">
          <Show when={!isNew()}><button type="button" class="btn wb-push" onClick={() => void remove()}><Trash2 />{t("action-delete")}</button></Show>
          <button type="button" class="btn" onClick={props.onClose}>{t("action-cancel")}</button>
          <button type="submit" class="btn primary" disabled={!h().name.trim()}>{t("action-save")}</button>
        </div>
      </form>
    </Modal>
  );
}

function Detail(props: { habit: Habit; onClose: () => void; onEdit: () => void }) {
  const log = () => habits.state.log[props.habit.id] ?? {};
  const today = new Date();
  const values = createMemo(() => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(log())) out[k] = Math.min(v, habitTarget(props.habit));
    return out;
  });
  const total = createMemo(() => Object.values(log()).filter((v) => isDone(props.habit, v)).length);
  const unit = () => props.habit.unit || "";
  return (
    <Modal title={props.habit.name} onClose={props.onClose} class="wb-modal habit-detail">
      <div class="wb-stats">
        <Stat label={t("wb-streak")} value={t("wb-days", { count: habitStreak(props.habit, log(), today) })} />
        <Stat label={t("wb-best-streak")} value={t("wb-days", { count: habitBestStreak(props.habit, log(), today) })} />
        <Stat label={t("habit-rate")} value={`${fmtNum(Math.round(habitRate(props.habit, log(), today, 30) * 100))}%`} />
        <Stat label={t("habit-total")} value={t("wb-days", { count: total() })} />
      </div>
      <Heatmap values={values()} scale={habitTarget(props.habit)} maxWeeks={26} color={props.habit.color} label={props.habit.name}
        describe={(c) => (props.habit.kind === "count" ? `${fmtNum(log()[c.key] ?? 0)} / ${fmtNum(habitTarget(props.habit))} ${unit()}` : (log()[c.key] ? t("habit-done") : t("habit-not-done")))}
        onPick={(c) => (props.habit.kind === "check" ? bumpHabit(props.habit, c.key) : undefined)} />
      <Show when={props.habit.kind === "check"}><p class="muted xs">{t("habit-tap-to-fix")}</p></Show>
      <div class="modal-actions">
        <button class="btn wb-push" onClick={() => saveHabit({ ...props.habit, archived: !props.habit.archived })}>
          <Show when={props.habit.archived} fallback={<><Archive />{t("habit-archive")}</>}><ArchiveRestore />{t("habit-unarchive")}</Show>
        </button>
        <button class="btn" onClick={props.onEdit}><Pencil />{t("action-edit")}</button>
        <button class="btn primary" onClick={props.onClose}>{t("action-done")}</button>
      </div>
    </Modal>
  );
}

function HabitRow(props: { habit: Habit; day: string; onOpen: () => void }) {
  const h = () => props.habit;
  const v = () => habitValue(h().id, props.day);
  const target = () => habitTarget(h());
  const done = () => isDone(h(), v());
  const log = () => habits.state.log[h().id] ?? {};
  const streak = () => habitStreak(h(), log(), new Date());
  const week = createMemo(() => [6, 5, 4, 3, 2, 1, 0].map((i) => { const d = addDays(keyDate(props.day), -i); return { key: dayKey(d), due: isDue(h(), d), done: isDone(h(), log()[dayKey(d)]) }; }));
  const ring = () => Math.min(1, v() / target());
  return (
    <li class="habit-row" classList={{ done: done() }} style={{ "--hc": h().color }}>
      <button class="habit-main" onClick={props.onOpen} aria-label={`${h().name}, ${t("habit-details")}`}>
        <span class="habit-icon"><Dynamic component={iconOf(h())} aria-hidden="true" /></span>
        <span class="stack wb-grow">
          <strong dir="auto">{h().name}</strong>
          <span class="muted xs habit-meta">
            <Show when={streak() > 0}><Flame aria-hidden="true" />{t("wb-days", { count: streak() })}</Show>
            <Show when={h().kind === "count"}><span dir="auto">{fmtNum(v())} / {fmtNum(target())} {h().unit}</span></Show>
            <Show when={h().reminders.length}><Bell aria-hidden="true" /><span dir="ltr">{h().reminders.join(", ")}</span></Show>
          </span>
        </span>
      </button>
      <span class="habit-week" aria-hidden="true">
        <For each={week()}>{(d) => <i classList={{ due: d.due, done: d.done }} />}</For>
      </span>
      <Show when={h().kind === "count"} fallback={
        <button class="habit-check" role="checkbox" aria-checked={done()} aria-label={h().name} onClick={() => bumpHabit(h(), props.day)}>
          <Check aria-hidden="true" />
        </button>
      }>
        <span class="habit-counter">
          <button class="icon-btn" aria-label={t("wb-less")} disabled={v() <= 0} onClick={() => setHabitValue(h().id, props.day, v() - 1)}><Minus /></button>
          <button class="habit-ring" aria-label={`${h().name}: ${fmtNum(v())} / ${fmtNum(target())}. ${t("wb-more")}`} onClick={() => bumpHabit(h(), props.day)}>
            <svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15" class="hr-bg" /><circle cx="18" cy="18" r="15" class="hr-fg" stroke-dasharray={`${2 * Math.PI * 15}`} stroke-dashoffset={`${2 * Math.PI * 15 * (1 - ring())}`} /></svg>
            <span>{fmtNum(v())}</span>
          </button>
        </span>
      </Show>
    </li>
  );
}

export default function Habits() {
  const [day, setDay] = createSignal(dayKey(new Date()));
  const [editing, setEditing] = createSignal<Habit | null>(null);
  const [open, setOpen] = createSignal<string | null>(null);
  const [showArchived, setShowArchived] = createSignal(false);
  const todayKey = () => dayKey(new Date());
  const active = createMemo(() => habits.state.habits.filter((h) => !h.archived));
  const dueList = createMemo(() => active().filter((h) => isDue(h, keyDate(day()))));
  const restList = createMemo(() => active().filter((h) => !isDue(h, keyDate(day()))));
  const archived = createMemo(() => habits.state.habits.filter((h) => h.archived));
  const doneCount = createMemo(() => dueList().filter((h) => isDone(h, habitValue(h.id, day()))).length);
  const fmt = createMemo(() => new Intl.DateTimeFormat(intlLocale(locale()), { weekday: "long", day: "numeric", month: "long" }));
  const dayTitle = () => (day() === todayKey() ? t("mood-today") : day() === dayKey(addDays(new Date(), -1)) ? t("mood-yesterday") : fmt().format(keyDate(day())));
  const opened = () => habits.state.habits.find((h) => h.id === open()) ?? null;
  const addTemplate = (tp: (typeof TEMPLATES)[number]) => saveHabit(newHabit({ ...tp.p, name: t(tp.key), unit: tp.unit ? t(tp.unit) : "" }));

  return (
    <div class="page wb-page habits-page">
      <header class="page-head">
        <h1>{t("view-habits")}</h1>
        <button class="btn primary" onClick={() => setEditing(newHabit())}><Plus />{t("habit-new")}</button>
      </header>

      <section class="card glass">
        <div class="wb-section-head">
          <button class="icon-btn" aria-label={t("wb-prev-day")} title={t("wb-prev-day")} onClick={() => setDay(dayKey(addDays(keyDate(day()), -1)))}><ChevronLeft class="flip-rtl" /></button>
          <div class="wb-grow stack habit-day">
            <h2 class="section-title">{dayTitle()}</h2>
            <Show when={dueList().length}><span class="muted xs">{t("habit-progress", { done: doneCount(), total: dueList().length })}</span></Show>
          </div>
          <Show when={day() !== todayKey()}><button class="btn sm" onClick={() => setDay(todayKey())}>{t("mood-today")}</button></Show>
          <button class="icon-btn" aria-label={t("wb-next-day")} title={t("wb-next-day")} disabled={day() >= todayKey()} onClick={() => setDay(dayKey(addDays(keyDate(day()), 1)))}><ChevronRight class="flip-rtl" /></button>
        </div>
        <Show when={dueList().length}>
          <div class="habit-bar" aria-hidden="true"><i style={{ "inline-size": `${(doneCount() / dueList().length) * 100}%` }} /></div>
        </Show>

        <Show when={active().length} fallback={
          <div class="wb-empty">
            <p class="muted">{t("habit-empty")}</p>
            <div class="chip-grid">
              <For each={TEMPLATES}>{(tp) => <button class="chip" onClick={() => addTemplate(tp)}><Dynamic component={HABIT_ICONS[tp.p.icon!]} aria-hidden="true" />{t(tp.key)}</button>}</For>
            </div>
          </div>
        }>
          <ul class="habit-list">
            <For each={dueList()}>{(h) => <HabitRow habit={h} day={day()} onOpen={() => setOpen(h.id)} />}</For>
          </ul>
          <Show when={restList().length}>
            <h3 class="wb-sub">{t("habit-not-today")}</h3>
            <ul class="habit-list rest">
              <For each={restList()}>{(h) => <HabitRow habit={h} day={day()} onOpen={() => setOpen(h.id)} />}</For>
            </ul>
          </Show>
        </Show>
      </section>

      <Show when={active().length}><HabitStats list={active()} /></Show>

      <Show when={archived().length}>
        <button class="btn sm wb-self-start" aria-expanded={showArchived()} onClick={() => setShowArchived(!showArchived())}><Archive />{t("habit-archived", { count: archived().length })}</button>
        <Show when={showArchived()}>
          <ul class="habit-list card glass">
            <For each={archived()}>{(h) => <HabitRow habit={h} day={day()} onOpen={() => setOpen(h.id)} />}</For>
          </ul>
        </Show>
      </Show>

      <Show when={opened()}>{(h) => <Detail habit={h()} onClose={() => setOpen(null)} onEdit={() => { setEditing(h()); setOpen(null); }} />}</Show>
      <Show when={editing()}>{(h) => <Editor habit={h()} onClose={() => setEditing(null)} />}</Show>
    </div>
  );
}
