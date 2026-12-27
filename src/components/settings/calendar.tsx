// Calendar settings: which calendar is shown (Jalali, Gregorian or both, apart
// from the app language), what the calendar marks on each day, and the Google
// Calendar connection. Also the templates a calendar day offers, each with the
// folder its notes go to.
import { shortPath } from "../../lib/shortPath";
import { For, Show } from "solid-js";
import { Plus, X } from "lucide-solid";
import { noteTitle } from "../../lib/markdown";
import { dayTemplates, setDayTemplates, type DayTemplate } from "../../state/dayNotes";
import { templateList } from "../../state/templates";
import { tree } from "../../state/vault";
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
      <Toggle label={t("cal-made-notes")} hint={t("cal-made-notes-hint")} checked={pref("calendarMadeNotes")} onChange={(v) => setPref("calendarMadeNotes", v)} />
      <h3 class="set-sub">{t("cal-tpl-title")}</h3>
      <DayTemplateSettings />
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

/** Templates a calendar day offers: each with its folder and, optionally, a file name pattern. */
function DayTemplateSettings() {
  const folders = () => [...tree.folders].sort((a, b) => a.localeCompare(b));
  const update = (i: number, patch: Partial<DayTemplate>) => setDayTemplates(dayTemplates().map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const remove = (i: number) => setDayTemplates(dayTemplates().filter((_, j) => j !== i));
  const add = () => {
    const used = new Set(dayTemplates().map((d) => d.template));
    const first = templateList().find((p) => !used.has(p)) ?? templateList()[0];
    if (first) setDayTemplates([...dayTemplates(), { template: first, folder: "", name: "" }]);
  };
  return (
    <div class="stack cal-tpls">
      <p class="hint">{t("cal-tpl-hint")}</p>
      <Show when={dayTemplates().length}>
        <ul class="cal-tpl-list">
          <For each={dayTemplates()}>
            {(d, i) => (
              <li class="cal-tpl-row">
                <label class="field"><span>{t("cal-tpl-template")}</span>
                  <select class="select" value={d.template} onChange={(e) => update(i(), { template: e.currentTarget.value })}>
                    <Show when={!templateList().includes(d.template)}><option value={d.template}>{noteTitle(d.template)} ({t("cal-tpl-missing")})</option></Show>
                    <For each={templateList()}>{(p) => <option value={p}>{noteTitle(p)}</option>}</For>
                  </select>
                </label>
                <label class="field"><span>{t("cal-tpl-folder")}</span>
                  <select class="select" value={d.folder} onChange={(e) => update(i(), { folder: e.currentTarget.value })}>
                    <option value="">{t("cal-tpl-folder-own")}</option>
                    <Show when={d.folder && !tree.folders.includes(d.folder)}><option value={d.folder}>{shortPath(d.folder)}</option></Show>
                    <For each={folders()}>{(f) => <option value={f}>{shortPath(f)}</option>}</For>
                  </select>
                </label>
                <label class="field"><span>{t("cal-tpl-name")}</span>
                  <input class="input" dir="auto" placeholder={t("cal-tpl-name-placeholder")} value={d.name} onChange={(e) => update(i(), { name: e.currentTarget.value.trim() })} />
                </label>
                <button class="icon-btn sm cal-tpl-remove" title={t("tpl-remove")} aria-label={`${t("tpl-remove")}: ${noteTitle(d.template)}`} onClick={() => remove(i())}><X /></button>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={templateList().length} fallback={<p class="hint">{t("tpl-none-yet")}</p>}>
        <div><button class="btn sm" onClick={add}><Plus />{t("cal-tpl-add")}</button></div>
      </Show>
    </div>
  );
}
