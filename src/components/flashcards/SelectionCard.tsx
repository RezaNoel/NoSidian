// Flashcards from selected text in notes: a small button shows next to a
// selection in a note's text (editing or reading view), and Ctrl+Shift+L does
// the same. Other places (panels, text fields, PDFs, app pages) get no button.
// Settings › Editor turns the whole thing off. The dialog puts the selection
// on the front and, when a translation service is set up, fills the back with
// its translation. Without a service the person types the back.
import { For, Show, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import { Portal } from "solid-js/web";
import { EditorView } from "@codemirror/view";
import { Brain, Languages, Settings2 } from "lucide-solid";
import { locale, t, type MessageKey } from "../../i18n";
import { Modal } from "../Modal";
import { backend } from "../../backend";
import { pref } from "../../state/prefs";
import { toast } from "../../state/ui";
import { addCard, allCards, cardsPath, type NewCardKind } from "../../state/srs";
import { needsKey, translate, type TranslateProvider } from "../../core/translate";

const MAX_CHARS = 500;

interface Picked { text: string; rect: DOMRect | null }

const insideOwnUi = (n: Node | null) => !!(n && (n instanceof Element ? n : n.parentElement)?.closest(".sel-card-dialog, .sel-card-chip"));

// Note text only: the editor of an open note and its reading view.
const NOTE_EDITOR = "#note-view .editor-pane";
const NOTE_READER = "#note-view .panes article.reader";
const elOf = (n: Node | null) => (n ? (n instanceof Element ? n : n.parentElement) : null);
const inNoteReader = (n: Node | null) => !!elOf(n)?.closest(NOTE_READER);

/** The selected text in a note and where it is on screen; null for a selection anywhere else. */
export function readSelection(): Picked | null {
  const el = document.activeElement as HTMLElement | null;
  if (el && (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement)) return null;
  const cm = el?.closest?.(".cm-editor") as HTMLElement | null;
  if (cm) {
    if (!cm.closest(NOTE_EDITOR)) return null;
    const view = EditorView.findFromDOM(cm);
    const r = view?.state.selection.main;
    if (view && r && !r.empty) {
      const a = view.coordsAtPos(r.from), b = view.coordsAtPos(r.to);
      const rect = a && b ? new DOMRect(Math.min(a.left, b.left), Math.min(a.top, b.top), Math.abs(b.right - a.left) || 1, Math.max(a.bottom, b.bottom) - Math.min(a.top, b.top)) : null;
      return { text: view.state.sliceDoc(r.from, r.to), rect };
    }
    return null;
  }
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount || insideOwnUi(sel.anchorNode)) return null;
  if (!inNoteReader(sel.anchorNode) || !inNoteReader(sel.focusNode)) return null;
  const text = sel.toString();
  const range = sel.getRangeAt(0);
  const rects = range.getClientRects();
  return { text, rect: rects.length ? rects[rects.length - 1] : range.getBoundingClientRect() };
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

const [request, setRequest] = createSignal<{ front: string } | null>(null);

/** Open the new-card dialog for the current selection (or empty when nothing is selected). */
export function openSelectionCard(text?: string): void {
  const front = clean(text ?? readSelection()?.text ?? "").slice(0, MAX_CHARS);
  setRequest({ front });
}

/** The floating button and the dialog; mounted once by the app. */
export function SelectionCards() {
  const [chip, setChip] = createSignal<{ x: number; y: number; text: string } | null>(null);
  let pointerDown = false;
  let timer = 0;
  let chipEl: HTMLButtonElement | undefined;

  const update = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (pointerDown || request() || !pref("selectionCardButton")) return setChip(null);
      const p = readSelection();
      const text = p ? clean(p.text) : "";
      if (!p?.rect || !text || text.length > MAX_CHARS) return setChip(null);
      const w = chipEl?.offsetWidth || 150, h = 34;
      let x = p.rect.left + p.rect.width / 2 - w / 2;
      x = Math.max(8, Math.min(x, window.innerWidth - w - 8));
      // Below the selection (phones put their own copy menu above it), or above when there is no room.
      let y = p.rect.bottom + 8;
      if (y + h > window.innerHeight - 8) y = Math.max(8, p.rect.top - h - 8);
      setChip({ x, y, text });
    }, 220);
  };
  const down = (e: PointerEvent) => { if (!insideOwnUi(e.target as Node)) { pointerDown = true; setChip(null); } };
  const up = () => { pointerDown = false; update(); };
  const hide = () => setChip(null);
  const key = (e: KeyboardEvent) => { if (e.key === "Escape") hide(); };

  onMount(() => {
    document.addEventListener("selectionchange", update);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    window.addEventListener("keydown", key, true);
  });
  onCleanup(() => {
    window.clearTimeout(timer);
    document.removeEventListener("selectionchange", update);
    window.removeEventListener("pointerdown", down, true);
    window.removeEventListener("pointerup", up, true);
    window.removeEventListener("scroll", hide, true);
    window.removeEventListener("resize", hide);
    window.removeEventListener("keydown", key, true);
  });

  return (
    <>
      <Show when={chip()}>
        {(c) => (
          <Portal>
            <button ref={chipEl} type="button" class="sel-card-chip" style={{ left: `${c().x}px`, top: `${c().y}px` }}
              title={`${t("selcard-add")} (Ctrl+Shift+L)`}
              // Keep the selection: a press would otherwise clear it before the click.
              onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
              onClick={() => { const text = c().text; setChip(null); openSelectionCard(text); }}>
              <Brain aria-hidden="true" />{t("selcard-add")}
            </button>
          </Portal>
        )}
      </Show>
      <Show when={request()} keyed>{(r) => <CardDialog front={r.front} />}</Show>
    </>
  );
}

function CardDialog(props: { front: string }) {
  const [front, setFront] = createSignal(props.front);
  const [back, setBack] = createSignal("");
  const [kind, setKind] = createSignal<NewCardKind>("basic");
  const [note, setNote] = createSignal(cardsPath());
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const provider = () => pref("translateProvider") as TranslateProvider;
  const ready = () => provider() !== "off" && (!needsKey(provider()) || !!pref("translateKey").trim());
  const target = () => pref("translateTarget") || locale();
  const notes = createMemo(() => [...new Set([cardsPath(), ...allCards().map((c) => c.sourcePath)])].sort());
  const close = () => setRequest(null);

  const runTranslate = async () => {
    if (!ready() || !front().trim() || busy()) return;
    setBusy(true);
    setError("");
    try {
      const r = await translate((req) => backend.translateFetch(req), provider(), front().trim(), target(), pref("translateKey"));
      setBack(r.text);
    } catch (e) {
      setError(t("selcard-translate-failed", { detail: String((e as { detail?: string })?.detail ?? (e as Error)?.message ?? e).slice(0, 160) }));
    } finally {
      setBusy(false);
    }
  };
  onMount(() => { if (pref("translateAuto") && ready() && front().trim()) void runTranslate(); });

  const save = async () => {
    if (!front().trim() || !back().trim()) return;
    await addCard(kind(), front(), back(), note());
    toast(t("srs-card-added"));
    close();
  };
  const openTranslateSettings = async () => {
    close();
    const { openSettings } = await import("../settings/SettingsWindow");
    openSettings("editor");
  };

  return (
    <Modal title={t("selcard-title")} onClose={close} class="card-editor sel-card-dialog">
      <form class="stack" onSubmit={(e) => { e.preventDefault(); void save(); }}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void save(); } }}>
        <div class="segmented" role="radiogroup" aria-label={t("srs-card-type")}>
          <For each={["basic", "both"] as NewCardKind[]}>{(k) => <button type="button" role="radio" aria-checked={kind() === k} onClick={() => setKind(k)}>{t(`srs-kind-${k}` as MessageKey)}</button>}</For>
        </div>
        <label class="field"><span>{t("srs-front")}</span>
          <textarea class="input" rows="2" dir="auto" value={front()} onInput={(e) => setFront(e.currentTarget.value)} />
        </label>
        <label class="field">
          <span class="sel-card-back-label">{t("srs-back")}
            <Show when={ready()} fallback={
              <button type="button" class="btn sm ghost" onClick={() => void openTranslateSettings()}><Settings2 aria-hidden="true" />{t("selcard-setup-translate")}</button>
            }>
              <button type="button" class="btn sm" disabled={busy() || !front().trim()} onClick={() => void runTranslate()}>
                <Languages aria-hidden="true" />{busy() ? t("selcard-translating") : t("selcard-translate")}
              </button>
            </Show>
          </span>
          <textarea class="input" rows="3" dir="auto" value={back()} placeholder={busy() ? t("selcard-translating") : ""} onInput={(e) => setBack(e.currentTarget.value)} autofocus />
        </label>
        <Show when={error()}><p class="hint error" role="alert">{error()}</p></Show>
        <label class="field"><span>{t("srs-save-in")}</span>
          <select class="select" value={note()} onChange={(e) => setNote(e.currentTarget.value)}>
            <For each={notes()}>{(n) => <option value={n}>{n.replace(/\.md$/i, "")}</option>}</For>
          </select>
        </label>
        <div class="row">
          <span class="tb-fill" />
          <button type="button" class="btn" onClick={close}>{t("action-cancel")}</button>
          <button type="submit" class="btn primary" disabled={!front().trim() || !back().trim()}>{t("action-add")}</button>
        </div>
      </form>
    </Modal>
  );
}
