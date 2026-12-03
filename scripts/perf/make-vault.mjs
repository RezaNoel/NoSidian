// Synthetic large vault for load profiling: 660 notes in 22 folders, with
// many inline flashcards of every syntax, tasks, links and tags.
// Usage: node scripts/perf/make-vault.mjs <out.json|dir> [notes=660]
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const out = process.argv[2] ?? "big-vault.json";
const N = Number(process.argv[3] ?? 660);
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const words = "memory cell neuron vector matrix river mountain history language grammar verb noun planet orbit energy force motion ratio market price theory proof lemma graph node edge tree root leaf signal noise model data".split(" ");
const sentence = (n = 12) => Array.from({ length: n }, () => pick(words)).join(" ");

const files = {};
const folders = Array.from({ length: 22 }, (_, i) => `Area ${i + 1}/Topic ${String.fromCharCode(65 + (i % 6))}`);
for (let i = 0; i < N; i++) {
  const folder = folders[i % folders.length];
  const name = `${folder}/Note ${i + 1}.md`;
  const lines = ["---", `tags: [${pick(words)}, study]`, `created: 2026-0${1 + (i % 9)}-1${i % 9}`, "---", `# Note ${i + 1}`, "", sentence(30), ""];
  for (let s = 0; s < 4; s++) {
    lines.push(`## Section ${s + 1}`, "", `${sentence(20)} [[Note ${1 + ((i * 7 + s) % N)}]] #${pick(words)}`, "");
    for (let c = 0; c < 5; c++) lines.push(`${sentence(5)} :: ${sentence(6)}`);
    lines.push("", `The ${pick(words)} of a {{c1::${pick(words)}}} is {{c2::${pick(words)}}}.`, "");
    lines.push(`${sentence(6)}`, "??", `${sentence(8)}`, "");
    lines.push(`- [ ] ${sentence(4)} 📅 2026-12-${10 + (s % 18)}`, `- [x] ${sentence(4)}`, "");
    lines.push(`A ==${pick(words)}== appears in ${sentence(8)}.`, "");
  }
  lines.push("| Front | Back |", "| --- | --- |");
  for (let r = 0; r < 4; r++) lines.push(`| ${pick(words)} | ${sentence(3)} |`);
  files[name] = lines.join("\n") + "\n";
}
files["Flashcards.md"] = Array.from({ length: 400 }, () => `${sentence(5)} :: ${sentence(5)}`).join("\n") + "\n";

if (out.endsWith(".json")) {
  writeFileSync(out, JSON.stringify(files));
} else {
  for (const [p, c] of Object.entries(files)) {
    mkdirSync(dirname(join(out, p)), { recursive: true });
    writeFileSync(join(out, p), c);
  }
}
const bytes = Object.values(files).reduce((n, c) => n + c.length, 0);
console.log(`${Object.keys(files).length} notes, ${(bytes / 1024 / 1024).toFixed(1)} MB`);
