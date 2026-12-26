// Deleted files: look at one, put it back or remove it for good. They come
// from the vault's own trash, sync's and Obsidian's.
import { For, Show, createMemo, createResource, createSignal } from "solid-js";
import { ArchiveRestore, ChevronDown, ChevronRight, Trash2 } from "lucide-solid";
import { t } from "../i18n";
import { backend, type Trashed } from "../backend";
import { fileKind } from "../lib/attachments";
import { forgetDeletion } from "../state/deletions";
import { askConfirm, setTrashOpen, toast, trashOpen } from "../state/ui";
import { bumpTexts, openNote, refresh } from "../state/vault";
import { Modal } from "./Modal";

export const openTrash = (): void => { setTrashOpen(true); };

const SHOWN = 100;
/** Text without case, and with one form of the Persian and Arabic letters. */
const fold = (s: string) => s.toLowerCase().replace(/ي/g, "ی").replace(/ك/g, "ک");
const day = (at: number) => new Date(at).toLocaleString(document.documentElement.lang || undefined, { dateStyle: "medium", timeStyle: "short" });

export function TrashDialog() {
  return <Show when={trashOpen()}><Trash /></Show>;
}

function Trash() {
  const kept = !!backend.trashList;
  const [files, { mutate }] = createResource(() => backend.trashList?.().catch(() => [] as Trashed[]) ?? Promise.resolve([] as Trashed[]), { initialValue: [] });
  const [filter, setFilter] = createSignal("");
  const [limit, setLimit] = createSignal(SHOWN);
  const [open, setOpen] = createSignal<Trashed | null>(null);
  const found = createMemo(() => { const q = fold(filter()); return files().filter((f) => fold(f.path).includes(q)); });
  /** Files deleted in the same minute stand together, newest first. */
  const groups = createMemo(() => {
    const out: { at: string; items: Trashed[] }[] = [];
    for (const f of found().slice(0, limit())) {
      const last = out[out.length - 1];
      const at = day(f.at);
      if (last?.at === at) last.items.push(f); else out.push({ at, items: [f] });
    }
    return out;
  });
  const without = (gone: Trashed[]) => { const set = new Set(gone); mutate((all) => all.filter((x) => !set.has(x))); };

  const restore = async (list: Trashed[]) => {
    const back: string[] = [], done: Trashed[] = [];
    for (const f of list) {
      try { back.push(await backend.trashRestore!(f.batch, f.path)); done.push(f); } catch { toast(t("trash-failed", { name: f.path }), true); }
    }
    without(done);
    if (!back.length) return;
    back.forEach(forgetDeletion);
    await refresh();
    bumpTexts();
    toast(t("trash-restored", { count: back.length }));
    if (back.length === 1 && list.length === 1) openNote(back[0]);
  };
  const purge = async (list: Trashed[]) => {
    if (!(await askConfirm(t("trash-purge"), list.length === 1 ? t("confirm-delete-body-permanent", { name: list[0].path }) : t("confirm-delete-many-permanent", { count: list.length }), t("action-delete")))) return;
    const done: Trashed[] = [];
    for (const f of list) await backend.trashPurge!(f.batch, f.path).then(() => done.push(f), () => toast(t("trash-failed", { name: f.path }), true));
    without(done);
  };

  return (
    <Modal title={t("trash-title")} onClose={() => setTrashOpen(false)} class="modal-lg">
      <Show when={kept} fallback={<p class="empty">{t("trash-cloud")}</p>}>
        <div class="trash-head">
          <input class="input" type="search" value={filter()} placeholder={t("trash-filter")} aria-label={t("trash-filter")} dir="auto" onInput={(e) => { setFilter(e.currentTarget.value); setLimit(SHOWN); }} />
          <button class="btn sm" disabled={!found().length} onClick={() => void purge(found())}><Trash2 />{t("trash-empty")}</button>
        </div>
        <Show when={found().length} fallback={<p class="empty">{files.loading ? t("pdf-loading") : t("trash-none")}</p>}>
          <div class="trash-list">
            <For each={groups()}>{(g) => (
              <section>
                <header class="trash-day">
                  <h3>{g.at}</h3>
                  <Show when={g.items.length > 1}><button class="btn sm ghost" onClick={() => void restore(g.items)}><ArchiveRestore />{t("trash-restore-all", { count: g.items.length })}</button></Show>
                </header>
                <ul class="list">
                  <For each={g.items}>{(f) => (
                    <li>
                      <div class="trash-row">
                        <button class="trash-name" aria-expanded={open() === f} onClick={() => setOpen(open() === f ? null : f)}>
                          {open() === f ? <ChevronDown /> : <ChevronRight class="flip-rtl" />}
                          <span dir="auto">{f.path}</span>
                        </button>
                        <button class="icon-btn sm" title={t("trash-restore")} aria-label={t("trash-restore")} onClick={() => void restore([f])}><ArchiveRestore /></button>
                        <button class="icon-btn sm" title={t("trash-purge")} aria-label={t("trash-purge")} onClick={() => void purge([f])}><Trash2 /></button>
                      </div>
                      <Show when={open() === f}><Preview file={f} /></Show>
                    </li>
                  )}</For>
                </ul>
              </section>
            )}</For>
            <Show when={found().length > limit()}><button class="btn sm block" onClick={() => setLimit((n) => n + SHOWN)}>{t("trash-more")}</button></Show>
          </div>
        </Show>
      </Show>
    </Modal>
  );
}

function Preview(props: { file: Trashed }) {
  const text = () => /\.(md|markdown|txt|canvas|css|json|csv)$/i.test(props.file.path);
  const image = () => fileKind(props.file.path) === "image";
  const [view] = createResource(async () => {
    if (!text() && !image()) return "";
    const data = await backend.trashRead!(props.file.batch, props.file.path);
    if (text()) return new TextDecoder().decode(data.subarray(0, 40_000));
    const ext = props.file.path.split(".").pop()!.toLowerCase();
    return new Promise<string>((done) => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.readAsDataURL(new Blob([data as BlobPart], { type: ext === "svg" ? "image/svg+xml" : `image/${ext === "jpg" ? "jpeg" : ext}` })); });
  });
  return (
    <Show when={!view.loading}>
      <Show when={view()} fallback={<p class="muted sm">{t("trash-no-preview")}</p>}>
        <Show when={image()} fallback={<pre class="trash-preview" dir="auto">{view()}</pre>}><img class="trash-preview" src={view()} alt="" /></Show>
      </Show>
    </Show>
  );
}
