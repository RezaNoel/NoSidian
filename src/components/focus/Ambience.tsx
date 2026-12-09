// Ambience: weather effects, background sounds and music in one place. Opened
// from the button next to Settings; the same controls appear on the Zen page.
// Links (YouTube, Spotify, SoundCloud) play in a small dock that stays open
// while you work.
import { For, Show, createSignal, onCleanup, onMount } from "solid-js";
import {
  AudioLines, Bird, Coffee, CloudRain, CloudSnow, Flame, Leaf, Link2, Minus, Music, Pause, Play, Plus, Radio, SkipForward, Sparkles, Square, Star,
  Upload, Waves, Wind, X, Ban, Flower2, Volume1, Volume2, VolumeX, RotateCcw, RotateCw, SkipBack, Repeat, Repeat1, ListMusic, GripVertical, MoreHorizontal, ArrowUp, ArrowDown,
} from "lucide-solid";
import { t, type MessageKey } from "../../i18n";
import { AMBIENT_MUSIC_TRACKS } from "../../core/utils/ambientMusic";
import { SOUND_CHANNELS } from "../../core/utils/audio";
import type { AmbientEffectType, SoundChannel } from "../../core/types";
import { ambient, setChannel, zen } from "../../state/focus";
import { settings, updateSettings } from "../../state/settings";
import { RADIO, addFiles, addLink, autoNext, currentEmbed, currentItem, cycleRepeat, isPlaying, moveItem, musicDuration, musicLibrary, musicLoading, musicTime, next, nudgeVolume, playItem, playTrack, previous, removeItem, repeatMode, seekBy, seekTo, setAutoNext, setVolume, stopMusic, togglePlay } from "../../state/music";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
import { askText } from "../../state/ui";
import { Toggle } from "../controls";
import { openMenu } from "../ContextMenu";

const EFFECT_ICONS: { id: AmbientEffectType; icon: typeof Leaf }[] = [
  { id: "none", icon: Ban },
  { id: "snow", icon: CloudSnow },
  { id: "rain", icon: CloudRain },
  { id: "autumn", icon: Leaf },
  { id: "sakura", icon: Flower2 },
  { id: "fireflies", icon: Sparkles },
  { id: "starfield", icon: Star },
];

const SOUND_ICONS: Record<SoundChannel, typeof Leaf> = { rain: CloudRain, brown: AudioLines, wind: Wind, fireplace: Flame, waves: Waves, cafe: Coffee, birds: Bird };

function Effects() {
  const pick = (id: AmbientEffectType) => {
    ambient.update((a) => { a.effect = id; });
    if (id !== "none" && !settings.ambientEffectsEnabled) updateSettings((c) => { c.ambientEffectsEnabled = true; });
  };
  const piles = () => ["snow", "rain", "autumn", "sakura"].includes(ambient.state.effect);
  return (
    <div class="amb-section">
      <div class="amb-tiles" role="radiogroup" aria-label={t("focus-effect")}>
        <For each={EFFECT_ICONS}>
          {(e) => (
            <button role="radio" class="amb-tile" aria-checked={ambient.state.effect === e.id} title={t(`effect-${e.id}`)} onClick={() => pick(e.id)}>
              <e.icon aria-hidden="true" /><span>{t(`effect-${e.id}`)}</span>
            </button>
          )}
        </For>
      </div>
      <Show when={ambient.state.effect !== "none"}>
        <label class="amb-slider"><span>{t("focus-density")}</span><input type="range" min="20" max="100" value={ambient.state.density} onInput={(e) => { const v = Number(e.currentTarget.value); ambient.update((a) => { a.density = v; }); }} /></label>
        <label class="amb-slider"><span>{t("focus-wind")}</span><input type="range" min="-10" max="10" value={ambient.state.wind} onInput={(e) => { const v = Number(e.currentTarget.value); ambient.update((a) => { a.wind = v; }); }} /></label>
        <Show when={piles()}>
          <label class="amb-slider"><span>{t("amb-pile")}</span><input type="range" min="0" max="60" step="2" value={ambient.state.maxPileHeight} onInput={(e) => { const v = Number(e.currentTarget.value); ambient.update((a) => { a.maxPileHeight = v; }); }} /></label>
          <p class="amb-hint">{t("amb-sweep-hint")}</p>
        </Show>
      </Show>
      <Toggle label={t("amb-soft-background")} checked={settings.appearance.ambientMesh} onChange={(v) => updateSettings((c) => { c.appearance.ambientMesh = v; })} />
    </div>
  );
}

function Sounds() {
  return (
    <div class="amb-sounds">
      <For each={SOUND_CHANNELS}>
        {(ch) => {
          const I = SOUND_ICONS[ch];
          const v = () => zen.state.soundChannels[ch] ?? 0;
          return (
            <label class="amb-sound" classList={{ on: v() > 0 }} title={t(`sound-${ch}`)}>
              <I aria-hidden="true" />
              <span>{t(`sound-${ch}`)}</span>
              <input type="range" min="0" max="1" step="0.05" value={v()} aria-label={t(`sound-${ch}`)} onInput={(e) => setChannel(ch, Number(e.currentTarget.value))} />
            </label>
          );
        }}
      </For>
    </div>
  );
}

/** Space, arrows: play/pause, seek and volume while the music tab has focus. */
export function musicKeys(e: KeyboardEvent) {
  const el = e.target as HTMLElement;
  if (el.closest("input[type=text], input[type=search], input:not([type]), textarea, [contenteditable=true], .menu")) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.defaultPrevented) return;
  const rtl = document.documentElement.dir === "rtl";
  switch (e.key) {
    case " ": case "k": e.preventDefault(); togglePlay(); break;
    case "ArrowUp": e.preventDefault(); nudgeVolume(0.05); break;
    case "ArrowDown": e.preventDefault(); nudgeVolume(-0.05); break;
    case "ArrowRight": e.preventDefault(); seekBy(rtl ? -5 : 5); break;
    case "ArrowLeft": e.preventDefault(); seekBy(rtl ? 5 : -5); break;
    case "n": void next(); break;
    case "p": previous(); break;
    case "m": setVolume(ambient.state.musicVolume > 0 ? 0 : 0.35); break;
  }
}

const REPEAT_ICON = { off: Repeat, all: Repeat, one: Repeat1 } as const;

function Music_() {
  const nowName = () => {
    const item = currentItem();
    if (item) return item.name;
    return ambient.state.musicTrack !== "none" ? t(`music-${ambient.state.musicTrack}` as MessageKey) : t("focus-music-none");
  };
  const nowKind = () => musicLoading() ? t("music-loading") : currentItem()?.source && currentItem()!.kind === "stream" ? currentItem()!.source : currentItem() ? t(`music-kind-${currentItem()!.kind}` as MessageKey) : t("music-kind-built-in");
  const playing = () => isPlaying() || !!currentEmbed();
  const isFile = () => currentItem()?.kind === "file";
  const activeTrack = (id: string) => !currentItem() && ambient.state.musicTrack === id && isPlaying();
  const activeItem = (id: string) => ambient.state.musicItem === id && playing();
  const [drag, setDrag] = createSignal<number | null>(null);
  const [over, setOver] = createSignal<number | null>(null);
  const addLinkPrompt = async () => {
    const v = await askText(t("music-add-link"), "", t("action-add"));
    if (v?.trim()) addLink(v);
  };
  const itemMenu = (e: MouseEvent, id: string, name: string, i: number) => {
    e.preventDefault();
    openMenu(e, [
      { label: t("focus-start"), icon: <Play />, run: () => playItem(id) },
      { label: t("music-move-up"), icon: <ArrowUp />, disabled: i === 0, sep: true, run: () => moveItem(i, i - 1) },
      { label: t("music-move-down"), icon: <ArrowDown />, disabled: i >= musicLibrary.state.items.length - 1, run: () => moveItem(i, i + 1) },
      { label: t("action-rename"), sep: true, run: async () => { const v = await askText(t("action-rename"), name, t("action-rename")); if (v) musicLibrary.update((m) => { const x = m.items.find((it) => it.id === id); if (x) x.name = v.trim(); }); } },
      { label: t("action-delete"), danger: true, run: () => removeItem(id) },
    ]);
  };
  const vol = () => Math.round(ambient.state.musicVolume * 100);
  const RepeatIcon = () => { const I = REPEAT_ICON[repeatMode()]; return <I aria-hidden="true" />; };
  return (
    <div class="amb-section mus" tabIndex={-1} onKeyDown={musicKeys}>
      <section class="mus-now" classList={{ playing: playing() }} aria-label={t("music-now-playing")}>
        <div class="mus-art" aria-hidden="true">
          {currentItem()?.kind === "stream" ? <Radio /> : currentItem() && !isFile() ? <Link2 /> : <Music />}
          <Show when={playing()}><span class="mus-eq"><i /><i /><i /></span></Show>
        </div>
        <div class="mus-now-text">
          <strong dir="auto" title={nowName()}>{nowName()}</strong>
          <span dir="auto">{nowKind()}</span>
        </div>
        <Show when={playing()}>
          <button class="icon-btn sm mus-stop" title={t("music-stop")} aria-label={t("music-stop")} onClick={stopMusic}><Square /></button>
        </Show>
      </section>

      <Show when={isFile() && musicDuration() > 0}>
        <div class="mus-seek" dir="ltr">
          <span class="amb-time">{clock(musicTime())}</span>
          <input type="range" min="0" max={musicDuration()} step="0.5" value={musicTime()} aria-label={t("player-seek")} style={{ "--fill": `${(musicTime() / musicDuration()) * 100}%` }} onInput={(e) => seekTo(Number(e.currentTarget.value))} />
          <span class="amb-time">{clock(musicDuration())}</span>
        </div>
      </Show>

      <div class="mus-transport" dir="ltr">
        <button class="icon-btn mus-mode" classList={{ on: repeatMode() !== "off" }} aria-pressed={repeatMode() !== "off"} title={t(`music-repeat-${repeatMode()}` as MessageKey)} aria-label={t(`music-repeat-${repeatMode()}` as MessageKey)} onClick={cycleRepeat}><RepeatIcon /></button>
        <button class="icon-btn" title={t("music-previous")} aria-label={t("music-previous")} disabled={!isFile()} onClick={previous}><SkipBack /></button>
        <button class="icon-btn" title={t("player-back")} aria-label={t("player-back")} disabled={!isFile()} onClick={() => seekBy(-10)}><RotateCcw /></button>
        <button class="mus-play" aria-label={playing() ? t("focus-pause") : t("focus-start")} title={`${playing() ? t("focus-pause") : t("focus-start")} (Space)`} onClick={togglePlay} disabled={!currentItem() && ambient.state.musicTrack === "none"}>
          {playing() ? <Pause /> : <Play />}
        </button>
        <button class="icon-btn" title={t("player-forward")} aria-label={t("player-forward")} disabled={!isFile()} onClick={() => seekBy(10)}><RotateCw /></button>
        <button class="icon-btn" title={t("music-next")} aria-label={t("music-next")} disabled={!isFile()} onClick={() => void next()}><SkipForward /></button>
        <button class="icon-btn mus-mode" classList={{ on: autoNext() }} aria-pressed={autoNext()} title={t("music-autoplay")} aria-label={t("music-autoplay")} onClick={() => setAutoNext(!autoNext())}><ListMusic /></button>
      </div>

      <div class="mus-volume" dir="ltr">
        <button class="icon-btn sm" title={vol() ? t("player-mute") : t("player-unmute")} aria-label={vol() ? t("player-mute") : t("player-unmute")} onClick={() => setVolume(vol() ? 0 : 0.35)}>
          {vol() === 0 ? <VolumeX /> : vol() < 50 ? <Volume1 /> : <Volume2 />}
        </button>
        <input type="range" min="0" max="1" step="0.05" value={ambient.state.musicVolume} aria-label={t("focus-volume")} style={{ "--fill": `${vol()}%` }} onInput={(e) => setVolume(Number(e.currentTarget.value))} />
        <span class="mus-vol-n">{vol().toLocaleString()}%</span>
      </div>
      <p class="mus-keys" aria-hidden="true"><kbd>Space</kbd> {t("music-key-play")} <kbd>↑</kbd><kbd>↓</kbd> {t("focus-volume")} <kbd>←</kbd><kbd>→</kbd> {t("player-seek")}</p>

      <div class="mus-head">
        <h4 class="amb-sub"><ListMusic aria-hidden="true" />{t("music-mine")}</h4>
        <span class="tb-fill" />
        <button class="btn sm" onClick={addFiles}><Upload />{t("music-add-files")}</button>
        <button class="icon-btn sm" title={t("music-add-link")} aria-label={t("music-add-link")} onClick={() => void addLinkPrompt()}><Link2 /></button>
      </div>
      <Show when={musicLibrary.state.items.length} fallback={<p class="amb-hint">{t("music-mine-empty")}</p>}>
        <ol class="mus-list">
          <For each={musicLibrary.state.items}>
            {(it, i) => (
              <li classList={{ on: ambient.state.musicItem === it.id, over: over() === i() && drag() !== i() }}
                draggable="true"
                onDragStart={(e) => { setDrag(i()); e.dataTransfer?.setData("text/plain", it.id); if (e.dataTransfer) e.dataTransfer.effectAllowed = "move"; }}
                onDragOver={(e) => { if (drag() === null) return; e.preventDefault(); setOver(i()); }}
                onDragLeave={() => { if (over() === i()) setOver(null); }}
                onDrop={(e) => { e.preventDefault(); const d = drag(); setDrag(null); setOver(null); if (d !== null) moveItem(d, i()); }}
                onDragEnd={() => { setDrag(null); setOver(null); }}
                onContextMenu={(e) => itemMenu(e, it.id, it.name, i())}>
                <span class="mus-grip" aria-hidden="true"><GripVertical /></span>
                <button class="mus-row" aria-pressed={activeItem(it.id)} onClick={() => (activeItem(it.id) ? togglePlay() : playItem(it.id))}>
                  <span class="mus-n">{activeItem(it.id) ? <span class="mus-eq small"><i /><i /><i /></span> : (i() + 1).toLocaleString()}</span>
                  <span class="mus-name" dir="auto">{it.name}</span>
                  <span class="mus-kind">{it.kind === "file" ? <Music aria-hidden="true" /> : it.kind === "stream" ? <Radio aria-hidden="true" /> : <Link2 aria-hidden="true" />}</span>
                </button>
                <button class="icon-btn sm ghost" title={t("more-actions")} aria-label={t("more-actions")} onClick={(e) => itemMenu(e, it.id, it.name, i())}><MoreHorizontal /></button>
              </li>
            )}
          </For>
        </ol>
      </Show>

      <details class="mus-more">
        <summary><Music aria-hidden="true" />{t("music-built-in")}</summary>
        <div class="amb-list">
          <For each={AMBIENT_MUSIC_TRACKS}>
            {(tr) => <button class="amb-item" aria-pressed={activeTrack(tr.id)} onClick={() => (activeTrack(tr.id) ? stopMusic() : playTrack(tr.id))}><span dir="auto">{t(`music-${tr.id}`)}</span></button>}
          </For>
        </div>
      </details>
      <details class="mus-more">
        <summary><Radio aria-hidden="true" />{t("music-radio")}</summary>
        <div class="amb-list">
          <For each={RADIO}>{(r) => <button class="amb-item" aria-pressed={activeItem(r.id)} title={r.source} onClick={() => (activeItem(r.id) ? stopMusic() : playItem(r.id))}><span>{r.name}</span></button>}</For>
        </div>
      </details>
    </div>
  );
}

type Tab = "effects" | "sounds" | "music";
const [ambTab, setAmbTab] = createSignal<Tab>("effects");

/** Tabs with the three groups; used in the popover and on the Zen page. */
export function AmbienceControls() {
  const tabs: { id: Tab; icon: typeof Leaf; key: MessageKey }[] = [
    { id: "effects", icon: CloudSnow, key: "amb-effects" },
    { id: "sounds", icon: Waves, key: "amb-sounds" },
    { id: "music", icon: Music, key: "focus-music" },
  ];
  return (
    <div class="amb">
      <div class="segmented amb-tabs" role="tablist">
        <For each={tabs}>{(x) => <button role="tab" aria-selected={ambTab() === x.id} onClick={() => setAmbTab(x.id)}><x.icon aria-hidden="true" /><span class="seg-label">{t(x.key)}</span></button>}</For>
      </div>
      <div class="amb-body">
        <Show when={ambTab() === "effects"}><Effects /></Show>
        <Show when={ambTab() === "sounds"}><Sounds /></Show>
        <Show when={ambTab() === "music"}><Music_ /></Show>
      </div>
    </div>
  );
}

const [ambOpen, setAmbOpen] = createSignal(false);
export { ambOpen, setAmbOpen };

/** Popover above the footer button. */
export function AmbiencePopover() {
  let el!: HTMLDivElement;
  const onDoc = (e: MouseEvent) => {
    if (!ambOpen()) return;
    const target = e.target as HTMLElement;
    if (el.contains(target) || target.closest(".amb-toggle, .menu, .modal-scrim")) return;
    setAmbOpen(false);
  };
  const onKey = (e: KeyboardEvent) => {
    if (!ambOpen()) return;
    if (e.key === "Escape") { setAmbOpen(false); return; }
    // With the music tab open, the keys work even before the panel has focus
    // (but never while typing in a note).
    const target = e.target as HTMLElement;
    if (ambTab() === "music" && (target === document.body || (el.contains(target) && !target.closest(".mus")))) musicKeys(e);
  };
  onMount(() => { document.addEventListener("mousedown", onDoc); document.addEventListener("keydown", onKey); });
  onCleanup(() => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); });
  return (
    <Show when={ambOpen()}>
      <div ref={el} class="amb-popover glass" role="dialog" aria-label={t("footer-ambient")}>
        <header class="amb-head">
          <h3>{t("footer-ambient")}</h3>
          <button class="icon-btn sm" title={t("action-close")} aria-label={t("action-close")} onClick={() => setAmbOpen(false)}><X /></button>
        </header>
        <AmbienceControls />
      </div>
    </Show>
  );
}

/** Embedded player for links; stays mounted so music keeps playing. */
export function MusicDock() {
  const [small, setSmall] = createSignal(false);
  return (
    <Show when={currentEmbed()} keyed>
      {(item) => (
        <div class="music-dock glass" classList={{ small: small(), [`k-${item.kind}`]: true }} role="region" aria-label={t("music-player")}>
          <div class="music-dock-head">
            <Music aria-hidden="true" />
            <span dir="auto">{item.name}</span>
            <button class="icon-btn sm" title={small() ? t("music-expand") : t("music-minimize")} aria-label={small() ? t("music-expand") : t("music-minimize")} onClick={() => setSmall(!small())}>{small() ? <Plus /> : <Minus />}</button>
            <button class="icon-btn sm" title={t("music-stop")} aria-label={t("music-stop")} onClick={stopMusic}><X /></button>
          </div>
          <iframe
            class="music-dock-frame"
            src={item.ref}
            title={item.name}
            allow="autoplay; encrypted-media; clipboard-write; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            loading="eager"
          />
        </div>
      )}
    </Show>
  );
}
