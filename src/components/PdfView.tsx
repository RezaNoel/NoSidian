// PDF viewer: lazy page rendering with a selectable text layer, zoom and fit
// width, page jump, thumbnails and outline, search, reading tints, and tools
// that turn a selection into a quote note or a flashcard.
import { For, Show, createEffect, createSignal, on, onCleanup, onMount, untrack } from "solid-js";
import { BookOpen, BookmarkPlus, Brain, CaseSensitive, ChevronLeft, ChevronRight, Eraser, Highlighter, Link2, MousePointer2, MoveHorizontal, PanelLeft, PenLine, Quote, Search, Type, WholeWord, ZoomIn, ZoomOut } from "lucide-solid";
import { PageAnnots, PdfTools, colorMenu, highlightSelection, markAt, marksOf, removeMark, type PdfTool } from "./PdfAnnots";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { drawPage, loadPdfjs } from "../lib/pdfjs";
import { t, tPlain } from "../i18n";
import { backend } from "../backend";
import { announce } from "../a11y/announcer";
import { appendToNote } from "../state/vault";
import { pdfPages, pdfPassage, setPdfPage, setPdfPassage } from "../state/pdf";
import { findInPage, paintSpans, selectedSpan, type PdfSpan, type TextPiece } from "../lib/pdfText";
import { pref, setPref } from "../state/prefs";
import { openMenu } from "./ContextMenu";
import { toast } from "../state/ui";
import { appendCard, cardsPath } from "../state/srs";

type Tint = "none" | "dark" | "sepia";
interface OutlineItem { title: string; page: number; depth: number }

const notesPathFor = (path: string) => `${path.replace(/\.pdf$/i, "")} ${t("pdf-notes-suffix")}.md`;

export function PdfView(props: { path: string }) {
  let scroller!: HTMLDivElement;
  let searchBox!: HTMLInputElement;
  const [doc, setDoc] = createSignal<PDFDocumentProxy | null>(null);
  const [error, setError] = createSignal(false);
  const [pageCount, setPageCount] = createSignal(0);
  const [page, setPage] = createSignal(pdfPages[props.path] ?? 1);
  const [scale, setScale] = createSignal(1.2);
  const [tint, setTint] = createSignal<Tint>("none");
  const [side, setSide] = createSignal<"none" | "thumbs" | "outline" | "marks">("none");
  const [tool, setTool] = createSignal<PdfTool>("select");
  const [outline, setOutline] = createSignal<OutlineItem[]>([]);
  const [query, setQuery] = createSignal("");
  const [hits, setHits] = createSignal<{ page: number; span: PdfSpan }[]>([]);
  const [hitIndex, setHitIndex] = createSignal(0);
  const [matchCase, setMatchCase] = createSignal(false);
  const [wholeWord, setWholeWord] = createSignal(false);
  /** Pages run from right to left when the file says so. */
  const [rtl, setRtl] = createSignal(false);
  const layout = () => pref("pdfPages");
  const sizes: { w: number; h: number }[] = [];
  const rendered = new Map<number, number>(); // page -> scale it was drawn at
  const texts = new Map<number, TextPiece[]>();
  let observer: IntersectionObserver | undefined;
  let disposed = false;
  let task: { destroy(): Promise<void> } | undefined;

  onMount(async () => {
    try {
      const lib = await loadPdfjs();
      const bytes = await backend.fileRead(props.path);
      const loading = lib.getDocument({ data: bytes.slice() });
      task = loading;
      const pdf = await loading.promise;
      if (disposed) return void task.destroy();
      for (let i = 1; i <= pdf.numPages; i++) {
        const vp = (await pdf.getPage(i)).getViewport({ scale: 1 });
        sizes.push({ w: vp.width, h: vp.height });
      }
      setRtl(((await pdf.getViewerPreferences().catch(() => null)) as { Direction?: string } | null)?.Direction === "R2L");
      setDoc(pdf);
      setPageCount(pdf.numPages);
      void loadOutline(pdf);
      requestAnimationFrame(() => goTo(Math.min(page(), pdf.numPages), false));
    } catch {
      setError(true);
    }
  });
  onCleanup(() => { disposed = true; observer?.disconnect(); void task?.destroy(); });

  async function loadOutline(pdf: PDFDocumentProxy) {
    const items: OutlineItem[] = [];
    const walk = async (nodes: Awaited<ReturnType<PDFDocumentProxy["getOutline"]>>, depth: number) => {
      for (const n of nodes ?? []) {
        let target = 1;
        try {
          const dest = typeof n.dest === "string" ? await pdf.getDestination(n.dest) : n.dest;
          if (dest?.[0]) target = (await pdf.getPageIndex(dest[0] as never)) + 1;
        } catch { /* unresolvable entries point at page 1 */ }
        items.push({ title: n.title, page: target, depth });
        await walk(n.items, depth + 1);
      }
    };
    await walk(await pdf.getOutline(), 0);
    setOutline(items);
  }

  async function renderPage(n: number) {
    const pdf = doc();
    const host = scroller?.querySelector<HTMLElement>(`[data-page="${n}"] .pdf-render`);
    if (!pdf || !host || rendered.get(n) === scale()) return;
    const s = scale();
    rendered.set(n, s);
    await drawPage(pdf, n, s, host, () => rendered.get(n) !== s);
    if (rendered.get(n) !== s) return;
    paint(n);
    if (pdfPassage()?.path === props.path && pdfPassage()!.page === n) showPassage();
  }

  // Lazy rendering: draw pages as they scroll near the viewport, track the current page.
  createEffect(on([doc, scale], () => {
    if (!doc()) return;
    observer?.disconnect();
    observer = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) void renderPage(Number((e.target as HTMLElement).dataset.page));
    }, { root: scroller, rootMargin: "600px 0px" });
    queueMicrotask(() => scroller?.querySelectorAll("[data-page]").forEach((el) => observer!.observe(el)));
  }));

  const onScroll = () => {
    const mid = scroller.scrollTop + scroller.clientHeight / 3;
    for (const el of scroller.querySelectorAll<HTMLElement>("[data-page]")) {
      if (el.offsetTop + el.offsetHeight > mid) {
        const n = Number(el.dataset.page);
        // Of two pages side by side, the one that was gone to stays the current one.
        const now = scroller.querySelector<HTMLElement>(`[data-page="${page()}"]`);
        if (layout() !== "single" && now && Math.abs(page() - n) === 1 && rowOf(page()) === rowOf(n)) break;
        if (n !== page()) { setPage(n); setPdfPage(props.path, n); }
        break;
      }
    }
  };

  /** First page of the row a page is in. */
  const rowOf = (n: number) => (layout() === "single" ? n : layout() === "odd" ? n - ((n - 1) % 2) : n === 1 ? 1 : n - (n % 2));
  const turn = (d: 1 | -1) => goTo(layout() === "single" ? page() + d : d > 0 ? rowOf(page()) + (layout() === "even" && page() === 1 ? 1 : 2) : rowOf(Math.max(1, rowOf(page()) - 1)));

  function goTo(n: number, smooth = true) {
    const target = Math.max(1, Math.min(pageCount() || 1, n));
    setPage(target);
    setPdfPage(props.path, target);
    scroller?.querySelector<HTMLElement>(`[data-page="${target}"]`)?.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "auto" });
  }

  createEffect(on(layout, () => requestAnimationFrame(() => doc() && goTo(page(), false)), { defer: true }));

  // A link to a passage: its page is drawn first, then the passage is marked and brought into view.
  const showPassage = () => {
    const at = pdfPassage();
    if (at?.path !== props.path) return;
    const mark = paint(at.page);
    if (mark) requestAnimationFrame(() => mark.scrollIntoView({ block: "center" }));
  };
  createEffect(on(pdfPassage, (at) => { if (at?.path === props.path && doc()) showPassage(); }, { defer: true }));
  // The app's own "find" key, pressed anywhere while this PDF is in front.
  const onFind = () => { if (scroller.closest(".pane.focused") || !document.querySelector(".pane.focused .pdf-view")) { searchBox.focus(); searchBox.select(); } };
  window.addEventListener("nosidian:find-pdf", onFind);
  onCleanup(() => window.removeEventListener("nosidian:find-pdf", onFind));
  const clearPassage = () => {
    const at = pdfPassage();
    if (at?.path !== props.path) return;
    setPdfPassage(null);
    paint(at.page);
  };

  // Opening `file.pdf#page=N` while this tab is open jumps to that page.
  createEffect(on(() => pdfPages[props.path], (p) => { if (p && p !== page() && doc()) goTo(p); }, { defer: true }));

  const zoom = (f: number) => setScale((s) => Math.round(Math.max(0.4, Math.min(4, s * f)) * 100) / 100);
  const fitWidth = () => {
    // Side by side, both columns are as wide as their widest page.
    const odd = Math.max(0, ...sizes.filter((_, i) => i % 2 === 0).map((x) => x.w)), even = Math.max(0, ...sizes.filter((_, i) => i % 2 === 1).map((x) => x.w));
    const w = layout() === "single" ? sizes[page() - 1]?.w : odd + even;
    if (w) setScale(Math.round(((scroller.clientWidth - (layout() === "single" ? 48 : 62)) / w) * 100) / 100);
  };

  async function pieces(n: number): Promise<TextPiece[]> {
    if (!texts.has(n)) {
      const c = await (await doc()!.getPage(n)).getTextContent();
      texts.set(n, c.items.filter((i) => "str" in i));
    }
    return texts.get(n)!;
  }

  let searchRun = 0;
  const [searched, setSearched] = createSignal("");
  async function search() {
    const run = ++searchRun;
    const q = query().trim();
    const found: { page: number; span: PdfSpan }[] = [];
    if (q && doc()) for (let i = 1; i <= pageCount(); i++) {
      for (const span of findInPage(await pieces(i), q, { word: wholeWord(), matchCase: matchCase() })) found.push({ page: i, span });
      if (run !== searchRun) return;
    }
    setSearched(query());
    setHits(found);
    // The first match from the page in view on.
    const first = Math.max(0, found.findIndex((h) => h.page >= page()));
    setHitIndex(first);
    if (q) announce(found.length ? t("pdf-matches", { count: found.length }) : t("pdf-no-matches"));
    for (const n of rendered.keys()) paint(n);
    if (found.length) showHit(first);
  }
  createEffect(on([matchCase, wholeWord], () => void search(), { defer: true }));
  /** Mark the matches and the linked passage on a drawn page; returns the first mark of that passage. */
  function paint(n: number): HTMLElement | null {
    const layer = scroller?.querySelector(`[data-page="${n}"] .textLayer`);
    if (!layer) return null;
    const now = untrack(() => hits()[hitIndex()]), at = untrack(pdfPassage);
    const spans = untrack(hits).filter((h) => h.page === n).map((h) => ({ span: h.span, class: h === now ? "pdf-hit now" : "pdf-hit" }));
    const linked = at?.path === props.path && at.page === n;
    const marks = paintSpans(layer, linked ? [{ span: at.span, class: "pdf-passage" }, ...spans] : spans);
    return linked ? marks[0] : null;
  }
  function showHit(i: number) {
    const before = hits()[hitIndex()]?.page;
    setHitIndex(i);
    const h = hits()[i];
    if (before && before !== h.page) paint(before);
    paint(h.page);
    const mark = () => scroller.querySelector(`[data-page="${h.page}"] .pdf-hit.now`);
    if (mark()) { mark()!.scrollIntoView({ block: "center" }); return; }
    // The page is not drawn yet: go there, and to the match once it is.
    goTo(h.page, false);
    let tries = 0;
    const wait = setInterval(() => { const m = mark(); if (m && hits()[hitIndex()] === h) m.scrollIntoView({ block: "center" }); if (m || ++tries > 30) clearInterval(wait); }, 100);
  }
  const nextHit = (d: number) => {
    const list = hits();
    if (!list.length) return;
    showHit((hitIndex() + d + list.length) % list.length);
  };

  const selection = () => {
    const sel = window.getSelection();
    const text = sel && scroller.contains(sel.anchorNode) ? sel.toString().replace(/\s+/g, " ").trim() : "";
    if (!text) toast(t("pdf-select-first"));
    return text;
  };
  /** A link to the selected passage, or to the page in view. */
  const link = () => {
    const sel = window.getSelection();
    const at = sel && scroller.contains(sel.anchorNode) ? selectedSpan(sel) : null;
    return at ? `[[${props.path}#page=${at.page}&selection=${at.span.join(",")}|${tPlain("pdf-link-label", { name: props.path.split("/").pop()!.replace(/\.pdf$/i, ""), page: at.page })}]]` : `[[${props.path}#page=${page()}]]`;
  };
  const copy = (text: string) => void navigator.clipboard?.writeText(text).then(() => toast(t("copied")));
  const linkTo = (n: number) => `[[${props.path}#page=${n}]]`;

  async function extract() {
    const text = selection();
    if (!text) return;
    await appendToNote(notesPathFor(props.path), `> ${text}\n> — ${link()}`);
    toast(t("pdf-extracted", { name: notesPathFor(props.path).split("/").pop()! }));
  }
  async function toCard() {
    const text = selection();
    if (!text) return;
    await appendCard(`${t("pdf-card-question", { page: page() })} ${link()}`, text);
    toast(t("pdf-card-added", { name: cardsPath() }));
  }

  const onKey = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === "KeyF") { e.preventDefault(); e.stopPropagation(); searchBox.focus(); searchBox.select(); return; }
    if ((e.target as HTMLElement).matches("input, textarea, select")) return;
    if (e.key === "PageDown" || (e.key === "ArrowRight" && !e.ctrlKey)) { e.preventDefault(); turn(1); }
    if (e.key === "PageUp" || (e.key === "ArrowLeft" && !e.ctrlKey)) { e.preventDefault(); turn(-1); }
    if ((e.ctrlKey || e.metaKey) && (e.key === "=" || e.key === "+")) { e.preventDefault(); zoom(1.15); }
    if ((e.ctrlKey || e.metaKey) && e.key === "-") { e.preventDefault(); zoom(1 / 1.15); }
  };

  return (
    <div class="pdf-view" data-tint={tint()} onKeyDown={onKey}>
      <div class="pdf-toolbar" role="toolbar" aria-label={t("pdf-label", { name: props.path.split("/").pop()! })}>
        <button class="icon-btn" aria-pressed={side() !== "none"} title={t("pdf-sidebar")} aria-label={t("pdf-sidebar")} onClick={() => setSide((s) => (s === "none" ? "thumbs" : "none"))}><PanelLeft class="flip-rtl" /></button>
        <button class="icon-btn" title={t("pdf-prev")} aria-label={t("pdf-prev")} disabled={page() <= 1} onClick={() => turn(-1)}><ChevronLeft class="flip-rtl" /></button>
        <label class="pdf-page">
          <span class="sr-only">{t("pdf-page")}</span>
          <input type="number" min="1" max={pageCount()} value={page()} onChange={(e) => goTo(Number(e.currentTarget.value))} />
          <span aria-hidden="true">/ {pageCount()}</span>
        </label>
        <button class="icon-btn" title={t("pdf-next")} aria-label={t("pdf-next")} disabled={page() >= pageCount()} onClick={() => turn(1)}><ChevronRight class="flip-rtl" /></button>
        <span class="tb-sep" />
        <button class="icon-btn" title={t("pdf-zoom-out")} aria-label={t("pdf-zoom-out")} onClick={() => zoom(1 / 1.15)}><ZoomOut /></button>
        <span class="pdf-zoom" aria-live="polite">{Math.round(scale() * 100)}%</span>
        <button class="icon-btn" title={t("pdf-zoom-in")} aria-label={t("pdf-zoom-in")} onClick={() => zoom(1.15)}><ZoomIn /></button>
        <button class="icon-btn" title={t("pdf-fit-width")} aria-label={t("pdf-fit-width")} onClick={fitWidth}><MoveHorizontal /></button>
        <button class="icon-btn" aria-haspopup="menu" title={t("pdf-layout")} aria-label={t("pdf-layout")} onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); openMenu({ clientX: b.left, clientY: b.bottom + 4 }, (["single", "odd", "even"] as const).map((id) => ({ label: t(`pdf-layout-${id}`), mark: layout() === id, run: () => setPref("pdfPages", id) }))); }}><BookOpen /></button>
        <span class="tb-sep" />
        <PdfTools tool={tool()} setTool={setTool} onHighlight={() => { if (highlightSelection(props.path, scroller)) setTool("select"); }}
          icons={{ select: () => <MousePointer2 />, highlight: () => <Highlighter />, draw: () => <PenLine />, text: () => <Type />, erase: () => <Eraser /> }} />
        <span class="tb-sep" />
        <form class="pdf-search" role="search" onSubmit={(e) => { e.preventDefault(); void search(); }}>
          <Search aria-hidden="true" />
          <input ref={searchBox} type="search" placeholder={t("pdf-search")} aria-label={t("pdf-search")} value={query()} onInput={(e) => setQuery(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Enter" && hits().length && searched() === query()) { e.preventDefault(); nextHit(e.shiftKey ? -1 : 1); } }} />
          <button type="button" class="icon-btn sm" aria-pressed={matchCase()} title={t("find-case")} aria-label={t("find-case")} onClick={() => setMatchCase((v) => !v)}><CaseSensitive /></button>
          <button type="button" class="icon-btn sm" aria-pressed={wholeWord()} title={t("find-word")} aria-label={t("find-word")} onClick={() => setWholeWord((v) => !v)}><WholeWord /></button>
          <Show when={hits().length}>
            <span class="count">{hitIndex() + 1}/{hits().length}</span>
            <button type="button" class="icon-btn sm" aria-label={t("pdf-prev")} onClick={() => nextHit(-1)}><ChevronLeft class="flip-rtl" /></button>
            <button type="button" class="icon-btn sm" aria-label={t("pdf-next")} onClick={() => nextHit(1)}><ChevronRight class="flip-rtl" /></button>
          </Show>
        </form>
        <span class="tb-fill" />
        <select class="select sm" aria-label={t("pdf-tint")} value={tint()} onChange={(e) => setTint(e.currentTarget.value as Tint)}>
          <option value="none">{t("pdf-tint-none")}</option>
          <option value="dark">{t("pdf-tint-dark")}</option>
          <option value="sepia">{t("pdf-tint-sepia")}</option>
        </select>
        <button class="icon-btn" title={t("pdf-extract")} aria-label={t("pdf-extract")} onClick={() => void extract()}><Quote /></button>
        <button class="icon-btn" title={t("pdf-to-card")} aria-label={t("pdf-to-card")} onClick={() => void toCard()}><Brain /></button>
        <button class="icon-btn" title={t("pdf-copy-link")} aria-label={t("pdf-copy-link")} onMouseDown={(e) => e.preventDefault()} onClick={() => copy(link())}><Link2 /></button>
      </div>
      <div class="pdf-body">
        <Show when={side() !== "none"}>
          <aside class="pdf-side" aria-label={t("pdf-sidebar")}>
            <div class="segmented compact" role="tablist">
              <button role="tab" aria-selected={side() === "thumbs"} onClick={() => setSide("thumbs")}>{t("pdf-thumbs")}</button>
              <button role="tab" aria-selected={side() === "outline"} onClick={() => setSide("outline")}>{t("pdf-outline")}</button>
              <button role="tab" aria-selected={side() === "marks"} onClick={() => setSide("marks")}>{t("pdf-marks")}</button>
            </div>
            <Show when={side() === "marks"}>
              <Show when={marksOf(props.path).length} fallback={<p class="empty sm">{t("pdf-marks-empty")}</p>}>
                <ul class="pdf-marks">
                  <For each={[...marksOf(props.path)].sort((a, b) => a.page - b.page || (a.rects?.[0]?.[1] ?? a.y ?? a.points?.[0]?.[1] ?? 0) - (b.rects?.[0]?.[1] ?? b.y ?? b.points?.[0]?.[1] ?? 0))}>
                    {(m) => (
                      <li class="pdf-mark-row">
                        <button class="list-row" onClick={() => goTo(m.page)}>
                          <span class="hl-dot" style={{ background: m.color }} aria-hidden="true" />
                          <span class="list-title" dir="auto">{m.text || t(m.kind === "ink" ? "pdf-tool-draw" : "pdf-tool-text")}</span>
                          <span class="count">{m.page}</span>
                        </button>
                        <button class="icon-btn xs" aria-label={t("pdf-mark-delete")} title={t("pdf-mark-delete")} onClick={() => removeMark(props.path, m.id)}><Eraser /></button>
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
            </Show>
            <Show when={side() === "thumbs"}>
              <ol class="pdf-thumbs">
                <For each={Array.from({ length: pageCount() }, (_, i) => i + 1)}>
                  {(n) => <li><button class="pdf-thumb" aria-current={n === page() ? "page" : undefined} onClick={() => goTo(n)} onContextMenu={(e) => openMenu(e, [{ label: t("pdf-copy-page-link", { page: n }), run: () => copy(linkTo(n)) }])}><BookmarkPlus aria-hidden="true" />{t("pdf-page-of", { page: n, total: pageCount() })}</button></li>}
                </For>
              </ol>
            </Show>
            <Show when={side() === "outline"}>
              <Show when={outline().length} fallback={<p class="empty sm">{t("pdf-outline-empty")}</p>}>
                <ul class="pdf-outline">
                  <For each={outline()}>{(o) => <li style={{ "padding-inline-start": `${o.depth * 12}px` }}><button class="list-row" onClick={() => goTo(o.page)} onContextMenu={(e) => openMenu(e, [{ label: t("pdf-copy-page-link", { page: o.page }), run: () => copy(`[[${props.path}#page=${o.page}|${o.title.replace(/[[\]|]/g, " ").trim()}]]`) }])}><span class="list-title" dir="auto">{o.title}</span><span class="count">{o.page}</span></button></li>}</For>
                </ul>
              </Show>
            </Show>
          </aside>
        </Show>
        <div ref={scroller} class="pdf-pages" data-layout={layout()} dir={rtl() ? "rtl" : "ltr"} tabIndex={0} aria-label={t("pdf-label", { name: props.path.split("/").pop()! })} onScroll={onScroll}
          // With the highlight tool on, selecting text highlights it straight away.
          onMouseDown={(e) => { if (e.button === 0) clearPassage(); }}
          onMouseUp={() => { if (tool() === "highlight") queueMicrotask(() => highlightSelection(props.path, scroller)); }}
          onContextMenu={(e) => {
            const box = (e.target as HTMLElement).closest<HTMLElement>("[data-page]");
            if (!box) return;
            const text = window.getSelection()?.toString().replace(/\s+/g, " ").trim();
            if (text && scroller.contains(window.getSelection()!.anchorNode)) {
              const to = link();
              openMenu(e, [
                { label: t("menu-copy"), run: () => copy(text) },
                { label: t("pdf-copy-quote"), run: () => copy(`> ${text}\n\n${to}`) },
                { label: t("pdf-copy-passage"), run: () => copy(to) },
                { label: t("pdf-extract"), sep: true, run: () => void extract() },
                { label: t("pdf-to-card"), run: () => void toCard() },
              ]);
              return;
            }
            const r = box.getBoundingClientRect();
            const m = markAt(props.path, Number(box.dataset.page), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
            if (m) colorMenu(e, props.path, m);
          }}>
          <Show when={!error()} fallback={<p class="empty">{t("pdf-error")}</p>}>
            <Show when={doc()} fallback={<p class="empty">{t("pdf-loading")}</p>}>
              <For each={sizes}>
                {(sz, i) => (
                  <div class="pdf-page-box" data-page={i() + 1} role="region" aria-label={t("pdf-page-of", { page: i() + 1, total: pageCount() })} style={{ width: `${sz.w * scale()}px`, height: `${sz.h * scale()}px` }}>
                    <div class="pdf-render" />
                    <PageAnnots path={props.path} page={i() + 1} tool={tool()} />
                  </div>
                )}
              </For>
            </Show>
          </Show>
        </div>
      </div>
    </div>
  );
}
