// The helpers that Obsidian puts on the browser's own objects (el.createDiv,
// list.contains, el.setText and so on). Plugins use them everywhere. They are
// added only when the first plugin starts, and nothing in the app needs them.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

interface Info { cls?: string | string[]; text?: string | DocumentFragment; attr?: Record<string, string | number | boolean | null>; title?: string; parent?: Node; value?: string; type?: string; prepend?: boolean; placeholder?: string; href?: string }

function dress(el: Element, o: Info | string | undefined, parent?: Node): void {
  const info: Info = typeof o === "string" ? { cls: o } : o ?? {};
  if (info.cls) el.setAttribute("class", Array.isArray(info.cls) ? info.cls.join(" ") : info.cls);
  if (info.text !== undefined) { if (typeof info.text === "object" && info.text) el.append(info.text); else el.textContent = String(info.text); }
  for (const [k, v] of Object.entries(info.attr ?? {})) setAttr(el, k, v);
  for (const k of ["title", "type", "value", "placeholder", "href"] as const) if (info[k] !== undefined) { if (k in el && k !== "title") (el as Any)[k] = info[k]; else el.setAttribute(k, info[k]!); }
  const at = info.parent ?? parent;
  if (at) { if (info.prepend) at.insertBefore(el, at.firstChild); else at.appendChild(el); }
}
function setAttr(el: Element, k: string, v: string | number | boolean | null): void {
  if (v === null || v === false) el.removeAttribute(k); else el.setAttribute(k, v === true ? "true" : String(v));
}
export function makeEl(tag: string, o?: Info | string, cb?: (el: Any) => void, parent?: Node): Any {
  const el = document.createElement(tag);
  dress(el, o, parent);
  cb?.(el);
  return el;
}
function makeSvg(tag: string, o?: Info | string, cb?: (el: Any) => void, parent?: Node): Any {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  dress(el, o, parent);
  cb?.(el);
  return el;
}

const EVENTS = Symbol("delegated");
function delegate(this: Any, type: string, selector: string, listener: (this: Any, e: Event, target: HTMLElement) => unknown, options?: boolean | AddEventListenerOptions): void {
  const callback = (e: Event) => {
    const hit = (e.target as Element | null)?.closest?.(selector) as HTMLElement | null;
    if (hit && (this === document || this.contains(hit))) listener.call(this, e, hit);
  };
  (this[EVENTS] ??= []).push({ type, selector, listener, callback, options });
  this.addEventListener(type, callback, options);
}
function undelegate(this: Any, type: string, selector: string, listener: unknown): void {
  const list: Any[] = this[EVENTS] ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    const x = list[i];
    if (x.type === type && x.selector === selector && x.listener === listener) { this.removeEventListener(type, x.callback, x.options); list.splice(i, 1); }
  }
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Called on the document itself, the new element is only made. */
const home = (n: Node): Node | undefined => (n.nodeType === Node.DOCUMENT_NODE ? undefined : n);

let done = false;
export function installDom(): void {
  if (done) return;
  done = true;
  // Not enumerable, so that `for in` and spreading behave as before; what the browser has already is left alone.
  const add = (target: Any, props: Record<string, unknown>) => { for (const [k, value] of Object.entries(props)) if (!(k in target)) Object.defineProperty(target, k, { value, writable: true, configurable: true }); };
  const get = (target: Any, props: Record<string, (this: Any) => unknown>) => { for (const [k, fn] of Object.entries(props)) if (!(k in target)) Object.defineProperty(target, k, { get: fn, configurable: true }); };

  add(Object, { isEmpty: (o: object) => { for (const k in o) if (Object.prototype.hasOwnProperty.call(o, k)) return false; return true; }, each: (o: Any, cb: Any, ctx?: Any) => { for (const k in o) if (cb.call(ctx, o[k], k) === false) return false; return true; } });
  add(Array, { combine: (lists: unknown[][]) => lists.flat() });
  add(Array.prototype, {
    first(this: unknown[]) { return this[0]; },
    last(this: unknown[]) { return this[this.length - 1]; },
    contains(this: unknown[], x: unknown) { return this.includes(x); },
    remove(this: unknown[], x: unknown) { for (let i = this.length - 1; i >= 0; i--) if (this[i] === x) this.splice(i, 1); },
    shuffle(this: unknown[]) { for (let i = this.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [this[i], this[j]] = [this[j], this[i]]; } return this; },
    unique(this: unknown[]) { return [...new Set(this)]; },
  });
  add(Math, { clamp: (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), square: (v: number) => v * v });
  add(String, { isString: (x: unknown) => typeof x === "string" });
  add(Number, { isNumber: (x: unknown) => typeof x === "number" });
  add(String.prototype, {
    contains(this: string, x: string) { return this.includes(x); },
    format(this: string, ...a: string[]) { return this.replace(/{(\d+)}/g, (m, n) => a[Number(n)] ?? m); },
  });
  add(Node.prototype, {
    detach(this: ChildNode) { this.parentNode?.removeChild(this); },
    empty(this: Node) { while (this.lastChild) this.removeChild(this.lastChild); },
    insertAfter(this: Node, node: Node, child: Node | null) { this.insertBefore(node, child ? child.nextSibling : this.firstChild); return node; },
    indexOf(this: Node, other: Node) { return Array.prototype.indexOf.call(this.childNodes, other); },
    setChildrenInPlace(this: Node, next: Node[]) {
      const keep = new Set(next);
      for (const c of [...this.childNodes]) if (!keep.has(c)) this.removeChild(c);
      next.forEach((c, i) => { if (this.childNodes[i] !== c) this.insertBefore(c, this.childNodes[i] ?? null); });
    },
    appendText(this: Node, text: string) { this.appendChild(document.createTextNode(text)); },
    instanceOf(this: Node, type: new () => unknown) { return this instanceof type; },
    createEl(this: Node, tag: string, o?: Info | string, cb?: Any) { return makeEl(tag, o, cb, home(this)); },
    createDiv(this: Node, o?: Info | string, cb?: Any) { return makeEl("div", o, cb, home(this)); },
    createSpan(this: Node, o?: Info | string, cb?: Any) { return makeEl("span", o, cb, home(this)); },
    createSvg(this: Node, tag: string, o?: Info | string, cb?: Any) { return makeSvg(tag, o, cb, home(this)); },
  });
  get(Node.prototype, { doc() { return this.ownerDocument ?? document; }, win() { return (this.ownerDocument ?? document).defaultView ?? window; }, constructorWin() { return window; } });
  add(Element.prototype, {
    getText(this: Element) { return this.textContent ?? ""; },
    setText(this: Element, v: string | DocumentFragment) { this.replaceChildren(typeof v === "string" ? document.createTextNode(v) : v ?? ""); },
    addClass(this: Element, ...c: string[]) { this.classList.add(...c.flatMap((x) => String(x ?? "").split(/\s+/).filter(Boolean))); },
    addClasses(this: Element, c: string[]) { this.classList.add(...c); },
    removeClass(this: Element, ...c: string[]) { this.classList.remove(...c.flatMap((x) => String(x ?? "").split(/\s+/).filter(Boolean))); },
    removeClasses(this: Element, c: string[]) { this.classList.remove(...c); },
    toggleClass(this: Element, c: string | string[], on: boolean) { for (const x of Array.isArray(c) ? c : c.split(/\s+/).filter(Boolean)) this.classList.toggle(x, !!on); },
    hasClass(this: Element, c: string) { return this.classList.contains(c); },
    setAttr(this: Element, k: string, v: string | number | boolean | null) { setAttr(this, k, v); },
    setAttrs(this: Element, o: Record<string, string | number | boolean | null>) { for (const [k, v] of Object.entries(o)) setAttr(this, k, v); },
    getAttr(this: Element, k: string) { return this.getAttribute(k); },
    matchParent(this: Element, sel: string, last?: Element) { for (let x: Element | null = this; x; x = x.parentElement) { if (x.matches(sel)) return x; if (x === last) break; } return null; },
    getCssPropertyValue(this: Element, p: string, pseudo?: string) { return getComputedStyle(this, pseudo).getPropertyValue(p).trim(); },
    isActiveElement(this: Element) { return document.activeElement === this; },
    find(this: Element, sel: string) { return this.querySelector(sel); },
    findAll(this: Element, sel: string) { return [...this.querySelectorAll(sel)]; },
    findAllSelf(this: Element, sel: string) { return [...(this.matches(sel) ? [this] : []), ...this.querySelectorAll(sel)]; },
    setCssStyles(this: HTMLElement, o: Record<string, string>) { Object.assign(this.style, o); },
    setCssProps(this: HTMLElement, o: Record<string, string>) { for (const [k, v] of Object.entries(o)) this.style.setProperty(k, v); },
  });
  add(DocumentFragment.prototype, { find(this: DocumentFragment, sel: string) { return this.querySelector(sel); }, findAll(this: DocumentFragment, sel: string) { return [...this.querySelectorAll(sel)]; } });
  add(HTMLElement.prototype, {
    show(this: HTMLElement) { this.style.removeProperty("display"); },
    hide(this: HTMLElement) { this.style.display = "none"; },
    toggle(this: HTMLElement, on: boolean) { if (on) this.style.removeProperty("display"); else this.style.display = "none"; },
    toggleVisibility(this: HTMLElement, on: boolean) { this.style.visibility = on ? "" : "hidden"; },
    isShown(this: HTMLElement) { return !!this.offsetParent; },
    on: delegate, off: undelegate,
    onClickEvent(this: HTMLElement, fn: Any, o?: Any) { this.addEventListener("click", fn, o); this.addEventListener("auxclick", fn, o); },
    onNodeInserted(this: HTMLElement, fn: () => void, once?: boolean) {
      let was = this.isConnected;
      const look = new MutationObserver(() => { if (this.isConnected && !was) { fn(); if (once) look.disconnect(); } was = this.isConnected; });
      look.observe(document.body, { childList: true, subtree: true });
      return () => look.disconnect();
    },
    onWindowMigrated() { return () => undefined; },
    trigger(this: HTMLElement, type: string) { this.dispatchEvent(new Event(type, { bubbles: true, cancelable: true })); },
  });
  get(HTMLElement.prototype, {
    innerWidth() { const c = getComputedStyle(this); return this.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight); },
    innerHeight() { const c = getComputedStyle(this); return this.clientHeight - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom); },
  });
  add(Document.prototype, { on: delegate, off: undelegate });
  get(UIEvent.prototype, { targetNode() { return this.target instanceof Node ? this.target : null; }, win() { return window; }, doc() { return document; } });
  add(UIEvent.prototype, { instanceOf(this: Event, type: new () => unknown) { return this instanceof type; } });
  add(window, {
    createEl: (tag: string, o?: Info | string, cb?: Any) => makeEl(tag, o, cb),
    createDiv: (o?: Info | string, cb?: Any) => makeEl("div", o, cb),
    createSpan: (o?: Info | string, cb?: Any) => makeEl("span", o, cb),
    createSvg: (tag: string, o?: Info | string, cb?: Any) => makeSvg(tag, o, cb),
    createFragment: (cb?: (f: DocumentFragment) => void) => { const f = document.createDocumentFragment(); cb?.(f); return f; },
    fish: (sel: string) => document.querySelector(sel), fishAll: (sel: string) => [...document.querySelectorAll(sel)],
    isBoolean: (x: unknown) => typeof x === "boolean",
    ready: (fn: () => void) => { if (document.readyState !== "loading") fn(); else document.addEventListener("DOMContentLoaded", fn); },
    sleep, nextFrame, activeWindow: window, activeDocument: document,
    ajaxPromise: async (o: { url: string; method?: string; data?: BodyInit; headers?: HeadersInit }) => (await fetch(o.url, { method: o.method ?? "GET", body: o.data, headers: o.headers })).text(),
  });
}
