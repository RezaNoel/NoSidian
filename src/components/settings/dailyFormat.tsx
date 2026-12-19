// Settings › Calendar › Daily note name: ready-made formats, or your own
// pattern built by clicking its parts (each part shows today's value), with a
// live preview of the next few days and checks for patterns that would give
// two days the same name.
import { For, Show, createMemo, createSignal } from "solid-js";
import { CalendarDays, TriangleAlert } from "lucide-solid";
import { t } from "../../i18n";
import { DAILY_FORMATS, dailyNamesRepeat } from "../../lib/dates";
import { dailyName, dailyNameContext } from "../../state/daily";
import { personal } from "../../state/personal";
import { pref, setPref } from "../../state/prefs";
import { Toggle } from "../controls";

/** The parts offered under the pattern field, in groups. */
const PARTS: { group: "daily-part-date" | "daily-part-persian" | "daily-part-week" | "daily-part-life" | "daily-part-text"; items: string[] }[] = [
  { group: "daily-part-date", items: ["YYYY", "YY", "MM", "M", "MMMM", "MMM", "DD", "D", "dddd", "ddd"] },
  { group: "daily-part-persian", items: ["jYYYY", "jYY", "jMM", "jM", "jMMMM", "jDD", "jD", "jDDDD", "jWW"] },
  { group: "daily-part-week", items: ["GGGG", "WW", "W", "Q", "DDDD"] },
  { group: "daily-part-life", items: ["LIFE", "AGE"] },
  { group: "daily-part-text", items: ["-", "_", " ", ".", ",", "/", "[Day]", "[(]", "[)]"] },
];

export function DailyFormatSetting() {
  const preset = () => ((DAILY_FORMATS as readonly string[]).includes(pref("dailyFormat")) ? pref("dailyFormat") : "custom");
  const [custom, setCustom] = createSignal(preset() === "custom");
  let field!: HTMLInputElement;
  const today = () => new Date();
  const example = (f: string) => `${dailyName(today(), f)}.md`;
  /** Today's value of one part, for its button. */
  const partValue = (p: string) => {
    if (p === " ") return "␣";
    if (p === "/") return pref("dailyFolders") ? "/" : "-";
    if ((p === "LIFE" || p === "AGE") && !personal.state.birthday) return "—";
    return dailyName(today(), p).trim() || "…";
  };
  const insert = (part: string) => {
    const v = pref("dailyFormat");
    const start = field?.selectionStart ?? v.length, end = field?.selectionEnd ?? v.length;
    const next = v.slice(0, start) + part + v.slice(end);
    setPref("dailyFormat", next);
    queueMicrotask(() => { field.value = next; field.focus(); field.setSelectionRange(start + part.length, start + part.length); });
  };
  const days = createMemo(() => {
    pref("dailyFormat"); pref("dailyFolders"); pref("dailyPersianDigits");
    const d = today();
    return [0, 1, 2].map((i) => dailyName(new Date(d.getFullYear(), d.getMonth(), d.getDate() + i)));
  });
  const repeats = createMemo(() => dailyNamesRepeat(pref("dailyFormat"), dailyNameContext(), pref("dailyFolders")));
  const pattern = () => pref("dailyFormat").replace(/\[[^\]]*\]/g, "");
  const weekYear = () => /W/.test(pattern()) && /YYYY/.test(pattern()) && !/jW/.test(pattern()) && !/GGGG/.test(pattern());
  const needBirthday = () => /LIFE|AGE/.test(pattern()) && !personal.state.birthday;

  return (
    <div class="stack daily-format">
      <div class="set-row">
        <label class="set-label" for="daily-format"><span>{t("daily-format")}</span></label>
        <div class="set-control">
          <select id="daily-format" class="select" value={custom() ? "custom" : preset()} onChange={(ev) => {
            const v = ev.currentTarget.value;
            if (v === "custom") setCustom(true); else { setCustom(false); setPref("dailyFormat", v); }
          }}>
            <For each={DAILY_FORMATS as readonly string[]}>{(f) => <option value={f}>{example(f)}</option>}</For>
            <option value="custom">{t("daily-format-custom")}</option>
          </select>
        </div>
      </div>

      <Show when={custom()}>
        <div class="daily-builder">
          <label class="set-label" for="daily-pattern"><span>{t("daily-format-pattern")}</span><small>{t("daily-format-literal")}</small></label>
          <input ref={field} id="daily-pattern" class="input daily-pattern" dir="ltr" spellcheck={false} value={pref("dailyFormat")} placeholder="YYYY-MM-DD"
            onInput={(ev) => setPref("dailyFormat", ev.currentTarget.value)} />
          <div class="daily-parts">
            <For each={PARTS}>
              {(g) => (
                <div class="daily-part-group" role="group" aria-label={t(g.group)}>
                  <span class="daily-part-title">{t(g.group)}</span>
                  <div class="daily-part-list">
                    <For each={g.items}>
                      {(p) => (
                        <button type="button" class="daily-part" title={`${p.trim() ? p : "␣"} → ${partValue(p)}`} onClick={() => insert(p)}>
                          <code dir="ltr">{p === " " ? "␣" : p}</code>
                          <Show when={!/^[-_.,/ ]$/.test(p) && !p.startsWith("[")}><span class="daily-part-value" dir="auto">{partValue(p)}</span></Show>
                        </button>
                      )}
                    </For>
                  </div>
                </div>
              )}
            </For>
          </div>
        </div>
      </Show>

      <div class="daily-preview" aria-live="polite">
        <span class="daily-preview-title"><CalendarDays aria-hidden="true" />{t("daily-format-preview")}</span>
        <For each={days()}>{(n) => <code class="daily-preview-name" dir="ltr" title={`${n}.md`}>{n}.md</code>}</For>
      </div>
      <Show when={repeats()}><p class="field-warn" role="alert"><TriangleAlert aria-hidden="true" />{t("daily-format-repeats")}</p></Show>
      <Show when={weekYear()}><p class="field-warn"><TriangleAlert aria-hidden="true" />{t("daily-format-week-year")}</p></Show>
      <Show when={needBirthday()}><p class="field-warn"><TriangleAlert aria-hidden="true" />{t("daily-format-need-birthday")}</p></Show>

      <Toggle label={t("daily-folders")} hint={t("daily-folders-hint")} checked={pref("dailyFolders")} onChange={(v) => setPref("dailyFolders", v)} />
      <Toggle label={t("daily-persian-digits")} hint={t("daily-persian-digits-hint")} checked={pref("dailyPersianDigits")} onChange={(v) => setPref("dailyPersianDigits", v)} />
    </div>
  );
}
