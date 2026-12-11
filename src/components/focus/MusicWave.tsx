import { createEffect, onCleanup, onMount } from "solid-js";
import { currentItem, isPlaying, musicAnalyser, musicLoading } from "../../state/music";
import { ambient } from "../../state/focus";
import { settings } from "../../state/settings";

export function MusicWave(props: { large?: boolean }) {
  let canvas!: HTMLCanvasElement;
  onMount(() => {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const samples = new Uint8Array(2048);
    let frame = 0;
    let lastDraw = 0;

    const draw = (analyser: AnalyserNode | null) => {
      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);
      const length = Math.min(analyser?.fftSize ?? 0, samples.length);
      if (analyser) analyser.getByteTimeDomainData(samples);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const points = props.large ? 160 : 24;
      const layers = props.large ? [0.42, 0.68, 1] : [1];
      for (const [layer, scale] of layers.entries()) {
        ctx.globalAlpha = analyser ? scale : 0.32;
        ctx.lineWidth = (props.large ? 2.2 : 1.4) * Math.min(devicePixelRatio || 1, 2);
        ctx.beginPath();
        for (let i = 0; i <= points; i++) {
          const f = i / points;
          const sample = length ? (samples[Math.floor(f * (length - 1) * 0.75 + layer * length * 0.1)] - 128) / 128 : 0;
          const envelope = props.large ? Math.sin(Math.PI * f) : 1;
          const x = 1 + f * (width - 2);
          const y = height * (0.5 + (layer - (layers.length - 1) / 2) * 0.08) + sample * height * 0.33 * scale * envelope;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    };

    const resize = () => {
      const ratio = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.max(2, Math.round(canvas.clientWidth * ratio));
      canvas.height = Math.max(2, Math.round(canvas.clientHeight * ratio));
      ctx.strokeStyle = getComputedStyle(canvas).color;
      draw(null);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    onCleanup(() => observer.disconnect());

    createEffect(() => {
      const item = currentItem();
      const builtInOrFile = item ? item.kind === "file" : ambient.state.musicTrack !== "none";
      const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
      const animate = builtInOrFile && isPlaying() && !musicLoading() && !settings.accessibility.reduceMotion &&
        !settings.accessibility.screenReaderMode && !settings.appearance.lowPowerMode;
      const tick = (now: number) => {
        if (now - lastDraw >= (props.large ? 30 : 55)) {
          lastDraw = now;
          const analyser = musicAnalyser();
          if (!analyser) { draw(null); return; }
          draw(analyser);
        }
        frame = requestAnimationFrame(tick);
      };
      const sync = () => {
        cancelAnimationFrame(frame);
        resize();
        if (animate && !motion.matches) frame = requestAnimationFrame(tick);
      };
      motion.addEventListener("change", sync);
      sync();
      onCleanup(() => {
        motion.removeEventListener("change", sync);
        cancelAnimationFrame(frame);
      });
    });
  });
  return <canvas ref={canvas} class={props.large ? "music-wave music-wave-large" : "music-wave"} aria-hidden="true" />;
}
