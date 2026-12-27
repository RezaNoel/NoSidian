// "Manage workspaces": save the layout under a name, then open, update,
// rename or delete the saved ones.
import { For, Show, createSignal } from "solid-js";
import { PanelsTopLeft, Pencil, RefreshCw, Trash2 } from "lucide-solid";
import { locale, t } from "../i18n";
import { relativeTime } from "../lib/tree";
import { askText, toast } from "../state/ui";
import { deleteWorkspace, loadWorkspace, managingWorkspaces, renameWorkspace, saveWorkspace, setManagingWorkspaces, workspaceNamed, workspaces, workspacesOn } from "../state/workspaces";
import type { MenuItem } from "./ContextMenu";
import { Modal } from "./Modal";

/** The saved workspaces and the way to manage them, for the menu of open tabs and that of the vault. */
export const workspaceItems = (): MenuItem[] => (workspacesOn() ? [
  ...workspaces.state.list.map((w) => ({ label: w.name, mark: workspaces.state.active === w.name, icon: <PanelsTopLeft />, run: () => void loadWorkspace(w.name) })),
  { label: t("workspace-manage"), icon: <PanelsTopLeft />, run: () => setManagingWorkspaces(true) },
].map((x, i) => ({ ...x, sep: i === 0 })) : []);

export function WorkspacesDialog() {
  const close = () => setManagingWorkspaces(false);
  return (
    <Show when={managingWorkspaces()}>
      {(_) => {
        const [name, setName] = createSignal("");
        const save = (e: Event) => { e.preventDefault(); if (name().trim()) { saveWorkspace(name()); setName(""); } };
        const rename = async (from: string) => {
          const to = await askText(t("action-rename"), from, t("action-rename"));
          if (to && !renameWorkspace(from, to)) toast(t("workspace-name-taken", { name: to }), true);
        };
        return (
          <Modal title={t("module-workspaces")} onClose={close} class="modal-sm">
            <form class="ws-save" onSubmit={save}>
              <input class="input" dir="auto" autofocus placeholder={t("workspace-name")} aria-label={t("workspace-name")} value={name()} onInput={(e) => setName(e.currentTarget.value)} />
              <button class="btn primary" type="submit" disabled={!name().trim()}>{t(workspaceNamed(name().trim()) ? "workspace-update" : "action-save")}</button>
            </form>
            <Show when={workspaces.state.list.length} fallback={<p class="muted ws-hint">{t("workspace-none")}</p>}>
              <ul class="ws-list">
                <For each={workspaces.state.list}>
                  {(w) => (
                    <li classList={{ active: workspaces.state.active === w.name }}>
                      <button class="ws-open" title={t("workspace-load-named", { name: w.name })} aria-current={workspaces.state.active === w.name} onClick={() => { close(); void loadWorkspace(w.name); }}>
                        <span dir="auto">{w.name}</span>
                        <small>{t("workspace-tabs", { count: w.layout.openTabs.length })} · {relativeTime(w.savedAt, locale())}</small>
                      </button>
                      <button class="icon-btn sm" title={t("workspace-update")} aria-label={t("workspace-update")} onClick={() => saveWorkspace(w.name)}><RefreshCw /></button>
                      <button class="icon-btn sm" title={t("action-rename")} aria-label={t("action-rename")} onClick={() => void rename(w.name)}><Pencil /></button>
                      <button class="icon-btn sm" title={t("action-delete")} aria-label={t("action-delete")} onClick={() => deleteWorkspace(w.name)}><Trash2 /></button>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
          </Modal>
        );
      }}
    </Show>
  );
}
