// Debounced saves register here so they can be written at once before the
// window closes or another vault opens. Without this, a change made in the
// last moment before closing (or before switching vaults) was lost.
const flushers = new Set<() => Promise<void> | void>();

const checks = new Set<() => boolean>();

export function onFlush(fn: () => Promise<void> | void, settled?: () => boolean): void {
  flushers.add(fn);
  if (settled) checks.add(settled);
}

/** Only explicit native handoffs may wait indefinitely for a safe checkpoint. */
export async function checkpoint(): Promise<boolean> {
  const results = await Promise.allSettled([...flushers].map(async f => f()));
  return results.every(r => r.status === "fulfilled") && [...checks].every(check => check());
}

/** Write every pending change now. Never throws. */
export async function flushAll(): Promise<void> {
  await Promise.all([...flushers].map(async (f) => { try { await f(); } catch { /* best effort */ } }));
}

if (typeof window !== "undefined") {
  // Browser fallback; in the desktop app the close request below waits for the writes.
  window.addEventListener("pagehide", () => void flushAll());
  // Phones: the back button or the home button sends the app to the
  // background, where the system may end it without a close event.
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") void flushAll(); });
  if ("__TAURI_INTERNALS__" in window) {
    void import("@tauri-apps/api/window").then(({ getCurrentWindow }) =>
      // Tauri waits for this handler, then closes the window.
      getCurrentWindow().onCloseRequested(async event => {
        if ("__nosidianReturn" in window) {
          if (!await checkpoint()) {
            event.preventDefault();
            window.alert("Save is incomplete. Studio will stay open to protect your changes.");
          }
          return;
        }
        await Promise.race([flushAll(), new Promise((r) => setTimeout(r, 3000))]);
      }),
    );
  }
}
