// Safe areas on phones. Android draws the app under the status bar and the
// gesture bar (edge to edge), but many Android web views report 0 for
// env(safe-area-inset-*), so menus and settings ended up glued to the top and
// bottom edges. When the web view fills the whole screen and reports no inset,
// a typical status bar and gesture bar height is reserved instead.
// CSS reads --safe-top / --safe-bottom (defined in tokens.css).

const STATUS_BAR_PX = 28;
const GESTURE_BAR_PX = 20;

function measure(prop: "top" | "bottom"): number {
  const probe = document.createElement("div");
  probe.style.cssText = `position:fixed;visibility:hidden;pointer-events:none;${prop}:0;block-size:env(safe-area-inset-${prop}, 0px)`;
  document.body.appendChild(probe);
  const h = probe.getBoundingClientRect().height;
  probe.remove();
  return h;
}

function update(): void {
  const root = document.documentElement;
  const android = /Android/i.test(navigator.userAgent);
  // Full screen: the web view is as tall as the screen, so bars overlap it.
  const fullScreen = Math.abs(window.innerHeight - window.screen.height) <= 2;
  const needTop = android && fullScreen && measure("top") === 0;
  const needBottom = android && fullScreen && measure("bottom") === 0;
  root.style.setProperty("--safe-top-min", needTop ? `${STATUS_BAR_PX}px` : "0px");
  root.style.setProperty("--safe-bottom-min", needBottom ? `${GESTURE_BAR_PX}px` : "0px");
}

let installed = false;
export function installSafeArea(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  update();
  window.addEventListener("resize", update);
  window.addEventListener("orientationchange", update);
}
