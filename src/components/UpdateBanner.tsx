// The card that offers a newer release, and the "Check for updates" row in
// settings (see state/updater.ts).
import { Match, Show, Switch } from "solid-js";
import { RefreshCw } from "lucide-solid";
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
        <aside class="update-card" role="status" aria-live="polite">
          <p class="update-title">{t("update-available", { version: v() })}</p>
          <Show when={updateError() === "failed"}><p class="update-error">{t("update-failed")}</p></Show>
          <Show when={updateError() === "permission"}><p class="update-error">{t("update-allow-install")}</p></Show>
          <div class="update-actions">
            <button class="start-primary update-go" disabled={updateBusy()} onClick={() => void installUpdate()}>
              {updateBusy() ? t("update-installing") : updateOpensPage() ? t("update-open-page") : t("update-install")}
            </button>
            <button class="start-chip" disabled={updateBusy()} onClick={dismissUpdate}>{t("update-later")}</button>
          </div>
        </aside>
      )}
    </Show>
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
