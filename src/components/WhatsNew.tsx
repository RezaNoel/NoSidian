// "What's new" after an update: three pages (the version, what was added,
// what was fixed), then "Got it" or "Don't show again". Swipe, arrow keys or
// the buttons move between pages. Same panel on desktop, phones and the web app.
import { For, Show, createMemo, createResource, createSignal } from "solid-js";
import { ArrowLeft, ArrowRight, Sparkles, Wrench } from "lucide-solid";
import { Modal } from "./Modal";
import logo from "../assets/logo.png";
import { dir, locale, t } from "../i18n";
import { inlineHtml } from "../core/releaseNotes";
import { appVersion, closeWhatsNew, loadWhatsNew, whatsNewOpen } from "../state/whatsNew";

const PAGES = 3;

/** Persian digits in version numbers when the app is in Persian. */
const num = (s: string) => (locale() === "fa" ? s.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]) : s);

export function WhatsNew() {
  const [notes] = createResource(() => [locale(), whatsNewOpen() === "manual"] as const, ([lang, all]) => loadWhatsNew(lang, all));
  const [page, setPage] = createSignal(0);
  const many = () => (notes()?.length ?? 0) > 1;
  const added = createMemo(() => (notes() ?? []).flatMap((n) => n.added.length ? [{ version: n.version, items: n.added }] : []));
  const fixed = createMemo(() => (notes() ?? []).flatMap((n) => n.fixed.length ? [{ version: n.version, items: n.fixed }] : []));
  const count = (groups: { items: string[] }[]) => groups.reduce((s, g) => s + g.items.length, 0);
  const intro = () => notes()?.[0]?.intro ?? [];

  const go = (d: number) => setPage((p) => Math.min(PAGES - 1, Math.max(0, p + d)));
  // In right-to-left languages "next" is to the left.
  const rtl = () => dir() === "rtl";
  const onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("button, a")) { if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return; }
    if (e.key === "ArrowRight") { e.preventDefault(); go(rtl() ? -1 : 1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); go(rtl() ? 1 : -1); }
  };
  let startX = 0, startY = 0;
  const onDown = (e: PointerEvent) => { if (e.pointerType !== "mouse") { startX = e.clientX; startY = e.clientY; } };
  const onUp = (e: PointerEvent) => {
    if (e.pointerType === "mouse") return;
    const dx = e.clientX - startX, dy = e.clientY - startY;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    go((dx < 0) !== rtl() ? 1 : -1);
  };

  const List = (p: { groups: { version: string; items: string[] }[]; empty: string }) => (
    <Show when={p.groups.length} fallback={<p class="wn-empty">{p.empty}</p>}>
      <For each={p.groups}>{(g) => (
        <>
          <Show when={many()}><h4 class="wn-ver-head">{t("whats-new-version", { version: num(g.version) })}</h4></Show>
          <ul class="wn-list">
            <For each={g.items}>{(item) => <li dir="auto" innerHTML={inlineHtml(item)} />}</For>
          </ul>
        </>
      )}</For>
    </Show>
  );

  return (
    <Modal title={t("whats-new-title")} hideTitle onClose={() => closeWhatsNew()} class="wn-modal" focusBox>
      <div class="wn" onKeyDown={onKey} onPointerDown={onDown} onPointerUp={onUp}>
        <div class="wn-viewport">
          <div class="wn-track" style={{ transform: `translateX(${(rtl() ? 1 : -1) * page() * 100}%)` }}>
            <section class="wn-page wn-hero" aria-hidden={page() !== 0} inert={page() !== 0}>
              <img class="wn-logo" src={logo} alt="" width={88} height={88} draggable={false} />
              <p class="wn-kicker">{t("whats-new-title")}</p>
              <h3 class="wn-headline">{t("whats-new-headline", { version: num(appVersion()) })}</h3>
              <Show when={!notes.loading} fallback={<p class="wn-intro muted">…</p>}>
                <For each={intro().length ? intro() : [t("whats-new-intro-fallback")]}>{(p) => <p class="wn-intro" dir="auto" innerHTML={inlineHtml(p)} />}</For>
                <div class="wn-stats">
                  <button class="wn-stat" onClick={() => setPage(1)}><Sparkles aria-hidden="true" /><b>{num(String(count(added())))}</b><span>{t("whats-new-new")}</span></button>
                  <button class="wn-stat" onClick={() => setPage(2)}><Wrench aria-hidden="true" /><b>{num(String(count(fixed())))}</b><span>{t("whats-new-fixed")}</span></button>
                </div>
              </Show>
            </section>
            <section class="wn-page" aria-hidden={page() !== 1} inert={page() !== 1}>
              <h3 class="wn-page-title"><span class="wn-badge"><Sparkles aria-hidden="true" /></span>{t("whats-new-new")}</h3>
              <div class="wn-scroll"><List groups={added()} empty={t("whats-new-none-new")} /></div>
            </section>
            <section class="wn-page" aria-hidden={page() !== 2} inert={page() !== 2}>
              <h3 class="wn-page-title"><span class="wn-badge fix"><Wrench aria-hidden="true" /></span>{t("whats-new-fixed")}</h3>
              <div class="wn-scroll"><List groups={fixed()} empty={t("whats-new-none-fixed")} /></div>
            </section>
          </div>
        </div>

        <div class="wn-dots" role="tablist" aria-label={t("whats-new-pages")}>
          <For each={[0, 1, 2]}>{(i) => (
            <button role="tab" class="wn-dot" aria-selected={page() === i} aria-label={t("whats-new-page", { current: i + 1, total: PAGES })} onClick={() => setPage(i)} />
          )}</For>
        </div>

        <footer class="wn-foot">
          <Show when={page() === PAGES - 1} fallback={
            <>
              <button class="btn ghost wn-back" disabled={page() === 0} onClick={() => go(-1)}>
                <Show when={rtl()} fallback={<ArrowLeft aria-hidden="true" />}><ArrowRight aria-hidden="true" /></Show>{t("whats-new-back")}
              </button>
              <button class="btn primary wn-next" onClick={() => go(1)}>
                {t("whats-new-next")}<Show when={rtl()} fallback={<ArrowRight aria-hidden="true" />}><ArrowLeft aria-hidden="true" /></Show>
              </button>
            </>
          }>
            <button class="btn ghost wn-never" onClick={() => closeWhatsNew(true)}>{t("whats-new-never")}</button>
            <button class="btn primary wn-ok" data-autofocus onClick={() => closeWhatsNew()}>{t("whats-new-ok")}</button>
          </Show>
        </footer>
      </div>
    </Modal>
  );
}
