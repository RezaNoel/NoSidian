// Plugins and themes made for Obsidian: the installed ones in Settings, the
// list to pick new ones from, and the settings that a plugin brings.
import { For, Match, Show, Switch, createEffect, createMemo, createResource, createSignal, onCleanup, onMount } from "solid-js";
import { ArrowLeft, Download, ExternalLink, Clock, LoaderCircle, RefreshCw, Settings as Gear, ShoppingBag, Trash2, User } from "lucide-solid";
import { backend } from "../backend";
import { t } from "../i18n";
import { renderMarkdown } from "../lib/markdown";
import { inTauri } from "../state/backend";
import {
  findUpdates, getText, installPlugin, installedPlugins, listPlugins, pluginBusy, pluginErrors, pluginOn, raw, removePlugin, repoOf, repoUrl, runningPlugin, runningPlugins, scanPlugins, switchPlugin,
  type Installed, type Listed,
} from "../state/communityPlugins";
import { applyTheme, installTheme, installedThemes, isDark, listThemes, removeTheme, scanThemes, setDark, startThemes, themeBusy, type ListedTheme } from "../state/obsidianThemes";
import { pref } from "../state/prefs";
import { isMobile, toast } from "../state/ui";
import { Modal } from "./Modal";
import "../styles/store.css";

type Kind = "plugins" | "themes";
const [store, setStore] = createSignal<Kind | null>(null);
const [settingsOf, setSettingsOf] = createSignal<string | null>(null);
export const openStore = (kind: Kind): void => { setStore(kind); };
export const openPluginSettings = (id: string): void => { setSettingsOf(id); };

export function CommunityDialogs() {
  return (
    <>
      <Show when={store()} keyed>{(kind) => <Store kind={kind} onClose={() => setStore(null)} />}</Show>
      <Show when={settingsOf()} keyed>{(id) => <OnePluginSettings id={id} onClose={() => setSettingsOf(null)} />}</Show>
    </>
  );
}

// ---------- in Settings ----------
export function CommunityPlugins() {
  onMount(() => void scanPlugins());
  const [updates, setUpdates] = createSignal<Record<string, string>>({});
  const [checking, setChecking] = createSignal(false);
  const check = async () => {
    setChecking(true);
    try { setUpdates(await findUpdates()); if (!Object.keys(updates()).length) toast(t("ob-up-to-date")); } catch { toast(t("ob-list-failed"), true); } finally { setChecking(false); }
  };
  return (
    <div class="stack">
      <p class="hint">{t("ob-plugins-hint")}</p>
      <div class="row wrap">
        <button class="btn primary" onClick={() => openStore("plugins")}><ShoppingBag aria-hidden="true" />{t("ob-browse")}</button>
        <Show when={installedPlugins().length}><button class="btn" disabled={checking()} onClick={() => void check()}><RefreshCw class={checking() ? "spin" : ""} aria-hidden="true" />{t("ob-check-updates")}</button></Show>
      </div>
      <Show when={installedPlugins().length} fallback={<p class="empty">{t("ob-none")}</p>}>
        <div><For each={installedPlugins()}>{(p) => <PluginRow plugin={p} update={updates()[p.manifest.id]} onUpdated={() => setUpdates(({ [p.manifest.id]: _done, ...rest }) => rest)} />}</For></div>
      </Show>
    </div>
  );
}

function PluginRow(props: { plugin: Installed; update?: string; onUpdated: () => void }) {
  const m = () => props.plugin.manifest;
  const on = () => pluginOn(m().id), busy = () => pluginBusy().includes(m().id);
  const update = async () => {
    const repo = await repoOf(m().id);
    if (repo && (await installPlugin(repo, m().id))) props.onUpdated(); else toast(t("ob-install-failed", { name: m().name }), true);
  };
  return (
    <div class="plug-row">
      <div class="plug-info">
        <strong dir="auto">{m().name}</strong> <span class="muted sm">{m().version}</span>
        <small dir="auto">{m().description}</small>
        <Show when={!props.plugin.ours}><small>{t("ob-from-obsidian")}</small></Show>
      </div>
      <div class="plug-acts">
        <Show when={busy()}><LoaderCircle class="spin" aria-hidden="true" /></Show>
        <Show when={props.update}>{(v) => <button class="btn sm" disabled={busy()} onClick={() => void update()}>{t("ob-update-to", { version: v() })}</button>}</Show>
        <Show when={runningPlugins().includes(m().id) && runningPlugin(m().id)?.app.setting.pluginTabs.some((x: { id: string }) => x.id === m().id)}>
          <button class="icon-btn sm" title={t("ob-plugin-settings")} aria-label={`${t("ob-plugin-settings")}: ${m().name}`} onClick={() => openPluginSettings(m().id)}><Gear /></button>
        </Show>
        <Show when={props.plugin.ours}><button class="icon-btn sm" title={t("action-delete")} aria-label={`${t("action-delete")}: ${m().name}`} onClick={() => void removePlugin(props.plugin)}><Trash2 /></button></Show>
        <label class="toggle snippet-switch"><span class="sr-only">{m().name}</span><input type="checkbox" role="switch" checked={on()} disabled={busy()} onChange={async (e) => { const el = e.currentTarget; await switchPlugin(props.plugin, el.checked); el.checked = on(); }} /></label>
      </div>
      <Show when={on() && pluginErrors()[m().id]}>{(x) => <p class="plug-error" dir="auto">{x()}</p>}</Show>
    </div>
  );
}

export function ThemeSettings() {
  onMount(() => { startThemes(); void scanThemes(); });
  const one = () => installedThemes().find((x) => x.name === pref("obsidianTheme"));
  return (
    <div class="set-block">
      <div class="set-row">
        <label class="set-label" for="ob-theme"><span>{t("ob-theme")}</span></label>
        <div class="set-control row wrap">
          <select id="ob-theme" class="select" value={pref("obsidianTheme")} onChange={(e) => void applyTheme(e.currentTarget.value)}>
            <option value="">{t("ob-theme-none")}</option>
            <For each={installedThemes()}>{(x) => <option value={x.name} selected={x.name === pref("obsidianTheme")}>{x.name}</option>}</For>
          </select>
          <Show when={one()?.ours}><button class="icon-btn sm" title={t("action-delete")} aria-label={t("action-delete")} onClick={() => void removeTheme(one()!)}><Trash2 /></button></Show>
          <button class="btn sm" onClick={() => openStore("themes")}>{t("ob-browse-themes")}</button>
        </div>
      </div>
      <Show when={one()}><DarkSwitch /></Show>
      <small class="muted">{t("ob-theme-hint")}</small>
    </div>
  );
}
const DarkSwitch = () => (
  <div class="segmented" role="group" aria-label={t("field-theme")}>
    <button aria-pressed={isDark()} onClick={() => setDark(true)}>{t("ob-mode-dark")}</button>
    <button aria-pressed={!isDark()} onClick={() => setDark(false)}>{t("ob-mode-light")}</button>
  </div>
);

/** The settings page that a plugin draws itself. */
function OnePluginSettings(props: { id: string; onClose: () => void }) {
  let host!: HTMLDivElement;
  onMount(() => {
    const plugin = runningPlugin(props.id);
    const tab = plugin?.app.setting.pluginTabs.find((x: { id: string }) => x.id === props.id);
    if (!tab) { props.onClose(); return; }
    host.append(tab.containerEl);
    plugin.app.setting.activeTab = tab;
    try { tab.display(); } catch (e) { console.error(e); }
    onCleanup(() => { try { tab.hide(); } catch (e) { console.error(e); } plugin.app.setting.activeTab = null; tab.containerEl.remove(); });
  });
  return <Modal title={runningPlugin(props.id)?.manifest.name ?? ""} class="plug-settings" onClose={props.onClose} focusBox><div ref={host} dir="auto" /></Modal>;
}

// ---------- the list ----------
const PAGE = 48;
const short = (n: number) => new Intl.NumberFormat(document.documentElement.lang || undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n);
const day = (at: number) => new Date(at).toLocaleDateString(document.documentElement.lang || undefined, { dateStyle: "medium" });
type Row = { key: string; name: string; author: string; repo: string; plugin?: Listed; theme?: ListedTheme };

function Store(props: { kind: Kind; onClose: () => void }) {
  const plugins = props.kind === "plugins";
  const [rows, { refetch }] = createResource(async (): Promise<Row[]> => (plugins
    ? (await listPlugins()).map((p) => ({ key: p.id, name: p.name, author: p.author, repo: p.repo, plugin: p }))
    : (await listThemes()).map((x) => ({ key: x.name, name: x.name, author: x.author, repo: x.repo, theme: x }))));
  onMount(() => void (plugins ? scanPlugins() : scanThemes()));
  const [query, setQuery] = createSignal("");
  const [sort, setSort] = createSignal<"downloads" | "updated" | "name">("downloads");
  const [limit, setLimit] = createSignal(PAGE);
  const [open, setOpen] = createSignal<Row | null>(null);
  const found = createMemo(() => {
    const words = query().toLowerCase().split(/\s+/).filter(Boolean);
    const list = (rows.error ? [] : rows() ?? []).filter((r) => { const hay = `${r.name} ${r.author} ${r.plugin?.description ?? ""}`.toLowerCase(); return words.every((w) => hay.includes(w)); });
    const by = sort();
    if (plugins) list.sort((a, b) => (by === "name" ? a.name.localeCompare(b.name) : (b.plugin![by] ?? 0) - (a.plugin![by] ?? 0)));
    // A name that starts with what was typed comes before one that only mentions it.
    const q = query().trim().toLowerCase();
    return q ? list.sort((a, b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q))) : list;
  });
  createEffect(() => { query(); sort(); setLimit(PAGE); });
  let body!: HTMLDivElement, end!: HTMLDivElement, at = 0;
  onMount(() => { const seen = new IntersectionObserver((e) => { if (e[0].isIntersecting && limit() < found().length) setLimit((n) => n + PAGE); }, { root: body, rootMargin: "400px" }); seen.observe(end); onCleanup(() => seen.disconnect()); });
  const show = (r: Row | null) => { if (r) at = body.scrollTop; setOpen(r); requestAnimationFrame(() => { body.scrollTop = r ? 0 : at; }); };
  const has = (r: Row) => (plugins ? installedPlugins().some((x) => x.manifest.id === r.key) : installedThemes().some((x) => x.name === r.name));
  return (
    <Modal title={t(plugins ? "stab-community" : "ob-store-themes")} class="store" onClose={props.onClose} focusBox={isMobile()}>
      <Show when={!open()}>
        <div class="store-bar">
          <input class="input" type="search" dir="auto" autofocus={!isMobile()} placeholder={t("ob-search")} aria-label={t("ob-search")} value={query()} onInput={(e) => setQuery(e.currentTarget.value)} />
          <Show when={plugins}>
            <select class="select" aria-label={t("ob-sort")} value={sort()} onChange={(e) => setSort(e.currentTarget.value as "name")}>
              <option value="downloads">{t("ob-sort-downloads")}</option>
              <option value="updated">{t("ob-sort-updated")}</option>
              <option value="name">{t("ob-sort-name")}</option>
            </select>
          </Show>
        </div>
      </Show>
      <div class="store-body" ref={body}>
        <Show when={open()} keyed>{(r) => <Detail row={r} onBack={() => show(null)} />}</Show>
        <div hidden={!!open()}>
          <Switch>
            <Match when={rows.loading}><p class="empty">{t("loading")}</p></Match>
            <Match when={rows.error}><div class="empty"><p>{t("ob-list-failed")}</p><button class="btn" onClick={() => void refetch()}>{t("retry")}</button></div></Match>
            <Match when={!found().length}><p class="empty">{t("ob-no-match")}</p></Match>
          </Switch>
          <ul class="store-grid">
            <For each={found().slice(0, limit())}>{(r) => (
              <li><button class="store-card" onClick={() => show(r)}>
                <Show when={r.theme}>{(x) => <img src={encodeURI(raw(x().repo, x().screenshot))} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />}</Show>
                <strong><span dir="auto">{r.name}</span><Show when={has(r)}><span class="store-tag">{t("ob-installed")}</span></Show></strong>
                <Show when={r.plugin}>{(p) => <p dir="auto">{p().description}</p>}</Show>
                <Meta row={r} />
              </button></li>
            )}</For>
          </ul>
          <div ref={end} />
        </div>
      </div>
    </Modal>
  );
}

const Meta = (props: { row: Row }) => (
  <span class="store-meta">
    <span><User aria-hidden="true" /><bdi>{props.row.author}</bdi></span>
    <Show when={props.row.plugin?.downloads}>{(n) => <span><Download aria-hidden="true" />{short(n())}</span>}</Show>
    <Show when={props.row.plugin?.updated}>{(n) => <span><Clock aria-hidden="true" />{day(n())}</span>}</Show>
    <Show when={props.row.theme}>{(x) => <span>{x().modes.map((m) => t(m === "dark" ? "ob-mode-dark" : "ob-mode-light")).join(" · ")}</span>}</Show>
  </span>
);

function Detail(props: { row: Row; onBack: () => void }) {
  const r = props.row;
  // Pictures in the text are named from the top of its repository.
  const [readme] = createResource(() => getText(raw(r.repo, "README.md")).then((md) => {
    const box = document.createElement("template");
    box.innerHTML = renderMarkdown(md);
    for (const img of box.content.querySelectorAll("img")) { const src = img.getAttribute("src") ?? ""; if (src && !/^[a-z]+:/i.test(src)) img.src = raw(r.repo, src.replace(/^\.?\//, "")); img.loading = "lazy"; }
    for (const a of box.content.querySelectorAll("a[href]")) { const to = a.getAttribute("href")!; if (!/^([a-z]+:|#)/i.test(to)) a.setAttribute("href", `${repoUrl(r.repo)}/blob/HEAD/${to.replace(/^\.?\//, "")}`); }
    return box.innerHTML;
  }).catch(() => ""));
  const here = () => installedPlugins().find((x) => x.manifest.id === r.key);
  const theme = () => installedThemes().find((x) => x.name === r.name);
  const busy = () => (r.plugin ? pluginBusy().includes(r.key) : themeBusy() === r.name);
  const install = async () => { if (!(r.plugin ? await installPlugin(r.repo, r.key) : await installTheme(r.theme!))) toast(t("ob-install-failed", { name: r.name }), true); };
  return (
    <>
      <div class="store-head">
        <button class="icon-btn" title={t("action-back")} aria-label={t("action-back")} onClick={props.onBack}><ArrowLeft class="flip-rtl" /></button>
        <div><h3 dir="auto">{r.name}</h3><Meta row={r} /></div>
        <button class="btn" onClick={() => void backend.openUrl(repoUrl(r.repo))}><ExternalLink aria-hidden="true" />{t("ob-open-repo")}</button>
        <Switch>
          <Match when={busy()}><button class="btn primary" disabled><LoaderCircle class="spin" aria-hidden="true" />{t("ob-installing")}</button></Match>
          <Match when={r.plugin && here()}>{(p) => <button class="btn" classList={{ primary: !pluginOn(r.key) }} disabled={pluginOn(r.key)} onClick={() => void switchPlugin(p(), true)}>{t(pluginOn(r.key) ? "ob-theme-on" : "ob-trust-yes")}</button>}</Match>
          <Match when={r.theme && theme()}>{(x) => <button class="btn" classList={{ primary: pref("obsidianTheme") !== x().name }} disabled={pref("obsidianTheme") === x().name} onClick={() => void applyTheme(x().name)}>{t(pref("obsidianTheme") === x().name ? "ob-theme-on" : "ob-theme-use")}</button>}</Match>
          <Match when={r.theme || inTauri()}><button class="btn primary" onClick={() => void install()}><Download aria-hidden="true" />{t("ob-install")}</button></Match>
        </Switch>
      </div>
      <Show when={r.plugin && !inTauri() && !here()}><p class="hint">{t("ob-web-install")}</p></Show>
      <Show when={pluginOn(r.key) && pluginErrors()[r.key]}>{(x) => <p class="plug-error" dir="auto">{x()}</p>}</Show>
      <Show when={r.plugin?.description}><p dir="auto">{r.plugin!.description}</p></Show>
      <Show when={!readme.loading} fallback={<p class="empty">{t("loading")}</p>}><div class="store-readme markdown-body" dir="auto" innerHTML={readme() ?? ""} /></Show>
    </>
  );
}
