// Personal site studio: choose what goes on the site, shape how it looks,
// and publish it to GitHub Pages, any host (FTP, WebDAV) or a folder/zip,
// with a live preview of the real pages next to the settings.
import { Show, Suspense, createSignal, lazy, onCleanup, onMount, createEffect, on } from "solid-js";
import { Eye, EyeOff, Globe, Upload } from "lucide-solid";
import { t } from "../../i18n";
import type { SiteBuild } from "../../core/site/build";
import { build, publish, siteBusy, siteConfig, siteErrorText } from "../../state/site";
import { textRev } from "../../state/vault";
import { isMobile, toast } from "../../state/ui";
import { PasswordDialog, askPassword } from "./SitePublish";
import SiteContent from "./SiteContent";
import SiteDesign from "./SiteDesign";
import SitePublish from "./SitePublish";

const SitePreview = lazy(() => import("./SitePreview"));
type Tab = "content" | "design" | "publish";

export default function SiteStudio() {
  const [tab, setTab] = createSignal<Tab>("content");
  const [preview, setPreview] = createSignal<SiteBuild | null>(null);
  const [building, setBuilding] = createSignal(false);
  const [showPreview, setShowPreview] = createSignal(!isMobile());
  const [start, setStart] = createSignal<string | undefined>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let alive = true;
  onCleanup(() => { alive = false; clearTimeout(timer); });

  const rebuild = async () => {
    setBuilding(true);
    try { const b = await build(); if (alive) setPreview(b); } catch (e) { toast(siteErrorText(e), true); } finally { setBuilding(false); }
  };
  const schedule = () => { clearTimeout(timer); timer = setTimeout(() => void rebuild(), 450); };
  onMount(() => void rebuild());
  createEffect(on([() => JSON.stringify(siteConfig()), textRev], () => { if (showPreview()) schedule(); }, { defer: true }));
  createEffect(on(showPreview, (v) => { if (v) schedule(); }, { defer: true }));

  /** Show a note's page in the preview. */
  const showPage = (path: string) => {
    const url = preview()?.pages[path];
    if (url === undefined) return;
    setShowPreview(true);
    setStart(undefined);
    setStart(url + "index.html");
  };

  const runPublish = async () => {
    const target = siteConfig().deploy.target;
    let pw = "";
    if (target === "ftp" || target === "webdav") {
      const got = await askPassword();
      if (got === null) return;
      pw = got;
    }
    try {
      const r = await publish(pw);
      if (r) toast(t("site-published", { count: r.sent }));
    } catch (e) {
      toast(siteErrorText(e), true);
    }
  };

  return (
    <div class="page site-studio">
      <header class="page-head">
        <Globe class="site-head-icon" aria-hidden="true" />
        <h1>{t("view-site")}</h1>
        <span class="tb-fill" />
        <button class="btn" aria-pressed={showPreview()} onClick={() => setShowPreview(!showPreview())}>{showPreview() ? <EyeOff /> : <Eye />}{showPreview() ? t("site-hide-preview") : t("site-show-preview")}</button>
        <button class="btn primary" disabled={!!siteBusy()} onClick={() => void runPublish()}><Upload />{siteBusy() === "publish" ? t("site-publishing") : t("site-publish")}</button>
      </header>
      <div class="site-body" classList={{ "with-preview": showPreview() }}>
        <div class="site-settings">
          <div class="segmented site-tabs" role="tablist" aria-label={t("view-site")}>
            <button role="tab" aria-selected={tab() === "content"} aria-checked={tab() === "content"} onClick={() => setTab("content")}>{t("site-tab-content")}</button>
            <button role="tab" aria-selected={tab() === "design"} aria-checked={tab() === "design"} onClick={() => setTab("design")}>{t("site-tab-design")}</button>
            <button role="tab" aria-selected={tab() === "publish"} aria-checked={tab() === "publish"} onClick={() => setTab("publish")}>{t("site-tab-publish")}</button>
          </div>
          <div role="tabpanel" class="site-panel">
            <Show when={tab() === "content"}><SiteContent onShow={showPage} /></Show>
            <Show when={tab() === "design"}><SiteDesign /></Show>
            <Show when={tab() === "publish"}><SitePublish onPublish={() => void runPublish()} /></Show>
          </div>
        </div>
        <Show when={showPreview()}>
          <Suspense fallback={<p class="empty">{t("loading")}</p>}>
            <SitePreview build={preview()} start={start()} busy={building()} onRefresh={() => void rebuild()} />
          </Suspense>
        </Show>
      </div>
      <PasswordDialog />
    </div>
  );
}
