import { useEffect, useRef, useState } from 'react';
import { APP_LOGO_PATH } from '../utils/appearance';

interface BootSplashOverlayProps {
  visible: boolean;
  onFinish: () => void;
}

const DURATION_MS = 1250;

export function BootSplashOverlay({ visible, onFinish }: BootSplashOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const outerRingRef = useRef<HTMLDivElement | null>(null);
  const innerRingRef = useRef<HTMLDivElement | null>(null);
  const mascotRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const [percent, setPercent] = useState(0);
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setFadingOut(false);
    setPercent(0);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setPercent(100);
      const t = window.setTimeout(() => onFinish(), 120);
      return () => window.clearTimeout(t);
    }

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d') ?? null;

    let rafId = 0;
    const start = performance.now();
    let lastPct = -1;

    const frame = (now: number) => {
      const elapsed = now - start;
      const rawT = Math.min(1, elapsed / DURATION_MS);
      // Cubic ease-out for silky 200Hz deceleration
      const eased = 1 - Math.pow(1 - rawT, 3);
      const nextPct = Math.round(eased * 100);

      if (nextPct !== lastPct) {
        lastPct = nextPct;
        setPercent(nextPct);
      }

      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${Math.max(0.02, eased)})`;
      }
      if (outerRingRef.current) {
        outerRingRef.current.style.transform = `rotate(${elapsed * 0.24}deg) scale(${0.96 + eased * 0.04})`;
      }
      if (innerRingRef.current) {
        innerRingRef.current.style.transform = `rotate(${-elapsed * 0.36}deg)`;
      }
      if (mascotRef.current) {
        const floatY = Math.sin(elapsed * 0.009) * 4;
        mascotRef.current.style.transform = `translate3d(0, ${floatY}px, 0) scale(${0.92 + eased * 0.08})`;
      }

      if (canvas && ctx) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = canvas.clientWidth || 560;
        const h = canvas.clientHeight || 220;
        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const accent =
          getComputedStyle(document.documentElement).getPropertyValue('--kur-accent').trim() ||
          '#FF6B00';

        // Two counter-phase smooth harmonic waves driven at full display refresh rate
        const centerY = h * 0.5;
        for (let layer = 0; layer < 2; layer++) {
          ctx.beginPath();
          ctx.strokeStyle = layer === 0 ? accent : 'rgba(255,255,255,0.45)';
          ctx.lineWidth = layer === 0 ? 2 : 1.2;
          ctx.globalAlpha = layer === 0 ? 0.85 : 0.45;
          for (let x = 0; x <= w; x += 6) {
            const norm = x / w;
            const env = Math.sin(norm * Math.PI);
            const y =
              centerY +
              Math.sin(norm * 10 + elapsed * (layer === 0 ? 0.011 : -0.008)) *
                (22 + layer * 8) *
                env;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }

      if (rawT < 1) {
        rafId = requestAnimationFrame(frame);
      } else {
        setFadingOut(true);
        window.setTimeout(() => onFinish(), 220);
      }
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [visible, onFinish]);

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="KurCheck dynamic boot sequence"
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#050507]/95 backdrop-blur-2xl transition-opacity duration-200 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Ambient radial ember halo */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(255,107,0,0.22) 0%, rgba(124,45,18,0.08) 38%, rgba(5,5,7,0.96) 76%)',
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-lg px-6 py-8 flex flex-col items-center text-center gap-6">
        <div className="relative w-full h-44 flex items-center justify-center">
          <canvas
            ref={canvasRef}
            className="absolute inset-0 w-full h-full pointer-events-none"
            aria-hidden="true"
          />

          <div className="relative w-28 h-28 flex items-center justify-center">
            <div
              ref={outerRingRef}
              className="absolute inset-0 rounded-full border-2 border-t-[var(--kur-accent)] border-r-white/60 border-b-[var(--kur-accent)]/20 border-l-transparent will-change-transform"
              aria-hidden="true"
            />
            <div
              ref={innerRingRef}
              className="absolute inset-2.5 rounded-full border border-b-[var(--kur-accent)] border-l-white/40 border-t-transparent border-r-transparent will-change-transform"
              aria-hidden="true"
            />
            <div
              ref={mascotRef}
              className="relative z-10 w-16 h-16 rounded-2xl border-2 border-white/90 bg-white p-0.5 shadow-[0_0_36px_rgba(255,107,0,0.45)] overflow-hidden will-change-transform"
            >
              <img
                src={APP_LOGO_PATH}
                alt="Pituh — KurCheck mascot"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover rounded-xl"
              />
            </div>
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-xs font-semibold tracking-[0.22em] uppercase text-[var(--kur-accent)]">
            Trust Only Them
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
            KurCheck
          </h2>
          <p className="text-xs text-neutral-400">
            Account Forensics · Live Servers · CS2 Majors · Rust Clans
          </p>
        </div>

        <div className="w-full max-w-xs space-y-2">
          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              ref={progressBarRef}
              className="h-full w-full origin-left bg-gradient-to-r from-[var(--kur-accent)] via-amber-300 to-white will-change-transform"
              style={{ transform: 'scaleX(0.02)' }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono-tabular text-neutral-400">
            <span>Initializing workspace</span>
            <span className="text-white font-semibold">{percent}%</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onFinish}
          className="px-4 py-1.5 text-xs font-semibold rounded-lg border border-white/30 bg-[#0D0D11]/90 text-neutral-200 hover:border-[var(--kur-accent)] hover:text-white transition-colors cursor-pointer"
        >
          Skip Intro
        </button>
      </div>
    </div>
  );
}
