// How a note goes on paper or into a PDF.
import { For, Show, createSignal } from "solid-js";
import { t } from "../i18n";
import { noteTitle } from "../lib/markdown";
import { PAPER, printNote } from "../state/export";
import { pref, setPref, type Prefs } from "../state/prefs";
import { Field, Toggle } from "./controls";
import { Modal } from "./Modal";

const [target, setTarget] = createSignal<string | null>(null);
export const openPrint = (path: string): void => { setTarget(path); };

const size = (id: string) => (/^A\d$/.test(id) ? id : t(`print-size-${id as "letter" | "legal" | "tabloid"}`));

export function PrintDialog() {
  const close = () => setTarget(null);
  const print = () => {
    const path = target()!;
    close();
    // The dialog gives the focus back first.
    requestAnimationFrame(() => void printNote(path));
  };
  return (
    <Show when={target()}>{(path) => (
      <Modal title={t("export-print")} onClose={close}>
        <div class="stack">
          <p class="muted" dir="auto">{noteTitle(path())}</p>
          <Field label={t("print-size")}>{(id) => (
            <select id={id} class="select" value={pref("printSize")} onChange={(e) => setPref("printSize", e.currentTarget.value)}>
              <For each={Object.keys(PAPER)}>{(p) => <option value={p}>{size(p)}</option>}</For>
            </select>
          )}</Field>
          <Field label={t("print-margin")}>{(id) => (
            <select id={id} class="select" value={pref("printMargin")} onChange={(e) => setPref("printMargin", e.currentTarget.value as Prefs["printMargin"])}>
              <option value="default">{t("print-margin-default")}</option>
              <option value="minimal">{t("print-margin-minimal")}</option>
              <option value="none">{t("print-margin-none")}</option>
            </select>
          )}</Field>
          <Field label={t("print-scale")}>{(id) => <input id={id} class="input" type="number" min="10" max="100" step="5" value={pref("printScale")} onChange={(e) => { setPref("printScale", Math.min(100, Math.max(10, Number(e.currentTarget.value) || 100))); e.currentTarget.value = String(pref("printScale")); }} />}</Field>
          <Toggle label={t("print-landscape")} checked={pref("printLandscape")} onChange={(v) => setPref("printLandscape", v)} />
          <Toggle label={t("print-title")} checked={pref("printTitle")} onChange={(v) => setPref("printTitle", v)} />
          <p class="muted sm">{t("print-hint")}</p>
        </div>
        <div class="modal-actions">
          <button class="btn" onClick={close}>{t("action-cancel")}</button>
          <button class="btn primary" onClick={print}>{t("print-go")}</button>
        </div>
      </Modal>
    )}</Show>
  );
}
