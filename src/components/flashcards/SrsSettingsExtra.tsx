// Flashcard settings for people coming from Obsidian's Spaced Repetition
// plugin (bring in its settings, its card syntax, schedules in notes), the
// review algorithm of each preset, study habits and note review.
import { For, Show, createMemo, createSignal } from "solid-js";
import { Download, FileUp, RotateCcw, X } from "lucide-solid";
import { locale, t, type MessageKey } from "../../i18n";
import { BOLD_CLOZE, CURLY_CLOZE, DEFAULT_OSR_SYNTAX, HIGHLIGHT_CLOZE, type OsrSyntax } from "../../core/osr";
import { NO_LIMIT } from "../../core/srs";
import type { DeckPreset, SRSAlgorithm } from "../../core/types";
import { osrSyntax, presets, resetPreset, setPresetField, srs, syntaxProfile } from "../../state/srs";
import { importFromObsidian, importSummary, pluginFound, useNosidianSyntax } from "../../state/osrImport";
import { noteReviewSettings, setNoteReview } from "../../state/noteReview";
import { toast } from "../../state/ui";
import { Toggle } from "../controls";

const KNOWN_PRESETS = ["default", "medical-intensive", "language-classic", "obsidian-sr"];
/** A preset's name: translated for built-in presets, its own name otherwise. */
export function presetName(id: string): string {
  if (KNOWN_PRESETS.includes(id)) return t(`srs-preset-${id}` as MessageKey);
  return presets().find((p) => p.id === id)?.name ?? id;
}

const list = (v: string) => [...new Set(v.split(/[,،\s]+/).map((x) => x.trim().replace(/^#/, "")).filter(Boolean))];
const listText = (v: string[]) => v.map((x) => `#${x}`).join(" ");

async function bringIn(fromFile?: unknown) {
  const { found } = await importFromObsidian(fromFile);
  // Cards are read again with the new syntax a moment later.
  setTimeout(() => {
    const s = importSummary();
    toast(found ? t("srs-osr-imported", { cards: s.cards, history: s.withHistory, notes: s.notes }) : t("srs-osr-defaults", { cards: s.cards, history: s.withHistory }));
  }, 900);
}

function pickDataJson() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.onchange = async () => {
    const f = input.files?.[0];
    if (!f) return;
    try { await bringIn(JSON.parse(await f.text())); } catch { toast(t("srs-import-failed"), true); }
  };
  input.click();
}

/** On the decks page: the vault has the Obsidian plugin, offer to switch to its ways. */
export function ObsidianBanner() {
  const show = () => pluginFound() && !srs.state.osrImportedAt && !srs.state.osrPromptHidden;
  return (
    <Show when={show()}>
      <div class="srs-osr-banner" role="note">
        <div class="srs-osr-banner-text">
          <strong>{t("srs-osr-found")}</strong>
          <span class="muted sm">{t("srs-osr-found-body")}</span>
        </div>
        <button class="btn sm primary" onClick={() => void bringIn()}><Download />{t("srs-osr-import")}</button>
        <button class="icon-btn sm ghost" title={t("srs-osr-not-now")} aria-label={t("srs-osr-not-now")} onClick={() => srs.update((s) => { s.osrPromptHidden = true; })}><X /></button>
      </div>
    </Show>
  );
}

function TextSetting(props: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; mono?: boolean }) {
  return (
    <label class="field inline"><span>{props.label}</span>
      <input class="input sm" classList={{ mono: !!props.mono }} dir="auto" value={props.value} placeholder={props.placeholder} onChange={(e) => props.onChange(e.currentTarget.value)} />
    </label>
  );
}

function NumberSetting(props: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; hint?: string }) {
  return (
    <label class="field inline"><span>{props.label}{props.hint ? <small class="muted"> · {props.hint}</small> : null}</span>
      <input class="input sm num" type="number" min={props.min} max={props.max} step={props.step ?? 1} value={props.value} onChange={(e) => {
        const v = Number(e.currentTarget.value);
        if (Number.isFinite(v)) props.onChange(Math.min(props.max, Math.max(props.min, v)));
      }} />
    </label>
  );
}

function ObsidianSection() {
  const syn = osrSyntax;
  const setSyn = (patch: Partial<OsrSyntax>) => srs.update((s) => { s.extraction = { ...s.extraction, osr: { ...DEFAULT_OSR_SYNTAX, ...(s.extraction.osr ?? {}), ...patch } }; });
  const hasPattern = (p: string) => syn().clozePatterns.includes(p);
  const togglePattern = (p: string, on: boolean) => setSyn({ clozePatterns: on ? [...syn().clozePatterns.filter((x) => x !== p), p] : syn().clozePatterns.filter((x) => x !== p) });
  const custom = () => syn().clozePatterns.filter((p) => ![HIGHLIGHT_CLOZE, BOLD_CLOZE, CURLY_CLOZE].includes(p));
  return (
    <section class="stack srs-osr">
      <h3 class="section-title">{t("srs-osr-title")}</h3>
      <p class="muted sm">{t("srs-osr-help")}</p>
      <div class="row wrap">
        <button class="btn sm" onClick={() => void bringIn()}><Download />{t("srs-osr-import")}</button>
        <button class="btn sm ghost" onClick={pickDataJson}><FileUp />{t("srs-osr-pick")}</button>
      </div>
      <Show when={srs.state.osrImportedAt}>
        <p class="muted sm">{t("srs-osr-imported-on", { date: new Date(srs.state.osrImportedAt!).toLocaleDateString(locale()) })}</p>
      </Show>
      <div class="segmented" role="radiogroup" aria-label={t("srs-syntax")}>
        <button role="radio" aria-checked={syntaxProfile() === "nosidian"} onClick={useNosidianSyntax}>{t("srs-syntax-nosidian")}</button>
        <button role="radio" aria-checked={syntaxProfile() === "obsidian"} onClick={() => srs.update((s) => { s.extraction = { ...s.extraction, profile: "obsidian", highlights: false, osr: { ...DEFAULT_OSR_SYNTAX, ...(s.extraction.osr ?? {}) } }; })}>{t("srs-syntax-obsidian")}</button>
      </div>
      <Show when={syntaxProfile() === "obsidian"}>
        <p class="muted sm">{t("srs-syntax-obsidian-help", { tags: listText(syn().flashcardTags) })}</p>
        <TextSetting label={t("srs-osr-tags")} value={listText(syn().flashcardTags)} onChange={(v) => setSyn({ flashcardTags: list(v).length ? list(v) : ["flashcards"] })} />
        <TextSetting label={t("srs-osr-ignore-tags")} value={listText(syn().ignoreTags)} onChange={(v) => setSyn({ ignoreTags: list(v) })} />
        <Toggle label={t("srs-osr-all-notes")} hint={t("srs-osr-all-notes-hint")} checked={!!syn().allNotes} onChange={(v) => setSyn({ allNotes: v })} />
        <div class="srs-sep-grid">
          <TextSetting mono label={t("srs-sep-single")} value={syn().single} onChange={(v) => setSyn({ single: v.trim() || "::" })} />
          <TextSetting mono label={t("srs-sep-single-rev")} value={syn().singleRev} onChange={(v) => setSyn({ singleRev: v.trim() || ":::" })} />
          <TextSetting mono label={t("srs-sep-multi")} value={syn().multi} onChange={(v) => setSyn({ multi: v.trim() || "?" })} />
          <TextSetting mono label={t("srs-sep-multi-rev")} value={syn().multiRev} onChange={(v) => setSyn({ multiRev: v.trim() || "??" })} />
          <TextSetting mono label={t("srs-sep-end")} value={syn().endMarker} placeholder={t("srs-sep-end-none")} onChange={(v) => setSyn({ endMarker: v.trim() })} />
        </div>
        <Toggle label={t("srs-cloze-highlight")} checked={hasPattern(HIGHLIGHT_CLOZE)} onChange={(v) => togglePattern(HIGHLIGHT_CLOZE, v)} />
        <Toggle label={t("srs-cloze-bold")} checked={hasPattern(BOLD_CLOZE)} onChange={(v) => togglePattern(BOLD_CLOZE, v)} />
        <Toggle label={t("srs-cloze-curly")} checked={hasPattern(CURLY_CLOZE)} onChange={(v) => togglePattern(CURLY_CLOZE, v)} />
        <label class="field"><span>{t("srs-cloze-patterns")}</span>
          <textarea class="input mono" rows="2" dir="ltr" placeholder="[[123;;]answer[;;hint]]" value={custom().join("\n")} onChange={(e) => {
            const own = e.currentTarget.value.split("\n").map((x) => x.trim()).filter((x) => x.includes("answer"));
            setSyn({ clozePatterns: [...syn().clozePatterns.filter((p) => [HIGHLIGHT_CLOZE, BOLD_CLOZE, CURLY_CLOZE].includes(p)), ...own] });
          }} />
          <small class="muted">{t("srs-cloze-patterns-help")}</small>
        </label>
      </Show>
      <Toggle label={t("srs-store-in-notes")} hint={t("srs-store-in-notes-hint")} checked={!!srs.state.storeInNotes} onChange={(v) => srs.update((s) => { s.storeInNotes = v; })} />
      <Show when={srs.state.storeInNotes}>
        <Toggle label={t("srs-sr-same-line")} checked={!!srs.state.srSameLine} onChange={(v) => srs.update((s) => { s.srSameLine = v; })} />
        <Toggle label={t("srs-sr-callouts")} checked={!!srs.state.srCallouts} onChange={(v) => srs.update((s) => { s.srCallouts = v; })} />
      </Show>
    </section>
  );
}

const ALGOS: SRSAlgorithm[] = ["fsrs", "sm2", "osr"];
const ORDERS: DeckPreset["order"][] = ["due-first", "due-first-random", "new-first", "new-first-random", "random"];

function AlgorithmSection() {
  const [id, setId] = createSignal(srs.state.defaultPreset);
  const p = createMemo(() => presets().find((x) => x.id === id()) ?? presets()[0]);
  const set = (patch: Partial<DeckPreset>) => setPresetField(p().id, patch);
  const limit = (v: number) => (v >= NO_LIMIT ? 0 : v);
  return (
    <section class="stack srs-algo">
      <h3 class="section-title">{t("srs-algo-title")}</h3>
      <label class="field inline"><span>{t("srs-algo-preset")}</span>
        <select class="select sm" value={p().id} onChange={(e) => setId(e.currentTarget.value)}>
          <For each={presets()}>{(x) => <option value={x.id}>{presetName(x.id)}</option>}</For>
        </select>
      </label>
      <label class="field inline"><span>{t("srs-algo")}</span>
        <select class="select sm" value={p().algorithm} onChange={(e) => set({ algorithm: e.currentTarget.value as SRSAlgorithm })}>
          <For each={ALGOS}>{(a) => <option value={a}>{t(`srs-algo-${a}`)}</option>}</For>
        </select>
      </label>
      <p class="muted sm">{t(`srs-algo-${p().algorithm}-help`)}</p>
      <Show when={p().algorithm === "fsrs"}>
        <NumberSetting label={t("srs-retention")} hint={t("srs-retention-hint")} value={Math.round((p().desiredRetention ?? 0.9) * 100)} min={70} max={99} onChange={(v) => set({ desiredRetention: v / 100 })} />
      </Show>
      <Show when={p().algorithm === "osr"}>
        <NumberSetting label={t("srs-base-ease")} value={p().baseEase ?? 250} min={130} max={500} step={10} onChange={(v) => set({ baseEase: v })} />
        <NumberSetting label={t("srs-hard-factor")} value={p().hardFactor ?? 0.5} min={0.1} max={1} step={0.05} onChange={(v) => set({ hardFactor: v })} />
        <NumberSetting label={t("srs-easy-bonus")} value={p().easyBonus ?? 1.3} min={1} max={3} step={0.05} onChange={(v) => set({ easyBonus: v })} />
      </Show>
      <NumberSetting label={t("srs-max-interval")} value={p().maxIntervalDays ?? 36500} min={1} max={36525} onChange={(v) => set({ maxIntervalDays: v })} />
      <NumberSetting label={t("srs-new-per-day")} hint={t("srs-zero-no-limit")} value={limit(p().newPerDay)} min={0} max={NO_LIMIT} onChange={(v) => set({ newPerDay: v === 0 ? NO_LIMIT : v })} />
      <NumberSetting label={t("srs-reviews-per-day")} hint={t("srs-zero-no-limit")} value={limit(p().reviewsPerDay)} min={0} max={NO_LIMIT} onChange={(v) => set({ reviewsPerDay: v === 0 ? NO_LIMIT : v })} />
      <label class="field inline"><span>{t("srs-order")}</span>
        <select class="select sm" value={p().order} onChange={(e) => set({ order: e.currentTarget.value as DeckPreset["order"] })}>
          <For each={ORDERS}>{(o) => <option value={o}>{t(`srs-order-${o}`)}</option>}</For>
        </select>
      </label>
      <NumberSetting label={t("srs-leech-after")} hint={t("srs-zero-off")} value={p().leechThreshold} min={0} max={50} onChange={(v) => set({ leechThreshold: v })} />
      <Show when={p().algorithm !== "osr"}>
        <Toggle label={t("srs-fuzz")} checked={p().fuzzEnabled} onChange={(v) => set({ fuzzEnabled: v })} />
      </Show>
      <Toggle label={t("srs-load-balance")} checked={p().loadBalanceEnabled} onChange={(v) => set({ loadBalanceEnabled: v })} />
      <Toggle label={t("srs-bury-siblings")} checked={p().burySiblings} onChange={(v) => set({ burySiblings: v })} />
      <Show when={srs.state.presetOverrides?.[p().id]}>
        <div class="row"><button class="btn sm ghost" onClick={() => resetPreset(p().id)}><RotateCcw />{t("srs-preset-reset")}</button></div>
      </Show>
    </section>
  );
}

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const DELAYS = [0, 500, 1000, 2000, 3000, 5000];

function StudySection() {
  return (
    <section class="stack srs-habits">
      <h3 class="section-title">{t("srs-habits-title")}</h3>
      <label class="field inline"><span>{t("srs-day-start")}</span>
        <select class="select sm" value={String(srs.state.dayStartHour ?? 0)} onChange={(e) => { const v = Number(e.currentTarget.value); srs.update((s) => { s.dayStartHour = v; }); }}>
          <For each={HOURS}>{(h) => <option value={h}>{`${String(h).padStart(2, "0")}:00`}</option>}</For>
        </select>
      </label>
      <label class="field inline"><span>{t("srs-reminder")}</span>
        <span class="row">
          <input class="input sm" type="time" dir="ltr" value={srs.state.reminder ?? ""} onChange={(e) => { const v = e.currentTarget.value; srs.update((s) => { s.reminder = v || undefined; }); if (v) void import("../../state/reminders").then((m) => m.ensureNotifyPermission()); }} />
          <Show when={srs.state.reminder}><button class="icon-btn sm ghost" title={t("srs-reminder-off")} aria-label={t("srs-reminder-off")} onClick={() => srs.update((s) => { s.reminder = undefined; })}><X /></button></Show>
        </span>
      </label>
      <Toggle label={t("srs-show-context")} checked={!!srs.state.showContext} onChange={(v) => srs.update((s) => { s.showContext = v; })} />
      <Toggle label={t("srs-status-counts")} checked={srs.state.statusCounts !== false} onChange={(v) => srs.update((s) => { s.statusCounts = v; })} />
      <label class="field inline"><span>{t("srs-button-delay")}</span>
        <select class="select sm" value={String(srs.state.buttonDelayMs ?? 0)} onChange={(e) => { const v = Number(e.currentTarget.value); srs.update((s) => { s.buttonDelayMs = v; }); }}>
          <For each={DELAYS}>{(d) => <option value={d}>{d ? t("srs-seconds", { n: d / 1000 }) : t("srs-no-delay")}</option>}</For>
        </select>
      </label>
      <div class="srs-sep-grid">
        <For each={[1, 2, 3, 4] as const}>{(r) => (
          <TextSetting label={t("srs-rating-label", { name: t(`srs-rating-${r}`) })} value={srs.state.ratingLabels?.[r] ?? ""} placeholder={t(`srs-rating-${r}`)} onChange={(v) => srs.update((s) => {
            const next = { ...(s.ratingLabels ?? {}) };
            if (v.trim()) next[r] = v.trim(); else delete next[r];
            s.ratingLabels = Object.keys(next).length ? next : undefined;
          })} />
        )}</For>
      </div>
      <TextSetting label={t("srs-edit-later-tag")} value={`#${(srs.state.editLaterTag || "edit-later").replace(/^#/, "")}`} onChange={(v) => srs.update((s) => { s.editLaterTag = v.trim().replace(/^#/, "") || undefined; })} />
    </section>
  );
}

function NoteReviewSection() {
  const cfg = noteReviewSettings;
  return (
    <section class="stack srs-note-settings">
      <h3 class="section-title">{t("srs-notes-title")}</h3>
      <p class="muted sm">{t("srs-notes-help")}</p>
      <TextSetting label={t("srs-notes-tags")} value={listText(cfg().tags)} onChange={(v) => setNoteReview({ tags: list(v).length ? list(v) : ["review"] })} />
      <TextSetting label={t("srs-notes-ignore-tags")} value={listText(cfg().ignoreTags)} onChange={(v) => setNoteReview({ ignoreTags: list(v) })} />
      <TextSetting label={t("srs-notes-ignore-folders")} value={cfg().ignoreFolders.join(", ")} onChange={(v) => setNoteReview({ ignoreFolders: v.split(",").map((x) => x.trim()).filter(Boolean) })} />
      <Toggle label={t("srs-notes-auto-next")} checked={cfg().autoNext} onChange={(v) => setNoteReview({ autoNext: v })} />
      <Toggle label={t("srs-notes-random")} checked={cfg().random} onChange={(v) => setNoteReview({ random: v })} />
      <NumberSetting label={t("srs-notes-max-days")} value={cfg().maxDays} min={1} max={3650} onChange={(v) => setNoteReview({ maxDays: v })} />
    </section>
  );
}

export function SrsSettingsExtra() {
  return (
    <>
      <ObsidianSection />
      <AlgorithmSection />
      <StudySection />
      <NoteReviewSection />
    </>
  );
}
