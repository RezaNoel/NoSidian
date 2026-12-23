// The card that offers a newer release, and the "Check for updates" row in
// settings (see state/updater.ts).
import { Match, Show, Switch } from "solid-js";
import { Download, ExternalLink, RefreshCw, Sparkles } from "lucide-solid";
import logo from "../assets/logo.png";
import { Toggle } from "./controls";
import { pref, setPref } from "../state/prefs";
import { appVersion, hasNotes, openWhatsNew } from "../state/whatsNew";
import { t } from "../i18n";
import { isWeb } from "../web/env";
import {
  checkForUpdate, dismissUpdate, installUpdate, installedVersion, updateBusy, updateCheckState,
  updateError, updateOpensPage, updateVersion, updatesSupported,
} from "../state/updater";

export function UpdateBanner() {
  return (
    <Show when={updateVersion()}>
      {(v) => (
        <aside class="update-card" classList={{ busy: updateBusy() }} role="status" aria-live="polite">
          <img class="update-logo" src={logo} alt="" width={48} height={48} draggable={false} />
          <div class="update-body">
            <p class="update-kicker">{t("update-kicker")}</p>
            <p class="update-title">{t("update-available", { version: v() })}</p>
            <Show when={!updateError()}><p class="update-sub">{updateBusy() ? t("update-installing") : t("update-keeps-data")}</p></Show>
            <Show when={updateError() === "failed"}><p class="update-error">{t("update-failed")}</p></Show>
            <Show when={updateError() === "permission"}><p class="update-error">{t("update-allow-install")}</p></Show>
            <Show when={updateBusy()}><div class="update-progress" aria-hidden="true"><span /></div></Show>
            <div class="update-actions">
              <button class="btn primary update-go" disabled={updateBusy()} onClick={() => void installUpdate()}>
                <Show when={updateOpensPage()} fallback={<Download aria-hidden="true" />}><ExternalLink aria-hidden="true" /></Show>
                {updateBusy() ? t("update-installing-short") : updateOpensPage() ? t("update-open-page") : t("update-install")}
              </button>
              <button class="btn ghost update-later" disabled={updateBusy()} onClick={dismissUpdate}>{t("update-later")}</button>
            </div>
          </div>
        </aside>
      )}
    </Show>
  );
}

/** Settings rows: open the "What's new" panel, and whether it opens after updates. */
export function WhatsNewSettings() {
  return (
    <>
      <div class="set-row update-row">
        <div class="stack update-row-text">
          <span>{t("whats-new-title")}</span>
          <span class="muted update-row-status">{t("whats-new-open-hint", { version: appVersion() })}</span>
        </div>
        <button class="btn sm" disabled={!hasNotes()} onClick={openWhatsNew}><Sparkles aria-hidden="true" />{t("whats-new-open")}</button>
      </div>
      <Toggle label={t("whats-new-auto")} checked={!pref("whatsNewOff")} onChange={(v) => setPref("whatsNewOff", !v)} />
    </>
  );
}

/** Settings row: the installed version and a button that checks right now. */
export function UpdateSettings() {
  const state = updateCheckState;
  return (
    <div class="set-row update-row">
      <div class="stack update-row-text">
        <span>{t("update-check-title")}</span>
        <span class="muted update-row-status" aria-live="polite">
          <Switch fallback={installedVersion() ? t("update-installed", { version: installedVersion() }) : ""}>
            <Match when={isWeb()}>{t("update-latest", { version: __APP_VERSION__ })}</Match>
            <Match when={!updatesSupported()}>{t("update-unsupported")}</Match>
            <Match when={state() === "checking"}>{t("update-checking")}</Match>
            <Match when={state() === "latest"}>{t("update-latest", { version: installedVersion() })}</Match>
            <Match when={state() === "available" && updateVersion()}>{t("update-available", { version: updateVersion()! })}</Match>
            <Match when={state() === "offline"}>{t("update-check-failed")}</Match>
          </Switch>
        </span>
      </div>
      <button class="btn sm" disabled={!updatesSupported() || state() === "checking"} onClick={() => void checkForUpdate(true)}>
        <RefreshCw aria-hidden="true" classList={{ spin: state() === "checking" }} />{t("update-check")}
      </button>
    </div>
  );
}
