import { For, Show, createSignal } from "solid-js";
import { t } from "../../i18n";
import { announce } from "../../a11y/announcer";
import { inTauri } from "../../state/backend";
import { settings, updateSettings } from "../../state/settings";
import {
  buildManagedFontTargetPath,
  createSampleValidTtfBytes,
  validateFontUpload,
  type FontScope,
} from "./fontValidation";
import { installManagedFont, installedFonts, removeManagedFont } from "./fontStore";

interface PendingMacConfirm {
  fileName: string;
  familyName: string;
  bytes: Uint8Array;
  targetPath: string;
  sha256: string;
}

export function FontManagerView() {
  const [selectedFile, setSelectedFile] = createSignal<{ name: string; bytes: Uint8Array } | null>(null);
  const [familyName, setFamilyName] = createSignal("");
  const [scope, setScope] = createSignal<FontScope>("app");
  const [error, setError] = createSignal<string | null>(null);
  const [status, setStatus] = createSignal<string | null>(null);
  const [pendingMac, setPendingMac] = createSignal<PendingMacConfirm | null>(null);

  const handleFileChange = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    setSelectedFile({ name: file.name, bytes: new Uint8Array(buf) });
    if (!familyName().trim()) {
      setFamilyName(file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
    }
    setError(null);
    setStatus(null);
  };

  const loadSampleFont = () => {
    setSelectedFile({ name: "Vazirmatn-LocalSample.ttf", bytes: createSampleValidTtfBytes() });
    setFamilyName("Vazirmatn Local Sample");
    setError(null);
    setStatus(null);
  };

  const handleInstallSubmit = async (e: Event) => {
    e.preventDefault();
    setError(null);
    setStatus(null);

    const file = selectedFile();
    if (!file) {
      setError(t("error-invalid-font"));
      return;
    }

    if (scope() === "macos-user") {
      // Pre-validate format & size before showing macOS permission confirmation modal.
      const precheck = await validateFontUpload({
        fileName: file.name,
        familyName: familyName(),
        bytes: file.bytes,
        scope: "macos-user",
        explicitConfirmation: true,
      });
      if (!precheck.ok) {
        setError(precheck.reason);
        return;
      }
      setPendingMac({
        fileName: file.name,
        familyName: precheck.familyName,
        bytes: file.bytes,
        sha256: precheck.sha256,
        targetPath: buildManagedFontTargetPath(precheck.familyName, precheck.sha256, precheck.format, "macos-user"),
      });
      return;
    }

    const res = await installManagedFont({
      fileName: file.name,
      familyName: familyName(),
      bytes: file.bytes,
      scope: "app",
      explicitConfirmation: false,
    });
    if (!res.ok) {
      setError(res.reason);
      return;
    }
    setStatus(t("fonts-status-installed"));
    announce(t("fonts-status-installed"));
    setSelectedFile(null);
    setFamilyName("");
  };

  const confirmMacInstall = async () => {
    const pending = pendingMac();
    if (!pending) return;
    const res = await installManagedFont({
      fileName: pending.fileName,
      familyName: pending.familyName,
      bytes: pending.bytes,
      scope: "macos-user",
      explicitConfirmation: true,
    });
    setPendingMac(null);
    if (!res.ok) {
      setError(res.reason);
      return;
    }
    setStatus(t("fonts-status-installed"));
    announce(t("fonts-status-installed"));
    setSelectedFile(null);
    setFamilyName("");
  };

  const handleRemove = async (id: string, fontScope: FontScope) => {
    const ok = await removeManagedFont(id, fontScope);
    if (ok) {
      setStatus(t("fonts-status-removed"));
      announce(t("fonts-status-removed"));
    }
  };

  const formatKb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`;

  return (
    <div class="view-stack">
      <header class="view-header">
        <h1>{t("fonts-title")}</h1>
        <p>{t("fonts-subtitle")}</p>
      </header>

      <Show when={!inTauri()}>
        <div class="notice">{t("fonts-macos-preview-note")}</div>
      </Show>

      <form class="glass view-section" onSubmit={handleInstallSubmit}>
        <h2>{t("fonts-upload-heading")}</h2>

        <div class="fields">
          <div class="field">
            <label for="font-file-input">{t("fonts-file-label")}</label>
            <input
              id="font-file-input"
              type="file"
              accept=".ttf,.otf,.woff,.woff2"
              onChange={handleFileChange}
            />
            <Show when={selectedFile()}>
              {(f) => (
                <span class="hint mono-ltr">
                  {f().name} ({formatKb(f().bytes.byteLength)})
                </span>
              )}
            </Show>
          </div>

          <div class="field">
            <label for="font-family-input">{t("fonts-family-label")}</label>
            <input
              id="font-family-input"
              type="text"
              placeholder={t("fonts-family-placeholder")}
              value={familyName()}
              onInput={(e) => setFamilyName(e.currentTarget.value)}
            />
          </div>
        </div>

        <div class="field">
          <fieldset>
            <legend>{t("fonts-scope-label")}</legend>
            <div class="fields">
              <label class="toggle">
                <input
                  type="radio"
                  name="font-scope"
                  value="app"
                  checked={scope() === "app"}
                  onChange={() => setScope("app")}
                />
                <span>
                  <strong>{t("fonts-scope-app")}</strong>
                  <br />
                  <span class="hint">{t("fonts-scope-app-desc")}</span>
                </span>
              </label>

              <label class="toggle">
                <input
                  type="radio"
                  name="font-scope"
                  value="macos-user"
                  checked={scope() === "macos-user"}
                  onChange={() => setScope("macos-user")}
                />
                <span>
                  <strong>{t("fonts-scope-macos")}</strong>
                  <br />
                  <span class="hint">{t("fonts-scope-macos-desc")}</span>
                </span>
              </label>
            </div>
          </fieldset>
        </div>

        <Show when={error()}>
          {(msg) => <div class="notice notice-danger" role="alert">{msg()}</div>}
        </Show>
        <Show when={status()}>
          {(msg) => <div class="notice notice-ok" role="status">{msg()}</div>}
        </Show>

        <div class="btn-row">
          <button type="submit" class="btn btn-primary">{t("fonts-install-btn")}</button>
          <button type="button" class="btn" onClick={loadSampleFont}>{t("fonts-sample-btn")}</button>
        </div>
      </form>

      <section class="glass view-section" aria-labelledby="fonts-active-h">
        <h2 id="fonts-active-h">{t("fonts-active-heading")}</h2>
        <div class="fields">
          <div class="field">
            <label for="active-ui-font">{t("fonts-active-ui")}</label>
            <select
              id="active-ui-font"
              value={settings.uiFont ?? ""}
              onChange={(e) => updateSettings((c) => { c.uiFont = e.currentTarget.value || null; })}
            >
              <option value="">{t("shell-context-system-font")}</option>
              <For each={installedFonts()}>
                {(f) => <option value={f.familyName}>{f.familyName}</option>}
              </For>
            </select>
          </div>
          <div class="field">
            <label for="active-fa-font">{t("fonts-active-persian")}</label>
            <select
              id="active-fa-font"
              value={settings.persianFont ?? ""}
              onChange={(e) => updateSettings((c) => { c.persianFont = e.currentTarget.value || null; })}
            >
              <option value="">{t("shell-context-system-font")}</option>
              <For each={installedFonts()}>
                {(f) => <option value={f.familyName}>{f.familyName}</option>}
              </For>
            </select>
          </div>
        </div>

        <h3>{t("fonts-specimen-heading")}</h3>
        <div class="specimen-box">
          <p class="specimen-en" style={{ "font-family": "var(--font-ui)" }}>
            {t("fonts-specimen-en")}
          </p>
          <p class="specimen-fa" lang="fa" style={{ "font-family": "var(--font-fa)" }}>
            {t("fonts-specimen-fa")}
          </p>
        </div>
      </section>

      <section class="glass view-section" aria-labelledby="fonts-installed-h">
        <h2 id="fonts-installed-h">{t("fonts-installed-heading")}</h2>
        <Show
          when={installedFonts().length > 0}
          fallback={<p class="item-row-desc">{t("fonts-installed-empty")}</p>}
        >
          <div class="item-list">
            <For each={installedFonts()}>
              {(font) => (
                <div class="item-row">
                  <div class="item-row-main">
                    <div class="item-row-title">{font.familyName}</div>
                    <div class="meta-line">
                      <span>{font.scope === "macos-user" ? t("fonts-scope-macos") : t("fonts-scope-app")}</span>
                      <span class="meta-sep" aria-hidden="true">·</span>
                      <span class="mono-ltr">{font.format.toUpperCase()}</span>
                      <span class="meta-sep" aria-hidden="true">·</span>
                      <span class="tabular">{formatKb(font.sizeBytes)}</span>
                    </div>
                    <div class="meta-line">
                      <span class="mono-ltr">{font.targetPath}</span>
                      <span class="meta-sep" aria-hidden="true">·</span>
                      <span class="mono-ltr">SHA-256: {font.sha256.slice(0, 16)}…</span>
                    </div>
                  </div>
                  <div class="btn-row">
                    <button
                      type="button"
                      class="btn btn-sm"
                      onClick={() => updateSettings((c) => { c.uiFont = font.familyName; })}
                    >
                      {t("fonts-apply-ui")}
                    </button>
                    <button
                      type="button"
                      class="btn btn-sm"
                      onClick={() => updateSettings((c) => { c.persianFont = font.familyName; })}
                    >
                      {t("fonts-apply-fa")}
                    </button>
                    <button
                      type="button"
                      class="btn btn-sm btn-danger"
                      aria-label={`${t("fonts-remove")} ${font.familyName}`}
                      onClick={() => void handleRemove(font.id, font.scope)}
                    >
                      {t("fonts-remove")}
                    </button>
                  </div>
                </div>
              )}
            </For>
          </div>
        </Show>
      </section>

      <Show when={pendingMac()}>
        {(pending) => (
          <div class="modal-backdrop" role="presentation">
            <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="mac-font-confirm-title">
              <h2 id="mac-font-confirm-title">{t("fonts-confirm-title")}</h2>
              <p>{t("fonts-confirm-body")}</p>
              <dl class="context-kv">
                <div>
                  <dt>{t("fonts-family-label")}</dt>
                  <dd>{pending().familyName}</dd>
                </div>
                <div>
                  <dt>{t("fonts-confirm-target")}</dt>
                  <dd class="mono-ltr">{pending().targetPath}</dd>
                </div>
                <div>
                  <dt>SHA-256</dt>
                  <dd class="mono-ltr">{pending().sha256}</dd>
                </div>
              </dl>
              <div class="btn-row">
                <button type="button" class="btn btn-primary" onClick={() => void confirmMacInstall()}>
                  {t("fonts-confirm-accept")}
                </button>
                <button type="button" class="btn" onClick={() => setPendingMac(null)}>
                  {t("fonts-confirm-cancel")}
                </button>
              </div>
            </div>
          </div>
        )}
      </Show>
    </div>
  );
}
