// Library sounds for the Dark Academia theme: a quiet room tone, pages
// turning, a fireplace, rain on the window, a mechanical clock and a pen on
// paper. The fireplace and rain use the bundled recordings (see
// public/sounds/CREDITS.md); the rest are generated here, so nothing is
// downloaded. Everything stops when no sound is picked.
import type { AcademiaSound } from '../../state/types';

const RECORDED: Partial<Record<AcademiaSound, { url: string; gain: number }>> = {
  fireplace: { url: 'sounds/fireplace.ogg', gain: 1.6 },
  rain: { url: 'sounds/rain.ogg', gain: 0.7 },
};

interface Channel { stop(): void }

class AcademiaAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private channels = new Map<AcademiaSound, Channel>();
  private noise: AudioBuffer | null = null;

  /** Play exactly these sounds at `volume` (0 to 1); an empty list stops everything. */
  set(list: AcademiaSound[], volume: number): void {
    const want = new Set(volume > 0 ? list : []);
    for (const [id, ch] of this.channels) if (!want.has(id)) { ch.stop(); this.channels.delete(id); }
    if (!want.size) {
      if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
      return;
    }
    const ctx = this.context();
    if (!ctx || !this.master) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
      // Browsers keep audio asleep until the first click after start-up.
      document.addEventListener('pointerdown', () => { if (this.channels.size) void ctx.resume(); }, { once: true });
    }
    this.master.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)) * 0.9, ctx.currentTime, 0.1);
    for (const id of want) if (!this.channels.has(id)) this.channels.set(id, this.start(ctx, id));
  }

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

  /** Two seconds of white noise, shared by every generated sound. */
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
    out.connect(this.master!);
    out.gain.setTargetAtTime(1, ctx.currentTime, 0.4);
    const timers: number[] = [];
    const nodes: AudioScheduledSourceNode[] = [];
    const stop = () => {
      timers.forEach((x) => clearTimeout(x));
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
      setTimeout(() => { nodes.forEach((n) => { try { n.stop(); } catch { /* already stopped */ } }); out.disconnect(); }, 800);
    };
    /** Call `fn` again and again, `min` to `max` ms apart. */
    const every = (min: number, max: number, fn: () => void) => {
      const go = () => { fn(); timers.push(window.setTimeout(go, min + Math.random() * (max - min))); };
      timers.push(window.setTimeout(go, min * 0.3));
    };
    /** A short filtered noise burst: the building block of pages, ticks and pen strokes. */
    const burst = (at: number, len: number, type: BiquadFilterType, freq: number, q: number, peak: number, sweepTo?: number) => {
      const src = ctx.createBufferSource();
      src.buffer = this.white(ctx);
      const f = ctx.createBiquadFilter();
      f.type = type; f.frequency.setValueAtTime(freq, at); f.Q.value = q;
      if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, at + len);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(peak, at + Math.min(0.02, len / 4));
      g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      src.connect(f); f.connect(g); g.connect(out);
      src.start(at, Math.random() * 1.5, len + 0.05);
    };

    const rec = RECORDED[id];
    if (rec) {
      const g = ctx.createGain();
      g.gain.value = rec.gain;
      g.connect(out);
      let alive = true;
      void fetch(rec.url).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).then((buf) => {
        if (!alive) return;
        const src = ctx.createBufferSource();
        src.buffer = buf; src.loop = true; src.connect(g); src.start();
        nodes.push(src);
      }).catch(() => { /* no file: stay silent */ });
      return { stop: () => { alive = false; stop(); } };
    }

    if (id === 'library') {
      // Room tone: a low, warm hush with a little air on top.
      const src = ctx.createBufferSource();
      const len = ctx.sampleRate * 4;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3; }
      src.buffer = buf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
      const g = ctx.createGain(); g.gain.value = 0.22;
      src.connect(f); f.connect(g); g.connect(out); src.start();
      nodes.push(src);
      // Now and then a chair creaks or a book is set down far away.
      every(9000, 22000, () => burst(ctx.currentTime, 0.18, 'lowpass', 220, 1, 0.08));
    } else if (id === 'pages') {
      every(5000, 14000, () => {
        const t = ctx.currentTime;
        burst(t, 0.42, 'bandpass', 1800, 0.8, 0.22, 5200);
        burst(t + 0.3, 0.16, 'highpass', 3000, 0.7, 0.08);
      });
    } else if (id === 'clock') {
      let tock = false;
      every(1000, 1000, () => {
        burst(ctx.currentTime, 0.035, 'bandpass', tock ? 2400 : 3100, 6, 0.3);
        tock = !tock;
      });
    } else if (id === 'quill') {
      every(2500, 7000, () => {
        let t = ctx.currentTime;
        const strokes = 4 + Math.floor(Math.random() * 7);
        for (let i = 0; i < strokes; i++) {
          const len = 0.07 + Math.random() * 0.16;
          burst(t, len, 'bandpass', 4200 + Math.random() * 1800, 1.4, 0.07 + Math.random() * 0.05);
          t += len + 0.03 + Math.random() * 0.09;
        }
      });
    }
    return { stop };
  }
}

export const academiaAudio = new AcademiaAudio();
