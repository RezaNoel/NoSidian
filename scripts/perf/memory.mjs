// Memory of a production build in browser mode: JS heap after a collection,
// and the resident memory of the page's process and the GPU process.
// Usage: node scripts/perf/memory.mjs <dist folder> <vault.json>   (Linux; PLAYWRIGHT_PATH as in profile-load.mjs)
import { createServer } from "node:http";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { extname, join } from "node:path";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? "playwright");

const dist = process.argv[2], files = JSON.parse(readFileSync(process.argv[3], "utf8"));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".json": "application/json" };
const server = createServer((q, r) => {
  const p = join(dist, decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/\/$/, "/index.html"));
  if (!existsSync(p)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { "content-type": TYPES[extname(p)] ?? "application/octet-stream" }).end(readFileSync(p));
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const now = Date.now(), NOTE = Object.keys(files)[0];
const stored = {
  name: "Big",
  files: Object.fromEntries(Object.entries(files).map(([p, content], i) => [p, { content, created: now - i * 1000, modified: now - i * 1000 }])),
  folders: [...new Set(Object.keys(files).flatMap((p) => { const a = p.split("/").slice(0, -1); return a.map((_, i) => a.slice(0, i + 1).join("/")); }))],
  profile: { openTabs: [NOTE], activeTab: NOTE, starred: [], recent: [], collapsedFolders: [], noteModes: {}, fileStyles: {} },
};
const config = { schemaVersion: 1, language: process.env.LANG_CODE ?? "en", onboarding: { completed: true, step: 9 }, activeVault: "memory://Big", recentVaults: [], prefs: { tutorialSeen: true, whatsNewSeen: JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version, ...JSON.parse(process.env.PREFS ?? "{}") }, moduleOverrides: {}, ...JSON.parse(process.env.CONFIG ?? "{}") };

const browser = await chromium.launch({ channel: "chromium", args: ["--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 300)));
await page.addInitScript(([s, c]) => {
  if (sessionStorage.getItem("seeded")) return;
  sessionStorage.setItem("seeded", "1");
  localStorage.setItem("nosidian.memvault", s);
  localStorage.setItem("nosidian.config", c);
}, [JSON.stringify(stored), JSON.stringify(config)]);
const cdp = await page.context().newCDPSession(page);
await cdp.send("Performance.enable");

// The biggest renderer is the page; the GPU process is named on its command line.
const parentOf = (pid) => Number(readFileSync(`/proc/${pid}/stat`, "utf8").replace(/^.*\) /s, "").split(" ")[1]);
const ours = (pid) => { for (let p = Number(pid); p > 1; p = parentOf(p)) if (p === process.pid) return true; return false; };
function processes() {
  const out = { page: 0, gpu: 0 };
  for (const pid of readdirSync("/proc").filter((x) => /^\d+$/.test(x))) {
    try {
      const cmd = readFileSync(`/proc/${pid}/cmdline`, "utf8");
      const kind = cmd.includes("--type=renderer") ? "page" : cmd.includes("--type=gpu-process") ? "gpu" : "";
      if (!kind || !ours(pid)) continue;
      const s = readFileSync(`/proc/${pid}/smaps_rollup`, "utf8");
      const mb = ["Private_Clean", "Private_Dirty"].reduce((n, k) => n + Number(s.match(new RegExp(`${k}:\\s+(\\d+)`))?.[1] ?? 0), 0) / 1024;
      out[kind] = Math.max(out[kind], Math.round(mb));
    } catch { /* the process ended */ }
  }
  return out;
}
async function measure(name) {
  await page.waitForTimeout(4000);
  for (let i = 0; i < 2; i++) await cdp.send("HeapProfiler.collectGarbage");
  await page.waitForTimeout(500);
  const m = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
  const loaded = await page.evaluate(() => performance.getEntriesByType("resource").filter((r) => r.name.endsWith(".js")).reduce((n, r) => n + r.decodedBodySize, 0));
  console.log(JSON.stringify({ name, heapMB: +(m.JSHeapUsedSize / 1048576).toFixed(1), ...processes(), nodes: m.Nodes, listeners: m.JSEventListeners, scriptsMB: +(loaded / 1048576).toFixed(2), canvases: await page.locator("canvas").count() }));
}
await page.goto(url);
await page.waitForSelector(".cm-content, .reader", { timeout: 30000 }).catch(() => console.log("no note shown"));
await page.keyboard.press("Escape");
await measure("note");
for (const label of (process.env.VIEWS ?? "").split(",").filter(Boolean)) {
  const b = page.locator(`.ribbon button[aria-label^="${label}"]`).first();
  if (!(await b.count())) { console.log("no button", label); continue; }
  await b.click();
  await measure(label);
}
if (process.env.VIEWS) {
// Close every tab but the note, to see what stays behind.
for (const tab of await page.locator('[role="tab"]').all()) { if ((await tab.textContent())?.includes("Note 1")) { await tab.click(); break; } }
for (let i = 0; i < 8; i++) {
  const t = page.locator('[role="tab"]:not([aria-selected="true"])').first();
  if (!(await t.count())) break;
  await t.click({ button: "middle" });
  await page.waitForTimeout(100);
}
await measure("back to the note, views closed");
}
if (process.env.WAIT) { await page.waitForTimeout(Number(process.env.WAIT) * 1000); await measure("after a rest"); }
if (process.env.DUMP) {
  // Where the page process's memory goes, by Chromium's own accounting.
  const bcdp = await browser.newBrowserCDPSession();
  const events = [];
  bcdp.on("Tracing.dataCollected", (e) => events.push(...e.value));
  await bcdp.send("Tracing.start", { transferMode: "ReportEvents", traceConfig: { includedCategories: ["disabled-by-default-memory-infra"], excludedCategories: ["*"], memoryDumpConfig: { triggers: [] } } });
  await bcdp.send("Tracing.requestMemoryDump", { levelOfDetail: "detailed" });
  const done = new Promise((r) => bcdp.once("Tracing.tracingComplete", r));
  await bcdp.send("Tracing.end");
  await done;
  const size = (a) => Number.parseInt(a?.attrs?.size?.value ?? "0", 16) / 1048576;
  for (const e of events.filter((x) => x.args?.dumps?.allocators?.["v8/main"] || Object.keys(x.args?.dumps?.allocators ?? {}).some((k) => k.startsWith("v8/")))) {
    const al = e.args.dumps.allocators;
    console.log(Object.entries(al).filter(([k, v]) => k.split("/").length <= Number(process.env.DUMP) && size(v) >= 0.7).sort((a, b) => size(b[1]) - size(a[1])).slice(0, 45).map(([k, v]) => `${size(v).toFixed(1)} ${k}`).join("\n"), "\n==");
  }
}
if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
await browser.close();
server.close();
