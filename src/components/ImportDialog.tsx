// Bring notes over from another app.
import { For, Match, Show, Switch, createSignal } from "solid-js";
import { t, tPlain } from "../i18n";
import { SOURCES, type InFile, type Source } from "../lib/importers";
import { importApp, type ImportReport } from "../state/importApps";
import { isMobile, toast } from "../state/ui";
import { Modal } from "./Modal";

const [open, setOpen] = createSignal(false);
export const openImport = (): void => { setOpen(true); };
export const ImportDialog = () => <Show when={open()}><Import /></Show>;

const pct = (b: { done: number; total: number }) => (b.total ? Math.round((b.done / b.total) * 100) : 0);
const label = (s: Source) => s.name ?? t(s.id === "csv" ? "imp-csv" : "imp-pages");

function Import() {
  const [source, setSource] = createSignal<Source>(SOURCES[0]);
  const [busy, setBusy] = createSignal<{ done: number; total: number } | null>(null);
  const [report, setReport] = createSignal<ImportReport | null>(null);
  const close = () => { if (!busy()) setOpen(false); };

  const pick = (folder: boolean) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    // Phones hide files whose kind they do not know, so nothing is filtered there.
    if (folder) input.webkitdirectory = true; else if (!isMobile()) input.accept = source().accept;
    input.onchange = async () => {
      const list = [...(input.files ?? [])];
      if (!list.length) return;
      setBusy({ done: 0, total: 0 });
      try {
        const files: InFile[] = [];
        for (const f of list) files.push({ path: f.webkitRelativePath || f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
        const s = source();
        const r = await importApp(s, files, s.name ?? tPlain("imp-folder"), (done, total) => setBusy({ done, total }));
        setReport(r);
      } catch (e) {
        console.error(e);
        toast(t("imp-failed"), true);
      } finally { setBusy(null); }
    };
    input.click();
  };

  return (
    <Modal title={t("import-apps")} onClose={close} dismissable={!busy()} focusBox class="modal-lg">
      <Switch>
        <Match when={busy()}>{(b) => (
          <div class="stack" aria-live="polite">
            <p>{b().total ? t("imp-writing", { done: b().done, total: b().total }) : t("imp-reading")}</p>
            <div class="meter" role="progressbar" aria-label={t("import-apps")} aria-valuenow={pct(b())} aria-valuemin="0" aria-valuemax="100"><span style={{ width: `${pct(b())}%` }} /></div>
          </div>
        )}</Match>
        <Match when={report()}>{(r) => (
          <div class="stack">
            <p>{r().notes ? t("imp-done", { count: r().notes, folder: r().folder }) : t("imp-none")}</p>
            <Show when={r().files}><p class="muted">{t("imp-files", { count: r().files })}</p></Show>
            <Show when={r().skipped.length}>
              <details><summary>{t("imp-skipped", { count: r().skipped.length })}</summary><ul class="imp-skipped" dir="auto"><For each={r().skipped.slice(0, 200)}>{(x) => <li>{x}</li>}</For></ul></details>
            </Show>
            <div class="modal-actions">
              <button class="btn" onClick={() => setReport(null)}>{t("imp-more")}</button>
              <button class="btn primary" onClick={close}>{t("action-done")}</button>
            </div>
          </div>
        )}</Match>
        <Match when={true}>
          <fieldset class="choice-grid imp-grid">
            <legend>{t("imp-from")}</legend>
            <For each={SOURCES}>{(s) => <label class="choice-card"><input type="radio" name="imp" checked={source() === s} onChange={() => setSource(s)} /><strong>{label(s)}</strong></label>}</For>
          </fieldset>
          <p class="dialog-body">{t(`imp-how-${source().id}`)}</p>
          <p class="muted sm">{t("imp-note")}</p>
          <div class="modal-actions">
            <button class="btn" onClick={close}>{t("action-cancel")}</button>
            <Show when={!isMobile() && /^(logseq|pages|onenote|apple|notion)$/.test(source().id)}><button class="btn" onClick={() => pick(true)}>{t("imp-pick-folder")}</button></Show>
            <button class="btn primary" onClick={() => pick(false)}>{t("imp-pick-files")}</button>
          </div>
        </Match>
      </Switch>
    </Modal>
  );
}
