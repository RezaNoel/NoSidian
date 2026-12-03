// A contributions-style heat map: one column per week, one row per weekday,
// ending with the current week. It shows as many weeks as fit the width, so
// it never scrolls sideways.
import { For, Show, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import { heatGrid, type HeatCell } from "../../core/wellbeing";
import { locale, t } from "../../i18n";
import { intlLocale, weekStartFor } from "../../lib/dates";

const CELL = 13;
const GAP = 3;
const LABEL = 28;

export function Heatmap(props: {
  values: Record<string, number>;
  /** Daily goal; 0 scales against the busiest day. */
  scale?: number;
  /** Most weeks to show (default one year). */
  maxWeeks?: number;
  color?: string;
  label: string;
  /** Text for one cell, e.g. "12 min". */
  describe: (c: HeatCell) => string;
  onPick?: (c: HeatCell) => void;
}) {
  let box!: HTMLDivElement;
  const [width, setWidth] = createSignal(600);
  onMount(() => {
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(box);
    setWidth(box.clientWidth);
    onCleanup(() => ro.disconnect());
  });
  const weeks = createMemo(() => Math.max(6, Math.min(props.maxWeeks ?? 53, Math.floor((width() - LABEL + GAP) / (CELL + GAP)))));
  const ws = () => weekStartFor(locale());
  const grid = createMemo(() => heatGrid(props.values, new Date(), weeks(), ws(), props.scale ?? 0));
  const fmtMonth = createMemo(() => new Intl.DateTimeFormat(intlLocale(locale()), { month: "short" }));
  const fmtDay = createMemo(() => new Intl.DateTimeFormat(intlLocale(locale()), { weekday: "short" }));
  const fmtDate = createMemo(() => new Intl.DateTimeFormat(intlLocale(locale()), { dateStyle: "medium" }));
  // A month name over the first week that starts in a new month.
  const months = createMemo(() => grid().map((col, i) => {
    const m = fmtMonth().format(col[0].date);
    const prev = i ? fmtMonth().format(grid()[i - 1][0].date) : null;
    return i > 0 && m !== prev && i < grid().length - 1 ? m : "";
  }));
  const rowLabel = (r: number) => (r % 2 === 1 ? fmtDay().format(grid()[0][r].date) : "");
  const active = createMemo(() => grid().flat().filter((c) => c.value > 0).length);

  return (
    <div class="hmap" ref={box} style={{ "--hm-color": props.color ?? "var(--accent)", "--hm-cell": `${CELL}px`, "--hm-gap": `${GAP}px`, "--hm-label": `${LABEL}px` }}>
      <div class="hmap-months" aria-hidden="true" style={{ "grid-template-columns": `repeat(${weeks()}, var(--hm-cell))` }}>
        <For each={months()}>{(m) => <span>{m}</span>}</For>
      </div>
      <div class="hmap-body">
        <div class="hmap-days" aria-hidden="true">
          <For each={[0, 1, 2, 3, 4, 5, 6]}>{(r) => <span>{rowLabel(r)}</span>}</For>
        </div>
        <div class="hmap-grid" role="img" aria-label={`${props.label}: ${t("heat-active-days", { count: active() })}`}
          style={{ "grid-template-columns": `repeat(${weeks()}, var(--hm-cell))` }}>
          <For each={grid()}>{(col) => (
            <For each={col}>{(c) => (
              <Show when={!c.future} fallback={<span class="hmc future" />}>
                <span class={`hmc l${c.level}`} classList={{ pick: !!props.onPick }} title={`${fmtDate().format(c.date)}: ${props.describe(c)}`}
                  onClick={() => props.onPick?.(c)} />
              </Show>
            )}</For>
          )}</For>
        </div>
      </div>
      <div class="hmap-legend muted sm" aria-hidden="true">
        <span>{t("heat-less")}</span>
        <For each={[0, 1, 2, 3, 4]}>{(l) => <span class={`hmc l${l}`} />}</For>
        <span>{t("heat-more")}</span>
      </div>
    </div>
  );
}
