// The personal site: its settings (`.nosidian/site.json`), building it from
// the vault, and sending it to its host.
import { createRoot, createSignal } from "solid-js";
import { backend } from "../backend";
import { buildSite, publishedNotes, type SiteBuild, type SiteFile } from "../core/site/build";
import type { LockedFile } from "../core/site/lock";
import type { SiteConfig } from "../core/site/config";
import { t } from "../i18n";
import { inTauri } from "./backend";
import { contents, ensureLoadedMany, markdownPaths, tree } from "./vault";
import { isMarked, replaceSite, setPublished, siteConfig, siteReady, siteSnapshot, updateSite } from "./siteDoc";

const s = createRoot(() => {
  const [busy, setBusy] = createSignal<"" | "build" | "publish" | "check">("");
  const [last, setLast] = createSignal<PublishResult | null>(null);
  const [check, setCheck] = createSignal<GithubCheck | null>(null);
  const [run, setRun] = createSignal<GithubRun | null>(null);
  return { config: siteConfig, busy, setBusy, last, setLast, check, setCheck, run, setRun };
});

/** Something the GitHub setup check found; `code` names the sentence (site-gh-<code>). */
export interface GithubIssue { code: string; detail: string; fixed: boolean; fixable: boolean }
/** A Pages build on GitHub. `age` is in seconds. */
export interface GithubRun { status: string; conclusion: string | null; age: number; url: string; sha: string }
export interface GithubCheck { repo: string; issues: GithubIssue[]; run: GithubRun | null; at: number }
export interface PublishResult { sent: number; removed: number; unchanged: number; url: string | null; at: number; issues?: GithubIssue[]; run?: GithubRun | null }

/** Issues "Fix it" can put right without asking anything. */
export const AUTO_FIXABLE = new Set(["actions-off", "pages-workflow", "pages-branch", "branch-blocked", "runs-queued", "run-stuck"]);

export { siteConfig, siteSnapshot, siteReady, updateSite, replaceSite, setPublished, isMarked };
export const siteBusy = s.busy;
export const lastPublish = s.last;
export const githubCheck = s.check;
export const githubRun = s.run;

/** Notes that would go on the site now (texts must be loaded). */
export function sitePages(): string[] {
  return publishedNotes(contents, s.config());
}

export async function loadAllNotes(): Promise<void> {
  await ensureLoadedMany(markdownPaths());
}

/** Build the whole site in memory from the open vault. */
export async function build(config = siteSnapshot()): Promise<SiteBuild> {
  await loadAllNotes();
  const notes: Record<string, string> = {};
  for (const p of markdownPaths()) notes[p] = contents[p] ?? "";
  // Images, audio and video are not in the note tree; ask for them too.
  const attachments = await backend.attachments().catch(() => [] as string[]);
  const files = [...new Set([...tree.notes.filter((n) => n.kind !== "markdown").map((n) => n.path), ...attachments])];
  const own = config.code.folder.trim().replace(/^\/+|\/+$/g, "");
  let ownFiles: string[] = [];
  if (own) {
    if (inTauri()) {
      const { invoke } = await import("@tauri-apps/api/core");
      ownFiles = await invoke<string[]>("site_files", { folder: own }).catch(() => []);
    } else {
      const prefix = own.toLowerCase() + "/";
      ownFiles = [...files, ...markdownPaths()].filter((f) => f.toLowerCase().startsWith(prefix));
    }
  }
  const mtimes: Record<string, number> = {};
  for (const n of tree.notes) mtimes[n.path] = n.modified;
  return buildSite({ notes, files, ownFiles, mtimes, config });
}

const ERR: Record<string, string> = {
  "site-empty": "site-err-empty", "site-no-folder": "site-err-folder", "site-folder-in-vault": "site-err-folder-in-vault",
  "site-no-repo": "site-err-repo", "site-no-host": "site-err-host", "site-login-failed": "site-err-login",
  "sync-signed-out": "site-err-signed-out", "site-private-free": "site-err-private-free", "sync-offline": "site-err-offline",
};
export function siteErrorText(e: unknown): string {
  const code = (e as { code?: string })?.code ?? "";
  const detail = String((e as { detail?: string })?.detail ?? (e instanceof Error ? e.message : typeof e === "string" ? e : "")).slice(0, 200);
  const key = ERR[code];
  // The app forgot a sign-in GitHub no longer takes: show "signed out" now.
  if (code === "sync-signed-out") void import("./sync").then((m) => m.refreshSyncInfo()).catch(() => undefined);
  return key ? t(key as "site-err-empty") : `${t("site-err-failed")}${detail ? ` (${detail})` : ""}`;
}

async function lock(b: SiteBuild, cfg: SiteConfig): Promise<LockedFile[]> {
  const { lockSite, newSalt } = await import("../core/site/lock");
  let salt = cfg.lock.salt;
  if (!salt) { salt = newSalt(); updateSite((c) => { c.lock.salt = salt; }); }
  return lockSite(b.files, { password: cfg.lock.password, salt, language: cfg.language, title: cfg.title, accent: cfg.theme.light.secondary, baseUrl: cfg.baseUrl }, (source) => backend.fileRead(source));
}

function toBase64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Zip of the built site, for any host's upload page. */
async function zipSite(files: (SiteFile | LockedFile)[]): Promise<Uint8Array> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  for (const f of files) {
    if ("text" in f) zip.file(f.path, f.text);
    else if ("bytes" in f) zip.file(f.path, f.bytes);
    else zip.file(f.path, await backend.fileRead(f.source).catch(() => new Uint8Array()));
  }
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

/** Build and send the site to the chosen target. `password` is used once and not kept. */
export async function publish(password = ""): Promise<PublishResult | null> {
  if (s.busy()) return null;
  s.setBusy("publish");
  try {
    const cfg = siteSnapshot();
    const b = await build(cfg);
    if (!Object.keys(b.pages).length) throw { code: "site-empty" };
    const d = cfg.deploy;
    // With a password every file is encrypted here, before it leaves.
    const locked = cfg.lock.on && cfg.lock.password ? await lock(b, cfg) : null;
    let result: PublishResult;
    if (d.target === "zip" || !inTauri()) {
      const bytes = await zipSite(locked ?? b.files);
      const ok = await backend.saveBytes(`${slugName(cfg.title)}-site.zip`, bytes, "zip");
      if (!ok) return null;
      result = { sent: b.files.length, removed: 0, unchanged: 0, url: null, at: Date.now() };
    } else {
      if (!inTauri()) throw { code: "site-desktop-only", detail: t("site-err-desktop") };
      const { invoke } = await import("@tauri-apps/api/core");
      const target = targetOf(cfg);
      const files = (locked ?? b.files).map((f) => ("text" in f ? { path: f.path, text: f.text } : "bytes" in f ? { path: f.path, data: toBase64(f.bytes) } : { path: f.path, source: f.source }));
      let r: Omit<PublishResult, "at">;
      try {
        r = await invoke<Omit<PublishResult, "at">>("site_publish", { target, files, password: password || null });
      } catch (e) {
        // A private repository on a free plan: show the "Make it public" button.
        if ((e as { code?: string })?.code === "site-private-free") {
          s.setCheck({ repo: target.repo, issues: [{ code: "private-free", detail: target.repo, fixed: false, fixable: true }], run: null, at: Date.now() });
        }
        throw e;
      }
      result = { ...r, url: r.url ?? (cfg.baseUrl || null), at: Date.now() };
      if (d.target === "github") {
        s.setCheck({ repo: target.repo, issues: r.issues ?? [], run: r.run ?? null, at: Date.now() });
        s.setRun(r.run ?? null);
        followRun();
      }
    }
    s.setLast(result);
    return result;
  } finally {
    s.setBusy("");
  }
}

function targetOf(cfg: SiteConfig) {
  const d = cfg.deploy;
  return {
    kind: d.target,
    folder: d.folder,
    repo: d.github.repo, branch: d.github.branch, domain: d.github.domain,
    host: d.ftp.host, port: d.ftp.port, user: d.target === "webdav" ? d.webdav.user : d.ftp.user, dir: d.target === "webdav" ? d.webdav.dir : d.ftp.dir, secure: d.ftp.secure,
    url: d.webdav.url,
  };
}

/**
 * Looks the GitHub Pages target over (`fix` undefined), or repairs it:
 * "all" makes every safe repair, "make-public" turns a private repository
 * public (only from its own button).
 */
export async function checkGithub(fix?: "all" | "make-public"): Promise<GithubCheck | null> {
  if (!inTauri() || s.busy()) return null;
  const cfg = siteSnapshot();
  if (cfg.deploy.target !== "github" || !cfg.deploy.github.repo.trim()) return null;
  s.setBusy("check");
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    const target = targetOf(cfg);
    const r = fix
      ? await invoke<Omit<GithubCheck, "at">>("site_github_fix", { target, action: fix })
      : await invoke<Omit<GithubCheck, "at">>("site_github_check", { target });
    const c = { ...r, at: Date.now() };
    s.setCheck(c);
    s.setRun(r.run);
    if (r.run && !done(r.run)) followRun();
    return c;
  } finally {
    s.setBusy("");
  }
}

const done = (r: GithubRun) => r.status === "completed";
let following = 0;

/** Follows the newest Pages build until it ends (or 15 minutes pass). */
function followRun() {
  const id = ++following;
  const started = Date.now();
  const tick = async () => {
    if (id !== following) return;
    const cur = s.run();
    if (cur && done(cur)) return;
    if (Date.now() - started > 15 * 60_000) return;
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const r = await invoke<GithubRun | null>("site_github_run", { target: targetOf(siteSnapshot()) });
      if (id !== following) return;
      s.setRun(r);
      // Still queued after a few minutes: look again for the reason.
      const c = s.check();
      if (r && r.status === "queued" && r.age > 180 && c && Date.now() - c.at > 5 * 60_000 && !s.busy()) {
        void checkGithub().catch(() => undefined);
        return;
      }
      if (r && done(r)) return;
    } catch {
      /* offline for a moment: try again on the next tick */
    }
    setTimeout(() => void tick(), 15_000);
  };
  setTimeout(() => void tick(), 10_000);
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
