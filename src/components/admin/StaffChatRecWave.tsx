import { useEffect, useRef, useState } from "react";

const BAR = 3; const GAP = 3; const SAMPLE_MS = 70;

/** Live microphone level bars shown while a voice message is being recorded. */
export function StaffChatRecWave({ source, paused }: { source: () => MediaStream | null; paused: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused); pausedRef.current = paused;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = canvas.current; const mic = source();
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!el || !mic || !Ctx) { setFailed(true); return; }
    let audio: AudioContext; let node: MediaStreamAudioSourceNode; let analyser: AnalyserNode;
    try {
      audio = new Ctx(); node = audio.createMediaStreamSource(mic); analyser = audio.createAnalyser();
      analyser.fftSize = 512; node.connect(analyser); void audio.resume().catch(() => {});
    } catch { setFailed(true); return; }
    const samples = new Uint8Array(analyser.fftSize); const levels: number[] = [];
    let frame = 0; let last = 0; let peak = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      analyser.getByteTimeDomainData(samples);
      let sum = 0; for (const value of samples) { const centred = (value - 128) / 128; sum += centred * centred; }
      peak = Math.max(peak, Math.sqrt(sum / samples.length));
      if (now - last < SAMPLE_MS) return;
      last = now;
      if (!pausedRef.current) levels.push(Math.min(1, peak * 4));
      peak = 0;
      const ratio = window.devicePixelRatio || 1; const width = el.clientWidth; const height = el.clientHeight;
      if (el.width !== Math.round(width * ratio) || el.height !== Math.round(height * ratio)) { el.width = Math.round(width * ratio); el.height = Math.round(height * ratio); }
      const ctx = el.getContext("2d"); if (!ctx) return;
      const slots = Math.max(1, Math.floor(width / (BAR + GAP)));
      if (levels.length > slots) levels.splice(0, levels.length - slots);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = getComputedStyle(el).color;
      for (let slot = 0; slot < slots; slot++) {
        // Newest level sits at the right edge, beside the timer; older ones move left.
        const level = levels[levels.length - 1 - slot];
        const x = width - (slot + 1) * (BAR + GAP) + GAP / 2;
        const tall = level === undefined ? 2 : Math.max(3, level * height);
        ctx.globalAlpha = level === undefined ? 0.45 : 1;
        ctx.beginPath(); ctx.roundRect(x, (height - tall) / 2, BAR, tall, BAR / 2); ctx.fill();
      }
    };
    frame = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(frame); node.disconnect(); void audio.close().catch(() => {}); };
    // The stream is fixed for the lifetime of one recording bar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (failed) return <span className={`staff-chat-rec-wave flex-1 ${paused ? "is-paused" : ""}`} aria-hidden="true" />;
  return <canvas ref={canvas} dir="ltr" className={`staff-chat-rec-level min-w-0 flex-1 ${paused ? "is-paused" : ""}`} aria-hidden="true" />;
}
