// Tracks whether anyone is looking at the window, so animations can rest.
//
// - visible: the window is shown and focused (not minimized, not behind
//   another app). Hidden windows run no animation at all.
// - idle: visible, but no pointer, key or wheel input for a while. Decorative
//   motion (the drifting background, the floating pet) slows down or stops
//   so an app left open on screen costs next to no CPU or GPU.
//
// <html data-activity="active|idle|away"> lets CSS pause infinite animations,
// and <html data-power="battery|ac"> lets it hold still on battery.
import { createEffect, createRoot, createSignal, onCleanup } from "solid-js";
import { inTauri } from "./backend";

export type Activity = "active" | "idle" | "away";

const IDLE_AFTER_MS = 45_000;

const [activity, setActivity] = createSignal<Activity>("active");
export { activity };

/** True when the window is on screen and focused. */
export const windowShown = () => activity() !== "away";
/** True when the window is shown and someone used it recently. */
export const userActive = () => activity() === "active";

// Running on battery (laptop unplugged). Decoration runs leaner then.
const [onBattery, setOnBattery] = createSignal(false);
export { onBattery };

/** How long the window must be out of use before the app asks for less memory. */
const REST_AFTER_MS = 60_000;

/** While the window is away, let the page's engine give memory back to the system (Windows). */
function restWhenAway(): void {
  if (!inTauri()) return;
  let resting = false;
  const tell = (rest: boolean) => {
    if (rest === resting) return;
    resting = rest;
    void import("@tauri-apps/api/core").then((m) => m.invoke("webview_rest", { rest })).catch(() => undefined);
  };
  createEffect(() => {
    if (activity() !== "away") { tell(false); return; }
    const timer = setTimeout(() => tell(true), REST_AFTER_MS);
    onCleanup(() => clearTimeout(timer));
  });
}

let installed = false;

/** Start listening for focus, visibility and input. Safe to call more than once. */
export function installActivityTracking(): void {
  if (installed || typeof document === "undefined") return;
  installed = true;
  createRoot(() => {
    let lastInput = performance.now();
    let focused = document.hasFocus();
    const root = document.documentElement;
    const compute = (): Activity => {
      if (document.hidden || !focused) return "away";
      return performance.now() - lastInput >= IDLE_AFTER_MS ? "idle" : "active";
    };
    const apply = () => {
      const next = compute();
      if (next !== activity()) setActivity(next);
      if (root.dataset.activity !== next) root.dataset.activity = next;
    };
    const input = () => {
      lastInput = performance.now();
      if (activity() !== "active") apply();
    };
    addEventListener("focus", () => { focused = true; lastInput = performance.now(); apply(); });
    addEventListener("blur", () => { focused = false; apply(); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) lastInput = performance.now(); apply(); });
    for (const ev of ["pointermove", "pointerdown", "keydown", "wheel", "touchstart"] as const) addEventListener(ev, input, { passive: true, capture: true });
    // A cheap check is enough to notice the idle point; it does no drawing.
    setInterval(apply, 5_000);
    apply();
    restWhenAway();
    // Battery status API (Chromium/WebView2). Missing elsewhere: assume plugged in.
    type Battery = EventTarget & { charging: boolean };
    const nav = navigator as Navigator & { getBattery?: () => Promise<Battery> };
    void nav.getBattery?.().then((b) => {
      const sync = () => { setOnBattery(!b.charging); root.dataset.power = b.charging ? "ac" : "battery"; };
      b.addEventListener("chargingchange", sync);
      sync();
    }).catch(() => undefined);
  });
}

