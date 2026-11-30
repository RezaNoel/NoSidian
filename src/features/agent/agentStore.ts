// Reactive Local Agent store holding permissions (default OFF), pending
// action plans, active AbortController for immediate stop, and audit log.
import { createRoot, createSignal } from "solid-js";
import {
  buildAgentPlan,
  defaultAgentPermissions,
  executeApprovedAction,
  type AgentAuditEntry,
  type AgentCapability,
  type AgentPermissions,
  type PlannedAction,
} from "./agentEngine";
import { activeModel } from "../models/modelStore";
import { settings } from "../../state/settings";
import { createWorkspaceNote, workspaceNotes } from "../../state/workspace";

const LS_AUDIT_KEY = "nosidian.agent.audit";

function loadAudit(): AgentAuditEntry[] {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(LS_AUDIT_KEY) : null;
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveAudit(entries: AgentAuditEntry[]): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(LS_AUDIT_KEY, JSON.stringify(entries.slice(0, 100)));
    }
  } catch {
    /* ignore */
  }
}

const agentStore = createRoot(() => {
  const [permissions, setPermissions] = createSignal<AgentPermissions>(defaultAgentPermissions());
  const [pendingPlan, setPendingPlan] = createSignal<PlannedAction[]>([]);
  const [running, setRunning] = createSignal(false);
  const [auditLog, setAuditLog] = createSignal<AgentAuditEntry[]>(loadAudit());
  let currentController: AbortController | null = null;

  const pushAudit = (entry: AgentAuditEntry) => {
    setAuditLog((prev) => {
      const next = [entry, ...prev];
      saveAudit(next);
      return next;
    });
  };

  const setEnabled = (enabled: boolean) => {
    setPermissions((p) => ({ ...p, enabled }));
    if (!enabled) {
      stopOperation();
      setPendingPlan([]);
    }
  };

  const setGrant = (cap: AgentCapability, granted: boolean) => {
    setPermissions((p) => ({
      ...p,
      grants: { ...p.grants, [cap]: granted },
    }));
  };

  const generatePlan = (prompt: string): { ok: true } | { ok: false; reason: string } => {
    const res = buildAgentPlan({
      prompt,
      permissions: permissions(),
      notes: workspaceNotes(),
      uiFont: settings.uiFont,
      persianFont: settings.persianFont,
    });
    if (!res.ok) {
      if (res.blockedByPolicy) {
        pushAudit({
          id: `audit-${Date.now()}`,
          timestamp: Date.now(),
          modelName: activeModel()?.name ?? "Local Policy Guard",
          capability: "policy-guard",
          target: "prompt",
          outcome: "blocked",
          summary: res.reason,
        });
      }
      return { ok: false, reason: res.reason };
    }
    setPendingPlan(res.actions);
    return { ok: true };
  };

  const approveSingleStep = async (actionId: string): Promise<void> => {
    const action = pendingPlan().find((a) => a.id === actionId && a.status === "pending");
    if (!action) return;
    const ctrl = new AbortController();
    currentController = ctrl;
    setRunning(true);
    const modelName = activeModel()?.name ?? "Local Workspace Engine";
    const res = await executeApprovedAction({
      action,
      permissions: permissions(),
      modelName,
      onWriteNote: (title, path, content) => {
        createWorkspaceNote(title, path, content);
      },
      signal: ctrl.signal,
    });
    pushAudit(res.audit);
    setPendingPlan((prev) =>
      prev.map((a) =>
        a.id === actionId
          ? { ...a, status: res.ok ? "approved-executed" : ctrl.signal.aborted ? "stopped" : "rejected" }
          : a,
      ),
    );
    setRunning(false);
    currentController = null;
  };

  const approveAllPending = async (): Promise<void> => {
    const ctrl = new AbortController();
    currentController = ctrl;
    setRunning(true);
    const modelName = activeModel()?.name ?? "Local Workspace Engine";

    for (const action of pendingPlan()) {
      if (action.status !== "pending") continue;
      const res = await executeApprovedAction({
        action,
        permissions: permissions(),
        modelName,
        onWriteNote: (title, path, content) => {
          createWorkspaceNote(title, path, content);
        },
        signal: ctrl.signal,
      });
      pushAudit(res.audit);
      setPendingPlan((prev) =>
        prev.map((a) =>
          a.id === action.id
            ? { ...a, status: res.ok ? "approved-executed" : ctrl.signal.aborted ? "stopped" : "rejected" }
            : a,
        ),
      );
      if (ctrl.signal.aborted) break;
    }

    setRunning(false);
    currentController = null;
  };

  const rejectPlan = () => {
    const modelName = activeModel()?.name ?? "Local Policy Guard";
    const pending = pendingPlan().filter((a) => a.status === "pending");
    for (const act of pending) {
      pushAudit({
        id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        modelName,
        capability: act.capability,
        target: act.target,
        outcome: "rejected",
        summary: `Rejected by user: ${act.title}`,
      });
    }
    setPendingPlan([]);
  };

  const stopOperation = () => {
    if (currentController) {
      currentController.abort();
      currentController = null;
    }
    setRunning(false);
  };

  const clearAudit = () => {
    setAuditLog([]);
    saveAudit([]);
  };

  return {
    permissions,
    setEnabled,
    setGrant,
    pendingPlan,
    running,
    auditLog,
    generatePlan,
    approveSingleStep,
    approveAllPending,
    rejectPlan,
    stopOperation,
    clearAudit,
  };
});

export const agentPermissions = agentStore.permissions;
export const setAgentEnabled = agentStore.setEnabled;
export const setAgentGrant = agentStore.setGrant;
export const agentPendingPlan = agentStore.pendingPlan;
export const agentRunning = agentStore.running;
export const agentAuditLog = agentStore.auditLog;
export const generateAgentPlan = agentStore.generatePlan;
export const approveAgentStep = agentStore.approveSingleStep;
export const approveAllAgentSteps = agentStore.approveAllPending;
export const rejectAgentPlan = agentStore.rejectPlan;
export const stopAgentOperation = agentStore.stopOperation;
export const clearAgentAudit = agentStore.clearAudit;
