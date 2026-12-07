// Pages of the "website" style: the list of pages, the sections of each page
// (landing hero, about, cards, blog posts, contact form and more), and the
// header, footer and social links around them. Every control is a plain
// field, toggle or list; nothing here needs code.
import { For, Show, createMemo, createSignal } from "solid-js";
import {
  AlignLeft, ArrowDown, ArrowUp, BarChart3, Briefcase, Code2, Copy, Eye, EyeOff, Flag, Gauge, HelpCircle, Images, LayoutGrid, LayoutList,
  Mail, Megaphone, Milestone, MoreHorizontal, Newspaper, NotebookText, PanelBottom, PanelTop, Plus, Quote, Rows3, Share2, Trash2, UserRound,
} from "lucide-solid";
import type { JSX } from "solid-js";
import { t } from "../../i18n";
import {
  SECTION_TYPES, SOCIAL_KINDS, blankItem, blankSection, newId,
  type SectionItem, type SectionType, type SiteConfig, type SiteLink, type SitePage, type SiteSection,
} from "../../core/site/config";
import { SECTION_ICONS, SOCIAL_NAMES } from "../../core/site/website";
import { siteConfig, updateSite } from "../../state/site";
import { askConfirm } from "../../state/ui";
import { openMenu } from "../ContextMenu";
import { Fold } from "./SiteFold";
import { Field, Toggle } from "../controls";
import { LinksEditor } from "./SiteContent";

type Key = Parameters<typeof t>[0];
const tk = (k: string) => t(k as Key);

/** Fields an item of each section type shows, and their labels. */
type ItemField = { key: keyof SectionItem; label: string; kind: "text" | "area" | "image" | "icon" | "url" };
const ITEM_FIELDS: Partial<Record<SectionType, ItemField[]>> = {
  features: [{ key: "meta", label: "site-f-icon", kind: "icon" }, { key: "title", label: "site-f-title", kind: "text" }, { key: "text", label: "site-f-text", kind: "area" }, { key: "url", label: "site-f-link", kind: "url" }, { key: "image", label: "site-f-image", kind: "image" }],
  stats: [{ key: "title", label: "site-f-value", kind: "text" }, { key: "text", label: "site-f-label", kind: "text" }],
  projects: [{ key: "title", label: "site-f-title", kind: "text" }, { key: "text", label: "site-f-text", kind: "area" }, { key: "image", label: "site-f-image", kind: "image" }, { key: "url", label: "site-f-link", kind: "url" }, { key: "meta", label: "site-f-tag-list", kind: "text" }],
  testimonials: [{ key: "text", label: "site-f-quote", kind: "area" }, { key: "title", label: "site-f-name", kind: "text" }, { key: "meta", label: "site-f-role", kind: "text" }, { key: "image", label: "site-f-photo", kind: "image" }],
  timeline: [{ key: "meta", label: "site-f-when", kind: "text" }, { key: "title", label: "site-f-title", kind: "text" }, { key: "text", label: "site-f-text", kind: "area" }, { key: "url", label: "site-f-link", kind: "url" }],
  skills: [{ key: "title", label: "site-f-skill", kind: "text" }, { key: "meta", label: "site-f-level", kind: "text" }],
  faq: [{ key: "title", label: "site-f-question", kind: "text" }, { key: "text", label: "site-f-answer", kind: "area" }],
  gallery: [{ key: "image", label: "site-f-image", kind: "image" }, { key: "title", label: "site-f-caption", kind: "text" }, { key: "url", label: "site-f-link", kind: "url" }],
};
const VARIANTS: Partial<Record<SectionType, string[]>> = {
  hero: ["center", "split"],
  about: ["image-start", "image-end"],
  features: ["cards", "plain"],
  posts: ["cards", "list"],
  skills: ["bars", "tags"],
};
const HAS_IMAGE: SectionType[] = ["hero", "about"];
const HAS_BUTTONS: SectionType[] = ["hero", "about", "text", "features", "projects", "cta"];
const HAS_COLUMNS: SectionType[] = ["features", "stats", "projects", "testimonials", "gallery"];
const NO_TEXT: SectionType[] = ["code", "gallery"];

/** One plain picture per section type, shown next to its name. */
const TYPE_ICON: Record<SectionType, () => JSX.Element> = {
  hero: () => <Flag />, about: () => <UserRound />, features: () => <LayoutGrid />, stats: () => <BarChart3 />, posts: () => <Newspaper />,
  projects: () => <Briefcase />, testimonials: () => <Quote />, timeline: () => <Milestone />, skills: () => <Gauge />, faq: () => <HelpCircle />,
  cta: () => <Megaphone />, contact: () => <Mail />, gallery: () => <Images />, text: () => <AlignLeft />, note: () => <NotebookText />, code: () => <Code2 />,
};

const move = <T,>(list: T[], from: number, to: number) => {
  const next = [...list];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
};

function MoveButtons(props: { index: number; count: number; onMove: (to: number) => void; label: string }) {
  return (
    <>
      <button class="icon-btn sm" disabled={props.index === 0} aria-label={t("site-move-up", { name: props.label })} title={t("site-move-up", { name: props.label })} onClick={() => props.onMove(props.index - 1)}><ArrowUp /></button>
      <button class="icon-btn sm" disabled={props.index >= props.count - 1} aria-label={t("site-move-down", { name: props.label })} title={t("site-move-down", { name: props.label })} onClick={() => props.onMove(props.index + 1)}><ArrowDown /></button>
    </>
  );
}

/** Text field that saves when it loses focus (so typing does not rebuild the site on every key). */
function TextField(props: { label: string; value: string; onChange: (v: string) => void; hint?: string; area?: boolean; rows?: number; ltr?: boolean; list?: string; placeholder?: string; code?: boolean }) {
  return (
    <Field label={props.label} hint={props.hint}>
      {(id) => props.area
        ? <textarea id={id} class="input" classList={{ "site-code": !!props.code }} dir={props.ltr ? "ltr" : "auto"} rows={props.rows ?? 3} spellcheck={!props.code} placeholder={props.placeholder} value={props.value} onChange={(e) => props.onChange(e.currentTarget.value)} />
        : <input id={id} class="input" dir={props.ltr ? "ltr" : "auto"} list={props.list} spellcheck={!props.ltr} placeholder={props.placeholder} value={props.value} onChange={(e) => props.onChange(props.ltr ? e.currentTarget.value.trim() : e.currentTarget.value)} />}
    </Field>
  );
}

function Select<T extends string>(props: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; hint?: string }) {
  return (
    <Field label={props.label} hint={props.hint}>
      {(id) => (
        <select id={id} value={props.value} onChange={(e) => props.onChange(e.currentTarget.value as T)}>
          <For each={props.options}>{(o) => <option value={o.value}>{o.label}</option>}</For>
        </select>
      )}
    </Field>
  );
}

function ItemsEditor(props: { type: SectionType; items: SectionItem[]; onChange: (items: SectionItem[]) => void }) {
  const fields = () => ITEM_FIELDS[props.type] ?? [];
  const set = (i: number, k: keyof SectionItem, v: string) => props.onChange(props.items.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  const name = (it: SectionItem, i: number) => it.title || it.text.slice(0, 40) || t("site-item-n", { n: i + 1 });
  return (
    <fieldset class="field site-items">
      <legend>{t("site-items")}</legend>
      <For each={props.items}>
        {(it, i) => (
          <div class="site-item">
            <div class="site-item-head">
              <strong dir="auto">{name(it, i())}</strong>
              <MoveButtons index={i()} count={props.items.length} label={name(it, i())} onMove={(to) => props.onChange(move(props.items, i(), to))} />
              <button class="icon-btn sm" aria-label={t("site-item-delete", { name: name(it, i()) })} title={t("site-item-delete", { name: name(it, i()) })} onClick={() => props.onChange(props.items.filter((_, j) => j !== i()))}><Trash2 /></button>
            </div>
            <div class="site-grid-2">
              <For each={fields()}>
                {(f) => (
                  <Show
                    when={f.kind !== "icon"}
                    fallback={<Select label={tk(f.label)} value={it.meta} options={[{ value: "", label: t("site-icon-none") }, ...SECTION_ICONS.map((x) => ({ value: x, label: tk(`site-icon-${x}`) }))]} onChange={(v) => set(i(), "meta", v)} />}
                  >
                    <div classList={{ "site-span-2": f.kind === "area" }}>
                      <TextField label={tk(f.label)} value={it[f.key]} area={f.kind === "area"} rows={2} ltr={f.kind === "url" || f.kind === "image"} list={f.kind === "image" ? "site-images" : undefined} placeholder={f.kind === "url" ? t("site-link-placeholder") : f.kind === "image" ? t("site-image-placeholder") : undefined} onChange={(v) => set(i(), f.key, v)} />
                    </div>
                  </Show>
                )}
              </For>
            </div>
          </div>
        )}
      </For>
      <button class="btn sm site-add" onClick={() => props.onChange([...props.items, blankItem()])}><Plus />{t("site-item-add")}</button>
    </fieldset>
  );
}

function SectionEditor(props: { page: SitePage; sec: SiteSection; index: number; published: string[] }) {
  const set = (fn: (s: SiteSection) => void) => updateSite((c) => {
    const p = c.website.pages.find((x) => x.id === props.page.id);
    const s = p?.sections.find((x) => x.id === props.sec.id);
    if (s) fn(s);
  });
  const setPage = (fn: (p: SitePage) => void) => updateSite((c) => { const p = c.website.pages.find((x) => x.id === props.page.id); if (p) fn(p); });
  const s = () => props.sec;
  const typeName = () => tk(`site-sec-${s().type}`);
  const label = () => s().title || typeName();
  const remove = async () => {
    if (await askConfirm(t("site-sec-delete-ask", { name: label() }), "", t("action-delete"))) setPage((p) => { p.sections = p.sections.filter((x) => x.id !== props.sec.id); });
  };
  const duplicate = () => setPage((p) => {
    const i = p.sections.findIndex((x) => x.id === props.sec.id);
    if (i >= 0) p.sections.splice(i + 1, 0, { ...JSON.parse(JSON.stringify(p.sections[i])) as SiteSection, id: newId("s") });
  });
  return (
    <div class="site-sec" classList={{ hidden: s().hidden }}>
    <details>
      <summary>
        <span class="site-sec-icon" aria-hidden="true">{TYPE_ICON[s().type]?.()}</span>
        <span class="site-sec-name">
          <strong dir="auto">{label()}</strong>
          <span class="hint">{typeName()}{s().hidden ? ` · ${t("site-sec-hidden")}` : ""}</span>
        </span>
      </summary>
      <div class="site-sec-body">
        <Show when={s().type !== "cta"}>
          <TextField label={t("site-f-eyebrow")} hint={t("site-f-eyebrow-hint")} value={s().subtitle} onChange={(v) => set((x) => { x.subtitle = v; })} />
        </Show>
        <TextField label={t("site-f-heading")} value={s().title} onChange={(v) => set((x) => { x.title = v; })} />
        <Show when={!NO_TEXT.includes(s().type)}>
          <TextField label={t("site-f-body")} hint={t("site-f-body-hint")} area rows={4} value={s().text} onChange={(v) => set((x) => { x.text = v; })} />
        </Show>
        <Show when={HAS_IMAGE.includes(s().type) || s().background === "image"}>
          <TextField label={t("site-f-image")} hint={t("site-f-image-hint")} ltr list="site-images" placeholder={t("site-image-placeholder")} value={s().image} onChange={(v) => set((x) => { x.image = v; })} />
        </Show>
        <Show when={s().type === "posts"}>
          <Field label={t("site-f-count")}>
            {(id) => <div class="set-range"><input id={id} type="range" min="1" max="12" value={s().count} onInput={(e) => set((x) => { x.count = Number(e.currentTarget.value); })} /><output for={id}>{s().count}</output></div>}
          </Field>
        </Show>
        <Show when={s().type === "note"}>
          <Select label={t("site-f-note")} hint={t("site-f-note-hint")} value={s().note} options={[{ value: "", label: t("site-f-note-choose") }, ...props.published.map((p) => ({ value: p, label: p.replace(/\.md$/i, "") }))]} onChange={(v) => set((x) => { x.note = v; })} />
        </Show>
        <Show when={s().type === "contact"}>
          <Toggle label={t("site-form")} hint={t("site-form-hint")} checked={s().form.enabled} onChange={(v) => set((x) => { x.form.enabled = v; })} />
          <Show when={s().form.enabled && !s().form.endpoint.trim() && !s().form.email.trim()}><p class="hint site-warn" role="note">{t("site-form-needs")}</p></Show>
          <TextField label={t("site-form-endpoint")} hint={t("site-form-endpoint-hint")} ltr placeholder="https://formspree.io/f/..." value={s().form.endpoint} onChange={(v) => set((x) => { x.form.endpoint = v; })} />
          <div class="site-grid-2">
            <TextField label={t("site-f-email")} ltr value={s().form.email} onChange={(v) => set((x) => { x.form.email = v; })} />
            <TextField label={t("site-f-phone")} ltr value={s().form.phone} onChange={(v) => set((x) => { x.form.phone = v; })} />
          </div>
          <TextField label={t("site-f-address")} value={s().form.address} onChange={(v) => set((x) => { x.form.address = v; })} />
        </Show>
        <Show when={s().type === "code"}>
          <Select label={t("site-code-framework")} value={s().code.framework} options={[{ value: "none", label: t("site-code-plain") }, { value: "react", label: "React" }, { value: "vue", label: "Vue" }]} onChange={(v) => set((x) => { x.code.framework = v; })} />
          <p class="hint">{tk(`site-code-sec-hint-${s().code.framework}`)}</p>
          <TextField label="HTML" area rows={5} ltr code value={s().code.html} onChange={(v) => set((x) => { x.code.html = v; })} />
          <TextField label="CSS" area rows={4} ltr code value={s().code.css} onChange={(v) => set((x) => { x.code.css = v; })} />
          <TextField label={s().code.framework === "react" ? "JSX" : "JavaScript"} area rows={6} ltr code value={s().code.js} onChange={(v) => set((x) => { x.code.js = v; })} />
        </Show>
        <Show when={ITEM_FIELDS[s().type]}>
          <ItemsEditor type={s().type} items={s().items} onChange={(items) => set((x) => { x.items = items; })} />
        </Show>
        <Show when={HAS_BUTTONS.includes(s().type)}>
          <LinksEditor label={t("site-f-buttons")} hint={t("site-f-buttons-hint")} links={s().buttons} addLabel={t("site-button-add")} onChange={(l: SiteLink[]) => set((x) => { x.buttons = l; })} />
        </Show>
        <details class="site-more">
          <summary>{t("site-sec-look")}</summary>
          <div class="site-grid-2">
            <Show when={VARIANTS[s().type]}>
              <Select label={t("site-f-variant")} value={s().variant || VARIANTS[s().type]![0]} options={VARIANTS[s().type]!.map((v) => ({ value: v, label: tk(`site-variant-${v}`) }))} onChange={(v) => set((x) => { x.variant = v; })} />
            </Show>
            <Select label={t("site-f-background")} value={s().background} options={(["none", "soft", "accent", "image"] as const).map((v) => ({ value: v, label: tk(`site-bg-${v}`) }))} onChange={(v) => set((x) => { x.background = v; })} />
            <Select label={t("site-f-align")} value={s().align} options={(["start", "center"] as const).map((v) => ({ value: v, label: tk(`site-align-${v}`) }))} onChange={(v) => set((x) => { x.align = v; })} />
            <Show when={HAS_COLUMNS.includes(s().type)}>
              <Select label={t("site-f-columns")} value={String(s().columns) as "3"} options={(["1", "2", "3", "4"] as const).map((v) => ({ value: v, label: v }))} onChange={(v) => set((x) => { x.columns = Number(v); })} />
            </Show>
            <TextField label={t("site-f-anchor")} hint={t("site-f-anchor-hint")} ltr value={s().anchor} onChange={(v) => set((x) => { x.anchor = v; })} />
          </div>
        </details>
      </div>
    </details>
      <div class="site-sec-tools" role="toolbar" aria-label={label()}>
        <MoveButtons index={props.index} count={props.page.sections.length} label={label()} onMove={(to) => setPage((p) => { p.sections = move(p.sections, props.index, to); })} />
        <button class="icon-btn sm" aria-label={t("more-actions")} title={t("more-actions")} aria-haspopup="menu" onClick={(e) => openMenu(e, [
          { label: s().hidden ? t("site-sec-show", { name: label() }) : t("site-sec-hide", { name: label() }), icon: s().hidden ? <Eye /> : <EyeOff />, run: () => set((x) => { x.hidden = !x.hidden; }) },
          { label: t("site-sec-copy", { name: label() }), icon: <Copy />, run: duplicate },
          { label: t("site-sec-delete", { name: label() }), icon: <Trash2 />, danger: true, sep: true, run: () => void remove() },
        ])}><MoreHorizontal /></button>
      </div>
    </div>
  );
}

export default function SitePages(props: { published: string[]; images: string[] }) {
  const c = siteConfig;
  const W = () => c().website;
  const [current, setCurrent] = createSignal("");
  const page = createMemo(() => W().pages.find((p) => p.id === current()) ?? W().pages[0]);
  const setPage = (fn: (p: SitePage) => void) => updateSite((s) => { const p = s.website.pages.find((x) => x.id === page()?.id); if (p) fn(p); });
  const setW = (fn: (w: SiteConfig["website"]) => void) => updateSite((s) => fn(s.website));
  const addPage = () => {
    const id = newId("p");
    const n = W().pages.length;
    updateSite((s) => { s.website.pages.push({ id, slug: `page-${n}`, title: t("site-page-new"), menu: true, sections: [{ ...blankSection("text"), title: t("site-page-new") }] }); });
    setCurrent(id);
  };
  const removePage = async () => {
    const p = page();
    if (!p || !p.slug) return;
    if (!(await askConfirm(t("site-page-delete-ask", { name: p.title || p.slug }), t("site-page-delete-body"), t("action-delete")))) return;
    updateSite((s) => { s.website.pages = s.website.pages.filter((x) => x.id !== p.id); });
    setCurrent("");
  };
  const addSection = (type: SectionType) => setPage((p) => { p.sections.push({ ...blankSection(type), title: tk(`site-sec-${type}`) }); });
  const slugOk = (v: string) => v.trim().replace(/^\/+|\/+$/g, "").toLowerCase().replace(/\s+/g, "-").replace(/[^\p{L}\p{N}\p{M}/._-]/gu, "");

  return (
    <div class="site-section-list">
      <datalist id="site-images"><For each={props.images}>{(f) => <option value={f} />}</For></datalist>

      <Fold id="site-pages-list" icon={<LayoutList />} title={t("site-pages-list")} open>
        <div class="site-page-tabs" role="tablist" aria-label={t("site-pages-list")}>
          <For each={W().pages}>
            {(p) => <button role="tab" aria-selected={page()?.id === p.id} onClick={() => setCurrent(p.id)}><span dir="auto">{p.title || p.slug || t("site-home-page")}</span></button>}
          </For>
          <button class="site-page-add" onClick={addPage}><Plus aria-hidden="true" />{t("site-page-add")}</button>
        </div>
        <Show when={page()}>
          {(p) => (
            <details class="site-more site-page-form">
              <summary>{t("site-page-settings", { name: p().title || t("site-home-page") })}</summary>
              <div class="site-grid-2">
                <TextField label={t("site-page-title")} value={p().title} onChange={(v) => setPage((x) => { x.title = v; })} />
                <Show when={p().slug !== ""} fallback={<Field label={t("site-page-address")} hint={t("site-page-home-hint")}>{(id) => <input id={id} class="input" dir="ltr" value="/" disabled />}</Field>}>
                  <TextField label={t("site-page-address")} hint={t("site-page-address-hint")} ltr value={p().slug} onChange={(v) => setPage((x) => { x.slug = slugOk(v) || x.slug; })} />
                </Show>
              </div>
              <Toggle label={t("site-page-menu")} checked={p().menu} onChange={(v) => setPage((x) => { x.menu = v; })} />
              <div class="row wrap">
                <Show when={W().pages.indexOf(p()) > 0}>
                  <MoveButtons index={W().pages.indexOf(p())} count={W().pages.length} label={p().title} onMove={(to) => { if (to > 0) updateSite((s) => { s.website.pages = move(s.website.pages, s.website.pages.findIndex((x) => x.id === p().id), to); }); }} />
                  <button class="btn sm" onClick={() => void removePage()}><Trash2 />{t("site-page-delete")}</button>
                </Show>
              </div>
            </details>
          )}
        </Show>
      </Fold>

      <Show when={page()}>
        {(p) => (
          <Fold id="site-sections" icon={<Rows3 />} title={t("site-sections-of", { name: p().title || t("site-home-page") })} open>
            <p class="hint">{t("site-sections-hint")}</p>
            <div class="site-secs">
              <For each={p().sections} fallback={<p class="empty">{t("site-sections-none")}</p>}>
                {(sec, i) => <SectionEditor page={p()} sec={sec} index={i()} published={props.published} />}
              </For>
            </div>
            <label class="site-add-part site-add-sec">
              <Plus aria-hidden="true" />
              <select aria-label={t("site-sec-add")} value="" onChange={(e) => { const v = e.currentTarget.value as SectionType; e.currentTarget.value = ""; if (v) addSection(v); }}>
                <option value="">{t("site-sec-add")}</option>
                <For each={SECTION_TYPES}>{(x) => <option value={x}>{tk(`site-sec-${x}`)} · {tk(`site-sec-${x}-hint`)}</option>}</For>
              </select>
            </label>
          </Fold>
        )}
      </Show>

      <Fold id="site-header-title" icon={<PanelTop />} title={t("site-header-title")}>
        <TextField label={t("site-logo")} hint={t("site-logo-hint")} ltr list="site-images" placeholder={t("site-image-placeholder")} value={W().header.logo} onChange={(v) => setW((w) => { w.header.logo = v; })} />
        <Toggle label={t("site-logo-title")} checked={W().header.showTitle} onChange={(v) => setW((w) => { w.header.showTitle = v; })} />
        <Toggle label={t("site-sticky")} hint={t("site-sticky-hint")} checked={W().header.sticky} onChange={(v) => setW((w) => { w.header.sticky = v; })} />
        <Toggle label={t("site-clear-header")} hint={t("site-clear-header-hint")} checked={W().header.transparent} onChange={(v) => setW((w) => { w.header.transparent = v; })} />
        <Toggle label={t("site-header-search")} checked={W().header.search} onChange={(v) => setW((w) => { w.header.search = v; })} />
        <Toggle label={t("site-header-theme")} checked={W().header.themeToggle} onChange={(v) => setW((w) => { w.header.themeToggle = v; })} />
        <div class="site-grid-2">
          <TextField label={t("site-cta-label")} hint={t("site-cta-hint")} value={W().header.cta.label} onChange={(v) => setW((w) => { w.header.cta.label = v; })} />
          <TextField label={t("site-cta-link")} ltr placeholder={t("site-link-placeholder")} value={W().header.cta.url} onChange={(v) => setW((w) => { w.header.cta.url = v; })} />
        </div>
        <LinksEditor label={t("site-menu-extra")} hint={t("site-menu-extra-hint")} links={c().nav} onChange={(l) => updateSite((s) => { s.nav = l; })} />
      </Fold>

      <Fold id="site-footer-title" icon={<PanelBottom />} title={t("site-footer-title")}>
        <TextField label={t("site-footer-about")} area rows={2} value={W().footer.about} onChange={(v) => setW((w) => { w.footer.about = v; })} />
        <TextField label={t("site-copyright")} hint={t("site-copyright-hint")} value={W().footer.copyright} placeholder={`© [year] ${c().author || c().title}`} onChange={(v) => setW((w) => { w.footer.copyright = v; })} />
        <Toggle label={t("site-footer-menu")} checked={W().footer.menu} onChange={(v) => setW((w) => { w.footer.menu = v; })} />
        <Toggle label={t("site-footer-social")} checked={W().footer.social} onChange={(v) => setW((w) => { w.footer.social = v; })} />
        <LinksEditor label={t("site-footer-links")} hint={t("site-footer-links-hint")} links={c().footer.links} onChange={(l) => updateSite((s) => { s.footer.links = l; })} />
        <TextField label={t("site-footer-text")} value={c().footer.text} onChange={(v) => updateSite((s) => { s.footer.text = v; })} />
      </Fold>

      <Fold id="site-social" icon={<Share2 />} title={t("site-social")}>
        <p class="hint">{t("site-social-hint")}</p>
        <For each={W().social}>
          {(x, i) => (
            <div class="site-link-row">
              <select aria-label={t("site-social-kind")} value={x.kind} onChange={(e) => setW((w) => { w.social[i()].kind = e.currentTarget.value; })}>
                <For each={SOCIAL_KINDS}>{(k) => <option value={k}>{["email", "phone", "rss", "website"].includes(k) ? tk(`site-social-${k}`) : SOCIAL_NAMES[k] ?? k}</option>}</For>
              </select>
              <input class="input" dir="ltr" aria-label={t("site-link-url")} placeholder={x.kind === "email" ? "name@example.com" : "https://"} value={x.url} onChange={(e) => setW((w) => { w.social[i()].url = e.currentTarget.value.trim(); })} />
              <button class="icon-btn sm" aria-label={t("action-delete")} title={t("action-delete")} onClick={() => setW((w) => { w.social.splice(i(), 1); })}><Trash2 /></button>
            </div>
          )}
        </For>
        <button class="btn sm site-add" onClick={() => setW((w) => { w.social.push({ kind: "github", url: "" }); })}><Plus />{t("site-social-add")}</button>
      </Fold>
    </div>
  );
}
