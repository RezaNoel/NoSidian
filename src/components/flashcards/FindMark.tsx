// Find words or phrases across the notes, then mark them (==word== in the
// note, which makes a card that hides the word in its sentence) or copy them
// as cloze cards into a cards note with a link back to where they came from.
import { For, Show, createMemo, createSignal } from "solid-js";
import { CheckSquare, FileText, Highlighter, Layers, Search, Square, Sparkles } from "lucide-solid";
import { t } from "../../i18n";
import { noteBaseName } from "../../core/markdown";
import { cardSources, cardsFromWords, cardsPath, findWords, isCardLine, markWords, type WordHit } from "../../state/srs";
import { openNote } from "../../state/vault";
import { toast } from "../../state/ui";
import { revealLine } from "../Editor";
import { appDoc } from "../../state/persist";

const prefs = appDoc<{ wholeWord: boolean; scope: "sources" | "vault" }>("find-mark", () => ({ wholeWord: true, scope: "sources" }));
const strip = (s: string) => s.replace(/==/g, "");
const key = (h: WordHit) => `${h.path}\n${h.line}\n${h.start}`;

export function FindMark() {
  const [query, setQuery] = createSignal("");
  const [ran, setRan] = createSignal("");
  const [picked, setPicked] = createSignal<Set<string>>(new Set());
  const [bump, setBump] = createSignal(0);
  const hits = createMemo(() => { bump(); return ran() ? findWords(ran(), { wholeWord: prefs.state.wholeWord, scope: prefs.state.scope }) : []; });
  const groups = createMemo(() => {
    const by = new Map<string, WordHit[]>();
    for (const h of hits()) by.set(h.path, [...(by.get(h.path) ?? []), h]);
    return [...by.entries()];
  });
  const chosen = () => hits().filter((h) => picked().has(key(h)));
  const toggle = (h: WordHit) => setPicked((s) => { const n = new Set(s); if (n.has(key(h))) n.delete(key(h)); else n.add(key(h)); return n; });
  const allOn = () => hits().length > 0 && hits().every((h) => picked().has(key(h)));
  const setAll = (on: boolean) => setPicked(on ? new Set(hits().map(key)) : new Set<string>());
  const run = () => { setRan(query().trim()); setPicked(new Set<string>()); };
  const selection = () => chosen();

  const mark = async () => {
    const n = await markWords(selection());
    toast(n ? t("srs-mark-done", { count: n }) : t("srs-mark-none"));
    setPicked(new Set<string>());
    setBump((x) => x + 1);
  };
  const makeCards = async () => {
    const n = await cardsFromWords(selection());
    toast(n ? t("srs-cards-made", { count: n, name: noteBaseName(cardsPath()) }) : t("srs-mark-none"));
  };
  const open = (h: WordHit) => { void openNote(h.path); revealLine(h.path, h.line); };

  const Snippet = (p: { h: WordHit }) => {
    const from = Math.max(0, p.h.start - 70);
    const to = Math.min(p.h.text.length, p.h.end + 70);
    return (
      <span class="fm-snippet" dir="auto">
        {from > 0 ? "…" : ""}{strip(p.h.text.slice(from, p.h.start))}
        <mark classList={{ marked: p.h.marked }}>{p.h.text.slice(p.h.start, p.h.end)}</mark>
        {strip(p.h.text.slice(p.h.end, to))}{to < p.h.text.length ? "…" : ""}
      </span>
    );
  };

  return (
    <div class="find-mark stack">
      <p class="muted sm">{t("srs-mark-about")}</p>
      <form class="fm-search" onSubmit={(e) => { e.preventDefault(); run(); }}>
        <label class="fm-input">
          <Search aria-hidden="true" />
          <input class="input" type="search" dir="auto" placeholder={t("srs-mark-placeholder")} aria-label={t("srs-mark-placeholder")} value={query()} onInput={(e) => setQuery(e.currentTarget.value)} />
        </label>
        <button class="btn primary" type="submit" disabled={!query().trim()}><Search />{t("srs-mark-find")}</button>
      </form>
      <div class="row wrap fm-options">
        <Show when={cardSources().length}>
          <div class="segmented" role="radiogroup" aria-label={t("srs-mark-where")}>
            <button type="button" role="radio" aria-checked={prefs.state.scope === "sources"} onClick={() => { prefs.update((s) => { s.scope = "sources"; }); setBump((x) => x + 1); }}>{t("srs-mark-in-sources")}</button>
            <button type="button" role="radio" aria-checked={prefs.state.scope === "vault"} onClick={() => { prefs.update((s) => { s.scope = "vault"; }); setBump((x) => x + 1); }}>{t("srs-mark-in-vault")}</button>
          </div>
        </Show>
        <label class="wb-check-row">
          <input type="checkbox" checked={prefs.state.wholeWord} onChange={(e) => { const v = e.currentTarget.checked; prefs.update((s) => { s.wholeWord = v; }); setBump((x) => x + 1); }} />
          <span>{t("srs-mark-whole-word")}</span>
        </label>
      </div>
      <Show when={ran()}>
        <Show when={hits().length} fallback={<div class="empty-state"><Search /><p>{t("srs-mark-no-hits")}</p></div>}>
          <div class="fm-bar row wrap">
            <button class="btn sm" onClick={() => setAll(!allOn())}>{allOn() ? <CheckSquare /> : <Square />}{t("srs-mark-select-all")}</button>
            <span class="muted sm">{t("srs-mark-count", { count: hits().length, done: chosen().length })}</span>
            <span class="tb-fill" />
            <button class="btn sm" disabled={!chosen().length} onClick={() => void mark()} title={t("srs-mark-mark-hint")}><Highlighter />{t("srs-mark-mark")}</button>
            <button class="btn sm primary" disabled={!chosen().length} onClick={() => void makeCards()} title={t("srs-mark-cards-hint", { name: noteBaseName(cardsPath()) })}><Sparkles />{t("srs-mark-cards")}</button>
          </div>
          <div class="fm-results">
            <For each={groups()}>
              {([path, list]) => (
                <section class="fm-group">
                  <h4 class="fm-note"><FileText aria-hidden="true" /><span dir="auto">{path.replace(/\.md$/i, "")}</span><span class="muted sm">{list.length}</span></h4>
                  <For each={list}>
                    {(h) => (
                      <div class="fm-hit" classList={{ on: picked().has(key(h)) }}>
                        <input type="checkbox" aria-label={t("srs-mark-pick")} checked={picked().has(key(h))} onChange={() => toggle(h)} />
                        <button class="fm-text" onClick={() => toggle(h)}><Snippet h={h} /></button>
                        <Show when={h.marked}><span class="fm-tag" title={t("srs-mark-already")}><Highlighter aria-label={t("srs-mark-already")} /></span></Show>
                        <Show when={!h.marked && isCardLine(h.text)}><span class="fm-tag card" title={t("srs-mark-is-card")}><Layers aria-label={t("srs-mark-is-card")} /></span></Show>
                        <button class="btn ghost sm" onClick={() => open(h)}>{t("action-open")}</button>
                      </div>
                    )}
                  </For>
                </section>
              )}
            </For>
          </div>
        </Show>
      </Show>
    </div>
  );
}
