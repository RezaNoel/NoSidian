// What the site shows: its name and language, which notes go on it, the home
// page, the menu and the footer.
import { For, Show, createMemo, createSignal, onMount } from "solid-js";
import { Eye, Plus, Search, Trash2 } from "lucide-solid";
import { t } from "../../i18n";
import { LANGUAGES } from "../../i18n/languages";
import { noteTitle } from "../../lib/markdown";
import { isPublished } from "../../core/site/build";
import type { SelectionMode, SiteLink } from "../../core/site/config";
import { loadAllNotes, setPublished, siteConfig, updateSite } from "../../state/site";
import { contents, markdownPaths, tree } from "../../state/vault";
import { Field, Toggle } from "../controls";

const MAX_ROWS = 200;

function Links(props: { label: string; hint: string; links: SiteLink[]; onChange: (l: SiteLink[]) => void }) {
  const set = (i: number, patch: Partial<SiteLink>) => props.onChange(props.links.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  return (
    <fieldset class="field site-links">
      <legend>{props.label}</legend>
      <span class="hint">{props.hint}</span>
      <For each={props.links}>
        {(l, i) => (
          <div class="site-link-row">
            <input class="input" dir="auto" aria-label={t("site-link-label")} placeholder={t("site-link-label")} value={l.label} onChange={(e) => set(i(), { label: e.currentTarget.value })} />
            <input class="input" dir="ltr" aria-label={t("site-link-url")} placeholder={t("site-link-url")} value={l.url} onChange={(e) => set(i(), { url: e.currentTarget.value.trim() })} />
            <button class="icon-btn sm" aria-label={t("action-delete")} title={t("action-delete")} onClick={() => props.onChange(props.links.filter((_, j) => j !== i()))}><Trash2 /></button>
          </div>
        )}
      </For>
      <button class="btn sm site-add" onClick={() => props.onChange([...props.links, { label: "", url: "" }])}><Plus />{t("site-link-add")}</button>
    </fieldset>
  );
}

export default function SiteContent(props: { onShow: (path: string) => void }) {
  const c = siteConfig;
  const [query, setQuery] = createSignal("");
  const [onlyOn, setOnlyOn] = createSignal(true);
  const [loaded, setLoaded] = createSignal(false);
  onMount(() => void loadAllNotes().then(() => setLoaded(true)));

  const status = createMemo(() => {
    const cfg = c();
    const out = new Map<string, boolean>();
    for (const p of markdownPaths()) out.set(p, isPublished(p, contents[p] ?? "", cfg));
    return out;
  });
  const onCount = () => [...status().values()].filter(Boolean).length;
  const rows = createMemo(() => {
    const q = query().trim().toLowerCase();
    return markdownPaths()
      .filter((p) => (!onlyOn() || status().get(p)) && (!q || p.toLowerCase().includes(q)))
      .sort((a, b) => a.localeCompare(b));
  });
  const outsideFolder = (p: string) => {
    const cfg = c();
    const f = cfg.selection.folder.trim().toLowerCase();
    return cfg.selection.mode === "folder" && !!f && !p.toLowerCase().startsWith(f + "/");
  };
  const published = () => markdownPaths().filter((p) => status().get(p)).sort();

  return (
    <div class="site-section-list">
      <section class="card glass site-card">
        <h2 class="section-title">{t("site-about")}</h2>
        <Field label={t("site-title")}>{(id) => <input id={id} class="input" dir="auto" value={c().title} onChange={(e) => updateSite((s) => { s.title = e.currentTarget.value; })} />}</Field>
        <Field label={t("site-description")} hint={t("site-description-hint")}>{(id) => <textarea id={id} class="input" dir="auto" rows="2" value={c().description} onChange={(e) => updateSite((s) => { s.description = e.currentTarget.value; })} />}</Field>
        <div class="site-grid-2">
          <Field label={t("site-author")}>{(id) => <input id={id} class="input" dir="auto" value={c().author} onChange={(e) => updateSite((s) => { s.author = e.currentTarget.value; })} />}</Field>
          <Field label={t("site-language")} hint={t("site-language-hint")}>
            {(id) => (
              <select id={id} value={c().language} onChange={(e) => updateSite((s) => { s.language = e.currentTarget.value; })}>
                <For each={LANGUAGES}>{(l) => <option value={l.code}>{l.name}</option>}</For>
              </select>
            )}
          </Field>
        </div>
      </section>

      <section class="card glass site-card">
        <h2 class="section-title">{t("site-which")}</h2>
        <fieldset class="field">
          <legend class="sr-only">{t("site-which")}</legend>
          <div class="choice">
            <For each={["marked", "folder", "all"] as SelectionMode[]}>
              {(m) => (
                <label>
                  <input type="radio" name="site-mode" checked={c().selection.mode === m} onChange={() => updateSite((s) => { s.selection.mode = m; })} />
                  <span>{t(`site-mode-${m}` as "site-mode-all")}</span>
                </label>
              )}
            </For>
          </div>
          <span class="hint">{t(`site-mode-${c().selection.mode}-hint` as "site-mode-all-hint")}</span>
        </fieldset>
        <Show when={c().selection.mode === "folder"}>
          <Field label={t("site-folder")}>
            {(id) => (
              <select id={id} value={c().selection.folder} onChange={(e) => updateSite((s) => { s.selection.folder = e.currentTarget.value; })}>
                <option value="">{t("site-folder-choose")}</option>
                <For each={[...tree.folders].filter((f) => !f.startsWith(".")).sort()}>{(f) => <option value={f}>{f}</option>}</For>
              </select>
            )}
          </Field>
        </Show>
        <Field label={t("site-ignore")} hint={t("site-ignore-hint")}>
          {(id) => <input id={id} class="input" dir="auto" value={c().selection.ignore.join(", ")} onChange={(e) => updateSite((s) => { s.selection.ignore = e.currentTarget.value.split(",").map((x) => x.trim()).filter(Boolean); })} />}
        </Field>
        <Toggle label={t("site-skip-drafts")} hint={t("site-skip-drafts-hint")} checked={c().selection.skipDrafts} onChange={(v) => updateSite((s) => { s.selection.skipDrafts = v; })} />
      </section>

      <section class="card glass site-card">
        <div class="site-card-head">
          <h2 class="section-title">{t("site-notes")}</h2>
          <span class="hint" aria-live="polite">{loaded() ? t("site-notes-count", { count: onCount() }) : t("loading")}</span>
        </div>
        <div class="site-note-tools">
          <label class="site-search">
            <Search aria-hidden="true" />
            <input class="input" type="search" dir="auto" placeholder={t("site-notes-search")} aria-label={t("site-notes-search")} value={query()} onInput={(e) => setQuery(e.currentTarget.value)} />
          </label>
          <div class="segmented compact" role="radiogroup" aria-label={t("site-notes")}>
            <button role="radio" aria-checked={onlyOn()} onClick={() => setOnlyOn(true)}>{t("site-notes-on")}</button>
            <button role="radio" aria-checked={!onlyOn()} onClick={() => setOnlyOn(false)}>{t("site-notes-all")}</button>
          </div>
        </div>
        <ul class="site-notes">
          <For each={rows().slice(0, MAX_ROWS)} fallback={<li class="empty">{onlyOn() ? t("site-notes-none") : t("site-notes-nomatch")}</li>}>
            {(p) => (
              <li>
                <label class="site-note">
                  <input type="checkbox" checked={!!status().get(p)} disabled={outsideFolder(p)} onChange={(e) => void setPublished(p, e.currentTarget.checked)} />
                  <span class="site-note-text">
                    <strong dir="auto">{noteTitle(p)}</strong>
                    <span class="hint" dir="auto">{p}</span>
                  </span>
                </label>
                <Show when={status().get(p)}>
                  <button class="icon-btn sm" aria-label={t("site-show-page")} title={t("site-show-page")} onClick={() => props.onShow(p)}><Eye /></button>
                </Show>
              </li>
            )}
          </For>
        </ul>
        <Show when={rows().length > MAX_ROWS}><p class="hint">{t("site-notes-more", { count: rows().length - MAX_ROWS })}</p></Show>
        <p class="hint">{t("site-notes-hint")}</p>
      </section>

      <section class="card glass site-card">
        <h2 class="section-title">{t("site-pages")}</h2>
        <Field label={t("site-home")} hint={t("site-home-hint")}>
          {(id) => (
            <select id={id} value={c().home} onChange={(e) => updateSite((s) => { s.home = e.currentTarget.value; })}>
              <option value="">{t("site-home-auto")}</option>
              <For each={published()}>{(p) => <option value={p}>{p.replace(/\.md$/i, "")}</option>}</For>
            </select>
          )}
        </Field>
        <Links label={t("site-menu")} hint={t("site-menu-hint")} links={c().nav} onChange={(l) => updateSite((s) => { s.nav = l; })} />
        <Field label={t("site-footer-text")}>{(id) => <input id={id} class="input" dir="auto" value={c().footer.text} onChange={(e) => updateSite((s) => { s.footer.text = e.currentTarget.value; })} />}</Field>
        <Links label={t("site-footer-links")} hint={t("site-footer-links-hint")} links={c().footer.links} onChange={(l) => updateSite((s) => { s.footer.links = l; })} />
      </section>
    </div>
  );
}
