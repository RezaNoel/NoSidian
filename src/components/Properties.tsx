import { backend } from "../backend";
// YAML front matter as an editable properties table above the note. Each
// property has a type (text, number, checkbox, date, list, tags, link, URL,
// image), picked from the icon beside its name and remembered per vault. The
// same menu gives a property name its own icon and colour.
import { For, Match, Show, Switch, createMemo, createResource, createRoot, createSignal, type JSX } from "solid-js";
import { Dynamic } from "solid-js/web";
import { Calendar, CheckSquare, ChevronDown, ChevronRight, FileSymlink, Files, Globe, Hash, Image as ImageIcon, List, Palette, Plus, RotateCcw, Sigma, Tags, Type, X } from "lucide-solid";
import { t } from "../i18n";
import { blobUrl } from "../lib/attachments";
import { parseProps, withProps, type Prop } from "../lib/frontmatter";
import { resolveLink } from "../lib/markdown";
import { vaultDoc } from "../state/persist";
import { attachFolder, copyDroppedFiles } from "../state/dropFiles";
import { contents, markdownPaths, openNote, setContent } from "../state/vault";
import { openMenu } from "./ContextMenu";
import { ColorRow, ENTRY_ICONS, IconPicker } from "./EntryStyle";
import { Modal } from "./Modal";

export type PropType = "text" | "number" | "checkbox" | "date" | "list" | "tags" | "link" | "links" | "url" | "image";
const TYPES: PropType[] = ["text", "number", "checkbox", "date", "list", "tags", "link", "links", "url", "image"];
const ICON: Record<PropType, () => JSX.Element> = {
  text: () => <Type />, number: () => <Sigma />, checkbox: () => <CheckSquare />, date: () => <Calendar />, list: () => <List />,
  tags: () => <Tags />, link: () => <FileSymlink />, links: () => <Files />, url: () => <Globe />, image: () => <ImageIcon />,
};
/** Key a new property of each type starts with. */
const NEW_KEY: Record<PropType, string> = {
  text: "property", number: "number", checkbox: "done", date: "date", list: "list", tags: "tags", link: "parent", links: "related", url: "source", image: "cover",
};

/** Property types chosen by the person, by property name, for the whole vault. */
const propTypes = vaultDoc<Record<string, PropType>>("prop-types", () => ({}));

/** Icon and colour chosen for a property name, for the whole vault; without one the type's icon shows. */
type PropLook = { icon?: string; color?: string };
const propLooks = vaultDoc<Record<string, PropLook>>("prop-icons", () => ({}));

function setLook(key: string, patch: { icon?: string | null; color?: string | null }) {
  propLooks.update((m) => {
    const cur: PropLook = { ...(m[key] ?? {}) };
    if (patch.icon !== undefined) { if (patch.icon) cur.icon = patch.icon; else delete cur.icon; }
    if (patch.color !== undefined) { if (patch.color) cur.color = patch.color; else delete cur.color; }
    if (!cur.icon && !cur.color) delete m[key];
    else m[key] = cur;
  });
}

/** The icon a property shows: the one chosen for its name, else its type's icon. */
function PropIcon(props: { p: Prop }) {
  const look = () => propLooks.state[props.p.key];
  const custom = () => (look()?.icon ? ENTRY_ICONS[look()!.icon!] : undefined);
  return (
    <span class="prop-glyph" style={{ color: look()?.color }}>
      <Show when={custom()} fallback={ICON[typeOf(props.p)]()}>{(I) => <Dynamic component={I()} />}</Show>
    </span>
  );
}

const lookDlg = createRoot(() => createSignal<{ key: string; type: PropType } | null>(null));

/** Pick an icon and colour for every property with this name. */
export function PropIconDialog() {
  return (
    <Show when={lookDlg[0]()}>
      {(at) => {
        const look = () => propLooks.state[at().key] ?? {};
        const preview = () => (look().icon ? ENTRY_ICONS[look().icon!] : undefined);
        return (
          <Modal title={t("props-icon-title")} onClose={() => lookDlg[1](null)}>
            <div class="entry-style">
              <div class="entry-preview" aria-hidden="true">
                <span class="entry-preview-row">
                  <span class="entry-preview-icon" style={{ color: look().color ?? "var(--text-muted)" }}>
                    <Show when={preview()} fallback={ICON[at().type]()}>{(I) => <Dynamic component={I()} />}</Show>
                  </span>
                  <span dir="auto">{at().key}</span>
                </span>
              </div>
              <p class="hint">{t("props-icon-hint", { name: at().key })}</p>
              <div class="entry-section">
                <h3 class="section-title">{t("entry-style-color")}</h3>
                <ColorRow value={look().color} onPick={(c) => setLook(at().key, { color: c })} />
              </div>
              <div class="entry-section">
                <IconPicker value={look().icon} color={look().color} onPick={(id) => setLook(at().key, { icon: id })} />
              </div>
              <div class="dialog-actions">
                <button class="btn" disabled={!look().icon && !look().color} onClick={() => setLook(at().key, { icon: null, color: null })}>{t("entry-style-reset")}</button>
                <button class="btn primary" onClick={() => lookDlg[1](null)}>{t("action-done")}</button>
              </div>
            </div>
          </Modal>
        );
      }}
    </Show>
  );
}

const IMG = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i;
const linkOf = (v: string) => v.replace(/^\[\[|\]\]$/g, "").split("|")[0].trim();

/** The type a value most likely has, when none was chosen. */
function guessType(p: Prop): PropType {
  if (Array.isArray(p.value)) return p.key === "tags" || p.key === "tag" ? "tags" : p.value.length && p.value.every((x) => /^\[\[.+\]\]$/.test(x.trim())) ? "links" : "list";
  const v = p.value.trim();
  if (/^(true|false)$/i.test(v)) return "checkbox";
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return "date";
  if (/^-?\d+(\.\d+)?$/.test(v)) return "number";
  if (/^\[\[.+\]\]$/.test(v)) return IMG.test(linkOf(v)) ? "image" : "link";
  if (/^https?:\/\//i.test(v)) return IMG.test(v) ? "image" : "url";
  return "text";
}
export const typeOf = (p: Prop): PropType => propTypes.state[p.key] ?? guessType(p);

/** Convert a value when its type changes, so nothing is lost. */
function convert(value: Prop["value"], to: PropType): Prop["value"] {
  const flat = Array.isArray(value) ? value.join(", ") : value;
  if (to === "links") return (Array.isArray(value) ? value : flat.split(",")).map((x) => x.trim()).filter(Boolean).map((x) => (/^\[\[/.test(x) ? x : `[[${x}]]`));
  if (to === "list" || to === "tags") return Array.isArray(value) ? value : flat.split(",").map((s) => s.trim().replace(to === "tags" ? /^#/ : /^$/, "")).filter(Boolean);
  if (to === "checkbox") return /^(true|yes|1|x)$/i.test(flat.trim()) ? "true" : "false";
  if (to === "number") { const n = parseFloat(flat); return Number.isFinite(n) ? String(n) : ""; }
  if (to === "date") return /^\d{4}-\d{2}-\d{2}/.test(flat) ? flat.slice(0, 10) : "";
  if (to === "link" || to === "image") return flat && !/^\[\[/.test(flat) && !/^https?:/i.test(flat) ? `[[${flat}]]` : flat;
  return flat;
}

function pickImage(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      const [path] = await copyDroppedFiles([f], attachFolder(), true);
      resolve(path ?? null);
    };
    input.click();
  });
}

function ImageValue(props: { value: string; readOnly?: boolean; onChange: (v: string) => void }) {
  const src = () => (/^https?:/i.test(props.value) ? props.value : linkOf(props.value));
  const [url] = createResource(src, (s) => (/^https?:/i.test(s) ? Promise.resolve(s) : blobUrl(s).catch(() => "")));
  return (
    <span class="prop-value prop-image">
      <Show when={url()}>{(u) => <img src={u()} alt="" />}</Show>
      <Show when={!props.readOnly}>
        <button class="btn sm" onClick={async () => { const p = await pickImage(); if (p) props.onChange(`[[${p}]]`); }}><ImageIcon />{t("props-choose-image")}</button>
        <Show when={props.value}><button class="icon-btn sm" aria-label={t("action-delete")} onClick={() => props.onChange("")}><X /></button></Show>
      </Show>
    </span>
  );
}

/** Searchable list of notes under `anchor`; `pick` gets the note's link text (path without .md). */
export function pickNote(anchor: HTMLElement, pick: (target: string) => void, except: string[] = []) {
  const r = anchor.getBoundingClientRect();
  const skip = new Set(except.map((x) => x.toLowerCase()));
  const items = markdownPaths()
    .map((p) => p.replace(/\.md$/i, ""))
    .filter((p) => !skip.has(p.toLowerCase()) && !skip.has(p.split("/").pop()!.toLowerCase()))
    .sort((a, b) => a.split("/").pop()!.localeCompare(b.split("/").pop()!))
    .map((p) => ({ label: p, run: () => pick(p) }));
  if (!items.length) return;
  openMenu({ clientX: r.left, clientY: r.bottom + 4 }, items, { listbox: true, search: true, anchorTop: r.top - 4, minWidth: Math.max(240, r.width) });
}

/** Several linked notes: chips that open the note, and a button that searches notes to add. */
function LinksValue(props: { values: string[]; readOnly?: boolean; label: string; onChange: (v: string[]) => void }) {
  const targets = () => props.values.map(linkOf).filter(Boolean);
  return (
    <span class="prop-value prop-links">
      <For each={targets()}>{(v, j) => {
        const path = () => resolveLink(v, markdownPaths());
        return (
          <span class="prop-chip prop-note" classList={{ missing: !path() }}>
            <button class="link-btn" dir="auto" title={v} onClick={() => path() && openNote(path()!)}>{v.split("/").pop()}</button>
            <Show when={!props.readOnly}><button class="icon-btn xs" aria-label={`${t("action-delete")}: ${v}`} onClick={() => props.onChange(props.values.filter((_, k) => k !== j()))}><X /></button></Show>
          </span>
        );
      }}</For>
      <Show when={!props.readOnly}>
        <button class="prop-add-link" aria-label={`${t("props-link-note")}: ${props.label}`} onClick={(e) => pickNote(e.currentTarget, (target) => props.onChange([...props.values, `[[${target}]]`]), targets())}>
          <Plus aria-hidden="true" />{targets().length ? "" : t("props-link-note")}
        </button>
      </Show>
    </span>
  );
}

const [collapsed, setCollapsed] = createSignal(false);

export function Properties(props: { path: string; readOnly?: boolean }) {
  const list = createMemo(() => parseProps(contents[props.path] ?? ""));
  const save = (next: Prop[]) => setContent(props.path, withProps(contents[props.path] ?? "", next));
  const update = (i: number, patch: Partial<Prop>) => save(list().map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const setType = (i: number, ty: PropType) => {
    const p = list()[i];
    propTypes.update((m) => { m[p.key] = ty; });
    update(i, { value: convert(p.value, ty) });
  };
  /** Add a property: pick its type first, then it starts with a fitting name, ready to rename. */
  const addMenu = (e: MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    openMenu({ clientX: r.left, clientY: r.bottom + 4 }, TYPES.map((ty) => ({ label: t(`prop-type-${ty}`), icon: ICON[ty](), run: () => {
      const used = new Set(list().map((p) => p.key));
      let key = NEW_KEY[ty], n = 2;
      while (used.has(key)) key = `${NEW_KEY[ty]}${n++}`;
      if (ty !== guessType({ key, value: ty === "list" || ty === "tags" || ty === "links" ? [] : "" })) propTypes.update((m) => { m[key] = ty; });
      save([...list(), { key, value: ty === "list" || ty === "tags" || ty === "links" ? [] : ty === "checkbox" ? "false" : "" }]);
      requestAnimationFrame(() => { const keys = document.querySelectorAll<HTMLInputElement>(".props .prop-key.input"); const last = keys[keys.length - 1]; last?.focus(); last?.select(); });
    } })), { anchorTop: r.top - 4 });
  };
  const typeMenu = (e: MouseEvent, i: number) => {
    const p = list()[i];
    const cur = typeOf(p);
    const custom = !!propLooks.state[p.key];
    openMenu(e, [
      ...TYPES.map((ty) => ({ label: t(`prop-type-${ty}`), icon: ICON[ty](), mark: ty === cur, run: () => setType(i, ty) })),
      { label: t("props-icon-change"), icon: <Palette />, sep: true, run: () => lookDlg[1]({ key: p.key, type: cur }) },
      ...(custom ? [{ label: t("props-icon-reset"), icon: <RotateCcw />, run: () => setLook(p.key, { icon: null, color: null }) }] : []),
    ]);
  };

  const editor = (p: Prop, i: number) => {
    const ty = typeOf(p);
    const flat = Array.isArray(p.value) ? p.value.join(", ") : p.value;
    const label = `${t("props-value")}: ${p.key}`;
    const setRaw = (v: Prop["value"]) => update(i, { value: v });
    return (
      <Switch fallback={<input class="prop-value input" value={flat} aria-label={label} dir="auto" onChange={(e) => setRaw(e.currentTarget.value)} />}>
        <Match when={ty === "checkbox"}><label class="prop-value prop-check"><input type="checkbox" checked={/^true$/i.test(flat)} aria-label={label} onChange={(e) => setRaw(e.currentTarget.checked ? "true" : "false")} /></label></Match>
        <Match when={ty === "number"}><input class="prop-value input" type="number" value={flat} aria-label={label} onChange={(e) => setRaw(e.currentTarget.value)} /></Match>
        <Match when={ty === "date"}><input class="prop-value input" type="date" value={flat.slice(0, 10)} aria-label={label} onChange={(e) => setRaw(e.currentTarget.value)} /></Match>
        <Match when={ty === "list"}><input class="prop-value input" value={flat} aria-label={label} title={t("props-list-hint")} dir="auto" onChange={(e) => setRaw(e.currentTarget.value.split(",").map((s) => s.trim()).filter(Boolean))} /></Match>
        <Match when={ty === "tags"}>
          <span class="prop-value prop-tags">
            <For each={Array.isArray(p.value) ? p.value : flat.split(",").filter(Boolean)}>{(v, j) => (
              <span class="prop-chip">#{v.replace(/^#/, "")}<button class="icon-btn xs" aria-label={t("action-delete")} onClick={() => setRaw((Array.isArray(p.value) ? p.value : []).filter((_, k) => k !== j()))}><X /></button></span>
            )}</For>
            <input class="input prop-tag-add" dir="auto" placeholder="+" aria-label={label} onKeyDown={(e) => {
              if (e.key !== "Enter" && e.key !== ",") return;
              e.preventDefault();
              const v = e.currentTarget.value.trim().replace(/^#/, "");
              if (v) setRaw([...(Array.isArray(p.value) ? p.value : []), v]);
              e.currentTarget.value = "";
            }} />
          </span>
        </Match>
        <Match when={ty === "link"}>
          <span class="prop-value prop-links">
            <Show when={linkOf(flat)} fallback={<button class="prop-add-link" onClick={(e) => pickNote(e.currentTarget, (v) => setRaw(`[[${v}]]`))}><Plus aria-hidden="true" />{t("props-link-note")}</button>}>
              <span class="prop-chip prop-note">
                <button class="link-btn" dir="auto" title={t("props-change-link")} onClick={(e) => pickNote(e.currentTarget, (v) => setRaw(`[[${v}]]`))}>{linkOf(flat).split("/").pop()}</button>
                <button class="icon-btn xs" aria-label={t("action-delete")} onClick={() => setRaw("")}><X /></button>
              </span>
            </Show>
          </span>
        </Match>
        <Match when={ty === "links"}><LinksValue values={Array.isArray(p.value) ? p.value : flat ? [flat] : []} label={label} onChange={setRaw} /></Match>
        <Match when={ty === "url"}><input class="prop-value input" type="url" dir="ltr" value={flat} aria-label={label} onChange={(e) => setRaw(e.currentTarget.value.trim())} /></Match>
        <Match when={ty === "image"}><ImageValue value={flat} onChange={setRaw} /></Match>
      </Switch>
    );
  };

  const viewer = (p: Prop) => {
    const ty = typeOf(p);
    const flat = Array.isArray(p.value) ? p.value.join(", ") : p.value;
    return (
      <Switch fallback={<span class="prop-value" dir="auto">{Array.isArray(p.value) ? <For each={p.value}>{(v) => <span class="prop-chip">{v}</span>}</For> : p.value}</span>}>
        <Match when={ty === "checkbox"}><span class="prop-value"><input type="checkbox" checked={/^true$/i.test(flat)} disabled aria-label={p.key} /></span></Match>
        <Match when={ty === "tags"}><span class="prop-value"><For each={Array.isArray(p.value) ? p.value : flat.split(",").filter(Boolean)}>{(v) => <button class="prop-chip" onClick={() => window.dispatchEvent(new CustomEvent("nosidian:search", { detail: `#${v.replace(/^#/, "")}` }))}><Hash aria-hidden="true" />{v.replace(/^#/, "")}</button>}</For></span></Match>
        <Match when={ty === "links"}><LinksValue values={Array.isArray(p.value) ? p.value : flat ? [flat] : []} readOnly label={p.key} onChange={() => undefined} /></Match>
        <Match when={ty === "link"}>{(() => { const target = resolveLink(linkOf(flat), markdownPaths()); return <span class="prop-value"><Show when={target} fallback={<span dir="auto">{linkOf(flat)}</span>}><button class="link-btn" dir="auto" onClick={() => openNote(target!)}>{linkOf(flat).split("/").pop()}</button></Show></span>; })()}</Match>
        <Match when={ty === "url"}><span class="prop-value"><a href={flat} target="_blank" rel="noopener" dir="ltr" onClick={(e) => { e.preventDefault(); void backend.openUrl(flat); }}>{flat.replace(/^https?:\/\//, "")}</a></span></Match>
        <Match when={ty === "image"}><ImageValue value={flat} readOnly onChange={() => undefined} /></Match>
      </Switch>
    );
  };

  return (
    <Show when={list().length || !props.readOnly}>
      <section class="props" classList={{ "read-only": props.readOnly }} aria-label={t("props-title")}>
        <button class="props-head" aria-expanded={!collapsed()} onClick={() => setCollapsed(!collapsed())}>
          {collapsed() ? <ChevronRight class="flip-rtl" aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
          <span>{t("props-title")}</span>
          <span class="count">{list().length}</span>
        </button>
        <Show when={!collapsed()}>
          <div class="props-grid" role="list">
            <For each={list()}>
              {(p, i) => (
                <div class="prop-row" role="listitem">
                  <Show when={!props.readOnly} fallback={<span class="prop-icon" aria-hidden="true"><PropIcon p={p} /></span>}>
                    <button class="prop-icon prop-type-btn" title={t("props-type", { type: t(`prop-type-${typeOf(p)}`) })} aria-label={t("props-type", { type: t(`prop-type-${typeOf(p)}`) })} onClick={(e) => typeMenu(e, i())}><PropIcon p={p} /></button>
                  </Show>
                  <Show when={!props.readOnly} fallback={<span class="prop-key">{p.key}</span>}>
                    <input class="prop-key input" value={p.key} aria-label={t("props-key")} dir="auto" onChange={(e) => {
                      const next = e.currentTarget.value.trim();
                      const was = propTypes.state[p.key];
                      if (was && next && !propTypes.state[next]) propTypes.update((m) => { m[next] = was; });
                      const look = propLooks.state[p.key];
                      if (look && next && !propLooks.state[next]) propLooks.update((m) => { m[next] = { ...look }; });
                      update(i(), { key: next });
                    }} />
                  </Show>
                  <Show when={!props.readOnly} fallback={viewer(p)}>
                    {editor(p, i())}
                    <button class="icon-btn sm prop-remove" title={t("props-remove", { name: p.key })} aria-label={t("props-remove", { name: p.key })} onClick={() => save(list().filter((_, j) => j !== i()))}><X /></button>
                  </Show>
                </div>
              )}
            </For>
          </div>
          <Show when={!props.readOnly}>
            <div class="props-actions">
              <button class="btn sm ghost" aria-haspopup="menu" onClick={(e) => addMenu(e)}><Plus aria-hidden="true" />{t("props-add")}</button>
            </div>
          </Show>
        </Show>
      </section>
    </Show>
  );
}
