// Small building blocks shared by the meditation, mood and habit pages.
import { For, Show, type JSX } from "solid-js";
import { Minus, Plus, X } from "lucide-solid";
import { locale, t } from "../../i18n";
import { validTime } from "../../core/wellbeing";

export function Stat(props: { label: string; value: string; hint?: string; children?: JSX.Element }) {
  return (
    <div class="wb-stat">
      <span class="muted sm">{props.label}</span>
      <strong>{props.value}</strong>
      <Show when={props.hint}><span class="muted xs">{props.hint}</span></Show>
      {props.children}
    </div>
  );
}

/** A number with minus and plus buttons; typing works too. */
export function Stepper(props: { value: number; min: number; max: number; step?: number; label: string; suffix?: string; onChange: (v: number) => void }) {
  const clamp = (v: number) => Math.max(props.min, Math.min(props.max, Math.round(v)));
  const step = () => props.step ?? 1;
  return (
    <div class="wb-stepper" role="group" aria-label={props.label}>
      <button class="icon-btn" type="button" aria-label={t("wb-less")} disabled={props.value <= props.min} onClick={() => props.onChange(clamp(props.value - step()))}><Minus /></button>
      <label class="wb-stepper-val">
        <input class="input" type="text" inputmode="numeric" aria-label={props.label} value={props.value.toLocaleString(locale())}
          onChange={(e) => {
            const v = Number(e.currentTarget.value.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[^\d.]/g, ""));
            const next = Number.isFinite(v) && v > 0 ? clamp(v) : props.value;
            props.onChange(next);
            e.currentTarget.value = next.toLocaleString(locale());
          }} />
        <Show when={props.suffix}><span class="muted sm">{props.suffix}</span></Show>
      </label>
      <button class="icon-btn" type="button" aria-label={t("wb-more")} disabled={props.value >= props.max} onClick={() => props.onChange(clamp(props.value + step()))}><Plus /></button>
    </div>
  );
}

/** A themed time field ("HH:MM"); empty clears it. */
export function TimeField(props: { value: string; label: string; onChange: (v: string) => void; clearable?: boolean }) {
  return (
    <span class="wb-time">
      <input class="input" type="time" dir="ltr" aria-label={props.label} value={props.value}
        onChange={(e) => { const v = e.currentTarget.value; props.onChange(validTime(v) ? v : ""); }} />
      <Show when={props.clearable && props.value}>
        <button class="icon-btn sm" type="button" aria-label={t("wb-remove-reminder")} title={t("wb-remove-reminder")} onClick={() => props.onChange("")}><X /></button>
      </Show>
    </span>
  );
}

/** Pick-many chips. */
export function ChipPicker(props: { items: { id: string; label: string }[]; selected: string[]; label: string; onToggle: (id: string) => void; onRemove?: (id: string) => void }) {
  return (
    <div class="chip-grid" role="group" aria-label={props.label}>
      <For each={props.items}>{(it) => (
        <button type="button" class="chip" aria-pressed={props.selected.includes(it.id)} onClick={() => props.onToggle(it.id)}
          onContextMenu={(e) => { if (props.onRemove) { e.preventDefault(); props.onRemove(it.id); } }}>
          <span dir="auto">{it.label}</span>
        </button>
      )}</For>
    </div>
  );
}

export const fmtNum = (n: number, digits = 0) => n.toLocaleString(locale(), { maximumFractionDigits: digits });

/** Minutes as "1 h 20 min" or "12 min". */
export function fmtMinutes(min: number): string {
  const m = Math.round(min);
  if (m < 60) return t("wb-min", { n: fmtNum(Math.round(min * 10) / 10, 1) });
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? t("wb-h-min", { hours: fmtNum(h), n: fmtNum(r) }) : t("wb-h", { hours: fmtNum(h) });
}
