import { Dynamic } from "solid-js/web";
import { themedIcon } from "./Christmas";
// Bottom of the left sidebar: vault switcher, ambience (weather, sounds,
// music) and settings.
import { CloudSun, LogOut, Settings, Library as VaultIcon } from "lucide-solid";
import { openMenu } from "./ContextMenu";
import { workspaceItems } from "./Workspaces";
import { closeVault } from "../state/session";
import { t } from "../i18n";
import { ambOpen, setAmbOpen } from "./focus/Ambience";
import { setOverlay } from "../state/ui";
import { vault } from "../state/vault";
import { Show } from "solid-js";
import { moduleIsOn } from "../state/modulesOn";
import { openSettings } from "./settings/SettingsWindow";

export function VaultFooter() {
  return (
    <div class="sidebar-footer workspace-sidedock-vault-profile">
      <button class="vault-switch workspace-drawer-vault-switcher" onClick={() => setOverlay("vaults")} title={t("vault-switcher-title")} aria-haspopup="dialog"
        onContextMenu={(e) => openMenu(e, [
          { label: t("vault-switcher-title"), icon: <VaultIcon />, run: () => setOverlay("vaults") },
          ...workspaceItems(),
          { label: t("vault-close"), icon: <LogOut class="flip-rtl" />, sep: true, run: () => void closeVault() },
        ])}>
        <VaultIcon aria-hidden="true" />
        <span dir="auto">{vault()?.meta.name ?? t("status-no-vault")}</span>
      </button>
      <Show when={moduleIsOn("ambient-effects")}><button
        class="icon-btn sm amb-toggle"
        aria-expanded={ambOpen()}
        aria-haspopup="dialog"
        title={t("footer-ambient")}
        aria-label={t("footer-ambient")}
        onClick={() => setAmbOpen(!ambOpen())}
      >
        <CloudSun />
      </button></Show>
      <button class="icon-btn sm" title={t("footer-settings")} aria-label={t("footer-settings")} aria-haspopup="dialog" onClick={() => openSettings("home")}>
        <Dynamic component={themedIcon("settings", Settings)} />
      </button>
    </div>
  );
}
