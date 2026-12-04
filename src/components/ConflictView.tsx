// Settle sync conflicts like a merge on GitHub: keep one version, pick per
// change (ours, theirs, both, neither), or put every version one after
// another in an order you choose. The result can be edited before saving.
import { For, Show, createEffect, createMemo, createResource, createSignal, on } from "solid-js";
import { ArrowDown, ArrowDownUp, ArrowLeftToLine, ArrowRightToLine, ArrowUp, Ban, Check, ChevronLeft, CircleCheck, Columns2, Combine, ExternalLink, Eye, FileStack, GitMerge, Laptop, ListOrdered, RotateCcw, Save, Smartphone, Trash2 } from "lucide-solid";
import { clearConflictTarget, conflictTarget } from "../state/conflicts";
import { backend } from "../backend";
import { applyPicks, changeCount, diffLines, groupConflicts, joinVersions, type ConflictCopy, type Pick } from "../core/merge";
import { locale, t } from "../i18n";
import { intlLocale } from "../lib/dates";
import { noteTitle } from "../lib/markdown";
import { askConfirm, isMobile, toast } from "../state/ui";
import { contents, openNote, renameEntry, setContent, trashEntry, tree } from "../state/vault";
import { flushAll } from "../state/flush";

type Mode = "pick" | "lines" | "join";
interface Version { id: string; label: string; path: string; text: string }

/** Conflicts in the vault, grouped by the file they belong to. */
export const vaultConflicts = () => groupConflicts(tree.notes.map((n) => n.path));

const read = async (p: string) => contents[p] ?? (await backend.read(p).catch(() => ""));

function whenLabel(c: ConflictCopy): string {
  const [d, hm] = c.when.split(" ");
  const [y, m, day] = d.split("-").map(Number);
  const [h, min] = hm.split(":").map(Number);
  const date = new Date(y, m - 1, day, h, min);
  return new Intl.DateTimeFormat(intlLocale(locale()), { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function Resolver(props: { original: string; copies: ConflictCopy[]; onDone: () => void }) {
  const [versions] = createResource(() => [props.original, ...props.copies.map((c) => c.path)].join("|"), async () => {
    const list: Version[] = [{ id: props.original, label: t("conflict-this-device"), path: props.original, text: await read(props.original) }];
    for (const c of props.copies) list.push({ id: c.path, label: t("conflict-from", { name: c.device, time: whenLabel(c) }), path: c.path, text: await read(c.path) });
    return list;
  });
  const [mode, setMode] = createSignal<Mode>("pick");
  const [chosen, setChosen] = createSignal(props.original);
  const [other, setOther] = createSignal(props.copies[props.copies.length - 1]?.path ?? "");
  const [picks, setPicks] = createSignal<Pick[]>([]);
  const [order, setOrder] = createSignal<string[]>([]);
  const [headings, setHeadings] = createSignal(true);
  const [result, setResult] = createSignal("");
  const [edited, setEdited] = createSignal(false);

  const byId = (id: string) => versions()?.find((v) => v.id === id);
  const segs = createMemo(() => diffLines(byId(props.original)?.text ?? "", byId(other())?.text ?? ""));
  // Each segment with the number of its change (for the picks), -1 for unchanged runs.
  const rows = createMemo(() => { let n = 0; return segs().map((s) => ({ s, i: s.kind === "change" ? n++ : -1 })); });
  createEffect(on(versions, (vs) => { if (vs) setOrder(vs.map((v) => v.id)); }));
  createEffect(on(segs, (s) => setPicks(Array.from({ length: changeCount(s) }, () => "ours" as Pick))));

  // The result follows the choices until the person edits it by hand.
  const computed = createMemo(() => {
    if (!versions()) return "";
    if (mode() === "pick") return byId(chosen())?.text ?? "";
    if (mode() === "lines") return applyPicks(segs(), picks());
    return joinVersions(order().map((id) => byId(id)!).filter(Boolean).map((v) => ({ label: v.label, text: v.text })), headings());
  });
  createEffect(on(computed, (c) => { setResult(c); setEdited(false); }));

  const setPick = (i: number, p: Pick) => setPicks((l) => l.map((x, j) => (j === i ? p : x)));
  const move = (i: number, by: number) => setOrder((l) => { const n = [...l]; const j = i + by; if (j < 0 || j >= n.length) return l; [n[i], n[j]] = [n[j], n[i]]; return n; });

  const save = async () => {
    const ok = await askConfirm(t("conflict-save-title"), t("conflict-save-body", { count: props.copies.length }), t("conflict-save"));
    if (!ok) return;
    setContent(props.original, result());
    await flushAll();
    for (const c of props.copies) await trashEntry(c.path);
    toast(t("conflict-saved", { name: noteTitle(props.original) }));
    props.onDone();
  };
  const keepBoth = async () => {
    // Drop "conflict" from the names so they stay as ordinary notes.
    for (const c of props.copies) {
      const stem = noteTitle(props.original);
      await renameEntry(c.path, `${stem} (${c.device} ${c.when.replace(":", "")})`);
    }
    toast(t("conflict-kept-both"));
    props.onDone();
  };

  const [showResult, setShowResult] = createSignal(false);
  const linesOf = (id: string) => byId(id)?.text.split("\n").length ?? 0;
  const PICK_ICON: Record<Pick, typeof Check> = { ours: ArrowLeftToLine, theirs: ArrowRightToLine, both: Combine, "both-theirs-first": ArrowDownUp, none: Ban };

  return (
    <div class="conflict-resolver">
      <Show when={versions()} fallback={<p class="empty">{t("loading")}</p>}>
        {/* How to settle it: three big choices with icons. */}
        <div class="cf-modes" role="radiogroup" aria-label={t("conflict-how")}>
          <For each={[["pick", Check], ["lines", GitMerge], ["join", ListOrdered]] as const}>{([m, Icon]) => (
            <button class="cf-mode" role="radio" aria-checked={mode() === m} onClick={() => setMode(m)}>
              <Icon aria-hidden="true" />
              <span><strong>{t(`conflict-mode-${m}`)}</strong><small>{t(`conflict-sub-${m}`)}</small></span>
            </button>
          )}</For>
        </div>

        <div class="cf-body">
          <Show when={mode() === "pick"}>
            <div class="cf-cards" role="radiogroup" aria-label={t("conflict-mode-pick")}>
              <For each={versions()}>{(v, i) => (
                <button class="cf-card" role="radio" aria-checked={chosen() === v.id} onClick={() => setChosen(v.id)}>
                  <span class="cf-card-head">{i() === 0 ? <Laptop aria-hidden="true" /> : <Smartphone aria-hidden="true" />}<strong dir="auto">{v.label}</strong>
                    <Show when={chosen() === v.id}><CircleCheck class="cf-tick" aria-hidden="true" /></Show></span>
                  <span class="muted xs">{t("conflict-lines", { count: linesOf(v.id) })}</span>
                  <pre dir="auto">{v.text.slice(0, 400)}</pre>
                </button>
              )}</For>
            </div>
          </Show>

          <Show when={mode() === "lines"}>
            <div class="cf-bar">
              <Show when={props.copies.length > 1}>
                <select class="select sm" aria-label={t("conflict-compare-with")} value={other()} onChange={(e) => setOther(e.currentTarget.value)}>
                  <For each={versions()!.slice(1)}>{(v) => <option value={v.id}>{v.label}</option>}</For>
                </select>
              </Show>
              <span class="muted sm wb-grow">{t("conflict-changes", { count: picks().length })}</span>
              <div class="cf-all" role="group" aria-label={t("conflict-changes", { count: picks().length })}>
                <button class="icon-btn sm" title={t("conflict-all-ours")} aria-label={t("conflict-all-ours")} onClick={() => setPicks((l) => l.map(() => "ours"))}><ArrowLeftToLine class="flip-rtl" /></button>
                <button class="icon-btn sm" title={t("conflict-all-both")} aria-label={t("conflict-all-both")} onClick={() => setPicks((l) => l.map(() => "both"))}><Combine /></button>
                <button class="icon-btn sm" title={t("conflict-all-theirs")} aria-label={t("conflict-all-theirs")} onClick={() => setPicks((l) => l.map(() => "theirs"))}><ArrowRightToLine class="flip-rtl" /></button>
              </div>
            </div>
            <div class="cf-heads" aria-hidden="true"><span><Laptop />{t("conflict-this-device")}</span><span><Smartphone /><span dir="auto">{byId(other())?.label}</span></span></div>
            <div class="conflict-diff">
              <For each={rows()}>{({ s, i }) => {
                if (s.kind === "same") return <div class="cd-same muted xs">{t("conflict-same-lines", { count: s.lines.length })}</div>;
                const on = (side: "ours" | "theirs") => side === "ours" ? ["ours", "both", "both-theirs-first"].includes(picks()[i]) : ["theirs", "both", "both-theirs-first"].includes(picks()[i]);
                return (
                  <div class="cd-change">
                    <div class="cd-sides">
                      <button class="cd-side ours" classList={{ on: on("ours") }} title={t("conflict-pick-ours")} onClick={() => setPick(i, "ours")}><pre dir="auto">{s.ours.join("\n") || t("conflict-nothing")}</pre></button>
                      <button class="cd-side theirs" classList={{ on: on("theirs") }} title={t("conflict-pick-theirs")} onClick={() => setPick(i, "theirs")}><pre dir="auto">{s.theirs.join("\n") || t("conflict-nothing")}</pre></button>
                    </div>
                    <div class="cd-picks" role="radiogroup" aria-label={t("conflict-change-n", { n: i + 1 })}>
                      <For each={["ours", "both", "both-theirs-first", "theirs", "none"] as Pick[]}>{(p) => {
                        const Icon = PICK_ICON[p];
                        return <button class="icon-btn xs" role="radio" aria-checked={picks()[i] === p} title={t(`conflict-pick-${p}`)} aria-label={t(`conflict-pick-${p}`)} onClick={() => setPick(i, p)}><Icon class={p === "ours" || p === "theirs" ? "flip-rtl" : undefined} /></button>;
                      }}</For>
                    </div>
                  </div>
                );
              }}</For>
            </div>
          </Show>

          <Show when={mode() === "join"}>
            <ol class="conflict-order">
              <For each={order()}>{(id, i) => (
                <li>
                  <span class="cd-num">{i() + 1}</span>
                  {id === props.original ? <Laptop aria-hidden="true" /> : <Smartphone aria-hidden="true" />}
                  <span class="wb-grow" dir="auto">{byId(id)?.label}</span>
                  <button class="icon-btn sm" title={t("dash-move-back")} aria-label={t("dash-move-back")} disabled={i() === 0} onClick={() => move(i(), -1)}><ArrowUp /></button>
                  <button class="icon-btn sm" title={t("dash-move-forward")} aria-label={t("dash-move-forward")} disabled={i() === order().length - 1} onClick={() => move(i(), 1)}><ArrowDown /></button>
                </li>
              )}</For>
            </ol>
            <label class="wb-check-row"><input type="checkbox" checked={headings()} onChange={(e) => setHeadings(e.currentTarget.checked)} /><span>{t("conflict-headings")}</span></label>
          </Show>

          <Show when={showResult()}>
            <div class="cf-result">
              <div class="row">
                <h3 class="section-title wb-grow">{t("conflict-result")}</h3>
                <Show when={edited()}><button class="icon-btn sm" title={t("conflict-reset")} aria-label={t("conflict-reset")} onClick={() => { setResult(computed()); setEdited(false); }}><RotateCcw /></button></Show>
              </div>
              <textarea class="input conflict-result" rows={10} dir="auto" spellcheck={false} value={result()} aria-label={t("conflict-result")}
                onInput={(e) => { setResult(e.currentTarget.value); setEdited(true); }} />
            </div>
          </Show>
        </div>

        <div class="cf-actions">
          <button class="btn sm" aria-pressed={showResult()} title={t("conflict-result")} onClick={() => setShowResult(!showResult())}><Eye /><span>{t("conflict-result")}</span></button>
          <button class="btn sm" title={t("conflict-keep-both")} onClick={() => void keepBoth()}><Columns2 /><span>{t("conflict-keep-both")}</span></button>
          <span class="tb-fill" />
          <button class="btn primary" onClick={() => void save()}><Save />{t("conflict-save")}</button>
        </div>
      </Show>
    </div>
  );
}

export default function ConflictView() {
  const [sel, setSel] = createSignal<string | null>(null);
  const groups = createMemo(vaultConflicts);
  const current = () => groups().find((g) => g.original === sel()) ?? null;
  createEffect(() => {
    const want = conflictTarget();
    if (want && groups().some((g) => g.original === want)) { setSel(want); clearConflictTarget(); return; }
    if (!isMobile() && !current() && groups().length) setSel(groups()[0].original);
  });
  return (
    <div class="page conflict-page">
      <header class="page-head">
        <Show when={isMobile() && current()}><button class="icon-btn" data-back aria-label={t("action-back")} onClick={() => setSel(null)}><ChevronLeft class="flip-rtl" /></button></Show>
        <h1>{t("view-conflicts")}</h1>
      </header>
      <Show when={groups().length} fallback={<div class="empty-state"><Check /><p>{t("conflict-none")}</p></div>}>
        <div class="conflict-layout" classList={{ detail: !!current() }}>
          <ul class="list conflict-list">
            <For each={groups()}>{(g) => (
              <li>
                <button class="list-row" classList={{ active: sel() === g.original }} onClick={() => setSel(g.original)}>
                  <FileStack aria-hidden="true" />
                  <span class="list-title" dir="auto">{noteTitle(g.original)}</span>
                  <span class="list-meta">{t("conflict-versions", { count: g.copies.length + 1 })}</span>
                </button>
              </li>
            )}</For>
          </ul>
          <Show when={current()} keyed>
            {(g) => (
              <section class="card glass conflict-detail">
                <div class="cf-head">
                  <GitMerge class="cf-head-icon" aria-hidden="true" />
                  <h2 class="wb-grow" dir="auto">{noteTitle(g.original)}<small class="muted">{t("conflict-versions", { count: g.copies.length + 1 })}</small></h2>
                  <button class="icon-btn sm" title={t("widget-open")} aria-label={t("widget-open")} onClick={() => openNote(g.original)}><ExternalLink /></button>
                  <button class="icon-btn sm" title={t("conflict-discard")} aria-label={t("conflict-discard")}
                    onClick={async () => { if (await askConfirm(t("conflict-discard"), t("conflict-discard-body", { count: g.copies.length }), t("action-delete"))) { for (const c of g.copies) await trashEntry(c.path); setSel(null); } }}><Trash2 /></button>
                </div>
                <Resolver original={g.original} copies={g.copies} onDone={() => setSel(null)} />
              </section>
            )}
          </Show>
        </div>
      </Show>
    </div>
  );
}
