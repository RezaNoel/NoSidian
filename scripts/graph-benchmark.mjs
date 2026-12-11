import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";

const vault = resolve(process.argv[2]);
const baseline = process.env.GRAPH_BASELINE;
if (!baseline) throw new Error("Set GRAPH_BASELINE to the baseline commit.");
const graphDir = "src/components/graph";
const baselineFile = `${graphDir}/GraphBenchmarkBaseline.tsx`;
const source = execFileSync("git", ["show", `${baseline}:${graphDir}/GraphView.tsx`], { encoding: "utf8" });
const paths = readdirSync(vault, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
  .map((entry) => join(entry.parentPath, entry.name).slice(vault.length + 1).replaceAll("\\", "/"))
  .filter((path) => !path.split("/").some((part) => part.startsWith(".")))
  .sort();
const texts = Object.fromEntries(paths.map((path) => [path, readFileSync(join(vault, path), "utf8")]));
if (paths.length < 650) throw new Error(`Expected at least 650 real notes, found ${paths.length}`);
const sizes = [650, 1500, 3000];

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
let server, browser, baselineWritten = false;
try {
  writeFileSync(baselineFile, source, { flag: "wx" });
  baselineWritten = true;
  server = await createServer({ server: { host: "127.0.0.1", port: 4173, strictPort: true } });
  await server.listen();
  browser = await chromium.launch();
  console.log("| Markdown notes | Linked edges | Version | Open (ms) | Ready after zoom (ms) | Frame p95 (ms) |");
  console.log("| ---: | ---: | --- | ---: | ---: | ---: |");
  for (const size of sizes) {
    const files = Object.fromEntries(Array.from({ length: size }, (_, i) => {
      const original = paths[i % paths.length];
      const copy = Math.floor(i / paths.length);
      // Larger workloads repeat the corpus in separate folders when necessary.
      const path = copy ? `Copy ${copy}/${original}` : original;
      return [path, texts[original]];
    }));
    const results = { before: [], after: [] };
    for (let repeat = 0; repeat < 8; repeat++) {
      const variants = repeat % 2 ? ["after", "before"] : ["before", "after"];
      for (const variant of variants) {
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
        try {
          await page.route("**/__graph_fixture__", (route) => route.fulfill({ json: { files, variant } }));
          await page.goto("http://127.0.0.1:4173/scripts/graph-benchmark.html");
          await page.waitForFunction(() => window.graphBenchmark || window.graphBenchmarkError, undefined, { timeout: 120_000 });
          const result = await page.evaluate(() => {
            if (window.graphBenchmarkError) throw new Error(window.graphBenchmarkError);
            return window.graphBenchmark;
          });
          if (repeat) results[variant].push(result);
          if (!repeat && size === 650 && variant === "after") {
            await page.locator(".graph-show-btn").click();
            const panel = page.locator(".graph-visibility");
            if (await panel.evaluate((el) => getComputedStyle(el).position) !== "relative") {
              throw new Error("The desktop visibility panel should sit beside the canvas");
            }
            await panel.getByRole("button", { name: "Files", exact: true }).click();
            const checkboxes = panel.getByRole("checkbox");
            const file = checkboxes.last();
            await file.uncheck();
            if (await file.isChecked()) throw new Error("The file visibility switch did not update");
            await file.check();
            await page.setViewportSize({ width: 390, height: 700 });
            if (await panel.evaluate((el) => getComputedStyle(el).position) !== "absolute") {
              throw new Error("The narrow visibility panel should open as a bottom sheet");
            }
          }
        } finally {
          await page.close();
        }
      }
    }
    for (const [variant, runs] of Object.entries(results)) {
      const score = (key) => median(runs.map((run) => run[key])).toFixed(1);
      console.log(`| ${size} | ${runs[0].edges} | ${variant} | ${score("open")} | ${score("ready")} | ${score("frame")} |`);
    }
    if (results.before[0].edges !== results.after[0].edges) throw new Error("Graph edge count changed");
  }
  console.log(`\nSeven timed runs per variant. Source vault: ${paths.length} real notes. Larger samples repeat notes when needed. Chromium with the app's browser vault backend.`);
} finally {
  await browser?.close();
  await server?.close();
  if (baselineWritten) rmSync(baselineFile, { force: true });
}
