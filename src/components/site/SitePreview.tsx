// Live preview of the built site inside the app. The built files stay in
// memory: each page is shown with its stylesheet and script inlined, its
// links and the site's index served from the build, and vault images shown
// through blob URLs.
import { Show, createEffect, createSignal, onCleanup } from "solid-js";
import { ChevronLeft, Monitor, RotateCw, Smartphone } from "lucide-solid";
import type { SiteBuild, SiteFile } from "../../core/site/build";
import { blobUrl } from "../../lib/attachments";
import { t } from "../../i18n";

const dirOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/") + 1) : "");

/** Site path that `href` points to from the page at `from` (both site-relative). */
export function resolveSitePath(from: string, href: string): string | null {
  if (/^([a-z]+:|\/\/|#)/i.test(href)) return null;
  const u = new URL(href, "https://site.invalid/" + dirOf(from));
  let p = decodeURIComponent(u.pathname.slice(1));
  if (p === "" || p.endsWith("/")) p += "index.html";
  return p;
}

export default function SitePreview(props: { build: SiteBuild | null; start?: string; busy: boolean; onRefresh: () => void }) {
  const [page, setPage] = createSignal("index.html");
  const [history, setHistory] = createSignal<string[]>([]);
  const [phone, setPhone] = createSignal(false);
  const [doc, setDoc] = createSignal("");
  let frame: HTMLIFrameElement | undefined;
  let scrollY = 0;

  createEffect(() => { if (props.start) go(props.start, false); });

  const files = () => {
    const m = new Map<string, SiteFile>();
    for (const f of props.build?.files ?? []) m.set(f.path, f);
    return m;
  };
  const text = (p: string) => { const f = files().get(p); return f && "text" in f ? f.text : null; };

  function go(p: string, push = true) {
    if (!files().has(p)) return;
    if (push) setHistory((h) => [...h.slice(-30), page()]);
    scrollY = 0;
    setPage(p);
  }

  // Compose the page whenever the build or the page changes.
  createEffect(() => {
    const b = props.build;
    const p = page();
    if (!b) return;
    const html = text(p) ?? text("index.html") ?? "";
    if (!text(p) && p !== "index.html") { setPage("index.html"); return; }
    void compose(p, html).then((d) => {
      try { scrollY = frame?.contentWindow?.scrollY ?? scrollY; } catch { /* reloads */ }
      setDoc(d);
    });
  });

  async function compose(p: string, html: string): Promise<string> {
    const css = text("static/site.css") ?? "";
    const js = text("static/site.js") ?? "";
    const index = text("static/content-index.json") ?? "{}";
    // Vault files the page shows: swap their site paths for blob URLs.
    const swaps = new Map<string, string>();
    for (const m of html.matchAll(/\s(?:src|href)="([^"]+)"/g)) {
      const target = resolveSitePath(p, m[1].replace(/&amp;/g, "&"));
      const f = target ? files().get(target) : undefined;
      if (f && "source" in f && !swaps.has(m[1])) swaps.set(m[1], await blobUrl(f.source).catch(() => ""));
    }
    let out = html.replace(/\s(src|href)="([^"]+)"/g, (all, attr, v) => (swaps.has(v) && swaps.get(v) ? ` ${attr}="${swaps.get(v)}"` : all));
    // A small shim answers the script's fetches from the build and reports clicks.
    const shim = `<script>(function(){var IDX=${JSON.stringify(index).replace(/</g, "\\u003c")};var PAGE=${JSON.stringify(p)};var of=window.fetch;
window.fetch=function(u){u=String(u);if(u.indexOf("content-index.json")>=0)return Promise.resolve(new Response(IDX,{headers:{"content-type":"application/json"}}));
var r=parent.__sitePreviewText&&parent.__sitePreviewText(PAGE,u);if(r!=null)return Promise.resolve(new Response(r,{headers:{"content-type":"text/html"}}));return of.apply(this,arguments)};
document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("a[href]");if(!a)return;var h=a.getAttribute("href");if(/^#/.test(h))return;e.preventDefault();if(/^(https?:|mailto:)/i.test(h)){parent.__sitePreviewOpen&&parent.__sitePreviewOpen(h);return}parent.__sitePreviewGo&&parent.__sitePreviewGo(PAGE,h)},true);})()</script>`;
    out = out.replace(/<link rel="stylesheet" href="[^"]*static\/site\.css">/, () => `<style>${css}</style>`);
    out = out.replace(/<script src="[^"]*static\/site\.js" defer><\/script>/, () => `<script>${js.replace(/<\/script/gi, "<\\/script")}</script>`);
    // Other scripts made by the build (the site's own script) go inline too.
    out = out.replace(/<script([^>]*?)\ssrc="([^"]+)"([^>]*)><\/script>/g, (all, before: string, src: string, after: string) => {
      const target = resolveSitePath(p, src.replace(/&amp;/g, "&"));
      const body = target ? text(target) : null;
      if (body == null) return all;
      return `<script${(before + after).replace(/\sdefer(="")?/g, "")}>${body.replace(/<\/script/gi, "<\\/script")}</script>`;
    });
    out = out.replace("<head>", () => `<head>${shim}`);
    return out;
  }

  // Hooks the frame calls (it shares this window's origin).
  const w = window as unknown as Record<string, unknown>;
  w.__sitePreviewText = (from: string, u: string) => {
    // The frame resolves links against the app's own address, so an absolute
    // URL here is already a path from the site root.
    let target: string | null;
    try { target = /^[a-z][\w+.-]*:/i.test(u) ? resolveSitePath("", decodeURIComponent(new URL(u).pathname.slice(1))) : resolveSitePath(from, u); } catch { target = null; }
    return target ? text(target) : null;
  };
  w.__sitePreviewGo = (from: string, href: string) => {
    const target = resolveSitePath(from, href.split("#")[0]);
    if (target) go(target);
  };
  w.__sitePreviewOpen = (href: string) => void import("../../backend").then(({ backend }) => backend.openUrl(href));
  onCleanup(() => { delete w.__sitePreviewText; delete w.__sitePreviewGo; delete w.__sitePreviewOpen; });

  const restoreScroll = () => { try { if (scrollY) frame?.contentWindow?.scrollTo(0, scrollY); } catch { /* ignore */ } };

  return (
    <section class="site-preview" aria-label={t("site-preview")}>
      <div class="site-preview-bar">
        <button class="icon-btn sm" disabled={!history().length} aria-label={t("site-preview-back")} title={t("site-preview-back")} onClick={() => { const h = history(); if (h.length) { setHistory(h.slice(0, -1)); setPage(h[h.length - 1]); } }}><ChevronLeft class="flip-rtl" /></button>
        <span class="site-preview-path" dir="ltr" title={page()}>/{page().replace(/index\.html$/, "")}</span>
        <div class="segmented compact" role="radiogroup" aria-label={t("site-preview-size")}>
          <button role="radio" aria-checked={!phone()} aria-label={t("site-preview-desktop")} title={t("site-preview-desktop")} onClick={() => setPhone(false)}><Monitor /></button>
          <button role="radio" aria-checked={phone()} aria-label={t("site-preview-phone")} title={t("site-preview-phone")} onClick={() => setPhone(true)}><Smartphone /></button>
        </div>
        <button class="icon-btn sm" aria-label={t("site-preview-refresh")} title={t("site-preview-refresh")} disabled={props.busy} onClick={() => props.onRefresh()}><RotateCw classList={{ spin: props.busy }} /></button>
      </div>
      <div class="site-preview-stage" classList={{ phone: phone() }}>
        <Show when={props.build} fallback={<p class="empty">{t("loading")}</p>}>
          <iframe ref={frame} title={t("site-preview")} srcdoc={doc()} onLoad={restoreScroll} />
        </Show>
      </div>
    </section>
  );
}
