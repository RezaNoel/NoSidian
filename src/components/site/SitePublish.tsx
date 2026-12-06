// Where the site goes: GitHub Pages, any web host over FTP/FTPS or WebDAV,
// a folder, or a zip to upload by hand.
import { For, Match, Show, Switch, createSignal, onMount } from "solid-js";
import { ExternalLink, FolderOpen, Upload } from "lucide-solid";
import { t } from "../../i18n";
import { backend } from "../../backend";
import { inTauri } from "../../state/backend";
import { lastPublish, siteBusy, siteConfig, updateSite } from "../../state/site";
import { githubStatus, refreshSyncInfo } from "../../state/sync";
import type { SiteDeploy } from "../../core/site/config";
import { GithubAccount } from "../settings/sync";
import { Modal } from "../Modal";
import { Field, Toggle } from "../controls";

// ---------- Password prompt (FTP and WebDAV) ----------

const [pwAsk, setPwAsk] = createSignal<((v: string | null) => void) | null>(null);
/** Passwords typed this session, by target, so a second publish does not ask again. */
const remembered = new Map<string, string>();
const targetKey = () => { const d = siteConfig().deploy; return d.target === "ftp" ? `ftp:${d.ftp.user}@${d.ftp.host}` : `dav:${d.webdav.user}@${d.webdav.url}`; };

export function askPassword(): Promise<string | null> {
  const known = remembered.get(targetKey());
  if (known !== undefined) return Promise.resolve(known);
  return new Promise((resolve) => setPwAsk(() => resolve));
}

export function PasswordDialog() {
  const [value, setValue] = createSignal("");
  const done = (v: string | null) => {
    const r = pwAsk();
    setPwAsk(null);
    if (v !== null) remembered.set(targetKey(), v);
    setValue("");
    r?.(v);
  };
  return (
    <Show when={pwAsk()}>
      <Modal title={t("site-password-title")} onClose={() => done(null)}>
        <form class="stack" onSubmit={(e) => { e.preventDefault(); done(value()); }}>
          <p class="hint">{t("site-password-hint")}</p>
          <input class="input" type="password" autocomplete="current-password" aria-label={t("site-password")} value={value()} onInput={(e) => setValue(e.currentTarget.value)} data-autofocus />
          <div class="row wrap end">
            <button type="button" class="btn" onClick={() => done(null)}>{t("action-cancel")}</button>
            <button type="submit" class="btn primary"><Upload />{t("site-publish")}</button>
          </div>
        </form>
      </Modal>
    </Show>
  );
}

// ---------- Panel ----------

type Target = SiteDeploy["target"];
const TARGETS: { id: Target; key: string }[] = [
  { id: "github", key: "site-target-github" },
  { id: "ftp", key: "site-target-ftp" },
  { id: "webdav", key: "site-target-webdav" },
  { id: "folder", key: "site-target-folder" },
  { id: "zip", key: "site-target-zip" },
];

function Text(props: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; hint?: string; type?: string; dir?: "ltr" | "auto" }) {
  return (
    <Field label={props.label} hint={props.hint}>
      {(id) => <input id={id} class="input" type={props.type ?? "text"} dir={props.dir ?? "ltr"} value={props.value} placeholder={props.placeholder} spellcheck={false} onChange={(e) => props.onChange(e.currentTarget.value.trim())} />}
    </Field>
  );
}

export default function SitePublish(props: { onPublish: () => void }) {
  const desktop0 = inTauri();
  // Outside the desktop app only zip can be made, whatever the saved target is.
  const d = () => { const v = siteConfig().deploy; return desktop0 ? v : { ...v, target: "zip" as const }; };
  const set = (fn: (d: SiteDeploy) => void) => updateSite((c) => fn(c.deploy));
  const desktop = inTauri();
  onMount(() => void refreshSyncInfo());

  const login = () => githubStatus().login ?? "";
  const suggestedRepo = () => (login() ? `${login().toLowerCase()}.github.io` : "");
  const pagesHost = () => {
    const repo = d().github.repo || suggestedRepo();
    const user = login().toLowerCase();
    if (!user) return "";
    return repo.toLowerCase() === `${user}.github.io` ? `${user}.github.io` : `${user}.github.io/${repo}`;
  };

  return (
    <div class="site-section-list">
      <section class="card glass site-card">
        <h2 class="section-title">{t("site-target")}</h2>
        <div class="choice site-targets" role="radiogroup" aria-label={t("site-target")}>
          <For each={TARGETS.filter((x) => desktop || x.id === "zip")}>
            {(x) => (
              <label>
                <input type="radio" name="site-target" checked={d().target === x.id} onChange={() => set((v) => { v.target = x.id; })} />
                <span>{t(x.key as "site-target-zip")}</span>
              </label>
            )}
          </For>
        </div>
        <Show when={!desktop}><p class="hint">{t("site-err-desktop")}</p></Show>

        <Switch>
          <Match when={d().target === "github"}>
            <p class="hint">{t("site-github-about")}</p>
            <GithubAccount />
            <Show when={githubStatus().connected}>
              <Text label={t("site-github-repo")} value={d().github.repo} placeholder={suggestedRepo()} hint={t("site-github-repo-hint")} onChange={(v) => set((x) => { x.github.repo = v; })} />
              <Text label={t("site-github-branch")} value={d().github.branch} placeholder="gh-pages" onChange={(v) => set((x) => { x.github.branch = v || "gh-pages"; })} />
              <Text label={t("site-domain")} value={d().github.domain} placeholder="notes.example.com" hint={t("site-domain-hint", { url: pagesHost() || "name.github.io" })} onChange={(v) => set((x) => { x.github.domain = v.replace(/^https?:\/\//, "").replace(/\/.*$/, ""); })} />
            </Show>
          </Match>
          <Match when={d().target === "ftp"}>
            <p class="hint">{t("site-ftp-about")}</p>
            <div class="site-grid-2">
              <Text label={t("site-host")} value={d().ftp.host} placeholder="ftp.example.com" onChange={(v) => set((x) => { x.ftp.host = v; })} />
              <Field label={t("site-port")}>
                {(id) => <input id={id} class="input" type="number" min="1" max="65535" dir="ltr" value={d().ftp.port} onChange={(e) => set((x) => { x.ftp.port = Number(e.currentTarget.value) || 21; })} />}
              </Field>
            </div>
            <Text label={t("site-user")} value={d().ftp.user} onChange={(v) => set((x) => { x.ftp.user = v; })} />
            <Text label={t("site-remote-folder")} value={d().ftp.dir} placeholder="/public_html" hint={t("site-remote-folder-hint")} onChange={(v) => set((x) => { x.ftp.dir = v; })} />
            <Toggle label={t("site-ftps")} hint={t("site-ftps-hint")} checked={d().ftp.secure} onChange={(v) => set((x) => { x.ftp.secure = v; })} />
            <p class="hint">{t("site-password-not-kept")}</p>
          </Match>
          <Match when={d().target === "webdav"}>
            <p class="hint">{t("site-webdav-about")}</p>
            <Text label={t("site-webdav-url")} value={d().webdav.url} placeholder="https://cloud.example.com/remote.php/dav/files/me/" onChange={(v) => set((x) => { x.webdav.url = v; })} />
            <Text label={t("site-user")} value={d().webdav.user} onChange={(v) => set((x) => { x.webdav.user = v; })} />
            <Text label={t("site-remote-folder")} value={d().webdav.dir} placeholder="site" onChange={(v) => set((x) => { x.webdav.dir = v; })} />
            <p class="hint">{t("site-password-not-kept")}</p>
          </Match>
          <Match when={d().target === "folder"}>
            <p class="hint">{t("site-folder-about")}</p>
            <div class="row wrap">
              <span class="site-folder-path" dir="ltr">{d().folder || t("site-folder-none")}</span>
              <button class="btn" onClick={async () => { const p = await backend.pickFolder(); if (p) set((x) => { x.folder = p; }); }}><FolderOpen />{t("site-folder-pick")}</button>
            </div>
          </Match>
          <Match when={d().target === "zip"}>
            <p class="hint">{t("site-zip-about")}</p>
          </Match>
        </Switch>

        <div class="row wrap site-publish-row">
          <button class="btn primary" disabled={!!siteBusy()} onClick={() => props.onPublish()}><Upload />{siteBusy() === "publish" ? t("site-publishing") : t("site-publish")}</button>
          <Show when={lastPublish()}>
            {(r) => (
              <span class="hint" aria-live="polite">
                {t("site-last", { count: r().sent, n: r().removed, time: new Date(r().at).toLocaleTimeString() })}
              </span>
            )}
          </Show>
          <Show when={lastPublish()?.url}>
            {(u) => <button class="btn" onClick={() => void backend.openUrl(/^[a-z]+:/i.test(u()) ? u() : `file://${u()}`)}><ExternalLink />{t("site-open")}</button>}
          </Show>
        </div>
      </section>

      <section class="card glass site-card">
        <h2 class="section-title">{t("site-address")}</h2>
        <Text label={t("site-base-url")} value={siteConfig().baseUrl} placeholder={pagesHost() ? `https://${pagesHost()}/` : "https://notes.example.com/"} hint={t("site-base-url-hint")} onChange={(v) => updateSite((c) => { c.baseUrl = v && !/^https?:\/\//.test(v) ? `https://${v}` : v; })} />
      </section>
    </div>
  );
}
