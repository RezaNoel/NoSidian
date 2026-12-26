// Music: built-in generated tracks, online radio, the user's own files and
// playlist links (YouTube, Spotify, SoundCloud, Castbox, Apple Podcasts, Deezer). Files and radio play through
// one <audio> element; links play in an embedded player (see MusicDock).
import { createEffect, createRoot, createSignal, on } from "solid-js";
import { t } from "../i18n";
import { deleteAudio, loadAudio, saveAudio } from "../core/utils/audioStore";
import type { AmbientMusicTrack } from "../core/types";
import { appDoc } from "./persist";
import { ambient, syncMusic } from "./focus";
import { ambientMusic } from "../core/utils/ambientMusic";
import { toast } from "./ui";
import { backend } from "../backend";
import { parseEmbed } from "../lib/mediaEmbeds";
import { attachmentList, fileKind } from "../lib/attachments";
import { sharedAttachFolder } from "./dropFiles";
import { vault, refresh } from "./vault";
import type Hls from "hls.js";
// hls.js (1.4 MB) is loaded only when a live stream plays.
type HlsClass = typeof Hls;

export type MusicKind = "file" | "stream" | "youtube" | "spotify" | "soundcloud" | "castbox" | "apple" | "deezer";
export interface MusicItem {
  id: string; kind: MusicKind; name: string;
  /** File kept on this device only: storage key; stream: URL; embeds: embed URL. */
  ref: string; source?: string;
  /** Other addresses for the same stream, tried in turn. */
  alts?: string[];
  /** File in the vault (so it syncs to other devices): its vault path. */
  path?: string;
  /** Root of the vault that `path` belongs to. */
  vault?: string;
}

export type RepeatMode = "off" | "all" | "one";
export interface MusicLibrary {
  items: MusicItem[];
  /** After a file ends: play the same one again, go round the list, or stop at its end. */
  repeat?: RepeatMode;
  /** Play the next file of the list when one ends (default on). */
  autoNext?: boolean;
}
export const musicLibrary = appDoc<MusicLibrary>("music", () => ({ items: [], repeat: "all", autoNext: true }));
export const repeatMode = (): RepeatMode => musicLibrary.state.repeat ?? "all";
export const autoNext = () => musicLibrary.state.autoNext !== false;
export function setRepeat(m: RepeatMode): void {
  musicLibrary.update((l) => { l.repeat = m; });
  if (audio) audio.loop = m === "one";
}
export function cycleRepeat(): void {
  const order: RepeatMode[] = ["all", "one", "off"];
  setRepeat(order[(order.indexOf(repeatMode()) + 1) % order.length]);
}
export function setAutoNext(v: boolean): void { musicLibrary.update((l) => { l.autoNext = v; }); }
/** Move a track before or after another one (drag and drop or the menu). */
export function moveItem(fromId: string, toId: string): void {
  musicLibrary.update((l) => {
    const from = l.items.findIndex((x) => x.id === fromId);
    const to = l.items.findIndex((x) => x.id === toId);
    if (from === to || from < 0 || to < 0) return;
    const [x] = l.items.splice(from, 1);
    l.items.splice(to, 0, x);
  });
}

// ---------- Songs in the vault ----------
// Added files are saved in the vault's music folder, so device sync carries
// them to the phone. Every audio file in a folder named "music" shows in the
// list, also ones copied there by hand or brought by sync.

/** Folder that added songs are saved in. */
export const musicFolder = () => `${sharedAttachFolder() ? `${sharedAttachFolder()}/` : ""}attachments/music`;
const isVaultSong = (path: string) => fileKind(path) === "audio" && path.split("/").slice(0, -1).some((p) => p.toLowerCase() === "music");
const songName = (path: string) => path.split("/").pop()!.replace(/\.[^.]+$/, "");
/** Audio files of the open vault that belong in the list. */
export const vaultSongs = () => (vault() ? attachmentList().filter(isVaultSong) : []);

/** The list as shown: links, streams, files on this device and the open vault's songs. */
export const musicItems = (): MusicItem[] => {
  const root = vault()?.root;
  const songs = new Set(vaultSongs());
  return musicLibrary.state.items.filter((x) => !x.path || (x.vault === root && songs.has(x.path)));
};

// A station can list several addresses; they are tried in turn.
const station = (id: string, name: string, source: string, urls: string[]): MusicItem => ({ id, kind: "stream", name, source, ref: urls[0], alts: urls.slice(1) });

/** Free internet radio (needs a connection). */
export const RADIO: MusicItem[] = [
  station("radio-javan", "Radio Javan", "Radio Javan", ["https://radio.sr-api.ir/hls/stream.m3u8", "https://radio2.sr-api.ir/hls/stream.m3u8", "https://51.254.225.31/hls/stream.m3u8", "https://rjtvhls.wns.live/hls/stream.m3u8"]),
  station("radio-faaz", "Radio Faaz", "Radio Faaz", ["http://www.radiofaaz.com:8000/radiofaaz", "http://radiofaaz.com:8000/radiofaaz", "http://www.radiofaaz.com:8000/radiofaaz.m3u", "http://www.radiofaaz.com:8000/radiofaaz.mp3"]),
  station("radio-rp-mellow", "Mellow mix", "Radio Paradise", ["https://stream.radioparadise.com/mellow-128", "http://stream.radioparadise.com/mellow-128", "https://stream.radioparadise.com/mellow-64"]),
  station("radio-rp-main", "Main mix", "Radio Paradise", ["https://stream.radioparadise.com/mp3-128", "http://stream.radioparadise.com/mp3-128", "https://stream.radioparadise.com/aac-64"]),
  station("radio-nightride", "Nightride", "Nightride FM", ["https://stream.nightride.fm/nightride.mp3", "https://stream.nightride.fm/nightride.m4a"]),
  station("radio-kexp", "KEXP", "KEXP", ["https://kexp-mp3-128.streamguys1.com/kexp128.mp3", "https://kexp.streamguys1.com/kexp160.aac"]),
];

const sig = createRoot(() => {
  const [embed, setEmbed] = createSignal<MusicItem | null>(null);
  const [loading, setLoading] = createSignal(false);
  return { embed, setEmbed, loading, setLoading };
});
/** The link currently loaded in the embedded player, if any. */
export const currentEmbed = sig.embed;
export const musicLoading = sig.loading;

const allItems = () => [...musicItems(), ...RADIO];
export const findItem = (id: string | undefined) => (id ? allItems().find((x) => x.id === id) ?? null : null);
export const currentItem = () => findItem(ambient.state.musicItem);

let audio: HTMLAudioElement | null = null;
// Keep radio on a plain media element so streams without CORS still play.
let fileAudio: HTMLAudioElement | null = null;
let streamAudio: HTMLAudioElement | null = null;
let fileContext: AudioContext | null = null;
let fileAnalyser: AnalyserNode | null = null;

function prepareFileAudio(el: HTMLAudioElement) {
  if (!fileContext && typeof AudioContext !== "undefined") {
    try {
      fileContext = new AudioContext();
      fileAnalyser = fileContext.createAnalyser();
      fileContext.createMediaElementSource(el).connect(fileAnalyser).connect(fileContext.destination);
    } catch {
      fileAnalyser = null;
    }
  }
  if (fileContext?.state === "suspended") void fileContext.resume().catch(() => undefined);
}

export function musicAnalyser(): AnalyserNode | null {
  const item = currentItem();
  return item ? (item.kind === "file" ? fileAnalyser : null) : ambientMusic.analyser();
}
/** Plays HLS (.m3u8) streams, which the browser audio element cannot play by itself. */
let hls: Hls | null = null;
let objectUrl: string | null = null;

// Position of the playing file, for the seek bar.
const pos = createRoot(() => {
  const [time, setTime] = createSignal(0);
  const [duration, setDuration] = createSignal(0);
  return { time, setTime, duration, setDuration };
});
export const musicTime = pos.time;
export const musicDuration = pos.duration;
/** Jump forward or back by `sec` seconds in the playing file. */
export function seekBy(sec: number): void {
  if (!audio || !Number.isFinite(audio.duration)) return;
  audio.currentTime = Math.max(0, Math.min(audio.duration - 0.25, audio.currentTime + sec));
  pos.setTime(audio.currentTime);
}
export function seekTo(sec: number): void {
  if (!audio || !Number.isFinite(audio.duration)) return;
  audio.currentTime = Math.max(0, Math.min(audio.duration - 0.25, sec));
  pos.setTime(audio.currentTime);
}

function stopAudio() {
  attempt++; // stops a stream that is still trying its addresses
  hls?.destroy();
  hls = null;
  if (audio) {
    audio.onplaying = audio.onerror = audio.oncanplay = null;
    audio.onended = audio.ontimeupdate = audio.ondurationchange = null;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  }
  if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
  sig.setLoading(false);
}

let attempt = 0;
/**
 * A .m3u or .pls link is a text playlist: return the first real stream address
 * in it. The app reads it (radio servers rarely allow the page to), the
 * browser version tries a direct fetch.
 */
async function resolveStream(url: string): Promise<string | null> {
  if (!/\.(m3u|pls)(\?|$)/i.test(url)) return url;
  return backend.streamResolve(url);
}
function attachStream(el: HTMLAudioElement, url: string, Hls: HlsClass | null) {
  hls?.destroy();
  hls = null;
  if (Hls && /\.m3u8(\?|$)/i.test(url) && Hls.isSupported()) {
    const h = new Hls();
    hls = h;
    h.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal) el.dispatchEvent(new Event("error")); });
    h.loadSource(url);
    h.attachMedia(el);
    return;
  }
  el.src = url;
}

async function playAudioItem(item: MusicItem) {
  stopAudio();
  const el = audio = item.kind === "file" ? (fileAudio ??= new Audio()) : (streamAudio ??= new Audio());
  const run = ++attempt;
  el.volume = ambient.state.musicVolume;
  el.onended = () => void onEnded();
  el.ontimeupdate = () => pos.setTime(el.currentTime);
  el.ondurationchange = () => pos.setDuration(Number.isFinite(el.duration) ? el.duration : 0);
  pos.setTime(0);
  pos.setDuration(0);
  if (item.kind === "file") {
    prepareFileAudio(el);
    sig.setLoading(true);
    const blob = await fileBlob(item).catch(() => undefined);
    if (run !== attempt) return;
    const fail = () => {
      if (run !== attempt) return;
      sig.setLoading(false);
      ambient.update((a) => { a.musicPlaying = false; });
    };
    if (!blob) { fail(); toast(t("music-file-missing"), true); return; }
    objectUrl = URL.createObjectURL(blob);
    el.src = objectUrl;
    el.loop = repeatMode() === "one";
    el.oncanplay = () => sig.setLoading(false);
    el.onerror = fail;
    await el.play().catch(fail);
    return;
  }
  // Streams: try each address; move on after an error or 12 seconds of silence.
  const urls = [item.ref, ...(item.alts ?? [])];
  el.loop = false;
  sig.setLoading(true);
  for (const url of urls) {
    if (run !== attempt) return;
    const target = await resolveStream(url).catch(() => null);
    if (run !== attempt) return;
    if (!target) continue;
    const HlsLib = /\.m3u8(\?|$)/i.test(target) ? await import("hls.js").then((m) => m.default).catch(() => null) : null;
    if (run !== attempt) return;
    const ok = await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), 12_000);
      el.onplaying = () => { clearTimeout(timer); resolve(true); };
      el.onerror = () => { clearTimeout(timer); resolve(false); };
      attachStream(el, target, HlsLib);
      void el.play().catch((e: DOMException) => { if (e?.name !== "AbortError") { clearTimeout(timer); resolve(false); } });
    });
    if (run !== attempt) return;
    if (ok) {
      sig.setLoading(false);
      // A stream that drops later gets one more try from the top.
      el.onerror = () => { if (run === attempt && ambient.state.musicPlaying) void playAudioItem(item); };
      return;
    }
  }
  sig.setLoading(false);
  el.removeAttribute("src");
  ambient.update((a) => { a.musicPlaying = false; });
  toast(t("music-radio-offline"), true);
}

/** Play a built-in generated track. */
export function playTrack(track: AmbientMusicTrack): void {
  stopAudio();
  sig.setEmbed(null);
  ambient.update((a) => { a.musicItem = undefined; a.musicTrack = track; });
  syncMusic(track !== "none");
}

/** Play an item from the library or the radio list. */
export function playItem(id: string): void {
  const item = findItem(id);
  if (!item) return;
  syncMusic(false);
  ambient.update((a) => { a.musicItem = id; a.musicPlaying = true; });
  if (typeof navigator !== "undefined" && "mediaSession" in navigator && typeof MediaMetadata !== "undefined") {
    navigator.mediaSession.metadata = new MediaMetadata({ title: item.name, artist: item.source ?? "NoSidian" });
  }
  if (item.kind === "file" || item.kind === "stream") { sig.setEmbed(null); void playAudioItem(item); }
  else { stopAudio(); sig.setEmbed(item); }
}

export const isPlaying = () => ambient.state.musicPlaying;

export function togglePlay(): void {
  const item = currentItem();
  if (!item) { syncMusic(!ambient.state.musicPlaying && ambient.state.musicTrack !== "none"); return; }
  if (item.kind === "file" || item.kind === "stream") {
    if (ambient.state.musicPlaying) {
      if (musicLoading()) stopAudio();
      else audio?.pause();
      ambient.update((a) => { a.musicPlaying = false; });
    }
    else if (audio?.src) {
      if (item.kind === "file") prepareFileAudio(audio);
      const run = attempt;
      ambient.update((a) => { a.musicPlaying = true; });
      void audio.play().catch((error: DOMException) => {
        if (run === attempt && error.name !== "AbortError") ambient.update((a) => { a.musicPlaying = false; });
      });
    } else playItem(item.id);
  } else {
    // Embedded players have their own controls; closing stops them.
    if (sig.embed()) { sig.setEmbed(null); ambient.update((a) => { a.musicPlaying = false; }); }
    else playItem(item.id);
  }
}

export function stopMusic(): void {
  stopAudio();
  sig.setEmbed(null);
  syncMusic(false);
  ambient.update((a) => { a.musicPlaying = false; });
  window.dispatchEvent(new Event("nosidian:music-stopped"));
}

const files = () => musicItems().filter((x) => x.kind === "file");

/** Next file in the list (wraps round). */
export async function next(): Promise<void> {
  const item = currentItem();
  if (item?.kind === "file") {
    const f = files();
    const i = f.findIndex((x) => x.id === item.id);
    if (f.length) playItem(f[(i + 1) % f.length].id);
  }
}

/** Previous file; past the first seconds it starts the same file again. */
export function previous(): void {
  const item = currentItem();
  if (item?.kind !== "file") return;
  if (audio && audio.currentTime > 3) { seekTo(0); return; }
  const f = files();
  const i = f.findIndex((x) => x.id === item.id);
  if (f.length) playItem(f[(i - 1 + f.length) % f.length].id);
}

/** A file ended: repeat it, play the next one, or stop, as the list is set. */
async function onEnded(): Promise<void> {
  const item = currentItem();
  if (item?.kind !== "file") return;
  if (repeatMode() === "one") { seekTo(0); void audio?.play(); return; }
  const f = files();
  const i = f.findIndex((x) => x.id === item.id);
  const last = i === f.length - 1;
  if (!autoNext() || (last && repeatMode() === "off")) {
    ambient.update((a) => { a.musicPlaying = false; });
    return;
  }
  await next();
}

/** Volume up or down by a step (keys ↑ ↓). */
export function nudgeVolume(d: number): void {
  setVolume(Math.round(Math.max(0, Math.min(1, ambient.state.musicVolume + d)) * 100) / 100);
}

// The system's media keys and lock screen controls.
if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
  const ms = navigator.mediaSession;
  try {
    ms.setActionHandler("play", () => { if (!isPlaying()) togglePlay(); });
    ms.setActionHandler("pause", () => { if (isPlaying()) togglePlay(); });
    ms.setActionHandler("nexttrack", () => void next());
    ms.setActionHandler("previoustrack", () => previous());
    ms.setActionHandler("seekforward", () => seekBy(10));
    ms.setActionHandler("seekbackward", () => seekBy(-10));
  } catch { /* not every action is supported */ }
}

export function setVolume(v: number): void {
  ambient.update((a) => { a.musicVolume = v; });
  if (audio) audio.volume = v;
  if (!currentItem()) syncMusic();
}

// ---------- Adding to the library ----------

const id = () => `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export function addFiles(): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "audio/*,.mp3,.m4a,.aac,.ogg,.opus,.wav,.flac";
  input.multiple = true;
  input.onchange = async () => {
    const files = [...(input.files ?? [])];
    let first: string | null = null;
    const root = vault()?.root;
    for (const f of files) {
      const key = id();
      try {
        if (root) {
          const path = await backend.fileAdd(musicFolder(), f.name, toBase64(await f.arrayBuffer()));
          musicLibrary.update((m) => { m.items.push({ id: key, kind: "file", name: songName(path), ref: "", path, vault: root }); });
        } else {
          await saveAudio(key, f);
          musicLibrary.update((m) => { m.items.push({ id: key, kind: "file", name: f.name, ref: key }); });
        }
        first ??= key;
      } catch { toast(t("music-add-failed"), true); }
    }
    if (root && first) await afterVaultChange();
    if (first) playItem(first);
  };
  input.click();
}

/** Turn a pasted link into a playable item, or null when it isn't supported. */
export function parseMusicLink(raw: string): Omit<MusicItem, "id" | "name"> & { name: string } | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  const host = u.hostname.replace(/^www\.|^m\.|^music\./, "");
  if (host === "youtube.com" || host === "youtu.be") {
    const v = host === "youtu.be" ? u.pathname.slice(1) : u.searchParams.get("v") ?? (u.pathname.startsWith("/shorts/") || u.pathname.startsWith("/live/") ? u.pathname.split("/")[2] : null);
    const list = u.searchParams.get("list");
    const safe = (s: string | null) => (s && /^[\w-]+$/.test(s) ? s : null);
    if (safe(v)) return { kind: "youtube", name: "YouTube", ref: `https://www.youtube-nocookie.com/embed/${v}?autoplay=1${safe(list) ? `&list=${list}` : ""}`, source: raw };
    if (safe(list)) return { kind: "youtube", name: "YouTube", ref: `https://www.youtube-nocookie.com/embed/videoseries?list=${list}&autoplay=1`, source: raw };
    return null;
  }
  const embed = parseEmbed(raw, true);
  if (embed) return { kind: embed.kind, name: embed.service, ref: embed.src, source: raw };
  if ((u.protocol === "https:" || u.protocol === "http:") && /\.(mp3|aac|m4a|ogg|opus|wav|flac|m3u8?|pls)$|\/(stream|listen|live)\b|;stream/i.test(u.pathname + u.search)) {
    return { kind: "stream", name: u.hostname, ref: u.toString(), source: raw };
  }
  return null;
}

export function addLink(url: string, name?: string): boolean {
  const parsed = parseMusicLink(url);
  if (!parsed) { toast(t("music-link-unsupported"), true); return false; }
  const key = id();
  musicLibrary.update((m) => { m.items.push({ ...parsed, id: key, name: name?.trim() || parsed.name }); });
  playItem(key);
  return true;
}

export function renameItem(itemId: string, name: string): void {
  musicLibrary.update((m) => { const x = m.items.find((i) => i.id === itemId); if (x && name.trim()) x.name = name.trim(); });
}

export function removeItem(itemId: string): void {
  const item = musicLibrary.state.items.find((x) => x.id === itemId);
  if (!item) return;
  if (ambient.state.musicItem === itemId) stopMusic();
  if (item.path) void backend.trash(item.path).then(afterVaultChange).catch(() => undefined);
  else if (item.kind === "file") void deleteAudio(item.ref).catch(() => undefined);
  musicLibrary.update((m) => { m.items = m.items.filter((x) => x.id !== itemId); });
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const MIME: Record<string, string> = { mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg", m4a: "audio/mp4", flac: "audio/flac" };
async function fileBlob(item: MusicItem): Promise<Blob | undefined> {
  if (!item.path) return loadAudio(item.ref);
  const bytes = await backend.fileRead(item.path);
  return new Blob([bytes as BlobPart], { type: MIME[item.path.split(".").pop()!.toLowerCase()] ?? "audio/mpeg" });
}

async function afterVaultChange(): Promise<void> {
  const { reloadAttachments } = await import("../lib/attachments");
  await refresh().catch(() => undefined);
  await reloadAttachments();
}

let moving = false;
/**
 * Files added before songs were kept in the vault live only in this device's
 * storage, so sync never saw them. Move each one into the open vault's music
 * folder once, so it reaches the other devices too.
 */
async function moveDeviceFilesToVault(root: string): Promise<void> {
  if (moving) return;
  const old = musicLibrary.state.items.filter((x) => x.kind === "file" && !x.path && x.ref);
  if (!old.length) return;
  moving = true;
  let moved = 0;
  try {
    // Plain copies: the store's items change under us once moved.
    for (const item of old.map((x) => ({ id: x.id, ref: x.ref, name: x.name }))) {
      if (vault()?.root !== root) return;
      const blob = await loadAudio(item.ref).catch(() => undefined);
      if (!blob) continue;
      const name = /\.[a-z0-9]{2,4}$/i.test(item.name) ? item.name : `${item.name}.${(blob.type.split("/")[1] || "mp3").replace("mpeg", "mp3")}`;
      const path = await backend.fileAdd(musicFolder(), name, toBase64(await blob.arrayBuffer())).catch(() => null);
      if (!path) continue;
      musicLibrary.update((m) => {
        const x = m.items.find((i) => i.id === item.id);
        if (x) { x.path = path; x.vault = root; x.ref = ""; x.name = songName(path); }
      });
      void deleteAudio(item.ref).catch(() => undefined);
      moved++;
    }
  } finally {
    moving = false;
    if (moved) await afterVaultChange();
  }
}

// Keep the list in step with the vault: songs that arrive by sync or are
// copied into a music folder get a row; files kept only on this device move
// into the vault once it is open.
createRoot(() => {
  createEffect(on([vault, vaultSongs, musicLibrary.ready, () => musicLibrary.state.items.length], ([v, songs, ready]) => {
    if (!v || !ready) return;
    const root = v.root;
    const known = new Set(musicLibrary.state.items.filter((x) => x.vault === root && x.path).map((x) => x.path));
    const missing = songs.filter((p) => !known.has(p));
    if (missing.length) {
      musicLibrary.update((m) => {
        for (const path of missing) m.items.push({ id: id(), kind: "file", name: songName(path), ref: "", path, vault: root });
      });
    }
    void moveDeviceFilesToVault(root);
  }));
});
