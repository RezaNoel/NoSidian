// Browser version: sign in with Google or GitHub and open one of the vaults
// the desktop and phone apps sync there (or start a new one).
import { For, Show, createSignal, onMount } from "solid-js";
import { Copy, ExternalLink, FolderPlus, GitBranch, HardDrive, LogIn, LogOut, RefreshCw, Vault as VaultIcon, X } from "lucide-solid";
import { locale, t } from "../i18n";
import { closeVault, createVault, openVaultAt } from "../state/session";
import { vault } from "../state/vault";
import { toast } from "../state/ui";
import { syncErrorText } from "../state/sync";
import type { Vault } from "../state/types";
import { googleAccount, googleConfigured, getToken, signIn, signOut } from "../web/google";
import { listVaults } from "../web/drive";
import { cancelGithubSignIn, githubAccount, githubConfigured, githubSignInCode, listGithubVaults, signInGithub, signOutGithub } from "../web/github";
import { cloudRoot, setNewVaultKind, type CloudKind } from "../backend/cloud";

interface Item { id: string; name: string; detail: string }

const KIND_KEY = "nosidian.web.cloud";

export function CloudVaultPicker(props: { onDone: (v: Vault) => void }) {
  const saved = (() => { try { return localStorage.getItem(KIND_KEY) as CloudKind | null; } catch { return null; } })();
  const [kind, setKindRaw] = createSignal<CloudKind>(saved === "github" ? "github" : "drive");
  const setKind = (k: CloudKind) => { setKindRaw(k); setList(null); try { localStorage.setItem(KIND_KEY, k); } catch { /* ignore */ } if (signedIn()) void load(false); };
  const [busy, setBusy] = createSignal(false);
  const [list, setList] = createSignal<Item[] | null>(null);
  const [loading, setLoading] = createSignal(false);
  const [creating, setCreating] = createSignal(false);
  const [name, setName] = createSignal("");

  const configured = () => (kind() === "github" ? githubConfigured() : googleConfigured());
  const signedIn = () => (kind() === "github" ? !!githubAccount() : !!googleAccount());
  const account = () => (kind() === "github" ? githubAccount() ?? "" : googleAccount()?.email || googleAccount()?.name || "");

  const fetchList = async (): Promise<Item[]> => {
    const day = (ms: number) => (ms ? new Date(ms).toLocaleDateString(locale(), { dateStyle: "medium" }) : "");
    if (kind() === "github") return (await listGithubVaults()).map((r) => ({ id: r.id, name: r.name, detail: [r.detail, day(r.created)].filter(Boolean).join(" · ") }));
    return (await listVaults()).map((r) => ({ id: r.id, name: r.name, detail: [r.device, day(r.created)].filter(Boolean).join(" · ") }));
  };

  const load = async (interactive: boolean) => {
    const k = kind();
    setLoading(true);
    try {
      if (k === "drive") await getToken(interactive);
      const l = await fetchList();
      if (kind() === k) setList(l);
    } catch (e) {
      if (interactive) toast(syncErrorText(e), true);
    } finally {
      setLoading(false);
    }
  };
  // Signed in before on this browser: list right away without a window.
  onMount(() => { if (configured() && signedIn()) void load(false); });

  const connect = async () => {
    setLoading(true);
    try {
      if (kind() === "github") await signInGithub();
      else await signIn();
      setList(await fetchList());
    } catch (e) {
      if ((e as { code?: string })?.code !== "github-denied") toast(syncErrorText(e), true);
    } finally {
      setLoading(false);
    }
  };

  const run = async (op: () => Promise<Vault | null>) => {
    if (busy()) return;
    setBusy(true);
    try {
      const v = await op();
      if (v) props.onDone(v);
    } catch (e) {
      toast(syncErrorText(e), true);
    } finally {
      setBusy(false);
    }
  };

  const create = () => run(() => { setNewVaultKind(kind()); return createVault("", name()); });

  return (
    <div class="vault-picker cloud-picker" aria-busy={busy() || loading()}>
      <Show when={vault()}>
        {(v) => (
          <div class="vault-current">
            <VaultIcon aria-hidden="true" />
            <span class="list-title" dir="auto">{v().meta.name}</span>
            <button class="btn sm" disabled={busy()} onClick={() => void closeVault()}><X aria-hidden="true" />{t("vault-close")}</button>
          </div>
        )}
      </Show>
      <div class="segmented" role="radiogroup" aria-label={t("sync-provider")}>
        <button type="button" role="radio" aria-checked={kind() === "drive"} onClick={() => setKind("drive")}><HardDrive aria-hidden="true" /><span class="seg-label">{t("sync-drive")}</span></button>
        <button type="button" role="radio" aria-checked={kind() === "github"} onClick={() => setKind("github")}><GitBranch aria-hidden="true" /><span class="seg-label">{t("sync-github")}</span></button>
      </div>
      <Show when={configured()} fallback={<p class="hint">{kind() === "github" ? t("sync-github-unavailable") : t("web-drive-not-configured")}</p>}>
        <Show
          when={list()}
          fallback={
            <div class="stack drive-signin">
              <p class="hint">{kind() === "github" ? t("sync-github-about") : t("web-drive-signin-hint")}</p>
              <Show when={kind() === "github" && githubSignInCode()}>
                {(c) => (
                  <div class="stack gh-code">
                    <p class="hint">{t("sync-github-code-help")}</p>
                    <strong class="gh-code-value" dir="ltr">{c().userCode}</strong>
                    <div class="row wrap">
                      <button class="btn sm" onClick={() => window.open(c().uri, "_blank", "noopener")}><ExternalLink aria-hidden="true" />{t("sync-github-open")}</button>
                      <button class="btn sm" onClick={() => void navigator.clipboard?.writeText(c().userCode).then(() => toast(t("copied")))}><Copy aria-hidden="true" />{t("sync-github-copy")}</button>
                      <button class="btn sm" onClick={() => cancelGithubSignIn()}>{t("action-cancel")}</button>
                    </div>
                  </div>
                )}
              </Show>
              <Show when={!(kind() === "github" && githubSignInCode())}>
                <button class="btn primary" disabled={loading()} onClick={() => void connect()}>
                  <LogIn aria-hidden="true" />{loading() ? t("web-drive-loading") : kind() === "github" ? t("sync-github-connect") : t("cal-google-connect")}
                </button>
              </Show>
            </div>
          }
        >
          {(vaults) => (
            <div class="stack">
              <div class="row wrap drive-account">
                {kind() === "github" ? <GitBranch aria-hidden="true" /> : <HardDrive aria-hidden="true" />}
                <span class="list-title" dir="auto">{account()}</span>
                <span class="tb-fill" />
                <button class="btn sm" disabled={loading()} onClick={() => void load(true)} aria-label={t("web-drive-refresh")} title={t("web-drive-refresh")}>
                  <RefreshCw classList={{ spin: loading() }} aria-hidden="true" />
                </button>
                <button class="btn sm" onClick={() => { if (kind() === "github") signOutGithub(); else void signOut(); setList(null); }}><LogOut aria-hidden="true" />{t("cal-google-disconnect")}</button>
              </div>
              <h3 class="section-title">{kind() === "github" ? t("web-github-title") : t("web-drive-title")}</h3>
              <Show when={vaults().length} fallback={<p class="hint">{kind() === "github" ? t("web-github-none") : t("web-drive-none")}</p>}>
                <ul class="list recent-vaults">
                  <For each={vaults()}>
                    {(r) => (
                      <li>
                        <button class="list-row inline" classList={{ active: vault()?.root === cloudRoot(kind(), r.id) }} disabled={busy()} onClick={() => void run(() => openVaultAt(cloudRoot(kind(), r.id)))}>
                          <VaultIcon aria-hidden="true" />
                          <span class="list-title" dir="auto">{r.name}</span>
                          <span class="list-meta" dir="auto">{r.detail}</span>
                        </button>
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
              <div class="vault-card glass-card" classList={{ open: creating() }}>
                <button class="vault-card-main" disabled={busy()} aria-expanded={creating()} onClick={() => setCreating(!creating())}>
                  <span class="vault-card-icon"><FolderPlus /></span>
                  <strong>{kind() === "github" ? t("web-github-create") : t("web-drive-create")}</strong>
                </button>
                <Show when={creating()}>
                  <form class="vault-create" onSubmit={(e) => { e.preventDefault(); void create(); }}>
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
