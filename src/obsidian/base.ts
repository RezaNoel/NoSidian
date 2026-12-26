// Obsidian's plain building blocks: events, components, key scopes and the
// small functions its module gives to plugins.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { createElement, icons } from "lucide";
import { parse, stringify } from "yaml";
import { attachTo } from "./tooltip";
import type { Cache } from "./cache";

export type Any = any;

export interface EventRef { e: Events; name: string; fn: (...a: Any[]) => unknown; ctx?: Any }
export class Events {
  private _refs: Record<string, EventRef[]> = {};
  on(name: string, fn: (...a: Any[]) => unknown, ctx?: Any): EventRef {
    const ref = { e: this as Events, name, fn, ctx };
    (this._refs[name] ??= []).push(ref);
    return ref;
  }
  off(name: string, fn: (...a: Any[]) => unknown): void { this._refs[name] = (this._refs[name] ?? []).filter((r) => r.fn !== fn); }
  offref(ref: EventRef): void { if (ref) this._refs[ref.name] = (this._refs[ref.name] ?? []).filter((r) => r !== ref); }
  trigger(name: string, ...data: Any[]): void { for (const r of [...(this._refs[name] ?? [])]) this.tryTrigger(r, data); }
  /** One plugin's mistake must not stop the others. */
  tryTrigger(r: EventRef, data: Any[]): void { try { const p = r.fn.apply(r.ctx, data) as Any; if (p?.catch) p.catch((e: unknown) => console.error(e)); } catch (e) { console.error(e); } }
}

export class Component {
  _loaded = false;
  _children: Component[] = [];
  _cleanups: (() => unknown)[] = [];
  load(): Any {
    if (this._loaded) return;
    this._loaded = true;
    const r = (this.onload as () => unknown)();
    const kids = () => { for (const c of [...this._children]) c.load(); };
    if ((r as Any)?.then) return (r as Promise<unknown>).then(kids);
    kids();
  }
  onload(): Any { /* for plugins */ }
  unload(): void {
    if (!this._loaded) return;
    this._loaded = false;
    for (const c of this._children.splice(0)) c.unload();
    for (const f of this._cleanups.splice(0).reverse()) { try { f(); } catch (e) { console.error(e); } }
    try { this.onunload(); } catch (e) { console.error(e); }
  }
  onunload(): void { /* for plugins */ }
  addChild<T extends Component>(c: T): T { this._children.push(c); if (this._loaded) c.load(); return c; }
  removeChild<T extends Component>(c: T): T { const i = this._children.indexOf(c); if (i >= 0) this._children.splice(i, 1); c.unload(); return c; }
  register(f: () => unknown): void { this._cleanups.push(f); }
  registerEvent(ref: EventRef): void { if (ref) this.register(() => ref.e.offref(ref)); }
  registerDomEvent(el: EventTarget, type: string, fn: Any, o?: Any): void { el.addEventListener(type, fn, o); this.register(() => el.removeEventListener(type, fn, o)); }
  registerScopeEvent(h: Any): void { this.register(() => h?.scope?.unregister(h)); }
  registerInterval(id: number): number { this.register(() => clearInterval(id)); return id; }
}

const mac = () => /Mac|iPhone|iPad/.test(navigator.platform);
const MODS = ["Alt", "Ctrl", "Meta", "Shift"] as const;
const modsOf = (e: KeyboardEvent | MouseEvent | TouchEvent) => MODS.filter((m) => (m === "Alt" ? e.altKey : m === "Ctrl" ? e.ctrlKey : m === "Meta" ? e.metaKey : e.shiftKey)).join(",");
const modsText = (list: string[]) => [...new Set(list.map((m) => (m === "Mod" ? (mac() ? "Meta" : "Ctrl") : m)))].sort().join(",");

export class Scope {
  keys: { modifiers: string | null; key: string | null; func: Any; scope: Scope }[] = [];
  constructor(public parent?: Scope) {}
  register(modifiers: string[] | null, key: string | null, func: Any): Any { const h = { modifiers: modifiers && modsText(modifiers), key, func, scope: this }; this.keys.push(h); return h; }
  unregister(h: Any): void { this.keys = this.keys.filter((x) => x !== h); }
  handleKey(e: KeyboardEvent): unknown {
    const mods = modsOf(e);
    for (const k of this.keys) {
      if (k.key !== null && k.key.toLowerCase() !== e.key.toLowerCase() && `Key${k.key.toUpperCase()}` !== e.code) continue;
      if (k.modifiers !== null && k.modifiers !== mods) continue;
      const r = k.func(e, { modifiers: mods, key: e.key, vkey: e.key });
      if (r !== undefined) return r;
    }
    return this.parent?.handleKey(e);
  }
}

export class Keymap {
  scopes: Scope[] = [];
  private root = new Scope();
  getRootScope(): Scope { return this.root; }
  /** True when a plugin has dealt with the key or wants it for itself, so the app's own shortcut stays out of it. */
  handle(e: KeyboardEvent, view?: Scope | null): boolean {
    const r = (this.scopes[this.scopes.length - 1] ?? view ?? this.root).handleKey(e);
    if (r === false) { e.preventDefault(); e.stopPropagation(); }
    return r === false || r === true;
  }
  pushScope(s: Scope): void { this.scopes.push(s); }
  popScope(s: Scope): void { this.scopes = this.scopes.filter((x) => x !== s); }
  static isModifier(e: Any, m: string): boolean { return m === "Mod" ? (mac() ? e.metaKey : e.ctrlKey) : m === "Ctrl" ? e.ctrlKey : m === "Meta" ? e.metaKey : m === "Alt" ? e.altKey : e.shiftKey; }
  static isModEvent(e?: Any): "tab" | "split" | "window" | false {
    if (!e) return false;
    if (e.button === 1) return "tab";
    if (!Keymap.isModifier(e, "Mod")) return false;
    return e.altKey ? (e.shiftKey ? "window" : "split") : "tab";
  }
}

// ---------- icons ----------
const own = new Map<string, string>();
const pascal = (id: string) => id.replace(/(^|-)([a-z0-9])/g, (_, _d, c: string) => c.toUpperCase());
const OLD: Record<string, string> = { "info": "info", "gear": "settings", "cross": "x", "cross-in-box": "x-square", "trash": "trash-2", "magnifying-glass": "search", "popup-open": "maximize-2", "document": "file", "documents": "files", "bullet-list": "list", "pencil": "pencil", "links-coming-in": "link", "links-going-out": "link-2", "dot-network": "git-fork", "folder": "folder", "star": "star", "checkbox-glyph": "square-check", "checkmark": "check", "reset": "rotate-ccw", "sync": "refresh-cw", "duplicate-glyph": "copy", "right-arrow": "arrow-right", "left-arrow": "arrow-left", "up-chevron-glyph": "chevron-up", "down-chevron-glyph": "chevron-down", "vertical-three-dots": "ellipsis-vertical", "any-key": "square", "calendar-with-checkmark": "calendar-check", "clock": "clock", "create-new": "square-pen", "enter": "corner-down-left", "expand-vertically": "unfold-vertical", "hashtag": "hash", "help": "circle-help", "image-file": "file-image", "install": "download", "left-arrow-with-tail": "arrow-left", "right-arrow-with-tail": "arrow-right", "lines-of-text": "text", "link": "link", "merge-files": "merge", "microphone": "mic", "paste": "clipboard-paste", "pin": "pin", "play-audio-glyph": "play", "plus-with-circle": "circle-plus", "presentation": "presentation", "quote-glyph": "quote", "search": "search", "split": "split", "stacked-levels": "layers", "switch": "toggle-left", "undo-glyph": "undo", "redo-glyph": "redo", "vault": "vault", "wand": "wand", "paper-plane": "send", "tag-glyph": "tag", "go-to-file": "file-symlink", "horizontal-split": "rows-2", "vertical-split": "columns-2", "open-elsewhere-glyph": "external-link", "two-columns": "columns-2", "check-in-circle": "circle-check", "alert-triangle": "triangle-alert", "alert-circle": "circle-alert", "edit": "square-pen", "edit-3": "pen-line", "more-horizontal": "ellipsis", "more-vertical": "ellipsis-vertical", "check-circle": "circle-check-big", "x-circle": "circle-x", "plus-circle": "circle-plus", "help-circle": "circle-help", "play-circle": "circle-play", "bar-chart": "chart-no-axes-column", "layout": "panels-top-left", "sidebar": "panel-left", "home": "house", "loader-2": "loader-circle", "filter": "funnel", "unlock": "lock-open", "sort-asc": "arrow-up-narrow-wide", "sort-desc": "arrow-down-wide-narrow" };
export const addIcon = (id: string, svg: string): void => { own.set(id, svg); };
export const removeIcon = (id: string): void => { own.delete(id); };
export const getIconIds = (): string[] => [...own.keys(), ...Object.keys(icons).map((k) => `lucide-${k.replace(/([a-z])([A-Z0-9])/g, "$1-$2").replace(/([0-9])([A-Z])/g, "$1-$2").toLowerCase()}`)];
export function getIcon(id: string): SVGSVGElement | null {
  const name = String(id ?? "").replace(/^lucide-/, "");
  const mine = own.get(id) ?? own.get(name);
  if (mine !== undefined) {
    const box = document.createElement("div");
    box.innerHTML = /^\s*<svg/i.test(mine) ? mine : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${mine}</svg>`;
    const svg = box.querySelector("svg");
    svg?.classList.add("svg-icon", id);
    return svg;
  }
  const all = icons as unknown as Record<string, Any>;
  const node = all[pascal(name)] ?? all[pascal(OLD[name] ?? "")];
  if (!node) return null;
  const svg = createElement(node) as unknown as SVGSVGElement;
  svg.setAttribute("class", `svg-icon lucide-${name}`);
  return svg;
}
export function setIcon(el: HTMLElement, id: string): void {
  const svg = getIcon(id);
  el.replaceChildren(...(svg ? [svg] : []));
}

// ---------- text and data ----------
export const parseYaml = (s: string): Any => parse(s, { logLevel: "error" });
export const stringifyYaml = (o: unknown): string => stringify(o, { lineWidth: 0, nullStr: "" });
export const normalizePath = (p: string): string => { const s = String(p ?? "").replace(/[\u00a0\u202f]/g, " ").replace(/[\\/]+/g, "/").replace(/^\/|\/$/g, ""); return s.normalize("NFC") || "/"; };
export const getLinkpath = (s: string): string => parseLinktext(s).path;
export function parseLinktext(s: string): { path: string; subpath: string } { const i = s.indexOf("#"); return { path: (i < 0 ? s : s.slice(0, i)).replace(/\u00a0/g, " ").trim(), subpath: i < 0 ? "" : s.slice(i) }; }
export const stripHeading = (s: string): string => s.replace(/[!"#$%&()*+,.:;<=>?@^`{|}~/[\]\\\r\n]/g, " ").replace(/\s+/g, " ").trim();
export const stripHeadingForLink = (s: string): string => s.replace(/([:#|^\\\r\n]|%%|\[\[|]])/g, " ").replace(/\s+/g, " ").trim();

export function debounce(cb: Any, timeout = 0, reset = false): Any {
  let timer: ReturnType<typeof setTimeout> | null = null, args: unknown[] = [], self: Any;
  const fire = () => { timer = null; const a = args; args = []; return cb.apply(self, a); };
  const run = function (this: Any, ...a: unknown[]) { self = this; args = a; if (timer !== null && !reset) return run; if (timer !== null) clearTimeout(timer); timer = setTimeout(fire, timeout); return run; };
  return Object.assign(run, { cancel() { if (timer !== null) clearTimeout(timer); timer = null; return run; }, run() { if (timer === null) return; clearTimeout(timer); return fire(); } });
}

const strings = (v: unknown): string[] | null => (Array.isArray(v) ? v.filter((x) => x !== null && x !== undefined).map((x) => String(x).trim()).filter(Boolean) : typeof v === "string" ? v.split(/[,\n]/).map((x) => x.trim()).filter(Boolean) : typeof v === "number" ? [String(v)] : null);
export function parseFrontMatterEntry(fm: Any, key: string | RegExp): Any {
  if (!fm) return null;
  const k = Object.keys(fm).find((x) => (typeof key === "string" ? x === key : key.test(x)));
  return k === undefined ? null : fm[k] ?? null;
}
export const parseFrontMatterStringArray = (fm: Any, key: string | RegExp): string[] | null => strings(parseFrontMatterEntry(fm, key));
export const parseFrontMatterAliases = (fm: Any): string[] | null => parseFrontMatterStringArray(fm, /^aliases?$/i);
export function parseFrontMatterTags(fm: Any): string[] | null {
  const v = parseFrontMatterEntry(fm, /^tags?$/i);
  const list = typeof v === "string" ? v.split(/[,\s]+/).filter(Boolean) : strings(v);
  return list?.map((x) => (x.startsWith("#") ? x : `#${x}`)) ?? null;
}
export function getAllTags(c: Cache | null): string[] | null {
  if (!c) return null;
  return [...(parseFrontMatterTags(c.frontmatter) ?? []), ...(c.tags ?? []).map((x) => x.tag)];
}
export function getFrontMatterInfo(src: string): { exists: boolean; frontmatter: string; from: number; to: number; contentStart: number } {
  const m = /^---[ \t]*\r?\n([\s\S]*?)(?:^|\r?\n)---[ \t]*(?:\r?\n|$)/m.exec(src);
  if (!m || m.index !== 0) return { exists: false, frontmatter: "", from: 0, to: 0, contentStart: 0 };
  const from = src.indexOf("\n") + 1;
  return { exists: true, frontmatter: m[1], from, to: from + m[1].length, contentStart: m[0].length };
}
export const iterateRefs = (refs: Any[], cb: (r: Any) => boolean | void): boolean => refs.some((r) => cb(r) === true);
export const iterateCacheRefs = (c: Cache, cb: (r: Any) => boolean | void): boolean => iterateRefs([...(c.links ?? []), ...(c.embeds ?? [])], cb);
export function resolveSubpath(c: Cache, sub: string): Any {
  const parts = sub.split("#").filter(Boolean);
  const last = parts[parts.length - 1];
  if (!last) return null;
  if (last.startsWith("^")) {
    const b = c.blocks?.[last.slice(1).toLowerCase()];
    return b ? { type: "block", block: b, list: c.listItems?.find((x) => x.id === b.id), start: b.position.start, end: b.position.end } : null;
  }
  const heads = c.headings ?? [];
  let i = 0;
  for (const p of parts) {
    i = heads.findIndex((h, n) => n >= i && stripHeading(h.heading).toLowerCase() === stripHeading(p).toLowerCase());
    if (i < 0) return null;
  }
  const next = heads.find((h, n) => n > i && h.level <= heads[i].level) ?? null;
  return { type: "heading", current: heads[i], next, start: heads[i].position.start, end: next?.position.start ?? null };
}

// ---------- searching ----------
export interface SearchResult { score: number; matches: [number, number][] }
export function prepareSimpleSearch(query: string): (text: string) => SearchResult | null {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return (text) => {
    const low = text.toLowerCase();
    const matches: [number, number][] = [];
    for (const w of words) { let i = low.indexOf(w); if (i < 0) return null; for (; i >= 0; i = low.indexOf(w, i + w.length)) matches.push([i, i + w.length]); }
    return { score: words.length ? -(matches[0]?.[0] ?? 0) / 1000 : 0, matches: matches.sort((a, b) => a[0] - b[0]) };
  };
}
export function prepareFuzzySearch(query: string): (text: string) => SearchResult | null {
  const q = query.toLowerCase().replace(/\s+/g, "");
  const simple = prepareSimpleSearch(query);
  return (text) => {
    if (!q) return { score: 0, matches: [] };
    const exact = simple(text);
    if (exact) return exact;
    const low = text.toLowerCase();
    const matches: [number, number][] = [];
    let at = 0;
    for (const c of q) {
      const i = low.indexOf(c, at);
      if (i < 0) return null;
      const last = matches[matches.length - 1];
      if (last && last[1] === i) last[1] = i + 1; else matches.push([i, i + 1]);
      at = i + 1;
    }
    return { score: -1 - matches.length / 10 - matches[0][0] / 1000, matches };
  };
}
export const prepareQuery = (query: string) => ({ query, tokens: query.split(""), fuzzy: query.toLowerCase().split("") });
export const fuzzySearch = (q: { query: string }, text: string) => prepareFuzzySearch(q.query)(text);
export const sortSearchResults = (list: { match: SearchResult }[]): void => { list.sort((a, b) => b.match.score - a.match.score); };
export function renderMatches(el: HTMLElement | DocumentFragment, text: string, matches: [number, number][] | null, offset = 0): void {
  let at = 0;
  for (const [a, b] of matches ?? []) {
    const from = Math.max(at, a + offset), to = Math.min(text.length, b + offset);
    if (to <= from) continue;
    el.append(text.slice(at, from));
    const m = document.createElement("span");
    m.className = "suggestion-highlight";
    m.textContent = text.slice(from, to);
    el.append(m);
    at = to;
  }
  el.append(text.slice(at));
}
export const renderResults = (el: HTMLElement, text: string, r: SearchResult, offset = 0): void => renderMatches(el, text, r?.matches ?? null, offset);

// ---------- bytes ----------
export const arrayBufferToBase64 = (b: ArrayBuffer): string => { const u = new Uint8Array(b); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
export const base64ToArrayBuffer = (s: string): ArrayBuffer => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
export const arrayBufferToHex = (b: ArrayBuffer): string => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export const hexToArrayBuffer = (s: string): ArrayBuffer => Uint8Array.from(s.match(/../g) ?? [], (x) => parseInt(x, 16)).buffer;
export const getBlobArrayBuffer = (b: Blob): Promise<ArrayBuffer> => b.arrayBuffer();

export function setTooltip(el: HTMLElement, text: string, o?: { placement?: string }): void {
  if (!text) { el.removeAttribute("aria-label"); return; }
  el.setAttribute("aria-label", text);
  if (o?.placement) el.setAttribute("data-tooltip-position", o.placement);
  attachTo(el);
}
export const displayTooltip = (el: HTMLElement, text: string | DocumentFragment, o?: Any): void => setTooltip(el, typeof text === "string" ? text : text.textContent ?? "", o);

export class Tasks {
  private list: Promise<unknown>[] = [];
  add(cb: () => Promise<unknown>): void { this.addPromise(cb()); }
  addPromise(p: Promise<unknown>): void { this.list.push(p); }
  isEmpty(): boolean { return !this.list.length; }
  promise(): Promise<unknown> { return Promise.all(this.list); }
}
