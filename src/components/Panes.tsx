// The note area: one pane, or several side by side, each with its own tabs.
// Panes are placed by number over the whole area, so splitting, closing or
// resizing never rebuilds the notes that stay.
import { For, Show, createEffect, createMemo, createSignal, on, onCleanup, onMount } from "solid-js";
import { t } from "../i18n";
import type { Side } from "../lib/paneTree";
import { focusPane, focusedPane, manyPanes, moveTab, paneActive, paneIds, paneNow, panePlaces, paneTabs, resizePanes, setTabDrag, splitPane, tabDrag } from "../state/panes";
import { isMobile } from "../state/ui";
import { openNote } from "../state/vault";
import { isAppView, leafType, tabTitle } from "../state/views";
import { AppViewHost } from "./AppViewHost";
import { useEditorOf } from "./Editor";
import { NoteBody, modeOf } from "./NoteView";
import { StartPage } from "./StartPage";
import { TabBar } from "./TabBar";
import { TableDialog } from "./TableDialog";
import { hasTitleBar } from "./TitleBar";

const pct = (n: number) => `${(n * 100).toFixed(4)}%`;

function Page(props: { path: string; pane: string }) {
  return (
    <div class="workspace-leaf" classList={{ "mod-active": focusedPane() === props.pane }}>
      <div class="workspace-leaf-content" data-type={leafType(props.path)} data-mode={isAppView(props.path) ? undefined : modeOf(props.path) === "reader" ? "preview" : "source"}>
        {isAppView(props.path) ? <AppViewHost path={props.path} /> : <NoteBody path={props.path} pane={props.pane} />}
      </div>
    </div>
  );
}

/** Where a tab dropped on a pane goes: to one of its edges, or among its tabs. */
function DropZone(props: { id: string }) {
  const [side, setSide] = createSignal<Side | "middle" | null>(null);
  const sideAt = (e: DragEvent): Side | "middle" => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    const near = Math.min(x, 1 - x, y, 1 - y);
    if (near > 0.28) return "middle";
    return near === x ? "left" : near === 1 - x ? "right" : near === y ? "top" : "bottom";
  };
  return (
    <div class="pane-drop" data-side={side() ?? undefined}
      onDragOver={(e) => { e.preventDefault(); setSide(sideAt(e)); }}
      onDragLeave={() => setSide(null)}
      onDrop={(e) => {
        const d = tabDrag();
        if (!d) return;
        e.preventDefault();
        const to = sideAt(e);
        setTabDrag(null);
        if (to === "middle") { if (d.from !== props.id) moveTab(d.path, d.from, props.id); return; }
        // The only tab of a pane dropped on its own edge stays where it is.
        if (d.from === props.id && paneTabs(props.id).length === 1) return;
        splitPane(to, d.path, props.id, d.from);
      }}><span /></div>
  );
}

const SPINE = 34, LEAST = 420;

/** Tabs as columns: the notes used last stay open, the others stand as narrow spines. */
function Stack(props: { id: string }) {
  let el!: HTMLDivElement;
  const [width, setWidth] = createSignal(900);
  const [used, setUsed] = createSignal<string[]>([]);
  onMount(() => { const ro = new ResizeObserver(() => setWidth(el.clientWidth)); ro.observe(el); onCleanup(() => ro.disconnect()); });
  const active = () => paneActive(props.id);
  createEffect(on(active, (a) => { if (a) setUsed((u) => [a, ...u.filter((x) => x !== a)]); }));
  const tabs = () => paneTabs(props.id);
  const open = createMemo(() => {
    const room = Math.max(1, Math.floor((width() - tabs().length * SPINE) / LEAST));
    const list = [...used().filter((x) => tabs().includes(x)), ...tabs().filter((x) => !used().includes(x))].slice(0, room);
    return new Set(list);
  });
  const show = (path: string) => { focusPane(props.id); openNote(path, "tab"); };
  return (
    <div class="pane-stack" ref={el}>
      <For each={tabs()}>
        {(path) => (
          <>
            <button class="spine" classList={{ active: active() === path }} title={tabTitle(path)} onClick={() => show(path)}><span dir="auto">{tabTitle(path)}</span></button>
            <Show when={open().has(path)}><div class="stack-page" on:pointerdown={{ capture: true, handleEvent: () => { if (active() !== path) show(path); } }}><Page path={path} pane={active() === path ? props.id : ""} /></div></Show>
          </>
        )}
      </For>
    </div>
  );
}

function Pane(props: { id: string }) {
  const id = props.id;
  const at = () => (isMobile() ? undefined : panePlaces().panes.get(id));
  const focus = () => focusPane(id);
  const path = () => paneActive(id);
  return (
    <section
      id={`pane-${id}`} data-pane={id} class="pane workspace-tabs mod-top" classList={{ focused: focusedPane() === id, "mod-active": focusedPane() === id, "mod-stacked": !!paneNow(id).stacked }}
      role="tabpanel" aria-label={path() ? tabTitle(path()!) : t("shell-workspace-label")}
      style={at() ? { left: pct(at()!.x), top: pct(at()!.y), width: pct(at()!.w), height: pct(at()!.h) } : { inset: 0 }}
      on:pointerdown={{ capture: true, handleEvent: focus }}
      on:focusin={focus}
    >
      <Show when={manyPanes() || !hasTitleBar() || isMobile()}><div class="workspace-tab-header-container"><TabBar pane={id} /></div></Show>
      <div class="pane-page workspace-tab-container">
        <Show when={paneNow(id).stacked && !isMobile() && paneTabs(id).length > 1} fallback={
          <Show when={path()} keyed fallback={<StartPage />}>{(p) => <Page path={p} pane={id} />}</Show>
        }><Stack id={id} /></Show>
        <Show when={tabDrag() && !isMobile()}><DropZone id={id} /></Show>
      </div>
    </section>
  );
}

function Splitter(props: { path: number[]; at: number; dir: "row" | "col"; span: number; style: Record<string, string> }) {
  const move = (px: number, area: HTMLElement) => {
    const size = (props.dir === "row" ? area.clientWidth : area.clientHeight) * props.span;
    if (size) resizePanes(props.path, props.at, px / size);
  };
  const down = (e: PointerEvent) => {
    const el = e.currentTarget as HTMLElement, area = el.parentElement!;
    el.setPointerCapture(e.pointerId);
    document.body.classList.add("resizing");
    let last = props.dir === "row" ? e.clientX : e.clientY;
    const drag = (ev: PointerEvent) => { const now = props.dir === "row" ? ev.clientX : ev.clientY; move(now - last, area); last = now; };
    const up = () => { document.body.classList.remove("resizing"); el.removeEventListener("pointermove", drag); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); };
    el.addEventListener("pointermove", drag);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  return (
    <div class="pane-line" data-dir={props.dir} role="separator" tabIndex={0} aria-label={t("pane-resize")} aria-orientation={props.dir === "row" ? "vertical" : "horizontal"} style={props.style}
      onPointerDown={down}
      onKeyDown={(e) => {
        const by = { ArrowLeft: -24, ArrowUp: -24, ArrowRight: 24, ArrowDown: 24 }[e.key];
        if (by) { e.preventDefault(); move(by, e.currentTarget.parentElement!); }
      }} />
  );
}

export function NoteView() {
  let el!: HTMLDivElement;
  // Commands act on the focused pane's editor, also when its text has no cursor yet.
  createEffect(on(focusedPane, (id) => queueMicrotask(() => useEditorOf(el.querySelector(`[data-pane="${id}"]`)))));
  const lines = createMemo(() => (manyPanes() ? panePlaces().lines : []), [], { equals: false });
  const keys = createMemo<string[]>((was) => { const now = lines().map((l) => `${l.dir}:${l.key}`); return was && was.join() === now.join() ? was : now; }, []);
  return (
    <div id="note-view" class="note-view" classList={{ many: manyPanes() }} ref={el}>
      {/* Panes keep left to right order in both text directions; their contents follow the app's. */}
      <For each={paneIds()}>{(id) => <Pane id={id} />}</For>
      <For each={keys()}>
        {(key) => {
          const l = createMemo((was: ReturnType<typeof lines>[number] | undefined) => lines().find((x) => `${x.dir}:${x.key}` === key) ?? was);
          return <Show when={l()}>{(x) => <Splitter path={x().path} at={x().at} dir={x().dir} span={x().span} style={{ left: pct(x().rect.x), top: pct(x().rect.y), width: x().dir === "row" ? "0" : pct(x().rect.w), height: x().dir === "row" ? pct(x().rect.h) : "0" }} />}</Show>;
        }}
      </For>
      <TableDialog />
    </div>
  );
}
