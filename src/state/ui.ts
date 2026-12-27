// Transient UI state: mobile drawers, dialogs and overlays. Nothing here is persisted.
import { createRoot, createSignal, onCleanup } from "solid-js";
import { announce } from "../a11y/announcer";

export const MOBILE_QUERY = "(max-width: 767px)";

export type Drawer = "none" | "left" | "right" | "more";
export type Overlay = "none" | "settings" | "vaults" | "banner" | "switcher" | "palette";

export interface PromptRequest {
  kind: "prompt" | "confirm";
  presentation?: { label: string; class?: string; secret?: boolean };
  title: string;
  body?: string;
  /** Short list shown under the body (e.g. the files a sync would delete). */
  items?: string[];
  value?: string;
  confirmLabel: string;
  danger?: boolean;
  /** A second way to say yes (confirm only); the answer is "other". */
  other?: string;
  /** A checkbox under the body (confirm only); its value is read after the dialog closes. */
  check?: { label: string; value: boolean };
  resolve: (v: string | boolean | null) => void;
}

/** The Windows/macOS/Linux app (or a ?titlebar preview): narrow windows hide panels instead of switching to the phone layout. */
export const isDesktopApp = typeof window !== "undefined" &&
  ((("__TAURI_INTERNALS__" in window) && !/Android|iPhone|iPad/i.test(navigator.userAgent)) || location.search.includes("titlebar"));
if (isDesktopApp) document.documentElement.dataset.desktop = "true";

const ui = createRoot(() => {
  const mq = !isDesktopApp && typeof window !== "undefined" && window.matchMedia ? window.matchMedia(MOBILE_QUERY) : null;
  const [mobile, setMobile] = createSignal(mq?.matches ?? false);
  if (mq) {
    const on = (e: MediaQueryListEvent) => setMobile(e.matches);
    mq.addEventListener("change", on);
    onCleanup(() => mq.removeEventListener("change", on));
  }
  const [drawer, setDrawer] = createSignal<Drawer>("none");
  const [overlay, setOverlay] = createSignal<Overlay>("none");
  const [dialog, setDialog] = createSignal<PromptRequest | null>(null);
  const [zoomImage, setZoomImage] = createSignal<{ src: string; alt: string } | null>(null);
  const [slides, setSlides] = createSignal<string | null>(null);
  const [toasts, setToasts] = createSignal<{ id: number; text: string; error: boolean }[]>([]);
  return { mobile, drawer, setDrawer, overlay, setOverlay, dialog, setDialog, toasts, setToasts, zoomImage, setZoomImage, slides, setSlides };
});

export const isMobile = ui.mobile;
const zenPageSignal = createRoot(() => createSignal(false));
/** The full-window Zen studio page. */
export const zenPage = zenPageSignal[0];
export const setZenPage = zenPageSignal[1];
export const drawer = ui.drawer;
export const setDrawer = ui.setDrawer;
export const overlay = ui.overlay;
export const setOverlay = ui.setOverlay;
export const dialog = ui.dialog;

/** Ask for a single line of text. Resolves to null when cancelled. */
export function askText(title: string, value = "", confirmLabel: string, presentation?: PromptRequest["presentation"]): Promise<string | null> {
  return new Promise((resolve) =>
    ui.setDialog({ kind: "prompt", title, value, confirmLabel, presentation, resolve: (v) => resolve(typeof v === "string" ? v : null) }),
  );
}

/** Ask a yes/no question. */
export function askConfirm(title: string, body: string, confirmLabel: string, danger = true, items?: string[]): Promise<boolean> {
  return new Promise((resolve) =>
    ui.setDialog({ kind: "confirm", title, body, items, confirmLabel, danger, resolve: (v) => resolve(v === true) }),
  );
}

/** Ask to pick one of two ways, or neither. */
export function askChoice(title: string, body: string, first: string, other: string): Promise<"first" | "other" | null> {
  return new Promise((resolve) =>
    ui.setDialog({ kind: "confirm", title, body, confirmLabel: first, other, resolve: (v) => resolve(v === true ? "first" : v === "other" ? "other" : null) }),
  );
}

/** Ask a yes/no question with one extra checkbox ("also delete its note"). Null when cancelled. */
export function askConfirmWithCheck(title: string, body: string, confirmLabel: string, checkLabel: string, checked = false, danger = true): Promise<{ checked: boolean } | null> {
  const check = { label: checkLabel, value: checked };
  return new Promise((resolve) =>
    ui.setDialog({ kind: "confirm", title, body, confirmLabel, danger, check, resolve: (v) => resolve(v === true ? { checked: check.value } : null) }),
  );
}

export function closeDialog(result: string | boolean | null): void {
  const d = ui.dialog();
  ui.setDialog(null);
  d?.resolve(result);
}

let toastId = 0;
if (typeof window !== "undefined") window.addEventListener("nosidian:toast", (e) => toast((e as CustomEvent<string>).detail));
export const toasts = ui.toasts;
/** Image shown full-screen by the lightbox (click an image in the reader). */
export const zoomImage = ui.zoomImage;
export const setZoomImage = ui.setZoomImage;
/** Brief on-screen message, also spoken by screen readers. */
export function toast(text: string, error = false): void {
  const id = ++toastId;
  ui.setToasts((l) => [...l.slice(-2), { id, text, error }]);
  announce(text, error ? "assertive" : "polite");
  setTimeout(() => ui.setToasts((l) => l.filter((x) => x.id !== id)), error ? 6000 : 3200);
}
/** Note shown as a full-screen slide deck, if any. */
export const slidesFor = ui.slides;
export const setSlidesFor = ui.setSlides;

/** The list of deleted files is open. */
export const [trashOpen, setTrashOpen] = createSignal(false);

/** The note whose title should turn into a field (the "rename" command). */
export const [titleEdit, setTitleEdit] = createSignal<string | null>(null);
