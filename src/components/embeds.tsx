// Files and searches shown inside a note: PDF pages, a picture of a canvas
// and the notes a ```query block finds.
import { PathText } from "./PathText";
import { For, Show, createMemo, createResource, createSignal, onCleanup, onMount } from "solid-js";
import { render } from "solid-js/web";
import { ChevronLeft, ChevronRight, FileText, Search } from "lucide-solid";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { backend } from "../backend";
import { t } from "../i18n";
import { applyImgSpec, type ImgSpec } from "../lib/images";
import { noteTitle } from "../lib/markdown";
import { drawPage, loadPdfjs } from "../lib/pdfjs";
import { openPdfAt } from "../state/pdf";
import { contents, ensureLoaded, indexRev, openNote } from "../state/vault";
import { Highlighted, searchMarks } from "./listParts";
import { searchVault } from "../state/search";

// ---------- PDF ----------

function PdfEmbed(props: { path: string; page: number; height?: number }) {
  let pages!: HTMLDivElement;
  const [doc, setDoc] = createSignal<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = createSignal(false);
  const [page, setPage] = createSignal(props.page);
  const [size, setSize] = createSignal({ w: 612, h: 792 });
  const [width, setWidth] = createSignal(0);
  const drawn = new Map<number, number>();
  let task: { destroy(): Promise<void> } | undefined;
  let gone = false;
  let seen: IntersectionObserver | undefined;
  let resized: ResizeObserver | undefined;
  const scale = () => Math.max(0.2, (width() - 24) / size().w);
  const count = () => doc()?.numPages ?? 0;

  const goTo = (n: number) => {
    const at = Math.max(1, Math.min(count(), n));
    setPage(at);
    const box = pages.querySelector<HTMLElement>(`[data-page="${at}"]`);
    if (box) pages.scrollTop = box.offsetTop - 8;
  };
  const draw = (n: number) => {
    const pdf = doc(), s = scale();
    const host = pages.querySelector<HTMLElement>(`[data-page="${n}"] .pdf-render`);
    if (!pdf || !host || drawn.get(n) === s) return;
    drawn.set(n, s);
    void drawPage(pdf, n, s, host, () => gone || drawn.get(n) !== s);
  };

  onMount(async () => {
    resized = new ResizeObserver(() => {
      if (!pages.clientWidth || Math.abs(pages.clientWidth - width()) < 2) return;
      const at = page();
      setWidth(pages.clientWidth);
      if (!doc()) return;
      // The pages in view are drawn again at the new size.
      requestAnimationFrame(() => { goTo(at); for (const b of pages.querySelectorAll<HTMLElement>("[data-page]")) if (b.offsetTop < pages.scrollTop + pages.clientHeight && b.offsetTop + b.offsetHeight > pages.scrollTop) draw(Number(b.dataset.page)); });
    });
    resized.observe(pages);
    setWidth(pages.clientWidth || 600);
    try {
      const lib = await loadPdfjs();
      const bytes = await backend.fileRead(props.path);
      if (gone) return;
      const loading = lib.getDocument({ data: bytes.slice() });
      task = loading;
      const pdf = await loading.promise;
      const vp = (await pdf.getPage(Math.min(props.page, pdf.numPages))).getViewport({ scale: 1 });
      if (gone) return;
      setSize({ w: vp.width, h: vp.height });
      setDoc(pdf);
      seen = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) draw(Number((e.target as HTMLElement).dataset.page)); }, { root: pages, rootMargin: "300px 0px" });
      requestAnimationFrame(() => {
        if (gone) return;
        goTo(props.page);
        pages.querySelectorAll("[data-page]").forEach((x) => seen!.observe(x));
      });
    } catch {
      setFailed(true);
    }
  });
  onCleanup(() => { gone = true; seen?.disconnect(); resized?.disconnect(); void task?.destroy(); });

  const name = () => props.path.split("/").pop()!;
  return (
    <>
      <div class="pdf-embed-bar">
        <button type="button" class="link-btn" dir="auto" title={t("action-open")} onClick={() => openPdfAt(props.path, page())}><FileText aria-hidden="true" />{name()}</button>
        <Show when={count()}>
          <span class="pdf-embed-nav" dir="ltr">
            <button type="button" class="icon-btn xs" aria-label={t("pdf-prev")} title={t("pdf-prev")} disabled={page() <= 1} onClick={() => goTo(page() - 1)}><ChevronLeft /></button>
            <span class="count">{page()} / {count()}</span>
            <button type="button" class="icon-btn xs" aria-label={t("pdf-next")} title={t("pdf-next")} disabled={page() >= count()} onClick={() => goTo(page() + 1)}><ChevronRight /></button>
          </span>
        </Show>
      </div>
      <div ref={pages} class="pdf-pages" tabIndex={0} aria-label={t("pdf-label", { name: name() })} style={props.height ? { "block-size": `${props.height}px` } : undefined}
        onScroll={() => {
          const mid = pages.scrollTop + pages.clientHeight / 3;
          for (const b of pages.querySelectorAll<HTMLElement>("[data-page]")) if (b.offsetTop + b.offsetHeight > mid) { setPage(Number(b.dataset.page)); break; }
        }}>
        <Show when={doc()} fallback={<p class="empty">{t(failed() ? "pdf-error" : "pdf-loading")}</p>}>
          <For each={Array.from({ length: count() }, (_, i) => i + 1)}>
            {(n) => <div class="pdf-page-box" data-page={n} role="region" aria-label={t("pdf-page-of", { page: n, total: count() })} style={{ width: `${size().w * scale()}px`, height: `${size().h * scale()}px` }}><div class="pdf-render" /></div>}
          </For>
        </Show>
      </div>
    </>
  );
}

export const mountPdf = (host: HTMLElement, path: string, page: number, height?: number): (() => void) =>
  render(() => <PdfEmbed path={path} page={page} height={height} />, host);

// ---------- Canvas ----------

/** A picture of a canvas that opens it, or null for an empty one. */
export async function canvasPicture(path: string, spec: ImgSpec): Promise<HTMLElement | null> {
  await ensureLoaded(path);
  const [{ boardSvg }, { parseBoard }] = await Promise.all([import("./canvas/CanvasView"), import("../core/canvasDoc")]);
  const svg = boardSvg(parseBoard(contents[path] ?? ""), getComputedStyle(document.documentElement));
  if (!svg) return null;
  const box = document.createElement("span");
  box.className = "canvas-embed";
  const open = document.createElement("a");
  open.href = "#";
  open.className = "wikilink";
  open.dataset.target = path;
  const img = document.createElement("img");
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  img.alt = noteTitle(path);
  open.append(img);
  box.append(open);
  applyImgSpec(img, box, spec);
  return box;
}

// ---------- Search results ----------

function QueryEmbed(props: { query: string; from: string }) {
  const [hits] = createResource(() => ({ q: props.query, rev: indexRev() }), ({ q }) => (q ? searchVault(q, { limit: 200 }).catch(() => []) : []), { initialValue: [] });
  // The note with the query always contains its words.
  const list = () => (hits.latest ?? []).filter((h) => h.path !== props.from);
  const marks = createMemo(() => searchMarks(props.query));
  const go = async (path: string, line?: number) => {
    openNote(path);
    if (line !== undefined) (await import("./Editor")).revealLine(path, line);
  };
  return (
    <>
      <div class="query-head"><Search aria-hidden="true" /><span dir="auto">{props.query}</span><span class="count">{list().length}</span></div>
      <Show when={list().length} fallback={<Show when={!hits.loading}><p class="empty sm">{t("no-results")}</p></Show>}>
        <ul class="list search-results">
          <For each={list()}>
            {(r) => (
              <li class="search-hit">
                <button type="button" class="list-row" onClick={() => void go(r.path, r.matches[0]?.line)}>
                  <span class="list-title" dir="auto"><Highlighted text={r.title} marks={marks()} /></span>
                  <Show when={r.path.includes("/")}><span class="list-meta" dir="auto"><PathText path={r.path.slice(0, r.path.lastIndexOf("/"))} /></span></Show>
                </button>
                <Show when={r.matches.length}>
                  <ul class="line-matches">
                    <For each={r.matches}>
                      {(m) => <li><button type="button" class="line-match" onClick={() => void go(r.path, m.line)}><span class="line-no">{m.line + 1}</span><span class="list-snippet" dir="auto"><Highlighted text={m.text} marks={marks()} /></span></button></li>}
                    </For>
                  </ul>
                </Show>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </>
  );
}

export function mountQuery(host: HTMLElement, query: string, from: string): () => void {
  host.replaceChildren();
  return render(() => <QueryEmbed query={query} from={from} />, host);
}
