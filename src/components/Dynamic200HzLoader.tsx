import { useEffect, useRef } from 'react';
import { APP_LOGO_PATH } from '../utils/appearance';

interface Dynamic200HzLoaderProps {
  label?: string;
  compact?: boolean;
}

export function Dynamic200HzLoader({
  label = 'Synchronizing live telemetry...',
  compact = false,
}: Dynamic200HzLoaderProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let lastTs = performance.now();
    let phase = 0;

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      if (!prefersReduced) {
        phase += dt * 4.4;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth || 320;
      const height = canvas.clientHeight || (compact ? 44 : 68);
      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const accent =
        getComputedStyle(document.documentElement).getPropertyValue('--kur-accent').trim() ||
        '#FF6B00';

      const bars = compact ? 36 : 54;
      const gap = width / bars;
      const centerY = height / 2;

      for (let i = 0; i < bars; i++) {
        const norm = i / bars;
        const envelope = Math.sin(norm * Math.PI);
        const waveA = Math.sin(phase * 1.9 + i * 0.34);
        const waveB = Math.cos(phase * 1.15 - i * 0.21);
        const amp = (0.28 + 0.72 * ((waveA * 0.55 + waveB * 0.45 + 1) * 0.5)) * envelope;
        const barH = Math.max(4, amp * (height - 10));

        ctx.globalAlpha = 0.28 + amp * 0.72;
        ctx.fillStyle = i % 5 === 0 ? '#FFFFFF' : accent;
        const x = i * gap + gap * 0.2;
        const w = Math.max(2, gap * 0.54);
        ctx.beginPath();
        ctx.roundRect(x, centerY - barH / 2, w, barH, 2);
        ctx.fill();
      }

      if (ringRef.current && !prefersReduced) {
        ringRef.current.style.transform = `rotate(${(phase * 58) % 360}deg)`;
      }

      if (!prefersReduced) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, [compact]);

  return (
    <div
      role="status"
      aria-label={label}
      className={`relative overflow-hidden rounded-2xl border border-white/25 bg-[#0A0A0E]/90 ${
        compact ? 'p-4' : 'p-6 sm:p-8'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="relative w-11 h-11 shrink-0 flex items-center justify-center">
            <div
              ref={ringRef}
              className="absolute inset-0 rounded-xl border-2 border-t-[var(--kur-accent)] border-r-[var(--kur-accent)]/40 border-b-white/20 border-l-white/20 will-change-transform"
              aria-hidden="true"
            />
            <img
              src={APP_LOGO_PATH}
              alt=""
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover bg-white relative z-10"
            />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white truncate">{label}</div>
            <div className="text-xs text-neutral-400">High-rate kinetic telemetry sweep</div>
          </div>
        </div>

        <canvas
          ref={canvasRef}
          className={`w-full sm:w-64 ${compact ? 'h-11' : 'h-16'} shrink-0`}
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
