// Android: music keeps playing with the screen off, and the phone's own media
// controls (notification, pull-down panel, lock screen, headset buttons) show
// what plays and can pause, resume, skip and stop it. The Kotlin side lives in
// crates/tauri-plugin-nosidian-device.
import { createEffect, createRoot } from "solid-js";
import { t, type MessageKey } from "../i18n";
import { isAndroid } from "../lib/platformLinks";
import { ambient } from "./focus";
import { currentEmbed, currentItem, musicLibrary, next, stopMusic, togglePlay } from "./music";

const PLUGIN = "nosidian-device";
let installed = false;

async function call(cmd: string, args?: Record<string, unknown>) {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke(`plugin:${PLUGIN}|${cmd}`, args);
}

export function installNativeMedia(): void {
  if (installed || !isAndroid() || !("__TAURI_INTERNALS__" in window)) return;
  installed = true;

  void import("@tauri-apps/api/core").then(({ addPluginListener }) =>
    addPluginListener<{ action: string }>(PLUGIN, "media", ({ action }) => {
      const playing = ambient.state.musicPlaying || !!currentEmbed();
      if (action === "play" && !playing) togglePlay();
      else if (action === "pause" && playing) togglePlay();
      else if (action === "next") void next();
      else if (action === "stop") stopMusic();
    }),
  ).catch(() => undefined);

  createRoot(() => {
    // Shown from the first play until the music is stopped; paused keeps it.
    let open = false;
    createEffect(() => {
      const item = currentItem();
      const embed = currentEmbed();
      const track = ambient.state.musicTrack;
      const playing = ambient.state.musicPlaying || !!embed;
      const hasSomething = !!embed || (item ? item.kind === "file" || item.kind === "stream" : track !== "none");
      if (playing && hasSomething) open = true;
      if (!open) return;
      if (!hasSomething) { open = false; void call("media_stop").catch(() => undefined); return; }
      const title = item?.name ?? t(`music-${track}` as MessageKey);
      const artist = item?.source && item.kind === "stream" ? item.source : item ? t(`music-kind-${item.kind}` as MessageKey) : "NoSidian";
      const canNext = item?.kind === "file" && musicLibrary.state.items.filter((x) => x.kind === "file").length > 1;
      void call("media_update", { title, artist, playing, canNext }).catch(() => undefined);
    });
    window.addEventListener("nosidian:music-stopped", () => {
      if (!open) return;
      open = false;
      void call("media_stop").catch(() => undefined);
    });
  });
}
