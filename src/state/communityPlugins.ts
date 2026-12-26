// Plugins and themes made for Obsidian: the lists to pick from, installing
// into `.nosidian/obsidian`, and turning them on. Obsidian's own folder is
// read as well, so what a vault has already shows up here.
import { createRoot, createSignal } from "solid-js";
import { backend } from "../backend";
import { t } from "../i18n";
import { bytesTo64 } from "../lib/base64";
import { loadAllNotes } from "./corpus";
import { appDoc } from "./persist";
import { askConfirm, isMobile, toast } from "./ui";
import { vault } from "./vault";
import { profile } from "./workspace";

export interface Manifest { id: string; name: string; version: string; description?: string; author?: string; authorUrl?: string; minAppVersion?: string; isDesktopOnly?: boolean; dir?: string }
export interface Listed { id: string; name: string; author: string; description: string; repo: string; downloads?: number; updated?: number }
export interface Installed { manifest: Manifest; /** Installed by this app; the others belong to Obsidian. */ ours: boolean }

const OURS = ".nosidian/obsidian/plugins", THEIRS = ".obsidian/plugins";
const LISTS = "https://raw.githubusercontent.com/obsidianmd/obsidian-releases/HEAD/";
const s = createRoot(() => {
  const [installed, setInstalled] = createSignal<Installed[]>([]);
  const [running, setRunning] = createSignal<string[]>([]);
  const [errors, setErrors] = createSignal<Record<string, string>>({});
  const [busy, setBusy] = createSignal<string[]>([]);
  return { installed, setInstalled, running, setRunning, errors, setErrors, busy, setBusy };
});
export const installedPlugins = s.installed;
export const runningPlugins = s.running;
export const pluginErrors = s.errors;
export const pluginBusy = s.busy;

/** Which plugins run, for each vault on this device. A vault that comes from elsewhere starts with none. */
export const pluginChoice = appDoc<{ on: Record<string, string[]>; trusted: string[] }>("obsidian-plugins", () => ({ on: {}, trusted: [] }));
const root = () => vault()?.root ?? "";
export const pluginOn = (id: string): boolean => (pluginChoice.state.on[root()] ?? []).includes(id);
const setOn = (id: string, on: boolean) => pluginChoice.update((d) => { d.on[root()] = [...(d.on[root()] ?? []).filter((x) => x !== id), ...(on ? [id] : [])]; });

const text = (u: Uint8Array) => new TextDecoder().decode(u);
export const readText = async (path: string): Promise<string> => text(await backend.fileRead(path));

/** The newer of two versions like 1.10.2 comes last. */
export function compareVersions(a: string, b: string): number {
  const n = (v: string) => v.replace(/^v/i, "").split(/[.+-]/).map((x) => parseInt(x, 10) || 0);
  const [x, y] = [n(a), n(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}

/** Look at both plugin folders. */
export async function scanPlugins(): Promise<Installed[]> {
  const found = new Map<string, Installed>();
  for (const [dir, ours] of [[THEIRS, false], [OURS, true]] as const) {
    const files = await backend.filesUnder(dir).catch(() => [] as string[]);
    for (const f of files.filter((x) => x.endsWith("/manifest.json") && x.split("/").length === dir.split("/").length + 2)) {
      try {
        const m = JSON.parse(await readText(f)) as Manifest;
        if (m.id && files.includes(f.replace(/manifest\.json$/, "main.js"))) found.set(m.id, { manifest: m, ours });
      } catch { /* not a plugin */ }
    }
  }
  const list = [...found.values()].sort((a, b) => a.manifest.name.localeCompare(b.manifest.name));
  s.setInstalled(list);
  return list;
}

// ---------- running ----------
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
let kit: Promise<{ app: Any; load: typeof import("../obsidian/module"); parts: typeof import("../obsidian/app") }> | null = null;
/** The part of the app that stands in for Obsidian; loaded with the first plugin that is on. */
const obsidianKit = () => (kit ??= (async () => {
  const [load, parts] = await Promise.all([import("../obsidian/module"), import("../obsidian/app")]);
  load.prepareWindow();
  await loadAllNotes();
  const app = parts.startApp();
  queueMicrotask(() => app.workspace.ready());
  return { app, load, parts };
})());
const live = new Map<string, { plugin: Any; style?: HTMLStyleElement }>();
export const runningPlugin = (id: string): Any => live.get(id)?.plugin;

/** Run a script file and get the function it holds. The app's rules allow no other way to run text. */
function runScript(code: string, id: string): Promise<(require: Any, module: Any, exports: Any) => void> {
  return new Promise((resolve, reject) => {
    const key = `__plugin_${Math.random().toString(36).slice(2)}`, w = window as Any;
    const url = URL.createObjectURL(new Blob([`window[${JSON.stringify(key)}]=function(require,module,exports){${code}\n}\n//# sourceURL=plugin:${id}`], { type: "text/javascript" }));
    const el = Object.assign(document.createElement("script"), { src: url });
    let wrong = "";
    const heard = (e: ErrorEvent) => { if (e.filename === url || e.filename === `plugin:${id}`) wrong = e.message; };
    window.addEventListener("error", heard);
    const done = () => {
      window.removeEventListener("error", heard);
      URL.revokeObjectURL(url);
      el.remove();
      const fn = w[key];
      delete w[key];
      if (fn) resolve(fn); else reject(new Error(wrong || "main.js"));
    };
    el.onload = el.onerror = done;
    document.head.append(el);
  });
}

const fail = (id: string, e: unknown) => { console.error(e); s.setErrors({ ...s.errors(), [id]: String((e as Error)?.message ?? e).slice(0, 300) }); };

export async function startPlugin(p: Installed): Promise<boolean> {
  const id = p.manifest.id;
  if (live.has(id)) return true;
  const { [id]: _old, ...rest } = s.errors();
  s.setErrors(rest);
  const { app, load } = await obsidianKit();
  if (live.has(id)) return true;
  const dir = `${p.ours ? OURS : THEIRS}/${id}`;
  // Plugins know their folder by Obsidian's name for it; what they save goes to this app's own.
  const manifest = { ...p.manifest, dir: `${THEIRS}/${id}` };
  const asked = new Set<string>();
  let plugin: Any = null, style: HTMLStyleElement | undefined;
  try {
    const module: Any = { exports: {} };
    const files = await backend.filesUnder(dir);
    const at = (name: string) => files.find((f) => f === `${dir}/${name}`) ?? files.find((f) => f.endsWith(`/${name}`));
    (await runScript(await readText(at("main.js")!), id))(load.requireFor(asked), module, module.exports);
    const Main = module.exports.default ?? module.exports;
    if (typeof Main !== "function") throw new Error("main.js has no plugin");
    plugin = new Main(app, manifest);
    app.plugins.plugins[id] = plugin;
    app.plugins.manifests[id] = manifest;
    app.plugins.enabledPlugins.add(id);
    const css = at("styles.css");
    if (css) { style = Object.assign(document.createElement("style"), { textContent: await readText(css) }); style.dataset.plugin = id; document.head.append(style); }
    // `onload` runs inside, and what it says goes to the person instead of the log alone.
    const onload = plugin.onload.bind(plugin);
    let wait: Any, wrong: unknown;
    plugin.onload = () => { try { wait = onload(); } catch (e) { wrong = e; } };
    plugin.load();
    if (wrong) throw wrong;
    await wait;
    live.set(id, { plugin, style });
    s.setRunning([...live.keys()]);
    return true;
  } catch (e) {
    try { plugin?.unload(); } catch { /* it did not start either */ }
    style?.remove();
    delete app.plugins.plugins[id];
    app.plugins.enabledPlugins.delete(id);
    fail(id, asked.size && /only Obsidian's desktop app/.test(String(e)) ? new Error(t("ob-needs-desktop", { part: [...asked].join(", ") })) : e);
    return false;
  }
}

export async function stopPlugin(id: string): Promise<void> {
  const it = live.get(id);
  if (!it) return;
  live.delete(id);
  try { it.plugin.unload(); } catch (e) { console.error(e); }
  it.style?.remove();
  const { app } = await obsidianKit();
  delete app.plugins.plugins[id];
  app.plugins.enabledPlugins.delete(id);
  s.setRunning([...live.keys()]);
}

const working = async <T>(id: string, fn: () => Promise<T>): Promise<T> => { s.setBusy([...s.busy(), id]); try { return await fn(); } finally { s.setBusy(s.busy().filter((x) => x !== id)); } };

/** Turn a plugin on or off. The first time in a vault, the person says that they trust its plugins. */
export async function switchPlugin(p: Installed, on: boolean): Promise<void> {
  const id = p.manifest.id;
  if (on && !pluginChoice.state.trusted.includes(root())) {
    if (!(await askConfirm(t("ob-trust-title"), t("ob-trust-body"), t("ob-trust-yes"), false))) return;
    pluginChoice.update((d) => { d.trusted = [...d.trusted, root()]; });
  }
  setOn(id, on);
  await working(id, async () => {
    if (!on) { await stopPlugin(id); return; }
    if (await startPlugin(p)) (runningPlugin(id) as Any).onUserEnable?.(); else toast(t("ob-start-failed", { name: p.manifest.name }), true);
  });
}

let startedFor = "";
/** Run the plugins that are on in this vault; called once it is open. */
export async function startPlugins(): Promise<void> {
  if (startedFor === root()) return;
  // Plugins keep notes of the vault they started in, so another vault starts them afresh.
  if (startedFor && live.size) { location.reload(); return; }
  startedFor = root();
  await pluginChoice.load();
  const on = pluginChoice.state.on[root()] ?? [];
  if (!on.length) return;
  for (const p of await scanPlugins()) if (on.includes(p.manifest.id) && !(p.manifest.isDesktopOnly && isMobile())) await startPlugin(p);
  const { app } = await obsidianKit();
  for (const x of [...(profile.topTabs ?? []), ...(profile.rightTabs ?? []), profile.leftTab, profile.rightTab]) if (x?.startsWith("view:")) await app.workspace.restore(x.slice(5), profile.sidePanels?.[x] ?? "right").catch(() => undefined);
  for (const x of profile.openTabs) if (x.startsWith("app:plugin:")) await app.workspace.restore(x.slice(11), "main").catch(() => undefined);
}

// ---------- installing ----------
async function get(url: string): Promise<Uint8Array> {
  const r = await backend.webRequest({ url, method: "GET", headers: {} });
  if (r.status !== 200) throw new Error(`${r.status}`);
  return Uint8Array.from(atob(r.body), (c) => c.charCodeAt(0));
}
export const getText = async (url: string): Promise<string> => text(await get(url));
export const getJson = async <T>(url: string): Promise<T> => JSON.parse(await getText(url)) as T;

let listed: Promise<Listed[]> | null = null;
/** Every plugin in Obsidian's list, the ones people use most first. */
export function listPlugins(): Promise<Listed[]> {
  listed ??= Promise.all([getJson<Listed[]>(`${LISTS}community-plugins.json`), getJson<Record<string, { downloads: number; updated: number }>>(`${LISTS}community-plugin-stats.json`).catch(() => ({}) as Record<string, { downloads: number; updated: number }>)])
    .then(([all, stats]) => all.map((x) => ({ ...x, downloads: stats[x.id]?.downloads ?? 0, updated: stats[x.id]?.updated ?? 0 })).sort((a, b) => b.downloads! - a.downloads!));
  listed.catch(() => { listed = null; });
  return listed;
}

const SAFE_ID = /^[\w.-]+$/, SAFE_REPO = /^[\w.-]+\/[\w.-]+$/;
export const repoUrl = (repo: string) => `https://github.com/${repo}`;
export const raw = (repo: string, file: string) => `https://raw.githubusercontent.com/${repo}/HEAD/${file}`;
export const latestManifest = (repo: string) => getJson<Manifest>(raw(repo, "manifest.json"));

/** Put a plugin's newest release into this app's folder. What it saved stays. */
export async function installPlugin(repo: string, id: string): Promise<boolean> {
  if (!SAFE_ID.test(id) || !SAFE_REPO.test(repo)) return false;
  return working(id, async () => {
    try {
      const m = await latestManifest(repo);
      if (m.id !== id) throw new Error("manifest");
      const from = `https://github.com/${repo}/releases/download/${encodeURIComponent(m.version)}/`;
      const [main, css] = await Promise.all([get(`${from}main.js`), get(`${from}styles.css`).catch(() => null)]);
      // The program goes first, so a stop halfway leaves no plugin that looks whole.
      const old = await backend.filesUnder(`${THEIRS}/${id}`).catch(() => [] as string[]);
      const mine = await backend.filesUnder(`${OURS}/${id}`).catch(() => [] as string[]);
      await backend.fileWrite(`${OURS}/${id}/main.js`, bytesTo64(main));
      if (css) await backend.fileWrite(`${OURS}/${id}/styles.css`, bytesTo64(css));
      // Settings made in Obsidian come along.
      if (old.includes(`${THEIRS}/${id}/data.json`) && !mine.includes(`${OURS}/${id}/data.json`)) await backend.fileWrite(`${OURS}/${id}/data.json`, bytesTo64(await backend.fileRead(`${THEIRS}/${id}/data.json`)));
      await backend.fileWrite(`${OURS}/${id}/manifest.json`, bytesTo64(new TextEncoder().encode(JSON.stringify(m, null, 2))));
      const was = live.has(id);
      if (was) await stopPlugin(id);
      const now = (await scanPlugins()).find((x) => x.manifest.id === id);
      if (was && now) await startPlugin(now);
      return true;
    } catch (e) { console.error(e); return false; }
  });
}

/** Take a plugin that this app installed off the device. */
export async function removePlugin(p: Installed): Promise<void> {
  const id = p.manifest.id;
  if (!p.ours || !(await askConfirm(t("ob-remove-title", { name: p.manifest.name }), t("ob-remove-body"), t("action-delete")))) return;
  setOn(id, false);
  await stopPlugin(id);
  await backend.trash(`${OURS}/${id}`).catch(() => toast(t("menu-failed"), true));
  await scanPlugins();
}

/** The installed plugins that have a newer version, by id. */
export async function findUpdates(): Promise<Record<string, string>> {
  const all = await listPlugins(), out: Record<string, string> = {};
  await Promise.all(s.installed().map(async (p) => {
    const repo = all.find((x) => x.id === p.manifest.id)?.repo;
    const m = repo ? await latestManifest(repo).catch(() => null) : null;
    if (m && compareVersions(m.version, p.manifest.version) > 0) out[p.manifest.id] = m.version;
  }));
  return out;
}
export const repoOf = async (id: string): Promise<string | undefined> => (await listPlugins()).find((x) => x.id === id)?.repo;
