// Settings › Appearance › Note style: pick a ready style, then mix parts of
// other styles into it (heading font from one, lists from another...) and add
// a few touches. A sample shows the result as it will look in notes.
import { For, Show, createMemo, createSignal } from "solid-js";
import { ChevronDown, ChevronRight, RotateCcw } from "lucide-solid";
import { t, type MessageKey } from "../../i18n";
import { STYLE_PARTS, STYLE_TOUCHES, TYPE_STYLES, mixedStyle, type StylePart } from "../../core/typeStyles";
import { pref, setPref } from "../../state/prefs";

const styleName = (id: string) => t(`type-style-${id}` as MessageKey);
const setMix = (key: string, value: string) => {
  const next = { ...pref("noteStyleMix") };
  if (value) next[key] = value; else delete next[key];
  setPref("noteStyleMix", next);
};

/** Matched heading and text faces, each tile drawn in its own style; below, the mixer. */
export function TypeStylePicker() {
  const [open, setOpen] = createSignal(Object.keys(pref("noteStyleMix")).length > 0);
  const mix = () => pref("noteStyleMix");
  const mixed = createMemo(() => mixedStyle(pref("typeStyle"), mix()));
  const touched = () => Object.keys(mix()).length;
  return (
    <div class="set-block">
      <span class="set-label"><span>{t("type-style")}</span><small>{t("type-style-hint")}</small></span>
      <div class="type-grid" role="radiogroup" aria-label={t("type-style")}>
        <For each={TYPE_STYLES}>
          {(s) => (
            <button role="radio" aria-checked={pref("typeStyle") === s.id} class="type-tile" onClick={() => setPref("typeStyle", s.id)}
              style={{ "--tile-h": s.heading || "var(--font-ui)", "--tile-b": s.body || "var(--font-ui)", "--tile-accent": s.vars["--h1-color"] ?? "var(--text-primary)" }}>
              <span class="type-sample" aria-hidden="true">
                <b>{t("type-sample-heading")}</b>
                <i class="type-rule" style={{ "border-block-end": s.vars["--h1-rule"] ?? s.vars["--h2-rule"] ?? "1px solid var(--border)", "inline-size": s.vars["--h1-rule-width"] ?? "100%" }} />
                <span>{t("type-sample-text")}</span>
                <span class="type-bullet"><em style={{ color: s.vars["--bullet-color"] ?? "var(--text-muted)" }}>{(s.vars["--bullet"] ?? "'•'").replace(/'/g, "")}</em>{t("type-sample-item")}</span>
              </span>
              <span class="type-name">{styleName(s.id)}</span>
            </button>
          )}
        </For>
      </div>

      <button class="ns-toggle" aria-expanded={open()} onClick={() => setOpen(!open())}>
        {open() ? <ChevronDown aria-hidden="true" /> : <ChevronRight class="flip-rtl" aria-hidden="true" />}
        <span>{t("ns-customize")}</span>
        <Show when={touched()}><span class="count">{touched()}</span></Show>
      </button>
      <Show when={open()}>
        <div class="ns-studio">
          <div class="ns-controls">
            <p class="hint">{t("ns-mix-hint")}</p>
            <For each={STYLE_PARTS}>
              {(part: StylePart) => (
                <label class="ns-row">
                  <span>{t(`ns-part-${part}` as MessageKey)}</span>
                  <select class="select sm" value={mix()[part] ?? ""} onChange={(e) => setMix(part, e.currentTarget.value)}>
                    <option value="">{t("ns-same", { name: styleName(pref("typeStyle")) })}</option>
                    <For each={TYPE_STYLES.filter((x) => x.id !== pref("typeStyle"))}>{(x) => <option value={x.id}>{styleName(x.id)}</option>}</For>
                  </select>
                </label>
              )}
            </For>
            <div class="ns-row">
              <span>{t("ns-heading-color")}</span>
              <div class="segmented compact" role="radiogroup" aria-label={t("ns-heading-color")}>
                <For each={STYLE_TOUCHES.headingColor}>{(v) => (
                  <button role="radio" aria-checked={(mix().headingColor ?? "") === v} onClick={() => setMix("headingColor", v)}>{t(`ns-color-${v || "style"}` as MessageKey)}</button>
                )}</For>
              </div>
            </div>
            <div class="ns-row">
              <span>{t("ns-heading-align")}</span>
              <div class="segmented compact" role="radiogroup" aria-label={t("ns-heading-align")}>
                <For each={STYLE_TOUCHES.headingAlign}>{(v) => (
                  <button role="radio" aria-checked={(mix().headingAlign ?? "") === v} onClick={() => setMix("headingAlign", v)}>{t(`ns-align-${v || "style"}` as MessageKey)}</button>
                )}</For>
              </div>
            </div>
            <div class="ns-row">
              <span>{t("ns-quote-look")}</span>
              <div class="segmented compact" role="radiogroup" aria-label={t("ns-quote-look")}>
                <For each={STYLE_TOUCHES.quoteLook}>{(v) => (
                  <button role="radio" aria-checked={(mix().quoteLook ?? "") === v} onClick={() => setMix("quoteLook", v)}>{t(`ns-quote-${v || "style"}` as MessageKey)}</button>
                )}</For>
              </div>
            </div>
            <div class="ns-row">
              <span>{t("ns-bullet")}</span>
              <div class="ns-bullets" role="radiogroup" aria-label={t("ns-bullet")}>
                <For each={STYLE_TOUCHES.bullet}>{(v) => (
                  <button role="radio" class="ns-bullet" aria-checked={(mix().bullet ?? "") === v} title={v ? v : t("ns-color-style")} onClick={() => setMix("bullet", v)}>{v || t("ns-auto")}</button>
                )}</For>
              </div>
            </div>
            <button class="btn sm" disabled={!touched()} onClick={() => setPref("noteStyleMix", {})}><RotateCcw aria-hidden="true" />{t("ns-reset")}</button>
          </div>
          <div class="ns-preview reader markdown-body" aria-label={t("ns-preview")} style={{ ...mixed().vars, "--font-heading": mixed().heading || "var(--font-ui)", "font-family": mixed().body || "var(--font-ui)" }}>
            <h1>{t("type-sample-heading")}</h1>
            <p>{t("ns-sample-text")}</p>
            <h2>{t("ns-sample-sub")}</h2>
            <ul><li>{t("type-sample-item")}</li><li>{t("ns-sample-item2")}</li></ul>
            <blockquote><p>{t("ns-sample-quote")}</p></blockquote>
          </div>
        </div>
      </Show>
    </div>
  );
}
