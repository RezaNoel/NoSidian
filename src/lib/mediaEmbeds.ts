// Players for music and podcast links: Spotify, SoundCloud, Castbox, Apple
// Podcasts and Deezer. A pasted link becomes the service's own embedded
// player (in notes and in the music player). Only these hosts are framed;
// the app's content security policy allows exactly the same list.

export type EmbedKind = "spotify" | "soundcloud" | "castbox" | "apple" | "deezer";
export interface Embed { kind: EmbedKind; src: string; height: number; service: string }

const SERVICE: Record<EmbedKind, string> = { spotify: "Spotify", soundcloud: "SoundCloud", castbox: "Castbox", apple: "Apple Podcasts", deezer: "Deezer" };
const make = (kind: EmbedKind, src: string, height: number): Embed => ({ kind, src, height, service: SERVICE[kind] });

/** The embedded player for a link, or null when the link is not one of these services. */
export function parseEmbed(raw: string, autoplay = false): Embed | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");

  if (host === "open.spotify.com") {
    const m = /^\/(?:intl-[a-z-]+\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]+)/.exec(u.pathname);
    if (!m) return null;
    const single = m[1] === "track" || m[1] === "episode";
    return make("spotify", `https://open.spotify.com/embed/${m[1]}/${m[2]}?utm_source=generator`, single ? 152 : 352);
  }

  if (host === "soundcloud.com" || host === "on.soundcloud.com") {
    if (u.pathname.split("/").filter(Boolean).length < (host === "on.soundcloud.com" ? 1 : 2)) return null;
    const target = host === "on.soundcloud.com" ? `https://on.soundcloud.com${u.pathname}` : `https://soundcloud.com${u.pathname}`;
    const set = u.pathname.includes("/sets/");
    return make("soundcloud", `https://w.soundcloud.com/player/?url=${encodeURIComponent(target)}&auto_play=${autoplay}&visual=false&hide_related=true&show_comments=false`, set ? 300 : 166);
  }

  if (host === "castbox.fm") {
    // castbox.fm/episode/<title>-id<channel>-id<episode>, castbox.fm/channel/<title>-id<channel>
    const ep = /^\/episode\/(?:.*-)?id(\d+)-id(\d+)/.exec(u.pathname);
    if (ep) return make("castbox", `https://castbox.fm/app/castbox/player/id${ep[1]}/id${ep[2]}?v=8.22.11&autoplay=${autoplay ? 1 : 0}`, 220);
    const ch = /^\/channel\/(?:.*-)?id(\d+)\/?$/.exec(u.pathname);
    if (ch) return make("castbox", `https://castbox.fm/app/castbox/player/id${ch[1]}?v=8.22.11&autoplay=${autoplay ? 1 : 0}`, 500);
    return null;
  }

  if (host === "podcasts.apple.com") {
    if (!/\/id\d+/.test(u.pathname)) return null;
    const episode = u.searchParams.get("i");
    const path = u.pathname.replace(/[^\w\-/%.]/g, "");
    return make("apple", `https://embed.podcasts.apple.com${path}${episode && /^\d+$/.test(episode) ? `?i=${episode}` : ""}`, episode ? 175 : 450);
  }

  if (host === "deezer.com") {
    const m = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(track|album|playlist|episode|show|artist)\/(\d+)/.exec(u.pathname);
    if (!m) return null;
    const single = m[1] === "track" || m[1] === "episode";
    return make("deezer", `https://widget.deezer.com/widget/auto/${m[1]}/${m[2]}${autoplay ? "?autoplay=true" : ""}`, single ? 152 : 380);
  }
  return null;
}

/** The id of a YouTube video in its address (watch page, short link or player). */
export const YOUTUBE = /^https?:\/\/(?:www\.|m\.|music\.)?(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})/i;
const TWEET = /^https?:\/\/(?:www\.|mobile\.)?(?:twitter|x)\.com\/\w+\/status(?:es)?\/(\d+)/i;
export const tweetId = (url: string): string | null => TWEET.exec(url)?.[1] ?? null;

/** Is this address something to play or show, not a picture (`![](https://youtu.be/...)`)? */
export const isEmbedUrl = (url: string): boolean => YOUTUBE.test(url) || !!tweetId(url) || !!parseEmbed(url);

/** A page an `<iframe>` in a note may show: any https address outside this app and this device. */
export function framedPage(raw: string): URL | null {
  let u: URL;
  try { u = new URL(raw.trim().replace(/^\/\//, "https://")); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  return u;
}
/** What a framed page may do: run and sign in to itself, but not take over the app's window. */
export const FRAME_SANDBOX = "allow-scripts allow-same-origin allow-forms allow-presentation";
