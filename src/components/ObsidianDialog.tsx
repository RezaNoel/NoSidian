// "This vault comes from Obsidian": what can be taken over from its settings.
import { For, Show, createEffect, createSignal, on } from "solid-js";
import { t } from "../i18n";
import { openSettings } from "./settings/SettingsWindow";
import { OBSIDIAN_PARTS, findObsidian, obsidianSeen, type Found, type ObsidianPart } from "../state/obsidian";
import { setSimpleMode, simpleMode } from "../state/simpleMode";
import { overlay, toast } from "../state/ui";
import { vault } from "../state/vault";
import { Modal } from "./Modal";
import { Toggle } from "./controls";

const [found, setFound] = createSignal<Found | null>(null);

/** Look for Obsidian's settings now and show them (from Settings). */
export async function askObsidian(): Promise<void> {
  const f = await findObsidian();
  if (f && Object.keys(f.parts).length) setFound(f); else toast(t("obs-none"));
}

export function ObsidianDialog() {
  // Once for each vault, a moment after it opened.
  createEffect(on(() => [vault()?.root, obsidianSeen.ready()] as const, ([root, ready]) => {
    if (!root || !ready || obsidianSeen.state.asked) return;
    setTimeout(async () => {
      if (vault()?.root !== root || obsidianSeen.state.asked || overlay() !== "none") return;
      const f = await findObsidian();
      if (f && vault()?.root === root && Object.keys(f.parts).length) setFound(f);
    }, 1200);
  }));
  return <Show when={found()} keyed>{(f) => <Offer found={f} />}</Show>;
}

function Offer(props: { found: Found }) {
  const list = OBSIDIAN_PARTS.filter((p) => props.found.parts[p]);
  const [parts, setParts] = createSignal<ObsidianPart[]>(list);
  const [only, setOnly] = createSignal(simpleMode());
  const close = () => { obsidianSeen.update((d) => { d.asked = true; }); setFound(null); };
  const apply = async () => { await props.found.apply(parts()); setSimpleMode(only()); setFound(null); toast(t("obs-done")); };
  return (
    <Modal title={t("obs-title")} onClose={close}>
      <p class="dialog-body">{t("obs-body")}</p>
      <div class="stack">
        <For each={list}>{(p) => (
          <Toggle label={t(`obs-${p}`)} hint={t("obs-count", { count: props.found.parts[p]! })} checked={parts().includes(p)} onChange={(v) => setParts((cur) => (v ? [...cur, p] : cur.filter((x) => x !== p)))} />
        )}</For>
        <Toggle label={t("simple-mode")} hint={t("simple-mode-hint")} checked={only()} onChange={setOnly} />
      </div>
      <Show when={props.found.plugins.length}><p class="muted sm" dir="auto">{t("obs-plugins", { names: props.found.plugins.join(", ") })} <button class="link-btn" onClick={() => { close(); openSettings("community"); }}>{t("ob-turn-on-here")}</button></p></Show>
      <div class="modal-actions">
        <button class="btn" onClick={close}>{t("obs-skip")}</button>
        <button class="btn primary" disabled={!parts().length} onClick={() => void apply()}>{t("obs-apply")}</button>
      </div>
    </Modal>
  );
}
