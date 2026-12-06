// The personal site: its settings (`.nosidian/site.json`), building it from
// the vault, and sending it to its host.
import { createMemo, createRoot, createSignal } from "solid-js";
import { backend } from "../backend";
import { buildSite, publishedNotes, type SiteBuild } from "../core/site/build";
import { normalizeSite, type SiteConfig } from "../core/site/config";
import { setProp } from "../lib/frontmatter";
import { t } from "../i18n";
import { inTauri } from "./backend";
import { vaultDoc } from "./persist";
import { contents, ensureLoadedMany, markdownPaths, setContent, tree, vault } from "./vault";

const doc = vaultDoc<SiteConfig>("site", () => ({ ...normalizeSite({}), title: "" }));

const s = createRoot(() => {
  const config = createMemo(() => normalizeSite(JSON.parse(JSON.stringify(doc.state)), vault()?.meta.name));
  const [busy, setBusy] = createSignal<"" | "build" | "publish">("");
  const [last, setLast] = createSignal<PublishResult | null>(null);
  return { config, busy, setBusy, last, setLast };
});

export interface PublishResult { sent: number; removed: number; unchanged: number; url: string | null; at: number }

export const siteConfig = s.config;
export const siteReady = doc.ready;
export const siteBusy = s.busy;
export const lastPublish = s.last;

export function updateSite(fn: (c: SiteConfig) => void): void {
  const next = JSON.parse(JSON.stringify(s.config())) as SiteConfig;
  fn(next);
  doc.replace(normalizeSite(next, vault()?.meta.name));
}

export function replaceSite(next: SiteConfig): void {
  doc.replace(normalizeSite(next, vault()?.meta.name));
}

/** Notes that would go on the site now (texts must be loaded). */
export function sitePages(): string[] {
  return publishedNotes(contents, s.config());
}

/** Mark a note for the site (or take it off) with `publish:` in its properties. */
export async function setPublished(path: string, on: boolean): Promise<void> {
  await ensureLoadedMany([path]);
  setContent(path, setProp(contents[path] ?? "", "publish", on ? "true" : "false"));
}

export async function loadAllNotes(): Promise<void> {
  await ensureLoadedMany(markdownPaths());
}

/** Build the whole site in memory from the open vault. */
export async function build(config = s.config()): Promise<SiteBuild> {
  await loadAllNotes();
  const notes: Record<string, string> = {};
  for (const p of markdownPaths()) notes[p] = contents[p] ?? "";
  const files = tree.notes.filter((n) => n.kind !== "markdown").map((n) => n.path);
  const mtimes: Record<string, number> = {};
  for (const n of tree.notes) mtimes[n.path] = n.modified;
  return buildSite({ notes, files, mtimes, config });
}

const ERR: Record<string, string> = {
  "site-empty": "site-err-empty", "site-no-folder": "site-err-folder", "site-folder-in-vault": "site-err-folder-in-vault",
  "site-no-repo": "site-err-repo", "site-no-host": "site-err-host", "site-login-failed": "site-err-login",
  "sync-signed-out": "site-err-signed-out", "sync-offline": "site-err-offline",
};
export function siteErrorText(e: unknown): string {
  const code = (e as { code?: string })?.code ?? "";
  const detail = String((e as { detail?: string })?.detail ?? (e instanceof Error ? e.message : typeof e === "string" ? e : "")).slice(0, 200);
  const key = ERR[code];
  return key ? t(key as "site-err-empty") : `${t("site-err-failed")}${detail ? ` (${detail})` : ""}`;
}

/** Zip of the built site, for any host's upload page. */
async function zipSite(b: SiteBuild): Promise<Uint8Array> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  for (const f of b.files) {
    if ("text" in f) zip.file(f.path, f.text);
    else zip.file(f.path, await backend.fileRead(f.source).catch(() => new Uint8Array()));
  }
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

/** Build and send the site to the chosen target. `password` is used once and not kept. */
export async function publish(password = ""): Promise<PublishResult | null> {
  if (s.busy()) return null;
  s.setBusy("publish");
  try {
    const cfg = s.config();
    const b = await build(cfg);
    if (!Object.keys(b.pages).length) throw { code: "site-empty" };
    const d = cfg.deploy;
    let result: PublishResult;
    if (d.target === "zip" || !inTauri()) {
      const bytes = await zipSite(b);
      const ok = await backend.saveBytes(`${slugName(cfg.title)}-site.zip`, bytes, "zip");
      if (!ok) return null;
      result = { sent: b.files.length, removed: 0, unchanged: 0, url: null, at: Date.now() };
    } else {
      if (!inTauri()) throw { code: "site-desktop-only", detail: t("site-err-desktop") };
      const { invoke } = await import("@tauri-apps/api/core");
      const target = {
        kind: d.target,
        folder: d.folder,
        repo: d.github.repo, branch: d.github.branch, domain: d.github.domain,
        host: d.ftp.host, port: d.ftp.port, user: d.target === "webdav" ? d.webdav.user : d.ftp.user, dir: d.target === "webdav" ? d.webdav.dir : d.ftp.dir, secure: d.ftp.secure,
        url: d.webdav.url,
      };
      const files = b.files.map((f) => ("text" in f ? { path: f.path, text: f.text } : { path: f.path, source: f.source }));
      const r = await invoke<{ sent: number; removed: number; unchanged: number; url: string | null }>("site_publish", { target, files, password: password || null });
      result = { ...r, url: r.url ?? (cfg.baseUrl || null), at: Date.now() };
    }
    s.setLast(result);
    return result;
  } finally {
    s.setBusy("");
  }
}

function slugName(s: string): string {
  return s.trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "site";
}

// ---------- Quartz import ----------

/** Read the parts of a Quartz 4 `quartz.config.ts` (and optionally `quartz.layout.ts`) that map onto site settings. */
export function importQuartz(cfg: SiteConfig, configTs: string, layoutTs = ""): SiteConfig {
  const next = JSON.parse(JSON.stringify(cfg)) as SiteConfig;
  const str = (key: string, src = configTs) => new RegExp(`${key}\\s*:\\s*["'\`]([^"'\`]*)["'\`]`).exec(src)?.[1];
  const title = str("pageTitle");
  if (title) next.title = title;
  const locale = str("locale");
  if (locale) next.language = locale.split("-")[0] === "pt" ? "pt-BR" : locale.split("-")[0];
  const base = str("baseUrl");
  if (base) next.baseUrl = /^https?:/.test(base) ? base : `https://${base}/`;
  const ignore = /ignorePatterns\s*:\s*\[([^\]]*)\]/.exec(configTs)?.[1];
  if (ignore) next.selection.ignore = [...ignore.matchAll(/["'`]([^"'`]+)["'`]/g)].map((m) => m[1]).filter((x) => !x.startsWith("."));
  const typo = /typography\s*:\s*\{([^}]*)\}/.exec(configTs)?.[1] ?? "";
  for (const k of ["header", "body", "code"] as const) {
    const v = str(k, typo);
    if (v) next.theme.fonts[k === "header" ? "heading" : k] = v === "Source Sans Pro" ? "Source Sans 3" : v;
  }
  const palette = (mode: "lightMode" | "darkMode") => {
    const block = new RegExp(`${mode}\\s*:\\s*\\{([^}]*)\\}`).exec(configTs)?.[1] ?? "";
    for (const k of Object.keys(next.theme.light) as (keyof SiteConfig["theme"]["light"])[]) {
      const v = str(k, block);
      if (v) next.theme[mode === "lightMode" ? "light" : "dark"][k] = v;
    }
  };
  palette("lightMode");
  palette("darkMode");
  next.theme.preset = "custom";
  next.theme.googleFonts = !/fontOrigin\s*:\s*["']local/.test(configTs);
  if (/enablePopovers\s*:\s*false/.test(configTs)) next.features.popovers = false;
  const footer = /links\s*:\s*\{([\s\S]*?)\}/.exec(layoutTs)?.[1];
  if (footer) {
    next.footer.links = [...footer.matchAll(/["']?([^"'\n:]+?)["']?\s*:\s*["']([^"']+)["']/g)].map((m) => ({ label: m[1].trim(), url: m[2] }));
  }
  return next;
}
