// The questions a template asks before its note is made: the file name (when
// the template has no name pattern) and each {{? question}} in it.
import { For, Match, Show, Switch, createUniqueId } from "solid-js";
import { createStore } from "solid-js/store";
import { t } from "../i18n";
import { noteTitle } from "../lib/markdown";
import { closeTemplateAsk, templateAsk, type TemplateAsk } from "../state/templates";
import { DatePicker } from "./DatePicker";
import { Modal } from "./Modal";
import { ListValue } from "./Properties";

function AskForm(props: { req: TemplateAsk }) {
  const uid = createUniqueId();
  const [answers, setAnswers] = createStore<Record<string, string>>(Object.fromEntries(props.req.fields.map((f) => [f.question, f.initial])));
  // Empty means the placeholder ("Untitled", or a calendar note's template name and date); no pre-selected text, so the add-to-flashcards button stays away.
  const [name, setName] = createStore({ v: "" });
  // List and tags properties, picked from their options.
  const [picked, setPicked] = createStore<Record<string, string[]>>(Object.fromEntries(props.req.props.map((p) => [p.key, [...p.initial]])));
  const submit = (e: Event) => {
    e.preventDefault();
    closeTemplateAsk({ name: name.v.trim() || props.req.name, answers: { ...answers }, props: Object.fromEntries(props.req.props.map((p) => [p.key, [...picked[p.key]]])) });
  };
  const where = () => props.req.folder || `/ ${t("files-root")}`;
  return (
    <Modal title={props.req.insert ? noteTitle(props.req.template) : t("tpl-ask-title", { name: noteTitle(props.req.template) })} onClose={() => closeTemplateAsk(null)} class="modal-sm tpl-ask">
      <form class="dialog-form" onSubmit={submit}>
        <Show when={!props.req.insert}><p class="muted sm" dir="auto">{t("tpl-ask-where", { folder: where() })}</p></Show>
        <Show when={props.req.askName}>
          <label class="tpl-field" for={`${uid}-name`}>
            <span>{t("prompt-note-name")}</span>
            <input id={`${uid}-name`} class="input" dir="auto" value={name.v} placeholder={props.req.name} onInput={(e) => setName("v", e.currentTarget.value)} data-autofocus />
          </label>
        </Show>
        <For each={props.req.fields}>
          {(f, i) => {
            const id = `${uid}-${i()}`;
            const first = () => !props.req.askName && i() === 0;
            return (
              <div class="tpl-field">
                <label for={id} dir="auto">{f.question}</label>
                <Switch fallback={
                  <input id={id} class="input" dir="auto" value={answers[f.question]} onInput={(e) => setAnswers(f.question, e.currentTarget.value)} data-autofocus={first() || undefined} />
                }>
                  <Match when={f.kind === "long"}>
                    <textarea id={id} class="input" dir="auto" rows={3} value={answers[f.question]} onInput={(e) => setAnswers(f.question, e.currentTarget.value)} data-autofocus={first() || undefined} />
                  </Match>
                  <Match when={f.kind === "number"}>
                    <input id={id} class="input" type="number" inputMode="decimal" dir="ltr" value={answers[f.question]} onInput={(e) => setAnswers(f.question, e.currentTarget.value)} data-autofocus={first() || undefined} />
                  </Match>
                  <Match when={f.kind === "date"}>
                    <DatePicker id={id} value={answers[f.question]} clearable onChange={(v) => setAnswers(f.question, v)} />
                  </Match>
                  <Match when={f.kind === "time"}>
                    <input id={id} class="input" type="time" dir="ltr" value={answers[f.question]} onInput={(e) => setAnswers(f.question, e.currentTarget.value)} data-autofocus={first() || undefined} />
                  </Match>
                  <Match when={f.kind === "check"}>
                    <label class="toggle tpl-check">
                      <span class="toggle-text"><span>{answers[f.question] === "true" ? t("tpl-yes") : t("tpl-no")}</span></span>
                      <input id={id} type="checkbox" role="switch" checked={answers[f.question] === "true"} onChange={(e) => setAnswers(f.question, e.currentTarget.checked ? "true" : "false")} />
                    </label>
                  </Match>
                  <Match when={f.kind === "choice"}>
                    <select id={id} class="select" value={answers[f.question]} onChange={(e) => setAnswers(f.question, e.currentTarget.value)}>
                      <For each={f.options}>{(o) => <option value={o}>{o}</option>}</For>
                    </select>
                  </Match>
                </Switch>
              </div>
            );
          }}
        </For>
        <For each={props.req.props}>
          {(p) => (
            <div class="tpl-field tpl-prop">
              <span dir="auto">{p.tags && !p.inTemplate ? t("tpl-ask-tags") : p.key}</span>
              <ListValue name={p.key} tags={p.tags} values={picked[p.key]} label={p.tags && !p.inTemplate ? t("tpl-ask-tags") : p.key} onChange={(v) => setPicked(p.key, v)} />
            </div>
          )}
        </For>
        <div class="dialog-actions">
          <button type="button" class="btn" onClick={() => closeTemplateAsk(null)}>{t("action-cancel")}</button>
          <button type="submit" class="btn primary">{t(props.req.insert ? "menu-insert" : "action-create")}</button>
        </div>
      </form>
    </Modal>
  );
}

export function TemplateDialog() {
  return <Show when={templateAsk()} keyed>{(req) => <AskForm req={req} />}</Show>;
}
