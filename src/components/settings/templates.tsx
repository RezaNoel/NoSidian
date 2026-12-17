// Settings › Templates: the templates folder, every template with what it is
// for (folders, output folder, file name, shortcut), folder default templates
// and a short guide to what a template can hold.
import { For, Show, createSignal, onCleanup } from "solid-js";
import { FilePlus, Folder, FolderPlus, Pencil, Plus, SlidersHorizontal, Trash2, X } from "lucide-solid";
import { t } from "../../i18n";
import { noteTitle } from "../../lib/markdown";
import { comboOf, conflictFor, commandLabel, formatCombo, setRecording } from "../../state/commands";
import { pref, setPref } from "../../state/prefs";
import { askConfirm, askText, setOverlay } from "../../state/ui";
import { createFolder, openNote, trashEntry, tree } from "../../state/vault";
import {
  createTemplate, newFromTemplate, ruleFor, setFolderTemplate, setRule, setTemplateKey, templateCommandId, templateKey, templateList, templatesFolder,
} from "../../state/templates";
import { openMenu } from "../ContextMenu";

const sortedFolders = () => [...tree.folders].sort((a, b) => a.localeCompare(b));

export function TemplatesFolderSetting() {
  const folder = () => templatesFolder();
  const missing = () => !!folder() && !tree.folders.includes(folder());
  return (
    <div class="stack">
      <div class="set-row">
        <label class="set-label" for="tpl-folder"><span>{t("tpl-folder")}</span><small>{t("tpl-folder-hint")}</small></label>
        <div class="set-control row">
          <select id="tpl-folder" class="select" value={folder()} onChange={(e) => setPref("templatesFolder", e.currentTarget.value)}>
            <option value="">{t("tpl-folder-none")}</option>
            <Show when={missing()}><option value={folder()}>{folder()}</option></Show>
            <For each={sortedFolders()}>{(f) => <option value={f}>{f}</option>}</For>
          </select>
          <Show when={missing() || !folder()}>
            <button class="btn sm" onClick={() => { const f = folder() || "Templates"; void createFolder(f).then(() => setPref("templatesFolder", f)); }}><FolderPlus />{t("tpl-folder-make")}</button>
          </Show>
        </div>
      </div>
    </div>
  );
}

/** Click, then press keys: the shortcut that makes a note from this template. */
function KeyRecorder(props: { path: string }) {
  const [rec, setRec] = createSignal(false);
  const [problem, setProblem] = createSignal("");
  const stop = () => { setRec(false); setRecording(false); };
  onCleanup(() => setRecording(false));
  const id = () => templateCommandId(props.path);
  const onKey = (ev: KeyboardEvent) => {
    if (!rec()) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.key === "Escape") return stop();
    if (ev.key === "Backspace" || ev.key === "Delete") { setTemplateKey(props.path, ""); setProblem(""); return stop(); }
    const combo = comboOf(ev);
    if (!combo) return;
    const other = conflictFor(combo, id());
    if (other) { setProblem(t("hotkeys-conflict", { name: commandLabel(other) })); return; }
    setTemplateKey(props.path, combo);
    setProblem("");
    stop();
  };
  return (
    <div class="set-row">
      <span class="set-label"><span>{t("tpl-shortcut")}</span><small>{t("tpl-shortcut-hint")}</small></span>
      <div class="set-control row">
        <button class="kbd-btn" classList={{ recording: rec() }} aria-label={`${t("tpl-shortcut")}: ${rec() ? t("hotkeys-record") : formatCombo(templateKey(props.path)) || t("hotkey-none")}`}
          onClick={() => { setRec(true); setRecording(true); setProblem(""); }} onKeyDown={onKey} onBlur={() => rec() && stop()}>
          {rec() ? t("hotkeys-record") : formatCombo(templateKey(props.path)) || t("hotkey-none")}
        </button>
        <Show when={templateKey(props.path)}>
          <button class="icon-btn sm" title={t("tpl-shortcut-clear")} aria-label={t("tpl-shortcut-clear")} onClick={() => setTemplateKey(props.path, "")}><X /></button>
        </Show>
      </div>
      <Show when={problem()}><p class="field-error" role="alert">{problem()}</p></Show>
    </div>
  );
}

function TemplateOptions(props: { path: string }) {
  const rule = () => ruleFor(props.path);
  const addFolder = (e: MouseEvent) => {
    const taken = new Set(rule().folders);
    openMenu(e, sortedFolders().filter((f) => !taken.has(f)).map((f) => ({
      label: f, icon: <Folder />, run: () => setRule(props.path, { folders: [...rule().folders, f] }),
    })), { search: true, compact: true });
  };
  return (
    <div class="tpl-options stack">
      <div class="set-row">
        <span class="set-label"><span>{t("tpl-for-folders")}</span><small>{t("tpl-for-folders-hint")}</small></span>
        <div class="set-control tpl-folders">
          <For each={rule().folders}>
            {(f) => (
              <span class="chip">
                <Folder aria-hidden="true" /><span dir="auto">{f}</span>
                <button class="chip-x" title={t("tpl-remove")} aria-label={`${t("tpl-remove")}: ${f}`} onClick={() => setRule(props.path, { folders: rule().folders.filter((x) => x !== f) })}><X /></button>
              </span>
            )}
          </For>
          <button class="btn sm" onClick={addFolder}><Plus />{t("tpl-add-folder")}</button>
        </div>
      </div>
      <div class="set-row">
        <label class="set-label" for={`tpl-target-${props.path}`}><span>{t("tpl-target")}</span><small>{t("tpl-target-hint")}</small></label>
        <div class="set-control">
          <select id={`tpl-target-${props.path}`} class="select" value={rule().target} onChange={(e) => setRule(props.path, { target: e.currentTarget.value })}>
            <option value="">{t("tpl-target-default")}</option>
            <Show when={rule().target && !tree.folders.includes(rule().target)}><option value={rule().target}>{rule().target}</option></Show>
            <For each={sortedFolders()}>{(f) => <option value={f}>{f}</option>}</For>
          </select>
        </div>
      </div>
      <div class="set-row">
        <label class="set-label" for={`tpl-name-${props.path}`}><span>{t("tpl-name-pattern")}</span><small>{t("tpl-name-pattern-hint")}</small></label>
        <div class="set-control">
          <input id={`tpl-name-${props.path}`} class="input" dir="auto" placeholder="{{date}} {{? Subject}}" value={rule().name} onChange={(e) => setRule(props.path, { name: e.currentTarget.value.trim() })} />
        </div>
      </div>
      <KeyRecorder path={props.path} />
    </div>
  );
}

export function TemplateManager() {
  const [open, setOpen] = createSignal<string | null>(null);
  const newTemplate = async () => {
    const name = await askText(t("tpl-new"), t("tpl-new-name"), t("action-create"));
    if (name?.trim()) await createTemplate(name.trim());
  };
  const edit = (p: string) => { setOverlay("none"); openNote(p); };
  const remove = async (p: string) => {
    if (await askConfirm(t("confirm-delete-title"), t("confirm-delete-body", { name: noteTitle(p) }), t("action-delete"))) await trashEntry(p);
  };
  return (
    <div class="stack tpl-manager">
      <div class="set-block-head">
        <span>{t("tpl-list")}</span>
        <button class="btn sm primary" onClick={() => void newTemplate()}><Plus />{t("tpl-new")}</button>
      </div>
      <Show when={templateList().length} fallback={<p class="empty snippet-empty">{templatesFolder() ? t("tpl-empty", { folder: templatesFolder() }) : t("tpl-empty-no-folder")}</p>}>
        <ul class="snippet-list tpl-list">
          <For each={templateList()}>
            {(p) => {
              const rule = () => ruleFor(p);
              const summary = () => [
                rule().folders.length ? rule().folders.join(", ") : "",
                templateKey(p) ? formatCombo(templateKey(p)) : "",
              ].filter(Boolean).join(" · ");
              return (
                <li class="tpl-item">
                  <div class="snippet-item">
                    <span class="snippet-name" dir="auto" title={p}>
                      {noteTitle(p)}
                      <Show when={summary()}><small class="muted tpl-summary" dir="auto">{summary()}</small></Show>
                    </span>
                    <button class="icon-btn sm" title={t("tpl-use")} aria-label={`${t("tpl-use")}: ${noteTitle(p)}`} onClick={() => { setOverlay("none"); void newFromTemplate(p); }}><FilePlus /></button>
                    <button class="icon-btn sm" title={t("tpl-edit")} aria-label={`${t("tpl-edit")}: ${noteTitle(p)}`} onClick={() => edit(p)}><Pencil /></button>
                    <button class="icon-btn sm" title={t("tpl-options")} aria-label={`${t("tpl-options")}: ${noteTitle(p)}`} aria-expanded={open() === p} onClick={() => setOpen(open() === p ? null : p)}><SlidersHorizontal /></button>
                    <button class="icon-btn sm" title={t("action-delete")} aria-label={`${t("action-delete")}: ${noteTitle(p)}`} onClick={() => void remove(p)}><Trash2 /></button>
                  </div>
                  <Show when={open() === p}><TemplateOptions path={p} /></Show>
                </li>
              );
            }}
          </For>
        </ul>
      </Show>
    </div>
  );
}

export function FolderDefaults() {
  const rows = () => Object.entries(pref("folderTemplates")).sort(([a], [b]) => a.localeCompare(b));
  const choose = (e: MouseEvent, folder: string) =>
    openMenu(e, templateList().map((p) => ({ label: noteTitle(p), mark: pref("folderTemplates")[folder] === p, run: () => setFolderTemplate(folder, p) })), { search: true, compact: true });
  const add = (e: MouseEvent) => {
    const taken = new Set(Object.keys(pref("folderTemplates")));
    openMenu(e, sortedFolders().filter((f) => !taken.has(f)).map((f) => ({
      label: f, icon: <Folder />, run: () => queueMicrotask(() => choose(e, f)),
    })), { search: true, compact: true });
  };
  return (
    <div class="stack">
      <div class="set-block-head">
        <span>{t("tpl-folder-defaults")}</span>
        <button class="btn sm" disabled={!templateList().length} onClick={add}><Plus />{t("tpl-add-folder")}</button>
      </div>
      <p class="hint">{t("tpl-folder-defaults-hint")}</p>
      <Show when={rows().length}>
        <ul class="snippet-list">
          <For each={rows()}>
            {([folder, path]) => (
              <li class="snippet-item">
                <Folder aria-hidden="true" class="muted" />
                <span class="snippet-name" dir="auto">{folder || `/ ${t("files-root")}`}</span>
                <button class="btn sm" onClick={(e) => choose(e, folder)} dir="auto">{noteTitle(path)}</button>
                <button class="icon-btn sm" title={t("tpl-remove")} aria-label={`${t("tpl-remove")}: ${folder}`} onClick={() => setFolderTemplate(folder, "")}><X /></button>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </div>
  );
}

const SYNTAX: [string, Parameters<typeof t>[0]][] = [
  ["{{title}}", "tpl-syn-title"],
  ["{{date}}", "tpl-syn-date"],
  ["{{date:jYYYY/jMM/jDD}}", "tpl-syn-date-format"],
  ["{{time}}", "tpl-syn-time"],
  ["{{folder}}", "tpl-syn-folder"],
  ["{{? Meeting subject}}", "tpl-syn-ask"],
  ["{{? Meeting date | date}}", "tpl-syn-ask-kind"],
  ["{{? Status | choice: Open, Done}}", "tpl-syn-ask-choice"],
  ["{{? Place | text | Office}}", "tpl-syn-ask-default"],
];

export function TemplateSyntax() {
  return (
    <div class="stack">
      <div class="set-block-head"><span>{t("tpl-syntax")}</span></div>
      <dl class="tpl-syntax">
        <For each={SYNTAX}>{([code, key]) => <div><dt><code dir="ltr">{code}</code></dt><dd>{t(key as "tpl-syn-title")}</dd></div>}</For>
      </dl>
    </div>
  );
}
