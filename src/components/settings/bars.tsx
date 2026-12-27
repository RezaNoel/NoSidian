// Settings > Toolbars and gestures: arrange the row of writing buttons and the
// phone's bottom bar, and pick what finger gestures do.
import { For, Show, createMemo, createSignal } from "solid-js";
import { ArrowDown, ArrowUp, Plus, RotateCcw, X } from "lucide-solid";
import { t } from "../../i18n";
import { NAV_DEFAULT, NAV_FIXED, NAV_MAX, TOOLBAR_DEFAULT, moved } from "../../core/bars";
import { COMMANDS, commandLabel, commandName } from "../../state/commands";
import { pref, setPref } from "../../state/prefs";
import { isMobile } from "../../state/ui";
import { commandIcon } from "../commandIcons";
import { TOOLBAR, toolbarIds, toolbarLabel } from "../FormatBar";
import { NAV, navIds, navLabel } from "../MobileNav";
import { Toggle } from "../controls";
import type { Search } from "lucide-solid";

interface Item { id: string; label: string; icon: typeof Search }

/** One bar as a list: up, down, take off, and add from what is left or any command. */
function BarList(props: { title: string; hint: string; ids: string[]; all: Item[]; max?: number; fixed?: string; changed: boolean; onChange: (ids: string[]) => void; onReset: () => void }) {
  const [adding, setAdding] = createSignal(false);
  const [q, setQ] = createSignal("");
  // A long bar would fill many phone screens: its first rows are enough to begin with.
  const [all, setAll] = createSignal(!isMobile() || props.ids.length <= 8);
  let list!: HTMLUListElement;
  const item = (id: string): Item => props.all.find((x) => x.id === id) ?? { id, label: commandName(id.slice(4)), icon: commandIcon(id.slice(4)) };
  const free = createMemo(() => {
    const s = q().trim().toLowerCase();
    const rest = [...props.all, ...COMMANDS.filter((c) => !c.id.startsWith("fmt-")).map((c) => ({ id: `cmd:${c.id}`, label: commandLabel(c), icon: commandIcon(c.id) }))];
    return rest.filter((x) => !props.ids.includes(x.id) && (!s || x.label.toLowerCase().includes(s))).slice(0, 60);
  });
  const full = () => props.ids.length >= (props.max ?? 60);
  const move = (i: number, by: number) => {
    props.onChange(moved(props.ids, i, i + by));
    // The keyboard stays on the button of the moved row.
    requestAnimationFrame(() => list.children[i + by]?.querySelector<HTMLElement>(by < 0 ? ".bar-up:not(:disabled), .bar-down" : ".bar-down:not(:disabled), .bar-up")?.focus());
  };
  return (
    <div class="set-block bar-edit">
      <div class="set-block-head">
        <span>{props.title}</span>
        <Show when={props.changed}><button class="btn sm ghost" onClick={() => props.onReset()}><RotateCcw />{t("focus-reset")}</button></Show>
      </div>
      <small class="muted">{props.hint}</small>
      <ul class="bar-list" ref={list}>
        <For each={all() ? props.ids : props.ids.slice(0, 6)}>
          {(id, i) => {
            const it = item(id);
            return (
              <li>
                <it.icon aria-hidden="true" /><span dir="auto">{it.label}</span>
                <button class="icon-btn sm bar-up" disabled={i() === 0} aria-label={t("bar-up", { name: it.label })} title={t("bar-up", { name: it.label })} onClick={() => move(i(), -1)}><ArrowUp /></button>
                <button class="icon-btn sm bar-down" disabled={i() === props.ids.length - 1} aria-label={t("bar-down", { name: it.label })} title={t("bar-down", { name: it.label })} onClick={() => move(i(), 1)}><ArrowDown /></button>
                <button class="icon-btn sm" disabled={id === props.fixed} aria-label={t("bar-remove", { name: it.label })} title={t("bar-remove", { name: it.label })} onClick={() => props.onChange(props.ids.filter((x) => x !== id))}><X /></button>
              </li>
            );
          }}
        </For>
      </ul>
      <Show when={!all()}><button class="btn sm" onClick={() => setAll(true)}>{t("base-show-all")} ({props.ids.length})</button></Show>
      <Show when={adding() && !full()} fallback={<button class="btn sm" disabled={full()} onClick={() => setAdding(true)}><Plus />{full() ? t("bar-full", { n: props.max ?? 0 }) : t("bar-add")}</button>}>
        <div class="bar-add">
          <input class="input" dir="auto" placeholder={t("bar-find")} aria-label={t("bar-find")} value={q()} onInput={(e) => setQ(e.currentTarget.value)} />
          <ul>
            <For each={free()} fallback={<li class="muted">{t("no-results")}</li>}>
              {(x) => <li><button onClick={() => props.onChange([...props.ids, x.id])}><x.icon aria-hidden="true" /><span dir="auto">{x.label}</span><Plus aria-hidden="true" /></button></li>}
            </For>
          </ul>
          <button class="btn sm" onClick={() => { setAdding(false); setQ(""); }}>{t("bar-add-done")}</button>
        </div>
      </Show>
    </div>
  );
}

export function ToolbarSettings() {
  return (
    <BarList title={t("bar-editor")} hint={t("bar-editor-hint")} ids={toolbarIds()} changed={pref("toolbar") !== TOOLBAR_DEFAULT}
      all={TOOLBAR.map(([id, icon]) => ({ id, icon, label: toolbarLabel(id) }))}
      onChange={(ids) => setPref("toolbar", ids.join(","))} onReset={() => setPref("toolbar", TOOLBAR_DEFAULT)} />
  );
}

export function NavSettings() {
  return (
    <BarList title={t("bar-nav")} hint={t("bar-nav-hint")} ids={navIds()} max={NAV_MAX} fixed={NAV_FIXED} changed={pref("navBar") !== NAV_DEFAULT}
      all={NAV.map((n) => ({ id: n.id, icon: n.icon, label: navLabel(n.id) }))}
      onChange={(ids) => setPref("navBar", ids.join(","))} onReset={() => setPref("navBar", NAV_DEFAULT)} />
  );
}

const PULLS = ["command-palette", "quick-switcher", "quick-note", "voice-note", "search", "daily-note", "new-note", "sync-now"];

export function GestureSettings() {
  const options = createMemo(() => [...new Set([...PULLS, pref("pullDown")])].filter((id) => id && COMMANDS.some((c) => c.id === id)));
  return (
    <>
      <Toggle label={t("gest-swipe")} hint={t("gest-swipe-hint")} checked={pref("swipeSidebars")} onChange={(v) => setPref("swipeSidebars", v)} />
      <div class="set-row">
        <label class="set-label" for="gest-pull"><span>{t("gest-pull")}</span><small>{t("gest-pull-hint")}</small></label>
        <div class="set-control"><select id="gest-pull" class="select" value={pref("pullDown")} onChange={(e) => setPref("pullDown", e.currentTarget.value)}>
          <option value="">{t("gest-none")}</option>
          <For each={options()}>{(id) => <option value={id}>{commandName(id)}</option>}</For>
        </select></div>
      </div>
    </>
  );
}
