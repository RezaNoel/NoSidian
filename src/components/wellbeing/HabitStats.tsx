// Habit statistics: one place to see which days were done and which were
// missed, as a heat map, a month calendar, a week table or by weekday, for
// all habits together or for one.
import { For, Show, createMemo, createSignal } from "solid-js";
import { BarChart3, CalendarDays, Check, ChevronLeft, ChevronRight, Grid3x3, Minus, Table2, X } from "lucide-solid";
import {
  addDays, dayKey, habitDayState, habitRate, habitTarget, habitWeekdayRates, habitsDoneShare, type Habit, type HabitDayState,
} from "../../core/wellbeing";
import { locale, t } from "../../i18n";
import { intlLocale, weekStartFor } from "../../lib/dates";
import { habits } from "../../state/habits";
import { Heatmap } from "./Heatmap";
import { Stat, fmtNum } from "./parts";

type View = "heatmap" | "month" | "week" | "weekday";
const VIEWS: { id: View; icon: typeof Grid3x3 }[] = [
  { id: "heatmap", icon: Grid3x3 },
  { id: "month", icon: CalendarDays },
  { id: "week", icon: Table2 },
  { id: "weekday", icon: BarChart3 },
];

const pct = (x: number) => `${fmtNum(Math.round(x * 100))}%`;

export function HabitStats(props: { list: Habit[] }) {
  const [view, setView] = createSignal<View>("heatmap");
  const [pick, setPick] = createSignal<string>("all");
  const [month, setMonth] = createSignal(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const today = new Date();
  const logs = () => habits.state.log;
  const chosen = createMemo(() => props.list.find((h) => h.id === pick()) ?? null);
  const scope = createMemo(() => (chosen() ? [chosen()!] : props.list));

  const share = createMemo(() => habitsDoneShare(scope(), logs(), today, 371));
  const heatValues = createMemo(() => {
    const h = chosen();
    if (!h) return share();
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(logs()[h.id] ?? {})) out[k] = Math.min(v, habitTarget(h));
    return out;
  });
  const rate = (days: number) => {
    const list = scope();
    if (!list.length) return 0;
    return list.reduce((n, h) => n + habitRate(h, logs()[h.id] ?? {}, today, days), 0) / list.length;
  };
  const weekdays = createMemo(() => {
    const per = scope().map((h) => habitWeekdayRates(h, logs()[h.id] ?? {}, today, 90));
    return [0, 1, 2, 3, 4, 5, 6].map((d) => {
      const vals = per.map((r) => r[d]).filter((x) => x >= 0);
      return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : -1;
    });
  });
  const ws = () => weekStartFor(locale());
  const dayName = (d: number, style: "short" | "narrow" = "short") => new Intl.DateTimeFormat(intlLocale(locale()), { weekday: style }).format(new Date(2026, 0, 4 + d));
  const best = createMemo(() => {
    const w = weekdays();
    let b = -1;
    w.forEach((x, i) => { if (x >= 0 && (b < 0 || x > w[b])) b = i; });
    return b;
  });

  // Month calendar: blanks before the first day so weeks line up.
  const monthCells = createMemo(() => {
    const first = month();
    const lead = (first.getDay() - ws() + 7) % 7;
    const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const cells: (Date | null)[] = Array.from({ length: lead }, () => null);
    for (let i = 1; i <= days; i++) cells.push(new Date(first.getFullYear(), first.getMonth(), i));
    return cells;
  });
  const monthTitle = () => new Intl.DateTimeFormat(intlLocale(locale()), { month: "long", year: "numeric" }).format(month());
  const cellState = (d: Date): { state: HabitDayState; share: number } => {
    const h = chosen();
    if (h) return { state: habitDayState(h, logs()[h.id] ?? {}, d, today), share: 0 };
    const k = dayKey(d);
    if (k > dayKey(today)) return { state: "future", share: 0 };
    const s = share()[k];
    return { state: s === undefined ? "off" : s >= 1 ? "done" : s > 0 ? "partial" : "missed", share: s ?? 0 };
  };
  const stateText = (s: HabitDayState) =>
    s === "done" ? t("habit-done") : s === "partial" ? t("habit-stats-partial") : s === "missed" ? t("habit-not-done") : s === "off" ? t("habit-stats-off") : "";

  // Week table: the last 7 days (14 when there is room is left to CSS hiding).
  const weekDays = createMemo(() => [13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map((i) => addDays(today, -i)));
  const fmtDate = createMemo(() => new Intl.DateTimeFormat(intlLocale(locale()), { day: "numeric" }));
  const fmtLong = createMemo(() => new Intl.DateTimeFormat(intlLocale(locale()), { dateStyle: "medium" }));

  return (
    <section class="card glass habit-stats" aria-label={t("habit-stats")}>
      <div class="wb-section-head">
        <h2 class="section-title wb-grow">{t("habit-stats")}</h2>
        <div class="segmented compact" role="radiogroup" aria-label={t("habit-stats-view")}>
          <For each={VIEWS}>{(v) => (
            <button role="radio" aria-checked={view() === v.id} title={t(`habit-stats-${v.id}`)} aria-label={t(`habit-stats-${v.id}`)} onClick={() => setView(v.id)}>
              <v.icon aria-hidden="true" /><span class="seg-label">{t(`habit-stats-${v.id}`)}</span>
            </button>
          )}</For>
        </div>
      </div>
      <Show when={view() !== "week"}>
        <div class="chip-grid" role="radiogroup" aria-label={t("habit-stats-which")}>
          <button class="chip" role="radio" aria-checked={pick() === "all"} onClick={() => setPick("all")}>{t("habit-stats-all")}</button>
          <For each={props.list}>{(h) => (
            <button class="chip" role="radio" aria-checked={pick() === h.id} style={{ "--hc": h.color }} onClick={() => setPick(h.id)}><span class="habit-dot" aria-hidden="true" /><span dir="auto">{h.name}</span></button>
          )}</For>
        </div>
      </Show>

      <div class="wb-stats">
        <Stat label={t("habit-stats-7")} value={pct(rate(7))} />
        <Stat label={t("habit-rate")} value={pct(rate(30))} />
        <Stat label={t("habit-stats-90")} value={pct(rate(90))} />
        <Show when={best() >= 0}><Stat label={t("habit-stats-best-day")} value={dayName(best(), "short")} /></Show>
      </div>

      <Show when={view() === "heatmap"}>
        <Heatmap values={heatValues()} scale={chosen() ? habitTarget(chosen()!) : 1} color={chosen()?.color} label={chosen()?.name ?? t("habit-stats-all")}
          describe={(c) => chosen()
            ? (chosen()!.kind === "count" ? `${fmtNum(logs()[chosen()!.id]?.[c.key] ?? 0)} / ${fmtNum(habitTarget(chosen()!))} ${chosen()!.unit}` : (c.value ? t("habit-done") : t("habit-not-done")))
            : (share()[c.key] === undefined ? t("habit-stats-off") : pct(share()[c.key]))} />
      </Show>

      <Show when={view() === "month"}>
        <div class="hs-month">
          <div class="hs-month-head">
            <button class="icon-btn sm" aria-label={t("wb-prev-month")} onClick={() => setMonth(new Date(month().getFullYear(), month().getMonth() - 1, 1))}><ChevronLeft class="flip-rtl" /></button>
            <strong class="wb-grow">{monthTitle()}</strong>
            <button class="icon-btn sm" aria-label={t("wb-next-month")} disabled={month() >= new Date(today.getFullYear(), today.getMonth(), 1)} onClick={() => setMonth(new Date(month().getFullYear(), month().getMonth() + 1, 1))}><ChevronRight class="flip-rtl" /></button>
          </div>
          <div class="hs-cal" style={{ "--hc": chosen()?.color ?? "var(--accent)" }}>
            <For each={[0, 1, 2, 3, 4, 5, 6]}>{(i) => <span class="hs-wd" aria-hidden="true">{dayName((ws() + i) % 7, "narrow")}</span>}</For>
            <For each={monthCells()}>{(d) => (
              <Show when={d} fallback={<span />}>
                {(() => {
                  const c = cellState(d!);
                  return (
                    <span class={`hs-day s-${c.state}`} style={chosen() ? undefined : { "--share": `${Math.round(c.share * 100)}%` }}
                      title={`${fmtLong().format(d!)}: ${chosen() ? stateText(c.state) : c.state === "off" || c.state === "future" ? stateText(c.state) : pct(c.share)}`}>
                      <span>{fmtDate().format(d!)}</span>
                    </span>
                  );
                })()}
              </Show>
            )}</For>
          </div>
          <div class="hs-legend muted xs" style={{ "--hc": chosen()?.color ?? "var(--accent)", "--share": "45%" }}>
            <span><i class="hs-day s-done" />{t("habit-done")}</span>
            <span><i class="hs-day s-partial" />{t("habit-stats-partial")}</span>
            <span><i class="hs-day s-missed" />{t("habit-not-done")}</span>
            <span><i class="hs-day s-off" />{t("habit-stats-off")}</span>
          </div>
        </div>
      </Show>

      <Show when={view() === "week"}>
        <div class="hs-table" role="table" aria-label={t("habit-stats-week")}>
          <div class="hs-row hs-th" role="row">
            <span role="columnheader" class="hs-name" />
            <For each={weekDays()}>{(d, i) => (
              <span role="columnheader" class="hs-col" classList={{ old: i() < 7 }} title={fmtLong().format(d)}>
                <small>{dayName(d.getDay(), "narrow")}</small>{fmtDate().format(d)}
              </span>
            )}</For>
          </div>
          <For each={props.list}>{(h) => (
            <div class="hs-row" role="row" style={{ "--hc": h.color }}>
              <span role="rowheader" class="hs-name" dir="auto"><span class="habit-dot" aria-hidden="true" />{h.name}</span>
              <For each={weekDays()}>{(d, i) => {
                const s = () => habitDayState(h, logs()[h.id] ?? {}, d, today);
                return (
                  <span role="cell" class={`hs-col hs-mark s-${s()}`} classList={{ old: i() < 7 }} title={`${fmtLong().format(d)}: ${stateText(s())}`} aria-label={`${fmtLong().format(d)}: ${stateText(s())}`}>
                    <Show when={s() === "done"}><Check aria-hidden="true" /></Show>
                    <Show when={s() === "missed"}><X aria-hidden="true" /></Show>
                    <Show when={s() === "partial"}><Minus aria-hidden="true" /></Show>
                  </span>
                );
              }}</For>
            </div>
          )}</For>
        </div>
      </Show>

      <Show when={view() === "weekday"}>
        <div class="hs-bars" role="list" style={{ "--hc": chosen()?.color ?? "var(--accent)" }}>
          <For each={[0, 1, 2, 3, 4, 5, 6].map((i) => (ws() + i) % 7)}>{(d) => (
            <div class="hs-bar" role="listitem" aria-label={`${dayName(d, "short")}: ${weekdays()[d] < 0 ? t("habit-stats-off") : pct(weekdays()[d])}`}>
              <span class="hs-bar-track"><i style={{ "block-size": `${Math.max(0, weekdays()[d]) * 100}%` }} /></span>
              <strong>{weekdays()[d] < 0 ? "–" : pct(weekdays()[d])}</strong>
              <span class="muted xs">{dayName(d, "short")}</span>
            </div>
          )}</For>
        </div>
        <p class="muted xs">{t("habit-stats-weekday-hint")}</p>
      </Show>
    </section>
  );
}
