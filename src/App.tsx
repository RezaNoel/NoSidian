// Root: boots into the first-launch wizard or straight into the last vault.
import { isWeb } from "./web/env";
import { petEvent, petWelcome, startPetTalk } from "./state/petTalk";
import { installBackNav } from "./state/backNav";
import { HoverPreview } from "./components/HoverPreview";
import { For, Match, Show, Switch, createEffect, createMemo, createSignal, on, onCleanup, onMount } from "solid-js";
import { t } from "./i18n";
import { LiveAnnouncer } from "./a11y/announcer";
import { settings } from "./state/settings";
import { restoreVault } from "./state/session";
import { isMobile, overlay, setOverlay, setZenPage, toasts, zenPage } from "./state/ui";
import { APP_LINK, openAppLink } from "./state/appLinks";
import { Suspense, lazy } from "solid-js";
import { importOpen, pluginSettingsOf, pluginStore, terminalOpen } from "./state/dialogs";
import { choices } from "./state/videoStudy";
import { loadLocale } from "./i18n";
// Windows that most sessions never open: their code loads with the first use.
const VideoStudy = lazy(() => import("./components/VideoStudy").then((m) => ({ default: m.VideoStudy })));
const ImportDialog = lazy(() => import("./components/ImportDialog"));
const CommunityDialogs = lazy(() => import("./components/PluginSettings").then((m) => ({ default: m.CommunityDialogs })));
const Onboarding = lazy(() => import("./components/Onboarding").then((m) => ({ default: m.Onboarding })));
const TerminalDrawer = lazy(() => import("./components/terminal/Terminal").then((m) => ({ default: m.TerminalDrawer })));
// Settings can also be searched by their English names.
const SettingsWindow = lazy(() => Promise.all([import("./components/settings/SettingsWindow"), loadLocale("en").catch(() => undefined)]).then(([m]) => ({ default: m.SettingsWindow })));
import { PrintDialog } from "./components/PrintDialog";
import { ObsidianDialog } from "./components/ObsidianDialog";
import { TrashDialog } from "./components/TrashDialog";
const ZenStudioPage = lazy(() => import("./components/focus/ZenStudio"));
import { vault } from "./state/vault";
import { BannerSettings } from "./components/Banner";
import { installTextZoom } from "./components/editorKit";
import { ContextMenu, installContextMenuGuard, installSelectEnhancer } from "./components/ContextMenu";
import { installUiSounds } from "./state/uiSound";
import { installActivityTracking } from "./state/activity";
import { installReminders } from "./state/reminders";
import { XmasDecor } from "./components/Christmas";
import { AcademiaDecor } from "./components/Academia";
import { UpdateBanner } from "./components/UpdateBanner";
import { checkForUpdate } from "./state/updater";
import { installNativeMedia } from "./state/nativeMedia";
import { installHomeWidgets } from "./state/homeWidgets";
import "./state/mediaSync";
import { Dialogs } from "./components/Dialogs";
import { TemplateDialog } from "./components/TemplateDialog";
import { PropIconDialog } from "./components/Properties";
import { installTemplates } from "./state/templates";
import { Modal } from "./components/Modal";
import { VaultPicker } from "./components/VaultPicker";
import { Workspace } from "./components/Workspace";
import { TitleBar, hasTitleBar } from "./components/TitleBar";
import { CommandPalette, QuickSwitcher } from "./components/Palette";
import { promptNewFolder, promptNewNote } from "./components/FileTree";
import { bindPrompts, installHotkeys } from "./state/commands";
import { installHistoryButtons } from "./state/history";
import { installOpenWays } from "./state/openWay";
import { tabTitle } from "./state/views";
import { popPath } from "./state/windows";
import { profile } from "./state/workspace";
import { applyPrefsToDocument, pref } from "./state/prefs";
import { setCalendarMode } from "./lib/dates";
import { SelectionCards } from "./components/flashcards/SelectionCard";
const WhatsNew = lazy(() => import("./components/WhatsNew").then((m) => ({ default: m.WhatsNew })));
import { markWhatsNewSeen, showWhatsNewIfDue, whatsNewOpen } from "./state/whatsNew";
const TutorialWelcome = lazy(() => import("./components/settings/learn").then((m) => ({ default: m.TutorialWelcome })));
import { enabledModules } from "./state/modules";
import { Lightbox, SlidesOverlay } from "./components/Overlays";
import { ZenOverlay } from "./components/focus/ZenOverlay";
import { AmbientOverlay } from "./components/focus/AmbientOverlay";
import { AmbiencePopover, MusicDock, MusicOverlay } from "./components/focus/Ambience";
import { PetBubble, PetCompanion, PetStudio, openPetStudio } from "./components/pet/PetCard";
import { welcome } from "./state/personal";
import { toast } from "./state/ui";
import { openWebLink } from "./state/webViewer";
import { installWorkspaces } from "./state/workspaces";
import { WorkspacesDialog } from "./components/Workspaces";
import { ComposerDialog, installComposerMenu } from "./components/Composer";
import { QuickNoteDialog } from "./components/QuickNote";
import { RecorderBar } from "./components/RecorderBar";
import { announce } from "./a11y/announcer";
import { applyCustomCss, scanSnippets, dev, mcp, runStartupPlugins, syncMcp } from "./state/devtools";

bindPrompts((folder) => promptNewNote(folder), () => promptNewFolder());

type Phase = "loading" | "onboarding" | "pick-vault" | "workspace";

export function App() {
  const [phase, setPhase] = createSignal<Phase>("loading");

  createEffect(() => applyPrefsToDocument());
  createEffect(() => setCalendarMode(pref("calendarMode")));
  onCleanup(installHotkeys());
  installTemplates();
  installWorkspaces();
  installComposerMenu();
  onCleanup(installHistoryButtons());
  onCleanup(installOpenWays());
  if (popPath) createEffect(() => { document.title = tabTitle(profile.activeTab ?? popPath!); });
  installContextMenuGuard();
  installTextZoom();
  installSelectEnhancer();
  installUiSounds();
  installActivityTracking();
  if (!popPath) installReminders();
  // Any other web, mail or phone link opens outside the app (the app window never navigates away).
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented) return;
    const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    const href = a?.getAttribute("href") ?? "";
    if (APP_LINK.test(href)) { e.preventDefault(); openAppLink(href); return; }
    if (!/^(https?|mailto|tel|sms|geo):/i.test(href)) return;
    e.preventDefault();
    void openWebLink(href);
  });
  if (isMobile()) installBackNav();
  installNativeMedia();

  const mods = createMemo(() => enabledModules(settings.experienceLevel, settings.moduleOverrides));
  const inWorkspace = () => phase() === "workspace" && !!vault();
  if (!popPath) installHomeWidgets(inWorkspace);
  // Opened by the share menu or an icon shortcut of the installed web app.
  createEffect(on(inWorkspace, (ok) => { if (ok && !popPath && location.search) void import("./state/quickNote").then((m) => m.takeShareAddress()); }));
  const onPet = () => openPetStudio();
  window.addEventListener("nosidian:pet", onPet);
  onCleanup(() => window.removeEventListener("nosidian:pet", onPet));
  createEffect(() => { if (dev.ready()) applyCustomCss(); });
  // Snippet folder: list its CSS/JS files for each vault and apply the ones that are on.
  createEffect(on(() => [inWorkspace() && dev.ready(), vault()?.meta.name, dev.state.snippetFolder] as const, ([ok]) => { if (ok) void scanSnippets(); }));
  // Start sound and greeting once the app has opened (onboarding done).
  // Wait for the workspace so the companion is there to say it.
  createEffect(() => { if (!popPath && inWorkspace() && settings.onboarding.completed) void welcome(toast, announce, petWelcome); });
  if (!popPath) startPetTalk();
  // Google Calendar: sync as soon as the workspace is open.
  createEffect(() => { if (!popPath && inWorkspace()) void import("./state/google").then((g) => g.startGoogleSync()); });
  // Vault sync between devices (off until chosen in Settings › Sync).
  createEffect(() => { if (!popPath && inWorkspace()) void import("./state/sync").then((m) => m.startVaultSync()); });
  createEffect(() => { if (!popPath && inWorkspace()) void import("./state/outside").then((m) => m.startOutside()); });
  createEffect(() => { if (!popPath && inWorkspace() && pref("commandLine")) void import("./state/cli").then((m) => m.startCli()).catch(() => undefined); });
  createEffect(() => { if (inWorkspace() && pref("obsidianTheme")) void import("./state/obsidianThemes").then((m) => m.startThemes()); });
  // Obsidian plugins that are on in this vault.
  createEffect(on(() => (inWorkspace() ? vault()?.root : ""), (root) => { if (root) void import("./state/communityPlugins").then((m) => m.startPlugins()); }));
  createEffect(() => { if (inWorkspace()) void import("./state/watch").then((m) => m.startVaultWatch()); });
  // The companion notices a new theme (not the one the app opened with).
  createEffect(on(() => settings.appearance.theme, () => petEvent("theme"), { defer: true }));
  let pluginsStarted = false;
  createEffect(() => {
    if (!inWorkspace() || !dev.ready() || pluginsStarted) return;
    pluginsStarted = true;
    runStartupPlugins();
  });
  createEffect(() => {
    if (popPath || !mcp.ready()) return;
    void [mcp.state.enabled, mcp.state.mode, mcp.state.port, mcp.state.token];
    void syncMcp();
  });

  // The tutorial popup: once, a moment after the first vault opens (new installs and upgrades).
  const [tutorial, setTutorial] = createSignal(false);
  createEffect(() => {
    if (popPath || !inWorkspace() || pref("tutorialSeen") || tutorial()) return;
    const id = setTimeout(() => { if (!pref("tutorialSeen") && overlay() === "none") setTutorial(true); }, 2500);
    onCleanup(() => clearTimeout(id));
  });

  // "What's new": once after an update, when nothing else is open (the tutorial goes first).
  createEffect(() => {
    if (popPath || !inWorkspace() || !pref("tutorialSeen") || tutorial() || whatsNewOpen()) return;
    const id = setTimeout(() => { if (overlay() === "none") showWhatsNewIfDue(); }, 1500);
    onCleanup(() => clearTimeout(id));
  });

  const onClosed = () => { setOverlay("none"); setPhase("pick-vault"); };
  window.addEventListener("nosidian:vault-closed", onClosed);
  onCleanup(() => window.removeEventListener("nosidian:vault-closed", onClosed));

  onMount(async () => {
    if (!popPath) void checkForUpdate();
    if (!settings.onboarding.completed) return setPhase("onboarding");
    setPhase((await restoreVault()) ? "workspace" : "pick-vault");
  });

  return (
    <>
      <a class="skip-link" href="#main">{t("shell-skip-to-content")}</a>
      <div class="backdrop" aria-hidden="true"><span /><span /><span /></div>
      <Show when={!settings.appearance.lowPowerMode}><XmasDecor /></Show>
      <AcademiaDecor />
      <UpdateBanner />
      <Show when={hasTitleBar()}><TitleBar /></Show>
      <Switch>
        <Match when={phase() === "onboarding"}><Onboarding onFinish={() => { markWhatsNewSeen(); setPhase("workspace"); }} /></Match>
        <Match when={phase() === "pick-vault"}>
          <main class="onboarding" id="main">
            <div class="onboarding-card glass-modal">
              <h1>{t("vault-welcome-title")}</h1>
              <p class="ob-hint">{t(isWeb() ? "web-vault-subtitle" : "vault-welcome-subtitle")}</p>
              <VaultPicker onDone={() => setPhase("workspace")} showRecent />
            </div>
          </main>
        </Match>
        <Match when={phase() === "workspace" && vault()}><Workspace /></Match>
      </Switch>
      <Show when={overlay() === "settings"}><SettingsWindow /></Show>
      <Show when={phase() === "workspace" && vault()}>
        <Show when={choices().length}><VideoStudy /></Show><HoverPreview />
        <Show when={overlay() === "switcher"}><QuickSwitcher /></Show>
        <Show when={overlay() === "palette"}><CommandPalette /></Show>
      </Show>
      <Show when={overlay() === "vaults"}>
        <Modal title={t("vault-switcher-title")} onClose={() => setOverlay("none")} class="modal-lg">
          <VaultPicker onDone={() => { setOverlay("none"); setPhase("workspace"); }} showRecent />
        </Modal>
      </Show>
      <Show when={tutorial() && inWorkspace()}><Suspense><TutorialWelcome onClose={() => setTutorial(false)} /></Suspense></Show>
      <Show when={whatsNewOpen()}><Suspense><WhatsNew /></Suspense></Show>
      <Show when={overlay() === "banner"}><BannerSettings onClose={() => setOverlay("none")} /></Show>
      <Show when={inWorkspace()}>
        <Show when={!popPath && mods().has("ambient-effects")}><AmbientOverlay /></Show>
        <Show when={zenPage()}>
          <section class="zen-page" aria-label={t("view-zen")} onKeyDown={(e) => { if (e.key === "Escape" && !e.defaultPrevented) setZenPage(false); }}>
            <Suspense><ZenStudioPage onClose={() => setZenPage(false)} /></Suspense>
          </section>
        </Show>
        <AmbiencePopover />
        <MusicDock />
        <MusicOverlay />
        <ZenOverlay />
        <SlidesOverlay />
        <WorkspacesDialog />
        <QuickNoteDialog />
        <ComposerDialog />
        <RecorderBar />
        <Show when={mods().has("flashcards")}><SelectionCards /></Show>
        <Show when={mods().has("integrated-terminal") && terminalOpen()}><TerminalDrawer /></Show>
        <Show when={!popPath && mods().has("companion-pet") && settings.petEnabled}>
          <Show when={!settings.appearance.lowPowerMode}>
            <PetCompanion />
            <PetBubble />
          </Show>
          <PetStudio />
        </Show>
      </Show>
      <Lightbox />
      <TrashDialog />
      <PrintDialog />
      <Show when={pluginStore() || pluginSettingsOf()}><CommunityDialogs /></Show>
      <Show when={!popPath}><ObsidianDialog /><Show when={importOpen()}><ImportDialog /></Show></Show>
      <Dialogs />
      <TemplateDialog />
      <PropIconDialog />
      <ContextMenu />
      <div class="toasts" aria-hidden="true">
        <For each={toasts()}>{(x) => <div class="toast glass-modal notice" classList={{ error: x.error }}>{x.text}</div>}</For>
      </div>
      <LiveAnnouncer />
    </>
  );
}
