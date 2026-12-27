// One open base: its file, the view shown, the results, and every change to
// it. The toolbar, panels and layouts all work through this.
import { createMemo, createSignal, type Accessor } from "solid-js";
import { createStore } from "solid-js/store";
import type { Document } from "yaml";
import { editBase, ensureViews, keyFor, parseBase, propId, put, readFilter, type BaseDef, type FilterNode, type ViewDef } from "../../core/bases/doc";
import { columnType, run, type Result } from "../../core/bases/query";
import { toRow } from "../../core/bases/filterRows";
import { conjOf, partsOf } from "../../core/bases/doc";
import type { FileInfo } from "../../core/bases/values";
import type { PropValue } from "../../lib/frontmatter";
import { getProp, setProp } from "../../lib/frontmatter";
import { t, type MessageKey } from "../../i18n";
import { baseVault } from "../../state/bases";
import { newNoteFolder } from "../../state/pkm";
import { propTypes } from "../../state/propOptions";
import { contents, createNote, setContent } from "../../state/vault";

export type Panel = "sort" | "group" | "filter" | "props" | "view" | "search";
export const FILE_PROPS = ["name", "basename", "path", "folder", "ext", "size", "ctime", "mtime", "tags", "links", "embeds", "backlinks"] as const;

/** What is open in a base, kept while its tab or note is drawn again. */
interface Ui { index: number; panel: Panel | null; search: string; folded: string[] }
const uis = new Map<string, ReturnType<typeof createStore<Ui>>>();
const uiFor = (key: string) => {
  let u = uis.get(key);
  if (!u) uis.set(key, (u = createStore<Ui>({ index: -1, panel: null, search: "", folded: [] })));
  return u;
};
/** Open a base at one of its views (`[[File.base#View]]`). */
export function showView(path: string, name: string, src: string): void {
  const i = parseBase(src).base.views.findIndex((v) => v.name.toLowerCase() === name.toLowerCase());
  if (i >= 0) uiFor(path)[1]("index", i);
}

export type Ctl = ReturnType<typeof createCtl>;

export function createCtl(opts: { key: string; source: Accessor<string>; save?: (text: string) => void; self: Accessor<FileInfo | null>; view?: string }) {
  const [ui, setUi] = uiFor(opts.key);
  const parsed = createMemo(() => parseBase(opts.source()));
  const def = (): BaseDef => parsed().base;
  const index = () => {
    const vs = def().views;
    if (ui.index >= 0) return Math.min(ui.index, vs.length - 1);
    return Math.max(0, opts.view ? vs.findIndex((v) => v.name.toLowerCase() === opts.view!.toLowerCase()) : 0);
  };
  const view = (): ViewDef => def().views[index()];
  const result = createMemo((): Result => run(def(), view(), baseVault().files, baseVault().host, opts.self(), ui.search));
  /** Note properties of the files this base takes in, not of the whole vault. */
  const cols = createMemo(() => (view().order.length ? view().order : ["file.name"]), undefined, { equals: (a, b) => a.join("\n") === b.join("\n") });
  const readOnly = () => !opts.save || !!parsed().error;

  const edit = (change: (d: Document) => void) => {
    if (readOnly()) return;
    const src = opts.source();
    const next = editBase(src, (d) => { ensureViews(d); change(d); });
    if (next !== src) opts.save!(next);
  };
  const setView = (path: (string | number)[], value: unknown) => edit((d) => put(d, ["views", index(), ...path], value));

  const name = (id: string): string => {
    const own = def().names[id];
    if (own) return own;
    if (id.startsWith("file.")) { const k = id.slice(5); return (FILE_PROPS as readonly string[]).includes(k) ? t(`base-file-${k}` as MessageKey) : k; }
    return id.replace(/^(note|formula)\./, "");
  };
  const types = createMemo(() => { void [baseVault(), def(), propTypes.state]; return new Map<string, string>(); });
  const MAP: Record<string, string> = { number: "number", checkbox: "boolean", date: "date", list: "list", tags: "list", links: "list", link: "link", url: "url", text: "string", image: "link" };
  const type = (id: string): string => {
    const m = types();
    let ty = m.get(id);
    if (!ty) {
      const chosen = id.startsWith("note.") ? propTypes.state[id.slice(5)] : undefined;
      m.set(id, (ty = chosen ? MAP[chosen] : columnType(id, baseVault().files, result().rows)));
    }
    return ty;
  };

  /** Folder, tags and values the filters ask for, so a new note shows up in the view it is made in. */
  const seed = () => {
    let folder: string | undefined;
    const props: [string, PropValue][] = [];
    const tags: string[] = [];
    const walk = (f: FilterNode | null) => {
      if (f === null) return;
      if (typeof f !== "string") { const c = conjOf(f), parts = partsOf(f); if (c === "and" || (c === "or" && parts.length === 1)) parts.forEach(walk); return; }
      const r = toRow(f);
      if (!r || r.expr) return;
      if (r.op === "inFolder") folder = r.value;
      else if (r.op === "hasTag") tags.push(r.value.replace(/^#/, ""));
      else if (r.op === "is" && r.prop.startsWith("note.") && r.value) props.push([r.prop.slice(5), r.value]);
      else if (r.op === "is" && r.prop === "file.folder") folder = r.value;
      else if (r.op === "contains" && r.prop.startsWith("note.") && r.value && type(r.prop) === "list") props.push([r.prop.slice(5), [r.value]]);
    };
    walk(def().filters);
    walk(view().filters);
    return { folder, tags, props };
  };
  const newNote = async (group?: { value: string | null }, made: { name?: string; body?: string; open?: boolean } = {}) => {
    const { folder, tags, props } = seed();
    let at = folder;
    let text = "";
    for (const [k, v] of props) text = setProp(text, k, v);
    if (tags.length) { const cur = getProp(text, "tags"); text = setProp(text, "tags", [...new Set([...(Array.isArray(cur) ? cur : cur ? [cur] : []), ...tags])]); }
    const g = view().groupBy?.property;
    if (group?.value && g?.startsWith("note.")) text = setProp(text, g.slice(5), type(g) === "list" ? group.value.split(", ") : group.value);
    if (group && g === "file.folder") at = group.value ?? "";
    if (made.body) text += made.body;
    return createNote(made.name || t("untitled-note"), at ?? newNoteFolder(), text || undefined, made.open ?? true, true);
  };

  return {
    ui, setUi, def, view, index, result, cols, readOnly, edit, setView, name, type, newNote,
    error: () => parsed().error,
    self: opts.self,
    setIndex: (i: number) => setUi({ index: i, panel: ui.panel === "view" ? "view" : null }),
    toggle: (p: Panel) => setUi("panel", ui.panel === p ? null : p),
    setFilters: (scope: "all" | "view", f: FilterNode | null) => { const v = f ?? undefined; if (scope === "all") edit((d) => put(d, ["filters"], v)); else setView(["filters"], v); },
    setName: (id: string, v: string) => edit((d) => { const k = keyFor(d, ["properties"], id); put(d, ["properties", k, "displayName"], v.trim() || undefined); }),
    setIn: (map: "summaries" | "columnSize", id: string, v: unknown) => edit((d) => { const at = ["views", index(), map]; put(d, [...at, keyFor(d, at, id)], v); }),
    readFilter,
  };
}

// ---------- Changing notes from a base, with undo ----------

interface Change { path: string; key: string; was: PropValue | undefined; now: PropValue | undefined }
const undo: Change[][] = [];
const redo: Change[][] = [];
const apply = (list: Change[], back: boolean) => { for (const c of list) setContent(c.path, setProp(contents[c.path] ?? "", c.key, back ? c.was : c.now)); };

export const editable = (file: FileInfo, id: string) => file.ext === "md" && id.startsWith("note.") && contents[file.path] !== undefined;
export const rawValue = (file: FileInfo, id: string) => getProp(contents[file.path] ?? "", propId(id).slice(5));

export function setCells(list: { file: FileInfo; id: string; value: PropValue | undefined }[]): void {
  const changes = list.filter((x) => editable(x.file, x.id)).map((x): Change => ({ path: x.file.path, key: x.id.slice(5), was: rawValue(x.file, x.id), now: x.value }))
    .filter((c) => JSON.stringify(c.was ?? "") !== JSON.stringify(c.now ?? ""));
  if (!changes.length) return;
  apply(changes, false);
  undo.push(changes);
  if (undo.length > 100) undo.shift();
  redo.length = 0;
}
export function stepHistory(dir: "undo" | "redo"): boolean {
  const list = (dir === "undo" ? undo : redo).pop();
  if (!list) return false;
  apply(list, dir === "undo");
  (dir === "undo" ? redo : undo).push(list);
  return true;
}

export const [moving, setMoving] = createSignal<string | null>(null);
