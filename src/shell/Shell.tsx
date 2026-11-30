import { For, type JSX } from "solid-js";
import { format, locale, t } from "../i18n";
import { LANGUAGES, type LanguageCode } from "../i18n/languages";
import { settings, updateSettings } from "../state/settings";
import { enabledModules } from "../state/modules";
import { activeNoteId, createWorkspaceNote, setActiveNoteId, workspaceNotes } from "../state/workspace";
import { activeModel } from "../features/models/modelStore";
import { agentPermissions } from "../features/agent/agentStore";
import { announce, LiveAnnouncer } from "../a11y/announcer";
import type { StudioView } from "../state/types";
import { PRIMARY_VIEWS, Ribbon, SETTINGS_VIEW } from "./Ribbon";
import { Icon } from "./icons";

export function Shell(props: {
  activeView: StudioView;
  onSelectView: (view: StudioView) => void;
  children: JSX.Element;
}) {
  const moduleCount = () =>
    enabledModules(settings.experienceLevel, settings.moduleOverrides).size;

  const allNavItems = [...PRIMARY_VIEWS, SETTINGS_VIEW];

  const switchLanguage = (code: LanguageCode) => {
    updateSettings((c) => { c.language = code; });
    const name = LANGUAGES.find((l) => l.code === code)?.name ?? code;
    announce(format(code, "announce-language-changed", { language: name }));
  };

  const handleNewNote = () => {
    const isFa = locale() === "fa";
    const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, "");
    createWorkspaceNote(
      isFa ? "یادداشت جدید" : "Untitled Note",
      `notes/note-${stamp}.md`,
      isFa ? "# یادداشت جدید\n\nاین یادداشت به‌صورت محلی ذخیره می‌شود." : "# Untitled Note\n\nStored locally on your device.",
    );
    props.onSelectView("workspace");
  };

  const activeFontSummary = () => {
    if (locale() === "fa" && settings.persianFont) return settings.persianFont;
    if (settings.uiFont) return settings.uiFont;
    return t("shell-context-system-font");
  };

  return (
    <>
      <a class="skip-link" href="#workspace">{t("shell-skip-to-content")}</a>
      <div class="ambient" aria-hidden="true"><span /><span /><span /></div>
      <div class="app">
        <Ribbon activeView={props.activeView} onSelectView={props.onSelectView} />

        <aside class="sidebar left glass" aria-label={t("shell-left-sidebar-label")}>
          <div class="sidebar-section">
            <h2 class="sidebar-heading">{t("shell-quick-lang")}</h2>
            <div class="lang-switch" role="group" aria-label={t("field-language")}>
              <For each={LANGUAGES}>
                {(lang) => (
                  <button
                    type="button"
                    lang={lang.code}
                    dir={lang.dir}
                    aria-pressed={(settings.language ?? locale()) === lang.code}
                    onClick={() => switchLanguage(lang.code)}
                  >
                    {lang.name}
                  </button>
                )}
              </For>
            </div>
          </div>

          <hr class="sidebar-divider" />

          <div class="sidebar-section">
            <h2 class="sidebar-heading">{t("shell-nav-heading")}</h2>
            <div class="nav-list">
              <For each={allNavItems}>
                {(item) => (
                  <button
                    type="button"
                    class="nav-item"
                    aria-current={props.activeView === item.id ? "page" : undefined}
                    onClick={() => props.onSelectView(item.id)}
                  >
                    <Icon name={item.icon} />
                    <span>{t(item.label)}</span>
                  </button>
                )}
              </For>
            </div>
          </div>

          <hr class="sidebar-divider" />

          <div class="sidebar-section">
            <div class="sidebar-heading">
              <span>{t("shell-notes-heading")}</span>
              <button type="button" class="btn btn-sm" onClick={handleNewNote}>
                {t("shell-new-note")}
              </button>
            </div>
            <div class="note-list">
              <For each={workspaceNotes()}>
                {(note) => (
                  <button
                    type="button"
                    class="note-item"
                    aria-current={props.activeView === "workspace" && activeNoteId() === note.id ? "true" : undefined}
                    onClick={() => {
                      setActiveNoteId(note.id);
                      props.onSelectView("workspace");
                    }}
                  >
                    <span class="note-item-title" dir="auto">{note.title}</span>
                    <span class="note-item-path mono-ltr">{note.path}</span>
                  </button>
                )}
              </For>
            </div>
          </div>
        </aside>

        <main id="workspace" class="workspace glass" tabindex="-1" aria-label={t("shell-workspace-label")}>
          {props.children}
        </main>

        <aside class="sidebar right glass" aria-label={t("shell-right-sidebar-label")}>
          <div class="sidebar-section">
            <h2 class="sidebar-heading">{t("shell-context-heading")}</h2>
            <dl class="context-kv">
              <div>
                <dt>{t("shell-context-active-model")}</dt>
                <dd>{activeModel()?.name ?? t("shell-context-no-model")}</dd>
              </div>
              <div>
                <dt>{t("shell-context-active-font")}</dt>
                <dd>{activeFontSummary()}</dd>
              </div>
              <div>
                <dt>{t("shell-context-agent")}</dt>
                <dd>{agentPermissions().enabled ? t("shell-context-agent-on") : t("shell-context-agent-off")}</dd>
              </div>
            </dl>
          </div>

          <hr class="sidebar-divider" />

          <div class="sidebar-section">
            <p class="item-row-desc">{t("shell-context-storage")}</p>
            <p class="item-row-desc">{t("shell-context-telemetry")}</p>
          </div>
        </aside>

        <footer class="statusbar glass" aria-label={t("shell-status-bar-label")}>
          <span>{t("status-no-vault")}</span>
          <span class="meta-sep" aria-hidden="true">·</span>
          <span>{t("status-offline-ready")}</span>
          <span class="end">{t("status-modules-enabled", { count: moduleCount() })}</span>
        </footer>

        <nav class="mobile-nav glass" aria-label={t("shell-ribbon-label")}>
          <For each={allNavItems}>
            {(item) => (
              <button
                type="button"
                class="icon-btn"
                aria-label={t(item.label)}
                aria-pressed={props.activeView === item.id}
                onClick={() => props.onSelectView(item.id)}
              >
                <Icon name={item.icon} />
              </button>
            )}
          </For>
        </nav>
      </div>
      <LiveAnnouncer />
    </>
  );
}
