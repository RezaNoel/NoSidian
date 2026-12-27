// Settings window: icon tabs and a forgiving search. Search matches labels in
// the UI language and in English plus extra keywords, tolerates typos and
// partial words, and lists related settings from the same section.
import { For, Match, Show, Switch, createMemo, createSignal } from "solid-js";
import { ChevronLeft, Search, X } from "lucide-solid";
import { format, locale, t, type MessageKey } from "../../i18n";
import { rovingKeydown } from "../../a11y/roving";
import { isMobile, setOverlay } from "../../state/ui";
import { Modal } from "../Modal";
import { ASIDE_SETTINGS, simpleMode } from "../../state/simpleMode";
import { ENTRIES, type Entry, type TabId } from "./entries";
import { CATEGORIES, SECTION_GROUPS, categoryOf, jumpsOf, type CategoryId } from "./sections";

/** Older code and commands still ask for the previous tab names. */
const LEGACY: Record<string, TabId> = { general: "you", workspace: "appearance", pet: "companion", mcp: "ai", modules: "features", developer: "advanced" };

const [tab, setTab] = createSignal<CategoryId>("appearance");
/** Phones show the list of sections first; a section opens its own page. */
const [mobileDetail, setMobileDetail] = createSignal(false);
/** Bring a section's heading into view once its category is showing. */
function revealSection(id: string): void {
  requestAnimationFrame(() => { const el = document.getElementById(`ssec-${id}`); if (el) el.closest(".settings-scroll")!.scrollTop += el.getBoundingClientRect().top - el.closest(".settings-scroll")!.getBoundingClientRect().top; });
}
/** Open settings at a category or at any section (old tab names work too). */
export function openSettings(at?: TabId | CategoryId | string): void {
  // The general settings button opens the list of sections on phones.
  if (at === "home") at = isMobile() ? undefined : "appearance";
  setMobileDetail(!!at);
  if (at) {
    const id = LEGACY[at] ?? at;
    const cat = categoryOf(id as TabId);
    setTab(cat.id);
    if (cat.sections.length > 1 && cat.id !== id) revealSection(id);
  }
  setOverlay("settings");
}

const label = (k: MessageKey) => t(k);
/** "Files and vault › Note system" for a section inside a shared category. */
function whereLabel(id: TabId): string {
  const cat = categoryOf(id);
  const sec = cat.sections.find((s) => s.id === id);
  return cat.sections.length > 1 && sec ? `${t(cat.label)} › ${t(sec.heading)}` : t(cat.label);
}

interface Block { id: string; heading?: MessageKey; level: 3 | 4; entries: Entry[] }

/** A category's page: each section under its own heading (when shared), then its subheadings. */
function categoryBlocks(id: CategoryId): Block[] {
  const cat = CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[0];
  const shared = cat.sections.length > 1;
  const out: Block[] = [];
  for (const sec of cat.sections) {
    const entries = ENTRIES.filter((e) => e.tab === sec.id && !e.hidden && !(simpleMode() && ASIDE_SETTINGS.has(e.keys[0])));
    if (!entries.length) continue;
    if (shared) out.push({ id: `ssec-${sec.id}`, heading: sec.heading, level: 3, entries: [] });
    const groups = SECTION_GROUPS[sec.id] ?? [];
    const groupOf = (e: Entry) => e.group ?? groups.find((g) => g.keys.includes(e.keys[0]))?.heading;
    const order = [...groups.map((g) => g.heading)];
    for (const e of entries) { const g = e.group; if (g && !order.includes(g)) order.push(g); }
    const loose = entries.filter((e) => !groupOf(e));
    if (loose.length) out.push({ id: `sgrp-${sec.id}-loose`, level: 4, entries: loose });
    for (const heading of order) {
      const list = entries.filter((e) => groupOf(e) === heading);
      if (list.length) out.push({ id: `sgrp-${sec.id}-${heading}`, heading, level: shared ? 4 : 3, entries: list });
    }
  }
  return out;
}

// ---------- Fuzzy matching ----------

const norm = (s: string) => s.toLocaleLowerCase().normalize("NFKD").replace(/[ً-ٰٟ‌]/g, "").replace(/[ي]/g, "ی").replace(/[ك]/g, "ک");

function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** How well one query word matches a list of words (0 = not at all). */
function wordScore(q: string, words: string[], text: string): number {
  if (text.includes(q)) return words.some((w) => w === q) ? 4 : words.some((w) => w.startsWith(q)) ? 3 : 2.5;
  let best = 0;
  for (const w of words) {
    if (q.length >= 4 && w.length >= 3) {
      const d = editDistance(q, w.slice(0, q.length + 1), q.length >= 7 ? 2 : 1);
      if (d <= (q.length >= 7 ? 2 : 1)) best = Math.max(best, 1.6 - d * 0.3);
    }
    // Letters in order (e.g. "drk" → "dark").
    if (q.length >= 3 && w.length >= q.length) {
      let i = 0;
      for (const ch of w) if (ch === q[i]) i++;
      if (i === q.length && w[0] === q[0]) best = Math.max(best, 1);
    }
  }
  return best;
}

interface Hay { entry: Entry; text: string; words: string[] }

export function SettingsWindow() {
  // On phones, focusing the search box would pop the keyboard up over the list,
  // so settings open with nothing focused there.
  const phone = matchMedia("(max-width: 767px)").matches && !document.documentElement.hasAttribute("data-desktop");
  const [query, setQuery] = createSignal("");
  const hay = createMemo<Hay[]>(() => {
    void locale();
    return ENTRIES.filter((e) => !(simpleMode() && ASIDE_SETTINGS.has(e.keys[0]))).map((entry) => {
      const parts = [
        ...entry.keys.flatMap((k) => [t(k as "app-name"), format("en", k as "app-name")]),
        whereLabel(entry.tab), format("en", categoryOf(entry.tab).label), format("en", `stab-${entry.tab}` as "app-name"), entry.tags ?? "", entry.search?.() ?? "",
      ];
      const text = norm(parts.join(" "));
      return { entry, text, words: text.split(/[^\p{L}\p{N}]+/u).filter(Boolean) };
    });
  });
  const results = createMemo(() => {
    const q = norm(query().trim());
    if (!q) return null;
    const qs = q.split(/\s+/).filter(Boolean);
    const scored = hay().map((h) => {
      const per = qs.map((w) => wordScore(w, h.words, h.text));
      return { h, all: per.every((x) => x > 0), score: per.reduce((a, b) => a + b, 0) };
    }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
    const best = scored.filter((x) => x.all).map((x) => x.h.entry);
    const partial = scored.filter((x) => !x.all).map((x) => x.h.entry);
    // Related: other settings from the sections of the best matches.
    const tabs = new Set(best.slice(0, 3).map((x) => x.tab));
    const seen = new Set([...best, ...partial]);
    const related = [...partial, ...ENTRIES.filter((x) => tabs.has(x.tab) && !seen.has(x) && !x.hidden)].slice(0, 8);
    return { best, related };
  });
  const current = createMemo(() => categoryBlocks(tab()));
  const close = () => setOverlay("none");
  const go = (id: CategoryId) => { setTab(id); setQuery(""); };
  const goSection = (id: TabId) => { const cat = categoryOf(id); go(cat.id); if (cat.sections.length > 1) revealSection(id); };

  const EntryView = (props: { entry: Entry; showTab?: boolean }) => (
    <div class="setting" classList={{ wide: !!props.entry.wide }}>
      <Show when={props.entry.icon}>{(() => { const I = props.entry.icon!; return <I class="setting-icon" aria-hidden="true" />; })()}</Show>
      <div class="setting-body">
        {props.entry.render()}
        <Show when={props.showTab}>
          <button class="setting-where" onClick={() => goSection(props.entry.tab)}>{whereLabel(props.entry.tab)}</button>
        </Show>
      </div>
    </div>
  );

  return (
    <Modal title={t("footer-settings")} hideTitle onClose={close} closeButton={false} class="settings-window mod-settings mod-sidebar-layout" focusBox={phone}>
      <div class="settings-layout vertical-tabs-container" classList={{ detail: mobileDetail() || !!query().trim(), searching: !!query().trim() }}>
        <nav class="settings-nav vertical-tab-header" aria-label={t("settings-tabs-label")}>
          <div class="settings-search">
            <Search aria-hidden="true" />
            <input class="input" type="search" placeholder={t("settings-search")} aria-label={t("settings-search")} value={query()} onInput={(e) => setQuery(e.currentTarget.value)} dir="auto" autofocus={!phone} />
          </div>
          <div class="settings-tabs vertical-tab-header-group-items" role="tablist" aria-orientation="vertical" aria-label={t("settings-tabs-label")} onKeyDown={rovingKeydown("[role=tab]", "vertical")}>
            <For each={CATEGORIES}>
              {(x) => (
                <button
                  role="tab"
                  id={`stab-${x.id}`}
                  aria-controls="settings-panel"
                  aria-selected={!results() && tab() === x.id}
                  tabIndex={tab() === x.id ? 0 : -1}
                  class="settings-tab vertical-tab-nav-item"
                  classList={{ "is-active": !results() && tab() === x.id }}
                  title={label(x.label)}
                  onClick={() => { setMobileDetail(true); go(x.id); }}
                >
                  <x.icon aria-hidden="true" />
                  <span>{label(x.label)}</span>
                </button>
              )}
            </For>
          </div>
        </nav>
        <section id="settings-panel" class="settings-panel vertical-tab-content-container" role="tabpanel" aria-labelledby={results() ? undefined : `stab-${tab()}`} aria-label={results() ? t("settings-search") : undefined}>
          <header class="settings-panel-head">
            <button class="icon-btn settings-back" title={t("action-back")} aria-label={t("action-back")} onClick={() => { setQuery(""); setMobileDetail(false); }}><ChevronLeft class="flip-rtl" aria-hidden="true" /></button>
            <h2 class="modal-title">{results() ? t("settings-results") : t(categoryOf(tab()).label)}</h2>
            <button class="icon-btn" title={t("action-close")} aria-label={t("action-close")} onClick={close}><X /></button>
          </header>
          <div class="settings-scroll vertical-tab-content">
            <Switch>
              <Match when={results()}>
                {(r) => (
                  <>
                    <p class="sr-only" role="status">{r().best.length ? t("settings-found", { count: r().best.length }) : t("settings-no-match", { query: query().trim() })}</p>
                    <Show when={r().best.length} fallback={<p class="empty">{t("settings-no-match", { query: query().trim() })}</p>}>
                      <For each={r().best}>{(entry) => <EntryView entry={entry} showTab />}</For>
                    </Show>
                    <Show when={r().related.length}>
                      <h3 class="set-sub">{t("settings-related")}</h3>
                      <For each={r().related}>{(entry) => <EntryView entry={entry} showTab />}</For>
                    </Show>
                  </>
                )}
              </Match>
              <Match when={!results()}>
                <Show when={jumpsOf(categoryOf(tab()))}>
                  <nav class="settings-jumps" aria-label={t("settings-jump")}>
                    <For each={current().filter((b) => b.heading && b.level === 3)}>
                      {(b) => <button class="chip" onClick={() => document.getElementById(b.id)?.scrollIntoView({ block: "start" })}>{t(b.heading!)}</button>}
                    </For>
                  </nav>
                </Show>
                <For each={current()}>
                  {(b) => (
                    <Show when={b.heading} fallback={<For each={b.entries}>{(entry) => <EntryView entry={entry} />}</For>}>
                      {(h) => (
                        <div class="set-group">
                          <Show when={b.level === 3} fallback={<h4 class="set-sub" id={b.id}>{t(h())}</h4>}>
                            <h3 class="set-heading" id={b.id}>{t(h())}</h3>
                          </Show>
                          <For each={b.entries}>{(entry) => <EntryView entry={entry} />}</For>
                        </div>
                      )}
                    </Show>
                  )}
                </For>
              </Match>
            </Switch>
          </div>
        </section>
      </div>
    </Modal>
  );
}
