// Hotkey editor: every command with its shortcut; click a shortcut and press keys to change it.
import { For, Index, Show, createMemo, createSignal, onCleanup } from "solid-js";
import { Plus, RotateCcw } from "lucide-solid";
import { t } from "../../i18n";
import { pref } from "../../state/prefs";
import { COMMANDS, commandLabel, comboOf, conflictFor, formatCombo, keysFor, setKey, setKeys, setRecording, commandById } from "../../state/commands";

// ---------- Hotkeys ----------

export function Hotkeys() {
  const [filter, setFilter] = createSignal("");
  const [recording, setRec] = createSignal<{ id: string; at: number } | null>(null);
  const [problem, setProblem] = createSignal<{ id: string; text: string } | null>(null);
  const rows = createMemo(() => {
    const q = filter().trim().toLocaleLowerCase();
    return COMMANDS.filter((c) => !q || commandLabel(c).toLocaleLowerCase().includes(q) || keysFor(c.id).some((k) => formatCombo(k).toLocaleLowerCase().includes(q)));
  });
  const stop = () => { setRec(null); setRecording(false); };
  onCleanup(() => setRecording(false));
  const isOn = (id: string, at: number) => recording()?.id === id && recording()!.at === at;
  /** Replace, add or (with null) take out one of a command's shortcuts. */
  const put = (id: string, at: number, combo: string | null) => { const keys = keysFor(id); keys.splice(at, 1, ...(combo ? [combo] : [])); setKeys(id, keys); };
  const onKey = (id: string, at: number, ev: KeyboardEvent) => {
    if (!isOn(id, at)) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.key === "Escape") return stop();
    if (ev.key === "Backspace" || ev.key === "Delete") {
      put(id, at, null);
      setProblem(null);
      return stop();
    }
    const combo = comboOf(ev);
    if (!combo) return;
    const other = conflictFor(combo, id);
    if (other) {
      setProblem({ id, text: t("hotkeys-conflict", { name: commandLabel(other) }) });
      return;
    }
    put(id, at, combo);
    setProblem(null);
    stop();
  };
  return (
    <div class="hotkeys">
      <input class="input" type="search" placeholder={t("hotkeys-filter")} aria-label={t("hotkeys-filter")} value={filter()} onInput={(ev) => setFilter(ev.currentTarget.value)} dir="auto" />
      <p class="hint">{t("hotkeys-record-hint")}</p>
      <For each={[{ scope: "editor" as const, title: t("hotkeys-group-editor"), hint: t("hotkeys-group-editor-hint") }, { scope: undefined, title: t("hotkeys-group-app"), hint: "" }]}>
      {(group) => (
      <Show when={rows().some((c) => c.scope === group.scope)}>
      <h3 class="section-title hotkey-group">{group.title}</h3>
      <Show when={group.hint}><p class="hint">{group.hint}</p></Show>
      <ul class="hotkey-list">
        <For each={rows().filter((c) => c.scope === group.scope)}>
          {(c) => {
            const isCustom = () => pref("hotkeys")[c.id] !== undefined;
            return (
              <li class="hotkey-row">
                <span class="hotkey-name" id={`hk-${c.id}`}>{commandLabel(c)}</span>
                <span class="hotkey-keys">
                  <Index each={[...(keysFor(c.id).length ? keysFor(c.id) : [""]), ...(recording()?.id === c.id && recording()!.at === keysFor(c.id).length && keysFor(c.id).length ? [""] : [])]}>
                    {(k, i) => (
                      <button
                        class="kbd-btn"
                        classList={{ recording: isOn(c.id, i) }}
                        aria-describedby={`hk-${c.id}`}
                        aria-label={`${commandLabel(c)}: ${isOn(c.id, i) ? t("hotkeys-record") : formatCombo(k()) || t("hotkey-none")}`}
                        ref={(el) => isOn(c.id, i) && queueMicrotask(() => el.focus())}
                        onClick={() => { setRec({ id: c.id, at: i }); setRecording(true); setProblem(null); }}
                        onKeyDown={(ev) => onKey(c.id, i, ev)}
                        onBlur={() => isOn(c.id, i) && stop()}
                      >
                        {isOn(c.id, i) ? t("hotkeys-record") : formatCombo(k()) || t("hotkey-none")}
                      </button>
                    )}
                  </Index>
                </span>
                <button class="icon-btn" disabled={!keysFor(c.id).length} title={t("hotkeys-add")} aria-label={`${t("hotkeys-add")}: ${commandLabel(c)}`} onClick={() => { setRec({ id: c.id, at: keysFor(c.id).length }); setRecording(true); setProblem(null); }}><Plus /></button>
                <button class="icon-btn" disabled={!isCustom()} title={t("hotkeys-reset")} aria-label={`${t("hotkeys-reset")}: ${commandLabel(c)}`} onClick={() => setKey(c.id, commandById(c.id)?.defaultKey ?? "")}>
                  <RotateCcw />
                </button>
                <Show when={problem()?.id === c.id}><p class="field-error" role="alert">{problem()!.text}</p></Show>
              </li>
            );
          }}
        </For>
      </ul>
      </Show>
      )}
      </For>
    </div>
  );
}

