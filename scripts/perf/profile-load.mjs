// Open a big synthetic vault in browser mode and measure the load.
// Needs `npx vite --port 5199` running. Usage: node scripts/perf/profile-load.mjs vault.json [view]
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? "playwright");

const files = JSON.parse(readFileSync(process.argv[2], "utf8"));
const view = process.argv[3] ?? "app:dashboard";
const now = Date.now();
const stored = {
  name: "Big",
  files: Object.fromEntries(Object.entries(files).map(([p, content], i) => [p, { content, created: now - i * 1000, modified: now - i * 1000 }])),
  folders: [...new Set(Object.keys(files).flatMap((p) => { const a = p.split("/").slice(0, -1); return a.map((_, i) => a.slice(0, i + 1).join("/")); }))],
  profile: { openTabs: [view, "Area 1/Topic A/Note 1.md"], activeTab: view, starred: [], recent: [], collapsedFolders: [], noteModes: {}, fileStyles: {} },
};
const config = { schemaVersion: 1, language: "en", onboarding: { completed: true, step: 9 }, activeVault: "memory://Big", recentVaults: [], prefs: {}, moduleOverrides: {} };

const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
await page.addInitScript(([s, c]) => {
  if (sessionStorage.getItem("seeded")) return;
  sessionStorage.setItem("seeded", "1");
  localStorage.clear();
  localStorage.setItem("nosidian.memvault", s);
  localStorage.setItem("nosidian.config", c);
}, [JSON.stringify(stored), JSON.stringify(config)]);
const cdp = await page.context().newCDPSession(page);
await cdp.send("Performance.enable");
const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));

const prof = !!process.env.PROFILE;
if (prof) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 1000 }); await cdp.send("Profiler.start"); }
const t0 = Date.now();
await page.goto("http://localhost:5199/");
// Loaded when the dashboard shows the word count of the whole vault and the main thread is quiet.
let quietSince = Date.now();
let last = await metrics();
for (;;) {
  await page.waitForTimeout(250);
  const m = await metrics();
  if (m.TaskDuration - last.TaskDuration > 0.05) quietSince = Date.now();
  last = m;
  if (Date.now() - quietSince > 2000) break;
  if (Date.now() - t0 > 600_000) { console.log("timeout"); break; }
}
const loadMs = quietSince - t0;
if (prof) {
  const { profile } = await cdp.send("Profiler.stop");
  const self = new Map();
  const total = profile.endTime - profile.startTime;
  const dt = new Map();
  profile.samples.forEach((id, i) => dt.set(id, (dt.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0)));
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const incl = new Map();
  for (const [id, t] of dt) {
    const n = byId.get(id);
    const key = `${n.callFrame.functionName || "(anon)"} ${n.callFrame.url.split("/").pop()}:${n.callFrame.lineNumber}`;
    self.set(key, (self.get(key) ?? 0) + t);
    const seen = new Set();
    for (let p = id; p !== undefined; p = parent.get(p)) {
      const m = byId.get(p).callFrame;
      const k = `${m.functionName || "(anon)"} ${m.url.split("/").pop()}:${m.lineNumber}`;
      if (seen.has(k)) continue; seen.add(k);
      incl.set(k, (incl.get(k) ?? 0) + t);
    }
  }
  const top = (m) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => `${(v / 1000).toFixed(0).padStart(7)} ms  ${k}`).join("\n");
  console.log(`profile ${(total / 1000).toFixed(0)} ms\n-- self --\n${top(self)}\n-- inclusive --\n${top(incl)}`);
}
const m1 = await metrics();
console.log(JSON.stringify({ view, loadMs, scriptSec: +m1.ScriptDuration.toFixed(2), taskSec: +m1.TaskDuration.toFixed(2), heapMB: +(m1.JSHeapUsedSize / 1048576).toFixed(0) }));

// Typing in a note: cost per keystroke.
await page.evaluate(() => window.dispatchEvent(new Event("focus")));
const tabs = page.locator(".cm-content").first();
const hasEditor = await page.evaluate(async () => {
  const el = [...document.querySelectorAll("[role=tab], .tab")].find((e) => e.textContent?.includes("Note 1"));
  if (el) (el).click();
  await new Promise((r) => setTimeout(r, 1500));
  return !!document.querySelector(".cm-content");
});
if (hasEditor) {
  await tabs.click();
  await page.waitForTimeout(1500);
  const a = await metrics();
  const s = Date.now();
  await page.keyboard.type("hello world typing test ", { delay: 30 });
  await page.waitForTimeout(3000);
  const b = await metrics();
  console.log(JSON.stringify({ typing24Keys_taskSec: +(b.TaskDuration - a.TaskDuration).toFixed(2), wallMs: Date.now() - s }));
} else console.log("no editor found");
await page.screenshot({ path: process.argv[4] ?? "/tmp/perf.png" });
await browser.close();
