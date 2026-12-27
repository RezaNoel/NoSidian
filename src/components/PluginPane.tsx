// A view that an Obsidian plugin draws: in a sidebar, in a tab, or for a file.
import { Show, createEffect, createMemo, on, onCleanup, onMount } from "solid-js";
import { t } from "../i18n";
import { hooks, pluginPanes } from "../obsidian/hooks";

export function PluginIcon(props: { type: string }) {
  const el = <span class="plugin-icon" aria-hidden="true" /> as HTMLElement;
  createEffect(() => { el.replaceChildren(); pluginPanes().find((x) => x.type === props.type)?.icon(el); });
  return el;
}

export function PluginPaneView(props: { type: string }) {
  const there = createMemo(() => pluginPanes().some((x) => x.type === props.type));
  let host!: HTMLDivElement, off: (() => void) | undefined;
  createEffect(on(() => pluginPanes().find((x) => x.type === props.type)?.mount, (mount) => { off?.(); off = mount?.(host); }));
  onCleanup(() => off?.());
  return (
    <>
      <div class="plugin-view workspace-leaf ob-scope" ref={host} />
      <Show when={!there()}><p class="empty">{t("ob-view-off")}</p></Show>
    </>
  );
}

export function PluginFileView(props: { type: string; path: string }) {
  let host!: HTMLDivElement;
  onMount(() => { const off = hooks.openFile?.(props.type, props.path, host); if (off) onCleanup(off); });
  return <div class="plugin-view workspace-leaf ob-scope" ref={host} />;
}
