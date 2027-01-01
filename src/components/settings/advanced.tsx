// Settings sections for Phase 3–8 features: editor extras, history, the
// companion, the MCP bridge, custom CSS, JavaScript plugins and the shell.
import { shortPath } from "../../lib/shortPath";
import { For, Show, createEffect, createSignal } from "solid-js";
import { Copy, FileCode, FolderOpen, FolderPlus, LayoutDashboard, Paintbrush, Play, Plus, RefreshCw, Trash2 } from "lucide-solid";
import { backend } from "../../backend";
import { createFolder, tree } from "../../state/vault";
import { Dynamic } from "solid-js/web";
import { ENTRY_ICONS } from "../EntryStyle";
import { addWidget } from "../../state/dashboard";
import { t } from "../../i18n";
import { pref, setPref, type Prefs } from "../../state/prefs";
import { settings, updateSettings } from "../../state/settings";
import { dev, applyCustomCss, newSnippet, scanSnippets, setSnippetOn, snippets, decideProposal, mcp, mcpActivity, mcpEndpoint, mcpError, mcpProposals, mcpStatus, pluginLogs, pluginRunning, regenerateToken, runPluginById } from "../../state/devtools";
import { DEVELOPER_CSS_PRESETS } from "../../core/devExtensions";
import { buildClaudeCodeCommand, buildClaudeDesktopConfigSnippet, buildCursorSnippet, buildDirectHttpMcpSnippet, buildVsCodeSnippet, type McpAccessMode } from "../../core/mcp";
import { exportBackup, exportStandalone, importIntoVault } from "../../state/export";
import { isMobile, toast } from "../../state/ui";
import { inTauri } from "../../state/backend";
import { Toggle } from "../controls";
import { openImport } from "../../state/dialogs";
import { askObsidian } from "../ObsidianDialog";
import { PetModelControls, openPetStudio } from "../pet/PetCard";

export function PrefToggle(props: { k: { [K in keyof Prefs]: Prefs[K] extends boolean ? K : never }[keyof Prefs]; label: string; hint?: string }) {
  return <Toggle label={props.label} hint={props.hint} checked={pref(props.k) as boolean} onChange={(v) => setPref(props.k, v as never)} />;
}

const copy = (text: string) => void navigator.clipboard?.writeText(text).then(() => toast(t("copied")));

export function PetSettings() {
  return (
    <div class="stack">
      <Toggle label={t("onboarding-pet")} checked={settings.petEnabled} onChange={(v) => updateSettings((c) => { c.petEnabled = v; })} />
      <PrefToggle k="petFloating" label={t("pet-floating")} />
      <PrefToggle k="petAlwaysMoves" label={t("pet-always-moves")} hint={t("pet-always-moves-help")} />
      <PrefToggle k="petTalk" label={t("pet-talk")} hint={t("pet-talk-help")} />
      <button class="btn" onClick={openPetStudio}>{t("pet-open")}</button>
      <h3 class="set-sub">{t("pet-model-title")}</h3>
      <PetModelControls />
    </div>
  );
}

type McpClient = "desktop" | "code" | "cursor" | "vscode" | "http";
const MCP_CLIENTS: McpClient[] = ["desktop", "code", "cursor", "vscode", "http"];
const MCP_EXAMPLES = ["mcp-example-1", "mcp-example-2", "mcp-example-3", "mcp-example-4", "mcp-example-5"] as const;

/** Step-by-step connection for common AI clients, with a ready-to-paste config and example requests. */
function McpConnectGuide() {
  const [client, setClient] = createSignal<McpClient>("desktop");
  const snippet = () => {
    const url = mcpEndpoint(), token = mcp.state.token;
    switch (client()) {
      case "desktop": return buildClaudeDesktopConfigSnippet(url, token);
      case "code": return buildClaudeCodeCommand(url, token);
      case "cursor": return buildCursorSnippet(url, token);
      case "vscode": return buildVsCodeSnippet(url, token);
      default: return buildDirectHttpMcpSnippet(url, token);
    }
  };
  return (
    <div class="mcp-guide stack">
      <h3 class="section-title">{t("mcp-connect-title")}</h3>
      <div class="chip-row" role="tablist" aria-label={t("mcp-connect-title")}>
        <For each={MCP_CLIENTS}>{(c) => <button class="chip" role="tab" aria-selected={client() === c} onClick={() => setClient(c)}>{t(`mcp-client-${c}`)}</button>}</For>
      </div>
      <ol class="mcp-steps">
        <li>{t(`mcp-step-${client()}`)}</li>
        <li>{t("mcp-step-paste")}</li>
        <li>{t("mcp-step-restart")}</li>
      </ol>
      <div class="code-box">
        <pre dir="ltr">{snippet().replace(mcp.state.token, `${mcp.state.token.slice(0, 12)}…`)}</pre>
        <button class="btn sm" onClick={() => copy(snippet())}><Copy />{t("action-copy")}</button>
      </div>
      <p class="hint">{t("mcp-token-hint")}</p>
      <h3 class="section-title">{t("mcp-examples-title")}</h3>
      <ul class="mcp-examples">
        <For each={MCP_EXAMPLES}>{(k) => <li><button class="btn ghost sm" title={t("action-copy")} onClick={() => copy(t(k))}><Copy /></button><span>{t(k)}</span></li>}</For>
      </ul>
    </div>
  );
}

export function McpSettings() {
  const set = (fn: (m: typeof mcp.state) => void) => mcp.update(fn);
  return (
    <div class="stack">
      <Show when={inTauri()} fallback={<p class="hint">{t("mcp-desktop-only")}</p>}>
        <Toggle label={t("mcp-enable")} hint={t("mcp-enable-hint")} checked={mcp.state.enabled} onChange={(v) => set((m) => { m.enabled = v; })} />
        <p class="hint" role="status">{mcpStatus() === "running" ? t("mcp-running", { url: mcpEndpoint() }) : mcpStatus() === "error" ? t("mcp-error", { detail: mcpError() }) : t("mcp-stopped")}</p>
        <label class="field"><span>{t("mcp-access")}</span>
          <select class="select" value={mcp.state.mode} onChange={(e) => { const v = e.currentTarget.value as McpAccessMode; set((m) => { m.mode = v; }); }}>
            <option value="read-only">{t("mcp-read-only")}</option>
            <option value="read-write">{t("mcp-read-write")}</option>
          </select>
        </label>
        <Show when={mcp.state.mode === "read-write"}>
          <Toggle label={t("mcp-auto-apply")} hint={t("mcp-auto-apply-hint")} checked={mcp.state.autoApplyChanges} onChange={(v) => set((m) => { m.autoApplyChanges = v; })} />
        </Show>
        <label class="field inline"><span>{t("mcp-port")}</span><input class="input sm num" type="number" min="1024" max="65535" value={mcp.state.port} onChange={(e) => { const v = Number(e.currentTarget.value) || 27124; set((m) => { m.port = v; }); }} /></label>
        <div class="row wrap">
          <code class="token">{mcp.state.token.slice(0, 12)}…</code>
          <button class="btn sm" onClick={() => copy(mcp.state.token)}><Copy />{t("mcp-copy-token")}</button>
          <button class="btn sm" onClick={regenerateToken}><RefreshCw />{t("mcp-new-token")}</button>
        </div>
        <McpConnectGuide />
        <Show when={mcpProposals().length}>
          <h3 class="section-title">{t("mcp-pending")}</h3>
          <For each={mcpProposals()}>
            {(p) => (
              <div class="card glass-soft stack">
                <strong>{t(`mcp-action-${p.action}`)}: {p.path}</strong>
                <span class="muted sm">{p.summary}{p.clientName ? ` · ${p.clientName}` : ""}</span>
                <Show when={p.newContent}><pre class="mcp-preview" dir="auto">{p.newContent!.slice(0, 1200)}</pre></Show>
                <div class="row"><button class="btn sm primary" onClick={() => void decideProposal(p.id, true)}>{t("mcp-approve")}</button><button class="btn sm" onClick={() => void decideProposal(p.id, false)}>{t("mcp-reject")}</button></div>
              </div>
            )}
          </For>
        </Show>
        <Show when={mcpActivity().length}>
          <h3 class="section-title">{t("mcp-activity")}</h3>
          <ul class="list compact"><For each={mcpActivity().slice(0, 20)}>{(a) => <li classList={{ warn: !a.ok }}><span class="muted sm">{new Date(a.timestamp).toLocaleTimeString()}</span> {a.tool ?? a.method} {a.path ?? ""}</li>}</For></ul>
        </Show>
      </Show>
    </div>
  );
}

export function CssSettings() {
  return (
    <div class="stack">
      <Toggle label={t("dev-css-enable")} checked={dev.state.customCssEnabled} onChange={(v) => { dev.update((d) => { d.customCssEnabled = v; }); applyCustomCss(); }} />
      <div class="row wrap">
        <For each={DEVELOPER_CSS_PRESETS}>{(p) => <button class="chip" onClick={() => { dev.update((d) => { d.customCss = p.css; }); applyCustomCss(); }}>{p.name}</button>}</For>
      </div>
      <textarea class="input code" dir="ltr" rows="10" aria-label={t("dev-css")} spellcheck={false} value={dev.state.customCss} onInput={(e) => { const v = e.currentTarget.value; dev.update((d) => { d.customCss = v; }); applyCustomCss(); }} />
    </div>
  );
}

/** A vault folder of .css and .js files, each listed with its own switch (like Obsidian's CSS snippets). */
export function SnippetSettings() {
  const folders = () => [...tree.folders].sort();
  const folder = () => dev.state.snippetFolder ?? "";
  const setFolder = (f: string) => dev.update((d) => { d.snippetFolder = f || undefined; });
  const makeFolder = async () => {
    const name = "Snippets";
    if (!tree.folders.includes(name)) await createFolder(name);
    setFolder(name);
  };
  return (
    <div class="stack snippets">
      <div class="set-block-head"><span>{t("dev-snippets")}</span></div>
      <p class="hint">{t("dev-snippets-hint")}</p>
      <div class="set-row">
        <label class="set-label" for="snip-folder"><span>{t("dev-snippets-folder")}</span></label>
        <div class="set-control row">
          <select id="snip-folder" class="select" value={folder()} onChange={(e) => setFolder(e.currentTarget.value)}>
            <option value="">{t("dev-snippets-none")}</option>
            <For each={folders()}>{(f) => <option value={f}>{shortPath(f)}</option>}</For>
          </select>
          <Show when={!folder()}>
            <button class="btn sm" onClick={() => void makeFolder()}><FolderPlus />{t("dev-snippets-make")}</button>
          </Show>
        </div>
      </div>
      <Show when={folder()}>
        <div class="snippet-bar">
          <span class="muted">{t("dev-snippets-count", { count: snippets().length })}</span>
          <span class="tb-fill" />
          <button class="icon-btn sm" title={t("dev-snippets-reload")} aria-label={t("dev-snippets-reload")} onClick={() => void scanSnippets()}><RefreshCw /></button>
          <Show when={inTauri()}>
            <button class="icon-btn sm" title={t("dev-snippets-open")} aria-label={t("dev-snippets-open")} onClick={() => void backend.revealInOs(folder())}><FolderOpen /></button>
          </Show>
          <button class="btn sm" onClick={() => void newSnippet(t("dev-snippets-new-name"))}><Plus />{t("dev-snippets-new")}</button>
        </div>
        <Show when={snippets().length} fallback={<p class="empty snippet-empty">{t("dev-snippets-empty", { folder: folder() })}</p>}>
          <ul class="snippet-list">
            <For each={snippets()}>
              {(sn) => (
                <li class="snippet-item">
                  <span class="snippet-kind" data-kind={sn.kind}>{sn.kind === "css" ? <Paintbrush aria-hidden="true" /> : <FileCode aria-hidden="true" />}</span>
                  <span class="snippet-name" dir="auto" title={sn.path}>{sn.name}</span>
                  <span class="snippet-tag">{sn.kind.toUpperCase()}</span>
                  <label class="toggle snippet-switch">
                    <span class="sr-only">{sn.name}</span>
                    <input type="checkbox" role="switch" checked={!!dev.state.snippetsOn?.[sn.name]} onChange={(e) => setSnippetOn(sn.name, e.currentTarget.checked)} />
                  </label>
                </li>
              )}
            </For>
          </ul>
        </Show>
        <p class="hint">{t("dev-snippets-js-hint")}</p>
      </Show>
    </div>
  );
}

export function PluginSettings() {
  const [openId, setOpenId] = createSignal<string | null>(null);
  const upd = (id: string, fn: (p: (typeof dev.state.scripts)[number]) => void) => dev.update((d) => { const p = d.scripts.find((x) => x.id === id); if (p) fn(p); });
  return (
    <div class="stack">
      <p class="hint">{t("dev-plugins-hint")}</p>
      <For each={dev.state.scripts}>
        {(p) => (
          <div class="card glass-soft stack">
            <div class="row">
              <input class="input sm" style={{ flex: "1 1 auto", "min-inline-size": "0" }} dir="auto" value={p.name} aria-label={t("dev-plugin-name")} onChange={(e) => { const v = e.currentTarget.value; upd(p.id, (x) => { x.name = v; }); }} />
              <button class="icon-btn sm" aria-label={t("action-delete")} onClick={() => dev.update((d) => { d.scripts = d.scripts.filter((x) => x.id !== p.id); })}><Trash2 /></button>
            </div>
            <div class="row wrap">
              <label class="check"><input type="checkbox" checked={p.enabled} onChange={(e) => { const v = e.currentTarget.checked; upd(p.id, (x) => { x.enabled = v; }); }} />{t("dev-plugin-enabled")}</label>
              <label class="check"><input type="checkbox" checked={!!p.runOnStartup} onChange={(e) => { const v = e.currentTarget.checked; upd(p.id, (x) => { x.runOnStartup = v; }); }} />{t("dev-plugin-startup")}</label>
              <label class="check"><input type="checkbox" checked={!!p.ribbon} onChange={(e) => { const v = e.currentTarget.checked; upd(p.id, (x) => { x.ribbon = v; }); }} />{t("dev-plugin-ribbon")}</label>
              <span class="tb-fill" />
              <button class="btn sm" disabled={!p.enabled || pluginRunning(p.id)} onClick={() => void runPluginById(p.id)}><Play />{t("dev-plugin-run")}</button>
              <button class="btn sm" title={t("dev-plugin-home-hint")} onClick={() => { addWidget("plugin", { pluginId: p.id }); toast(t("dev-plugin-home-added", { name: p.name })); }}><LayoutDashboard />{t("dev-plugin-home")}</button>
              <button class="btn sm" aria-expanded={openId() === p.id} onClick={() => setOpenId(openId() === p.id ? null : p.id)}>{t("dev-plugin-code")}</button>
            </div>
            <Show when={openId() === p.id}>
              <input class="input sm" dir="auto" value={p.description ?? ""} placeholder={t("dev-plugin-description")} aria-label={t("dev-plugin-description")} onChange={(e) => { const v = e.currentTarget.value.trim(); upd(p.id, (x) => { x.description = v || undefined; }); }} />
              <Show when={p.ribbon}>
                <fieldset class="field">
                  <legend>{t("dev-plugin-icon")}</legend>
                  <div class="entry-icons proj-icons" role="radiogroup" aria-label={t("dev-plugin-icon")}>
                    <For each={Object.keys(ENTRY_ICONS)}>
                      {(id) => (
                        <button type="button" role="radio" class="entry-icon" aria-checked={(p.icon ?? "") === id} aria-label={id} title={id} onClick={() => upd(p.id, (x) => { x.icon = id; })}>
                          <Dynamic component={ENTRY_ICONS[id]} />
                        </button>
                      )}
                    </For>
                  </div>
                </fieldset>
              </Show>
              <textarea class="input code" dir="ltr" rows="10" spellcheck={false} aria-label={t("dev-plugin-code")} value={p.code} onInput={(e) => { const v = e.currentTarget.value; upd(p.id, (x) => { x.code = v; }); }} />
              <p class="hint">{t("dev-plugin-api-hint")}</p>
            </Show>
            <Show when={pluginLogs()[p.id]?.length || p.lastError}>
              <pre class="term-out small" dir="ltr">{[...(pluginLogs()[p.id] ?? []), p.lastError ? `[Error] ${p.lastError}` : ""].filter(Boolean).join("\n")}</pre>
            </Show>
          </div>
        )}
      </For>
      <button class="btn sm" onClick={() => dev.update((d) => { d.scripts.push({ id: `plugin-${Date.now().toString(36)}`, name: t("dev-plugin-new"), enabled: true, runOnStartup: false, code: "nosidian.showToast('Hello from my plugin');" }); })}><Plus />{t("dev-plugin-add")}</button>
    </div>
  );
}

export function ShellSettings() {
  // The browser version has no system shell; only the built-in commands work there.
  return <Show when={inTauri()}><PrefToggle k="systemShell" label={t("dev-system-shell")} hint={t("dev-system-shell-hint")} /></Show>;
}

interface CliPlace { program: string | null; ready: boolean }
/** The command line program: on or off, and putting it where terminals look. */
export function CliSettings() {
  const desktop = inTauri() && !isMobile();
  const [place, setPlace] = createSignal<CliPlace | null>(null);
  const call = async (cmd: string) => (await import("@tauri-apps/api/core")).invoke<CliPlace>(cmd);
  createEffect(() => { if (desktop && pref("commandLine")) void call("cli_place").then(setPlace).catch(() => undefined); });
  const flip = async (on: boolean) => {
    const m = await import("../../state/cli");
    try { await (on ? m.startCli() : m.stopCli()); setPref("commandLine", on); } catch { toast(t("menu-failed"), true); }
  };
  const install = async () => { try { setPlace(await call("cli_install")); toast(t("cli-ready")); } catch { toast(t("menu-failed"), true); } };
  return (
    <Show when={desktop} fallback={<p class="muted small">{t("cli-desktop")}</p>}>
      <Toggle label={t("cli-title")} hint={t("cli-hint")} checked={pref("commandLine")} onChange={(v) => void flip(v)} />
      <Show when={pref("commandLine") && place()}>
        <Show when={place()!.program} fallback={<p class="muted small">{t("cli-missing")}</p>}>
          <div class="row wrap">
            <code dir="ltr">nosidian-cli help</code>
            <Show when={!place()!.ready} fallback={<span class="muted small">{t("cli-ready")}</span>}>
              <button class="btn sm" onClick={() => void install()}>{t("cli-install")}</button>
            </Show>
          </div>
        </Show>
      </Show>
    </Show>
  );
}

export function VaultTools() {
  return (
    <div class="row wrap">
      <button class="btn" onClick={() => void importIntoVault()}>{t("import-files")}</button>
      <button class="btn" onClick={openImport}>{t("import-apps")}</button>
      <button class="btn" onClick={() => void askObsidian()}>{t("obs-button")}</button>
      <button class="btn" onClick={() => void exportBackup()}>{t("export-backup")}</button>
      <button class="btn" onClick={() => void exportStandalone()}>{t("export-standalone")}</button>
    </div>
  );
}
