// Daily mood log: how the day felt, the feelings in it and what caused them,
// with a month calendar and a summary of which reasons go with which moods.
import { For, Show, createMemo, createSignal } from "solid-js";
import { Dynamic } from "solid-js/web";
import { Angry, Bell, ChevronLeft, ChevronRight, Frown, Laugh, Meh, Plus, Smile, Trash2 } from "lucide-solid";
import { addDays, dayKey, keyDate, summarizeMood, type MoodLevel } from "../../core/wellbeing";
import { locale, t, type MessageKey } from "../../i18n";
import { daysOf, intlLocale, monthGrid, monthOf, shiftMonth, calendarFor, secondMonthTitle, weekStartFor, type MonthRef } from "../../lib/dates";
import { FEELINGS, REASONS, addCustom, deleteMood, isBuiltinFeeling, isBuiltinReason, mood, removeCustom, saveMood } from "../../state/mood";
import { ensureNotifyPermission } from "../../state/reminders";
import { askConfirm, askText } from "../../state/ui";
import { ChipPicker, Stat, TimeField, fmtNum } from "./parts";

export const MOOD_ICONS = [Angry, Frown, Meh, Smile, Laugh];
const LEVELS: MoodLevel[] = [1, 2, 3, 4, 5];
export const moodLabel = (l: number) => t(`mood-level-${Math.max(1, Math.min(5, Math.round(l)))}` as MessageKey);
const feelingLabel = (id: string) => (isBuiltinFeeling(id) ? t(`feeling-${id}`) : id);
const reasonLabel = (id: string) => (isBuiltinReason(id) ? t(`reason-${id}`) : id);

function Editor(props: { day: string; setDay: (k: string) => void }) {
  const entry = () => mood.state.entries[props.day];
  const todayKey = () => dayKey(new Date());
  const fmt = createMemo(() => new Intl.DateTimeFormat(intlLocale(locale()), { weekday: "long", day: "numeric", month: "long" }));
  const title = () => (props.day === todayKey() ? t("mood-today") : props.day === dayKey(addDays(new Date(), -1)) ? t("mood-yesterday") : fmt().format(keyDate(props.day)));
  const patch = (p: Partial<{ mood: MoodLevel; feelings: string[]; reasons: string[]; note: string }>) => {
    const e = entry();
    saveMood(props.day, { mood: p.mood ?? e?.mood ?? 3, feelings: p.feelings ?? e?.feelings ?? [], reasons: p.reasons ?? e?.reasons ?? [], note: p.note ?? e?.note ?? "" });
  };
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const addOwn = async (kind: "reason" | "feeling") => {
    const v = await askText(t(kind === "reason" ? "mood-add-reason" : "mood-add-feeling"), "", t("action-add"));
    const added = v ? addCustom(kind, v) : null;
    if (!added) return;
    if (kind === "reason") patch({ reasons: [...new Set([...(entry()?.reasons ?? []), added])] });
    else patch({ feelings: [...new Set([...(entry()?.feelings ?? []), added])] });
  };
  const removeOwn = async (kind: "reason" | "feeling", id: string) => {
    if (await askConfirm(t("mood-remove-own"), id, t("action-delete"))) removeCustom(kind, id);
  };
  const feelings = () => [...FEELINGS.map((id) => ({ id, label: feelingLabel(id) })), ...mood.state.customFeelings.map((id) => ({ id, label: id }))];
  const reasons = () => [...REASONS.map((id) => ({ id, label: reasonLabel(id) })), ...mood.state.customReasons.map((id) => ({ id, label: id }))];

  return (
    <section class="card glass mood-editor">
      <div class="wb-section-head">
        <button class="icon-btn" aria-label={t("wb-prev-day")} title={t("wb-prev-day")} onClick={() => props.setDay(dayKey(addDays(keyDate(props.day), -1)))}><ChevronLeft class="flip-rtl" /></button>
        <h2 class="section-title wb-grow">{title()}</h2>
        <button class="icon-btn" aria-label={t("wb-next-day")} title={t("wb-next-day")} disabled={props.day >= todayKey()} onClick={() => props.setDay(dayKey(addDays(keyDate(props.day), 1)))}><ChevronRight class="flip-rtl" /></button>
      </div>
      <p class="muted sm mood-ask">{t("mood-ask")}</p>
      <div class="mood-scale" role="radiogroup" aria-label={t("mood-ask")}>
        <For each={LEVELS}>{(l) => (
          <button role="radio" aria-checked={entry()?.mood === l} class="mood-btn" style={{ "--mood": `var(--mood-${l})` }} onClick={() => patch({ mood: l })}>
            <Dynamic component={MOOD_ICONS[l - 1]} aria-hidden="true" />
            <span>{moodLabel(l)}</span>
          </button>
        )}</For>
      </div>
      <Show when={entry()}>
        {(e) => (
          <>
            <div class="wb-field">
              <span>{t("mood-feelings")}</span>
              <ChipPicker items={feelings()} selected={e().feelings} label={t("mood-feelings")} onToggle={(id) => patch({ feelings: toggle(e().feelings, id) })} onRemove={(id) => !isBuiltinFeeling(id) && void removeOwn("feeling", id)} />
              <button class="btn sm wb-add" onClick={() => void addOwn("feeling")}><Plus />{t("mood-add-feeling")}</button>
            </div>
            <div class="wb-field">
              <span>{t("mood-reasons")}</span>
              <ChipPicker items={reasons()} selected={e().reasons} label={t("mood-reasons")} onToggle={(id) => patch({ reasons: toggle(e().reasons, id) })} onRemove={(id) => !isBuiltinReason(id) && void removeOwn("reason", id)} />
              <button class="btn sm wb-add" onClick={() => void addOwn("reason")}><Plus />{t("mood-add-reason")}</button>
            </div>
            <label class="wb-field">
              <span>{t("mood-note")}</span>
              <textarea class="input" rows="3" dir="auto" placeholder={t("mood-note-hint")} value={e().note} onChange={(ev) => patch({ note: ev.currentTarget.value })} />
            </label>
            <div class="wb-row-end">
              <span class="muted xs">{t("mood-saved")}</span>
              <button class="btn sm" onClick={() => deleteMood(props.day)}><Trash2 />{t("action-delete")}</button>
            </div>
          </>
        )}
      </Show>
    </section>
  );
}

function MonthCalendar(props: { selected: string; onPick: (k: string) => void }) {
  const kind = () => calendarFor(locale());
  const [month, setMonth] = createSignal<MonthRef>(monthOf(new Date(), kind()));
  const m = () => (month().kind === kind() ? month() : monthOf(new Date(), kind()));
  const weeks = createMemo(() => monthGrid(m(), weekStartFor(locale())));
  const fmtTitle = createMemo(() => new Intl.DateTimeFormat(intlLocale(locale()), { month: "long", year: "numeric" }));
  const fmtDay = createMemo(() => new Intl.DateTimeFormat(intlLocale(locale()), { day: "numeric" }));
  const fmtWd = createMemo(() => new Intl.DateTimeFormat(intlLocale(locale()), { weekday: "narrow" }));
  const mid = () => weeks()[1].find(Boolean)!;
  const todayKey = dayKey(new Date());
  return (
    <div class="mood-cal">
      <div class="wb-section-head">
        <button class="icon-btn" aria-label={t("wb-prev-month")} onClick={() => setMonth(shiftMonth(m(), -1))}><ChevronLeft class="flip-rtl" /></button>
        <strong class="wb-grow mood-cal-title">{fmtTitle().format(mid())}<Show when={secondMonthTitle(daysOf(m()), locale())}>{(s) => <span class="cal-title2 mood-cal-title2">{s()}</span>}</Show></strong>
        <button class="icon-btn" aria-label={t("wb-next-month")} onClick={() => setMonth(shiftMonth(m(), 1))}><ChevronRight class="flip-rtl" /></button>
      </div>
      <div class="mood-cal-grid" role="grid">
        <For each={[0, 1, 2, 3, 4, 5, 6].map((i) => new Date(2026, 0, 4 + ((weekStartFor(locale()) + i) % 7)))}>{(d) => <span class="mood-cal-wd muted xs" aria-hidden="true">{fmtWd().format(d)}</span>}</For>
        <For each={weeks().flat()}>{(d) => (
          <Show when={d} fallback={<span />}>
            {(date) => {
              const k = dayKey(date());
              const e = () => mood.state.entries[k];
              return (
                <button class="mood-cal-day" classList={{ sel: props.selected === k, today: k === todayKey, has: !!e() }} disabled={k > todayKey}
                  style={e() ? { "--mood": `var(--mood-${e()!.mood})` } : undefined}
                  aria-label={`${fmtDay().format(date())}${e() ? `: ${moodLabel(e()!.mood)}` : ""}`} onClick={() => props.onPick(k)}>
                  <Show when={e()} fallback={<span>{fmtDay().format(date())}</span>}>
                    <Dynamic component={MOOD_ICONS[e()!.mood - 1]} aria-hidden="true" />
                  </Show>
                </button>
              );
            }}
          </Show>
        )}</For>
      </div>
    </div>
  );
}

const RANGES = [30, 90, 365] as const;

function Overview(props: { selected: string; onPick: (k: string) => void }) {
  const [range, setRange] = createSignal<(typeof RANGES)[number]>(30);
  const sum = createMemo(() => summarizeMood(mood.state.entries, dayKey(addDays(new Date(), -(range() - 1))), dayKey(new Date())));
  return (
    <section class="card glass mood-overview">
      <div class="wb-section-head">
        <h2 class="section-title wb-grow">{t("mood-overview")}</h2>
        <div class="segmented compact" role="group" aria-label={t("mood-range")}>
          <For each={RANGES}>{(r) => <button aria-pressed={range() === r} onClick={() => setRange(r)}>{t("wb-last-days", { count: r })}</button>}</For>
        </div>
      </div>
      <MonthCalendar selected={props.selected} onPick={props.onPick} />
      <Show when={sum().days} fallback={<p class="muted sm">{t("mood-no-data")}</p>}>
        <div class="wb-stats">
          <Stat label={t("mood-average")} value={moodLabel(sum().average)} hint={fmtNum(sum().average, 1)} />
          <Stat label={t("mood-logged")} value={t("wb-days", { count: sum().days })} />
        </div>
        <div class="mood-dist" role="img" aria-label={LEVELS.map((l) => `${moodLabel(l)}: ${sum().counts[l - 1]}`).join(", ")}>
          <For each={LEVELS}>{(l) => <Show when={sum().counts[l - 1]}><span style={{ "flex-grow": sum().counts[l - 1], background: `var(--mood-${l})` }} title={`${moodLabel(l)}: ${sum().counts[l - 1]}`} /></Show>}</For>
        </div>
        <div class="mood-legend">
          <For each={LEVELS}>{(l) => <span class="muted xs"><i style={{ background: `var(--mood-${l})` }} />{moodLabel(l)} {fmtNum(sum().counts[l - 1])}</span>}</For>
        </div>
        <Show when={sum().feelings.length}>
          <h3 class="wb-sub">{t("mood-top-feelings")}</h3>
          <div class="chip-grid">
            <For each={sum().feelings.slice(0, 10)}>{(f) => <span class="chip static"><span dir="auto">{feelingLabel(f.id)}</span> <b>{fmtNum(f.count)}</b></span>}</For>
          </div>
        </Show>
        <Show when={sum().reasons.length}>
          <h3 class="wb-sub">{t("mood-reasons-effect")}</h3>
          <ul class="wb-list">
            <For each={sum().reasons.slice(0, 12)}>{(r) => (
              <li class="mood-reason-row">
                <span class="wb-grow" dir="auto">{reasonLabel(r.id)}</span>
                <span class="muted xs">{t("wb-days", { count: r.count })}</span>
                <span class="mood-meter" title={`${moodLabel(r.average)} (${fmtNum(r.average, 1)})`}>
                  <i style={{ "inline-size": `${((r.average - 1) / 4) * 100}%`, background: `var(--mood-${Math.round(r.average)})` }} />
                </span>
                <Dynamic component={MOOD_ICONS[Math.round(r.average) - 1]} class="mood-reason-icon" style={{ color: `var(--mood-${Math.round(r.average)})` }} aria-label={moodLabel(r.average)} />
              </li>
            )}</For>
          </ul>
        </Show>
      </Show>
    </section>
  );
}

export default function Mood() {
  const [day, setDay] = createSignal(dayKey(new Date()));
  return (
    <div class="page wb-page mood-page">
      <header class="page-head">
        <h1>{t("view-mood")}</h1>
        <span class="wb-remind"><Bell aria-hidden="true" /><span class="muted sm">{t("mood-reminder")}</span>
          <TimeField value={mood.state.reminder} label={t("mood-reminder")} clearable onChange={(v) => { mood.update((d) => { d.reminder = v; }); if (v) void ensureNotifyPermission(); }} />
        </span>
      </header>
      <div class="wb-two">
        <Editor day={day()} setDay={setDay} />
        <Overview selected={day()} onPick={setDay} />
      </div>
    </div>
  );
}
