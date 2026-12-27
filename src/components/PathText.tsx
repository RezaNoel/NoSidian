// A folder path that can be told apart from its neighbours: every folder keeps
// both ends of its name, and the path goes on to a second line when it has to.
import { For, Show } from "solid-js";
import { dirOf, nameEnds, pathParts } from "../lib/shortPath";
import { openMenu } from "./ContextMenu";
import { t } from "../i18n";

/** A name that gives way in its middle: "Archive for the … 2025". */
export function MidName(props: { text: string }) {
  const ends = () => nameEnds(props.text);
  return <Show when={ends()[1]} fallback={props.text}><span class="mid-name" dir="auto" title={props.text}><span class="mid-head">{ends()[0]}</span><span class="mid-tail">{ends()[1]}</span></span></Show>;
}

export function PathText(props: { path: string; class?: string }) {
  return (
    <span class={`path-text ${props.class ?? ""}`} dir={dirOf(props.path)} title={props.path}>
      <For each={pathParts(props.path)}>{(x, i) => <><Show when={i()}><span class="path-sep" aria-hidden="true">/</span></Show><bdi>{x}</bdi></>}</For>
    </span>
  );
}

/** The folders of the open note, on one line. The ones that do not fit are in the menu of the dots. */
export function Crumbs(props: { folder: string }) {
  const parts = () => props.folder.split("/");
  const upTo = (i: number) => parts().slice(0, i + 1).join("/");
  const show = (path: string) => window.dispatchEvent(new CustomEvent("nosidian:reveal", { detail: path }));
  const shown = () => { const n = parts().length; return n > 2 ? [-1, n - 2, n - 1] : parts().map((_, i) => i); };
  return (
    <span class="note-crumbs view-header-title-parent" title={props.folder}>
      <For each={shown()}>
        {(i, at) => (
          <>
            <Show when={at()}><span class="view-header-breadcrumb-separator" aria-hidden="true">/</span></Show>
            <Show when={i >= 0} fallback={
              <button class="crumb more" aria-haspopup="menu" aria-label={t("path-more")} title={t("path-more")} onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                openMenu({ clientX: r.left, clientY: r.bottom + 4 }, parts().slice(0, -2).map((_, j) => ({ label: parts()[j], detail: j ? parts().slice(0, j).join("/") : undefined, run: () => show(upTo(j)) })));
              }}>…</button>
            }>
              <button class="crumb view-header-breadcrumb" dir="auto" onClick={() => show(upTo(i))}><MidName text={parts()[i]} /></button>
            </Show>
          </>
        )}
      </For>
    </span>
  );
}
