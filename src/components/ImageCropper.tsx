// Image cropper shared by every place that takes a picture: people photos,
// book and film covers, studios and publishers. Shows the picture under a
// fixed frame; drag to move it, pinch / wheel / slider / buttons to zoom, turn
// in quarter steps, and save only what the frame shows. Works with mouse,
// touch, pen and keyboard. The stage is always left-to-right (it is a picture,
// not text); the controls follow the page direction.
//
//   const file = await cropImage({ src: pickedFile, aspect: 1, round: true });
//   const file = await pickAndCropImage({ aspect: 2 / 3 });   // book cover
import { Show, createSignal, onCleanup, onMount } from "solid-js";
import { render } from "solid-js/web";
import { ImagePlus, RotateCw, ZoomIn, ZoomOut } from "lucide-solid";
import { Modal } from "./Modal";
import { t } from "../i18n";
import { blobUrl } from "../lib/attachments";
import { MAX_ZOOM, clampCrop, coverScale, drawTransform, initialCrop, outputSize, panBy, turnBy, zoomAt, type CropState } from "../core/crop";

export interface CropOptions {
  /** The picture: a picked or dropped file, a vault path, or a URL (blob:, data:, http). */
  src: Blob | string;
  /** Width / height of the result. 1 for photos, 2/3 for book covers and posters. */
  aspect?: number;
  /** Show the frame as a circle (the saved image stays rectangular). */
  round?: boolean;
  /** Widest saved image in pixels (never upscales past the source). Default 768. */
  width?: number;
  /** Dialog title. Default "Adjust picture". */
  title?: string;
  /** Offer "Choose another picture" in the dialog. Default true. */
  allowReplace?: boolean;
  /** File name for the result, without extension. */
  name?: string;
}

const isPath = (s: string) => !/^(blob:|data:|https?:|asset:|tauri:)/i.test(s);
const ALPHA = /\.(png|webp|gif|svg|avif)$/i;

/** Ask for one image file. Null when the person cancels. */
export function pickImageFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    let done = false;
    const finish = (f: File | null) => { if (!done) { done = true; resolve(f); } };
    input.onchange = () => finish(input.files?.[0] ?? null);
    // Some webviews never fire change on cancel; "cancel" covers the rest.
    input.addEventListener("cancel", () => finish(null));
    input.click();
  });
}

/** Pick an image, then crop it. Null when the person cancels either step. */
export async function pickAndCropImage(opts: Omit<CropOptions, "src"> = {}): Promise<File | null> {
  const f = await pickImageFile();
  return f ? cropImage({ ...opts, src: f }) : null;
}

/** Open the cropper. Resolves with the cropped image, or null when cancelled. */
export function cropImage(opts: CropOptions): Promise<File | null> {
  return new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.append(host);
    let dispose = () => {};
    const close = (f: File | null) => {
      dispose();
      host.remove();
      resolve(f);
    };
    dispose = render(() => <CropDialog opts={opts} onDone={close} />, host);
  });
}

function CropDialog(props: { opts: CropOptions; onDone: (f: File | null) => void }) {
  const aspect = () => props.opts.aspect ?? 1;
  const [src, setSrc] = createSignal<Blob | string>(props.opts.src);
  const [img, setImg] = createSignal<HTMLImageElement | null>(null);
  const [failed, setFailed] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const [s, setS] = createSignal<CropState>(initialCrop());
  const [frame, setFrame] = createSignal<[number, number]>([0, 0]);
  let stage!: HTMLDivElement;
  let ownUrl = "";

  const dims = (): [number, number] => {
    const i = img();
    return i ? [i.naturalWidth, i.naturalHeight] : [1, 1];
  };
  const apply = (f: (c: CropState, w: number, h: number, fw: number, fh: number) => CropState) => {
    const [w, h] = dims();
    const [fw, fh] = frame();
    if (!img() || !fw) return;
    setS(f(s(), w, h, fw, fh));
  };

  // Load the picture (again after "Choose another").
  const load = async (from: Blob | string) => {
    setFailed(false);
    setImg(null);
    if (ownUrl) { URL.revokeObjectURL(ownUrl); ownUrl = ""; }
    try {
      let url: string;
      if (typeof from !== "string") url = ownUrl = URL.createObjectURL(from);
      else url = isPath(from) ? await blobUrl(from) : from;
      const el = new Image();
      el.decoding = "async";
      if (/^https?:/i.test(url)) el.crossOrigin = "anonymous";
      el.src = url;
      await el.decode();
      if (!el.naturalWidth) throw new Error("empty");
      setS(initialCrop());
      setImg(el);
    } catch {
      setFailed(true);
    }
  };

  // Frame: as big as fits in the stage with a margin, at the chosen aspect.
  const measure = () => {
    const r = stage.getBoundingClientRect();
    if (!r.width) return;
    const fw = Math.min(r.width * 0.86, r.height * 0.84 * aspect());
    setFrame([fw, fw / aspect()]);
    apply(clampCrop);
  };

  onMount(() => {
    void load(src());
    const ro = new ResizeObserver(measure);
    ro.observe(stage);
    onCleanup(() => { ro.disconnect(); if (ownUrl) URL.revokeObjectURL(ownUrl); });
  });

  // ---- pointers: one drags, two pinch (and drag by their midpoint) ----
  const pts = new Map<number, { x: number; y: number }>();
  const centre = () => {
    const r = stage.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  const pair = () => {
    const [a, b] = [...pts.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  const down = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    stage.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.preventDefault();
  };
  const move = (e: PointerEvent) => {
    const prev = pts.get(e.pointerId);
    if (!prev) return;
    if (pts.size === 1) {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      apply((c, ...r) => panBy(c, e.clientX - prev.x, e.clientY - prev.y, ...r));
      return;
    }
    const before = pair();
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const after = pair();
    const c = centre();
    apply((st, w, h, fw, fh) => {
      const z = before.d > 0 ? zoomAt(st, st.zoom * (after.d / before.d), after.x - c.x, after.y - c.y, w, h, fw, fh) : st;
      return panBy(z, after.x - before.x, after.y - before.y, w, h, fw, fh);
    });
  };
  const up = (e: PointerEvent) => { pts.delete(e.pointerId); };

  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    const c = centre();
    // Trackpad pinch arrives as ctrl+wheel with small deltas; mouse wheels as ~100.
    const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
    apply((st, ...r) => zoomAt(st, st.zoom * k, e.clientX - c.x, e.clientY - c.y, ...r));
  };
  const dbl = (e: MouseEvent) => {
    const c = centre();
    apply((st, ...r) => zoomAt(st, st.zoom < 1.9 ? 2 : 1, e.clientX - c.x, e.clientY - c.y, ...r));
  };
  const zoomTo = (z: number) => apply((st, ...r) => zoomAt(st, z, 0, 0, ...r));
  const key = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 40 : 10;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key]) { e.preventDefault(); apply((st, ...r) => panBy(st, moves[e.key][0], moves[e.key][1], ...r)); }
    else if (e.key === "+" || e.key === "=") { e.preventDefault(); zoomTo(s().zoom * 1.15); }
    else if (e.key === "-" || e.key === "_") { e.preventDefault(); zoomTo(s().zoom / 1.15); }
    else if (e.key === "r" || e.key === "R") { e.preventDefault(); apply(turnBy); }
  };

  // How the picture sits in the frame right now.
  const imgStyle = () => {
    const i = img();
    const [fw, fh] = frame();
    if (!i || !fw) return { display: "none" };
    const st = s();
    const scale = coverScale(i.naturalWidth, i.naturalHeight, fw, fh, st.turn) * st.zoom;
    return {
      width: `${i.naturalWidth}px`,
      height: `${i.naturalHeight}px`,
      transform: `translate(-50%, -50%) translate(${st.x * fw}px, ${st.y * fh}px) rotate(${st.turn * 90}deg) scale(${scale})`,
    };
  };

  const replace = async () => {
    const f = await pickImageFile();
    if (f) { setSrc(f); await load(f); }
  };

  const save = async () => {
    const i = img();
    if (!i || busy()) return;
    setBusy(true);
    try {
      const st = s();
      const [ow, oh] = outputSize(st, i.naturalWidth, i.naturalHeight, aspect(), props.opts.width ?? 768);
      const canvas = document.createElement("canvas");
      canvas.width = ow;
      canvas.height = oh;
      const ctx = canvas.getContext("2d")!;
      ctx.imageSmoothingQuality = "high";
      const d = drawTransform(st, i.naturalWidth, i.naturalHeight, ow, oh);
      ctx.translate(d.tx, d.ty);
      ctx.rotate(d.rotate);
      ctx.scale(d.scale, d.scale);
      ctx.drawImage(i, -i.naturalWidth / 2, -i.naturalHeight / 2);
      const from = src();
      const srcName = typeof from === "string" ? from.split(/[\\/]/).pop()!.split("?")[0] : (from as File).name ?? "";
      const alpha = (typeof from !== "string" && /png|webp|gif|svg|avif/.test(from.type)) || ALPHA.test(srcName);
      const type = alpha ? "image/png" : "image/jpeg";
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.9));
      if (!blob) throw new Error("encode");
      const base = (props.opts.name ?? srcName.replace(/\.[^.]+$/, "")).trim() || "image";
      props.onDone(new File([blob], `${base}.${alpha ? "png" : "jpg"}`, { type }));
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <Modal title={props.opts.title ?? t("crop-title")} onClose={() => props.onDone(null)} class="cropper-modal">
      <div
        ref={stage}
        class="cropper-stage"
        dir="ltr"
        tabIndex={0}
        role="group"
        aria-label={t("crop-hint")}
        aria-roledescription={t("crop-title")}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onWheel={wheel}
        onDblClick={dbl}
        onKeyDown={key}
      >
        <Show when={img()} fallback={<p class="cropper-msg">{failed() ? t("crop-failed") : t("loading")}</p>}>
          {(i) => (
            <div class="cropper-frame" classList={{ round: !!props.opts.round }} style={{ width: `${frame()[0]}px`, height: `${frame()[1]}px` }}>
              <img src={i().src} alt="" draggable={false} style={imgStyle()} />
              <div class="cropper-shade" aria-hidden="true" />
            </div>
          )}
        </Show>
      </div>
      <p class="cropper-hint">{t("crop-hint")}</p>
      <div class="cropper-controls">
        <button type="button" class="icon-btn" title={t("crop-zoom-out")} aria-label={t("crop-zoom-out")} disabled={!img() || s().zoom <= 1} onClick={() => zoomTo(s().zoom / 1.25)}><ZoomOut aria-hidden="true" /></button>
        <input
          type="range"
          class="cropper-zoom"
          min="1"
          max={MAX_ZOOM}
          step="0.01"
          value={s().zoom}
          disabled={!img()}
          aria-label={t("crop-zoom")}
          aria-valuetext={`${Math.round(s().zoom * 100)}%`}
          onInput={(e) => zoomTo(Number(e.currentTarget.value))}
        />
        <button type="button" class="icon-btn" title={t("crop-zoom-in")} aria-label={t("crop-zoom-in")} disabled={!img() || s().zoom >= MAX_ZOOM} onClick={() => zoomTo(s().zoom * 1.25)}><ZoomIn aria-hidden="true" /></button>
        <button type="button" class="icon-btn" title={t("crop-rotate")} aria-label={t("crop-rotate")} disabled={!img()} onClick={() => apply(turnBy)}><RotateCw aria-hidden="true" /></button>
      </div>
      <div class="dialog-actions">
        <Show when={props.opts.allowReplace !== false}>
          <button type="button" class="btn cropper-replace" onClick={() => void replace()}><ImagePlus aria-hidden="true" />{t("crop-replace")}</button>
        </Show>
        <button type="button" class="btn" onClick={() => props.onDone(null)}>{t("action-cancel")}</button>
        <button type="button" class="btn primary" disabled={!img() || busy()} onClick={() => void save()}>{t("action-save")}</button>
      </div>
    </Modal>
  );
}
