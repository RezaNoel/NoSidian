// Geometry for the image cropper: an image shown under a fixed frame, moved,
// zoomed and turned in quarter steps. Offsets are in frame widths/heights so
// the state survives the frame changing size (phone rotation, window resize).

export interface CropState {
  /** 1 = the image just covers the frame; up to MAX_ZOOM. */
  zoom: number;
  /** Image centre relative to the frame centre, in frame widths / heights. */
  x: number;
  y: number;
  /** Quarter turns clockwise, 0-3. */
  turn: number;
}

export const MAX_ZOOM = 8;
export const initialCrop = (): CropState => ({ zoom: 1, x: 0, y: 0, turn: 0 });

/** Image size after the turn (a quarter turn swaps width and height). */
export function turned(w: number, h: number, turn: number): [number, number] {
  return turn % 2 ? [h, w] : [w, h];
}

/** Pixels per image pixel at zoom 1: the smallest scale that covers the frame. */
export function coverScale(w: number, h: number, fw: number, fh: number, turn: number): number {
  const [tw, th] = turned(w, h, turn);
  return Math.max(fw / tw, fh / th);
}

const clampN = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Keep the zoom in range and the frame fully covered by the image. */
export function clampCrop(s: CropState, w: number, h: number, fw: number, fh: number): CropState {
  const zoom = clampN(s.zoom, 1, MAX_ZOOM);
  const scale = coverScale(w, h, fw, fh, s.turn) * zoom;
  const [tw, th] = turned(w, h, s.turn);
  const mx = Math.max(0, (tw * scale - fw) / 2) / fw;
  const my = Math.max(0, (th * scale - fh) / 2) / fh;
  return { zoom, turn: ((s.turn % 4) + 4) % 4, x: clampN(s.x, -mx, mx) || 0, y: clampN(s.y, -my, my) || 0 };
}

/**
 * Zoom to `zoom` keeping the image point under (px, py) still. The point is in
 * pixels from the frame centre.
 */
export function zoomAt(s: CropState, zoom: number, px: number, py: number, w: number, h: number, fw: number, fh: number): CropState {
  const z = clampN(zoom, 1, MAX_ZOOM);
  const k = z / s.zoom;
  const x = (px - (px - s.x * fw) * k) / fw;
  const y = (py - (py - s.y * fh) * k) / fh;
  return clampCrop({ ...s, zoom: z, x, y }, w, h, fw, fh);
}

/** Move by (dx, dy) pixels. */
export function panBy(s: CropState, dx: number, dy: number, w: number, h: number, fw: number, fh: number): CropState {
  return clampCrop({ ...s, x: s.x + dx / fw, y: s.y + dy / fh }, w, h, fw, fh);
}

/** Turn a quarter clockwise around the frame centre. */
export function turnBy(s: CropState, w: number, h: number, fw: number, fh: number): CropState {
  // Rotating the image around the frame centre turns its offset too.
  const ax = s.x * fw, ay = s.y * fh;
  return clampCrop({ ...s, turn: s.turn + 1, x: -ay / fw, y: ax / fh }, w, h, fw, fh);
}

/**
 * The 2D transform that draws the image into a target of size (tw, th) the
 * same way it shows in a frame of the same aspect: translate, rotate (radians),
 * scale, then draw the image centred on the origin.
 */
export function drawTransform(s: CropState, w: number, h: number, tw: number, th: number) {
  return { tx: tw / 2 + s.x * tw, ty: th / 2 + s.y * th, rotate: (s.turn * Math.PI) / 2, scale: coverScale(w, h, tw, th, s.turn) * s.zoom };
}

/** Size of the saved image: `width` wide, never upscaling past the visible pixels. */
export function outputSize(s: CropState, w: number, h: number, aspect: number, width: number): [number, number] {
  // Source pixels visible across the frame width at this zoom.
  const visible = 1 / (coverScale(w, h, 1, 1 / aspect, s.turn) * s.zoom);
  const ow = Math.max(1, Math.round(Math.min(width, visible)));
  return [ow, Math.max(1, Math.round(ow / aspect))];
}
