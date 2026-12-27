// Developer extensions (custom CSS, JavaScript plugins in a Web Worker) and
// the MCP bridge that lets local AI clients read and, with approval, edit notes.
import { createRoot, createSignal } from "solid-js";
import { appDoc } from "./persist";
import { createDefaultDeveloperConfig, normalizeDeveloperConfig } from "../core/devExtensions";
import { MCP_PROTOCOL_VERSION, generateMcpToken, runMcpJsonRpc, type McpAccessMode, type McpActivityLog, type McpChangeProposal } from "../core/mcp";
import type { CustomScriptPlugin, DeveloperCustomConfig } from "../core/types";
import { backend } from "../backend";
import { inTauri } from "./backend";
import { corpus, loadAllNotes } from "./corpus";
import { activePath, appendToNote, contents, createNote, ensureLoaded, markdownPaths, openNote, setContent, trashEntry, tree, vault } from "./vault";
import { fitCss } from "../lib/themeCss";
import { toast } from "./ui";
import { t } from "../i18n";

export const dev = appDoc<DeveloperCustomConfig>("developer", () => normalizeDeveloperConfig(createDefaultDeveloperConfig()));

// ---------- Custom CSS ----------
let styleEl: HTMLStyleElement | null = null;
export function applyCustomCss(): void {
  if (typeof document === "undefined") return;
  styleEl ??= Object.assign(document.createElement("style"), { id: "nosidian-user-css" });
  if (!styleEl.isConnected) document.head.append(styleEl);
  const css = dev.state.customCssEnabled ? dev.state.customCss : "";
  styleEl.textContent = css && fitCss(css);
  if (css) void import("../obsidian/skin");
}

// ---------- Snippet folder: every .css / .js file in a vault folder, each on or off ----------
export interface Snippet { name: string; path: string; kind: "css" | "js" }
const snip = createRoot(() => createSignal<Snippet[]>([]));
/** The snippet files found in the chosen folder at the last scan. */
export const snippets = snip[0];
const snippetEls = new Map<string, HTMLStyleElement>();
const ranJs = new Set<string>();

/** List the .css and .js files in the snippet folder (top level and below). */
export async function scanSnippets(): Promise<Snippet[]> {
  const folder = (dev.state.snippetFolder ?? "").replace(/^\/+|\/+$/g, "");
  if (!folder || !vault()) { snip[1]([]); applySnippets(); return []; }
  let files: string[] = [];
  try {
    if (inTauri()) {
      const { invoke } = await import("@tauri-apps/api/core");
      files = await invoke<string[]>("site_files", { folder });
    } else {
      files = (await backend.attachments()).filter((f) => f.startsWith(`${folder}/`));
    }
  } catch { files = []; }
  const list = files
    .filter((f) => /\.(css|js)$/i.test(f))
    .map((f) => ({ path: f, name: f.slice(folder.length + 1), kind: (/\.css$/i.test(f) ? "css" : "js") as Snippet["kind"] }))
    .sort((a, b) => a.name.localeCompare(b.name));
  snip[1](list);
  await applySnippets();
  return list;
}

const readText = async (path: string) => new TextDecoder().decode(await backend.fileRead(path));

/** Put the CSS snippets that are on into the page and take off the rest; run JS snippets that were just turned on. */
export async function applySnippets(): Promise<void> {
  if (typeof document === "undefined") return;
  const on = dev.state.snippetsOn ?? {};
  const live = new Set<string>();
  for (const s of snippets()) {
    if (!on[s.name]) continue;
    if (s.kind === "css") {
      live.add(s.path);
      let el = snippetEls.get(s.path);
      if (!el) { el = Object.assign(document.createElement("style"), { className: "nosidian-snippet" }); el.dataset.snippet = s.name; snippetEls.set(s.path, el); }
      try { await import("../obsidian/skin"); el.textContent = fitCss(await readText(s.path)); } catch { el.textContent = ""; }
      // Snippets come after the app's own styles and the custom CSS box, so they win.
      document.head.append(el);
    } else if (!ranJs.has(s.path)) {
      ranJs.add(s.path);
      try {
        const code = await readText(s.path);
        void runPlugin({ id: `snippet:${s.name}`, name: s.name, enabled: true, runOnStartup: true, code });
      } catch { /* unreadable file: skip */ }
    }
  }
  for (const [path, el] of snippetEls) if (!live.has(path)) { el.remove(); snippetEls.delete(path); }
  for (const path of [...ranJs]) if (!snippets().some((s) => s.path === path && on[s.name])) ranJs.delete(path);
}

/** Snippets stay after a theme that was put on later. */
export async function raiseSnippets(): Promise<void> {
  if (styleEl?.isConnected) document.head.append(styleEl);
  for (const s of snippets()) { const el = snippetEls.get(s.path); if (el) document.head.append(el); }
}

export function setSnippetOn(name: string, v: boolean): void {
  dev.update((d) => { d.snippetsOn = { ...(d.snippetsOn ?? {}), [name]: v }; });
  void applySnippets();
}

/** Make a new empty CSS snippet in the folder and list it. */
export async function newSnippet(name: string): Promise<void> {
  const folder = (dev.state.snippetFolder ?? "").replace(/^\/+|\/+$/g, "");
  if (!folder) return;
  const taken = new Set(snippets().map((s) => s.name.toLowerCase()));
  let file = `${name}.css`;
  for (let i = 2; taken.has(file.toLowerCase()); i++) file = `${name} ${i}.css`;
  await backend.fileWrite(`${folder}/${file}`, btoa("/* NoSidian snippet */\n"));
  await scanSnippets();
}

// ---------- JavaScript plugins (isolated in a Worker) ----------
const PRELUDE = `
const __snap = { vault: "", notes: [], active: null };
const __logs = [];
const __post = (type, payload) => postMessage({ type, payload });
const console = {
  log: (...a) => __post("log", a.map(String).join(" ")),
  info: (...a) => __post("log", "[info] " + a.map(String).join(" ")),
  warn: (...a) => __post("log", "[warn] " + a.map(String).join(" ")),
  error: (...a) => __post("log", "[error] " + a.map(String).join(" ")),
};
const nosidian = Object.freeze({
  getVaultName: () => __snap.vault,
  getNotesCount: () => __snap.notes.length,
  listNotes: () => __snap.notes.map((n) => ({ ...n })),
  getActiveNote: () => (__snap.active ? { ...__snap.active } : null),
  openNote: (path) => __post("open", String(path)),
  createNote: (path, content) => __post("create", { path: String(path), content: String(content ?? "") }),
  updateActiveNote: (content) => __post("update", String(content)),
  appendToNote: (path, text) => __post("append", { path: String(path), text: String(text) }),
  showToast: (msg) => __post("toast", String(msg)),
  setCssVar: (name, value) => __post("css", { name: String(name), value: String(value) }),
});
self.onmessage = async (e) => {
  Object.assign(__snap, e.data);
  try { await (async () => { "use strict";
`;
const POSTLUDE = `
  })(); __post("done", null); } catch (err) { __post("error", String(err && err.message || err)); }
};`;

const logs = createRoot(() => createSignal<Record<string, string[]>>({}));
export const pluginLogs = logs[0];

const running = createRoot(() => createSignal<Record<string, boolean>>({}));
/** Whether a plugin is running right now. */
export const pluginRunning = (id: string) => !!running[0]()[id];

/** Run a plugin by id (from the ribbon or a home widget). Resolves when it finishes. */
export function runPluginById(id: string): Promise<void> {
  const p = dev.state.scripts.find((x) => x.id === id);
  if (!p || !p.enabled || pluginRunning(id)) return Promise.resolve();
  return runPlugin(JSON.parse(JSON.stringify(p)) as CustomScriptPlugin);
}

/** Run a plugin in its Worker. Resolves when it finishes, fails or times out. */
export async function runPlugin(p: CustomScriptPlugin): Promise<void> {
  running[1]((r) => ({ ...r, [p.id]: true }));
  try { await loadAllNotes(); } catch { /* run with what is loaded */ }
  let resolve!: () => void;
  const ended = new Promise<void>((r) => { resolve = r; });
  const lines: string[] = [];
  const blob = new Blob([PRELUDE, p.code, POSTLUDE], { type: "text/javascript" });
  const url = URL.createObjectURL(blob);
  const worker = new Worker(url);
  let finished = false;
  const finish = (err?: string) => {
    if (finished) return;
    finished = true;
    worker.terminate();
    URL.revokeObjectURL(url);
    clearTimeout(timer);
    if (err) lines.push(`[Error] ${err}`);
    logs[1]((l) => ({ ...l, [p.id]: lines }));
    dev.update((d) => { const x = d.scripts.find((s) => s.id === p.id); if (x) { x.lastRunAt = Date.now(); x.lastError = err; } });
    running[1]((r) => ({ ...r, [p.id]: false }));
    resolve();
  };
  const timer = setTimeout(() => finish(t("plugin-timeout")), 10_000);
  worker.onmessage = (e: MessageEvent<{ type: string; payload: unknown }>) => {
    const { type, payload } = e.data;
    const active = activePath();
    switch (type) {
      case "log": lines.push(String(payload)); break;
      case "toast": toast(String(payload)); break;
      case "open": openNote(String(payload)); break;
      case "create": { const { path, content } = payload as { path: string; content: string }; const clean = path.replace(/\.md$/i, ""); void createNote(clean.split("/").pop()!, clean.includes("/") ? clean.slice(0, clean.lastIndexOf("/")) : undefined, content); break; }
      case "update": if (active && !active.startsWith("app:")) setContent(active, String(payload)); break;
      case "append": { const { path, text } = payload as { path: string; text: string }; void appendToNote(path.endsWith(".md") ? path : `${path}.md`, text); break; }
      case "css": { const { name, value } = payload as { name: string; value: string }; if (name.startsWith("--")) document.documentElement.style.setProperty(name, value); break; }
      case "done": finish(); break;
      case "error": finish(String(payload)); break;
    }
  };
  worker.onerror = (e) => { e.preventDefault(); finish(e.message); };
  const active = activePath();
  worker.postMessage({
    vault: vault()?.meta.name ?? "",
    notes: corpus().map((n) => ({ path: n.path, content: n.content, starred: n.starred, updatedAt: n.updatedAt })),
    active: active && contents[active] !== undefined ? { path: active, content: contents[active], starred: false } : null,
  });
  return ended;
}

export function runStartupPlugins(): void {
  for (const p of dev.state.scripts) if (p.enabled && p.runOnStartup) void runPlugin(p);
}

// ---------- MCP bridge ----------
export interface McpSettings { enabled: boolean; mode: McpAccessMode; autoApplyChanges: boolean; token: string; port: number }
export const mcp = appDoc<McpSettings>("mcp", () => ({ enabled: false, mode: "read-only", autoApplyChanges: false, token: generateMcpToken(), port: 27124 }));

const rt = createRoot(() => {
  const [status, setStatus] = createSignal<"off" | "running" | "error">("off");
  const [error, setError] = createSignal("");
  const [boundPort, setBoundPort] = createSignal(0);
  const [activity, setActivity] = createSignal<McpActivityLog[]>([]);
  const [proposals, setProposals] = createSignal<McpChangeProposal[]>([]);
  return { status, setStatus, error, setError, boundPort, setBoundPort, activity, setActivity, proposals, setProposals };
});
export const mcpStatus = rt.status;
export const mcpError = rt.error;
export const mcpActivity = rt.activity;
export const mcpProposals = rt.proposals;
export const mcpEndpoint = () => `http://127.0.0.1:${rt.boundPort() || mcp.state.port}/mcp`;
export { MCP_PROTOCOL_VERSION };

/** Apply an AI change. Returns false when the vault moved on since it was proposed, so nothing is lost. */
async function applyProposal(p: McpChangeProposal): Promise<boolean> {
  const exists = markdownPaths().includes(p.path);
  if (p.action === "create") {
    if (exists) return false;
    const clean = p.path.replace(/\.md$/i, "");
    await createNote(clean.split("/").pop()!, clean.includes("/") ? clean.slice(0, clean.lastIndexOf("/")) : undefined, p.newContent ?? "", false);
    return true;
  }
  if (!exists) return false;
  await ensureLoaded(p.path);
  if (p.previousContent !== undefined && (contents[p.path] ?? "") !== p.previousContent) return false;
  if (p.action === "delete") await trashEntry(p.path);
  else setContent(p.path, p.newContent ?? "");
  return true;
}

export async function decideProposal(id: string, approve: boolean): Promise<void> {
  const p = rt.proposals().find((x) => x.id === id);
  if (!p) return;
  const ok = approve ? await applyProposal(p) : true;
  rt.setProposals((l) => l.filter((x) => x.id !== id));
  toast(!ok ? t("mcp-stale", { path: p.path }) : approve ? t("mcp-applied", { path: p.path }) : t("mcp-rejected", { path: p.path }), !ok);
}

let unlisten: (() => void) | null = null;
async function onRequest(id: number, body: string, client: string) {
  let reply = "";
  try {
    await loadAllNotes();
    const parsed = JSON.parse(body) as unknown;
    const batch = Array.isArray(parsed) ? parsed : [parsed];
    const out: unknown[] = [];
    for (const req of batch) {
      const { response, log } = runMcpJsonRpc(req, {
        vaultName: vault()?.meta.name ?? "",
        notes: corpus().map((n) => ({ ...n })),
        folders: [...tree.folders],
        mode: mcp.state.mode,
        autoApplyChanges: mcp.state.autoApplyChanges,
        onApplyWrite: (proposal, now) => {
          const withClient = { ...proposal, clientName: client.slice(0, 60) };
          if (now) void applyProposal(withClient).then((ok) => { if (!ok) toast(t("mcp-stale", { path: proposal.path }), true); });
          else { rt.setProposals((l) => [withClient, ...l].slice(0, 50)); toast(t("mcp-proposal", { path: proposal.path })); }
        },
      });
      if (log) rt.setActivity((l) => [{ ...log, id: `${Date.now()}-${Math.random()}`, timestamp: Date.now() }, ...l].slice(0, 100));
      // Notifications (no id) get no response body.
      if (req && typeof req === "object" && "id" in (req as object)) out.push(response);
    }
    reply = out.length ? JSON.stringify(Array.isArray(parsed) ? out : out[0]) : "";
  } catch {
    reply = JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  }
  await backend.mcpRespond(id, reply).catch(() => undefined);
}

export async function syncMcp(): Promise<void> {
  if (!inTauri()) return;
  const want = mcp.state.enabled && mcp.state.mode !== "off";
  if (!want) {
    if (rt.status() === "running") await backend.mcpStop().catch(() => undefined);
    unlisten?.(); unlisten = null;
    rt.setStatus("off");
    return;
  }
  try {
    if (rt.status() === "running" && rt.boundPort() !== mcp.state.port) await backend.mcpStop().catch(() => undefined);
    // A just-stopped listener can hold the port for a moment; retry once.
    const port = await backend.mcpStart(mcp.state.port, mcp.state.token)
      .catch(() => new Promise((r) => setTimeout(r, 300)).then(() => backend.mcpStart(mcp.state.port, mcp.state.token)));
    rt.setBoundPort(port);
    if (!unlisten) {
      const { listen } = await import("@tauri-apps/api/event");
      unlisten = await listen<{ id: number; body: string; client: string }>("mcp-request", (e) => void onRequest(e.payload.id, e.payload.body, e.payload.client));
    }
    rt.setStatus("running");
    rt.setError("");
  } catch (e) {
    rt.setStatus("error");
    rt.setError(String((e as { detail?: string })?.detail ?? e));
  }
}

export function regenerateToken(): void {
  mcp.update((m) => { m.token = generateMcpToken() + generateMcpToken().slice(8); });
}
