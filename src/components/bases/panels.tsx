// The panels under a base's toolbar: sort, group, filter, properties with
// formulas, and the view's own settings. They open inside the page, so the
// results stay in sight while they change.
import { For, Index, Match, Show, Switch, createMemo, createSignal, createUniqueId, onCleanup, type JSX } from "solid-js";
import { ArrowDown, ArrowUp, Check, Code2, CopyPlus, GripVertical, Pencil, Plus, SquareFunction, Trash2, TriangleAlert } from "lucide-solid";
import { parse as parseYaml, stringify } from "yaml";
import { conjOf, partsOf, readFilter, writeId, type Conj, type FilterNode, type SortBy } from "../../core/bases/doc";
import { ExprError, GLOBALS, METHODS, context, evaluate, parse } from "../../core/bases/expr";
import { NO_VALUE, fromRow, opsFor, refText, toRow, type FilterRow, type Op } from "../../core/bases/filterRows";
import type { Value } from "../../core/bases/values";
import { t } from "../../i18n";
import { baseVault, noteProps } from "../../state/bases";
import { toast } from "../../state/ui";
import { CellValue, errorText } from "./Cell";
import { ROW_HEIGHTS, groupName, imageProp } from "./layouts";
import { FILE_PROPS, type Ctl } from "./ctl";

/** Rows that can be put in another order: by dragging, with Alt and the arrow keys, or with the buttons. */
function OrderList<T>(props: { items: T[]; onMove: (from: number, to: number) => void; children: (x: () => T, i: number) => JSX.Element }) {
  const [drag, setDrag] = createSignal<number | null>(null);
  const [over, setOver] = createSignal<number | null>(null);
  let list!: HTMLUListElement;
  const shift = (i: number, by: number) => {
    const to = i + by;
    if (to < 0 || to >= props.items.length) return;
    props.onMove(i, to);
    queueMicrotask(() => list.children[to]?.querySelector<HTMLElement>(".base-grip")?.focus());
  };
  return (
    <ul class="base-order" ref={list}>
      <Index each={props.items}>
        {(x, i) => (
          <li classList={{ dragging: drag() === i, over: over() === i && drag() !== i }}
            onDragOver={(e) => { if (drag() === null) return; e.preventDefault(); setOver(i); }}
            onDrop={(e) => { e.preventDefault(); const from = drag(); setDrag(null); setOver(null); if (from !== null && from !== i) props.onMove(from, i); }}>
            <button class="icon-btn sm base-grip" draggable title={t("base-move-hint")} aria-label={t("base-move-hint")}
              onDragStart={(e) => { setDrag(i); e.dataTransfer?.setData("text/plain", ""); }} onDragEnd={() => { setDrag(null); setOver(null); }}
              onKeyDown={(e) => { if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return; e.preventDefault(); e.stopPropagation(); shift(i, e.key === "ArrowUp" ? -1 : 1); }}><GripVertical /></button>
            {props.children(x, i)}
            <span class="base-updown">
              <button class="icon-btn sm" disabled={i === 0} title={t("base-move-up")} aria-label={t("base-move-up")} onClick={() => shift(i, -1)}><ArrowUp /></button>
              <button class="icon-btn sm" disabled={i === props.items.length - 1} title={t("base-move-down")} aria-label={t("base-move-down")} onClick={() => shift(i, 1)}><ArrowDown /></button>
            </span>
          </li>
        )}
      </Index>
    </ul>
  );
}
const moved = <T,>(list: readonly T[], from: number, to: number): T[] => { const out = [...list]; out.splice(to, 0, out.splice(from, 1)[0]); return out; };

/** Every property a base can use, in the order they are offered. */
function useProps(c: Ctl) {
  return createMemo(() => {
    const used = [...c.view().order, ...c.view().sort.map((s) => s.property), ...(c.view().groupBy ? [c.view().groupBy!.property] : [])];
    const notes = new Set([...noteProps().map((k) => `note.${k}`), ...used.filter((x) => x.startsWith("note."))]);
    return {
      note: [...notes].sort((a, b) => c.name(a).localeCompare(c.name(b))),
      file: FILE_PROPS.map((k) => `file.${k}`),
      formula: Object.keys(c.def().formulas).map((k) => `formula.${k}`),
    };
  });
}

function PropSelect(props: { c: Ctl; value: string; onChange: (id: string) => void; label: string; none?: string; extra?: { id: string; name: string }[] }) {
  const all = useProps(props.c);
  const listed = () => [...all().note, ...all().file, ...all().formula, ...(props.extra ?? []).map((x) => x.id)].includes(props.value);
  const opts = (ids: string[]) => <For each={ids}>{(id) => <option value={id} selected={id === props.value}>{props.c.name(id)}</option>}</For>;
  return (
    <select class="select sm" aria-label={props.label} onChange={(e) => props.onChange(e.currentTarget.value)}>
      <Show when={props.none !== undefined}><option value="" selected={!props.value}>{props.none}</option></Show>
      <Show when={props.value && !listed()}><option value={props.value} selected>{props.c.name(props.value)}</option></Show>
      <Show when={props.extra?.length}><For each={props.extra}>{(x) => <option value={x.id} selected={x.id === props.value}>{x.name}</option>}</For></Show>
      <optgroup label={t("base-props-note")}>{opts(all().note)}</optgroup>
      <optgroup label={t("base-props-file")}>{opts(all().file)}</optgroup>
      <Show when={all().formula.length}><optgroup label={t("base-props-formula")}>{opts(all().formula)}</optgroup></Show>
    </select>
  );
}

/** "A to Z", "0 to 9" or "Old to new", by what is sorted. */
const dirLabel = (type: string, d: "ASC" | "DESC") => t(`base-dir-${type === "number" ? "number" : type === "date" ? "date" : "text"}-${d === "ASC" ? "asc" : "desc"}`);

// ---------- Sort ----------

export function SortPanel(props: { c: Ctl }) {
  const c = props.c;
  const save = (list: SortBy[]) => c.setView(["sort"], list.length ? list.map((s) => ({ property: writeId(s.property), direction: s.direction })) : undefined);
  const sorts = () => c.view().sort;
  const patch = (i: number, p: Partial<SortBy>) => save(sorts().map((s, k) => (k === i ? { ...s, ...p } : s)));
  return (
    <>
      <OrderList items={sorts()} onMove={(a, b) => save(moved(sorts(), a, b))}>
        {(s, i) => (
          <>
            <PropSelect c={c} value={s().property} label={t("base-sort")} onChange={(property) => patch(i, { property })} />
            <select class="select sm" aria-label={t("base-direction")} onChange={(e) => patch(i, { direction: e.currentTarget.value as "ASC" })}>
              <For each={["ASC", "DESC"] as const}>{(d) => <option value={d} selected={s().direction === d}>{dirLabel(c.type(s().property), d)}</option>}</For>
            </select>
            <button class="icon-btn sm" title={t("action-delete")} aria-label={t("action-delete")} onClick={() => save(sorts().filter((_, k) => k !== i))}><Trash2 /></button>
          </>
        )}
      </OrderList>
      <button class="btn sm" onClick={() => save([...sorts(), { property: c.cols().find((x) => !sorts().some((s) => s.property === x)) ?? "file.name", direction: "ASC" }])}><Plus aria-hidden="true" />{t("base-add-sort")}</button>
    </>
  );
}

// ---------- Group ----------

export function GroupPanel(props: { c: Ctl }) {
  const c = props.c;
  const g = () => c.view().groupBy;
  const manual = () => c.view().groupOrder;
  /** Shown groups in their order, then the hidden ones. */
  const all = createMemo(() => { const m = manual() ?? []; return [...m, ...c.result().allGroups.filter((x) => !m.includes(x))]; });
  const save = (list: (string | null)[]) => c.setView(["groupOrder"], list);
  const order = (v: string) => c.edit((d) => {
    const at = ["views", c.index()];
    if (v === "manual") { d.setIn([...at, "groupOrder"], d.createNode(c.result().groups.map((x) => x.key))); return; }
    d.deleteIn([...at, "groupOrder"]);
    d.setIn([...at, "groupBy"], d.createNode({ property: writeId(g()!.property), direction: v }));
  });
  const [value, setValue] = createSignal("");
  const add = (e: Event) => { e.preventDefault(); const v = value().trim(); if (v && !manual()!.includes(v)) save([...manual()!, v]); setValue(""); };
  return (
    <>
      <div class="base-line">
        <PropSelect c={c} value={g()?.property ?? ""} none={t("base-group-none")} label={t("base-group")} onChange={(id) => c.edit((d) => {
          const at = ["views", c.index()];
          d.deleteIn([...at, "groupOrder"]);
          if (id) d.setIn([...at, "groupBy"], d.createNode({ property: writeId(id), direction: g()?.direction ?? "ASC" })); else d.deleteIn([...at, "groupBy"]);
        })} />
        <Show when={g()}>
          <select class="select sm" aria-label={t("base-direction")} onChange={(e) => order(e.currentTarget.value)}>
            <For each={["ASC", "DESC"] as const}>{(d) => <option value={d} selected={!manual() && g()!.direction === d}>{dirLabel(c.type(g()!.property), d)}</option>}</For>
            <option value="manual" selected={!!manual()}>{t("base-group-manual")}</option>
          </select>
        </Show>
      </div>
      <Show when={g() && manual()}>
        {(shown) => (
          <>
            <div class="base-line">
              <button class="btn sm" onClick={() => save(all())}>{t("base-show-all")}</button>
              <button class="btn sm" onClick={() => save([])}>{t("base-hide-all")}</button>
            </div>
            <OrderList items={all()} onMove={(a, b) => { const next = moved(all(), a, b); const keep = new Set([...shown(), all()[a]]); save(next.filter((x) => keep.has(x))); }}>
              {(k) => (
                <label class="base-check"><input type="checkbox" checked={shown().includes(k())} onChange={(e) => save(e.currentTarget.checked ? [...shown(), k()] : shown().filter((x) => x !== k()))} /><span dir="auto">{groupName(k())}</span></label>
              )}
            </OrderList>
            <form class="base-line" onSubmit={add}>
              <input class="input sm" dir="auto" placeholder={t("base-group-add")} aria-label={t("base-group-add")} value={value()} onInput={(e) => setValue(e.currentTarget.value)} />
              <button class="btn sm" disabled={!value().trim()}><Plus aria-hidden="true" />{t("action-add")}</button>
            </form>
          </>
        )}
      </Show>
    </>
  );
}

// ---------- Filter ----------

const CONJ: Conj[] = ["and", "or", "not"];
const make = (c: Conj, parts: FilterNode[]) => ({ [c]: parts }) as Exclude<FilterNode, string>;
const NEW_FILTER = 'file.name.contains("")';

function FilterRowView(props: { c: Ctl; src: string; onChange: (s: string) => void; onRemove: () => void }) {
  const row = createMemo(() => toRow(props.src));
  const [raw, setRaw] = createSignal(false);
  const type = (id: string) => (id === "file.file" ? "file" : props.c.type(id));
  const bad = () => { try { parse(props.src); return ""; } catch (e) { return e instanceof ExprError ? errorText(e) : ""; } };
  const set = (patch: Partial<FilterRow>) => {
    const next = { ...row()!, ...patch };
    if (patch.prop) {
      const ops = opsFor(type(next.prop));
      if (!ops.includes(next.op)) { next.op = ops[0]; next.value = ops[0] === "is" && type(next.prop) === "boolean" ? "true" : ""; next.expr = false; }
    }
    if (NO_VALUE.includes(next.op)) { next.value = ""; next.expr = false; }
    props.onChange(fromRow(next, type(next.prop)));
  };
  const listId = createUniqueId();
  /** Values the vault already has, to pick from while typing. */
  const known = createMemo((): string[] => {
    const r = row();
    if (!r || r.expr) return [];
    const files = baseVault().files;
    if (r.op === "hasTag" || r.op === "notTag") return [...new Set(files.flatMap((f) => f.tags))].slice(0, 300);
    if (r.op === "inFolder" || r.op === "notFolder" || r.prop === "file.folder") return [...new Set(files.map((f) => f.folder))].filter(Boolean).slice(0, 300);
    if (r.op === "hasProp" || r.op === "notProp") return noteProps();
    return [];
  });
  return (
    <div class="base-filter-row">
      <Show when={row() && !raw()} fallback={
        <input class="input sm" classList={{ invalid: !!bad() }} dir="ltr" spellcheck={false} aria-label={t("base-filter-expr")} title={bad() || undefined} value={props.src} onChange={(e) => { const v = e.currentTarget.value.trim(); if (v) props.onChange(v); }} />
      }>
        <PropSelect c={props.c} value={row()!.prop} label={t("base-property")} extra={[{ id: "file.file", name: t("base-file-itself") }]} onChange={(prop) => set({ prop })} />
        <select class="select sm" aria-label={t("base-operator")} onChange={(e) => set({ op: e.currentTarget.value as Op })}>
          <For each={[...new Set([...opsFor(type(row()!.prop)), row()!.op])]}>{(o) => <option value={o} selected={o === row()!.op}>{t(`base-op-${o}`)}</option>}</For>
        </select>
        <Show when={!NO_VALUE.includes(row()!.op)}>
          <Switch fallback={
            <>
              <input class="input sm" dir="auto" list={known().length ? listId : undefined} type={!row()!.expr && type(row()!.prop) === "date" ? "date" : "text"} inputmode={type(row()!.prop) === "number" ? "decimal" : undefined} aria-label={t("base-value")} placeholder={t("base-value")} value={row()!.value} onChange={(e) => set({ value: e.currentTarget.value })} />
              <Show when={known().length}><datalist id={listId}><For each={known()}>{(v) => <option value={v} />}</For></datalist></Show>
            </>
          }>
            <Match when={type(row()!.prop) === "boolean" && !row()!.expr}>
              <label class="base-check"><input type="checkbox" checked={row()!.value === "true"} aria-label={t("base-value")} onChange={(e) => set({ value: String(e.currentTarget.checked) })} /></label>
            </Match>
          </Switch>
        </Show>
      </Show>
      <button class="icon-btn sm" aria-pressed={raw() || !row()} disabled={!row()} title={t("base-filter-code")} aria-label={t("base-filter-code")} onClick={() => setRaw(!raw())}><Code2 /></button>
      <button class="icon-btn sm" title={t("action-delete")} aria-label={t("action-delete")} onClick={props.onRemove}><Trash2 /></button>
    </div>
  );
}

function FilterGroup(props: { c: Ctl; node: Exclude<FilterNode, string>; onChange: (n: FilterNode | null) => void; root?: boolean }) {
  const conj = () => conjOf(props.node);
  const parts = () => partsOf(props.node);
  const set = (list: FilterNode[]) => props.onChange(list.length || !props.root ? make(conj(), list) : null);
  const at = (i: number, n: FilterNode | null) => set(n === null ? parts().filter((_, k) => k !== i) : parts().map((x, k) => (k === i ? n : x)));
  return (
    <div class="base-filter-group" classList={{ nested: !props.root }}>
      <div class="base-line">
        <select class="select sm" aria-label={t("base-conj")} onChange={(e) => props.onChange(make(e.currentTarget.value as Conj, parts()))}>
          <For each={CONJ}>{(k) => <option value={k} selected={k === conj()}>{t(`base-conj-${k}`)}</option>}</For>
        </select>
        <Show when={!props.root}><button class="icon-btn sm" title={t("action-delete")} aria-label={t("action-delete")} onClick={() => props.onChange(null)}><Trash2 /></button></Show>
      </div>
      <Index each={parts()}>
        {(n, i) => (
          <Show when={typeof n() === "string"} fallback={<FilterGroup c={props.c} node={n() as Exclude<FilterNode, string>} onChange={(x) => at(i, x)} />}>
            <FilterRowView c={props.c} src={n() as string} onChange={(s) => at(i, s)} onRemove={() => at(i, null)} />
          </Show>
        )}
      </Index>
      <div class="base-line">
        <button class="btn sm" onClick={() => set([...parts(), NEW_FILTER])}><Plus aria-hidden="true" />{t("base-add-filter")}</button>
        <button class="btn sm" onClick={() => set([...parts(), make("or", [NEW_FILTER])])}>{t("base-add-filter-group")}</button>
      </div>
    </div>
  );
}

function FilterSection(props: { c: Ctl; scope: "all" | "view" }) {
  const node = () => (props.scope === "all" ? props.c.def().filters : props.c.view().filters);
  const [code, setCode] = createSignal(false);
  const group = () => { const n = node(); return n === null ? make("and", []) : typeof n === "string" ? make("and", [n]) : n; };
  const save = (src: string) => {
    try {
      const v: unknown = src.trim() ? parseYaml(src) : null;
      const f = readFilter(v);
      if (v !== null && f === null) throw new Error();
      props.c.setFilters(props.scope, f);
    } catch { toast(t("base-bad-yaml"), true); }
  };
  return (
    <section>
      <div class="base-panel-head">
        <h3 class="section-title">{t(props.scope === "all" ? "base-all-views" : "base-this-view")}</h3>
        <button class="icon-btn sm" aria-pressed={code()} title={t("base-filter-advanced")} aria-label={t("base-filter-advanced")} onClick={() => setCode(!code())}><Code2 /></button>
      </div>
      <Show when={!code()} fallback={<textarea class="input base-code" dir="ltr" spellcheck={false} rows={6} aria-label={t("base-filter-advanced")} value={node() === null ? "" : stringify(node(), { lineWidth: 0 })} onChange={(e) => save(e.currentTarget.value)} />}>
        <FilterGroup c={props.c} node={group()} root onChange={(n) => props.c.setFilters(props.scope, n)} />
      </Show>
    </section>
  );
}

export function FilterPanel(props: { c: Ctl }) {
  return (
    <>
      <Show when={props.c.result().error}>{(e) => <p class="base-err block"><TriangleAlert aria-hidden="true" /><span>{errorText(e().error)}</span><code dir="ltr">{e().src}</code></p>}</Show>
      <FilterSection c={props.c} scope="all" />
      <FilterSection c={props.c} scope="view" />
    </>
  );
}

// ---------- Properties and formulas ----------

const allMethods = [...new Set(Object.values(METHODS).flat())];

export function FormulaForm(props: { c: Ctl; name: string; onClose: () => void }) {
  const c = props.c;
  const old = props.name;
  const [name, setName] = createSignal(old);
  const [src, setSrc] = createSignal(c.def().formulas[old] ?? "");
  let area!: HTMLTextAreaElement;
  const [caret, setCaret] = createSignal(0);
  const result = createMemo((): { v: Value | ExprError; ok: boolean } | null => {
    if (!src().trim()) return null;
    try {
      const node = parse(src());
      const file = c.result().rows[0]?.file ?? baseVault().files[0];
      if (!file) return { v: null, ok: true };
      return { v: evaluate(node, context(baseVault().host, file, c.self(), { ...c.def().formulas, [name().trim() || "\0"]: src() })), ok: true };
    } catch (e) { return { v: e instanceof ExprError ? e : new ExprError("syntax"), ok: false }; }
  });
  /** Properties and functions that go on with the word before the cursor. */
  const hints = createMemo((): { label: string; insert: string; cut: number }[] => {
    const before = src().slice(0, caret());
    if ((before.match(/"/g) ?? []).length % 2) return [];
    const m = /([\p{L}\p{M}\p{N}_.\])"]*\.)?([\p{L}_][\p{L}\p{M}\p{N}_]*)?$/u.exec(before)!;
    const word = (m[2] ?? "").toLowerCase();
    const own = m[1] ?? "";
    if (!word && !own) return [];
    const from = own === "file." ? [...FILE_PROPS, "properties", ...METHODS.file.map((x) => `${x}()`)]
      : own === "formula." ? Object.keys(c.def().formulas).filter((x) => x !== old)
      : own === "note." ? noteProps()
      : own ? allMethods.map((x) => `${x}()`)
      : [...noteProps().map((k) => refText(`note.${k}`)), ...GLOBALS.map((x) => `${x}()`), "file.", "formula."];
    return from.filter((x) => x.toLowerCase().startsWith(word) && x.toLowerCase() !== word).slice(0, 8).map((x) => ({ label: x, insert: x, cut: word.length }));
  });
  const insert = (h: { insert: string; cut: number }) => {
    const at = caret() - h.cut;
    const next = src().slice(0, at) + h.insert + src().slice(caret());
    setSrc(next);
    const pos = at + h.insert.length - (h.insert.endsWith("()") ? 1 : 0);
    queueMicrotask(() => { area.focus(); area.setSelectionRange(pos, pos); setCaret(pos); });
  };
  const taken = () => name().trim() !== old && name().trim() in c.def().formulas;
  const save = (e: Event) => {
    e.preventDefault();
    const n = name().trim();
    if (!n || !src().trim() || taken()) return;
    c.edit((d) => {
      if (old && old !== n) {
        d.deleteIn(["formulas", old]);
        // Views name the formula in many places: follow the new name there.
        const swap = (x: unknown): unknown => (x === `formula.${old}` ? `formula.${n}` : Array.isArray(x) ? x.map(swap) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k === `formula.${old}` ? `formula.${n}` : k, swap(v)])) : x);
        for (const k of ["views", "properties"]) if (d.has(k)) d.set(k, d.createNode(swap((d.toJS() as Record<string, unknown>)[k])));
      }
      d.setIn(["formulas", n], src().trim());
      if (!old) d.setIn(["views", c.index(), "order"], d.createNode([...c.cols(), `formula.${n}`].map(writeId)));
    });
    props.onClose();
  };
  const remove = () => {
    c.edit((d) => {
      d.deleteIn(["formulas", old]);
      const id = `formula.${old}`;
      c.def().views.forEach((v, i) => { if (v.order.includes(id)) d.setIn(["views", i, "order"], d.createNode(v.order.filter((x) => x !== id).map(writeId))); });
    });
    props.onClose();
  };
  const track = () => setCaret(area.selectionStart);
  return (
    <form class="base-formula" onSubmit={save}>
      <label class="base-field"><span>{t("base-formula-name")}</span><input class="input sm" classList={{ invalid: taken() }} dir="auto" value={name()} onInput={(e) => setName(e.currentTarget.value)} ref={(el) => queueMicrotask(() => { if (!old) el.focus(); else area.focus(); })} /></label>
      <label class="base-field"><span>{t("base-formula")}</span>
        <textarea ref={area} class="input base-code" classList={{ invalid: result()?.ok === false }} dir="ltr" spellcheck={false} rows={3} value={src()} onInput={(e) => { setSrc(e.currentTarget.value); track(); }} onKeyUp={track} onClick={track}
          onKeyDown={(e) => { if (e.key === "Tab" && !e.shiftKey && hints().length) { e.preventDefault(); insert(hints()[0]); } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save(e); }} />
      </label>
      <Show when={hints().length}><div class="base-hints" dir="ltr"><For each={hints()}>{(h) => <button type="button" class="chip sm" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(h)}>{h.label}</button>}</For></div></Show>
      <Show when={result()}>{(r) => <p class="base-preview" classList={{ ok: r().ok }}><Show when={r().ok} fallback={<CellValue value={r().v} />}><Check aria-hidden="true" /><CellValue value={r().v} /></Show></p>}</Show>
      <div class="base-line end">
        <Show when={old}><button type="button" class="btn sm" onClick={remove}><Trash2 aria-hidden="true" />{t("action-delete")}</button></Show>
        <button type="button" class="btn sm" onClick={props.onClose}>{t("action-cancel")}</button>
        <button class="btn sm primary" disabled={!name().trim() || !src().trim() || taken()}>{t("action-save")}</button>
      </div>
    </form>
  );
}

export function PropsPanel(props: { c: Ctl; formula: string | null; setFormula: (n: string | null) => void }) {
  const c = props.c;
  const all = useProps(c);
  const [q, setQ] = createSignal("");
  const save = (ids: string[]) => c.setView(["order"], ids.map(writeId));
  const others = createMemo(() => { const s = q().trim().toLocaleLowerCase(); return [...all().formula, ...all().note, ...all().file].filter((id) => !c.cols().includes(id) && (!s || c.name(id).toLocaleLowerCase().includes(s) || id.toLowerCase().includes(s))); });
  const Edit = (p: { id: string }) => <Show when={p.id.startsWith("formula.")}><button class="icon-btn sm" title={t("base-edit-formula")} aria-label={`${t("base-edit-formula")}: ${c.name(p.id)}`} onClick={() => props.setFormula(p.id.slice(8))}><Pencil /></button></Show>;
  onCleanup(() => props.setFormula(null));
  return (
    <Show when={props.formula === null} fallback={<Show when={props.formula !== null && { n: props.formula }} keyed>{(f) => <FormulaForm c={c} name={f.n!} onClose={() => props.setFormula(null)} />}</Show>}>
      <OrderList items={c.cols()} onMove={(a, b) => save(moved(c.cols(), a, b))}>
        {(id) => (
          <>
            <label class="base-check"><input type="checkbox" checked disabled={c.cols().length < 2} onChange={() => save(c.cols().filter((x) => x !== id()))} /><Show when={id().startsWith("formula.")}><SquareFunction aria-hidden="true" /></Show><span dir="auto">{c.name(id())}</span></label>
            <Edit id={id()} />
          </>
        )}
      </OrderList>
      <div class="base-line">
        <input class="input sm" type="search" dir="auto" placeholder={t("base-find-prop")} aria-label={t("base-find-prop")} value={q()} onInput={(e) => setQ(e.currentTarget.value)} />
        <button class="btn sm" onClick={() => props.setFormula("")}><SquareFunction aria-hidden="true" />{t("base-add-formula")}</button>
      </div>
      <ul class="base-others">
        <For each={others().slice(0, 60)}>
          {(id) => <li><label class="base-check" title={id}><input type="checkbox" checked={false} onChange={() => save([...c.cols(), id])} /><Show when={id.startsWith("formula.")}><SquareFunction aria-hidden="true" /></Show><span dir="auto">{c.name(id)}</span></label><Edit id={id} /></li>}
        </For>
      </ul>
    </Show>
  );
}

// ---------- The view's settings ----------

function Field(props: { label: string; children: JSX.Element }) { return <label class="base-field"><span>{props.label}</span>{props.children}</label>; }

export function ViewPanel(props: { c: Ctl }) {
  const c = props.c;
  const opt = () => c.view().opt;
  const type = () => c.view().type;
  const views = () => c.def().views;
  const choice = (key: string, cur: string, values: readonly string[], label: (v: string) => string) => (
    <select class="select sm" onChange={(e) => c.setView([key], e.currentTarget.value)}><For each={values}>{(v) => <option value={v} selected={v === cur}>{label(v)}</option>}</For></select>
  );
  const number = (key: string, cur: number, min: number, max: number, step: number, unit: string) => (
    <span class="set-range"><input type="range" min={min} max={max} step={step} value={cur} onChange={(e) => c.setView([key], Number(e.currentTarget.value))} /><output>{cur}{unit}</output></span>
  );
  const order = (from: number, to: number) => {
    const here = c.index();
    c.edit((d) => { const js = (d.toJS() as { views: unknown[] }).views; d.set("views", d.createNode(moved(js, from, to))); });
    c.setUi("index", from === here ? to : from < here && to >= here ? here - 1 : from > here && to <= here ? here + 1 : here);
  };
  const duplicate = () => {
    c.edit((d) => { const js = (d.toJS() as { views: Record<string, unknown>[] }).views; js.splice(c.index() + 1, 0, { ...js[c.index()], name: `${c.view().name} 2` }); d.set("views", d.createNode(js)); });
    c.setUi("index", c.index() + 1);
  };
  const remove = () => { const i = c.index(); c.edit((d) => { d.deleteIn(["views", i]); }); c.setUi("index", Math.max(0, i - 1)); };
  return (
    <>
      <div class="base-fields">
        <Field label={t("base-view-name")}><input class="input sm" dir="auto" value={c.view().name} onChange={(e) => { const v = e.currentTarget.value.trim(); if (v) c.setView(["name"], v); else e.currentTarget.value = c.view().name; }} /></Field>
        <Field label={t("base-layout")}>
          <select class="select sm" onChange={(e) => c.setView(["type"], e.currentTarget.value)}>
            <Show when={!["table", "cards", "list", "kanban"].includes(type())}><option value={type()} selected>{type()}</option></Show>
            <For each={["table", "cards", "list", "kanban"] as const}>{(v) => <option value={v} selected={v === type()}>{t(`base-layout-${v}`)}</option>}</For>
          </select>
        </Field>
        <Switch>
          <Match when={type() === "table"}><Field label={t("base-row-height")}>{choice("rowHeight", String(opt().rowHeight ?? "short"), ROW_HEIGHTS, (v) => t(`base-height-${v as "short"}`))}</Field></Match>
          <Match when={type() === "cards" || type() === "kanban"}>
            <Field label={t(type() === "cards" ? "base-card-size" : "base-column-width")}>{type() === "cards" ? number("cardSize", Number(opt().cardSize) || 200, 80, 600, 10, "px") : number("columnWidth", Number(opt().columnWidth) || 260, 160, 600, 10, "px")}</Field>
            <Field label={t("base-image")}><PropSelect c={c} value={imageProp(c) ?? ""} none={t("base-image-none")} label={t("base-image")} onChange={(id) => c.setView(["image"], id || undefined)} /></Field>
            <Show when={imageProp(c)}>
              <Field label={t("base-image-fit")}>{choice("imageFit", String(opt().imageFit ?? "cover").toLowerCase(), ["cover", "contain"], (v) => t(`base-fit-${v as "cover"}`))}</Field>
              <Field label={t("base-image-ratio")}>{number("imageAspectRatio", Number(opt().imageAspectRatio) || (type() === "cards" ? 1 : 0.5), 0.25, 2.5, 0.05, "")}</Field>
            </Show>
          </Match>
          <Match when={type() === "list"}>
            <Field label={t("base-markers")}>{choice("markers", /number/i.test(String(opt().markers)) ? "numbers" : /none/i.test(String(opt().markers)) ? "none" : "bullets", ["bullets", "numbers", "none"], (v) => t(`base-markers-${v as "none"}`))}</Field>
            <label class="base-check"><input type="checkbox" checked={!!opt().indentProperties} onChange={(e) => c.setView(["indentProperties"], e.currentTarget.checked || undefined)} /><span>{t("base-indent")}</span></label>
            <Show when={!opt().indentProperties}><Field label={t("base-separator")}><input class="input sm base-sep" dir="auto" value={typeof opt().separator === "string" ? String(opt().separator) : ","} onChange={(e) => c.setView(["separator"], e.currentTarget.value === "," ? undefined : e.currentTarget.value)} /></Field></Show>
          </Match>
        </Switch>
      </div>
      <Show when={views().length > 1}>
        <h3 class="section-title">{t("base-views-order")}</h3>
        <OrderList items={views()} onMove={order}>{(v, i) => <button class="base-view-pick" aria-current={i === c.index()} onClick={() => c.setIndex(i)}><span dir="auto">{v().name}</span></button>}</OrderList>
      </Show>
      <div class="base-line">
        <button class="btn sm" onClick={duplicate}><CopyPlus aria-hidden="true" />{t("menu-duplicate")}</button>
        <button class="btn sm" disabled={views().length < 2} onClick={remove}><Trash2 aria-hidden="true" />{t("base-delete-view")}</button>
      </div>
    </>
  );
}

