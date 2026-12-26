// App context menu (right-click or long-press). Arrow keys move, Escape closes.
// The webview's own menu (reload, save as...) never shows: areas with their
// own menu open it, text fields get cut/copy/paste, everything else gets none.
import { For, Show, createMemo, createRoot, createSignal, onMount, type JSX } from "solid-js";
import { Portal } from "solid-js/web";
import { Check, ClipboardPaste, Copy, Scissors, TextSelect } from "lucide-solid";
import { rovingKeydown } from "../a11y/roving";
import { t } from "../i18n";

export interface MenuItem {
  label: string;
  icon?: JSX.Element;
  danger?: boolean;
  /** Shows a check mark and makes the item a checkbox; the menu stays open after toggling. */
  checked?: boolean;
  /** Shows a check mark for the current choice of a group (radio); the menu closes on pick. */
  mark?: boolean;
  disabled?: boolean;
  /** Draw a divider above this item. */
  sep?: boolean;
  run: () => void;
}

interface MenuState {
  x: number; y: number; items: MenuItem[]; opener: HTMLElement | null; minWidth?: number; listbox?: boolean; at: number;
  /** Top of the element the list drops from: the list opens above it when there is no room below. */
  anchorTop?: number;
  /** Show a filter field above the items (long lists of files, folders, fonts). */
  search?: boolean;
  /** Smaller rows for long lists such as folders. */
  compact?: boolean;
}

/** Lists longer than this get a filter field. */
const SEARCH_FROM = 7;
const menu = createRoot(() => {
  const [state, setState] = createSignal<MenuState | null>(null);
  return { state, setState };
});

export function openMenu(e: MouseEvent | { clientX: number; clientY: number }, items: MenuItem[], opts: { minWidth?: number; listbox?: boolean; search?: boolean; anchorTop?: number; compact?: boolean } = {}): void {
  if ("preventDefault" in e) { e.preventDefault(); e.stopPropagation(); }
  if (!items.length) return;
  menu.setState({ x: e.clientX, y: e.clientY, items, opener: document.activeElement as HTMLElement | null, at: performance.now(), ...opts });
}

/** Native <select> elements keep their value and change events, but open this themed list instead of the browser's. */
export function installSelectEnhancer(): void {
  const open = (sel: HTMLSelectElement) => {
    if (sel.disabled || sel.multiple) return;
    const r = sel.getBoundingClientRect();
    const rtl = getComputedStyle(sel).direction === "rtl";
    sel.focus();
    const items: MenuItem[] = [];
    let group: string | null = null;
    for (const o of Array.from(sel.options)) {
      const g = o.parentElement instanceof HTMLOptGroupElement ? o.parentElement.label : null;
      items.push({
        label: o.label || o.text,
        mark: o.selected,
        disabled: o.disabled,
        sep: g !== group && items.length > 0,
        run: () => {
          if (sel.value === o.value) return;
          sel.value = o.value;
          sel.dispatchEvent(new Event("input", { bubbles: true }));
          sel.dispatchEvent(new Event("change", { bubbles: true }));
        },
      });
      group = g;
    }
    menu.setState({ x: rtl ? r.right - r.width : r.left, y: r.bottom + 4, anchorTop: r.top - 4, items, opener: sel, minWidth: r.width, listbox: true, search: items.length >= SEARCH_FROM, at: performance.now() });
  };
  window.addEventListener("mousedown", (e) => {
    const sel = (e.target as HTMLElement | null)?.closest?.("select");
    if (!sel || e.button !== 0) return;
    e.preventDefault();
    open(sel);
  }, true);
  window.addEventListener("keydown", (e) => {
    const sel = e.target instanceof HTMLSelectElement ? e.target : null;
    if (!sel) return;
    if (e.key === "Enter" || e.key === " " || (e.altKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) || e.key === "F4") {
      e.preventDefault();
      open(sel);
    }
  }, true);
}

/** Replace the open menu's items in place (used by checkbox items). */
function refresh(items: MenuItem[]) {
  const s = menu.state();
  if (s) menu.setState({ ...s, items });
}

function close(refocus = true) {
  const s = menu.state();
  menu.setState(null);
  if (refocus) s?.opener?.focus?.();
}

/** More items for the note editor's right-click menu, set by the features that act on the selection. */
const editorItems: (() => MenuItem[])[] = [];
export function addEditorMenu(items: () => MenuItem[]): void { editorItems.push(items); }

/** Menu for a text field or the note editor. */
function textMenu(target: HTMLElement): MenuItem[] {
  const sel = window.getSelection()?.toString() ?? "";
  const field = target.closest<HTMLInputElement | HTMLTextAreaElement>("input, textarea");
  const hasSel = field ? field.selectionStart !== field.selectionEnd : !!sel;
  const readonly = !!field?.readOnly || !!(target.closest("[contenteditable]") && !target.closest("[contenteditable='true'], .cm-content"));
  const focus = () => (field ?? target.closest<HTMLElement>(".cm-content, [contenteditable]"))?.focus();
  return [
    { label: t("menu-cut"), icon: <Scissors />, disabled: !hasSel || readonly, run: () => { focus(); document.execCommand("cut"); } },
    { label: t("menu-copy"), icon: <Copy />, disabled: !hasSel, run: () => { focus(); document.execCommand("copy"); } },
    { label: t("menu-paste"), icon: <ClipboardPaste />, disabled: readonly, run: () => {
      focus();
      void navigator.clipboard?.readText?.().then((txt) => document.execCommand("insertText", false, txt)).catch(() => document.execCommand("paste"));
    } },
    { label: t("menu-select-all"), icon: <TextSelect />, sep: true, run: () => { focus(); if (field) field.select(); else document.execCommand("selectAll"); } },
    ...(target.closest(".cm-content") && !field ? editorItems.flatMap((f) => f()) : []),
  ];
}

/** Call once at startup. Component menus call openMenu, which stops the event before it gets here. */
export function installContextMenuGuard(): void {
  window.addEventListener("contextmenu", (e) => {
    if (e.defaultPrevented) return;
    e.preventDefault();
    const el = e.target as HTMLElement | null;
    if (!el) return;
    if (el.closest("input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]), textarea, [contenteditable], .cm-editor")) {
      openMenu(e, textMenu(el));
    } else if (window.getSelection()?.toString()) {
      openMenu(e, [{ label: t("menu-copy"), icon: <Copy />, run: () => document.execCommand("copy") }]);
    }
  });
}

export function ContextMenu() {
  return (
    <Show when={menu.state()} keyed>
      {(s) => {
        let el!: HTMLDivElement;
        // Phones: the menu is a sheet at the bottom with large rows, clear of the system bars.
        const sheet = !document.documentElement.hasAttribute("data-desktop") && window.matchMedia("(max-width: 767px)").matches;
        const [query, setQuery] = createSignal("");
        const shown = createMemo(() => {
          const q = query().trim().toLocaleLowerCase();
          return q ? s.items.filter((x) => x.label.toLocaleLowerCase().includes(q)) : s.items;
        });
        onMount(() => {
          // Keep the menu on screen: below the opener when it fits, above it when there is more room there,
          // and never taller than the space it has (the list scrolls instead).
          if (!sheet) {
            const vw = window.innerWidth, vh = window.innerHeight;
            const r = el.getBoundingClientRect();
            const below = vh - s.y - 8;
            const above = (s.anchorTop ?? s.y) - 8;
            const up = r.height > below && above > below;
            const room = Math.max(120, up ? above : below);
            el.style.maxHeight = `${room}px`;
            const h = Math.min(r.height, room);
            el.style.left = `${Math.max(8, Math.min(s.x, vw - r.width - 8))}px`;
            el.style.top = `${up ? Math.max(8, (s.anchorTop ?? s.y) - h) : Math.max(8, Math.min(s.y, vh - h - 8))}px`;
          }
          const current = el.querySelector<HTMLElement>("[aria-checked=true]:not(:disabled)");
          if (s.search && !sheet) el.querySelector<HTMLInputElement>(".menu-search")?.focus();
          else (current ?? el.querySelector<HTMLElement>("[role^=menuitem]:not(:disabled)"))?.focus();
          current?.scrollIntoView({ block: "nearest" });
        });
        return (
          <Portal>
            <div
              class="menu-scrim"
              // On touch screens a long press ends with a click on whatever is under the finger,
              // which is this scrim right after the menu opens. Ignore clicks in that first moment.
              onClick={() => { if (performance.now() - s.at > 600) close(); }}
              onContextMenu={(e) => { e.preventDefault(); if (performance.now() - s.at > 600) close(); }}
            />
            <div
              ref={el}
              class="glass-modal context-menu"
              classList={{ listbox: !!s.listbox, sheet, searchable: !!s.search, compact: !!s.compact }}
              role="menu"
              style={{ left: sheet ? undefined : `${s.x}px`, top: sheet ? undefined : `${s.y}px`, "min-inline-size": s.minWidth ? `${Math.max(160, s.minWidth)}px` : undefined }}
              onKeyDown={(e) => {
                if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); close(); return; }
                // Typing a letter while the list has focus filters it.
                if (s.search && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !(e.target as HTMLElement).matches("input")) {
                  el.querySelector<HTMLInputElement>(".menu-search")?.focus();
                  return;
                }
                rovingKeydown("[role^=menuitem]:not(:disabled)", "vertical")(e);
              }}
            >
              <Show when={s.search}>
                <input class="input sm menu-search" type="search" dir="auto" placeholder={t("menu-filter")} aria-label={t("menu-filter")} value={query()}
                  onInput={(e) => setQuery(e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown") { e.preventDefault(); e.stopPropagation(); el.querySelector<HTMLElement>("[role^=menuitem]:not(:disabled)")?.focus(); }
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const first = shown().find((x) => !x.disabled);
                      if (first) { close(false); first.run(); }
                    }
                  }} />
                <Show when={!shown().length}><p class="empty sm">{t("menu-filter-none")}</p></Show>
              </Show>
              <For each={shown()}>
                {(item, i) => (
                  <>
                    <Show when={item.sep && i() > 0 && !query()}><div class="menu-sep" role="separator" /></Show>
                    <button
                      role={item.checked !== undefined ? "menuitemcheckbox" : item.mark !== undefined ? "menuitemradio" : "menuitem"}
                      aria-checked={item.checked ?? item.mark}
                      tabIndex={i() === 0 || item.mark ? 0 : -1}
                      disabled={item.disabled}
                      classList={{ danger: !!item.danger, check: item.checked !== undefined }}
                      onClick={() => {
                        if (item.checked !== undefined) {
                          item.run();
                          refresh(s.items.map((x) => (x === item ? { ...x, checked: !x.checked } : x)));
                          return;
                        }
                        close(false);
                        item.run();
                      }}
                    >
                      <Show when={item.checked !== undefined || item.mark !== undefined} fallback={item.icon}>
                        <span class="menu-check">{item.checked || item.mark ? <Check /> : null}</span>
                      </Show>
                      <span dir="auto">{item.label}</span>
                    </button>
                  </>
                )}
              </For>
            </div>
          </Portal>
        );
      }}
    </Show>
  );
}
