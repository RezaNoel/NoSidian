// Settings for flashcards from selected text: the floating button and the
// optional translation service that fills the back of the card.
import { For, Show } from "solid-js";
import { t, type MessageKey } from "../../i18n";
import { LANGUAGES } from "../../i18n/languages";
import { pref, setPref } from "../../state/prefs";
import { needsKey, TRANSLATE_PROVIDERS, type TranslateProvider } from "../../core/translate";
import { PrefToggle } from "./advanced";

export function SelectionCardSettings() {
  const provider = () => pref("translateProvider") as TranslateProvider;
  return (
    <div class="stack">
      <h3 class="set-sub">{t("selcard-settings")}</h3>
      <PrefToggle k="selectionCardButton" label={t("selcard-button")} hint={t("selcard-button-hint")} />
      <label class="field"><span>{t("selcard-provider")}</span>
        <select class="select" value={provider()} onChange={(e) => setPref("translateProvider", e.currentTarget.value)}>
          <For each={TRANSLATE_PROVIDERS}>{(p) => <option value={p}>{t(`selcard-provider-${p}` as MessageKey)}</option>}</For>
        </select>
      </label>
      <Show when={provider() !== "off"}>
        <p class="hint">{t(`selcard-provider-${provider()}-hint` as MessageKey)}</p>
        <Show when={needsKey(provider())}>
          <label class="field"><span>{t("selcard-key")}</span>
            <input class="input" type="password" dir="ltr" autocomplete="off" spellcheck={false} value={pref("translateKey")} onChange={(e) => setPref("translateKey", e.currentTarget.value.trim())} />
          </label>
        </Show>
        <label class="field"><span>{t("selcard-target")}</span>
          <select class="select" value={pref("translateTarget")} onChange={(e) => setPref("translateTarget", e.currentTarget.value)}>
            <option value="">{t("selcard-target-app")}</option>
            <For each={LANGUAGES}>{(l) => <option value={l.code}>{l.name}</option>}</For>
          </select>
        </label>
        <PrefToggle k="translateAuto" label={t("selcard-auto")} />
      </Show>
    </div>
  );
}
