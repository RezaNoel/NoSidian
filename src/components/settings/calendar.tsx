// Calendar settings: which calendar is shown (Jalali, Gregorian or both, apart
// from the app language), what the calendar marks on each day, and the Google
// Calendar connection.
import { For } from "solid-js";
import { locale, t, type MessageKey } from "../../i18n";
import { CALENDAR_MODES, dualDate, type CalendarMode } from "../../lib/dates";
import { pref, setPref } from "../../state/prefs";
import { calPrefs, CAL_SOURCES } from "../../state/calendarPrefs";
import { Toggle } from "../controls";
import { GoogleCalendarSettings } from "./google";

export function CalendarSettings() {
  return (
    <div class="stack">
      <CalendarModeSetting />
      <h3 class="set-sub">{t("cal-show")}</h3>
      <For each={CAL_SOURCES}>
        {(s) => <Toggle label={t(`cal-src-${s}` as MessageKey)} checked={calPrefs.state.show[s] !== false} onChange={(v) => calPrefs.update((c) => { c.show[s] = v; })} />}
      </For>
      <h3 class="set-sub">{t("cal-google")}</h3>
      <GoogleCalendarSettings />
    </div>
  );
}

/** Jalali, Gregorian or both side by side; "auto" follows the app language. */
export function CalendarModeSetting() {
  const label = (m: CalendarMode) => (m === "auto" ? t("cal-mode-auto") : `${t(`cal-mode-${m.replace("+", "-")}` as MessageKey)}`);
  return (
    <label class="field"><span>{t("cal-mode")}</span>
      <select class="select" value={pref("calendarMode")} onChange={(e) => setPref("calendarMode", e.currentTarget.value)}>
        <For each={CALENDAR_MODES}>{(m) => <option value={m}>{label(m)}</option>}</For>
      </select>
      <small class="hint">{t("cal-mode-example", { date: dualDate(new Date(), locale()) })}</small>
    </label>
  );
}
