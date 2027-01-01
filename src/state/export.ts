// Export a note (Markdown, HTML, print/PDF), the whole vault (JSON backup,
// single-file HTML app) and import files into the vault.
import { t } from "../i18n";
import { backend } from "../backend";
import { noteTitle, renderMarkdown } from "../lib/markdown";
import { loadAllNotes } from "./corpus";
import { contents, ensureLoaded, markdownPaths, refresh, vault } from "./vault";
import { applyPrefsToDocument, pref } from "./prefs";
import { applyToDocument, settings } from "./settings";
import { cssClassesOf } from "../lib/vaultEdit";
import { toast } from "./ui";

const css = () => {
  const vars = getComputedStyle(document.documentElement);
  const v = (n: string) => vars.getPropertyValue(n).trim();
  return `body{font:16px/1.7 system-ui,"Vazirmatn",sans-serif;max-width:760px;margin:40px auto;padding:0 20px;color:${v("--text-primary") || "#222"};background:${v("--bg-app") || "#fff"}}
pre{background:rgba(127,127,127,.12);padding:12px;border-radius:8px;overflow:auto}code{font-family:ui-monospace,monospace}
blockquote{border-inline-start:3px solid ${v("--accent") || "#3b7ddd"};margin:0;padding:4px 16px;opacity:.9}img{max-width:100%}
table{border-collapse:collapse}td,th{border:1px solid rgba(127,127,127,.3);padding:4px 8px}a{color:${v("--accent") || "#3b7ddd"}}
.callout{border-radius:8px;padding:8px 14px;background:rgba(127,127,127,.1);margin:12px 0}.code-copy{display:none}
@media print{body{margin:0;max-width:none;color:#000;background:#fff}}`;
};

function htmlDoc(title: string, body: string, dir = "auto") {
  return `<!doctype html><html dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title.replace(/</g, "&lt;")}</title><style>${css()}</style></head><body><article dir="auto">${body}</article></body></html>`;
}

export async function exportMarkdown(path: string): Promise<void> {
  await ensureLoaded(path);
  if (await backend.saveText(`${noteTitle(path)}.md`, contents[path] ?? "", "md")) toast(t("export-done"));
}

export async function exportHtml(path: string): Promise<void> {
  await ensureLoaded(path);
  const html = htmlDoc(noteTitle(path), renderMarkdown(contents[path] ?? ""));
  if (await backend.saveText(`${noteTitle(path)}.html`, html, "html")) toast(t("export-done"));
}

/** Sizes of paper as CSS names them. */
export const PAPER: Record<string, string> = { A3: "A3", A4: "A4", A5: "A5", letter: "letter", legal: "legal", tabloid: "11in 17in" };
const MARGINS = { default: "18mm", minimal: "6mm", none: "0" };

/** Styles for paper: light, no scroll boxes, and nothing that only works on a screen. */
const paperCss = () => `@page{size:${PAPER[pref("printSize")] ?? "A4"}${pref("printLandscape") ? " landscape" : ""};margin:${MARGINS[pref("printMargin")]}}
html,body{background:#fff!important;height:auto!important;min-height:0!important;overflow:visible!important;position:static!important;user-select:text}
body{margin:0;zoom:${pref("printScale") / 100}}
.reader{max-inline-size:none!important;padding:0!important;margin:0!important;min-height:0!important;overflow:visible!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.reader pre{white-space:pre-wrap;overflow-wrap:anywhere}.reader table{display:table}
.reader :is(h1,h2,h3,h4,h5,h6){break-after:avoid}.reader :is(img,svg,pre,tr,.callout){break-inside:avoid}
.reader :is(button,.code-copy,.table-tools,.pdf-embed,iframe,video,audio,.audio-player){display:none!important}`;

/** Print the note as the reading view shows it, on light paper; "Save as PDF" in the print window makes a PDF. */
export async function printNote(path: string): Promise<void> {
  await ensureLoaded(path);
  const { enhance, disposePlayers } = await import("../components/Reader");
  const src = contents[path] ?? "";
  const work = document.createElement("article");
  work.style.cssText = "position:fixed;inset-inline-start:-10000px;top:0;inline-size:760px";
  work.setAttribute("aria-hidden", "true");
  work.setAttribute("data-paper", ""); // diagrams are drawn for light paper
  work.innerHTML = renderMarkdown(src, { breaks: !pref("strictBreaks") });
  document.body.append(work);
  await Promise.race([enhance(work, path), new Promise((r) => setTimeout(r, 8000))]).catch(() => undefined);
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;inset-inline-end:0;bottom:0;width:0;height:0;border:0";
  frame.setAttribute("aria-hidden", "true");
  document.body.append(frame);
  const doc = frame.contentDocument!;
  for (const x of document.querySelectorAll('style, link[rel="stylesheet"]')) doc.head.append(doc.importNode(x, true));
  const style = doc.createElement("style");
  style.textContent = paperCss();
  doc.head.append(style);
  doc.title = noteTitle(path);
  const root = doc.documentElement;
  root.lang = document.documentElement.lang;
  applyToDocument({ ...settings, appearance: { ...settings.appearance, theme: "paper-daylight", lowPowerMode: true } }, root);
  applyPrefsToDocument(root);
  const page = doc.createElement("article");
  page.className = `reader markdown-body ${cssClassesOf(src).join(" ")}`;
  page.dir = "auto";
  if (pref("printTitle")) { const h = doc.createElement("h1"); h.dir = "auto"; h.textContent = noteTitle(path); page.append(h); }
  // The same name written as the note's first heading is not printed twice.
  const first = work.querySelector("h1");
  if (pref("printTitle") && first && first === work.firstElementChild && first.textContent?.trim() === noteTitle(path)) first.remove();
  for (const n of [...work.childNodes]) page.append(doc.importNode(n, true));
  disposePlayers(work);
  work.remove();
  doc.body.append(page);
  await Promise.race([
    Promise.all([
      doc.fonts?.ready,
      ...[...doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].map((l) => l.sheet ? null : new Promise((r) => { l.onload = l.onerror = r; })),
      ...[...doc.images].map((img) => { img.loading = "eager"; return img.decode().catch(() => undefined); }),
    ]),
    new Promise((r) => setTimeout(r, 6000)),
  ]);
  const win = frame.contentWindow!;
  // Some web views go on running while their print window is open, so the page stays until it is closed.
  const done = () => setTimeout(() => frame.remove(), 1000);
  win.addEventListener("afterprint", done, { once: true });
  setTimeout(() => frame.remove(), 10 * 60_000);
  win.focus();
  win.print();
}

export async function exportBackup(): Promise<void> {
  const json = await backend.vaultBackup();
  const name = `${vault()?.meta.name ?? "vault"}-${new Date().toISOString().slice(0, 10)}.json`;
  if (await backend.saveText(name, json, "json")) toast(t("export-done"));
}

export async function exportStandalone(): Promise<void> {
  await loadAllNotes();
  const notes = markdownPaths().map((p) => ({ path: p, content: contents[p] ?? "" }));
  const name = vault()?.meta.name ?? "NoSidian";
  const { buildStandaloneHtml } = await import("../core/utils/standaloneHtml");
  if (await backend.saveText(`${name}.html`, buildStandaloneHtml(notes, name), "html")) toast(t("export-done"));
}

export async function importIntoVault(folder = ""): Promise<void> {
  const added = await backend.importFiles(folder);
  if (!added.length) return;
  await refresh();
  toast(t("import-done", { count: added.length }));
}
