// Builds the browser extension into clipper/dist, and the zip that the app
// hands out (public/nosidian-web-clipper.zip). Run: npm run clipper
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import JSZip from "jszip";

const here = fileURLToPath(new URL(".", import.meta.url)), out = join(here, "dist"), root = join(here, "..");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const common = { bundle: true, minify: true, target: ["chrome121", "firefox121"], outdir: out, legalComments: "none", logLevel: "warning" };
await Promise.all([
  build({ ...common, format: "esm", entryPoints: [join(here, "popup.ts"), join(here, "options.ts")] }),
  build({ ...common, format: "iife", entryPoints: [join(here, "background.ts"), join(here, "page.ts"), join(here, "marker.ts")] }),
]);
for (const f of ["popup.html", "options.html", "style.css"]) cpSync(join(here, f), join(out, f));
for (const n of [16, 48, 128]) cpSync(join(here, `icon-${n}.png`), join(out, `icon-${n}.png`));
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
writeFileSync(join(out, "manifest.json"), JSON.stringify({ ...JSON.parse(readFileSync(join(here, "manifest.json"), "utf8")), version }, null, 2));

// One line per text, in the order of the languages.
const LANGS = ["en", "fa", "ar", "de", "es", "fr", "hi", "it", "ja", "ko", "pt_BR", "ru", "tr", "zh_CN"];
const texts = readFileSync(join(here, "strings.txt"), "utf8").split("\n").filter((l) => l.trim() && !l.startsWith("#"));
for (const [i, lang] of LANGS.entries()) {
  const all = {};
  for (const line of texts) {
    const at = line.indexOf(" = "), values = line.slice(at + 3).split(" | ");
    if (values.length !== LANGS.length) throw new Error(`${line.slice(0, at)}: ${values.length} languages`);
    all[line.slice(0, at)] = { message: values[i].trim() };
  }
  mkdirSync(join(out, "_locales", lang), { recursive: true });
  writeFileSync(join(out, "_locales", lang, "messages.json"), JSON.stringify(all));
}

const zip = new JSZip(), files = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
// A fixed date, so that the same source gives the same file.
for (const f of files(out).sort()) zip.file(relative(out, f).replace(/\\/g, "/"), readFileSync(f), { date: new Date(Date.UTC(2026, 0, 1)), createFolders: false });
writeFileSync(join(root, "public", "nosidian-web-clipper.zip"), await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
