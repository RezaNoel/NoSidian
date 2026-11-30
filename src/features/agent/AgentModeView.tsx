import { For, Show, createSignal } from "solid-js";
import { t } from "../../i18n";
import { announce } from "../../a11y/announcer";
import {
  agentAuditLog,
  agentPendingPlan,
  agentPermissions,
  agentRunning,
  approveAgentStep,
  approveAllAgentSteps,
  clearAgentAudit,
  generateAgentPlan,
  rejectAgentPlan,
  setAgentEnabled,
  setAgentGrant,
  stopAgentOperation,
} from "./agentStore";

export function AgentModeView() {
  const [prompt, setPrompt] = createSignal("");
  const [error, setError] = createSignal<string | null>(null);

  const handlePlan = (e: Event) => {
    e.preventDefault();
    setError(null);
    const res = generateAgentPlan(prompt());
    if (!res.ok) {
      setError(res.reason);
      announce(res.reason, "assertive");
    } else {
      announce(t("agent-plan-heading"));
    }
  };

  const hasPending = () => agentPendingPlan().some((a) => a.status === "pending");

  return (
    <div class="view-stack">
      <header class="view-header">
        <h1>{t("agent-title")}</h1>
        <p>{t("agent-subtitle")}</p>
      </header>

      <section class="glass view-section" aria-labelledby="agent-policy-h">
        <h2 id="agent-policy-h">{t("agent-capabilities-heading")}</h2>

        <label class="toggle">
          <input
            type="checkbox"
            checked={agentPermissions().enabled}
            onChange={(e) => setAgentEnabled(e.currentTarget.checked)}
          />
          <span>
            <strong>{t("agent-enable-label")}</strong>
            <br />
            <span class="hint">{t("agent-enable-hint")}</span>
          </span>
        </label>

        <div class="fields">
          <label class="toggle">
            <input
              type="checkbox"
              disabled={!agentPermissions().enabled}
              checked={agentPermissions().grants["read-workspace-notes"]}
              onChange={(e) => setAgentGrant("read-workspace-notes", e.currentTarget.checked)}
            />
            <span>
              <strong>{t("agent-cap-read")}</strong>
              <br />
              <span class="hint">{t("agent-cap-read-desc")}</span>
            </span>
          </label>

          <label class="toggle">
            <input
              type="checkbox"
              disabled={!agentPermissions().enabled}
              checked={agentPermissions().grants["draft-note-edit"]}
              onChange={(e) => setAgentGrant("draft-note-edit", e.currentTarget.checked)}
            />
            <span>
              <strong>{t("agent-cap-write")}</strong>
              <br />
              <span class="hint">{t("agent-cap-write-desc")}</span>
            </span>
          </label>

          <label class="toggle">
            <input
              type="checkbox"
              disabled={!agentPermissions().enabled}
              checked={agentPermissions().grants["inspect-font-config"]}
              onChange={(e) => setAgentGrant("inspect-font-config", e.currentTarget.checked)}
            />
            <span>
              <strong>{t("agent-cap-fonts")}</strong>
              <br />
              <span class="hint">{t("agent-cap-fonts-desc")}</span>
            </span>
          </label>
        </div>

        <div class="notice notice-warn">
          <strong>{t("agent-blocked-heading")}:</strong> {t("agent-blocked-list")}
        </div>
      </section>

      <form class="glass view-section" onSubmit={handlePlan}>
        <div class="field">
          <label for="agent-prompt-input">{t("agent-prompt-label")}</label>
          <input
            id="agent-prompt-input"
            type="text"
            dir="auto"
            disabled={!agentPermissions().enabled}
            placeholder={t("agent-prompt-placeholder")}
            value={prompt()}
            onInput={(e) => setPrompt(e.currentTarget.value)}
          />
        </div>

        <Show when={error()}>
          {(msg) => <div class="notice notice-danger" role="alert">{msg()}</div>}
        </Show>

        <div class="btn-row">
          <button type="submit" class="btn btn-primary" disabled={!agentPermissions().enabled}>
            {t("agent-plan-btn")}
          </button>
          <Show when={agentRunning()}>
            <button type="button" class="btn btn-danger" onClick={stopAgentOperation}>
              {t("agent-stop-btn")}
            </button>
          </Show>
        </div>
      </form>

      <section class="glass view-section" aria-labelledby="agent-plan-h">
        <div class="btn-row" style={{ "justify-content": "space-between" }}>
          <h2 id="agent-plan-h">{t("agent-plan-heading")}</h2>
          <Show when={hasPending()}>
            <div class="btn-row">
              <button
                type="button"
                class="btn btn-primary btn-sm"
                disabled={agentRunning()}
                onClick={() => void approveAllAgentSteps()}
              >
                {t("agent-approve-all")}
              </button>
              <button
                type="button"
                class="btn btn-danger btn-sm"
                disabled={agentRunning()}
                onClick={rejectAgentPlan}
              >
                {t("agent-reject-plan")}
              </button>
            </div>
          </Show>
        </div>

        <Show
          when={agentPendingPlan().length > 0}
          fallback={<p class="item-row-desc">{t("agent-plan-empty")}</p>}
        >
          <div class="item-list">
            <For each={agentPendingPlan()}>
              {(act) => (
                <div class="item-row">
                  <div class="item-row-main">
                    <div class="item-row-title">{act.title}</div>
                    <div class="meta-line">
                      <span>{act.risk === "write" ? t("agent-risk-write") : t("agent-risk-read")}</span>
                      <span class="meta-sep" aria-hidden="true">·</span>
                      <span class="mono-ltr">{act.capability}</span>
                      <span class="meta-sep" aria-hidden="true">·</span>
                      <span class="mono-ltr">{act.target}</span>
                      <span class="meta-sep" aria-hidden="true">·</span>
                      <span>{act.status}</span>
                    </div>
                    <p class="item-row-desc">{act.description}</p>
                    <Show when={act.previewContent}>
                      {(preview) => (
                        <pre class="code-preview" dir="auto">{preview()}</pre>
                      )}
                    </Show>
                  </div>
                  <Show when={act.status === "pending"}>
                    <button
                      type="button"
                      class="btn btn-sm"
                      disabled={agentRunning()}
                      aria-label={`${t("agent-approve-step")}: ${act.title}`}
                      onClick={() => void approveAgentStep(act.id)}
                    >
                      {t("agent-approve-step")}
                    </button>
                  </Show>
                </div>
              )}
            </For>
          </div>
        </Show>
      </section>

      <section class="glass view-section" aria-labelledby="agent-audit-h">
        <div class="btn-row" style={{ "justify-content": "space-between" }}>
          <h2 id="agent-audit-h">{t("agent-audit-heading")}</h2>
          <Show when={agentAuditLog().length > 0}>
            <button type="button" class="btn btn-sm" onClick={clearAgentAudit}>
              {t("agent-audit-clear")}
            </button>
          </Show>
        </div>

        <Show
          when={agentAuditLog().length > 0}
          fallback={<p class="item-row-desc">{t("agent-audit-empty")}</p>}
        >
          <div class="data-table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>{t("agent-col-time")}</th>
                  <th>{t("agent-col-model")}</th>
                  <th>{t("agent-col-target")}</th>
                  <th>{t("agent-col-outcome")}</th>
                  <th>{t("agent-col-summary")}</th>
                </tr>
              </thead>
              <tbody>
                <For each={agentAuditLog()}>
                  {(entry) => (
                    <tr>
                      <td class="mono-ltr">{new Date(entry.timestamp).toLocaleTimeString()}</td>
                      <td>{entry.modelName}</td>
                      <td class="mono-ltr">{entry.target}</td>
                      <td>{entry.outcome}</td>
                      <td dir="auto">{entry.summary}</td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
        </Show>
      </section>
    </div>
  );
}
