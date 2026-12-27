// Quick switcher (find or create a note) and command palette. Both are a
// combobox over a listbox: type to filter, arrows to move, Enter to run.
import { For, Show, createMemo, createSignal, createUniqueId, type JSX } from "solid-js";
import { Clock, FilePlus, FileText, Pin, PinOff, Terminal, TextSearch } from "lucide-solid";
import { pref, setPref } from "../state/prefs";
import { isExcluded, searchVault } from "../state/search";
import type { SearchHit } from "../state/types";
import { revealLine } from "./Editor";
import { t } from "../i18n";
import { rank, type FuzzyResult } from "../lib/fuzzy";
import { noteTitle } from "../lib/markdown";
import { COMMANDS, commandLabel, formatCombo, keyFor } from "../state/commands";
import { profile } from "../state/workspace";
import { setOverlay } from "../state/ui";
import { noteAliases } from "../state/aliases";
import { createNote, openNote, tree } from "../state/vault";
import { newNoteFolder } from "../state/pkm";
import { Modal } from "./Modal";
import { PathText } from "./PathText";

interface Row { id: string; label: string; detail?: string; /** The second line is a folder path. */ folder?: boolean; match?: FuzzyResult; icon: JSX.Element; hint?: string; run: () => unknown; /** Kept on top of the list; undefined for rows that cannot be. */ pinned?: boolean; pin?: () => void }

function Marked(props: { text: string; indices?: number[] }) {
  const set = () => new Set(props.indices ?? []);
  return <For each={[...props.text]}>{(ch, i) => (set().has(i()) ? <mark>{ch}</mark> : <>{ch}</>)}</For>;
}

function PaletteList(props: { title: string; placeholder: string; rows: (q: string) => Row[]; onShiftEnter?: (q: string) => void; hint?: string }) {
  const [q, setQ] = createSignal("");
  const [sel, setSel] = createSignal(0);
  const listId = createUniqueId();
  const rows = createMemo(() => props.rows(q()));
  const close = () => setOverlay("none");
  const pick = (r: Row | undefined) => {
    if (!r) return;
    close();
    void r.run();
  };
  const onKey = (e: KeyboardEvent) => {
    const n = rows().length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!n) return;
      setSel((s) => (s + (e.key === "ArrowDown" ? 1 : -1) + n) % n);
      document.getElementById(`${listId}-${sel()}`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (e.shiftKey && props.onShiftEnter && q().trim()) {
        close();
        props.onShiftEnter(q().trim());
      } else pick(rows()[sel()]);
    }
  };
  return (
    <Modal title={props.title} hideTitle onClose={close} class="palette prompt">
      <input
        class="input palette-input prompt-input"
        role="combobox"
        aria-expanded="true"
        aria-controls={listId}
        aria-activedescendant={rows().length ? `${listId}-${sel()}` : undefined}
        aria-autocomplete="list"
        aria-label={props.title}
        placeholder={props.placeholder}
        value={q()}
        dir="auto"
        autofocus
        onInput={(e) => { setQ(e.currentTarget.value); setSel(0); }}
        onKeyDown={onKey}
      />
      <ul id={listId} class="palette-list prompt-results" role="listbox" aria-label={props.title}>
        <For each={rows()} fallback={<li class="empty sm" role="presentation">{t("no-results")}</li>}>
          {(r, i) => (
            <li
              id={`${listId}-${i()}`}
              role="option"
              aria-selected={sel() === i()}
              class="palette-row suggestion-item mod-complex"
              classList={{ selected: sel() === i(), "is-selected": sel() === i() }}
              onMouseMove={() => setSel(i())}
              onClick={() => pick(r)}
            >
              <span class="palette-icon" aria-hidden="true">{r.icon}</span>
              <span class="palette-text suggestion-content">
                <span class="palette-label suggestion-title" dir="auto"><Marked text={r.label} indices={r.match?.indices} /></span>
                <Show when={r.detail}><span class="palette-detail suggestion-note" dir="auto">{r.folder ? <PathText path={r.detail!} /> : r.detail}</span></Show>
              </span>
              <Show when={r.pin}><button class="icon-btn xs palette-pin" tabIndex={-1} aria-pressed={r.pinned} title={t(r.pinned ? "palette-unpin" : "palette-pin")} aria-label={t(r.pinned ? "palette-unpin" : "palette-pin")} onClick={(e) => { e.stopPropagation(); r.pin!(); }}><Show when={r.pinned} fallback={<Pin />}><PinOff /></Show></button></Show>
              <Show when={r.hint}><kbd class="kbd suggestion-hotkey">{r.hint}</kbd></Show>
            </li>
          )}
        </For>
      </ul>
      <Show when={props.hint}><p class="palette-hint prompt-instructions">{props.hint}</p></Show>
    </Modal>
  );
}

/** Full-text results for the switcher, by query, filled in the background. */
const [textHits, setTextHits] = createSignal<{ q: string; hits: SearchHit[] }>({ q: "", hits: [] });
let textTimer: ReturnType<typeof setTimeout> | undefined;
function searchText(q: string) {
  clearTimeout(textTimer);
  if (q.length < 3 || textHits().q === q) return;
  textTimer = setTimeout(() => void searchVault(q, { limit: 12 }).then((hits) => setTextHits({ q, hits })).catch(() => undefined), 160);
}

export function QuickSwitcher() {
  const folderOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
  const create = (name: string) => void createNote(name, newNoteFolder());
  const rows = (q: string): Row[] => {
    const recent = new Map(profile.recent.map((r, i) => [r.path, i]));
    const notes = tree.notes.map((n) => n.path);
    // Empty query: recently opened first, then everything by name.
    const ordered = q.trim()
      ? notes
      : [...notes].sort((a, b) => (recent.get(a) ?? 1e9) - (recent.get(b) ?? 1e9) || noteTitle(a).localeCompare(noteTitle(b)));
    // Each note by its title and by its other names; the name that fits best is the one shown.
    const names = ordered.map((path) => ({ path, alias: "" }));
    if (q.trim()) {
      const here = new Set(notes);
      for (const n of noteAliases()) if (here.has(n.path)) for (const alias of n.aliases) names.push({ path: n.path, alias });
    }
    // Files left out of search come last.
    names.sort((a, b) => Number(isExcluded(a.path)) - Number(isExcluded(b.path)));
    const listed = new Set<string>();
    const hits = rank(names, q, (n) => n.alias || noteTitle(n.path), 120).filter(({ item }) => !listed.has(item.path) && !!listed.add(item.path)).slice(0, 60).map(({ item, match }): Row => ({
      id: item.path,
      label: item.alias || noteTitle(item.path),
      detail: item.alias ? item.path.replace(/\.md$/i, "") : folderOf(item.path) || undefined,
      folder: true,
      match,
      icon: <FileText />,
      run: () => openNote(item.path),
    }));
    // Notes whose text (not only their name) matches, below the name matches.
    const qq = q.trim();
    searchText(qq);
    if (qq.length >= 3 && textHits().q === qq) {
      const have = new Set(hits.map((h) => h.id));
      for (const h of textHits().hits) {
        if (have.has(h.path)) continue;
        hits.push({ id: h.path, label: h.title || noteTitle(h.path), detail: h.matches[0]?.text ?? (folderOf(h.path) || undefined), folder: !h.matches[0], icon: <TextSearch />, run: () => { openNote(h.path); if (h.matches[0]) revealLine(h.path, h.matches[0].line); } });
      }
    }
    const name = q.trim();
    if (name && !notes.some((p) => noteTitle(p).toLocaleLowerCase() === name.toLocaleLowerCase())) {
      hits.push({ id: "__create", label: t("switcher-create", { name }), icon: <FilePlus />, hint: "Shift+↵", run: () => create(name) });
    }
    return hits;
  };
  return <PaletteList title={t("ribbon-quick-switcher")} placeholder={t("switcher-placeholder")} rows={rows} onShiftEnter={create} hint={t("switcher-hint")} />;
}

const idsOf = (key: "pinnedCommands" | "recentCommands") => pref(key).split(",").filter(Boolean);

export function CommandPalette() {
  const rows = (q: string): Row[] => {
    const pinned = idsOf("pinnedCommands"), recent = idsOf("recentCommands");
    const list = COMMANDS.filter((c) => c.id !== "command-palette" && (!c.when || c.when()));
    // Pinned commands first, then the ones used lately, then the rest.
    const place = (id: string) => (pinned.includes(id) ? pinned.indexOf(id) - 1000 : recent.includes(id) ? recent.indexOf(id) - 500 : 0);
    if (!q.trim()) list.sort((a, b) => place(a.id) - place(b.id));
    return rank(list, q, (c) => commandLabel(c), q.trim() ? 80 : 400).map(({ item, match }) => ({
      id: item.id,
      label: commandLabel(item),
      match,
      icon: pinned.includes(item.id) ? <Pin /> : recent.includes(item.id) ? <Clock /> : <Terminal />,
      hint: formatCombo(keyFor(item.id)) || undefined,
      pinned: pinned.includes(item.id),
      pin: () => setPref("pinnedCommands", (pinned.includes(item.id) ? pinned.filter((x) => x !== item.id) : [...pinned, item.id]).join(",")),
      run: () => {
        setPref("recentCommands", [item.id, ...recent.filter((x) => x !== item.id)].slice(0, 6).join(","));
        return item.run();
      },
    }));
  };
  return <PaletteList title={t("ribbon-command-palette")} placeholder={t("palette-placeholder")} rows={rows} />;
}
