// Code for people who write their own: CSS and JS for every page, HTML for
// <head> and the end of <body>, React or Vue on every page, and a vault
// folder copied into the site as it is (a built React or Angular app,
// extra HTML pages, fonts, a CNAME file). Code sections of single pages
// live in the Pages tab.
import { shortPath } from "../../lib/shortPath";
import { For } from "solid-js";
import { Code2, FolderOpen } from "lucide-solid";
import { t } from "../../i18n";
import { Fold } from "./SiteFold";
import type { Framework } from "../../core/site/config";
import { siteConfig, updateSite } from "../../state/site";
import { tree } from "../../state/vault";
import { Field } from "../controls";

export default function SiteCode() {
  const c = siteConfig;
  return (
    <div class="site-section-list">
      <Fold id="site-code-title" icon={<Code2 />} title={t("site-code-title")} open>
        <p class="hint">{t("site-code-intro")}</p>
        <Field label={t("site-css")} hint={t("site-css-hint")}>
          {(id) => <textarea id={id} class="input site-code" dir="ltr" rows="8" spellcheck={false} placeholder={":root { --secondary: #d4a017; }\n.w-header { box-shadow: none; }"} value={c().css} onChange={(e) => updateSite((s) => { s.css = e.currentTarget.value; })} />}
        </Field>
        <Field label={t("site-code-framework")} hint={t("site-code-framework-hint")}>
          {(id) => (
            <select id={id} value={c().code.framework} onChange={(e) => updateSite((s) => { s.code.framework = e.currentTarget.value as Framework; })}>
              <option value="none">{t("site-code-plain")}</option>
              <option value="react">React 18</option>
              <option value="vue">Vue 3</option>
            </select>
          )}
        </Field>
        <Field label={c().code.framework === "react" ? t("site-code-js-react") : t("site-code-js")} hint={t(`site-code-js-hint-${c().code.framework}` as "site-code-js-hint-none")}>
          {(id) => <textarea id={id} class="input site-code" dir="ltr" rows="8" spellcheck={false} value={c().code.js} onChange={(e) => updateSite((s) => { s.code.js = e.currentTarget.value; })} />}
        </Field>
        <Field label={t("site-head")} hint={t("site-head-hint")}>
          {(id) => <textarea id={id} class="input site-code" dir="ltr" rows="4" spellcheck={false} placeholder={'<meta name="google-site-verification" content="...">'} value={c().head} onChange={(e) => updateSite((s) => { s.head = e.currentTarget.value; })} />}
        </Field>
        <Field label={t("site-code-body")} hint={t("site-code-body-hint")}>
          {(id) => <textarea id={id} class="input site-code" dir="ltr" rows="4" spellcheck={false} value={c().code.bodyEnd} onChange={(e) => updateSite((s) => { s.code.bodyEnd = e.currentTarget.value; })} />}
        </Field>
      </Fold>

      <Fold id="site-own-files" icon={<FolderOpen />} title={t("site-own-files")}>
        <p class="hint">{t("site-own-files-intro")}</p>
        <Field label={t("site-own-folder")} hint={t("site-own-folder-hint")}>
          {(id) => (
            <select id={id} value={c().code.folder} onChange={(e) => updateSite((s) => { s.code.folder = e.currentTarget.value; })}>
              <option value="">{t("site-own-folder-none")}</option>
              <For each={[...tree.folders].filter((f) => !f.startsWith(".")).sort()}>{(f) => <option value={f}>{shortPath(f)}</option>}</For>
            </select>
          )}
        </Field>
        <ul class="site-tips">
          <li>{t("site-own-tip-pages")}</li>
          <li>{t("site-own-tip-apps")}</li>
          <li>{t("site-own-tip-override")}</li>
        </ul>
      </Fold>
    </div>
  );
}
