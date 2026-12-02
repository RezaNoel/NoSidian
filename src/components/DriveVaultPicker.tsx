// Browser version: sign in with Google and open one of the vaults the
// desktop and phone apps sync to Drive (or start a new one there).
import { For, Show, createSignal, onMount } from "solid-js";
import { FolderPlus, HardDrive, LogIn, LogOut, RefreshCw, Vault as VaultIcon, X } from "lucide-solid";
import { locale, t } from "../i18n";
import { closeVault, createVault, openVaultAt } from "../state/session";
import { vault } from "../state/vault";
import { toast } from "../state/ui";
import { syncErrorText } from "../state/sync";
import type { Vault } from "../state/types";
import { googleAccount, googleConfigured, getToken, signIn, signOut } from "../web/google";
import { listVaults, type DriveVaultInfo } from "../web/drive";
import { driveRoot } from "../backend/drive";

export function DriveVaultPicker(props: { onDone: (v: Vault) => void }) {
  const [busy, setBusy] = createSignal(false);
  const [list, setList] = createSignal<DriveVaultInfo[] | null>(null);
  const [loading, setLoading] = createSignal(false);
  const [creating, setCreating] = createSignal(false);
  const [name, setName] = createSignal("");

  const load = async (interactive: boolean) => {
    setLoading(true);
    try {
      await getToken(interactive);
      setList(await listVaults());
    } catch (e) {
      if (interactive) toast(syncErrorText(e), true);
    } finally {
      setLoading(false);
    }
  };
  // Signed in before on this browser: try to list right away without a window.
  onMount(() => { if (googleAccount() && googleConfigured()) void load(false); });

  const run = async (op: () => Promise<Vault | null>) => {
    if (busy()) return;
    setBusy(true);
    try {
      const v = await op();
      if (v) props.onDone(v);
    } finally {
      setBusy(false);
    }
  };

  const connect = async () => {
    setLoading(true);
    try {
      await signIn();
      setList(await listVaults());
    } catch (e) {
      toast(syncErrorText(e), true);
    } finally {
      setLoading(false);
    }
  };

  const made = (v: DriveVaultInfo) => {
    const date = v.created ? new Date(v.created).toLocaleDateString(locale(), { dateStyle: "medium" }) : "";
    return [v.device, date].filter(Boolean).join(" · ");
  };

  return (
    <div class="vault-picker drive-picker" aria-busy={busy() || loading()}>
      <Show when={vault()}>
        {(v) => (
          <div class="vault-current">
            <VaultIcon aria-hidden="true" />
            <span class="list-title" dir="auto">{v().meta.name}</span>
            <button class="btn sm" disabled={busy()} onClick={() => void closeVault()}><X aria-hidden="true" />{t("vault-close")}</button>
          </div>
        )}
      </Show>
      <Show when={googleConfigured()} fallback={<p class="hint">{t("web-drive-not-configured")}</p>}>
        <Show
          when={list()}
          fallback={
            <div class="stack drive-signin">
              <p class="hint">{t("web-drive-signin-hint")}</p>
              <button class="btn primary" disabled={loading()} onClick={() => void connect()}>
                <LogIn aria-hidden="true" />{loading() ? t("web-drive-loading") : t("cal-google-connect")}
              </button>
            </div>
          }
        >
          {(vaults) => (
            <div class="stack">
              <div class="row wrap drive-account">
                <HardDrive aria-hidden="true" />
                <span class="list-title" dir="auto">{googleAccount()?.email || googleAccount()?.name || t("sync-drive")}</span>
                <span class="tb-fill" />
                <button class="btn sm" disabled={loading()} onClick={() => void load(true)} aria-label={t("web-drive-refresh")} title={t("web-drive-refresh")}>
                  <RefreshCw classList={{ spin: loading() }} aria-hidden="true" />
                </button>
                <button class="btn sm" onClick={() => { void signOut(); setList(null); }}><LogOut aria-hidden="true" />{t("cal-google-disconnect")}</button>
              </div>
              <h3 class="section-title">{t("web-drive-title")}</h3>
              <Show when={vaults().length} fallback={<p class="hint">{t("web-drive-none")}</p>}>
                <ul class="list recent-vaults">
                  <For each={vaults()}>
                    {(r) => (
                      <li>
                        <button class="list-row inline" classList={{ active: vault()?.root === driveRoot(r.id) }} disabled={busy()} onClick={() => void run(() => openVaultAt(driveRoot(r.id)))}>
                          <VaultIcon aria-hidden="true" />
                          <span class="list-title" dir="auto">{r.name}</span>
                          <span class="list-meta" dir="auto">{made(r)}</span>
                        </button>
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
              <div class="vault-card glass-card" classList={{ open: creating() }}>
                <button class="vault-card-main" disabled={busy()} aria-expanded={creating()} onClick={() => setCreating(!creating())}>
                  <span class="vault-card-icon"><FolderPlus /></span>
                  <strong>{t("web-drive-create")}</strong>
                </button>
                <Show when={creating()}>
                  <form class="vault-create" onSubmit={(e) => { e.preventDefault(); void run(() => createVault("", name())); }}>
                    <input class="input" placeholder={t("vault-name-placeholder")} aria-label={t("vault-name-placeholder")} value={name()} onInput={(e) => setName(e.currentTarget.value)} dir="auto" autofocus />
                    <button class="btn primary" type="submit" disabled={busy() || !name().trim()}>{t("vault-create-btn")}</button>
                  </form>
                </Show>
              </div>
            </div>
          )}
        </Show>
      </Show>
    </div>
  );
}
