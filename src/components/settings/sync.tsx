// Settings › Sync: keep this vault the same on every device through Google
// Drive, a WebDAV server or a private GitHub repository, or leave it off
// (folder sync tools work too).
import { For, Show, createSignal, onMount } from "solid-js";
import { Cloud, CloudOff, FolderSync, GitBranch, GitMerge, HardDrive, LogIn, LogOut, RefreshCw, Server, Undo2 } from "lucide-solid";
import { locale, t } from "../../i18n";
import { backend } from "../../backend";
import { inTauri } from "../../state/backend";
import { setOverlay, toast } from "../../state/ui";
import { isWeb } from "../../web/env";
import {
  cancelDriveSignIn, cancelGithubSignIn, configureSync, restoreSyncTrash, connectDrive, connectGithub, connectWebdav, disconnectDrive, disconnectGithub, disconnectWebdav,
  driveAuthUrl, driveStatus, githubCode, githubStatus,
  lastReport, refreshSyncInfo, remoteVaults, syncBusy, syncInfo, syncMessage, syncNow, syncPhase, syncPrefs, syncReady,
  type RemoteVault, type SyncProvider,
} from "../../state/sync";
import { Toggle } from "../controls";
import { PasteRedirect } from "./PasteRedirect";
import { SyncProgressBar } from "../SyncProgress";
import { groupConflicts } from "../../core/merge";
import { openView } from "../../state/views";
import { tree } from "../../state/vault";

const PROVIDERS: { id: SyncProvider; icon: typeof Cloud; key: "sync-off" | "sync-drive" | "sync-webdav" | "sync-github" }[] = [
  { id: "", icon: CloudOff, key: "sync-off" },
  { id: "drive", icon: HardDrive, key: "sync-drive" },
  { id: "github", icon: GitBranch, key: "sync-github" },
  { id: "webdav", icon: Server, key: "sync-webdav" },
];

/** The name the first sync gives a new repository (as github.rs makes it). */
function repoSlug(vault: string): string {
  const s = vault.replace(/[^A-Za-z0-9._]+/g, "-").toLowerCase().replace(/^[-.]+|[-.]+$/g, "").slice(0, 60);
  return s ? `nosidian-${s}` : "nosidian-vault";
}

export function SyncSettings() {
  onMount(() => void refreshSyncInfo());
  const provider = () => syncInfo()?.config.provider ?? "";
  if (isWeb()) return <WebSyncSettings />;
  return (
    <Show when={inTauri()} fallback={<p class="hint">{t("sync-app-only")}</p>}>
      <div class="stack sync-settings">
        <p class="hint">{t("sync-about")}</p>
        <div class="segmented" role="radiogroup" aria-label={t("sync-provider")}>
          <For each={PROVIDERS}>
            {(p) => (
              <button type="button" role="radio" aria-checked={provider() === p.id} onClick={() => { if (provider() !== p.id) void configureSync({ provider: p.id }); }}>
                <p.icon aria-hidden="true" /><span class="seg-label">{t(p.key)}</span>
              </button>
            )}
          </For>
        </div>
        <Show when={provider() === ""}><p class="hint">{t("sync-folder-tools")}</p></Show>
        <Show when={provider() === "drive"}><DriveAccount /></Show>
        <Show when={provider() === "webdav"}><WebdavAccount /></Show>
        <Show when={provider() === "github"}><GithubAccount /></Show>
        <Show when={provider() !== "" && syncReady()}>
          <LinkedFolder />
          <SyncControls />
        </Show>
      </div>
    </Show>
  );
}

function DriveAccount() {
  return (
    <Show when={driveStatus().configured} fallback={<p class="hint">{t("cal-google-unavailable")}</p>}>
      <Show
        when={driveStatus().connected}
        fallback={
          <div class="stack">
            <p class="hint">{t("sync-drive-about")}</p>
            <div class="row wrap">
              <button class="btn primary" disabled={!!syncBusy()} onClick={() => void connectDrive()}><LogIn />{syncBusy() === "connect" ? t("cal-google-waiting") : t("cal-google-connect")}</button>
              <Show when={syncBusy() === "connect"}><button class="btn" onClick={() => void cancelDriveSignIn()}>{t("action-cancel")}</button></Show>
            </div>
            <Show when={syncBusy() === "connect" && driveAuthUrl()}>
              <p class="hint">{t("cal-google-manual")}</p>
              <div class="row wrap">
                <button class="btn sm" onClick={() => void backend.openUrl(driveAuthUrl())}>{t("cal-google-open-link")}</button>
                <button class="btn sm" onClick={() => void navigator.clipboard?.writeText(driveAuthUrl()).then(() => toast(t("copied")))}>{t("cal-google-copy-link")}</button>
              </div>
              <PasteRedirect />
              </Show>
          </div>
        }
      >
        <div class="row wrap">
          <HardDrive aria-hidden="true" />
          <span dir="auto"><strong>{driveStatus().account ?? t("sync-drive")}</strong></span>
          <span class="tb-fill" />
          <button class="btn sm" onClick={() => void disconnectDrive()}><LogOut />{t("cal-google-disconnect")}</button>
        </div>
      </Show>
    </Show>
  );
}

export function GithubAccount() {
  return (
    <Show when={githubStatus().configured} fallback={<p class="hint">{t("sync-github-unavailable")}</p>}>
      <Show
        when={githubStatus().connected}
        fallback={
          <div class="stack">
            <p class="hint">{t("sync-github-about")}</p>
            <div class="row wrap">
              <button class="btn primary" disabled={!!syncBusy()} onClick={() => void connectGithub()}><LogIn />{syncBusy() === "github" ? t("sync-github-waiting") : t("sync-github-connect")}</button>
              <Show when={syncBusy() === "github"}><button class="btn" onClick={() => void cancelGithubSignIn()}>{t("action-cancel")}</button></Show>
            </div>
            <Show when={githubCode()}>
              {(c) => (
                <div class="stack">
                  <p class="hint">{t("sync-github-code-help")}</p>
                  <div class="sync-code" dir="ltr" aria-live="polite">{c().userCode}</div>
                  <div class="row wrap">
                    <button class="btn sm" onClick={() => void backend.openUrl(c().verificationUri)}>{t("sync-github-open")}</button>
                    <button class="btn sm" onClick={() => void navigator.clipboard?.writeText(c().userCode).then(() => toast(t("copied")))}>{t("sync-github-copy")}</button>
                  </div>
                </div>
              )}
            </Show>
          </div>
        }
      >
        <div class="row wrap">
          <GitBranch aria-hidden="true" />
          <span dir="ltr"><strong>{githubStatus().login || "GitHub"}</strong></span>
          <span class="tb-fill" />
          <button class="btn sm" onClick={() => void disconnectGithub()}><LogOut />{t("cal-google-disconnect")}</button>
        </div>
      </Show>
    </Show>
  );
}

function WebdavAccount() {
  const [url, setUrl] = createSignal("");
  const [user, setUser] = createSignal("");
  const [pass, setPass] = createSignal("");
  const connected = () => !!syncInfo()?.webdavUrl;
  return (
    <Show
      when={connected()}
      fallback={
        <form class="stack" onSubmit={(e) => { e.preventDefault(); void connectWebdav(url(), user(), pass()).then((ok) => { if (ok) setPass(""); }); }}>
          <p class="hint">{t("sync-webdav-about")}</p>
          <label class="field"><span>{t("sync-webdav-url")}</span><input class="input" type="url" inputmode="url" dir="ltr" required placeholder="https://cloud.example.com/remote.php/dav/files/me/" value={url()} onInput={(e) => setUrl(e.currentTarget.value)} /></label>
          <label class="field"><span>{t("sync-webdav-user")}</span><input class="input" dir="ltr" autocomplete="username" value={user()} onInput={(e) => setUser(e.currentTarget.value)} /></label>
          <label class="field"><span>{t("sync-webdav-password")}</span><input class="input" type="password" dir="ltr" autocomplete="current-password" value={pass()} onInput={(e) => setPass(e.currentTarget.value)} /></label>
          <p class="hint">{t("sync-webdav-examples")}</p>
          <div class="row wrap"><button class="btn primary" type="submit" disabled={!!syncBusy() || !url().trim()}><LogIn />{syncBusy() === "webdav" ? t("sync-checking") : t("sync-webdav-connect")}</button></div>
        </form>
      }
    >
      <div class="row wrap">
        <Server aria-hidden="true" />
        <span class="sync-account" dir="ltr"><strong>{syncInfo()?.webdavUser || "WebDAV"}</strong> <small class="hint">{syncInfo()?.webdavUrl}</small></span>
        <span class="tb-fill" />
        <button class="btn sm" onClick={() => void disconnectWebdav()}><LogOut />{t("cal-google-disconnect")}</button>
      </div>
    </Show>
  );
}

/** Which cloud folder this vault uses; a second device picks the same one. */
function LinkedFolder() {
  const [list, setList] = createSignal<RemoteVault[] | null>(null);
  const [loading, setLoading] = createSignal(false);
  const cfg = () => syncInfo()?.config;
  const current = () => {
    const c = cfg();
    if (!c) return "";
    if (c.provider === "github") return c.githubRepo ?? "";
    return c.provider === "drive" ? c.driveFolderName ?? "" : c.webdavFolder ?? "";
  };
  const isLinked = (r: RemoteVault) => {
    const c = cfg();
    if (c?.provider === "github") return c.githubRepo === r.id;
    return c?.provider === "drive" ? c.driveFolderId === r.id : c?.webdavFolder === r.id;
  };
  const github = () => cfg()?.provider === "github";
  const label = () => {
    if (github()) return current() ? t("sync-github-repo-is", { name: current() }) : t("sync-github-repo-new", { name: repoSlug(syncInfo()?.vaultName ?? "") });
    return current() ? t("sync-folder-is", { name: `NoSidian/${current()}` }) : t("sync-folder-new", { name: `NoSidian/${syncInfo()?.vaultName ?? ""}` });
  };
  const load = async () => {
    setLoading(true);
    setList(await remoteVaults(cfg()?.provider ?? ""));
    setLoading(false);
  };
  const pick = (r: RemoteVault) => {
    if (cfg()?.provider === "github") void configureSync({ githubRepo: r.id });
    else if (cfg()?.provider === "drive") void configureSync({ driveFolderId: r.id, driveFolderName: r.name });
    else void configureSync({ webdavFolder: r.id });
    setList(null);
    toast(t("sync-linked", { name: r.name }));
  };
  return (
    <div class="stack">
      <div class="row wrap">
        <FolderSync aria-hidden="true" />
        <span dir="auto">{label()}</span>
        <span class="tb-fill" />
        <button class="btn sm" disabled={loading()} onClick={() => void load()}>{t("sync-folder-pick")}</button>
      </div>
      <Show when={list()}>
        {(l) => (
          <Show when={l().length} fallback={<p class="hint">{t("sync-folder-none")}</p>}>
            <p class="hint">{t("sync-folder-pick-help")}</p>
            <div class="sync-folders" role="list">
              <For each={l()}>
                {(r) => (
                  <button role="listitem" class="btn sm" classList={{ primary: isLinked(r) }} disabled={isLinked(r)} onClick={() => pick(r)} dir="auto">{r.name}{r.detail ? ` (${r.detail})` : ""}</button>
                )}
              </For>
            </div>
          </Show>
        )}
      </Show>
    </div>
  );
}

function SyncControls(props: { web?: boolean }) {
  const when = () => {
    const ms = syncInfo()?.lastSyncMs ?? 0;
    return ms ? new Date(ms).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" }) : "";
  };
  const report = lastReport;
  return (
    <div class="stack">
      <div class="row wrap">
        <button class="btn primary" disabled={syncPhase() === "syncing"} onClick={() => void syncNow(true)}>
          <RefreshCw classList={{ spin: syncPhase() === "syncing" }} />{syncPhase() === "syncing" ? t("sync-running") : t("cal-google-sync")}
        </button>
        <span class="hint" aria-live="polite">{when() ? t("cal-google-last", { time: when() }) : t("sync-never")}</span>
      </div>
      <SyncProgressBar detail />
      <Show when={groupConflicts(tree.notes.map((n) => n.path)).length}>
        {(n) => <button class="btn sm wb-self-start" onClick={() => { void openView("conflicts"); setOverlay("none"); }}><GitMerge />{t("conflict-count", { count: n() })}</button>}
      </Show>
      <Show when={syncMessage()}><p class="hint" classList={{ "sync-warn": syncPhase() === "error" }} role="status">{syncMessage()}</p></Show>
      <Show when={report()?.skipped.length}><p class="hint">{t("sync-skipped", { count: report()!.skipped.length, mb: syncInfo()?.config.maxMb ?? 50 })}</p></Show>
      <Toggle label={t("sync-auto")} hint={t("sync-auto-help")} checked={syncPrefs.state.auto} onChange={(v) => syncPrefs.update((p) => { p.auto = v; })} />
      <Show when={!props.web}>
        <Toggle label={t("sync-deletes")} hint={t("sync-deletes-help")} checked={!!syncInfo()?.config.syncDeletes} onChange={(v) => void configureSync({ syncDeletes: v })} />
      </Show>
      <div class="set-row">
        <label class="set-label" for="sync-every"><span>{t("sync-every")}</span></label>
        <div class="set-control">
          <select id="sync-every" class="select" value={String(syncPrefs.state.minutes)} disabled={!syncPrefs.state.auto} onChange={(e) => { const v = Number(e.currentTarget.value); syncPrefs.update((p) => { p.minutes = v; }); }}>
            <For each={[2, 5, 10, 15, 30, 60]}>{(m) => <option value={m}>{t("sync-minutes", { count: m })}</option>}</For>
          </select>
        </div>
      </div>
      <Show when={!props.web}>
      <div class="set-row">
        <label class="set-label" for="sync-max"><span>{t("sync-max-size")}</span><small>{t("sync-max-size-help")}</small></label>
        <div class="set-control">
          <select id="sync-max" class="select" value={String(syncInfo()?.config.maxMb ?? 50)} onChange={(e) => void configureSync({ maxMb: Number(e.currentTarget.value) })}>
            <For each={[10, 25, 50, 100, 250, 500]}>{(m) => <option value={m}>{t("sync-mb", { count: m })}</option>}</For>
          </select>
        </div>
      </div>
      </Show>
      <Show when={!props.web}><p class="hint">{t("sync-conflict-help")}</p></Show>
      <Show when={!props.web}>
        <button type="button" class="btn sm wb-self-start" onClick={() => void restoreSyncTrash()}><Undo2 />{t("sync-restore")}</button>
      </Show>
    </div>
  );
}

/** Browser version: the vault is the Drive folder itself; only the account and how often to fetch changes. */
function WebSyncSettings() {
  onMount(() => void refreshSyncInfo());
  const gh = () => syncInfo()?.config.provider === "github";
  return (
    <div class="stack sync-settings">
      <p class="hint">{gh() ? t("sync-github-about") : t("web-sync-about")}</p>
      <Show when={gh()} fallback={<DriveAccount />}><GithubAccount /></Show>
      <Show when={syncReady()}>
        <div class="row wrap">
          <FolderSync aria-hidden="true" />
          <span dir="auto">{gh() ? t("sync-github-repo-is", { name: syncInfo()?.config.githubRepo ?? "" }) : t("sync-folder-is", { name: `NoSidian/${syncInfo()?.config.driveFolderName ?? ""}` })}</span>
        </div>
        <SyncControls web />
      </Show>
    </div>
  );
}
