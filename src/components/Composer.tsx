// Note composer dialogs: pick the note that text goes to (Enter adds at the
// end, Shift+Enter at the start, Ctrl+Enter makes a new note), then confirm a
// merge, since it moves a note to the trash.
import { For, Show, createMemo, createSignal, createUniqueId } from "solid-js";
import { FilePlus, FileText, Scissors } from "lucide-solid";
import { t } from "../i18n";
import { rank } from "../lib/fuzzy";
import { folderOf, noteTitle } from "../lib/markdown";
import { noteAliases } from "../state/aliases";
import { nameFor } from "../lib/compose";
import { askExtract, askExtractHeading, canCompose, composerAsk, extractText, mergeIntoNew, mergeNote, setComposerAsk, type ComposerAsk, type Place } from "../state/noteComposer";
import { markdownPaths } from "../state/vault";
import { profile } from "../state/workspace";
import { addEditorMenu } from "./ContextMenu";
import { selectedText } from "./Editor";
import { Modal } from "./Modal";

/** "Extract..." in the note editor's right-click menu. */
export function installComposerMenu(): void {
  addEditorMenu(() => (canCompose() ? [
    selectedText()?.text.trim()
      ? { label: t("composer-extract"), icon: <Scissors />, sep: true, run: askExtract }
      : { label: t("composer-extract-heading"), icon: <Scissors />, sep: true, run: askExtractHeading },
  ] : []));
}

interface Target { path: string; label: string; detail: string }

function Picker(props: { ask: ComposerAsk; onMerge: (to: string, at: Place) => void }) {
  const merge = props.ask.kind === "merge";
  const [q, setQ] = createSignal("");
  const [sel, setSel] = createSignal(0);
  const listId = createUniqueId();
  const title = () => (merge ? t("composer-merge-pick", { name: noteTitle(props.ask.from) }) : t("composer-extract"));
  const close = () => setComposerAsk(null);
  const targets = createMemo((): Target[] => {
    const notes = markdownPaths().filter((p) => p !== props.ask.from);
    const recent = new Map(profile.recent.map((r, i) => [r.path, i]));
    if (!q().trim()) notes.sort((a, b) => (recent.get(a) ?? 1e9) - (recent.get(b) ?? 1e9) || noteTitle(a).localeCompare(noteTitle(b)));
    const names: Target[] = notes.map((path) => ({ path, label: noteTitle(path), detail: folderOf(path) }));
    if (q().trim()) {
      const here = new Set(notes);
      for (const n of noteAliases()) if (here.has(n.path)) for (const a of n.aliases) names.push({ path: n.path, label: a, detail: noteTitle(n.path) });
    }
    const seen = new Set<string>();
    return rank(names, q(), (n) => n.label, 100).map((r) => r.item).filter((n) => !seen.has(n.path) && !!seen.add(n.path)).slice(0, 50);
  });
  /** Extracting can make the note it goes to; with nothing typed its first words name it. */
  const newName = () => (merge ? "" : q().trim() || nameFor((props.ask as { text: string }).text));
  const rows = createMemo(() => targets().length + (newName() && !targets().some((x) => x.label.toLocaleLowerCase() === newName().toLocaleLowerCase()) ? 1 : 0));
  const make = () => { const n = newName(); close(); if (props.ask.kind === "extract") void extractText(props.ask, { name: n }); };
  const pick = (i: number, at: Place) => {
    const to = targets()[i];
    if (!to) { if (i < rows()) make(); return; }
    if (props.ask.kind === "merge") props.onMerge(to.path, at);
    else { close(); void extractText(props.ask, { path: to.path, at }); }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!rows()) return;
      setSel((s) => (s + (e.key === "ArrowDown" ? 1 : -1) + rows()) % rows());
      document.getElementById(`${listId}-${sel()}`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      if ((e.ctrlKey || e.metaKey) && !merge) make(); else pick(sel(), e.shiftKey ? "start" : "end");
    }
  };
  return (
    <Modal title={title()} hideTitle onClose={close} class="palette">
      <input class="input palette-input" role="combobox" aria-expanded="true" aria-controls={listId} aria-activedescendant={rows() ? `${listId}-${sel()}` : undefined} aria-autocomplete="list"
        aria-label={title()} placeholder={title()} value={q()} dir="auto" autofocus onInput={(e) => { setQ(e.currentTarget.value); setSel(0); }} onKeyDown={onKey} />
      <ul id={listId} class="palette-list" role="listbox" aria-label={title()}>
        <Show when={rows()} fallback={<li class="empty sm" role="presentation">{t("no-results")}</li>}>
          <For each={targets()}>
            {(r, i) => (
              <li id={`${listId}-${i()}`} role="option" aria-selected={sel() === i()} class="palette-row" classList={{ selected: sel() === i() }} onMouseMove={() => setSel(i())} onClick={(e) => pick(i(), e.shiftKey ? "start" : "end")}>
                <span class="palette-icon" aria-hidden="true"><FileText /></span>
                <span class="palette-text"><span class="palette-label" dir="auto">{r.label}</span><Show when={r.detail}><span class="palette-detail" dir="auto">{r.detail}</span></Show></span>
              </li>
            )}
          </For>
          <Show when={rows() > targets().length}>
            <li id={`${listId}-${targets().length}`} role="option" aria-selected={sel() === targets().length} class="palette-row" classList={{ selected: sel() === targets().length }} onMouseMove={() => setSel(targets().length)} onClick={make}>
              <span class="palette-icon" aria-hidden="true"><FilePlus /></span>
              <span class="palette-text"><span class="palette-label" dir="auto">{t("switcher-create", { name: newName() })}</span></span>
            </li>
          </Show>
        </Show>
      </ul>
      <p class="palette-hint">{t(merge ? "composer-hint-merge" : "composer-hint-extract")}</p>
    </Modal>
  );
}

export function ComposerDialog() {
  return (
    <Show when={composerAsk()} keyed>
      {(ask) => {
        const [to, setTo] = createSignal<{ path: string; at: Place } | null>(null);
        const close = () => setComposerAsk(null);
        return (
          <Show when={to()} fallback={<Picker ask={ask} onMerge={(path, at) => setTo({ path, at })} />}>
            {(target) => (
              <Modal title={t("composer-merge-title")} onClose={close} class="modal-sm">
                <p class="dialog-body" dir="auto">{t("composer-merge-body", { title: noteTitle(ask.from), name: noteTitle(target().path) })}</p>
                <div class="dialog-actions">
                  <button class="btn" onClick={close}>{t("action-cancel")}</button>
                  <button class="btn" onClick={() => { const x = target(); close(); void mergeIntoNew(ask.from, x.path, x.at); }}>{t("composer-into-new")}</button>
                  <button class="btn primary" autofocus onClick={() => { const x = target(); close(); void mergeNote(ask.from, x.path, x.at); }}>{t("composer-merge-do")}</button>
                </div>
              </Modal>
            )}
          </Show>
        );
      }}
    </Show>
  );
}
