// Settings › Files and vault: each vault keeps its own settings and theme, and
// settings from another vault can be copied into the open one.
import { For, Show, createSignal } from "solid-js";
import { Copy } from "lucide-solid";
import { t, type MessageKey } from "../../i18n";
import { Toggle } from "../controls";
import { toast } from "../../state/ui";
import { SETTINGS_PARTS, copyVaultSettings, otherVaultSettings, perVaultSettings, setPerVaultSettings, type SettingsPart } from "../../state/vaultSettings";

export function VaultSettingsPanel() {
  const others = () => otherVaultSettings();
  const [from, setFrom] = createSignal("");
  const [parts, setParts] = createSignal<SettingsPart[]>([...SETTINGS_PARTS]);
  const source = () => (others().some((o) => o.path === from()) ? from() : others()[0]?.path ?? "");
  const toggle = (p: SettingsPart, on: boolean) => setParts((cur) => (on ? [...cur.filter((x) => x !== p), p] : cur.filter((x) => x !== p)));
  const copy = () => {
    const src = others().find((o) => o.path === source());
    if (src && copyVaultSettings(src.path, parts())) toast(t("vset-copied", { name: src.name }));
  };
  return (
    <div class="stack">
      <Toggle label={t("vset-per-vault")} hint={t("vset-per-vault-hint")} checked={perVaultSettings()} onChange={setPerVaultSettings} />
      <Show when={perVaultSettings()}>
        <h3 class="set-sub">{t("vset-copy-title")}</h3>
        <Show when={others().length} fallback={<p class="hint">{t("vset-none")}</p>}>
          <label class="field"><span>{t("vset-from")}</span>
            <select class="select" value={source()} onChange={(e) => setFrom(e.currentTarget.value)}>
              <For each={others()}>{(o) => <option value={o.path}>{o.name}</option>}</For>
            </select>
          </label>
          <For each={SETTINGS_PARTS}>
            {(p) => <Toggle label={t(`vset-part-${p}` as MessageKey)} hint={t(`vset-part-${p}-hint` as MessageKey)} checked={parts().includes(p)} onChange={(v) => toggle(p, v)} />}
          </For>
          <div class="set-row">
            <span class="set-label"><small>{t("vset-copy-hint")}</small></span>
            <button class="btn sm primary" disabled={!parts().length || !source()} onClick={copy}><Copy />{t("vset-copy")}</button>
          </div>
        </Show>
      </Show>
    </div>
  );
}
