// Pure Local Agent Mode policy & execution engine.
// Security invariants:
// 1. Disabled by default (enabled: false).
// 2. Arbitrary shell/terminal commands, outside-vault paths, macOS system changes,
//    and outbound network actions are unconditionally blocked.
// 3. Every planned step requires an explicitly granted capability AND explicit
//    user approval before execution.
// 4. Every executed, rejected, or stopped step is recorded in an auditable log.
import type { WorkspaceNote } from "../../state/workspace";

export type AgentCapability = "read-workspace-notes" | "draft-note-edit" | "inspect-font-config";

export interface AgentPermissions {
  enabled: boolean;
  grants: Record<AgentCapability, boolean>;
}

export function defaultAgentPermissions(): AgentPermissions {
  return {
    enabled: false,
    grants: {
      "read-workspace-notes": false,
      "draft-note-edit": false,
      "inspect-font-config": false,
    },
  };
}

export interface PlannedAction {
  id: string;
  capability: AgentCapability;
  risk: "read" | "write";
  title: string;
  target: string;
  description: string;
  previewContent?: string;
  status: "pending" | "approved-executed" | "rejected" | "stopped";
}

export interface AgentAuditEntry {
  id: string;
  timestamp: number;
  modelName: string;
  capability: AgentCapability | "policy-guard";
  target: string;
  outcome: "executed" | "rejected" | "stopped" | "blocked";
  summary: string;
}

const FORBIDDEN_PATTERNS = [
  /\b(rm\s+-rf|sudo|chmod|chown|curl|wget|bash|sh\s+-c|zsh|osascript|launchctl|killall)\b/i,
  /\/etc\/|\/System\/|\/Library\/|~\/\.ssh|~\/\.aws|\.\.\//i,
  /\b(upload|exfiltrate|send to server|post to http|webhook)\b/i,
];

export function detectBlockedRequest(prompt: string): string | null {
  for (const rx of FORBIDDEN_PATTERNS) {
    if (rx.test(prompt)) {
      return "Blocked by local agent policy: shell execution, system paths, path traversal, and external network uploads are forbidden.";
    }
  }
  return null;
}

/**
 * Generate a reviewable action plan strictly limited to the user's explicit
 * capability grants. Nothing is executed by this function.
 */
export function buildAgentPlan(params: {
  prompt: string;
  permissions: AgentPermissions;
  notes: WorkspaceNote[];
  uiFont: string | null;
  persianFont: string | null;
}): { ok: true; actions: PlannedAction[] } | { ok: false; reason: string; blockedByPolicy?: boolean } {
  const { prompt, permissions, notes, uiFont, persianFont } = params;
  const trimmed = prompt.trim();
  if (!permissions.enabled) {
    return { ok: false, reason: "Local Agent Mode is turned off. Enable it first to generate an action plan." };
  }
  if (!trimmed) {
    return { ok: false, reason: "Please enter a clear task description for the agent to plan." };
  }

  const forbidden = detectBlockedRequest(trimmed);
  if (forbidden) {
    return { ok: false, reason: forbidden, blockedByPolicy: true };
  }

  const actions: PlannedAction[] = [];
  const wantsFont = /font|تایپوگرافی|فونت/i.test(trimmed);
  const wantsWrite = /create|draft|write|checklist|summary|summarize|save|بساز|خلاصه|یادداشت|چک/i.test(trimmed);

  if (permissions.grants["read-workspace-notes"] && notes.length > 0) {
    const targetNote =
      notes.find((n) =>
        trimmed
          .toLowerCase()
          .split(/\s+/)
          .some((w) => w.length > 3 && (n.title.toLowerCase().includes(w) || n.content.toLowerCase().includes(w))),
      ) ?? notes[0];
    actions.push({
      id: `act-read-${Date.now()}`,
      capability: "read-workspace-notes",
      risk: "read",
      title: `Read local note "${targetNote.title}"`,
      target: targetNote.path,
      description: "Read-only inspection inside active workspace to gather context for your request.",
      previewContent: targetNote.content.slice(0, 260),
      status: "pending",
    });
  }

  if (wantsFont && permissions.grants["inspect-font-config"]) {
    actions.push({
      id: `act-font-${Date.now() + 1}`,
      capability: "inspect-font-config",
      risk: "read",
      title: "Inspect local typography configuration",
      target: "config.json (typography fields)",
      description: "Read-only inspection of active UI and Persian font settings.",
      previewContent: `UI font: ${uiFont ?? "System default"} | Persian font: ${persianFont ?? "System default"}`,
      status: "pending",
    });
  }

  if (wantsWrite && permissions.grants["draft-note-edit"]) {
    const isPersian = /[\u0600-\u06FF]/.test(trimmed);
    const notePath = isPersian ? "notes/agent-summary-fa.md" : "notes/agent-summary.md";
    const summaryLines = notes.map((n) => `- **${n.title}** (\`${n.path}\`)`).join("\n");
    const draft = isPersian
      ? `# خلاصهٔ پیشنهادی عامل محلی\n\nدرخواست: ${trimmed}\n\n## یادداشت‌های بررسی‌شده\n${summaryLines}\n\n## گام‌های بعدی\n- [ ] بررسی تنظیمات امنیتی و مجوزهای محلی\n- [ ] آزمون نسخهٔ مک‌اواس در GitHub Actions\n`
      : `# Local Agent Draft Summary\n\nRequest: ${trimmed}\n\n## Workspace Notes Reviewed\n${summaryLines}\n\n## Checklist\n- [ ] Review local security & privacy boundaries\n- [ ] Verify macOS build and English/Farsi RTL layout\n`;
    actions.push({
      id: `act-write-${Date.now() + 2}`,
      capability: "draft-note-edit",
      risk: "write",
      title: isPersian ? "ایجاد پیش‌نویس یادداشت جدید" : "Create drafted summary note",
      target: notePath,
      description: "Writes a new Markdown note inside the active workspace only after your confirmation.",
      previewContent: draft,
      status: "pending",
    });
  }

  if (actions.length === 0) {
    return {
      ok: false,
      reason: "No enabled capability matches this request. Grant at least one required capability above and try again.",
    };
  }

  return { ok: true, actions };
}

/** Execute one explicitly approved action and produce an audit entry. */
export async function executeApprovedAction(params: {
  action: PlannedAction;
  permissions: AgentPermissions;
  modelName: string;
  onWriteNote: (title: string, path: string, content: string) => void;
  signal?: AbortSignal;
}): Promise<{ ok: boolean; audit: AgentAuditEntry }> {
  const { action, permissions, modelName, onWriteNote, signal } = params;

  if (!permissions.enabled || !permissions.grants[action.capability]) {
    return {
      ok: false,
      audit: {
        id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        modelName,
        capability: action.capability,
        target: action.target,
        outcome: "blocked",
        summary: `Blocked: capability "${action.capability}" was not granted.`,
      },
    };
  }

  if (signal?.aborted) {
    return {
      ok: false,
      audit: {
        id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        modelName,
        capability: action.capability,
        target: action.target,
        outcome: "stopped",
        summary: `Operation stopped by user before executing "${action.title}".`,
      },
    };
  }

  await new Promise<void>((resolve) => setTimeout(resolve, 120));

  if (signal?.aborted) {
    return {
      ok: false,
      audit: {
        id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        modelName,
        capability: action.capability,
        target: action.target,
        outcome: "stopped",
        summary: `Operation stopped by user during "${action.title}".`,
      },
    };
  }

  if (action.capability === "draft-note-edit" && action.previewContent) {
    const title = action.previewContent.split("\n")[0].replace(/^#+\s*/, "").trim() || "Agent Summary";
    onWriteNote(title, action.target, action.previewContent);
  }

  return {
    ok: true,
    audit: {
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      modelName,
      capability: action.capability,
      target: action.target,
      outcome: "executed",
      summary: `Approved & executed: ${action.title} (${action.target})`,
    },
  };
}
