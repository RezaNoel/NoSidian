// Local soundscapes. Keep the pen's procedural strokes separate from the loops.
import type { AcademiaSound } from '../../state/types';

// Load only the selected tracks. Inline each MP3 in its own lazy module so
// the webview can decode it offline without a separate media request.
const tracks = import.meta.glob<string>('../../assets/academia/sounds/*.mp3', {
  query: '?inline', import: 'default',
});

async function loadTrack(id: AcademiaSound, ctx: AudioContext, signal: AbortSignal) {
  const url = await tracks[`../../assets/academia/sounds/${id}.mp3`]();
  signal.throwIfAborted();
  const encoded = atob(url.slice(url.indexOf(',') + 1));
  const bytes = new Uint8Array(encoded.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = encoded.charCodeAt(i);
  return ctx.decodeAudioData(bytes.buffer);
}

interface Channel {
  stop(): void;
  level: GainNode;
}

class AcademiaAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private channels = new Map<AcademiaSound, Channel>();
  private noise: AudioBuffer | null = null;

  /** Play exactly these sounds at `volume` (0 to 1); an empty list stops everything. */
  set(list: AcademiaSound[], volume: number, levels: Partial<Record<AcademiaSound, number>> = {}): void {
    const want = new Set(volume > 0 ? list : []);
    for (const [id, ch] of this.channels) if (!want.has(id)) { ch.stop(); this.channels.delete(id); }
    if (!want.size) {
      if (typeof document !== 'undefined') document.removeEventListener('pointerdown', this.unlock);
      if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
      return;
    }
    const ctx = this.context();
    if (!ctx || !this.master) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
      // Browsers keep audio asleep until the first click after start-up.
      document.addEventListener('pointerdown', this.unlock, { once: true });
    }
    this.master.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)) * 0.9, ctx.currentTime, 0.1);
    for (const id of want) {
      const channel = this.channels.get(id) ?? this.start(ctx, id);
      this.channels.set(id, channel);
      const value = Math.min(100, Math.max(0, levels[id] ?? 75));
      channel.level.gain.setTargetAtTime(value / 100, ctx.currentTime, 0.08);
    }
  }

  private unlock = () => {
    if (this.channels.size) void this.ctx?.resume();
  };

  private context(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;
    const C = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    this.ctx = new C();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(this.ctx.destination);
    return this.ctx;
  }

  /** Reusable noise buffer for the pen nib. */
  private white(ctx: AudioContext): AudioBuffer {
    if (this.noise) return this.noise;
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return (this.noise = buf);
  }

  private start(ctx: AudioContext, id: AcademiaSound): Channel {
    const out = ctx.createGain();
    out.gain.value = 0;
    const level = ctx.createGain();
    out.connect(level);
    level.connect(this.master!);
    out.gain.setTargetAtTime(1, ctx.currentTime, 0.4);
    let stopped = false;
    let timer: number | undefined;
    let loop: AudioBufferSourceNode | undefined;
    const controller = new AbortController();
    const stop = () => {
      stopped = true;
      controller.abort();
      clearTimeout(timer);
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      window.setTimeout(() => {
        loop?.stop();
        out.disconnect();
        level.disconnect();
      }, 420);
    };

    if (id !== 'quill') {
      void loadTrack(id, ctx, controller.signal)
        .then(buffer => {
          if (stopped) return;
          loop = ctx.createBufferSource();
          loop.buffer = buffer;
          loop.loop = true;
          loop.connect(out);
          loop.start();
        })
        .catch(error => {
          if (stopped) return;
          this.channels.delete(id);
          stop();
          console.warn('Cannot load Academia sound', id, error);
        });
      return { stop, level };
    }

    // The pen makes short strokes with a pause between words.
    const burst = (at: number, len: number, freq: number, peak: number) => {
      const src = ctx.createBufferSource();
      src.buffer = this.white(ctx);
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(freq, at);
      f.Q.value = 1.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(peak, at + Math.min(0.02, len / 4));
      g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      src.connect(f); f.connect(g); g.connect(out);
      src.start(at, Math.random() * 1.5, len + 0.05);
    };

    const write = () => {
      let t = ctx.currentTime;
      const strokes = 4 + Math.floor(Math.random() * 7);
      for (let i = 0; i < strokes; i++) {
        const len = 0.07 + Math.random() * 0.16;
        burst(t, len, 4200 + Math.random() * 1800, 0.07 + Math.random() * 0.05);
        t += len + 0.03 + Math.random() * 0.09;
      }
      timer = window.setTimeout(write, 2500 + Math.random() * 4500);
    };
    write();
    return { stop, level };
  }
}

export const academiaAudio = new AcademiaAudio();
