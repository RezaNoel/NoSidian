import { For, Show, createSignal } from "solid-js";
import { locale, t } from "../../i18n";
import { announce } from "../../a11y/announcer";
import { validateLoopbackRuntimeUrl } from "../../state/security";
import { settings, updateSettings } from "../../state/settings";
import { workspaceNotes } from "../../state/workspace";
import type { CatalogModel } from "./catalog";
import { createSampleGgufBytes, runLocalChatTurn } from "./modelManager";
import {
  activeDownload,
  activeModel,
  activeModelId,
  appendChatMessage,
  cancelModelDownload,
  clearLocalChat,
  importLocalGgufModel,
  installedModels,
  localChatHistory,
  modelCatalog,
  removeInstalledModel,
  selectActiveModel,
  startCatalogDownload,
} from "./modelStore";

type ModelsTab = "catalog" | "chat" | "runtime";

export function ModelsChatView() {
  const [tab, setTab] = createSignal<ModelsTab>("catalog");
  const [confirmModel, setConfirmModel] = createSignal<CatalogModel | null>(null);
  const [consentChecked, setConsentChecked] = createSignal(false);
  const [feedback, setFeedback] = createSignal<{ kind: "ok" | "error"; text: string } | null>(null);

  const [runtimeInput, setRuntimeInput] = createSignal(settings.localRuntimeUrl);
  const [importExpectedHash, setImportExpectedHash] = createSignal("");
  const [chatInput, setChatInput] = createSignal("");
  const [generating, setGenerating] = createSignal(false);
  let chatController: AbortController | null = null;

  const openDownloadConfirm = (m: CatalogModel) => {
    setConsentChecked(false);
    setConfirmModel(m);
    setFeedback(null);
  };

  const confirmAndDownload = async () => {
    const model = confirmModel();
    if (!model) return;
    setConfirmModel(null);
    const res = await startCatalogDownload(model, consentChecked());
    if (!res.ok) {
      setFeedback({ kind: "error", text: res.reason });
    } else {
      setFeedback({
        kind: "ok",
        text: `${model.name} downloaded, SHA-256 verified, and ready for on-device chat.`,
      });
      announce(`${model.name} installed`);
    }
  };

  const handleImportFile = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const res = await importLocalGgufModel(file.name, new Uint8Array(buf), importExpectedHash());
    if (!res.ok) {
      setFeedback({ kind: "error", text: res.reason });
    } else {
      setFeedback({ kind: "ok", text: `Registered local GGUF "${res.model.name}" (${res.model.sha256.slice(0, 12)}…).` });
    }
  };

  const handleImportSampleGguf = async () => {
    const sample = createSampleGgufBytes("gemma-3-1b-offline-import");
    const res = await importLocalGgufModel("gemma-3-1b-local.gguf", sample);
    if (res.ok) {
      setFeedback({ kind: "ok", text: `Registered offline GGUF "${res.model.name}".` });
    }
  };

  const saveRuntimeUrl = (e: Event) => {
    e.preventDefault();
    const check = validateLoopbackRuntimeUrl(runtimeInput());
    if (!check.ok) {
      setFeedback({ kind: "error", text: check.reason });
      return;
    }
    updateSettings((c) => { c.localRuntimeUrl = check.url; });
    setRuntimeInput(check.url);
    setFeedback({ kind: "ok", text: `${t("models-runtime-mode-loopback")}: ${check.url}` });
  };

  const sendChat = async (e: Event) => {
    e.preventDefault();
    const model = activeModel();
    const text = chatInput().trim();
    if (!model || !text || generating()) return;

    setChatInput("");
    appendChatMessage({
      id: `msg-${Date.now()}-u`,
      role: "user",
      content: text,
      modelName: model.name,
      runtimeMode: "local-workspace-fallback",
      createdAt: Date.now(),
    });

    const ctrl = new AbortController();
    chatController = ctrl;
    setGenerating(true);
    try {
      const out = await runLocalChatTurn({
        prompt: text,
        model,
        runtimeUrl: settings.localRuntimeUrl,
        notes: workspaceNotes(),
        lang: locale(),
        signal: ctrl.signal,
      });
      appendChatMessage({
        id: `msg-${Date.now()}-a`,
        role: "assistant",
        content: out.reply,
        modelName: model.name,
        runtimeMode: out.runtimeMode,
        createdAt: Date.now(),
      });
    } catch {
      /* user stopped generation */
    } finally {
      setGenerating(false);
      chatController = null;
    }
  };

  const stopChat = () => {
    if (chatController) {
      chatController.abort();
      chatController = null;
    }
    setGenerating(false);
  };

  const formatSize = (mb: number) => (mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb} MB`);

  return (
    <div class="view-stack">
      <header class="view-header">
        <h1>{t("models-title")}</h1>
        <p>{t("models-subtitle")}</p>
      </header>

      <div class="notice notice-ok">{t("models-privacy-banner")}</div>

      <div class="tab-bar" role="tablist" aria-label={t("models-title")}>
        <button
          type="button"
          role="tab"
          aria-selected={tab() === "catalog"}
          onClick={() => setTab("catalog")}
        >
          {t("models-tab-catalog")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab() === "chat"}
          onClick={() => setTab("chat")}
        >
          {t("models-tab-chat")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab() === "runtime"}
          onClick={() => setTab("runtime")}
        >
          {t("models-tab-runtime")}
        </button>
      </div>

      <Show when={feedback()}>
        {(f) => (
          <div class={`notice ${f().kind === "error" ? "notice-danger" : "notice-ok"}`} role="status">
            {f().text}
          </div>
        )}
      </Show>

      <Show when={activeDownload()}>
        {(dl) => (
          <section class="glass view-section" aria-live="polite">
            <div class="btn-row" style={{ "justify-content": "space-between" }}>
              <strong>
                {dl().status === "verifying"
                  ? t("models-progress-verifying")
                  : t("models-progress-downloading", { percent: dl().percent })}
              </strong>
              <button type="button" class="btn btn-sm btn-danger" onClick={cancelModelDownload}>
                {t("models-cancel-download")}
              </button>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style={{ width: `${dl().percent}%` }} />
            </div>
          </section>
        )}
      </Show>

      <Show when={tab() === "catalog"}>
        <section class="glass view-section" aria-labelledby="catalog-h">
          <h2 id="catalog-h">{t("models-catalog-heading")}</h2>
          <div class="item-list">
            <For each={modelCatalog}>
              {(model) => {
                const isInstalled = () => installedModels().some((m) => m.id === model.id);
                const isActive = () => activeModelId() === model.id;
                return (
                  <div class="item-row">
                    <div class="item-row-main">
                      <div class="item-row-title">{model.name}</div>
                      <div class="meta-line">
                        <span>{model.quantization}</span>
                        <span class="meta-sep" aria-hidden="true">·</span>
                        <span>{t("models-size")}: {formatSize(model.downloadSizeMb)}</span>
                        <span class="meta-sep" aria-hidden="true">·</span>
                        <span>{t("models-storage")}: {formatSize(model.requiredStorageMb)}</span>
                        <span class="meta-sep" aria-hidden="true">·</span>
                        <span>{t("models-ram")}: {model.recommendedRamGb} GB</span>
                      </div>
                      <div class="meta-line">
                        <span>{t("models-license")}: {model.licenseName}</span>
                        <span class="meta-sep" aria-hidden="true">·</span>
                        <span>{t("models-source")}: <span class="mono-ltr">{model.sourceHost}</span></span>
                        <span class="meta-sep" aria-hidden="true">·</span>
                        <span>{model.languages}</span>
                      </div>
                      <p class="item-row-desc">{model.licenseNotice}</p>
                    </div>

                    <div class="btn-row">
                      <Show
                        when={isInstalled()}
                        fallback={
                          <button
                            type="button"
                            class="btn btn-primary btn-sm"
                            disabled={!!activeDownload()}
                            aria-label={`${t("models-download")} ${model.name}`}
                            onClick={() => openDownloadConfirm(model)}
                          >
                            {t("models-download")}
                          </button>
                        }
                      >
                        <button
                          type="button"
                          class={`btn btn-sm ${isActive() ? "btn-primary" : ""}`}
                          aria-label={`${t("models-select")} ${model.name}`}
                          onClick={() => {
                            selectActiveModel(model.id);
                            setTab("chat");
                          }}
                        >
                          {isActive() ? t("models-selected") : t("models-select")}
                        </button>
                        <button
                          type="button"
                          class="btn btn-sm btn-danger"
                          aria-label={`${t("models-remove")} ${model.name}`}
                          onClick={() => removeInstalledModel(model.id)}
                        >
                          {t("models-remove")}
                        </button>
                      </Show>
                    </div>
                  </div>
                );
              }}
            </For>
          </div>
        </section>
      </Show>

      <Show when={tab() === "chat"}>
        <section class="glass view-section" aria-labelledby="chat-h">
          <div class="btn-row" style={{ "justify-content": "space-between" }}>
            <h2 id="chat-h">{t("models-tab-chat")}</h2>
            <div class="btn-row">
              <Show when={installedModels().length > 0}>
                <select
                  aria-label={t("shell-context-active-model")}
                  style={{ "inline-size": "auto" }}
                  value={activeModelId() ?? ""}
                  onChange={(e) => selectActiveModel(e.currentTarget.value || null)}
                >
                  <For each={installedModels()}>
                    {(m) => <option value={m.id}>{m.name}</option>}
                  </For>
                </select>
              </Show>
              <button type="button" class="btn btn-sm" onClick={clearLocalChat}>
                {t("models-chat-clear")}
              </button>
            </div>
          </div>

          <Show
            when={activeModel()}
            fallback={
              <div class="notice notice-warn">
                <p style={{ margin: "0 0 10px" }}>{t("models-chat-select-first")}</p>
                <button type="button" class="btn btn-primary btn-sm" onClick={() => setTab("catalog")}>
                  {t("models-tab-catalog")}
                </button>
              </div>
            }
          >
            <div class="chat-thread" aria-live="polite">
              <Show
                when={localChatHistory().length > 0}
                fallback={<p class="item-row-desc">{t("models-chat-empty")}</p>}
              >
                <For each={localChatHistory()}>
                  {(msg) => (
                    <div class={`chat-bubble ${msg.role}`} dir="auto">
                      <div class="meta-line">
                        <strong>{msg.role === "user" ? t("models-chat-user-label") : msg.modelName}</strong>
                        <span class="meta-sep" aria-hidden="true">·</span>
                        <span>
                          {msg.runtimeMode === "loopback-server"
                            ? t("models-runtime-mode-loopback")
                            : t("models-runtime-mode-fallback")}
                        </span>
                      </div>
                      <div>{msg.content}</div>
                    </div>
                  )}
                </For>
              </Show>
            </div>

            <form class="chat-composer" onSubmit={sendChat}>
              <input
                type="text"
                dir="auto"
                aria-label={t("models-chat-placeholder")}
                placeholder={t("models-chat-placeholder")}
                value={chatInput()}
                onInput={(e) => setChatInput(e.currentTarget.value)}
              />
              <Show
                when={generating()}
                fallback={
                  <button type="submit" class="btn btn-primary">
                    {t("models-chat-send")}
                  </button>
                }
              >
                <button type="button" class="btn btn-danger" onClick={stopChat}>
                  {t("models-chat-stop")}
                </button>
              </Show>
            </form>
          </Show>
        </section>
      </Show>

      <Show when={tab() === "runtime"}>
        <form class="glass view-section" onSubmit={saveRuntimeUrl}>
          <h2>{t("models-runtime-heading")}</h2>
          <p class="item-row-desc">{t("models-runtime-desc")}</p>
          <div class="field">
            <label for="loopback-runtime-url">{t("models-runtime-url")}</label>
            <input
              id="loopback-runtime-url"
              type="url"
              class="mono-ltr"
              value={runtimeInput()}
              onInput={(e) => setRuntimeInput(e.currentTarget.value)}
            />
          </div>
          <div class="btn-row">
            <button type="submit" class="btn btn-primary">{t("models-runtime-save")}</button>
          </div>
        </form>

        <section class="glass view-section" aria-labelledby="import-gguf-h">
          <h2 id="import-gguf-h">{t("models-import-heading")}</h2>
          <p class="item-row-desc">{t("models-import-desc")}</p>
          <div class="fields">
            <div class="field">
              <label for="gguf-file-input">{t("models-import-label")}</label>
              <input id="gguf-file-input" type="file" accept=".gguf" onChange={handleImportFile} />
            </div>
            <div class="field">
              <label for="gguf-sha-input">{t("models-checksum")} (optional)</label>
              <input
                id="gguf-sha-input"
                type="text"
                class="mono-ltr"
                placeholder="64-char hex SHA-256"
                value={importExpectedHash()}
                onInput={(e) => setImportExpectedHash(e.currentTarget.value)}
              />
            </div>
          </div>
          <div class="btn-row">
            <button type="button" class="btn" onClick={() => void handleImportSampleGguf()}>
              {t("models-import-btn")} (Sample GGUF)
            </button>
          </div>
        </section>
      </Show>

      <Show when={confirmModel()}>
        {(model) => (
          <div class="modal-backdrop" role="presentation">
            <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="model-dl-title">
              <h2 id="model-dl-title">{t("models-confirm-title")}</h2>
              <dl class="context-kv">
                <div>
                  <dt>{model().name}</dt>
                  <dd>{model().quantization}</dd>
                </div>
                <div>
                  <dt>{t("models-size")} / {t("models-storage")}</dt>
                  <dd class="tabular">
                    {formatSize(model().downloadSizeMb)} / {formatSize(model().requiredStorageMb)}
                  </dd>
                </div>
                <div>
                  <dt>{t("models-license")}</dt>
                  <dd>{model().licenseName}</dd>
                </div>
                <div>
                  <dt>{t("models-source")}</dt>
                  <dd class="mono-ltr">{model().downloadUrl}</dd>
                </div>
                <div>
                  <dt>{t("models-checksum")}</dt>
                  <dd class="mono-ltr">{model().sha256}</dd>
                </div>
              </dl>

              <label class="toggle">
                <input
                  type="checkbox"
                  checked={consentChecked()}
                  onChange={(e) => setConsentChecked(e.currentTarget.checked)}
                />
                <span>
                  {t("models-confirm-consent", {
                    license: model().licenseName,
                    source: model().sourceHost,
                  })}
                </span>
              </label>

              <div class="btn-row">
                <button
                  type="button"
                  class="btn btn-primary"
                  disabled={!consentChecked()}
                  onClick={() => void confirmAndDownload()}
                >
                  {t("models-confirm-start")}
                </button>
                <button type="button" class="btn" onClick={() => setConfirmModel(null)}>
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
