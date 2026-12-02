// The "Cloud" card on the vault screen: pick a vault saved in a cloud account
// (Google Drive now, GitHub next), make a local folder for it and link sync.
import { For, Show, createSignal } from "solid-js";
import { ArrowLeft, Cloud, FolderGit2, HardDrive, LoaderCircle, RefreshCw } from "lucide-solid";
import { t } from "../i18n";
import { backend } from "../backend";
import { inTauri } from "../state/backend";
import { createVault, openVaultAt } from "../state/session";
import { configureSync, connectDrive, driveAuthUrl, driveStatus, refreshSyncInfo, remoteVaults, syncNow, type RemoteVault } from "../state/sync";
import { toast } from "../state/ui";
import type { Vault } from "../state/types";

type Step = "closed" | "providers" | "loading" | "list";

/** Folder names: no path separators or characters Windows refuses. */
const safeName = (s: string) => s.replace(/[\\/:*?"<>|]/g, "-").trim() || "Vault";

export function CloudVault(props: { busy: boolean; run: (op: () => Promise<Vault | null>) => Promise<void> }) {
  const [step, setStep] = createSignal<Step>("closed");
  const [items, setItems] = createSignal<RemoteVault[]>([]);

  const loadDrive = async () => {
    setStep("loading");
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const st = await invoke<{ connected: boolean }>("google_status", { service: "drive" }).catch(() => ({ connected: false }));
      if (!st.connected) {
        await connectDrive();
        if (!driveStatus().connected) { setStep("providers"); return; }
      }
      setItems(await remoteVaults("drive"));
      setStep("list");
    } catch {
      setStep("providers");
    }
  };

  const link = (r: RemoteVault) => props.run(async () => {
    const parent = await backend.defaultVaultParent();
    const name = safeName(r.name);
    let v: Vault | null = null;
    try { v = await createVault(parent, name); } catch { v = null; }
    if (!v) {
      const sep = parent.includes("\\") ? "\\" : "/";
      v = await openVaultAt(`${parent.replace(/[\\/]+$/, "")}${sep}${name}`);
    }
    if (!v) return null;
    await configureSync({ provider: "drive", driveFolderId: r.id, driveFolderName: r.name });
    toast(t("cloud-linked", { name: r.name }));
    // Bring the files down once the workspace has the vault open.
    setTimeout(() => { void refreshSyncInfo().then(() => syncNow(true)); }, 900);
    return v;
  });

  return (
    <div class="vault-card glass-card" classList={{ open: step() !== "closed" }}>
      <button class="vault-card-main" disabled={props.busy || !inTauri()} aria-expanded={step() !== "closed"} onClick={() => setStep(step() === "closed" ? "providers" : "closed")}>
        <span class="vault-card-icon"><Cloud /></span>
        <strong>{t("cloud-title")}</strong>
        <span>{t("cloud-desc")}</span>
      </button>
      <Show when={step() === "providers"}>
        <div class="cloud-providers">
          <button class="btn" disabled={props.busy} onClick={() => void loadDrive()}><HardDrive />{t("cloud-drive")}</button>
          <button class="btn" disabled title={t("cloud-soon")}><FolderGit2 />{t("cloud-github")}<span class="muted xs">{t("cloud-soon")}</span></button>
        </div>
      </Show>
      <Show when={step() === "loading"}>
        <div class="cloud-wait muted sm">
          <LoaderCircle class="spin" aria-hidden="true" />
          <span>{driveAuthUrl() ? t("cloud-signin-browser") : t("loading")}</span>
        </div>
      </Show>
      <Show when={step() === "list"}>
        <div class="cloud-list">
          <div class="cloud-list-head">
            <button class="icon-btn sm" aria-label={t("action-back")} onClick={() => setStep("providers")}><ArrowLeft class="flip-rtl" /></button>
            <span class="muted sm">{driveStatus().account ?? t("cloud-drive")}</span>
            <button class="icon-btn sm" aria-label={t("cloud-refresh")} title={t("cloud-refresh")} onClick={() => void loadDrive()}><RefreshCw /></button>
          </div>
          <ul class="list">
            <For each={items()} fallback={<li class="muted sm cloud-empty">{t("cloud-none")}</li>}>
              {(r) => (
                <li>
                  <button class="list-row inline" disabled={props.busy} onClick={() => void link(r)}>
                    <Cloud aria-hidden="true" />
                    <span class="list-title" dir="auto">{r.name}</span>
                    <span class="list-meta" dir="auto">{r.detail}</span>
                  </button>
                </li>
              )}
            </For>
          </ul>
        </div>
      </Show>
    </div>
  );
}
