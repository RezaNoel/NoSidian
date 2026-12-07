// How the site looks: theme, colors, fonts, sizes, page layout and which
// parts sit where, extra features, and custom CSS. Also imports the look of
// an existing Quartz site.
import { For, Show, createSignal } from "solid-js";
import { FileUp, GripVertical, Plus, X } from "lucide-solid";
import { t } from "../../i18n";
import {
  BODY_COMPONENTS, SIDE_COMPONENTS, SITE_FONTS, THEME_PRESETS, applyLayoutPreset, applyThemePreset,
  type LayoutPreset, type Palette, type SiteComponent, type SiteConfig,
} from "../../core/site/config";
import { importQuartz, replaceSite, siteConfig, updateSite } from "../../state/site";
import { toast } from "../../state/ui";
import { Field, Toggle } from "../controls";

type Area = "left" | "right" | "beforeBody" | "afterBody";
const AREAS: { id: Area; key: string; allowed: SiteComponent[] }[] = [
  { id: "left", key: "site-area-left", allowed: [...SIDE_COMPONENTS, "nav"] },
  { id: "right", key: "site-area-right", allowed: [...SIDE_COMPONENTS, "nav"] },
  { id: "beforeBody", key: "site-area-before", allowed: BODY_COMPONENTS },
  { id: "afterBody", key: "site-area-after", allowed: BODY_COMPONENTS },
];
const MAIN_COLORS: (keyof Palette)[] = ["light", "darkgray", "dark", "secondary", "lightgray"];
const MORE_COLORS: (keyof Palette)[] = ["gray", "tertiary", "highlight", "textHighlight"];
const isHex = (v: string) => /^#([0-9a-f]{6})$/i.test(v);

function ColorRow(props: { mode: "light" | "dark"; k: keyof Palette }) {
  const v = () => siteConfig().theme[props.mode][props.k];
  const set = (val: string) => updateSite((s) => { s.theme[props.mode][props.k] = val; s.theme.preset = "custom"; });
  return (
    <div class="site-color">
      <span class="site-color-name">{t(`site-color-${props.k}` as "site-color-light")}</span>
      <input type="color" class="color-input" aria-label={t(`site-color-${props.k}` as "site-color-light")} value={isHex(v()) ? v() : "#888888"} onInput={(e) => set(e.currentTarget.value)} />
      <input class="input site-color-text" dir="ltr" aria-label={t(`site-color-${props.k}` as "site-color-light")} value={v()} spellcheck={false} onChange={(e) => set(e.currentTarget.value.trim())} />
    </div>
  );
}

function AreaEditor(props: { area: (typeof AREAS)[number] }) {
  const list = () => siteConfig().layout[props.area.id];
  const [drag, setDrag] = createSignal<number | null>(null);
  const setList = (next: SiteComponent[]) => updateSite((s) => { s.layout[props.area.id] = next; });
  const move = (from: number, to: number) => {
    const next = [...list()];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    setList(next);
  };
  const free = () => props.area.allowed.filter((c) => !list().includes(c));
  return (
    <div class="site-area">
      <span class="site-area-name">{t(props.area.key as "site-area-left")}</span>
      <ul class="site-chips" aria-label={t(props.area.key as "site-area-left")}>
        <For each={list()} fallback={<li class="hint">{t("site-area-empty")}</li>}>
          {(c, i) => (
            <li
              class="site-chip"
              classList={{ dragging: drag() === i() }}
              draggable={true}
              onDragStart={(e) => { setDrag(i()); e.dataTransfer?.setData("text/plain", c); }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); const from = drag(); if (from !== null && from !== i()) move(from, i()); setDrag(null); }}
              onDragEnd={() => setDrag(null)}
              onKeyDown={(e) => {
                if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowLeft") && i() > 0) { e.preventDefault(); move(i(), i() - 1); }
                if (e.altKey && (e.key === "ArrowDown" || e.key === "ArrowRight") && i() < list().length - 1) { e.preventDefault(); move(i(), i() + 1); }
              }}
              tabindex="0"
              title={t("site-chip-move")}
            >
              <GripVertical aria-hidden="true" />
              <span>{t(`site-part-${c}` as "site-part-title")}</span>
              <button class="icon-btn sm" aria-label={t("site-chip-remove", { name: t(`site-part-${c}` as "site-part-title") })} onClick={() => setList(list().filter((x) => x !== c))}><X /></button>
            </li>
          )}
        </For>
      </ul>
      <Show when={free().length}>
        <label class="site-add-part">
          <Plus aria-hidden="true" />
          <select aria-label={t("site-part-add")} value="" onChange={(e) => { const v = e.currentTarget.value as SiteComponent; e.currentTarget.value = ""; if (v) setList([...list(), v]); }}>
            <option value="">{t("site-part-add")}</option>
            <For each={free()}>{(c) => <option value={c}>{t(`site-part-${c}` as "site-part-title")}</option>}</For>
          </select>
        </label>
      </Show>
    </div>
  );
}

function FontField(props: { k: "heading" | "body" | "code"; label: string }) {
  return (
    <Field label={props.label}>
      {(id) => (
        <>
          <input id={id} class="input" list="site-fonts" dir="ltr" value={siteConfig().theme.fonts[props.k]} placeholder={t("site-font-system")} onChange={(e) => updateSite((s) => { s.theme.fonts[props.k] = e.currentTarget.value.trim(); })} />
        </>
      )}
    </Field>
  );
}

export default function SiteDesign() {
  const c = siteConfig;
  let quartzInput: HTMLInputElement | undefined;

  const importFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    let cfgText = "";
    let layoutText = "";
    for (const f of [...files]) {
      const text = await f.text();
      if (/layout/i.test(f.name)) layoutText = text;
      else cfgText = text;
    }
    if (!cfgText) { toast(t("site-quartz-need-config"), true); return; }
    replaceSite(importQuartz(c() as SiteConfig, cfgText, layoutText));
    toast(t("site-quartz-done"));
  };

  return (
    <div class="site-section-list">
      <datalist id="site-fonts"><For each={SITE_FONTS}>{(f) => <option value={f} />}</For></datalist>

      <section class="card glass site-card">
        <h2 class="section-title">{t("site-theme")}</h2>
        <div class="site-presets" role="radiogroup" aria-label={t("site-theme")}>
          <For each={THEME_PRESETS}>
            {(p) => (
              <button role="radio" aria-checked={c().theme.preset === p.id} class="site-preset" onClick={() => updateSite((s) => { Object.assign(s, applyThemePreset(s, p.id)); })}>
                <span class="site-swatch" aria-hidden="true">
                  <span style={{ background: p.light.light }} /><span style={{ background: p.light.secondary }} /><span style={{ background: p.dark.light }} /><span style={{ background: p.dark.secondary }} />
                </span>
                <span>{t(`site-preset-${p.id}` as "site-preset-nosidian")}</span>
              </button>
            )}
          </For>
        </div>
        <fieldset class="field">
          <legend>{t("site-mode")}</legend>
          <div class="choice">
            <For each={["auto", "light", "dark"] as const}>
              {(m) => (
                <label>
                  <input type="radio" name="site-color-mode" checked={c().theme.mode === m} onChange={() => updateSite((s) => { s.theme.mode = m; })} />
                  <span>{t(`site-mode-color-${m}` as "site-mode-color-auto")}</span>
                </label>
              )}
            </For>
          </div>
        </fieldset>
        <div class="site-colors">
          <For each={["light", "dark"] as const}>
            {(mode) => (
              <div class="site-color-group">
                <h3 class="site-sub">{t(mode === "light" ? "site-colors-light" : "site-colors-dark")}</h3>
                <For each={MAIN_COLORS}>{(k) => <ColorRow mode={mode} k={k} />}</For>
                <details class="site-more">
                  <summary>{t("site-colors-more")}</summary>
                  <For each={MORE_COLORS}>{(k) => <ColorRow mode={mode} k={k} />}</For>
                </details>
              </div>
            )}
          </For>
        </div>
      </section>

      <section class="card glass site-card">
        <h2 class="section-title">{t("site-type")}</h2>
        <div class="site-grid-3">
          <FontField k="heading" label={t("site-font-heading")} />
          <FontField k="body" label={t("site-font-body")} />
          <FontField k="code" label={t("site-font-code")} />
        </div>
        <Toggle label={t("site-google-fonts")} hint={t("site-google-fonts-hint")} checked={c().theme.googleFonts} onChange={(v) => updateSite((s) => { s.theme.googleFonts = v; })} />
        <div class="site-grid-3">
          <Field label={t("site-font-size")}>
            {(id) => <div class="set-range"><input id={id} type="range" min="13" max="22" step="1" value={c().theme.fontSize} onInput={(e) => updateSite((s) => { s.theme.fontSize = Number(e.currentTarget.value); })} /><output for={id}>{c().theme.fontSize}px</output></div>}
          </Field>
          <Field label={t("site-width")}>
            {(id) => <div class="set-range"><input id={id} type="range" min="560" max="1200" step="20" value={c().layout.width} onInput={(e) => updateSite((s) => { s.layout.width = Number(e.currentTarget.value); })} /><output for={id}>{c().layout.width}px</output></div>}
          </Field>
          <Field label={t("site-radius")}>
            {(id) => <div class="set-range"><input id={id} type="range" min="0" max="20" step="1" value={c().theme.radius} onInput={(e) => updateSite((s) => { s.theme.radius = Number(e.currentTarget.value); })} /><output for={id}>{c().theme.radius}px</output></div>}
          </Field>
        </div>
      </section>

      <Show when={c().style === "garden"}>
      <section class="card glass site-card">
        <h2 class="section-title">{t("site-layout")}</h2>
        <div class="site-presets" role="radiogroup" aria-label={t("site-layout")}>
          <For each={["garden", "docs", "blog", "minimal"] as LayoutPreset[]}>
            {(l) => (
              <button role="radio" aria-checked={c().layout.preset === l} class="site-preset site-layout-preset" onClick={() => updateSite((s) => { Object.assign(s, applyLayoutPreset(s, l)); })}>
                <span class={`site-layout-pic ${l}`} aria-hidden="true"><i /><b /><i /></span>
                <span class="site-preset-text">
                  <strong>{t(`site-layout-${l}` as "site-layout-garden")}</strong>
                  <span class="hint">{t(`site-layout-${l}-hint` as "site-layout-garden-hint")}</span>
                </span>
              </button>
            )}
          </For>
        </div>
        <Toggle label={t("site-header")} hint={t("site-header-hint")} checked={c().layout.header} onChange={(v) => updateSite((s) => { s.layout.header = v; })} />
        <p class="hint">{t("site-parts-hint")}</p>
        <div class="site-areas">
          <For each={AREAS}>{(a) => <AreaEditor area={a} />}</For>
        </div>
      </section>

      <section class="card glass site-card">
        <h2 class="section-title">{t("site-features")}</h2>
        <Toggle label={t("site-f-popovers")} hint={t("site-f-popovers-hint")} checked={c().features.popovers} onChange={(v) => updateSite((s) => { s.features.popovers = v; })} />
        <Toggle label={t("site-f-global-graph")} checked={c().features.globalGraph} onChange={(v) => updateSite((s) => { s.features.globalGraph = v; })} />
        <Toggle label={t("site-f-tags")} checked={c().features.tagPages} onChange={(v) => updateSite((s) => { s.features.tagPages = v; })} />
        <Toggle label={t("site-f-folders")} checked={c().features.folderPages} onChange={(v) => updateSite((s) => { s.features.folderPages = v; })} />
        <Toggle label={t("site-f-dates")} checked={c().features.dates} onChange={(v) => updateSite((s) => { s.features.dates = v; })} />
        <Toggle label={t("site-f-reading")} checked={c().features.readingTime} onChange={(v) => updateSite((s) => { s.features.readingTime = v; })} />
        <Toggle label={t("site-f-rss")} checked={c().features.rss} onChange={(v) => updateSite((s) => { s.features.rss = v; })} />
        <Toggle label={t("site-f-sitemap")} hint={t("site-f-sitemap-hint")} checked={c().features.sitemap} onChange={(v) => updateSite((s) => { s.features.sitemap = v; })} />
      </section>

      </Show>
      <Show when={c().style === "website"}>
        <section class="card glass site-card">
          <h2 class="section-title">{t("site-layout")}</h2>
          <Field label={t("site-site-width")}>
            {(id) => <div class="set-range"><input id={id} type="range" min="880" max="1440" step="20" value={c().website.width} onInput={(e) => updateSite((s) => { s.website.width = Number(e.currentTarget.value); })} /><output for={id}>{c().website.width}px</output></div>}
          </Field>
          <fieldset class="field">
            <legend>{t("site-buttons")}</legend>
            <div class="choice">
              <For each={["rounded", "pill", "square"] as const}>
                {(v) => (
                  <label>
                    <input type="radio" name="site-buttons" checked={c().website.buttons === v} onChange={() => updateSite((s) => { s.website.buttons = v; })} />
                    <span>{t(`site-buttons-${v}` as "site-buttons-pill")}</span>
                  </label>
                )}
              </For>
            </div>
          </fieldset>
          <Toggle label={t("site-animations")} hint={t("site-animations-hint")} checked={c().website.animations} onChange={(v) => updateSite((s) => { s.website.animations = v; })} />
          <Toggle label={t("site-to-top")} checked={c().website.backToTop} onChange={(v) => updateSite((s) => { s.website.backToTop = v; })} />
        </section>
        <section class="card glass site-card">
          <h2 class="section-title">{t("site-features")}</h2>
          <Toggle label={t("site-f-tags")} checked={c().features.tagPages} onChange={(v) => updateSite((s) => { s.features.tagPages = v; })} />
          <Toggle label={t("site-f-dates")} checked={c().features.dates} onChange={(v) => updateSite((s) => { s.features.dates = v; })} />
          <Toggle label={t("site-f-reading")} checked={c().features.readingTime} onChange={(v) => updateSite((s) => { s.features.readingTime = v; })} />
          <Toggle label={t("site-f-popovers")} hint={t("site-f-popovers-hint")} checked={c().features.popovers} onChange={(v) => updateSite((s) => { s.features.popovers = v; })} />
          <Toggle label={t("site-f-rss")} checked={c().features.rss} onChange={(v) => updateSite((s) => { s.features.rss = v; })} />
          <Toggle label={t("site-f-sitemap")} hint={t("site-f-sitemap-hint")} checked={c().features.sitemap} onChange={(v) => updateSite((s) => { s.features.sitemap = v; })} />
        </section>
      </Show>

      <section class="card glass site-card">
        <h2 class="section-title">{t("site-quartz")}</h2>
        <div class="row wrap">
          <input ref={quartzInput} type="file" accept=".ts,.js,.mjs" multiple hidden onChange={(e) => { void importFiles(e.currentTarget.files); e.currentTarget.value = ""; }} />
          <button class="btn" onClick={() => quartzInput?.click()}><FileUp />{t("site-quartz-import")}</button>
          <span class="hint">{t("site-quartz-hint")}</span>
        </div>
      </section>
    </div>
  );
}
