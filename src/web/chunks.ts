// After the browser version is updated, a page that is still open (or one the
// service worker served from its cache) asks for code files of the previous
// build, which are gone from the server. Those pages then fail to open
// (dashboard, media shelf, graph...). Reloading picks up the new build.

const KEY = "nosidian.chunk-reload";

/** True for "a code file of the app could not be loaded". */
export function isChunkError(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err ?? "");
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported|Failed to fetch dynamically|ChunkLoadError|Unable to preload CSS/i.test(msg);
}

/** Reload once to get the new build; a second failure within a minute is left to the view's message. */
export function reloadForNewBuild(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch { /* storage off: still reload */ }
  location.reload();
  return true;
}

/** Browser version only: reload when a code file of an older build is missing. */
export function watchStaleBuild(): void {
  window.addEventListener("vite:preloadError", (e) => {
    if (reloadForNewBuild()) e.preventDefault();
  });
  window.addEventListener("unhandledrejection", (e) => {
    if (isChunkError(e.reason)) reloadForNewBuild();
  });
}
