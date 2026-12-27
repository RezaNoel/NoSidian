// The quick note sheet: write, choose where it goes, save. See state/quickNote.ts.
import { For, Show, createMemo, createSignal } from "solid-js";
import { FileText, Paperclip, X } from "lucide-solid";
import { t } from "../i18n";
import { noteTitle } from "../lib/markdown";
import { dailyName } from "../state/daily";
import { hasOsFiles } from "../state/dropFiles";
import { pref } from "../state/prefs";
import { closeQuickNote, draft, saveQuickNote, type Draft, type QuickFile } from "../state/quickNote";
import { toast } from "../state/ui";
import { openNote, tree } from "../state/vault";
import { profile } from "../state/workspace";
import { Modal } from "./Modal";
import { MidName } from "./PathText";

export function QuickNoteDialog() {
  return <Show when={draft()} keyed>{(d) => <QuickSheet draft={d} />}</Show>;
}

function QuickSheet(props: { draft: Draft }) {
  const [text, setText] = createSignal(props.draft.text);
  const [files, setFiles] = createSignal<QuickFile[]>(props.draft.files);
  const exists = (to: string) => !to.startsWith("note:") || tree.notes.some((n) => `note:${n.path}` === to);
  const [to, setTo] = createSignal(exists(pref("quickTo")) ? pref("quickTo") : "new");
  const [picking, setPicking] = createSignal(false);
  const [q, setQ] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  let picker!: HTMLInputElement;
  const chosen = () => (to().startsWith("note:") ? to().slice(5) : "");
  const found = createMemo(() => {
    const s = q().trim().toLowerCase();
    const recent = profile.recent.map((r) => r.path);
    const notes = tree.notes.map((n) => n.path).filter((p) => /\.md$/i.test(p));
    const order = [...recent.filter((p) => notes.includes(p)), ...notes.filter((p) => !recent.includes(p))];
    return order.filter((p) => !s || p.toLowerCase().includes(s)).slice(0, 30);
  });
  const empty = () => !text().trim() && !files().length;
  const add = (list: FileList | null | undefined) => setFiles((f) => [...f, ...[...(list ?? [])].map((file) => ({ name: file.name, file }))]);
  const save = async (open: boolean) => {
    if (empty() || busy()) return;
    setBusy(true);
    const path = await saveQuickNote(text(), files(), to());
    setBusy(false);
    if (!path) return;
    closeQuickNote();
    if (open) openNote(path); else toast(t("quick-saved", { name: noteTitle(path) }));
  };
  const close = () => { if (!busy()) closeQuickNote(); };
  return (
    <Modal title={t(props.draft.shared ? "quick-shared" : "quick-title")} onClose={close} class="quick-note" dismissable={!busy()}>
      <textarea class="input quick-text" dir="auto" autofocus rows={6} placeholder={t("quick-placeholder")} aria-label={t("quick-placeholder")} value={text()}
        onInput={(e) => setText(e.currentTarget.value)}
        onPaste={(e) => { if (e.clipboardData?.files.length) { e.preventDefault(); add(e.clipboardData.files); } }}
        onDragOver={(e) => { if (hasOsFiles(e)) e.preventDefault(); }}
        onDrop={(e) => { if (hasOsFiles(e)) { e.preventDefault(); e.stopPropagation(); add(e.dataTransfer?.files); } }}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void save(false); } }} />
      <Show when={files().length}>
        <ul class="quick-files">
          <For each={files()}>{(f) => <li><Paperclip aria-hidden="true" /><span class="quick-file"><MidName text={f.name} /></span><button class="icon-btn sm" aria-label={t("bar-remove", { name: f.name })} title={t("bar-remove", { name: f.name })} onClick={() => setFiles((l) => l.filter((x) => x !== f))}><X /></button></li>}</For>
        </ul>
      </Show>
      <div class="quick-to" role="radiogroup" aria-label={t("quick-where")}>
        <span class="muted">{t("quick-where")}</span>
        <button class="chip" role="radio" aria-checked={to() === "new"} classList={{ on: to() === "new" }} onClick={() => { setTo("new"); setPicking(false); }}>{t("quick-to-new")}</button>
        <button class="chip" role="radio" aria-checked={to() === "daily"} classList={{ on: to() === "daily" }} title={dailyName(new Date())} onClick={() => { setTo("daily"); setPicking(false); }}>{t("quick-to-daily")}</button>
        <button class="chip" role="radio" aria-checked={!!chosen()} classList={{ on: !!chosen() }} aria-expanded={picking()} onClick={() => setPicking(!picking())}>
          <Show when={chosen()} fallback={t("quick-to-note")}><MidName text={noteTitle(chosen())} /></Show>
        </button>
      </div>
      <Show when={picking()}>
        <div class="bar-add">
          <input class="input" dir="auto" placeholder={t("quick-find")} aria-label={t("quick-find")} value={q()} onInput={(e) => setQ(e.currentTarget.value)} />
          <ul>
            <For each={found()} fallback={<li class="muted">{t("no-results")}</li>}>
              {(p) => <li><button onClick={() => { setTo(`note:${p}`); setPicking(false); }}><FileText aria-hidden="true" /><span dir="auto">{noteTitle(p)}</span><Show when={p.includes("/")}><small class="muted"><MidName text={p.slice(0, p.lastIndexOf("/"))} /></small></Show></button></li>}
            </For>
          </ul>
        </div>
      </Show>
      <input ref={picker} type="file" multiple hidden onChange={(e) => { add(e.currentTarget.files); e.currentTarget.value = ""; }} />
      <div class="modal-actions">
        <button class="icon-btn" aria-label={t("fmt-attach")} title={t("fmt-attach")} onClick={() => picker.click()}><Paperclip /></button>
        <span class="tb-fill" />
        <button class="btn" disabled={empty() || busy()} onClick={() => void save(true)}>{t("quick-save-open")}</button>
        <button class="btn primary" disabled={empty() || busy()} onClick={() => void save(false)}>{t("action-save")}</button>
      </div>
    </Modal>
  );
}
