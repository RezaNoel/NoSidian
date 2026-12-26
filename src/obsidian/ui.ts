// Obsidian's windows, menus, notices and settings rows, drawn with this app's look.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { openMenu, type MenuItem as Row } from "../components/ContextMenu";
import moment from "moment";
import { Component, Scope, debounce, getIcon, prepareFuzzySearch, renderResults, setIcon, setTooltip, sortSearchResults, type Any } from "./base";
import { makeEl } from "./dom";

const div = (cls: string, parent?: Node): HTMLDivElement => makeEl("div", cls, undefined, parent);
const fill = (el: HTMLElement, v: string | DocumentFragment) => { el.replaceChildren(typeof v === "string" ? document.createTextNode(v) : v); };
/** The running app, for what is made without being given one. */
export const current: { app: Any } = { app: null };

// ---------- notices ----------
let notices: HTMLElement | null = null;
export class Notice {
  noticeEl: HTMLElement; containerEl: HTMLElement; messageEl: HTMLElement;
  constructor(message: string | DocumentFragment, duration = 5000) {
    if (!notices?.isConnected) { notices = div("notice-container ob-scope"); notices.setAttribute("role", "status"); document.body.append(notices); }
    this.containerEl = div("notice glass-modal", notices);
    this.noticeEl = this.containerEl;
    this.messageEl = div("notice-message", this.containerEl);
    this.setMessage(message);
    this.containerEl.addEventListener("click", () => this.hide());
    if (duration > 0) setTimeout(() => this.hide(), duration);
  }
  setMessage(m: string | DocumentFragment): this { fill(this.messageEl, typeof m === "string" ? m : m ?? ""); return this; }
  hide(): void { this.containerEl.remove(); }
}

// ---------- dialogs ----------
export class Modal {
  scope = new Scope(); containerEl: HTMLElement; bgEl: HTMLElement; modalEl: HTMLElement; titleEl: HTMLElement; contentEl: HTMLElement; headerEl: HTMLElement;
  shouldRestoreSelection = true;
  private opener: Element | null = null;
  private closed?: () => unknown;
  constructor(public app: Any) {
    this.containerEl = div("modal-container mod-dim ob-scope");
    this.bgEl = div("modal-bg", this.containerEl);
    this.modalEl = div("modal ob-modal glass-modal", this.containerEl);
    this.modalEl.setAttribute("role", "dialog");
    this.modalEl.setAttribute("aria-modal", "true");
    this.modalEl.tabIndex = -1;
    const x = makeEl("button", { cls: "modal-close-button icon-btn", attr: { "aria-label": "Close" } }, undefined, this.modalEl);
    setIcon(x, "x");
    this.headerEl = div("modal-header", this.modalEl);
    this.titleEl = div("modal-title", this.headerEl);
    this.contentEl = div("modal-content", this.modalEl);
    x.addEventListener("click", () => this.close());
    this.bgEl.addEventListener("click", () => this.close());
    this.scope.register([], "Escape", () => { this.close(); return false; });
  }
  open(): void {
    if (this.containerEl.isConnected) return;
    this.opener = document.activeElement;
    document.body.append(this.containerEl);
    current.app?.keymap.pushScope(this.scope);
    try { const r = this.onOpen() as Any; r?.catch?.((e: unknown) => console.error(e)); } catch (e) { console.error(e); }
    if (!this.modalEl.contains(document.activeElement)) (this.modalEl.querySelector<HTMLElement>("input, textarea, select, button:not(.modal-close-button)") ?? this.modalEl).focus();
  }
  close(): void {
    if (!this.containerEl.isConnected) return;
    current.app?.keymap.popScope(this.scope);
    this.containerEl.remove();
    if (this.shouldRestoreSelection) (this.opener as HTMLElement | null)?.focus?.();
    try { this.onClose(); this.closed?.(); } catch (e) { console.error(e); }
  }
  onOpen(): Any { /* for plugins */ }
  onClose(): Any { /* for plugins */ }
  onHistoryBack(): void { this.close(); }
  setTitle(s: string): this { fill(this.titleEl, s); return this; }
  setContent(c: string | DocumentFragment): this { fill(this.contentEl, c); return this; }
  setCloseCallback(cb: () => unknown): this { this.closed = cb; return this; }
}

/** A list to pick from with the arrow keys: used by dialogs and by suggestions at the cursor. */
class Chooser {
  values: Any[] = []; selectedItem = 0; suggestions: HTMLElement[] = [];
  constructor(private owner: Any, public containerEl: HTMLElement, scope: Scope) {
    scope.register([], "ArrowDown", (e: KeyboardEvent) => { if (!e.isComposing) { this.setSelectedItem(this.selectedItem + 1); return false; } });
    scope.register([], "ArrowUp", (e: KeyboardEvent) => { if (!e.isComposing) { this.setSelectedItem(this.selectedItem - 1); return false; } });
    scope.register(null, "Enter", (e: KeyboardEvent) => { if (!e.isComposing && this.values.length) { this.useSelectedItem(e); return false; } });
  }
  setSuggestions(values: Any[]): void {
    this.values = values ?? [];
    this.suggestions = this.values.map((v, i) => {
      const el = div("suggestion-item");
      el.setAttribute("role", "option");
      el.addEventListener("mousemove", () => this.setSelectedItem(i, false));
      // On mouse down, so that the text field keeps the focus.
      el.addEventListener("mousedown", (e) => e.preventDefault());
      el.addEventListener("click", (e) => { this.selectedItem = i; this.useSelectedItem(e); });
      this.owner.renderSuggestion(v, el);
      return el;
    });
    this.containerEl.replaceChildren(...this.suggestions);
    this.setSelectedItem(0);
  }
  setSelectedItem(i: number, scroll = true): void {
    if (!this.values.length) return;
    this.suggestions[this.selectedItem]?.classList.remove("is-selected");
    this.selectedItem = (i + this.values.length) % this.values.length;
    const el = this.suggestions[this.selectedItem];
    el?.classList.add("is-selected");
    if (scroll) el?.scrollIntoView({ block: "nearest" });
  }
  useSelectedItem(e: Event): boolean { const v = this.values[this.selectedItem]; if (v === undefined) return false; this.owner.selectSuggestion(v, e); return true; }
}

export class SuggestModal<T> extends Modal {
  limit = 100; emptyStateText = ""; inputEl: HTMLInputElement; resultContainerEl: HTMLElement; ctaEl: HTMLElement; instructionsEl: HTMLElement; chooser: Chooser;
  private run = 0;
  constructor(app: Any) {
    super(app);
    this.modalEl.classList.add("prompt");
    this.modalEl.replaceChildren();
    const row = div("prompt-input-container", this.modalEl);
    this.inputEl = makeEl("input", { cls: "prompt-input", type: "text" }, undefined, row);
    this.ctaEl = div("prompt-input-cta", row);
    this.resultContainerEl = div("prompt-results", this.modalEl);
    this.resultContainerEl.setAttribute("role", "listbox");
    this.instructionsEl = div("prompt-instructions");
    this.chooser = new Chooser(this, this.resultContainerEl, this.scope);
    this.inputEl.addEventListener("input", () => void this.updateSuggestions());
  }
  open(): void { super.open(); this.inputEl.focus(); void this.updateSuggestions(); }
  async updateSuggestions(): Promise<void> {
    const n = ++this.run;
    const got = await (this as Any).getSuggestions(this.inputEl.value);
    if (n !== this.run) return;
    const list = (got ?? []).slice(0, this.limit > 0 ? this.limit : undefined);
    this.chooser.setSuggestions(list);
    if (!list.length) this.onNoSuggestion();
  }
  onNoSuggestion(): void { this.resultContainerEl.replaceChildren(...(this.emptyStateText ? [makeEl("div", { cls: "suggestion-empty", text: this.emptyStateText })] : [])); }
  setPlaceholder(s: string): void { this.inputEl.placeholder = s; }
  setInstructions(list: { command: string; purpose: string }[]): void {
    this.instructionsEl.replaceChildren(...list.map((x) => makeEl("div", "prompt-instruction", (el: Any) => { makeEl("span", { cls: "prompt-instruction-command", text: x.command }, undefined, el); makeEl("span", { text: x.purpose }, undefined, el); })));
    this.modalEl.append(this.instructionsEl);
  }
  selectSuggestion(v: T, e: Any): void { this.close(); (this as Any).onChooseSuggestion(v, e); }
  selectActiveSuggestion(e: Any): void { this.chooser.useSelectedItem(e); }
}

export class FuzzySuggestModal<T> extends SuggestModal<{ item: T; match: { score: number; matches: [number, number][] } }> {
  getSuggestions(query: string): Any[] {
    const self = this as Any;
    const find = prepareFuzzySearch(query);
    const out = [];
    for (const item of self.getItems() as T[]) { const match = find(self.getItemText(item)); if (match) out.push({ item, match }); }
    if (query.trim()) sortSearchResults(out);
    return out;
  }
  renderSuggestion(x: Any, el: HTMLElement): void { renderResults(el, (this as Any).getItemText(x.item), x.match); }
  onChooseSuggestion(x: Any, e: Any): void { (this as Any).onChooseItem(x.item, e); }
}

/** A list that floats beside a text field or the cursor. */
export class PopoverSuggest<T> {
  suggestEl: HTMLElement; chooser: Chooser; isOpen = false; scope: Scope;
  suggestInnerEl: HTMLElement;
  constructor(public app: Any, scope?: Scope) {
    this.scope = scope ?? new Scope();
    this.suggestEl = div("suggestion-container ob-scope glass-modal");
    this.suggestInnerEl = div("suggestion", this.suggestEl);
    this.suggestInnerEl.setAttribute("role", "listbox");
    this.chooser = new Chooser(this, this.suggestInnerEl, this.scope);
    this.scope.register([], "Escape", () => { this.close(); return false; });
  }
  get suggestions(): Chooser { return this.chooser; }
  open(): void { if (this.isOpen) return; this.isOpen = true; document.body.append(this.suggestEl); current.app?.keymap.pushScope(this.scope); }
  close(): void { if (!this.isOpen) return; this.isOpen = false; this.suggestEl.remove(); current.app?.keymap.popScope(this.scope); }
  onHistoryBack(): void { this.close(); }
  /** Below the place, or above it when there is no room. */
  placeAt(r: { left: number; top: number; bottom: number }): void {
    const h = this.suggestEl.offsetHeight, w = this.suggestEl.offsetWidth;
    const top = r.bottom + 4 + h > innerHeight && r.top - h - 4 > 0 ? r.top - h - 4 : r.bottom + 4;
    Object.assign(this.suggestEl.style, { left: `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`, top: `${top}px` });
  }
  renderSuggestion(_v: T, _el: HTMLElement): void { /* for plugins */ }
  selectSuggestion(_v: T, _e: Any): void { /* for plugins */ }
}

export class AbstractInputSuggest<T> extends PopoverSuggest<T> {
  limit = 100; private picked?: Any; private run = 0;
  constructor(app: Any, public textInputEl: Any) {
    super(app);
    const show = () => void this.update();
    textInputEl.addEventListener("input", show);
    textInputEl.addEventListener("focus", show);
    textInputEl.addEventListener("blur", () => this.close());
  }
  private async update(): Promise<void> {
    const n = ++this.run;
    const list = ((await (this as Any).getSuggestions(this.getValue())) ?? []).slice(0, this.limit > 0 ? this.limit : undefined);
    if (n !== this.run) return;
    if (!list.length || !this.textInputEl.isConnected) { this.close(); return; }
    this.chooser.setSuggestions(list);
    this.open();
    this.suggestEl.style.minWidth = `${this.textInputEl.offsetWidth}px`;
    this.placeAt(this.textInputEl.getBoundingClientRect());
  }
  setValue(v: string): void { if ("value" in this.textInputEl) this.textInputEl.value = v; else this.textInputEl.textContent = v; }
  getValue(): string { return "value" in this.textInputEl ? this.textInputEl.value : this.textInputEl.textContent ?? ""; }
  selectSuggestion(v: T, e: Any): void { this.picked?.(v, e); }
  onSelect(cb: Any): this { this.picked = cb; return this; }
}

// ---------- menus ----------
export class MenuItem {
  title = ""; icon: string | null = null; checked: boolean | null = null; disabled = false; warning = false; label = false; section = ""; submenu: Menu | null = null; cb?: Any;
  dom = div("menu-item"); titleEl = div("menu-item-title", this.dom); iconEl = div("menu-item-icon", this.dom);
  setTitle(s: string | DocumentFragment): this { this.title = typeof s === "string" ? s : s.textContent ?? ""; this.titleEl.textContent = this.title; return this; }
  setIcon(id: string | null): this { this.icon = id; return this; }
  setChecked(v: boolean | null): this { this.checked = v; return this; }
  setActive(v: boolean): this { return this.setChecked(v); }
  setDisabled(v: boolean): this { this.disabled = v; return this; }
  setWarning(v: boolean): this { this.warning = v; return this; }
  setIsLabel(v: boolean): this { this.label = v; return this; }
  setSection(s: string): this { this.section = s; return this; }
  setSubmenu(): Menu { return (this.submenu ??= new Menu()); }
  onClick(cb: Any): this { this.cb = cb; return this; }
}
export class MenuSeparator {}
export class Menu extends Component {
  items: (MenuItem | MenuSeparator)[] = []; dom = div("menu");
  private hidden: (() => unknown)[] = [];
  static forEvent(e: MouseEvent): Menu { e.preventDefault(); const m = new Menu(); queueMicrotask(() => m.showAtMouseEvent(e)); return m; }
  setNoIcon(): this { return this; }
  setUseNativeMenu(): this { return this; }
  setParentElement(): this { return this; }
  addItem(cb: (i: MenuItem) => unknown): this { const i = new MenuItem(); this.items.push(i); cb(i); return this; }
  addSeparator(): this { this.items.push(new MenuSeparator()); return this; }
  addSections(): this { return this; }
  /** The rows as this app's menus take them; a submenu opens in place of the menu. */
  rows(at?: { clientX: number; clientY: number }): Row[] {
    let sep = false;
    const out: Row[] = [];
    let section: string | null = null;
    for (const x of this.items) {
      if (!(x instanceof MenuItem)) { sep = true; continue; }
      if (section !== null && x.section !== section) sep = true;
      section = x.section;
      const sub = x.submenu;
      out.push({
        label: sub ? `${x.title}…` : x.title, icon: (x.icon && getIcon(x.icon)) || undefined, ...(x.checked !== null ? { checked: x.checked } : {}), disabled: x.disabled || x.label, danger: x.warning, sep: sep && out.length > 0,
        run: () => { if (sub) queueMicrotask(() => openMenu(at ?? { clientX: innerWidth / 3, clientY: innerHeight / 3 }, sub.rows(at))); else { try { x.cb?.(current.app?.lastEvent ?? new MouseEvent("click")); } catch (e) { console.error(e); } } this.gone(); },
      } as Row);
      sep = false;
    }
    return out;
  }
  private gone(): void { for (const f of this.hidden.splice(0)) f(); }
  showAtMouseEvent(e: MouseEvent): this { return this.showAtPosition({ x: e.clientX, y: e.clientY }); }
  showAtPosition(p: { x: number; y: number }): this { const at = { clientX: p.x, clientY: p.y }; openMenu(at, this.rows(at)); return this; }
  hide(): this { this.gone(); document.querySelector<HTMLElement>(".menu-scrim")?.click(); return this; }
  close(): void { this.hide(); }
  onHide(cb: () => unknown): void { this.hidden.push(cb); }
}

// ---------- settings rows ----------
export class BaseComponent {
  disabled = false;
  then(cb: (c: this) => unknown): this { cb(this); return this; }
  setDisabled(v: boolean): this { this.disabled = v; return this; }
}
export class ValueComponent<T> extends BaseComponent {
  registerOptionListener(l: Record<string, (v?: T) => T>, key: string): this { l[key] = (v) => { if (v !== undefined) (this as Any).setValue(v); return (this as Any).getValue(); }; return this; }
}
export class AbstractTextComponent extends ValueComponent<string> {
  private cb?: Any;
  constructor(public inputEl: Any) { super(); inputEl.addEventListener("input", () => this.onChanged()); }
  setDisabled(v: boolean): this { this.disabled = v; this.inputEl.disabled = v; return this; }
  getValue(): string { return this.inputEl.value; }
  setValue(v: string): this { this.inputEl.value = v ?? ""; return this; }
  setPlaceholder(s: string): this { this.inputEl.placeholder = s; return this; }
  onChanged(): void { this.cb?.(this.getValue()); }
  onChange(cb: Any): this { this.cb = cb; return this; }
}
export class TextComponent extends AbstractTextComponent { constructor(el: HTMLElement) { super(makeEl("input", { type: "text", attr: { spellcheck: "false" } }, undefined, el)); } }
export class TextAreaComponent extends AbstractTextComponent { constructor(el: HTMLElement) { super(makeEl("textarea", { attr: { spellcheck: "false" } }, undefined, el)); } }
export class SearchComponent extends AbstractTextComponent {
  containerEl: HTMLElement; clearButtonEl: HTMLElement;
  constructor(el: HTMLElement) {
    const box = div("search-input-container", el);
    super(makeEl("input", { type: "search" }, undefined, box));
    this.containerEl = box;
    this.clearButtonEl = div("search-input-clear-button", box);
    this.clearButtonEl.addEventListener("click", () => { this.setValue(""); this.onChanged(); });
  }
}
export class MomentFormatComponent extends TextComponent {
  sampleEl: HTMLElement | null = null; private fallback = "";
  setDefaultFormat(f: string): this { this.fallback = f; this.setPlaceholder(f); this.updateSample(); return this; }
  setSampleEl(el: HTMLElement): this { this.sampleEl = el; this.updateSample(); return this; }
  setValue(v: string): this { super.setValue(v); this.updateSample(); return this; }
  onChanged(): void { super.onChanged(); this.updateSample(); }
  updateSample(): void { if (this.sampleEl) this.sampleEl.textContent = moment().format(this.getValue() || this.fallback); }
}
export class ToggleComponent extends ValueComponent<boolean> {
  toggleEl: HTMLElement; private on = false; private cb?: Any;
  constructor(el: HTMLElement) {
    super();
    this.toggleEl = makeEl("div", { cls: "checkbox-container", attr: { role: "switch", tabindex: "0", "aria-checked": "false" } }, undefined, el);
    this.toggleEl.addEventListener("click", () => this.onClick());
    this.toggleEl.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); this.onClick(); } });
  }
  setDisabled(v: boolean): this { this.disabled = v; this.toggleEl.classList.toggle("is-disabled", v); return this; }
  getValue(): boolean { return this.on; }
  setValue(v: boolean): this { const was = this.on; this.on = !!v; this.toggleEl.classList.toggle("is-enabled", this.on); this.toggleEl.setAttribute("aria-checked", String(this.on)); if (was !== this.on) this.cb?.(this.on); return this; }
  setTooltip(s: string, o?: Any): this { setTooltip(this.toggleEl, s, o); return this; }
  onClick(): void { if (!this.disabled) this.setValue(!this.on); }
  onChange(cb: Any): this { this.cb = cb; return this; }
}
export class DropdownComponent extends ValueComponent<string> {
  selectEl: HTMLSelectElement; private cb?: Any;
  constructor(el: HTMLElement) { super(); this.selectEl = makeEl("select", "dropdown", undefined, el); this.selectEl.addEventListener("change", () => this.cb?.(this.getValue())); }
  setDisabled(v: boolean): this { this.disabled = v; this.selectEl.disabled = v; return this; }
  addOption(value: string, text: string): this { this.selectEl.add(new Option(text, value)); return this; }
  addOptions(o: Record<string, string>): this { for (const [k, v] of Object.entries(o)) this.addOption(k, v); return this; }
  getValue(): string { return this.selectEl.value; }
  setValue(v: string): this { this.selectEl.value = v; return this; }
  onChange(cb: Any): this { this.cb = cb; return this; }
}
export class SliderComponent extends ValueComponent<number> {
  sliderEl: HTMLInputElement; private cb?: Any; private show = (v: number) => String(v); private instant = false; private tip: HTMLElement;
  constructor(el: HTMLElement) {
    super();
    this.tip = makeEl("span", "slider-value muted", undefined, el);
    this.sliderEl = makeEl("input", { cls: "slider", type: "range" }, undefined, el);
    this.sliderEl.addEventListener("input", () => { this.tip.textContent = this.getValuePretty(); if (this.instant) this.cb?.(this.getValue()); });
    this.sliderEl.addEventListener("change", () => { if (!this.instant) this.cb?.(this.getValue()); });
  }
  setDisabled(v: boolean): this { this.disabled = v; this.sliderEl.disabled = v; return this; }
  setInstant(v: boolean): this { this.instant = v; return this; }
  setLimits(a: number | null, b: number | null, step: number | "any"): this { const v = this.getValue(); if (a !== null) this.sliderEl.min = String(a); if (b !== null) this.sliderEl.max = String(b); this.sliderEl.step = String(step); return this.setValue(v); }
  getValue(): number { return Number(this.sliderEl.value); }
  setValue(v: number): this { this.sliderEl.value = String(v); this.tip.textContent = this.getValuePretty(); return this; }
  getValuePretty(): string { return this.show(this.getValue()); }
  setDisplayFormat(f: (v: number) => string): this { this.show = f; this.tip.textContent = this.getValuePretty(); return this; }
  setDynamicTooltip(): this { return this; }
  showTooltip(): void { /* the value always shows */ }
  onChange(cb: Any): this { this.cb = cb; return this; }
}
const hex2 = (n: number) => Math.round(n).toString(16).padStart(2, "0");
export class ColorComponent extends ValueComponent<string> {
  colorPickerEl: HTMLInputElement; private cb?: Any;
  constructor(el: HTMLElement) { super(); this.colorPickerEl = makeEl("input", { type: "color" }, undefined, el); this.colorPickerEl.addEventListener("input", () => this.cb?.(this.getValue())); }
  setDisabled(v: boolean): this { this.disabled = v; this.colorPickerEl.disabled = v; return this; }
  getValue(): string { return this.colorPickerEl.value; }
  getValueRgb() { const n = parseInt(this.getValue().slice(1), 16); return { r: n >> 16, g: (n >> 8) & 255, b: n & 255 }; }
  getValueHsl() {
    const { r, g, b } = this.getValueRgb(); const [R, G, B] = [r / 255, g / 255, b / 255]; const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min, l = (max + min) / 2;
    const h = !d ? 0 : max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
    return { h: Math.round(h * 60), s: Math.round((d ? d / (1 - Math.abs(2 * l - 1)) : 0) * 100), l: Math.round(l * 100) };
  }
  setValue(v: string): this { this.colorPickerEl.value = v; return this; }
  setValueRgb(c: { r: number; g: number; b: number }): this { return this.setValue(`#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`); }
  setValueHsl({ h, s, l }: { h: number; s: number; l: number }): this { const a = (s / 100) * Math.min(l / 100, 1 - l / 100); const f = (n: number) => { const k = (n + h / 30) % 12; return hex2(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return this.setValue(`#${f(0)}${f(8)}${f(4)}`); }
  onChange(cb: Any): this { this.cb = cb; return this; }
}
export class ProgressBarComponent extends ValueComponent<number> {
  progressBar: HTMLElement; private bar: HTMLElement; private v = 0;
  constructor(el: HTMLElement) { super(); this.progressBar = div("meter", el); this.bar = makeEl("span", undefined, undefined, this.progressBar); }
  getValue(): number { return this.v; }
  setValue(v: number): this { this.v = v; this.bar.style.width = `${Math.max(0, Math.min(100, v))}%`; return this; }
}
export class ButtonComponent extends BaseComponent {
  buttonEl: HTMLButtonElement; private cb?: Any;
  constructor(el: HTMLElement) { super(); this.buttonEl = makeEl("button", { attr: { type: "button" } }, undefined, el); this.buttonEl.addEventListener("click", (e) => this.cb?.(e)); }
  setDisabled(v: boolean): this { this.disabled = v; this.buttonEl.disabled = v; return this; }
  setCta(): this { this.buttonEl.classList.add("mod-cta"); return this; }
  removeCta(): this { this.buttonEl.classList.remove("mod-cta"); return this; }
  setWarning(): this { this.buttonEl.classList.add("mod-warning"); return this; }
  setDestructive(): this { return this.setWarning(); }
  setTooltip(s: string, o?: Any): this { setTooltip(this.buttonEl, s, o); return this; }
  setButtonText(s: string): this { this.buttonEl.textContent = s; return this; }
  setIcon(id: string): this { setIcon(this.buttonEl, id); return this; }
  setClass(c: string): this { this.buttonEl.classList.add(...c.split(/\s+/).filter(Boolean)); return this; }
  setLoading(v: boolean): this { this.buttonEl.classList.toggle("mod-loading", v); return this; }
  onClick(cb: Any): this { this.cb = cb; return this; }
}
export class ExtraButtonComponent extends BaseComponent {
  extraSettingsEl: HTMLElement; private cb?: Any;
  constructor(el: HTMLElement) { super(); this.extraSettingsEl = makeEl("button", { cls: "clickable-icon extra-setting-button", attr: { type: "button" } }, undefined, el); setIcon(this.extraSettingsEl, "settings"); this.extraSettingsEl.addEventListener("click", (e) => { if (!this.disabled) this.cb?.(e); }); }
  setDisabled(v: boolean): this { this.disabled = v; (this.extraSettingsEl as HTMLButtonElement).disabled = v; return this; }
  setTooltip(s: string, o?: Any): this { setTooltip(this.extraSettingsEl, s, o); return this; }
  setIcon(id: string): this { setIcon(this.extraSettingsEl, id); return this; }
  onClick(cb: Any): this { this.cb = cb; return this; }
}
export class DisplayValueComponent {
  valueEl: HTMLElement;
  constructor(el: HTMLElement) { this.valueEl = makeEl("span", "setting-display-value muted", undefined, el); }
  setValue(v: string | null): this { this.valueEl.textContent = v ?? ""; return this; }
  setStatus(s: "warning" | null): this { this.valueEl.classList.toggle("mod-warning", s === "warning"); return this; }
}
const SECRETS = "nosidian.plugin-secret.";
export const secrets = { setSecret: (id: string, v: string) => localStorage.setItem(SECRETS + id, v), getSecret: (id: string) => localStorage.getItem(SECRETS + id), listSecrets: () => Object.keys(localStorage).filter((k) => k.startsWith(SECRETS)).map((k) => k.slice(SECRETS.length)) };
export class SecretComponent extends BaseComponent {
  private text: TextComponent;
  constructor(_app: Any, el: HTMLElement) { super(); this.text = new TextComponent(el); }
  setValue(v: string): this { this.text.setValue(v); return this; }
  onChange(cb: Any): this { this.text.onChange((v: string) => cb(v || null)); return this; }
}

export class Setting {
  settingEl: HTMLElement; infoEl: HTMLElement; nameEl: HTMLElement; descEl: HTMLElement; controlEl: HTMLElement; components: BaseComponent[] = []; errorEl: HTMLElement | null = null;
  constructor(public containerEl: HTMLElement) {
    this.settingEl = div("setting-item", containerEl);
    this.infoEl = div("setting-item-info", this.settingEl);
    this.nameEl = div("setting-item-name", this.infoEl);
    this.descEl = div("setting-item-description", this.infoEl);
    this.controlEl = div("setting-item-control", this.settingEl);
  }
  setName(s: string | DocumentFragment): this { fill(this.nameEl, s ?? ""); return this; }
  setDesc(s: string | DocumentFragment): this { fill(this.descEl, s ?? ""); return this; }
  setClass(c: string): this { this.settingEl.classList.add(...c.split(/\s+/).filter(Boolean)); return this; }
  setTooltip(s: string, o?: Any): this { setTooltip(this.nameEl, s, o); return this; }
  setHeading(): this { this.settingEl.classList.add("setting-item-heading"); this.nameEl.setAttribute("role", "heading"); return this; }
  setDisabled(v: boolean): this { this.settingEl.classList.toggle("is-disabled", v); for (const c of this.components) c.setDisabled(v); return this; }
  setVisibility(v: boolean): this { this.settingEl.style.display = v ? "" : "none"; return this; }
  setErrorMessage(m: string | null): this { this.errorEl?.remove(); this.errorEl = m ? makeEl("div", { cls: "setting-item-error", text: m }, undefined, this.infoEl) : null; return this; }
  private add<T extends BaseComponent>(C: new (el: HTMLElement) => T, cb: (c: T) => unknown): this {
    const c = new C(this.controlEl);
    this.components.push(c);
    const field = (c as Any).inputEl ?? (c as Any).selectEl ?? (c as Any).toggleEl ?? (c as Any).sliderEl;
    if (field && !field.getAttribute("aria-label") && this.nameEl.textContent) field.setAttribute("aria-label", this.nameEl.textContent);
    cb(c);
    return this;
  }
  addButton(cb: (c: ButtonComponent) => unknown): this { return this.add(ButtonComponent, cb); }
  addExtraButton(cb: (c: ExtraButtonComponent) => unknown): this { return this.add(ExtraButtonComponent, cb); }
  addToggle(cb: (c: ToggleComponent) => unknown): this { return this.add(ToggleComponent, cb); }
  addText(cb: (c: TextComponent) => unknown): this { return this.add(TextComponent, cb); }
  addSearch(cb: (c: SearchComponent) => unknown): this { return this.add(SearchComponent, cb); }
  addTextArea(cb: (c: TextAreaComponent) => unknown): this { return this.add(TextAreaComponent, cb); }
  addMomentFormat(cb: (c: MomentFormatComponent) => unknown): this { return this.add(MomentFormatComponent, cb); }
  addDropdown(cb: (c: DropdownComponent) => unknown): this { return this.add(DropdownComponent, cb); }
  addColorPicker(cb: (c: ColorComponent) => unknown): this { return this.add(ColorComponent, cb); }
  addProgressBar(cb: (c: ProgressBarComponent) => unknown): this { return this.add(ProgressBarComponent, cb); }
  addSlider(cb: (c: SliderComponent) => unknown): this { return this.add(SliderComponent, cb); }
  addComponent(cb: (el: HTMLElement) => BaseComponent): this { this.components.push(cb(this.controlEl)); return this; }
  addDisplayValue(cb: (c: DisplayValueComponent) => unknown): this { cb(new DisplayValueComponent(this.controlEl)); return this; }
  then(cb: (s: this) => unknown): this { cb(this); return this; }
  clear(): this { this.controlEl.replaceChildren(); this.components = []; return this; }
}
export class SettingGroup {
  groupEl: HTMLElement; headerEl: HTMLElement; listEl: HTMLElement;
  constructor(el: HTMLElement) { this.groupEl = div("setting-group", el); this.headerEl = div("setting-group-heading", this.groupEl); this.listEl = div("setting-items", this.groupEl); }
  setHeading(s: string | DocumentFragment): this { fill(this.headerEl, s); return this; }
  addClass(...c: string[]): this { this.groupEl.classList.add(...c); return this; }
  addSetting(cb: (s: Setting) => void): this { cb(new Setting(this.listEl)); return this; }
  addSearch(cb: (c: SearchComponent) => unknown): this { cb(new SearchComponent(this.headerEl)); return this; }
  addExtraButton(cb: (c: ExtraButtonComponent) => unknown): this { cb(new ExtraButtonComponent(this.headerEl)); return this; }
}
export class SettingPage {
  rootEl = div("setting-page"); titlebarEl = div("setting-page-title", this.rootEl); containerEl = div("setting-page-content", this.rootEl); title = "";
  display(): void { /* for plugins */ }
  hide(): void { /* for plugins */ }
}
const yes = (v: Any, d = true): boolean => (v === undefined ? d : typeof v === "function" ? !!v() : !!v);
export class SettingTab {
  icon = ""; id = ""; name = ""; settingItems: Any[] = []; navEl = div("nav"); containerEl = div("vertical-tab-content ob-scope"); plugin?: Any;
  constructor(public app: Any) {}
  getSettingDefinitions(): Any[] { return []; }
  getControlValue(key: string): unknown { return this.plugin?.settings?.[key]; }
  setControlValue(key: string, value: unknown): Any { if (!this.plugin) return; this.plugin.settings = { ...this.plugin.settings, [key]: value }; return this.plugin.saveSettings ? this.plugin.saveSettings() : this.plugin.saveData(this.plugin.settings); }
  refreshDomState(): void { this.update(); }
  update(): void { this.settingItems = this.getSettingDefinitions(); this.containerEl.replaceChildren(); this.draw(this.settingItems, this.containerEl); }
  display(): void { this.update(); }
  hide(): void { this.containerEl.replaceChildren(); }
  /** Settings that a plugin only describes, as newer plugins do. */
  private draw(list: Any[], el: HTMLElement): void {
    for (const d of list) {
      if (!yes(d.visible)) continue;
      if (d.type === "group" || d.type === "list") {
        const g = new SettingGroup(el);
        if (d.heading) g.setHeading(d.heading);
        for (const b of d.extraButtons ?? []) g.addExtraButton(b);
        this.draw(d.items ?? [], g.listEl);
        if (d.type === "list" && !d.items?.length && d.emptyState) fill(div("muted", g.listEl), d.emptyState);
        if (d.addItem) new Setting(g.listEl).addButton((b) => b.setButtonText(d.addItem.name).onClick(() => { d.addItem.action(b.buttonEl); this.update(); }));
        continue;
      }
      if (d.type === "page") {
        const s = new Setting(el).setName(d.name).setDesc(d.desc ?? "");
        s.addExtraButton((b) => b.setIcon("chevron-right").onClick(() => {
          const m = new Modal(this.app).setTitle(d.name);
          const page = d.page?.();
          if (page) { m.contentEl.append(page.rootEl); page.display(); } else this.draw(d.items ?? [], m.contentEl);
          m.open();
        }));
        continue;
      }
      const s = new Setting(el).setName(d.name).setDesc(d.desc ?? "");
      if (d.render) { d.render(s, null); continue; }
      if (d.action) { s.addExtraButton((b) => b.setIcon("chevron-right").setDisabled(yes(d.disabled, false)).onClick(() => d.action(s.settingEl, 0))); continue; }
      const c = d.control;
      if (!c) continue;
      const value = this.getControlValue(c.key) ?? c.defaultValue;
      const set = async (v: unknown) => { const bad = await c.validate?.(v); s.setErrorMessage(bad || null); if (!bad) await this.setControlValue(c.key, v); };
      if (c.type === "toggle") s.addToggle((x) => x.setValue(!!value).onChange(set));
      else if (c.type === "dropdown") s.addDropdown((x) => x.addOptions(c.options).setValue(String(value ?? "")).onChange(set));
      else if (c.type === "slider") s.addSlider((x) => { x.setLimits(c.min, c.max, c.step).setValue(Number(value ?? c.min)).onChange(set); if (c.displayFormat) x.setDisplayFormat(c.displayFormat); });
      else if (c.type === "color") s.addColorPicker((x) => x.setValue(String(value ?? "#000000")).onChange(set));
      else if (c.type === "textarea") s.addTextArea((x) => x.setPlaceholder(c.placeholder ?? "").setValue(String(value ?? "")).onChange(debounce(set, 300, true)));
      else s.addText((x) => { if (c.type === "number") x.inputEl.type = "number"; x.setPlaceholder(c.placeholder ?? "").setValue(String(value ?? "")).onChange(debounce((v: string) => set(c.type === "number" ? Number(v) : v), 300, true)); });
      if (c.disabled !== undefined) s.setDisabled(yes(c.disabled, false));
    }
  }
}
export class PluginSettingTab extends SettingTab { constructor(app: Any, plugin: Any) { super(app); this.plugin = plugin; this.id = plugin.manifest.id; this.name = plugin.manifest.name; } }

export class ConfirmationModal extends Modal {
  buttonContainerEl: HTMLElement;
  constructor(app: Any) { super(app); this.buttonContainerEl = div("modal-button-container", this.modalEl); }
  addClass(c: string): this { this.modalEl.classList.add(c); return this; }
  addCheckbox(label: string, cb: (v: boolean) => unknown): this { const l = makeEl("label", "mod-checkbox", undefined, this.buttonContainerEl); const i = makeEl("input", { type: "checkbox" }, undefined, l); l.append(label); i.addEventListener("change", () => cb(i.checked)); return this; }
  addButton(cb: (b: Any) => unknown): this {
    const b = new ButtonComponent(this.buttonContainerEl) as Any;
    const set = b.onClick.bind(b);
    b.onClick = (f: Any) => set(async (e: Any) => { await f(e); this.close(); });
    b.setInitialFocus = () => { queueMicrotask(() => b.buttonEl.focus()); return b; };
    b.setSecondary = () => b;
    b.setCancel = () => b.onClick(() => undefined);
    set(() => this.close());
    cb(b);
    return this;
  }
  addCancelButton(text = "Cancel"): this { return this.addButton((b) => b.setButtonText(text).setCancel()); }
}

export class HoverPopover extends Component {
  hoverEl = div("popover hover-popover ob-scope glass-modal"); state = 0;
  constructor(public parent: Any, public targetEl: HTMLElement | null, wait = 300) {
    super();
    if (parent) parent.hoverPopover = this;
    const timer = setTimeout(() => this.show(), wait);
    targetEl?.addEventListener("mouseleave", () => { clearTimeout(timer); setTimeout(() => { if (!this.hoverEl.matches(":hover")) this.hide(); }, 250); }, { once: true });
    this.hoverEl.addEventListener("mouseleave", () => this.hide());
  }
  private show(): void {
    if (!this.targetEl?.isConnected) return;
    document.body.append(this.hoverEl);
    const r = this.targetEl.getBoundingClientRect();
    Object.assign(this.hoverEl.style, { left: `${Math.max(8, Math.min(r.left, innerWidth - this.hoverEl.offsetWidth - 8))}px`, top: `${Math.min(r.bottom + 4, innerHeight - this.hoverEl.offsetHeight - 8)}px` });
    this.load();
  }
  hide(): void { this.hoverEl.remove(); this.unload(); }
}
