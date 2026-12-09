// Recently used vaults first, for switching in one click (each can be taken
// off the list), then the ways into another vault (sample, new, existing
// folder, cloud), folded away while there are recent vaults.
import { For, Show, createResource, createSignal } from "solid-js";
import { BookOpen, ChevronDown, FolderOpen, FolderPlus, Library as VaultIcon, LogOut, X } from "lucide-solid";
import { locale, t } from "../i18n";
import { relativeTime } from "../lib/tree";
import { backend } from "../backend";
import { inTauri } from "../state/backend";
import { settings } from "../state/settings";
import { closeVault, createVault, forgetRecentVault, openSampleVault, openVaultAt, pickAndOpenVault } from "../state/session";
import { vault } from "../state/vault";
import type { Vault } from "../state/types";
import { CloudVault } from "./CloudVault";
import { isWeb } from "../web/env";
import { CloudVaultPicker } from "./CloudVaultPicker";

export function VaultPicker(props: { onDone: (v: Vault) => void; showRecent?: boolean }) {
  // Browser version: vaults come from Google Drive or GitHub.
  if (isWeb()) return <CloudVaultPicker onDone={props.onDone} />;
  const [busy, setBusy] = createSignal(false);
  const [creating, setCreating] = createSignal(false);
  const [name, setName] = createSignal("");
  const [parent, setParent] = createSignal<string | null>(null);
  const [defaultParent] = createResource(() => backend.defaultVaultParent().catch(() => ""));
  const location = () => parent() ?? defaultParent() ?? "";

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

  // The open vault is shown on top with its close button, so the list holds the others.
  const recent = () => (props.showRecent ? settings.recentVaults.filter((r) => r.path !== vault()?.root) : []);
  const [more, setMore] = createSignal(false);
  const cards = () => (
      <div class="vault-cards">
        <CloudVault busy={busy()} run={run} />
        <button class="vault-card glass-card" disabled={busy()} onClick={() => void run(openSampleVault)}>
          <span class="vault-card-icon accent"><BookOpen /></span>
          <strong>{t("vault-open-default")}</strong>
          <span>{t("vault-open-default-desc")}</span>
        </button>
        <div class="vault-card glass-card" classList={{ open: creating() }}>
          <button class="vault-card-main" disabled={busy()} aria-expanded={creating()} onClick={() => setCreating(!creating())}>
            <span class="vault-card-icon"><FolderPlus /></span>
            <strong>{t("vault-create-new")}</strong>
            <span>{t("vault-create-new-desc")}</span>
          </button>
          <Show when={creating()}>
            <form class="vault-create" onSubmit={(e) => { e.preventDefault(); void run(() => createVault(location(), name())); }}>
              <input class="input" placeholder={t("vault-name-placeholder")} aria-label={t("vault-name-placeholder")} value={name()} onInput={(e) => setName(e.currentTarget.value)} dir="auto" autofocus />
              <Show when={inTauri()}>
                <div class="vault-location">
                  <span dir="ltr" title={location()}>{t("vault-choose-location", { path: location() })}</span>
                  <button type="button" class="btn" onClick={() => void chooseLocation()}>{t("vault-change-location")}</button>
                </div>
              </Show>
              <button class="btn primary" type="submit" disabled={busy() || !name().trim()}>{t("vault-create-btn")}</button>
            </form>
          </Show>
        </div>
        <button class="vault-card glass-card" disabled={busy() || !inTauri()} onClick={() => void run(pickAndOpenVault)}>
          <span class="vault-card-icon"><FolderOpen /></span>
          <strong>{t("vault-load-existing")}</strong>
          <span>{t("vault-load-existing-desc")}</span>
        </button>
      </div>
  );

  const chooseLocation = async () => {
    const p = await backend.pickFolder();
    if (p) setParent(p);
  };

  return (
    <div class="vault-picker" aria-busy={busy()}>
      <Show when={vault()}>
        {(v) => (
          <div class="vault-current">
            <VaultIcon aria-hidden="true" />
            <span class="list-title" dir="auto">{v().meta.name}</span>
            <button class="btn sm" disabled={busy()} onClick={() => void closeVault()}><LogOut class="flip-rtl" aria-hidden="true" />{t("vault-close")}</button>
          </div>
        )}
      </Show>
      <Show when={recent().length}>
        <section class="vault-recent" aria-labelledby="vault-recent-title">
          <h3 class="section-title" id="vault-recent-title">{t("vault-recent")}</h3>
          <ul class="vault-recent-list">
            <For each={recent()}>
              {(r) => (
                <li class="vault-recent-row" classList={{ active: vault()?.root === r.path }}>
                  <button class="vault-recent-open" disabled={busy() || vault()?.root === r.path} onClick={() => void run(() => openVaultAt(r.path))}
                    title={r.path} aria-current={vault()?.root === r.path ? "true" : undefined}>
                    <span class="vault-recent-icon" aria-hidden="true">{(r.name.trim()[0] ?? "?").toUpperCase()}</span>
                    <span class="vault-recent-text">
                      <span class="vault-recent-name" dir="auto">{r.name}</span>
                      <span class="vault-recent-path" dir="ltr">{r.path}</span>
                    </span>
                    <span class="vault-recent-when">{vault()?.root === r.path ? t("vault-recent-open-now") : r.lastOpened ? relativeTime(r.lastOpened, locale()) : ""}</span>
                  </button>
                  <button class="icon-btn sm vault-recent-forget" title={t("vault-recent-remove")} aria-label={`${t("vault-recent-remove")}: ${r.name}`} onClick={() => forgetRecentVault(r.path)}><X /></button>
                </li>
              )}
            </For>
          </ul>
          <p class="muted sm">{t("vault-recent-remove-hint")}</p>
        </section>
      </Show>
      <Show when={recent().length} fallback={cards()}>
        <section class="vault-more" classList={{ open: more() }}>
          <button class="vault-more-toggle" aria-expanded={more()} onClick={() => setMore(!more())}>
            <span>{t("vault-other-ways")}</span><ChevronDown aria-hidden="true" />
          </button>
          <Show when={more()}>{cards()}</Show>
        </section>
      </Show>
    </div>
  );
}
