// What the site shows: its name and language, which notes go on it, the home
// page, the menu and the footer.
import { For, Show, createMemo, createSignal, onMount } from "solid-js";
import { Eye, Plus, Search, Trash2 } from "lucide-solid";
import { t } from "../../i18n";
import { LANGUAGES } from "../../i18n/languages";
import { noteTitle } from "../../lib/markdown";
import { isPublished } from "../../core/site/build";
import { websiteStarter, type SelectionMode, type SiteLink, type SiteStyle, type StarterText } from "../../core/site/config";
import { loadAllNotes, setPublished, siteConfig, updateSite } from "../../state/site";
import { contents, markdownPaths, tree } from "../../state/vault";
import { Field, Toggle } from "../controls";

const MAX_ROWS = 200;

type Key = Parameters<typeof t>[0];
const STARTER_KEYS: (keyof StarterText)[] = ["home", "about", "contact", "heroText", "readBlog", "contactMe", "aboutTitle", "aboutText", "whatIDo", "f1", "f1t", "f2", "f2t", "f3", "f3t", "latest", "ctaTitle", "ctaText", "contactTitle", "contactText", "journey", "j1", "j1t", "j2", "j2t", "skills"];
/** Sample texts of a new website, in the app's language. */
export const starterText = (): StarterText => Object.fromEntries(STARTER_KEYS.map((k) => [k, t(`site-starter-${k.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase())}` as Key)])) as unknown as StarterText;

/** Switch between the note garden and the website; a site's first switch gets starter pages. */
export function setStyle(style: SiteStyle): void {
  updateSite((s) => {
    s.style = style;
    if (style === "website" && !s.website.pages.length) {
      s.website.blog.title = t("site-starter-blog");
      s.website.pages = websiteStarter(s.title, starterText(), s.website.blog.slug);
    }
  });
}

export function LinksEditor(props: { label: string; hint: string; links: SiteLink[]; onChange: (l: SiteLink[]) => void; addLabel?: string }) {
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
      <button class="btn sm site-add" onClick={() => props.onChange([...props.links, { label: "", url: "" }])}><Plus />{props.addLabel ?? t("site-link-add")}</button>
    </fieldset>
  );
}

export default function SiteContent(props: { onShow: (path: string) => void; images: string[] }) {
  const images = () => props.images;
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
        <h2 class="section-title">{t("site-style")}</h2>
        <div class="site-presets site-styles" role="radiogroup" aria-label={t("site-style")}>
          <For each={["garden", "website"] as SiteStyle[]}>
            {(x) => (
              <button role="radio" aria-checked={c().style === x} class="site-preset site-layout-preset" onClick={() => setStyle(x)}>
                <span class={`site-layout-pic ${x === "garden" ? "garden" : "site"}`} aria-hidden="true"><i /><b /><i /></span>
                <span class="site-preset-text">
                  <strong>{t(`site-style-${x}` as "site-style-garden")}</strong>
                  <span class="hint">{t(`site-style-${x}-hint` as "site-style-garden-hint")}</span>
                </span>
              </button>
            )}
          </For>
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

      <Show when={c().style === "garden"}>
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
        <LinksEditor label={t("site-menu")} hint={t("site-menu-hint")} links={c().nav} onChange={(l) => updateSite((s) => { s.nav = l; })} />
        <Field label={t("site-footer-text")}>{(id) => <input id={id} class="input" dir="auto" value={c().footer.text} onChange={(e) => updateSite((s) => { s.footer.text = e.currentTarget.value; })} />}</Field>
        <LinksEditor label={t("site-footer-links")} hint={t("site-footer-links-hint")} links={c().footer.links} onChange={(l) => updateSite((s) => { s.footer.links = l; })} />
      </section>
      </Show>
      <Show when={c().style === "website"}>
        <section class="card glass site-card">
          <h2 class="section-title">{t("site-blog")}</h2>
          <Toggle label={t("site-blog-on")} hint={t("site-blog-on-hint")} checked={c().website.blog.enabled} onChange={(v) => updateSite((s) => { s.website.blog.enabled = v; })} />
          <Show when={c().website.blog.enabled}>
            <Field label={t("site-blog-folder")} hint={t("site-blog-folder-hint")}>
              {(id) => (
                <select id={id} value={c().website.blog.folder} onChange={(e) => updateSite((s) => { s.website.blog.folder = e.currentTarget.value; })}>
                  <option value="">{t("site-blog-folder-all")}</option>
                  <For each={[...tree.folders].filter((f) => !f.startsWith(".")).sort()}>{(f) => <option value={f}>{f}</option>}</For>
                </select>
              )}
            </Field>
            <div class="site-grid-2">
              <Field label={t("site-blog-title")}>{(id) => <input id={id} class="input" dir="auto" value={c().website.blog.title} onChange={(e) => updateSite((s) => { s.website.blog.title = e.currentTarget.value; })} />}</Field>
              <Field label={t("site-page-address")} hint={t("site-blog-address-hint")}>{(id) => <input id={id} class="input" dir="ltr" value={c().website.blog.slug} onChange={(e) => updateSite((s) => { s.website.blog.slug = e.currentTarget.value.trim().toLowerCase().replace(/\s+/g, "-") || "blog"; })} />}</Field>
            </div>
            <Field label={t("site-blog-per-page")}>
              {(id) => <div class="set-range"><input id={id} type="range" min="3" max="30" step="3" value={c().website.blog.perPage} onInput={(e) => updateSite((s) => { s.website.blog.perPage = Number(e.currentTarget.value); })} /><output for={id}>{c().website.blog.perPage}</output></div>}
            </Field>
            <fieldset class="field">
              <legend>{t("site-blog-view")}</legend>
              <div class="choice">
                <For each={["cards", "list"] as const}>
                  {(v) => (
                    <label>
                      <input type="radio" name="site-blog-view" checked={c().website.blog.view === v} onChange={() => updateSite((s) => { s.website.blog.view = v; })} />
                      <span>{t(`site-variant-${v}` as "site-variant-cards")}</span>
                    </label>
                  )}
                </For>
              </div>
            </fieldset>
            <Toggle label={t("site-blog-menu")} checked={c().website.blog.menu} onChange={(v) => updateSite((s) => { s.website.blog.menu = v; })} />
            <Toggle label={t("site-blog-covers")} hint={t("site-blog-covers-hint")} checked={c().website.blog.covers} onChange={(v) => updateSite((s) => { s.website.blog.covers = v; })} />
            <Toggle label={t("site-blog-excerpts")} checked={c().website.blog.excerpts} onChange={(v) => updateSite((s) => { s.website.blog.excerpts = v; })} />
            <Toggle label={t("site-blog-share")} checked={c().website.blog.share} onChange={(v) => updateSite((s) => { s.website.blog.share = v; })} />
            <Toggle label={t("site-blog-related")} hint={t("site-blog-related-hint")} checked={c().website.blog.related} onChange={(v) => updateSite((s) => { s.website.blog.related = v; })} />
            <Toggle label={t("site-blog-prev-next")} checked={c().website.blog.prevNext} onChange={(v) => updateSite((s) => { s.website.blog.prevNext = v; })} />
            <details class="site-more">
              <summary>{t("site-comments")}</summary>
              <p class="hint">{t("site-comments-hint")}</p>
              <div class="site-grid-2">
                <Field label={t("site-comments-repo")}>{(id) => <input id={id} class="input" dir="ltr" placeholder="user/repo" value={c().website.blog.comments.repo} onChange={(e) => updateSite((s) => { s.website.blog.comments.repo = e.currentTarget.value.trim(); })} />}</Field>
                <Field label="Repo ID">{(id) => <input id={id} class="input" dir="ltr" value={c().website.blog.comments.repoId} onChange={(e) => updateSite((s) => { s.website.blog.comments.repoId = e.currentTarget.value.trim(); })} />}</Field>
                <Field label={t("site-comments-category")}>{(id) => <input id={id} class="input" dir="ltr" value={c().website.blog.comments.category} onChange={(e) => updateSite((s) => { s.website.blog.comments.category = e.currentTarget.value.trim(); })} />}</Field>
                <Field label="Category ID">{(id) => <input id={id} class="input" dir="ltr" value={c().website.blog.comments.categoryId} onChange={(e) => updateSite((s) => { s.website.blog.comments.categoryId = e.currentTarget.value.trim(); })} />}</Field>
              </div>
            </details>
          </Show>
        </section>
      </Show>

      <section class="card glass site-card">
        <h2 class="section-title">{t("site-seo")}</h2>
        <datalist id="site-images-seo"><For each={images()}>{(f) => <option value={f} />}</For></datalist>
        <div class="site-grid-2">
          <Field label={t("site-favicon")} hint={t("site-favicon-hint")}>{(id) => <input id={id} class="input" dir="ltr" list="site-images-seo" placeholder={t("site-image-placeholder")} value={c().seo.favicon} onChange={(e) => updateSite((s) => { s.seo.favicon = e.currentTarget.value.trim(); })} />}</Field>
          <Field label={t("site-share-image")} hint={t("site-share-image-hint")}>{(id) => <input id={id} class="input" dir="ltr" list="site-images-seo" placeholder={t("site-image-placeholder")} value={c().seo.image} onChange={(e) => updateSite((s) => { s.seo.image = e.currentTarget.value.trim(); })} />}</Field>
          <Field label={t("site-ga")} hint={t("site-ga-hint")}>{(id) => <input id={id} class="input" dir="ltr" placeholder="G-XXXXXXX" value={c().seo.googleAnalytics} onChange={(e) => updateSite((s) => { s.seo.googleAnalytics = e.currentTarget.value.trim(); })} />}</Field>
          <Field label={t("site-plausible")} hint={t("site-plausible-hint")}>{(id) => <input id={id} class="input" dir="ltr" placeholder="example.com" value={c().seo.plausible} onChange={(e) => updateSite((s) => { s.seo.plausible = e.currentTarget.value.trim(); })} />}</Field>
          <Field label={t("site-twitter")}>{(id) => <input id={id} class="input" dir="ltr" placeholder="@name" value={c().seo.twitter} onChange={(e) => updateSite((s) => { s.seo.twitter = e.currentTarget.value.trim(); })} />}</Field>
        </div>
        <Toggle label={t("site-noindex")} hint={t("site-noindex-hint")} checked={c().seo.noindex} onChange={(v) => updateSite((s) => { s.seo.noindex = v; })} />
      </section>
    </div>
  );
}
