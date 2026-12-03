// The "Cloud" card on the vault screen: pick a vault saved in a cloud account
// (Google Drive or GitHub), make a local folder for it and link sync.
import { For, Show, createResource, createSignal } from "solid-js";
import { ArrowLeft, Cloud, FolderGit2, HardDrive, LoaderCircle, RefreshCw } from "lucide-solid";
import { t } from "../i18n";
import { backend } from "../backend";
import { inTauri } from "../state/backend";
import { createVault, openVaultAt } from "../state/session";
import { cancelDriveSignIn, cancelGithubSignIn, configureSync, connectDrive, connectGithub, driveAuthUrl, driveStatus, githubCode, githubStatus, refreshSyncInfo, remoteVaults, syncNow, type RemoteVault } from "../state/sync";
import { toast } from "../state/ui";
import { PasteRedirect } from "./settings/PasteRedirect";
import type { Vault } from "../state/types";

type Step = "closed" | "providers" | "loading" | "list";

/** Folder names: no path separators or characters Windows refuses. */
const safeName = (s: string) => s.replace(/[\\/:*?"<>|]/g, "-").trim() || "Vault";

export function CloudVault(props: { busy: boolean; run: (op: () => Promise<Vault | null>) => Promise<void> }) {
  const [step, setStep] = createSignal<Step>("closed");
  const [items, setItems] = createSignal<RemoteVault[]>([]);
  const [provider, setProvider] = createSignal<"drive" | "github">("drive");
  // GitHub sign-in needs the app's GitHub client id, set when the app was built.
  const [gh] = createResource(async () => {
    if (!inTauri()) return { configured: false, connected: false, login: null };
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<{ configured: boolean; connected: boolean; login: string | null }>("github_status").catch(() => ({ configured: false, connected: false, login: null }));
  });
  const ghReady = () => !!gh()?.configured;

  const loadGithub = async () => {
    setProvider("github");
    setStep("loading");
    try {
      const connected = gh()?.connected || githubStatus().connected || (await connectGithub());
      if (!connected) { setStep("providers"); return; }
      setItems(await remoteVaults("github"));
      setStep("list");
    } catch {
      setStep("providers");
    }
  };

  const loadDrive = async () => {
    setProvider("drive");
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
    if (provider() === "github") await configureSync({ provider: "github", githubRepo: r.id });
    else await configureSync({ provider: "drive", driveFolderId: r.id, driveFolderName: r.name });
    toast(t("cloud-linked", { name: r.name }));
    // Bring the files down once the workspace has the vault open.
    setTimeout(() => { void refreshSyncInfo().then(() => syncNow(true)); }, 900);
    return v;
  });

  return (
    <div class="vault-card glass-card cloud-wide" classList={{ open: step() !== "closed" }}>
      <button class="vault-card-main" disabled={props.busy || !inTauri()} aria-expanded={step() !== "closed"} onClick={() => setStep(step() === "closed" ? "providers" : "closed")}>
        <span class="vault-card-icon"><Cloud /></span>
        <strong>{t("cloud-title")}</strong>
        <span>{t("cloud-desc")}</span>
      </button>
      <Show when={step() === "providers"}>
        <div class="cloud-providers">
          <button class="btn" disabled={props.busy} onClick={() => void loadDrive()}><HardDrive />{t("cloud-drive")}</button>
          <button class="btn" disabled={props.busy || !ghReady()} title={ghReady() ? undefined : t("cloud-github-unset")} onClick={() => void loadGithub()}>
            <FolderGit2 />{t("cloud-github")}<Show when={!ghReady()}><span class="muted xs">{t("cloud-soon")}</span></Show>
          </button>
        </div>
      </Show>
      <Show when={step() === "loading"}>
        <div class="cloud-wait muted sm">
          <LoaderCircle class="spin" aria-hidden="true" />
          <span>{driveAuthUrl() || githubCode() ? t("cloud-signin-browser") : t("loading")}</span>
        </div>
        {/* Phones: the browser's answer often can't reach the paused app, so the
            address (with its code) can be pasted here, as in Settings > Sync. */}
        <Show when={provider() === "drive" && driveAuthUrl()}>
          <div class="cloud-paste stack">
            <div class="row wrap">
              <button class="btn sm" onClick={() => void backend.openUrl(driveAuthUrl())}>{t("cal-google-open-link")}</button>
              <button class="btn sm" onClick={() => void navigator.clipboard?.writeText(driveAuthUrl()).then(() => toast(t("copied")))}>{t("cal-google-copy-link")}</button>
              <button class="btn sm" onClick={() => { void cancelDriveSignIn(); setStep("providers"); }}>{t("action-cancel")}</button>
            </div>
            <PasteRedirect />
          </div>
        </Show>
        <Show when={provider() === "github" && githubCode()}>
          {(c) => (
            <div class="cloud-code">
              <span class="muted sm">{t("cloud-github-code")}</span>
              <strong dir="ltr">{c().userCode}</strong>
              <button class="btn sm" onClick={() => { void cancelGithubSignIn(); setStep("providers"); }}>{t("action-cancel")}</button>
            </div>
          )}
        </Show>
      </Show>
      <Show when={step() === "list"}>
        <div class="cloud-list">
          <div class="cloud-list-head">
            <button class="icon-btn sm" aria-label={t("action-back")} onClick={() => setStep("providers")}><ArrowLeft class="flip-rtl" /></button>
            <span class="muted sm">{provider() === "github" ? (githubStatus().login ?? t("cloud-github")) : (driveStatus().account ?? t("cloud-drive"))}</span>
            <button class="icon-btn sm" aria-label={t("cloud-refresh")} title={t("cloud-refresh")} onClick={() => void (provider() === "github" ? loadGithub() : loadDrive())}><RefreshCw /></button>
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
