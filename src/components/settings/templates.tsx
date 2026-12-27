// Settings › Templates: the templates folder, every template with what it is
// for (folders, output folder, file name, shortcut), folder default templates
// and a short guide to what a template can hold.
import { shortPath } from "../../lib/shortPath";
import { For, Show, createSignal, onCleanup } from "solid-js";
import { Dynamic } from "solid-js/web";
import { CalendarClock, Check, ChevronDown, Code, Copy, FilePlus, FileText, Folder, FolderPlus, MessageCircleQuestion, Pencil, Plus, SlidersHorizontal, StickyNote, Trash2, X } from "lucide-solid";
import { t } from "../../i18n";
import { noteTitle } from "../../lib/markdown";
import { fillTemplate, formatTime, writeDate } from "../../core/templates";
import { dailyName, dailyNameContext } from "../../state/daily";
import { vault } from "../../state/vault";
import { comboOf, conflictFor, commandLabel, formatCombo, setRecording } from "../../state/commands";
import { pref, setPref } from "../../state/prefs";
import { askConfirm, askText, setOverlay } from "../../state/ui";
import { createFolder, openNote, trashEntry, tree } from "../../state/vault";
import {
  createTemplate, newFromTemplate, ruleFor, setFolderTemplate, setRule, setTemplateKey, templateCommandId, templateKey, templateList, templatesFolder,
} from "../../state/templates";
import { openMenu, pathLabel } from "../ContextMenu";
import { Toggle } from "../controls";

const sortedFolders = () => [...tree.folders].sort((a, b) => a.localeCompare(b));

/** How dates and times are written where a template or command gives no format. */
export function DateTimeFormats() {
  const names = () => dailyNameContext();
  return (
    <div class="stack">
      <div class="set-row">
        <label class="set-label" for="date-format"><span>{t("pref-date-format")}</span><small dir="auto">{t("format-example", { text: writeDate(new Date(), pref("dateFormat"), names()) })}</small></label>
        <input id="date-format" class="input" dir="ltr" placeholder="YYYY-MM-DD" value={pref("dateFormat")} onInput={(e) => setPref("dateFormat", e.currentTarget.value.trim())} />
      </div>
      <div class="set-row">
        <label class="set-label" for="time-format"><span>{t("pref-time-format")}</span><small dir="auto">{t("format-example", { text: formatTime(new Date(), pref("timeFormat") || undefined) })}</small></label>
        <input id="time-format" class="input" dir="ltr" placeholder="HH:mm" value={pref("timeFormat")} onInput={(e) => setPref("timeFormat", e.currentTarget.value.trim())} />
      </div>
    </div>
  );
}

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
            <For each={sortedFolders()}>{(f) => <option value={f}>{shortPath(f)}</option>}</For>
          </select>
          <Show when={missing() || !folder()}>
            <button class="btn sm" onClick={() => { const f = folder() || "Templates"; void createFolder(f).then(() => setPref("templatesFolder", f)); }}><FolderPlus />{t("tpl-folder-make")}</button>
          </Show>
        </div>
      </div>
      <Toggle label={t("tpl-code")} hint={t("tpl-code-hint")} checked={pref("templaterCode")} onChange={(v) => setPref("templaterCode", v)} />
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
    <div class="tpl-opt">
      <span class="set-label"><span>{t("tpl-shortcut")}</span><small>{t("tpl-shortcut-hint")}</small></span>
      <div class="tpl-opt-control row">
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
      ...pathLabel(f), icon: <Folder />, run: () => setRule(props.path, { folders: [...rule().folders, f] }),
    })), { search: true, compact: true });
  };
  return (
    <div class="tpl-options">
      <div class="tpl-opt">
        <span class="set-label"><span>{t("tpl-for-folders")}</span><small>{t("tpl-for-folders-hint")}</small></span>
        <div class="tpl-opt-control tpl-folders">
          <For each={rule().folders}>
            {(f) => (
              <span class="chip" title={f}>
                <Folder aria-hidden="true" /><span dir="auto">{shortPath(f)}</span>
                <button class="chip-x" title={t("tpl-remove")} aria-label={`${t("tpl-remove")}: ${f}`} onClick={() => setRule(props.path, { folders: rule().folders.filter((x) => x !== f) })}><X /></button>
              </span>
            )}
          </For>
          <button class="btn sm" onClick={addFolder}><Plus />{t("tpl-add-folder")}</button>
        </div>
      </div>
      <div class="tpl-opt">
        <label class="set-label" for={`tpl-target-${props.path}`}><span>{t("tpl-target")}</span><small>{t("tpl-target-hint")}</small></label>
        <div class="tpl-opt-control">
          <select id={`tpl-target-${props.path}`} class="select" value={rule().target} onChange={(e) => setRule(props.path, { target: e.currentTarget.value })}>
            <option value="">{t("tpl-target-default")}</option>
            <Show when={rule().target && !tree.folders.includes(rule().target)}><option value={rule().target}>{shortPath(rule().target)}</option></Show>
            <For each={sortedFolders()}>{(f) => <option value={f}>{shortPath(f)}</option>}</For>
          </select>
        </div>
      </div>
      <div class="tpl-opt">
        <label class="set-label" for={`tpl-name-${props.path}`}><span>{t("tpl-name-pattern")}</span><small>{t("tpl-name-pattern-hint")}</small></label>
        <div class="tpl-opt-control">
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
                    <span class="snippet-kind" aria-hidden="true"><FileText /></span>
                    <span class="snippet-name tpl-name" title={summary() ? `${p}\n${summary()}` : p}>
                      <span class="tpl-title" dir="auto">{noteTitle(p)}</span>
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
      ...pathLabel(f), icon: <Folder />, run: () => queueMicrotask(() => choose(e, f)),
    })), { search: true, compact: true });
  };
  return (
    <div class="stack tpl-defaults-block">
      <div class="set-block-head">
        <span>{t("tpl-folder-defaults")}</span>
        <button class="btn sm" disabled={!templateList().length} onClick={add}><Plus />{t("tpl-add-folder")}</button>
      </div>
      <p class="hint">{t("tpl-folder-defaults-hint")}</p>
      <Show when={rows().length}>
        <ul class="snippet-list tpl-defaults">
          <For each={rows()}>
            {([folder, path]) => {
              const parent = () => (folder.includes("/") ? folder.slice(0, folder.lastIndexOf("/")) : "");
              const leaf = () => (folder ? folder.split("/").pop()! : `/ ${t("files-root")}`);
              return (
                <li class="tpl-default">
                  <span class="tpl-default-folder" title={folder || t("files-root")}>
                    <Folder aria-hidden="true" />
                    <span class="tpl-default-names">
                      <span class="tpl-default-leaf" dir="auto">{leaf()}</span>
                      <Show when={parent()}><small class="muted tpl-default-parent" dir="auto">{parent()}</small></Show>
                    </span>
                  </span>
                  <button class="tpl-default-pick" title={`${t("tpl-folder-defaults")}: ${noteTitle(path)}`} aria-label={`${folder || t("files-root")}: ${noteTitle(path)}`} onClick={(e) => choose(e, folder)}>
                    <FileText aria-hidden="true" /><span dir="auto">{noteTitle(path)}</span><ChevronDown aria-hidden="true" />
                  </button>
                  <button class="icon-btn sm" title={t("tpl-remove")} aria-label={`${t("tpl-remove")}: ${folder}`} onClick={() => setFolderTemplate(folder, "")}><X /></button>
                </li>
              );
            }}
          </For>
        </ul>
      </Show>
    </div>
  );
}

type SynKey = Parameters<typeof t>[0];
/** What a template can hold, in groups; `live` rows show today's value beside them. */
const SYNTAX: { group: SynKey; icon: typeof FileText; rows: { code: string; key: SynKey; live?: boolean }[] }[] = [
  { group: "tpl-syn-group-note", icon: StickyNote, rows: [
    { code: "{{title}}", key: "tpl-syn-title", live: true },
    { code: "{{folder}}", key: "tpl-syn-folder", live: true },
    { code: "{{vault}}", key: "tpl-syn-vault", live: true },
    { code: "{{id}}", key: "tpl-syn-id", live: true },
    { code: "{{clipboard}}", key: "tpl-syn-clipboard" },
    { code: "{{cursor}}", key: "tpl-syn-cursor" },
  ] },
  { group: "tpl-syn-group-dates", icon: CalendarClock, rows: [
    { code: "{{date}}", key: "tpl-syn-date", live: true },
    { code: "{{date:jYYYY/jMM/jDD}}", key: "tpl-syn-date-format", live: true },
    { code: "{{date+7:dddd D MMMM}}", key: "tpl-syn-date-shift", live: true },
    { code: "[[{{yesterday}}]] [[{{tomorrow}}]]", key: "tpl-syn-yesterday", live: true },
    { code: "{{time}}", key: "tpl-syn-time", live: true },
    { code: "{{time:hh:mm A}}", key: "tpl-syn-time-format", live: true },
  ] },
  { group: "tpl-syn-group-ask", icon: MessageCircleQuestion, rows: [
    { code: "{{? Meeting subject}}", key: "tpl-syn-ask" },
    { code: "{{? Meeting date | date}}", key: "tpl-syn-ask-kinds" },
    { code: "{{? Status | choice: Open, Done}}", key: "tpl-syn-ask-choice" },
    { code: "{{? Done | yes/no}}", key: "tpl-syn-ask-check" },
    { code: "{{? Place | text | Office}}", key: "tpl-syn-ask-default" },
  ] },
  { group: "tpl-syn-group-code", icon: Code, rows: [
    { code: "<% tp.date.now(\"dddd D MMMM\") %>", key: "tpl-syn-code-out" },
    { code: "<%* tR += moment().format(\"YYYY\") %>", key: "tpl-syn-code-run" },
    { code: "<% await tp.system.prompt(\"Topic\") %>", key: "tpl-syn-code-prompt" },
    { code: "<%* await tp.file.rename(\"New name\") -%>", key: "tpl-syn-code-rename" },
  ] },
];

function SyntaxRow(props: { code: string; text: string; example?: string }) {
  const [copied, setCopied] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  const copy = () => {
    void navigator.clipboard?.writeText(props.code).then(() => { setCopied(true); clearTimeout(timer); timer = setTimeout(() => setCopied(false), 1400); });
  };
  return (
    <li class="tpl-syn-row">
      <button type="button" class="tpl-syn-code" title={`${t("tpl-syn-copy")}: ${props.code}`} aria-label={`${t("tpl-syn-copy")}: ${props.code}`} onClick={copy}>
        <code dir="ltr">{props.code}</code>
        <span class="tpl-syn-copy" aria-hidden="true">{copied() ? <Check /> : <Copy />}</span>
      </button>
      <span class="tpl-syn-text">
        <span>{props.text}</span>
        <Show when={props.example}><span class="tpl-syn-example"><span class="muted">{t("tpl-syn-example")}:</span> <bdi dir="auto">{props.example}</bdi></span></Show>
      </span>
      <Show when={copied()}><span class="sr-only" role="status">{t("tpl-syn-copied")}</span></Show>
    </li>
  );
}

export function TemplateSyntax() {
  const example = (code: string) => fillTemplate(code, {
    title: t("tpl-syn-sample-title"), folder: t("tpl-syn-sample-folder"), vault: vault()?.meta.name ?? "", names: dailyNameContext(),
    dailyName: (d) => dailyName(d).split("/").pop()!,
  });
  return (
    <div class="stack tpl-syn">
      <div class="set-block-head"><span>{t("tpl-syntax")}</span></div>
      <div class="tpl-syn-groups">
        <For each={SYNTAX}>
          {(g) => (
            <section class="tpl-syn-group" aria-label={t(g.group)}>
              <h4 class="tpl-syn-title"><Dynamic component={g.icon} aria-hidden="true" />{t(g.group)}</h4>
              <ul class="tpl-syn-list">
                <For each={g.rows}>{(r) => <SyntaxRow code={r.code} text={t(r.key)} example={r.live ? example(r.code) : undefined} />}</For>
              </ul>
            </section>
          )}
        </For>
      </div>
    </div>
  );
}
