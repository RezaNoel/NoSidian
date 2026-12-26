import {practiceButton} from "./practiceButton"
import {videoBody} from "../core/videoStudy"
// Rendered Markdown: math, callouts, code with copy, Mermaid, task toggles,
// embeds (images, audio, video, notes, PDFs), zoomable images and tags.
import { createEffect, createMemo, on, onCleanup } from "solid-js";
import { t } from "../i18n";
import { renderMarkdown, resolveLink, toggleTask } from "../lib/markdown";
import { blobUrl, fileKind, resolveAttachment } from "../lib/attachments";
import { readerFolds, revealHeading } from "./headingFolds";
import { pref } from "../state/prefs";
import { settings } from "../state/settings";
import { setZoomImage, toast } from "../state/ui";
import { contents, createNote, ensureLoaded, markdownPaths, openNote, setContent, tree } from "../state/vault";
import { openPdfAt } from "../state/pdf";
import { Properties } from "./Properties";
import { mountPlayer } from "./MediaPlayer";
import { embedDroppedFiles, hasOsFiles } from "../state/dropFiles";
import { backend } from "../backend";
import { hoverRow, leaveRow } from "./HoverPreview";
import { parseImgSpec } from "../lib/images";
import { closeFootnote, showFootnote } from "./footnotePop";
import { audioEmbeds, linkCards, makeResizable, tableTools, youtubeEmbeds } from "./readerExtras";

type ReaderCtx = { path: string; editable: boolean; get: () => string; set: (text: string) => void };
const ctxOf = new WeakMap<HTMLElement, ReaderCtx>();

// Players mounted into rendered Markdown, per reader, disposed on re-render.
const players = new WeakMap<HTMLElement, (() => void)[]>();
function disposePlayers(root: HTMLElement) {
  for (const d of players.get(root) ?? []) d();
  players.delete(root);
}

export function scrollReaderTo(slug: string): boolean {
  const el = document.getElementById(`h-${slug}`);
  if (!el) return false;
  revealHeading(el);
  el.scrollIntoView({ block: "start" });
  el.setAttribute("tabindex", "-1");
  el.focus({ preventScroll: true });
  return true;
}

const LIGHT = new Set(["paper-daylight", "warm-parchment"]);
let mermaidSeq = 0;

async function renderMermaid(root: HTMLElement) {
  const blocks = [...root.querySelectorAll<HTMLElement>(".mermaid-block[data-mermaid]:not([data-done])")];
  if (!blocks.length) return;
  const { default: mermaid } = await import("mermaid");
  mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: LIGHT.has(settings.appearance.theme) ? "default" : "dark", fontFamily: "inherit" });
  for (const el of blocks) {
    el.dataset.done = "1";
    const src = decodeURIComponent(el.dataset.mermaid ?? "");
    try {
      const { svg } = await mermaid.render(`mmd-${++mermaidSeq}`, src);
      el.innerHTML = svg;
      el.setAttribute("role", "img");
      el.setAttribute("aria-label", src.split("\n")[0].slice(0, 120));
    } catch (e) {
      el.innerHTML = "";
      const pre = document.createElement("pre");
      pre.className = "mermaid-error";
      pre.textContent = `${src}\n\n${String((e as Error)?.message ?? e)}`;
      el.append(pre);
    }
  }
}

/** Fill `<span class="embed">` placeholders. Note embeds render one level deep. */
async function renderEmbeds(root: HTMLElement, from: string, depth: number, top: HTMLElement = root) {
  // Which embed of the same file each one is, so a change goes to the right one in the note.
  const seen = new Map<string, number>();
  for (const el of [...root.querySelectorAll<HTMLElement>("span.embed:not([data-done])")]) {
    el.dataset.done = "1";
    const target = el.dataset.embed ?? "";
    const kind = fileKind(target.split("#")[0]);
    if (!kind) {
      const path = resolveLink(target.split("#")[0], markdownPaths());
      if (!path || depth > 0) {
        el.innerHTML = `<a class="wikilink" href="#"></a>`;
        el.firstElementChild!.setAttribute("data-target", target);
        el.firstElementChild!.textContent = target;
        continue;
      }
      await ensureLoaded(path);
      const box = document.createElement("div");
      box.className = "note-embed markdown-body";
      box.innerHTML = renderMarkdown(contents[path] ?? "");
      const head = document.createElement("a");
      head.className = "note-embed-title wikilink";
      head.href = "#";
      head.dataset.target = path;
      head.textContent = path.replace(/\.md$/i, "");
      box.prepend(head);
      el.replaceWith(box);
      await renderEmbeds(box, path, depth + 1, top);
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
      const page = /#page=(\d+)/.exec(target)?.[1];
      const a = document.createElement("a");
      a.className = "wikilink pdf-link";
      a.href = "#";
      a.dataset.target = page ? `${path}#page=${page}` : path;
      a.textContent = `${path.split("/").pop()}${page ? ` · ${t("media-page", { page })}` : ""}`;
      el.replaceWith(a);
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
        node = makeResizable(img, target, ctx, spec, nth);
      } else {
        node = document.createElement("div");
        node.className = "media-embed";
        const list = players.get(top) ?? [];
        list.push(mountPlayer(node, kind, url, path.split("/").pop()!));
        players.set(top, list);
      }
      el.replaceWith(node);
    } catch {
      el.className = "embed missing";
      el.textContent = t("embed-missing", { name: target });
    }
  }
}

function enhance(root: HTMLElement, path: string) {
  disposePlayers(root);
  const ctx = ctxOf.get(root);
  linkCards(root);
  for(const block of root.querySelectorAll(".code-block")){
   if(block.querySelector(".code-lang")?.textContent?.trim()!=="vid")continue
   const v=videoBody(block.querySelector("code")?.textContent||"",path)
   if(v)block.querySelector(".code-head")?.append(practiceButton(v))
  }
  youtubeEmbeds(root);
  audioEmbeds(root);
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
  void renderEmbeds(root, path, 0).then(() => renderMermaid(root));
}

/** Open a wikilink target: notes, `file.pdf#page=3`, or create a missing note. */
export function followLink(target: string) {
  const [name, frag] = target.split("#");
  if (/\.pdf$/i.test(name)) {
    const path = resolveAttachment(name);
    if (path) openPdfAt(path, Number(/page=(\d+)/.exec(frag ?? "")?.[1] ?? 1));
    return;
  }
  // A canvas or another file that is not a note opens in its own view; it never becomes a new text note.
  if (/\.[a-z0-9]{2,6}$/i.test(name) && !/\.md$/i.test(name)) {
    const want = name.replace(/^\.\//, "").toLowerCase();
    const hit = tree.notes.find((n) => n.path.toLowerCase() === want) ?? tree.notes.find((n) => n.path.split("/").pop()!.toLowerCase() === want.split("/").pop());
    if (hit) { openNote(hit.path); return; }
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
    if (frag) setTimeout(() => scrollReaderTo(frag.toLowerCase().trim().replace(/\s+/g, "-")), 120);
  } else void createNote(name.split("/").pop()!, name.includes("/") ? name.slice(0, name.lastIndexOf("/")) : undefined);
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
  const html = createMemo(() => renderMarkdown(text(), { breaks: !pref("strictBreaks") }));
  createEffect(on(html, () => queueMicrotask(() => {
    if (!el) return;
    ctxOf.set(el, { path: props.path, editable: !props.readOnly && !props.source, get: () => contents[props.path] ?? "", set: (v) => setContent(props.path, v) });
    enhance(el, props.path);
  })));
  createEffect(on([html, () => pref("foldHeadings")], ([, enabled]) => {
    queueMicrotask(() => { if (el) readerFolds(el, enabled); });
  }));
  const onMove = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>("a.wikilink[data-target]");
    const p = a ? resolveLink((a.dataset.target ?? "").split("#")[0], markdownPaths()) : null;
    if (p) hoverRow(e, p); else leaveRow();
  };
  onCleanup(() => { closeFootnote(); if (el) disposePlayers(el); });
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
    if (target.matches("img.zoomable")) {
      setZoomImage({ src: (target as HTMLImageElement).src, alt: (target as HTMLImageElement).alt });
      return;
    }
    const copy = target.closest<HTMLButtonElement>(".code-copy");
    if (copy) {
      const code = copy.closest(".code-block")?.querySelector("code")?.textContent ?? "";
      void navigator.clipboard?.writeText(code).then(() => toast(t("copied")));
      return;
    }
    const a = target.closest("a");
    if (!a) return;
    if (a.dataset.tag !== undefined) {
      e.preventDefault();
      window.dispatchEvent(new CustomEvent("nosidian:search", { detail: `#${a.dataset.tag}` }));
      return;
    }
    if (a.dataset.target !== undefined) {
      e.preventDefault();
      followLink(a.dataset.target);
      return;
    }
    // External links open in the system browser, never inside the app window.
    const href = a.getAttribute("href") ?? "";
    if (/^https?:/i.test(href)) {
      e.preventDefault();
      void backend.openUrl(href);
    } else if (/^file:/i.test(href)) {
      // A file linked where it is, outside the vault.
      e.preventDefault();
      const abs = decodeURIComponent(href.replace(/^file:\/+/i, ""));
      void backend.openExternalFile(/^[a-z]:/i.test(abs) ? abs : `/${abs}`).catch(() => toast(t("embed-missing", { name: abs.split(/[\\/]/).pop() ?? abs }), true));
    } else if (href.startsWith("#")) {
      e.preventDefault();
    }
  };
  const onKey = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if ((e.key === "Enter" || e.key === " ") && target.matches("img.zoomable")) {
      e.preventDefault();
      setZoomImage({ src: (target as HTMLImageElement).src, alt: (target as HTMLImageElement).alt });
    }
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
    const md = await embedDroppedFiles(Array.from(e.dataTransfer.files));
    if (!md) return;
    const cur = contents[props.path] ?? "";
    setContent(props.path, `${cur}${cur && !cur.endsWith("\n") ? "\n" : ""}\n${md}\n`);
  };
  return (
    <div class="reader-wrap" onDragOver={onDragOver} onDrop={(e) => void onDrop(e)}>
      {pref("propsInReader") && !props.source && <Properties path={props.path} readOnly />}
      <article ref={el} class="reader markdown-body" classList={{ "fn-popup-only": pref("footnoteMode") === "popup" }} dir={dir()} aria-label={t("mode-reader")} innerHTML={html()} onClick={onClick} onKeyDown={onKey} onChange={onChange} onMouseMove={onMove} onMouseLeave={leaveRow} tabIndex={0} />
    </div>
  );
}
