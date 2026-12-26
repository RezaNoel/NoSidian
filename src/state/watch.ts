// Changes other apps make to the vault's files show up here at once: a folder
// watcher on desktop, and a look at the folder whenever the app comes back to
// the front (phones, network drives, anything the watcher missed).
import { createEffect, createRoot, on } from "solid-js";
import { backend } from "../backend";
import { popPath } from "./windows";
import { noticeChanges, rescanVault, vault } from "./vault";

let started = false;
let lastLook = 0;

/** Call once the workspace is open. Does nothing where files cannot change outside the app. */
export function startVaultWatch(): void {
  if (started || !backend.watchVault) return;
  started = true;
  if (!popPath) createRoot(() => {
    createEffect(on(() => vault()?.root, (root) => {
      if (!root) return;
      void backend.watchVault!((e) => {
        if (e.root !== vault()?.root) return;
        void (e.many ? rescanVault() : noticeChanges(e.changes)).catch(() => undefined);
      }).catch(() => false);
    }));
  });
  const look = () => {
    if (!vault() || Date.now() - lastLook < 3000) return;
    lastLook = Date.now();
    void rescanVault().catch(() => undefined);
  };
  window.addEventListener("focus", look);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") look(); });
}
