// A web page in a tab: address bar, back, forward, reload, a reading view and
// saving the page as a note. In the desktop app the page is a native web view
// laid over the empty area below the bar (see state/webViewer.ts). Native
// views always draw above the app, so the page is hidden while a menu, dialog
// or panel lies over it. The browser preview used for development shows an
// iframe instead.
import { For, Match, Show, Switch, createEffect, createSignal, on, onCleanup, onMount } from "solid-js";
import { ArrowLeft, ArrowRight, Copy, Ellipsis, ExternalLink, FileDown, Glasses, Globe, RotateCw, X } from "lucide-solid";
import { t } from "../../i18n";
import { backend } from "../../backend";
import type { Article } from "../../lib/readable";
import { activity } from "../../state/activity";
import { pref } from "../../state/prefs";
import { toast } from "../../state/ui";
import { createNote } from "../../state/vault";
import { hostOf, toAddress, updateWebTab, webDoc, webTab, webTabId } from "../../state/webTabs";
import { doInPage, hasNativeWeb, hidePage, openWebTab, pageHtml, pageLoading, showPage, syncAddress, webViewFailed, type Area } from "../../state/webViewer";
import { openMenu } from "../ContextMenu";

/** Whatever can lie over the page. Toasts and the companion are left out: hiding the page for them would flicker. */
const OVER = ".modal-scrim, .menu-scrim, [role=dialog], [role=listbox], [role=menu], dialog[open], .zen-page, .lightbox, .slides, .hover-preview, .drawer";

export default function WebView(props: { path: string }) {
  const path = props.path;
  const id = webTabId(path);
  const url = () => webTab(path)?.url ?? "";
  const native = hasNativeWeb();
  const me = Symbol(id);
  let stage!: HTMLDivElement;
  let field!: HTMLInputElement;
  let frame: HTMLIFrameElement | undefined;
  const [typed, setTyped] = createSignal<string | null>(null);
  const [article, setArticle] = createSignal<Article | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [covered, setCovered] = createSignal(false);

  const go = (to: string) => {
    setArticle(null);
    setTyped(null);
    if (url() && native) void doInPage(id, { do: "go", url: to });
    updateWebTab(path, { url: to, title: "" });
  };
  const submit = (e: Event) => {
    e.preventDefault();
    const to = toAddress(field.value, pref("webSearch"));
    if (to) { go(to); field.blur(); } else if (field.value.trim()) toast(t("web-bad-address"), true);
  };
  const step = (dir: "back" | "forward") => { setArticle(null); if (native) void doInPage(id, { do: dir }); };
  const reload = () => {
    setArticle(null);
    if (native) void doInPage(id, { do: pageLoading(id) ? "stop" : "reload" });
    else if (frame) frame.src = url();
  };

  /** The article on the page, or null after saying why there is none. */
  const read = async (): Promise<Article | null> => {
    const at = url();
    if (!at || busy()) return null;
    setBusy(true);
    try {
      const page = await pageHtml(id, at);
      if (!page) { toast(t("web-page-unreachable"), true); return null; }
      const { readArticle } = await import("../../lib/readable");
      const a = readArticle(page.html, page.url);
      if (!a) toast(t("web-no-article"), true);
      return a;
    } finally { setBusy(false); }
  };
  const toggleReader = async () => { if (article()) setArticle(null); else { const a = await read(); if (a) setArticle(a); } };
  const save = async () => {
    const a = article() ?? (await read());
    if (!a) return;
    const { clipping } = await import("../../lib/readable");
    const name = (a.title || webTab(path)?.title || hostOf(a.url)).replace(/[\\/:"<>|?*#^[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
    const made = await createNote(name || hostOf(a.url), pref("webClipFolder") || undefined, clipping({ ...a, title: a.title || name }), false, true);
    if (made) toast(t("web-saved", { path: made }));
  };
  const menu = (e: MouseEvent) => openMenu(e, [
    { label: t("web-save-note"), icon: <FileDown />, run: () => void save() },
    { label: t("web-open-browser"), icon: <ExternalLink />, run: () => void backend.openUrl(url()) },
    { label: t("web-copy-address"), icon: <Copy />, run: () => void navigator.clipboard?.writeText(url()).then(() => toast(t("copied"))) },
  ]);

  // ---------- Keeping the native page over its area ----------
  const want = () => native && !!url() && !article() && !webViewFailed();
  let last = "";
  const place = () => {
    if (!want()) { if (last) { last = ""; void hidePage(id, me); } return; }
    const r = stage.getBoundingClientRect();
    const over = [...document.querySelectorAll<HTMLElement>(OVER)].some((el) => {
      const o = el.getBoundingClientRect();
      return o.width > 0 && o.height > 0 && o.left < r.right && o.right > r.left && o.top < r.bottom && o.bottom > r.top && getComputedStyle(el).visibility !== "hidden";
    });
    setCovered(over);
    if (over || r.width < 20 || r.height < 20) { if (last) { last = ""; void hidePage(id, me); } return; }
    const k = window.devicePixelRatio || 1;
    const area: Area = { x: Math.round(r.left * k), y: Math.round(r.top * k), width: Math.round(r.width * k), height: Math.round(r.height * k) };
    const key = Object.values(area).join();
    if (key === last) return;
    last = key;
    void showPage(id, url(), area, me);
  };
  onMount(() => {
    if (!url()) field.focus();
    if (!native) return;
    const size = new ResizeObserver(place);
    size.observe(stage);
    const added = new MutationObserver(place);
    added.observe(document.body, { childList: true });
    window.addEventListener("resize", place);
    // Panels slide and menus open inside the page's own tree: look a few times a second while someone is here.
    let ticks = 0;
    const timer = setInterval(() => {
      if (activity() === "away") return;
      place();
      // Sites that change page without loading one only show it in their address.
      if (last && ++ticks % 8 === 0) void syncAddress(id);
    }, 200);
    onCleanup(() => { size.disconnect(); added.disconnect(); window.removeEventListener("resize", place); clearInterval(timer); void hidePage(id, me); });
  });
  createEffect(on(want, () => queueMicrotask(place)));

  const readerClick = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest("a");
    const href = a?.getAttribute("href") ?? "";
    if (!a) return;
    e.preventDefault();
    e.stopPropagation();
    if (!/^https?:/i.test(href)) return;
    if (e.ctrlKey || e.metaKey || e.button === 1) openWebTab(href); else go(href);
  };

  return (
    <div class="web-view">
      <form class="web-bar" role="toolbar" aria-label={t("view-web")} onSubmit={submit}>
        <button type="button" class="icon-btn sm" disabled={!url()} title={t("nav-back")} aria-label={t("nav-back")} onClick={() => step("back")}><ArrowLeft class="flip-rtl" /></button>
        <button type="button" class="icon-btn sm" disabled={!url()} title={t("nav-forward")} aria-label={t("nav-forward")} onClick={() => step("forward")}><ArrowRight class="flip-rtl" /></button>
        <button type="button" class="icon-btn sm" disabled={!url()} title={t(pageLoading(id) ? "web-stop" : "web-reload")} aria-label={t(pageLoading(id) ? "web-stop" : "web-reload")} onClick={reload}>
          <Show when={pageLoading(id)} fallback={<RotateCw />}><X /></Show>
        </button>
        <input ref={field} class="input sm web-address" type="text" inputmode="url" dir="auto" autocomplete="off" spellcheck={false} aria-label={t("web-address")} placeholder={t("web-address")}
          value={typed() ?? url()} onInput={(e) => setTyped(e.currentTarget.value)} onFocus={(e) => e.currentTarget.select()} onBlur={() => { if (url()) setTyped(null); }}
          onKeyDown={(e) => { if (e.key === "Escape") { setTyped(null); e.currentTarget.value = url(); e.currentTarget.blur(); } }} />
        <button type="button" class="icon-btn sm" disabled={!url() || busy()} aria-pressed={!!article()} title={t("web-reader")} aria-label={t("web-reader")} onClick={() => void toggleReader()}><Glasses /></button>
        <button type="button" class="icon-btn sm" disabled={!url()} aria-haspopup="menu" title={t("note-more")} aria-label={t("note-more")} onClick={menu}><Ellipsis /></button>
      </form>
      <div class="web-stage" ref={stage} aria-busy={pageLoading(id)}>
        <Switch>
          <Match when={article()}>
            {(a) => (
              <div class="web-reader">
                <article class="reader markdown-body" dir={a().dir} onClick={readerClick} onAuxClick={readerClick}>
                  <h1>{a().title}</h1>
                  <p class="muted">{[a().byline, a().site || hostOf(a().url)].filter(Boolean).join(" · ")}</p>
                  <div innerHTML={a().html} />
                </article>
              </div>
            )}
          </Match>
          <Match when={!url()}>
            <div class="web-start">
              <Show when={webDoc.state.recent.length} fallback={<div class="empty-state"><Globe class="web-mark" aria-hidden="true" /><p>{t("web-start-hint")}</p></div>}>
                <h2 class="section-title">{t("web-recent")}</h2>
                <ul class="web-recent">
                  <For each={webDoc.state.recent}>
                    {(r) => <li><button onClick={() => go(r.url)}><Globe aria-hidden="true" /><span dir="auto">{r.title}</span><small dir="ltr">{hostOf(r.url)}</small></button></li>}
                  </For>
                </ul>
              </Show>
            </div>
          </Match>
          <Match when={native && webViewFailed()}>
            <div class="empty-state">
              <Globe class="web-mark" aria-hidden="true" />
              <p>{t("web-unavailable")}</p>
              <div class="row">
                <button class="btn primary" onClick={() => void backend.openUrl(url())}>{t("web-open-browser")}</button>
                <button class="btn" disabled={busy()} onClick={() => void toggleReader()}>{t("web-reader")}</button>
              </div>
            </div>
          </Match>
          <Match when={!native}>
            <iframe ref={frame} class="web-frame" src={url()} title={webTab(path)?.title || hostOf(url())} sandbox="allow-scripts allow-forms allow-popups" referrerpolicy="no-referrer" />
          </Match>
          <Match when={covered()}>
            <div class="empty-state"><Globe class="web-mark" aria-hidden="true" /><p dir="auto">{webTab(path)?.title || hostOf(url())}</p></div>
          </Match>
        </Switch>
      </div>
    </div>
  );
}
