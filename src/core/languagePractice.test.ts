import { describe, expect, it } from "vitest";
import { DASHBOARD_TEMPLATES, buildDashboardFromTemplate } from "./dashboardPresets";
import { GUIDE, GUIDE_CATS } from "./guide";
import { APP_VIEWS } from "../state/views";

describe("language practice entry points", () => {
  it("offers a dashboard with practice, review and journaling", () => {
    expect(DASHBOARD_TEMPLATES.filter(p => p.id === "language")).toHaveLength(1);
    const hub = buildDashboardFromTemplate("language", { general: "general", language: "language", writer: "writer", research: "research" });
    const actions = hub.widgets.flatMap(w => w.shortcuts?.map(s => s.actionType) ?? []);
    expect(actions).toEqual(["language", "flashcards", "daily"]);
    expect(new Set(hub.widgets.map(w => w.id)).size).toBe(hub.widgets.length);
  });

  it("keeps Learn topics searchable and links to known views", () => {
    expect(new Set(GUIDE.map(g => g.id)).size).toBe(GUIDE.length);
    expect(GUIDE.filter(g => g.cat === "language").length).toBeGreaterThanOrEqual(4);
    for (const topic of GUIDE) {
      expect(GUIDE_CATS).toContain(topic.cat);
      if (topic.open?.view) expect(APP_VIEWS).toContain(topic.open.view);
      for (const body of [topic.fa, topic.en]) {
        expect(body.title.trim()).toBeTruthy();
        expect(body.steps.length).toBeGreaterThan(0);
      }
    }
  });
});
