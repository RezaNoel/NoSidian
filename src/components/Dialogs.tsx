// Prompt and confirm dialogs driven by askText()/askConfirm() in state/ui.
import { For, Show, createSignal, createUniqueId } from "solid-js";
import { t } from "../i18n";
import { closeDialog, dialog } from "../state/ui";
import { Modal } from "./Modal";

export function Dialogs() {
  return (
    <Show when={dialog()} keyed>
      {(d) => {
        const fieldId = createUniqueId();
        const [value, setValue] = createSignal(d.value ?? "");
        const submit = (e: Event) => {
          e.preventDefault();
          closeDialog(d.kind === "prompt" ? value() : true);
        };
        return (
          <Modal title={d.title} onClose={() => closeDialog(null)} class={`modal-sm ${d.presentation?.class ?? ""}`}>
            <form onSubmit={submit} class="dialog-form">
              <Show when={d.body}><p class="dialog-body" dir="auto">{d.body}</p></Show>
              <Show when={d.items?.length}>
                <ul class="dialog-items" dir="auto"><For each={d.items}>{(it) => <li>{it}</li>}</For></ul>
              </Show>
              <Show when={d.kind === "confirm" && d.check}>
                {(c) => (
                  <label class="check dialog-check">
                    <input type="checkbox" checked={c().value} onChange={(e) => { c().value = e.currentTarget.checked; }} />
                    <span dir="auto">{c().label}</span>
                  </label>
                )}
              </Show>
              <Show when={d.kind === "prompt"}>
                <Show when={d.presentation}>{(opts) => <label for={fieldId} class="dialog-prompt-label">{opts().label}</label>}</Show>
                <input
                  id={fieldId}
                  class="input"
                  type={d.presentation?.secret ? "password" : "text"}
                  value={value()}
                  onInput={(e) => setValue(e.currentTarget.value)}
                  aria-label={d.presentation?.label ?? d.title}
                  dir="auto"
                  data-autofocus
                  ref={(el) => queueMicrotask(() => el.select())}
                />
              </Show>
              <div class="dialog-actions">
                <button type="button" class="btn" onClick={() => closeDialog(null)} data-autofocus={d.kind === "confirm" && d.danger ? true : undefined}>{t("action-cancel")}</button>
                <Show when={d.other}><button type="button" class="btn" onClick={() => closeDialog("other")}>{d.other}</button></Show>
                <button
                  type="submit"
                  class={`btn ${d.danger ? "danger" : "primary"}`}
                  disabled={d.kind === "prompt" && !value().trim()}
                  data-autofocus={d.kind === "confirm" && !d.danger ? true : undefined}
                >
                  {d.confirmLabel}
                </button>
              </div>
            </form>
          </Modal>
        );
      }}
    </Show>
  );
}
