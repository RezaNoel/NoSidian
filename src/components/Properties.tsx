import { backend } from "../backend";
// YAML front matter as an editable properties table above the note. Each
// property has a type (text, number, checkbox, date, list, tags, link, URL,
// image), picked from the icon beside its name and remembered per vault. The
// same menu gives a property name its own icon and colour.
import { For, Match, Show, Switch, createMemo, createResource, createRoot, createSignal, onCleanup, type JSX } from "solid-js";
import { Dynamic } from "solid-js/web";
import { Calendar, CalendarClock, CalendarDays, CheckSquare, ChevronDown, ChevronRight, FileSymlink, Files, Globe, Hash, Image as ImageIcon, List, Palette, Pencil, Plus, RotateCcw, Settings2, Sigma, Tags, Type, X } from "lucide-solid";
import { t } from "../i18n";
import { blobUrl } from "../lib/attachments";
import { parseProps, withProps, type Prop } from "../lib/frontmatter";
import { resolveLink } from "../lib/markdown";
import { propLooks, type PropLook } from "../state/propLooks";
import { openDailyNote } from "../state/daily";
import { renameProp } from "../state/vaultEdit";
import { guessType, isPickType, linkOf, optionsFor, propOptions, propTypes, setOptions, typeOf, type PropType } from "../state/propOptions";
import { attachFolder, copyDroppedFiles } from "../state/dropFiles";
import { contents, markdownPaths, openNote, setContent } from "../state/vault";
import { openMenu, type MenuItem } from "./ContextMenu";
import { ColorRow, ENTRY_ICONS, IconPicker } from "./EntryStyle";
import { Modal } from "./Modal";

export type { PropType };
const TYPES: PropType[] = ["text", "number", "checkbox", "date", "datetime", "list", "tags", "link", "links", "url", "image"];
const ICON: Record<PropType, () => JSX.Element> = {
  text: () => <Type />, number: () => <Sigma />, checkbox: () => <CheckSquare />, date: () => <Calendar />, datetime: () => <CalendarClock />, list: () => <List />,
  tags: () => <Tags />, link: () => <FileSymlink />, links: () => <Files />, url: () => <Globe />, image: () => <ImageIcon />,
};
/** Key a new property of each type starts with. */
const NEW_KEY: Record<PropType, string> = {
  text: "property", number: "number", checkbox: "done", date: "date", datetime: "time", list: "list", tags: "tags", link: "parent", links: "related", url: "source", image: "cover",
};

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
export function PropIcon(props: { p: Prop }) {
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
    <>
    <OptionsDialog />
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
    </>
  );
}

export { typeOf };

/** A date with its time the way the field wants it: `2026-01-02T03:04`. */
const withTime = (v: string): string => { const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2})?))?/.exec(v.trim()); return m ? `${m[1]}T${m[2] ?? "00:00"}` : ""; };

/** Opens the daily note of a date value. */
function DayButton(props: { value: string }) {
  const day = () => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(props.value); return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null; };
  return <Show when={day()}>{(d) => <button class="icon-btn sm" title={t("props-open-day")} aria-label={t("props-open-day")} onClick={() => void openDailyNote(d())}><CalendarDays /></button>}</Show>;
}

/** Convert a value when its type changes, so nothing is lost. */
function convert(value: Prop["value"], to: PropType): Prop["value"] {
  const flat = Array.isArray(value) ? value.join(", ") : value;
  if (to === "links") return (Array.isArray(value) ? value : flat.split(",")).map((x) => x.trim()).filter(Boolean).map((x) => (/^\[\[/.test(x) ? x : `[[${x}]]`));
  if (to === "list" || to === "tags") return Array.isArray(value) ? value : flat.split(",").map((s) => s.trim().replace(to === "tags" ? /^#/ : /^$/, "")).filter(Boolean);
  if (to === "checkbox") return /^(true|yes|1|x)$/i.test(flat.trim()) ? "true" : "false";
  if (to === "number") { const n = parseFloat(flat); return Number.isFinite(n) ? String(n) : ""; }
  if (to === "date") return /^\d{4}-\d{2}-\d{2}/.test(flat) ? flat.slice(0, 10) : "";
  if (to === "datetime") return /^\d{4}-\d{2}-\d{2}/.test(flat) ? withTime(flat) : "";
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

/**
 * Values of a list or tags property: chips, a field to type a new value, and a
 * button that lists the property's options (set ones, or values other notes
 * use) to tick. Also used by the template questions.
 */
export function ListValue(props: { name: string; values: string[]; tags?: boolean; label: string; onChange: (v: string[]) => void; editOptions?: boolean }) {
  const show = (v: string) => (props.tags ? `#${v.replace(/^#/, "")}` : v);
  const norm = (v: string) => (props.tags ? v.trim().replace(/^#/, "") : v.trim());
  const add = (raw: string) => {
    const v = norm(raw);
    if (!v || props.values.some((x) => norm(x).toLocaleLowerCase() === v.toLocaleLowerCase())) return;
    props.onChange([...props.values, v]);
    // The row is drawn again with the new value; keep typing in its field.
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`[data-pick-for="${CSS.escape(props.name)}"]`)?.focus());
  };
  const pick = async (e: MouseEvent) => {
    const btn = e.currentTarget as HTMLElement;
    const r = btn.closest(".prop-pick")?.getBoundingClientRect() ?? btn.getBoundingClientRect();
    const options = await optionsFor(props.name, props.tags);
    // Values ticked while the list stays open.
    let cur = [...props.values];
    const has = (o: string) => cur.some((x) => norm(x).toLocaleLowerCase() === o.toLocaleLowerCase());
    const extra = cur.map(norm).filter((v) => v && !options.some((o) => o.toLocaleLowerCase() === v.toLocaleLowerCase()));
    const items: MenuItem[] = [...options, ...extra].map((o) => ({
      label: show(o),
      checked: has(o),
      run: () => {
        cur = has(o) ? cur.filter((x) => norm(x).toLocaleLowerCase() !== o.toLocaleLowerCase()) : [...cur, o];
        props.onChange(cur);
      },
    }));
    if (!items.length) items.push({ label: t("props-options-none"), disabled: true, run: () => undefined });
    if (props.editOptions !== false) items.push({ label: t("props-options-edit"), icon: <Settings2 />, sep: true, run: () => void editOptions(props.name, !!props.tags) });
    openMenu({ clientX: r.left, clientY: r.bottom + 4 }, items, { listbox: true, search: items.length > 7, anchorTop: r.top - 4, minWidth: Math.max(220, Math.min(r.width, 320)) });
  };
  return (
    <span class="prop-value prop-tags prop-pick" onClick={(e) => { if (e.target === e.currentTarget) (e.currentTarget.querySelector(".prop-pick-btn") as HTMLElement | null)?.click(); }}>
      <For each={props.values}>{(v, j) => (
        <span class="prop-chip" dir="auto">{show(v)}<button type="button" class="icon-btn xs" aria-label={`${t("action-delete")}: ${v}`} onClick={() => props.onChange(props.values.filter((_, k) => k !== j()))}><X /></button></span>
      )}</For>
      <input class="input prop-tag-add" dir="auto" placeholder="+" aria-label={props.label} data-pick-for={props.name} onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== ",") return;
        e.preventDefault();
        const v = e.currentTarget.value;
        e.currentTarget.value = "";
        add(v);
      }} onBlur={(e) => { const v = e.currentTarget.value; if (v.trim()) { e.currentTarget.value = ""; add(v); } }} />
      <button type="button" class="icon-btn xs prop-pick-btn" aria-haspopup="menu" title={t("props-options-pick")} aria-label={`${t("props-options-pick")}: ${props.name}`} onClick={(e) => void pick(e)}><ChevronDown /></button>
    </span>
  );
}

const optDlg = createRoot(() => createSignal<{ key: string; tags: boolean; text: string } | null>(null));

/** Set the options of a list or tags property, one per line; it starts with the values notes use now. */
async function editOptions(key: string, tags: boolean) {
  const list = await optionsFor(key, tags);
  optDlg[1]({ key, tags, text: list.join("\n") });
}

function OptionsDialog() {
  return (
    <Show when={optDlg[0]()} keyed>
      {(at) => {
        let area!: HTMLTextAreaElement;
        const save = () => { setOptions(at.key, area.value.split(/\r?\n/).map((v) => (at.tags ? v.trim().replace(/^#/, "") : v.trim()))); optDlg[1](null); };
        return (
          <Modal title={t("props-options-title", { name: at.key })} onClose={() => optDlg[1](null)} class="modal-sm">
            <div class="dialog-form">
              <p class="hint">{t("props-options-hint")}</p>
              <textarea ref={area} class="input prop-options-area" dir="auto" rows={8} value={at.text} aria-label={t("props-options-title", { name: at.key })} data-autofocus />
              <div class="dialog-actions">
                <button class="btn" disabled={!propOptions.state[at.key]} onClick={() => { setOptions(at.key, []); optDlg[1](null); }}>{t("entry-style-reset")}</button>
                <button class="btn primary" onClick={save}>{t("action-done")}</button>
              </div>
            </div>
          </Modal>
        );
      }}
    </Show>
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
    // A nested or multi-line value has no other type to turn into without losing its structure.
    const cur = p.complex ? "text" : typeOf(p);
    const custom = !!propLooks.state[p.key];
    openMenu(e, [
      ...(p.complex ? [] : TYPES.map((ty) => ({ label: t(`prop-type-${ty}`), icon: ICON[ty](), mark: ty === cur, run: () => setType(i, ty) }))),
      ...(isPickType(cur) ? [{ label: t("props-options-edit"), icon: <Settings2 />, sep: true, run: () => void editOptions(p.key, cur === "tags") }] : []),
      { label: t("prop-rename"), icon: <Pencil />, sep: !p.complex && !isPickType(cur), run: () => void renameProp(p.key) },
      { label: t("props-icon-change"), icon: <Palette />, run: () => lookDlg[1]({ key: p.key, type: cur }) },
      ...(custom ? [{ label: t("props-icon-reset"), icon: <RotateCcw />, run: () => setLook(p.key, { icon: null, color: null }) }] : []),
    ]);
  };

  // The "add property" shortcut opens the menu of types.
  const onAdd = () => { if (props.readOnly) return; setCollapsed(false); requestAnimationFrame(() => document.querySelector<HTMLElement>(".props-actions button")?.click()); };
  window.addEventListener("nosidian:add-property", onAdd);
  onCleanup(() => window.removeEventListener("nosidian:add-property", onAdd));
  /** Up and down move between properties, Enter from a name to its value and from a value to the next property. */
  const moveKey = (e: KeyboardEvent) => {
    const el = e.target as HTMLInputElement;
    const row = el.closest(".prop-row");
    if (!row || e.defaultPrevented || e.isComposing) return;
    const isName = el.classList.contains("prop-key");
    const field = (r: Element | null, name: boolean) => r?.querySelector<HTMLElement>(name ? ".prop-key" : "input.prop-value, .prop-value input, .prop-value button, .prop-complex");
    // In a number or date field the arrows change the value.
    const vertical = e.key === "ArrowUp" || e.key === "ArrowDown";
    if (vertical && /^(number|date|datetime-local)$/.test(el.type ?? "") && !e.altKey) return;
    if (vertical) {
      const next = field(e.key === "ArrowUp" ? row.previousElementSibling : row.nextElementSibling, isName);
      e.preventDefault();
      if (next) next.focus(); else if (e.key === "ArrowDown") { const v = document.querySelector<HTMLElement>(".editor-host .cm-content"); v?.focus(); }
    } else if (e.key === "Enter" && el.matches("input:not([data-pick-for], [type=checkbox])")) {
      e.preventDefault();
      const to = isName ? field(row, false) : field(row.nextElementSibling, true);
      const i = [...(row.parentElement?.children ?? [])].indexOf(row);
      // Leaving the field writes it, which can draw the rows again: find the target afterwards.
      el.blur();
      requestAnimationFrame(() => { const r = document.querySelectorAll(".props .prop-row")[isName ? i : i + 1]; const at = to?.isConnected ? to : field(r ?? null, !isName); (at ?? document.querySelector<HTMLElement>(".props-actions button"))?.focus(); });
    }
  };

  /** Nested and multi-line values are shown as written; they are changed in the note itself. */
  const complexValue = (p: Prop) => <span class="prop-value prop-complex" dir="auto" tabIndex={0} aria-label={`${t("props-value")}: ${p.key}`} title={t("props-complex-hint")}>{p.value}</span>;

  const editor = (p: Prop, i: number) => {
    const ty = typeOf(p);
    const flat = Array.isArray(p.value) ? p.value.join(", ") : p.value;
    const label = `${t("props-value")}: ${p.key}`;
    const setRaw = (v: Prop["value"]) => update(i, { value: v });
    if (p.complex) return complexValue(p);
    return (
      <Switch fallback={<input class="prop-value input" value={flat} aria-label={label} dir="auto" onChange={(e) => setRaw(e.currentTarget.value)} />}>
        <Match when={ty === "checkbox"}><label class="prop-value prop-check"><input type="checkbox" checked={/^true$/i.test(flat)} aria-label={label} onChange={(e) => setRaw(e.currentTarget.checked ? "true" : "false")} /></label></Match>
        <Match when={ty === "number"}><input class="prop-value input" type="number" value={flat} aria-label={label} onChange={(e) => setRaw(e.currentTarget.value)} /></Match>
        <Match when={ty === "date"}><span class="prop-value prop-day"><input class="input" type="date" value={flat.slice(0, 10)} aria-label={label} onChange={(e) => setRaw(e.currentTarget.value)} /><DayButton value={flat} /></span></Match>
        <Match when={ty === "datetime"}><span class="prop-value prop-day"><input class="input" type="datetime-local" value={withTime(flat)} aria-label={label} onChange={(e) => setRaw(e.currentTarget.value)} /><DayButton value={flat} /></span></Match>
        <Match when={isPickType(ty)}><ListValue name={p.key} tags={ty === "tags"} values={Array.isArray(p.value) ? p.value : flat.split(",").map((s) => s.trim()).filter(Boolean)} label={label} onChange={setRaw} /></Match>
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
    if (p.complex) return complexValue(p);
    const ty = typeOf(p);
    const flat = Array.isArray(p.value) ? p.value.join(", ") : p.value;
    return (
      <Switch fallback={<span class="prop-value" dir="auto">{Array.isArray(p.value) ? <For each={p.value}>{(v) => <span class="prop-chip">{v}</span>}</For> : p.value}</span>}>
        <Match when={ty === "checkbox"}><span class="prop-value"><input type="checkbox" checked={/^true$/i.test(flat)} disabled aria-label={p.key} /></span></Match>
        <Match when={ty === "date" || ty === "datetime"}><span class="prop-value prop-day"><span dir="ltr">{flat.replace("T", " ")}</span><DayButton value={flat} /></span></Match>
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
          <div class="props-grid" role="list" onKeyDown={moveKey}>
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
