import { hooks, readingRev } from "../obsidian/hooks";
import {practiceButton} from "./practiceButton"
import {videoBody} from "../core/videoStudy"
// Rendered Markdown: math, callouts, code with copy, Mermaid, task toggles,
// embeds (images, audio, video, notes, PDFs), zoomable images and tags.
import { createEffect, createMemo, on, onCleanup } from "solid-js";
import { t } from "../i18n";
import { blocksOf, findAnchor, sectionOf, splitTarget } from "../lib/anchors";
import { headings, folderOf, hrefTarget, joinPath, linkName, renderMarkdown, resolveHref, resolveLink, toggleTask } from "../lib/markdown";
import { isNoteTarget } from "../lib/noteLinks";
import "../state/aliases";
import { blobUrl, fileKind, resolveAttachment } from "../lib/attachments";
import { readerFolds, revealHeading } from "./headingFolds";
import { pref } from "../state/prefs";
import { settings, themeIsLight } from "../state/settings";
import { setZoomImage, toast } from "../state/ui";
import { activePath, contents, createNote, ensureLoaded, markdownPaths, openNote, setContent, tree } from "../state/vault";
import { openPdfAt } from "../state/pdf";
import { openWebLink } from "../state/webViewer";
import { basesOn } from "../state/baseFiles";
import { parseSelection } from "../lib/pdfText";
import { Properties } from "./Properties";
import { mountPlayer } from "./MediaPlayer";
import { embedDroppedFiles, hasOsFiles } from "../state/dropFiles";
import { backend } from "../backend";
import { hoverRow, leaveRow } from "./HoverPreview";
import { parseImgSpec } from "../lib/images";
import { closeFootnote, showFootnote } from "./footnotePop";
import { audioEmbeds, linkCards, makeResizable, tableTools, tweetEmbeds, webEmbeds, youtubeEmbeds } from "./readerExtras";
import { mountPdf, mountQuery, canvasPicture } from "./embeds";
import { openMenu } from "./ContextMenu";
import { cssClassesOf } from "../lib/vaultEdit";
import { fromTop } from "../lib/linkText";
import { drawCalloutIcons } from "../lib/callouts";

type ReaderCtx = { path: string; editable: boolean; get: () => string; set: (text: string) => void };
const ctxOf = new WeakMap<HTMLElement, ReaderCtx>();

// Players mounted into rendered Markdown, per reader, disposed on re-render.
const players = new WeakMap<HTMLElement, (() => void)[]>();
export function disposePlayers(root: HTMLElement) {
  for (const d of players.get(root) ?? []) d();
  players.delete(root);
  disposeBases(root);
}

export const scrollReaderTo = (slug: string): boolean => scrollReaderToId(`h-${slug}`);

/** Scroll the reading view to a heading (`h-...`) or a block (`b-...`). */
function scrollReaderToId(id: string): boolean {
  // The same heading can also stand in an embedded note; the note's own wins.
  const all = [...(document.querySelector(".pane.focused") ?? document).querySelectorAll<HTMLElement>(`.reader [id="${CSS.escape(id)}"]`)];
  const at = all.find((x) => !x.closest(".note-embed")) ?? all[0];
  if (!at) return false;
  // A block's id sits at its end; an id on a line of its own comes after its block.
  const el = !at.classList.contains("block-id") ? at
    : at.tagName === "DIV" ? (at.previousElementSibling as HTMLElement | null) ?? at
    : at.closest<HTMLElement>("li, p, td, blockquote, h1, h2, h3, h4, h5, h6") ?? at;
  const section = el.closest<HTMLElement>(".reader > *");
  if (section) revealHeading(section);
  el.scrollIntoView({ block: "start" });
  if (el !== at) flash(el);
  el.setAttribute("tabindex", "-1");
  el.focus({ preventScroll: true });
  return true;
}

let mermaidSeq = 0;

async function renderMermaid(root: HTMLElement) {
  const blocks = [...root.querySelectorAll<HTMLElement>(".mermaid-block[data-mermaid]:not([data-done])")];
  if (!blocks.length) return;
  const { default: mermaid } = await import("mermaid");
  mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: root.hasAttribute("data-paper") || themeIsLight(settings.appearance) ? "default" : "dark", fontFamily: "inherit" });
  for (const el of blocks) {
    el.dataset.done = "1";
    const src = decodeURIComponent(el.dataset.mermaid ?? "");
    try {
      const { svg } = await mermaid.render(`mmd-${++mermaidSeq}`, src);
      el.innerHTML = svg;
      el.setAttribute("role", "img");
      el.setAttribute("aria-label", src.split("\n")[0].slice(0, 120));
      // Nodes with the class `internal-link` open the note they name.
      for (const n of el.querySelectorAll<SVGElement>("svg .node.internal-link")) n.dataset.target = n.textContent?.trim() ?? "";
    } catch (e) {
      el.innerHTML = "";
      const pre = document.createElement("pre");
      pre.className = "mermaid-error";
      pre.textContent = `${src}\n\n${String((e as Error)?.message ?? e)}`;
      el.append(pre);
    }
  }
}

/** Bases drawn inside a note, taken out before it is drawn again. */
const bases = new WeakMap<HTMLElement, (() => void)[]>();
const disposeBases = (root: HTMLElement) => { for (const off of bases.get(root) ?? []) off(); bases.delete(root); };
const keepBase = (top: HTMLElement, box: HTMLElement, off: () => void) => {
  // Drawn while the note was changing again: nobody would take it out.
  if (!box.isConnected) { off(); return; }
  bases.set(top, [...(bases.get(top) ?? []), off]);
};

/** `![[File.base]]` and `![[File.base#View]]`. */
async function embedBase(el: HTMLElement, target: string, from: string, top: HTMLElement) {
  const { name, frag } = splitTarget(target);
  const want = name.replace(/^\.?\//, "").toLowerCase();
  const path = (tree.notes.find((n) => n.path.toLowerCase() === want) ?? tree.notes.find((n) => n.path.split("/").pop()!.toLowerCase() === want.split("/").pop()))?.path;
  if (!path) {
    el.className = "embed missing";
    el.textContent = t("embed-missing", { name: target });
    return;
  }
  const box = document.createElement("div");
  box.className = "base-embed";
  el.replaceWith(box);
  const { mountBaseFile } = await import("./bases/BaseView");
  keepBase(top, box, await mountBaseFile(box, path, frag ?? undefined, ctxOf.get(top)?.path ?? from, !!ctxOf.get(top)?.editable));
}

/** ```base blocks written in the note itself. */
async function renderBaseBlocks(root: HTMLElement, path: string) {
  const blocks = [...root.querySelectorAll<HTMLElement>(".code-block")].filter((b) => b.querySelector(".code-lang")?.textContent?.trim() === "base" && !b.closest(".note-embed"));
  if (!blocks.length || !basesOn()) return;
  const { mountBaseBlock } = await import("./bases/BaseView");
  blocks.forEach((b, i) => {
    if (!b.isConnected) return;
    const box = document.createElement("div");
    box.className = "base-embed";
    const text = b.querySelector("code")?.textContent ?? "";
    b.replaceWith(box);
    keepBase(root, box, mountBaseBlock(box, path, i, text, !!ctxOf.get(root)?.editable));
  });
}

/** Notes inside notes stop here, like in Obsidian. */
const MAX_NESTED = 5;

/** Fill `<span class="embed">` places. `around` is what the embed stands in already, so a note that embeds itself ends. */
async function renderEmbeds(root: HTMLElement, from: string, around: string[] = [], top: HTMLElement = root) {
  const mounted = (unmount: () => void) => { const list = players.get(top) ?? []; list.push(unmount); players.set(top, list); };
  // Which embed of the same file each one is, so a change goes to the right one in the note.
  const seen = new Map<string, number>();
  for (const el of [...root.querySelectorAll<HTMLElement>("span.embed:not([data-done])")]) {
    el.dataset.done = "1";
    const target = el.dataset.embed ?? "";
    const kind = fileKind(target.split("#")[0]);
    if (/\.base(#|$)/i.test(target) && basesOn()) { await embedBase(el, target, from, top); continue; }
    if (/\.canvas$/i.test(target.split("#")[0])) {
      const want = fromTop(target.split("#")[0].trim(), from).replace(/^\.\//, "").toLowerCase();
      const boards = tree.notes.filter((n) => n.kind === "canvas").map((n) => n.path);
      const path = boards.find((p) => p.toLowerCase() === want) ?? boards.find((p) => p.split("/").pop()!.toLowerCase() === want.split("/").pop());
      const pic = path ? await canvasPicture(path, parseImgSpec(el.dataset.size ?? "")) : null;
      if (pic) el.replaceWith(pic);
      else { el.className = "embed missing"; el.textContent = path ? t("canvas-empty-export") : t("embed-missing", { name: target }); }
      continue;
    }
    if (!kind) {
      const { name, frag } = splitTarget(target);
      const path = name ? resolveLink(fromTop(name, from), markdownPaths()) : from;
      if (path) await ensureLoaded(path);
      // `#heading` or `#^block` embeds only that part.
      const key = `${path}#${frag}`;
      const part = path && around.length < MAX_NESTED && !around.includes(key) ? sectionOf(contents[path] ?? "", frag) : null;
      if (!path || part === null) {
        el.innerHTML = `<a class="wikilink" href="#"></a>`;
        el.firstElementChild!.setAttribute("data-target", target);
        el.firstElementChild!.textContent = target;
        continue;
      }
      const box = document.createElement("div");
      box.className = "note-embed markdown-body";
      box.dataset.path = path;
      box.innerHTML = renderMarkdown(part);
      // These boxes belong to the other note, so they are not ticked from here.
      for (const cb of box.querySelectorAll<HTMLInputElement>("input.task-box")) cb.disabled = true;
      const head = document.createElement("a");
      head.className = "note-embed-title wikilink";
      head.href = "#";
      head.dataset.target = frag ? `${path}#${frag}` : path;
      head.textContent = path.replace(/\.md$/i, "") + (frag ? ` › ${linkName(`#${frag}`)}` : "");
      box.prepend(head);
      el.replaceWith(box);
      if (around.length < MAX_NESTED) webParts(box, path, mounted);
      await renderEmbeds(box, path, [...around, key], top);
      await renderMermaid(box);
      continue;
    }
    const path = resolveAttachment(target, from);
    if (!path) {
      el.className = "embed missing";
      el.textContent = t("embed-missing", { name: target });
      continue;
    }
    if (kind === "pdf") {
      const at = (key: string) => Number(new RegExp(`[#&]${key}=(\\d+)`).exec(target)?.[1]) || undefined;
      const box = document.createElement("div");
      box.className = "pdf-embed";
      el.replaceWith(box);
      mounted(mountPdf(box, path, at("page") ?? 1, at("height")));
      continue;
    }
    // Size and alignment: `![[pic|center|300]]`, or the alt text of `![alt|300](pic)`.
    const spec = parseImgSpec(el.dataset.size ?? el.dataset.alt ?? "");
    const nth = seen.get(target) ?? 0;
    seen.set(target, nth + 1);
    try {
      const url = await blobUrl(path);
      let node: HTMLElement;
      if (kind === "image") {
        const img = document.createElement("img");
        img.src = url;
        img.alt = spec.text.join(" ") || path.split("/").pop()!;
        img.loading = "lazy";
        img.className = "zoomable";
        img.tabIndex = 0;
        const ctx = root === top ? ctxOf.get(top) : undefined;
        if (/#(.*&)?invert\b/i.test(target)) img.classList.add("img-invert");
        node = makeResizable(img, target, ctx, spec, nth);
      } else {
        node = document.createElement("div");
        node.className = "media-embed";
        mounted(mountPlayer(node, kind, url, path.split("/").pop()!));
      }
      el.replaceWith(node);
    } catch {
      el.className = "embed missing";
      el.textContent = t("embed-missing", { name: target });
    }
  }
}

/** Searches, web pages and players in a rendered note. */
function webParts(root: HTMLElement, path: string, mounted: (unmount: () => void) => void) {
  for (const el of root.querySelectorAll<HTMLElement>(".query-block[data-query]")) mounted(mountQuery(el, decodeURIComponent(el.dataset.query ?? ""), path));
  webEmbeds(root);
  drawCalloutIcons(root);
  youtubeEmbeds(root);
  audioEmbeds(root);
  tweetEmbeds(root);
}

/** Bring rendered Markdown to life: embeds, players, link cards, diagrams. */
export function enhance(root: HTMLElement, path: string): Promise<void> {
  disposePlayers(root);
  void renderBaseBlocks(root, path);
  const ctx = ctxOf.get(root);
  linkCards(root, path);
  for(const block of root.querySelectorAll(".code-block")){
   if(block.querySelector(".code-lang")?.textContent?.trim()!=="vid")continue
   const v=videoBody(block.querySelector("code")?.textContent||"",path)
   if(v)block.querySelector(".code-head")?.append(practiceButton(v))
  }
  webParts(root, path, (unmount) => { const list = players.get(root) ?? []; list.push(unmount); players.set(root, list); });
  if (ctx) tableTools(root, ctx);
  for (const b of root.querySelectorAll<HTMLButtonElement>(".code-copy")) {
    b.textContent = t("action-copy");
    b.setAttribute("aria-label", t("action-copy"));
  }
  for (const img of root.querySelectorAll<HTMLImageElement>("img:not(.zoomable)")) {
    img.classList.add("zoomable");
    img.tabIndex = 0;
  }
  for (const cb of root.querySelectorAll<HTMLInputElement>("input.task-box")) {
    cb.setAttribute("aria-label", cb.parentElement?.textContent?.trim().slice(0, 80) ?? "");
  }
  return renderEmbeds(root, path, [`${path}#`]).then(() => renderMermaid(root)).then(() => hooks.process?.(root, path));
}

/** Render a piece of Markdown from the note at `path` into `el`, with its embeds and links working; returns how to take it down. */
export function renderFragment(el: HTMLElement, md: string, path: string): () => void {
  let gone = false;
  el.innerHTML = renderMarkdown(md);
  for (const cb of el.querySelectorAll<HTMLInputElement>("input.task-box")) cb.disabled = true;
  el.addEventListener("click", (e) => { if (!zoomFrom(e)) clickLink(e, (x) => x.closest<HTMLElement>(".note-embed")?.dataset.path ?? path); });
  void enhance(el, path).then(() => { if (gone) disposePlayers(el); });
  return () => { gone = true; disposePlayers(el); };
}

/** The same for a plugin, which gets the finished parts and not the box they were made in. */
export async function renderInto(el: HTMLElement, md: string, path: string): Promise<() => void> {
  const box = document.createElement("div");
  box.innerHTML = renderMarkdown(md);
  await enhance(box, path);
  el.append(...box.childNodes);
  if (!el.dataset.links) {
    el.dataset.links = "on";
    el.addEventListener("click", (e) => { if (!e.defaultPrevented && !zoomFrom(e)) { e.stopPropagation(); clickLink(e, (x) => x.closest<HTMLElement>(".note-embed")?.dataset.path ?? path); } });
  }
  return () => disposePlayers(box);
}

const lettersOf = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** Scroll the reading view to the part a source line was written as. */
export async function revealLineInReader(path: string, line: number): Promise<void> {
  await ensureLoaded(path);
  const src = contents[path] ?? "";
  const head = headings(src).filter((h) => h.line <= line).pop();
  const want = lettersOf((src.split("\n")[line] ?? "").replace(/\]\([^)]*\)|\[\[[^\]|]*\|/g, "")).slice(0, 60);
  for (let i = 0; i < 20 && activePath() === path; i++) {
    const parts = [...document.querySelectorAll<HTMLElement>("#note-view .pane.focused .reader :is(p, li, h1, h2, h3, h4, h5, h6, td, th, pre, dt, dd)")];
    const hits = want ? parts.filter((x) => lettersOf(x.textContent ?? "").includes(want)) : [];
    // The innermost one: a list item also holds the items under it.
    const hit = hits.find((x) => !hits.some((y) => y !== x && x.contains(y)));
    if (hit) { hit.scrollIntoView({ block: "center" }); flash(hit); return; }
    if (parts.length && (!head || scrollReaderTo(head.slug))) return;
    await new Promise((r) => setTimeout(r, 60));
  }
}

/** Show the heading or block `frag` names in a note that is open, in whichever view it has. */
export async function showAnchor(path: string, frag: string): Promise<void> {
  await ensureLoaded(path);
  const at = findAnchor(contents[path] ?? "", frag);
  if (!at) { toast(t("link-place-missing", { name: linkName(`#${frag}`) })); return; }
  const [{ modeOf }, { revealLine }] = await Promise.all([import("./NoteView"), import("./Editor")]);
  const mode = modeOf(path);
  if (mode === "editor" || mode === "split") revealLine(path, at.line);
  if (mode !== "reader" && mode !== "split") return;
  // Side by side, the editor's own scrolling moves the reading view along first.
  if (mode === "split") await new Promise((r) => setTimeout(r, 250));
  // The reading view may still be rendering the note.
  for (let i = 0; i < 20 && activePath() === path; i++) {
    if (scrollReaderToId(at.id)) return;
    await new Promise((r) => setTimeout(r, 60));
  }
}

/** Open a Markdown link's destination in the vault, written in the note at `from`. */
export function followHref(href: string, from: string): void {
  if (href.startsWith("#")) {
    let frag = href.slice(1);
    try { frag = decodeURIComponent(frag); } catch { /* keep as written */ }
    if (frag) void showAnchor(from, frag);
    return;
  }
  const to = hrefTarget(href);
  if (!to) return;
  if (!isNoteTarget(to.path)) { followLink(`${resolveAttachment(joinPath(folderOf(from), to.path) ?? to.path, from) ?? to.path}${to.frag ? `#${to.frag}` : ""}`, from); return; }
  const path = resolveHref(to.path, from, markdownPaths());
  if (path) {
    openNote(path);
    if (to.frag) void showAnchor(path, to.frag);
  } else if (/\.md$/i.test(to.path)) followLink((to.path.startsWith("/") ? null : joinPath(folderOf(from), to.path)) ?? to.path.replace(/^\/+/, ""), from);
}

/** Open a wikilink target: notes, `file.pdf#page=3`, a heading or block, or create a missing note. */
export function followLink(target: string, from: string | null = activePath()) {
  const { name: written, frag } = splitTarget(target);
  const name = from ? fromTop(written, from) : written;
  // [[#Heading]] points into the note it is written in.
  if (!name) {
    if (!frag || !from) return;
    if (activePath() !== from) openNote(from);
    void showAnchor(from, frag);
    return;
  }
  if (/\.pdf$/i.test(name)) {
    const path = resolveAttachment(name);
    if (path) openPdfAt(path, Number(/page=(\d+)/.exec(frag ?? "")?.[1] ?? 1), parseSelection(frag));
    return;
  }
  // A canvas or another file that is not a note opens in its own view; it never becomes a new text note.
  if (/\.[a-z0-9]{2,6}$/i.test(name) && !/\.md$/i.test(name)) {
    const want = name.replace(/^\.\//, "").toLowerCase();
    const hit = tree.notes.find((n) => n.path.toLowerCase() === want) ?? tree.notes.find((n) => n.path.split("/").pop()!.toLowerCase() === want.split("/").pop());
    if (hit) {
      openNote(hit.path);
      if (frag && /\.base$/i.test(hit.path)) void Promise.all([import("./bases/ctl"), ensureLoaded(hit.path)]).then(([m]) => m.showView(hit.path, frag, contents[hit.path] ?? ""));
      return;
    }
    const file = resolveAttachment(name);
    if (file) {
      if (/\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i.test(file)) void blobUrl(file).then((src) => setZoomImage({ src, alt: file.split("/").pop()! }));
      else void backend.revealInOs(file).catch(() => toast(t("menu-failed")));
      return;
    }
    toast(t("canvas-missing-file"));
    return;
  }
  const path = resolveLink(name, markdownPaths());
  if (path) {
    openNote(path);
    if (frag) void showAnchor(path, frag);
  } else void createNote(name.split("/").pop()!, name.includes("/") ? name.slice(0, name.lastIndexOf("/")) : undefined);
}

/** A click on a picture in rendered text shows it large. */
function zoomFrom(e: MouseEvent): boolean {
  const img = e.target as HTMLImageElement;
  if (!img.matches("img.zoomable")) return false;
  setZoomImage({ src: img.src, alt: img.alt });
  return true;
}

/** A click in rendered text: copy a code block, or follow the link it is on. `noteAt` names the note an element is written in. */
function clickLink(e: MouseEvent, noteAt: (x: HTMLElement) => string): void {
  const target = e.target as HTMLElement;
  const copy = target.closest<HTMLButtonElement>(".code-copy");
  if (copy) {
    const code = copy.closest(".code-block")?.querySelector("code")?.textContent ?? "";
    void navigator.clipboard?.writeText(code).then(() => toast(t("copied")));
    return;
  }
  const node = target.closest<HTMLElement>(".mermaid-block .internal-link[data-target]");
  if (node) { followLink(node.dataset.target!, noteAt(node)); return; }
  const a = target.closest("a");
  if (!a) return;
  if (a.dataset.tag !== undefined) {
    e.preventDefault();
    window.dispatchEvent(new CustomEvent("nosidian:search", { detail: `#${a.dataset.tag}` }));
    return;
  }
  if (a.dataset.target !== undefined) {
    e.preventDefault();
    // The title of an embedded note is a link of the note around it, but it always names its note.
    followLink(a.dataset.target, noteAt(a));
    return;
  }
  // External links open in the system browser, never inside the app window.
  const href = a.getAttribute("href") ?? "";
  if (/^https?:/i.test(href)) {
    e.preventDefault();
    void openWebLink(href);
  } else if (/^file:/i.test(href)) {
    // A file linked where it is, outside the vault.
    e.preventDefault();
    const abs = decodeURIComponent(href.replace(/^file:\/+/i, ""));
    void backend.openExternalFile(/^[a-z]:/i.test(abs) ? abs : `/${abs}`).catch(() => toast(t("embed-missing", { name: abs.split(/[\\/]/).pop() ?? abs }), true));
  } else if (href.startsWith("#") || hrefTarget(href)) {
    e.preventDefault();
    followHref(href, noteAt(a));
  }
}

/** Briefly mark a footnote the reader jumped to. */
function flash(item: HTMLElement) {
  item.classList.remove("fn-flash");
  void item.offsetWidth;
  item.classList.add("fn-flash");
}

export function Reader(props: { path: string; source?: () => string; readOnly?: boolean }) {
  let el!: HTMLElement;
  const text = () => (props.source ? props.source() : contents[props.path] ?? "");
  /** The note an element is written in: this one, or the one embedded around it. */
  const noteAt = (x: HTMLElement) => x.closest<HTMLElement>(".note-embed")?.dataset.path ?? props.path;
  // The mark at the end makes the page new when plugins that change it come or go.
  const html = createMemo(() => renderMarkdown(text(), { breaks: !pref("strictBreaks") }) + (readingRev() ? `<!--${readingRev()}-->` : ""));
  createEffect(on(html, () => queueMicrotask(() => {
    if (!el) return;
    ctxOf.set(el, { path: props.path, editable: !props.readOnly && !props.source, get: () => contents[props.path] ?? "", set: (v) => setContent(props.path, v) });
    enhance(el, props.path);
  })));
  createEffect(on([html, () => pref("foldHeadings")], ([, enabled]) => {
    queueMicrotask(() => { if (el) readerFolds(el, enabled); });
  }));
  const onMove = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>("a.wikilink[data-target], a[href]:not([data-target])");
    const wiki = a?.dataset.target;
    const to = !a ? null : wiki !== undefined ? splitTarget(wiki) : hrefTarget(a.getAttribute("href") ?? "");
    const here = a ? noteAt(a) : props.path;
    const p = !to ? null : "name" in to ? (to.name ? resolveLink(fromTop(to.name, here), markdownPaths()) : here) : isNoteTarget(to.path) ? resolveHref(to.path, here, markdownPaths()) : null;
    if (p) hoverRow(e, p, to!.frag); else leaveRow();
  };
  onCleanup(() => { closeFootnote(); if (el) disposePlayers(el); });
  const css = createMemo(() => cssClassesOf(text()).join(" "));
  const dir = () => "auto" as const;

  const onClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    // Footnotes: open beside the reference, or go to the list at the end and back.
    const ref = target.closest<HTMLAnchorElement>(".fn-ref a[data-fn]");
    if (ref) {
      e.preventDefault();
      const item = el.querySelector<HTMLElement>(`#fn-${CSS.escape(ref.dataset.fn!)}`);
      if (!item) return;
      const mode = pref("footnoteMode");
      if (mode === "end") { item.scrollIntoView({ block: "center" }); flash(item); return; }
      showFootnote(ref, item.innerHTML, t("footnote-label", { n: ref.textContent ?? "" }),
        mode === "both" ? { text: t("footnote-show-all"), run: () => { item.scrollIntoView({ block: "center" }); flash(item); } } : undefined);
      return;
    }
    const back = target.closest<HTMLAnchorElement>("a[data-fn-back]");
    if (back) {
      e.preventDefault();
      const r = el.querySelector<HTMLElement>(`#fnref-${CSS.escape(back.dataset.fnBack!)}`);
      r?.scrollIntoView({ block: "center" });
      r?.focus();
      return;
    }
    if (zoomFrom(e)) return;
    clickLink(e, noteAt);
  };
  const onKey = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if ((e.key === "Enter" || e.key === " ") && target.matches("img.zoomable")) {
      e.preventDefault();
      setZoomImage({ src: (target as HTMLImageElement).src, alt: (target as HTMLImageElement).alt });
    }
  };
  // Right-click: links to the heading or block under the pointer.
  const onContext = (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    if (props.source || target.closest(".note-embed, img, input, .cm-editor, .table-tools, [contenteditable=true]") || e.defaultPrevented) return;
    const place = target.closest<HTMLElement>("h1, h2, h3, h4, h5, h6, li, p, td, th, blockquote, .callout, .code-block, .math-block");
    const src = contents[props.path] ?? "";
    let line = -1;
    if (place && /^H\d$/.test(place.tagName)) line = findAnchor(src, place.textContent ?? "")?.line ?? -1;
    else if (place) {
      const bare = (s: string) => s.toLowerCase().replace(/\[\[[^\]|]*\||\]\([^)]*\)/g, "").replace(/[^\p{L}\p{N}]/gu, "");
      const box = place.closest<HTMLElement>("table, .callout, blockquote, .code-block") ?? place;
      const own = [...box.childNodes].filter((n) => !/^(UL|OL)$/.test(n.nodeName)).map((n) => n.textContent ?? "").join(" ");
      const want = bare(box.classList.contains("code-block") ? box.querySelector("code")?.textContent ?? "" : own);
      if (want) line = blocksOf(src).find((b) => { const x = bare(b.text); return x === want || x.includes(want) || (x.length > 12 && want.includes(x)); })?.line ?? -1;
    }
    const sel = window.getSelection()?.toString() ?? "";
    const link = target.closest<HTMLElement>("a[data-target]");
    const at = { clientX: e.clientX, clientY: e.clientY };
    if (line < 0 && !sel && !link) return;
    e.preventDefault();
    e.stopPropagation();
    void import("./editorMenu").then((m) => openMenu(at, [
      ...(link ? [{ label: t("menu-open"), run: () => followLink(link.dataset.target!, props.path) }] : []),
      ...(sel ? [{ label: t("menu-copy"), run: () => document.execCommand("copy") }, { label: t("menu-search-selection"), run: () => window.dispatchEvent(new CustomEvent("nosidian:search", { detail: sel.trim().split("\n")[0] })) }] : []),
      ...(line >= 0 ? [{ label: m.placeLinkLabel(props.path, line), run: () => m.copyPlaceLink(props.path, line) }] : []),
    ]));
  };
  const onChange = (e: Event) => {
    const cb = e.target as HTMLInputElement;
    if (!cb.matches("input.task-box") || props.readOnly) return;
    setContent(props.path, toggleTask(contents[props.path] ?? "", Number(cb.dataset.task), cb.checked));
  };
  // Files dropped on the reading view are saved and embedded at the end of the note.
  const canDrop = (e: DragEvent) => !props.readOnly && !props.source && hasOsFiles(e);
  const onDragOver = (e: DragEvent) => {
    if (!canDrop(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
  };
  const onDrop = async (e: DragEvent) => {
    if (!canDrop(e) || !e.dataTransfer?.files.length) return;
    e.preventDefault();
    const md = await embedDroppedFiles(Array.from(e.dataTransfer.files), props.path);
    if (!md) return;
    const cur = contents[props.path] ?? "";
    setContent(props.path, `${cur}${cur && !cur.endsWith("\n") ? "\n" : ""}\n${md}\n`);
  };
  return (
    <div class="reader-wrap" onDragOver={onDragOver} onDrop={(e) => void onDrop(e)}>
      {pref("propsInReader") && !props.source && <Properties path={props.path} readOnly />}
      <article ref={el} class={`reader markdown-body markdown-preview-view markdown-rendered ${css()}`} classList={{ "is-readable-line-width": pref("readableLine"), "fn-popup-only": pref("footnoteMode") === "popup" }} dir={dir()} aria-label={t("mode-reader")} innerHTML={html()} onClick={onClick} onContextMenu={onContext} onKeyDown={onKey} onChange={onChange} onMouseMove={onMove} onMouseLeave={leaveRow} tabIndex={0} />
    </div>
  );
}
