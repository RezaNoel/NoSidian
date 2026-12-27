// How a value looks in a base, and the field that changes it.
import { For, Match, Show, Switch, createMemo, createResource } from "solid-js";
import { Dynamic } from "solid-js/web";
import { TriangleAlert } from "lucide-solid";
import DOMPurify from "dompurify";
import { ExprError } from "../../core/bases/expr";
import { DateV, DurV, FileV, HtmlV, IconV, ImageV, LinkV, TagV, UrlV, durParts, isObj, text, type FileInfo, type Value } from "../../core/bases/values";
import { locale, t } from "../../i18n";
import { blobUrl } from "../../lib/attachments";
import { dualDate } from "../../lib/dates";
import type { PropValue } from "../../lib/frontmatter";
import { baseVault } from "../../state/bases";
import { openWebLink } from "../../state/webViewer";
import { openNote } from "../../state/vault";
import { ENTRY_ICONS } from "../EntryStyle";
import { hoverRow, leaveRow } from "../HoverPreview";
import { ListValue } from "../Properties";
import { followLink } from "../Reader";
import { editable, rawValue, setCells } from "./ctl";

export const errorText = (e: ExprError): string => t(`base-err-${e.code}`, { name: e.detail });

const dateLabel = (d: DateV) => dualDate(new Date(d.ms), locale(), d.time ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" });
const durLabel = (d: DurV) => {
  const parts = durParts(d).map((p) => new Intl.NumberFormat(locale(), { style: "unit", unit: p.unit, unitDisplay: "long" }).format(p.n));
  return (d.total < 0 ? "-" : "") + new Intl.ListFormat(locale(), { type: "unit" }).format(parts);
};
/** A value as text for people: dates and lengths of time in the app's language. */
export function label(v: Value): string {
  if (v instanceof DateV) return dateLabel(v);
  if (v instanceof DurV) return durLabel(v);
  if (Array.isArray(v)) return v.map(label).join(", ");
  return text(v);
}

const HEX = /^#([\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i;
/** A cover or image() value: a picture in the vault, one on the web, or a colour. */
export function usePicture(value: () => Value) {
  const src = createMemo(() => {
    let v = value();
    while (Array.isArray(v) || v instanceof ImageV) v = Array.isArray(v) ? v[0] ?? null : v.src;
    if (v instanceof UrlV) return v.url;
    if (v instanceof LinkV) { const p = baseVault().host.resolve(v.target, v.from); return p ? `vault:${p}` : null; }
    if (v instanceof FileV) return `vault:${v.info.path}`;
    const s = v === null ? "" : text(v);
    if (HEX.test(s) || /^https?:/i.test(s)) return s;
    const p = s ? baseVault().host.resolve(s, "") : null;
    return p ? `vault:${p}` : null;
  });
  const [url] = createResource(src, (s) => (s.startsWith("vault:") ? blobUrl(s.slice(6)).catch(() => "") : s));
  return { color: () => (src() && HEX.test(src()!) ? src()! : null), url: () => (src() && !HEX.test(src()!) ? url() : undefined) };
}
export function Picture(props: { value: Value; alt?: string; fit?: string }) {
  const p = usePicture(() => props.value);
  return (
    <Show when={p.color()} fallback={<Show when={p.url()}>{(u) => <img src={u()} alt={props.alt ?? ""} loading="lazy" draggable={false} style={{ "object-fit": props.fit === "contain" ? "contain" : "cover" }} referrerpolicy="no-referrer" />}</Show>}>
      {(c) => <span class="base-swatch" style={{ background: c() }} />}
    </Show>
  );
}

function FileLink(props: { file: FileInfo; label: Value }) {
  return (
    <a class="base-link" href="#" dir="auto" draggable={false} onClick={(e) => { e.preventDefault(); e.stopPropagation(); openNote(props.file.path); }} onMouseMove={(e) => hoverRow(e, props.file.path)} onMouseLeave={leaveRow}>
      <CellValue value={props.label} />
    </a>
  );
}

export function CellValue(props: { value: Value | ExprError; /** Set on the file's own name, which opens it. */ file?: FileInfo; id?: string }) {
  const v = () => props.value;
  return (
    <Switch fallback={<span dir="auto">{text(v() as Value)}</span>}>
      <Match when={v() === null || v() === undefined || v() === ""}>{""}</Match>
      <Match when={v() instanceof ExprError}><span class="base-err" title={errorText(v() as ExprError)}><TriangleAlert aria-hidden="true" /><span>{errorText(v() as ExprError)}</span></span></Match>
      <Match when={props.file && (props.id === "file.name" || props.id === "file.basename" || props.id === "file.file")}><FileLink file={props.file!} label={props.id === "file.name" && props.file!.ext !== "md" ? props.file!.name : props.file!.basename} /></Match>
      <Match when={typeof v() === "boolean"}><input type="checkbox" checked={v() as boolean} disabled aria-label={String(v())} /></Match>
      <Match when={v() instanceof DateV}><span dir="auto">{dateLabel(v() as DateV)}</span></Match>
      <Match when={v() instanceof DurV}><span dir="auto">{durLabel(v() as DurV)}</span></Match>
      <Match when={v() instanceof LinkV}>{(() => {
        const l = () => v() as LinkV;
        const path = () => baseVault().host.resolve(l().target, l().from);
        return (
          <a class="base-link" classList={{ missing: !path() }} href="#" dir="auto" draggable={false} onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (path()) openNote(path()!); else followLink(l().target, l().from || null); }}
            onMouseMove={(e) => path() && hoverRow(e, path()!)} onMouseLeave={leaveRow}>
            <Show when={l().display instanceof IconV} fallback={text(l())}><CellValue value={l().display!} /></Show>
          </a>
        );
      })()}</Match>
      <Match when={v() instanceof FileV}><FileLink file={(v() as FileV).info} label={(v() as FileV).info.basename} /></Match>
      <Match when={v() instanceof UrlV}>
        <a class="base-link" href={(v() as UrlV).url} dir="auto" title={(v() as UrlV).url} draggable={false} onClick={(e) => { e.preventDefault(); e.stopPropagation(); void openWebLink((v() as UrlV).url); }}>
          <Show when={(v() as UrlV).display instanceof IconV} fallback={(v() as UrlV).display ? text(v() as UrlV) : (v() as UrlV).url.replace(/^https?:\/\/(www\.)?/, "")}><CellValue value={(v() as UrlV).display!} /></Show>
        </a>
      </Match>
      <Match when={v() instanceof TagV}>
        <button class="prop-chip" dir="auto" tabIndex={-1} onClick={(e) => { e.stopPropagation(); window.dispatchEvent(new CustomEvent("nosidian:search", { detail: `#${(v() as TagV).name}` })); }}>#{(v() as TagV).name}</button>
      </Match>
      <Match when={v() instanceof ImageV}><span class="base-img"><Picture value={v() as ImageV} /></span></Match>
      <Match when={v() instanceof IconV}>
        <Show when={ENTRY_ICONS[(v() as IconV).name]} fallback={<span dir="ltr">{(v() as IconV).name}</span>}>{(I) => <Dynamic component={I()} class="base-icon" aria-label={(v() as IconV).name} />}</Show>
      </Match>
      <Match when={v() instanceof HtmlV}><span class="base-html" innerHTML={DOMPurify.sanitize((v() as HtmlV).html, { FORBID_TAGS: ["style", "form", "iframe"] })} /></Match>
      <Match when={Array.isArray(v())}>
        <span class="base-list"><For each={v() as Value[]}>{(x, i) => <><CellValue value={x} />{i() < (v() as Value[]).length - 1 && !(x instanceof TagV) ? ", " : ""}</>}</For></span>
      </Match>
      <Match when={isObj(v() as Value)}><code dir="ltr">{text(v() as Value)}</code></Match>
    </Switch>
  );
}

/** The field that opens over a cell. `done` closes it; the change is saved first. */
export function CellEditor(props: { file: FileInfo; id: string; type: string; label: string; done: (move?: "down" | "next" | "prev") => void }) {
  const raw = rawValue(props.file, props.id);
  const flat = Array.isArray(raw) ? raw.join(", ") : raw ?? "";
  const save = (value: PropValue | undefined) => setCells([{ file: props.file, id: props.id, value }]);
  let closed = false;
  const close = (el: HTMLInputElement, keep: boolean, move?: "down" | "next" | "prev") => {
    if (closed) return;
    closed = true;
    if (keep && el.value !== flat) save(el.value === "" ? undefined : el.value);
    props.done(move);
  };
  const isList = Array.isArray(raw) || (props.type === "list" && !raw);
  return (
    <Show when={!isList} fallback={
      <span class="base-edit-list" onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); props.done(); } }}
        onFocusOut={(e) => { const box = e.currentTarget; const to = e.relatedTarget as HTMLElement | null; setTimeout(() => { if (box.isConnected && !box.contains(document.activeElement) && !to?.closest?.(".context-menu") && !document.querySelector(".context-menu")) props.done(); }, 60); }}>
        <LiveList {...props} save={save} />
      </span>
    }>
      <input class="input base-edit" dir="auto" aria-label={props.label} type={props.type === "number" && (flat === "" || Number.isFinite(Number(flat))) ? "number" : props.type === "date" && /^(\d{4}-\d{2}-\d{2})?$/.test(flat) ? "date" : "text"} step="any" value={flat}
        ref={(el) => queueMicrotask(() => { el.focus(); if (el.type !== "date") el.select(); })}
        onBlur={(e) => close(e.currentTarget, true)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); close(e.currentTarget, true, "down"); }
          else if (e.key === "Tab") { e.preventDefault(); close(e.currentTarget, true, e.shiftKey ? "prev" : "next"); }
          else if (e.key === "Escape") { e.preventDefault(); close(e.currentTarget, false); }
        }} />
    </Show>
  );
}

function LiveList(props: { file: FileInfo; id: string; label: string; save: (v: PropValue | undefined) => void }) {
  const values = () => { const v = rawValue(props.file, props.id); return Array.isArray(v) ? v : v ? [v] : []; };
  queueMicrotask(() => document.querySelector<HTMLInputElement>(".base-edit-list .prop-tag-add")?.focus());
  return <ListValue name={props.id.slice(5)} tags={/^note\.tags?$/i.test(props.id)} values={values()} label={props.label} onChange={(v) => props.save(v.length ? v : undefined)} />;
}

export { editable };
