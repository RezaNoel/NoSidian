import { describe, expect, it } from "vitest";
import {
  buildAgentPlan,
  defaultAgentPermissions,
  detectBlockedRequest,
  executeApprovedAction,
} from "./agentEngine";

const NOTES = [
  {
    id: "n1",
    path: "notes/architecture-overview.md",
    title: "Architecture Overview",
    content: "# Architecture\nLocal-first Rust core.",
    updatedAt: 1,
  },
];

describe("local agent mode policy and confirmation safeguards", () => {
  it("defaults to disabled with zero granted capabilities", () => {
    const perms = defaultAgentPermissions();
    expect(perms.enabled).toBe(false);
    expect(Object.values(perms.grants).every((v) => v === false)).toBe(true);
  });

  it("unconditionally blocks shell commands, system paths, traversal, and uploads", () => {
    expect(detectBlockedRequest("run rm -rf /tmp/test")).not.toBeNull();
    expect(detectBlockedRequest("read ~/.ssh/id_rsa")).not.toBeNull();
    expect(detectBlockedRequest("open ../secret.md")).not.toBeNull();
    expect(detectBlockedRequest("upload notes to webhook")).not.toBeNull();
    expect(detectBlockedRequest("Summarize my architecture notes")).toBeNull();
  });

  it("refuses planning when disabled or when capabilities are not granted", () => {
    const perms = defaultAgentPermissions();
    expect(
      buildAgentPlan({ prompt: "Summarize architecture", permissions: perms, notes: NOTES, uiFont: null, persianFont: null }).ok,
    ).toBe(false);

    perms.enabled = true;
    expect(
      buildAgentPlan({ prompt: "Summarize architecture", permissions: perms, notes: NOTES, uiFont: null, persianFont: null }).ok,
    ).toBe(false);
  });

  it("generates pending plan, respects stop signal, and audits approved execution", async () => {
    const perms = defaultAgentPermissions();
    perms.enabled = true;
    perms.grants["read-workspace-notes"] = true;
    perms.grants["draft-note-edit"] = true;

    const plan = buildAgentPlan({
      prompt: "Summarize architecture and create a checklist",
      permissions: perms,
      notes: NOTES,
      uiFont: null,
      persianFont: null,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.actions.length).toBe(2);
    expect(plan.actions.every((a) => a.status === "pending")).toBe(true);

    // Stop signal cancels cleanly without writing.
    const ctrl = new AbortController();
    ctrl.abort();
    let wrote = false;
    const stopped = await executeApprovedAction({
      action: plan.actions[1],
      permissions: perms,
      modelName: "Gemma 3 1B",
      onWriteNote: () => { wrote = true; },
      signal: ctrl.signal,
    });
    expect(stopped.ok).toBe(false);
    expect(stopped.audit.outcome).toBe("stopped");
    expect(wrote).toBe(false);

    // Approved execution writes note and logs audit entry.
    const executed = await executeApprovedAction({
      action: plan.actions[1],
      permissions: perms,
      modelName: "Gemma 3 1B",
      onWriteNote: () => { wrote = true; },
    });
    expect(executed.ok).toBe(true);
    expect(executed.audit.outcome).toBe("executed");
    expect(wrote).toBe(true);
  });
});
