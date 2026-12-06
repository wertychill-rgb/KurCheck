import { useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';

interface SplitsPromoBannerProps {
  variant?: 'wide' | 'compact';
}

const PROMO_CODE = 'SUGAR228';
const PROMO_URL = 'https://splits.gg/?code=SUGAR228';

export function SplitsPromoBanner({ variant = 'wide' }: SplitsPromoBannerProps) {
  const [copied, setCopied] = useState(false);

  const handleCopyCode = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(PROMO_CODE).catch(() => {});
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  if (variant === 'compact') {
    return (
      <div
        aria-label="SPLITS.GG free $0.50 promo code SUGAR228"
        className="relative overflow-hidden rounded-xl border border-[#F5C563]/65 bg-gradient-to-br from-[#1b1f27] via-[#12151c] to-[#0b0d12] p-3 space-y-2.5 shadow-lg"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-6 -top-6 w-20 h-20 rotate-12 rounded-xl bg-gradient-to-br from-[#F5C563]/15 to-transparent"
        />
        <div className="flex items-center justify-between gap-2">
          <a
            href={PROMO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-baseline font-display text-sm font-black tracking-tight hover:brightness-110 transition-all"
          >
            <span className="text-white">SPLITS</span>
            <span className="text-[#F5C563]">.GG</span>
          </a>
          <span className="text-[11px] font-extrabold text-[#4ADE80] tracking-tight">
            FREE $0.50
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopyCode}
            aria-label="Copy promo code SUGAR228"
            className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-dashed border-[#F5C563]/80 bg-[#25231c]/90 text-[#F5C563] font-mono-tabular text-xs font-extrabold tracking-wider hover:bg-[#332e22] transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" aria-hidden="true" />
                <span className="text-[#4ADE80]">COPIED</span>
              </>
            ) : (
              <>
                <span>{PROMO_CODE}</span>
                <Copy className="w-3 h-3 opacity-80 shrink-0" aria-hidden="true" />
              </>
            )}
          </button>

          <a
            href={PROMO_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open SPLITS.GG"
            className="p-1.5 rounded-lg border border-white/25 bg-[#0D0D11] text-neutral-200 hover:border-[#F5C563] hover:text-[#F5C563] transition-colors shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    );
  }

  return (
    <div
      aria-label="SPLITS.GG free $0.50 promo code SUGAR228"
      className="relative overflow-hidden rounded-2xl border border-[#F5C563]/75 bg-gradient-to-r from-[#181b22] via-[#1f232c] to-[#171a21] px-5 py-4 shadow-[0_14px_38px_rgba(0,0,0,0.55)]"
    >
      {/* Subtle geometric diamond accents matching reference banner */}
      <svg
        aria-hidden="true"
        viewBox="0 0 600 120"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 w-full h-full opacity-20"
      >
        <polygon points="45,10 110,45 75,110 10,75" fill="#F5C563" fillOpacity="0.12" />
        <polygon points="270,5 340,40 305,115 235,80" fill="#4ADE80" fillOpacity="0.14" />
        <polygon points="495,12 565,38 545,108 475,82" fill="#F5C563" fillOpacity="0.15" />
      </svg>

      <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Left: SPLITS.GG logo + FREE $0.50 strip */}
        <div className="space-y-2">
          <a
            href={PROMO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 group"
          >
            <span className="font-display text-2xl sm:text-3xl font-black tracking-tight leading-none">
              <span className="text-white">SPLITS</span>
              <span className="text-[#F5C563]">.GG</span>
            </span>
            <ExternalLink
              className="w-4 h-4 text-neutral-400 group-hover:text-[#F5C563] transition-colors"
              aria-hidden="true"
            />
          </a>

          <div className="inline-flex items-center px-3.5 py-1 rounded-lg bg-gradient-to-r from-[#1c3322] via-[#1a2b1f] to-transparent border border-[#4ADE80]/30">
            <span className="font-display text-base sm:text-lg font-black tracking-wide text-[#4ADE80]">
              FREE $0.50
            </span>
          </div>
        </div>

        {/* Right: Stylized accents + dashed gold SUGAR228 code CTA */}
        <div className="flex items-center gap-3 self-start sm:self-center">
          <svg
            aria-hidden="true"
            viewBox="0 0 88 52"
            className="hidden md:block w-20 h-12 shrink-0 opacity-90"
          >
            {/* Playing cards + Rust terminal screen motif */}
            <rect
              x="6"
              y="8"
              width="24"
              height="34"
              rx="3"
              transform="rotate(-12 18 25)"
              fill="#f3f4f6"
              stroke="#1f2937"
              strokeWidth="1.5"
            />
            <text x="12" y="24" fontSize="11" fontWeight="800" fill="#dc2626">
              6
            </text>
            <rect
              x="22"
              y="10"
              width="24"
              height="34"
              rx="3"
              transform="rotate(8 34 27)"
              fill="#e5e7eb"
              stroke="#1f2937"
              strokeWidth="1.5"
            />
            <rect
              x="44"
              y="6"
              width="38"
              height="38"
              rx="6"
              fill="#111827"
              stroke="#4b5563"
              strokeWidth="2"
            />
            <rect x="49" y="11" width="28" height="24" rx="3" fill="#062814" />
            <line x1="55" y1="20" x2="71" y2="20" stroke="#4ADE80" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="58" y1="26" x2="68" y2="26" stroke="#4ADE80" strokeWidth="2" strokeLinecap="round" />
          </svg>

          <button
            type="button"
            onClick={handleCopyCode}
            aria-label="Copy SPLITS.GG code SUGAR228"
            className="inline-flex items-center gap-2.5 px-5 py-2.5 rounded-xl border-2 border-dashed border-[#F5C563] bg-[#2a271f]/90 hover:bg-[#363125] text-[#F5C563] font-display text-lg sm:text-xl font-black tracking-wider transition-all cursor-pointer shadow-inner"
          >
            {copied ? (
              <>
                <Check className="w-5 h-5 text-[#4ADE80]" aria-hidden="true" />
                <span className="text-[#4ADE80]">COPIED!</span>
              </>
            ) : (
              <>
                <span>{PROMO_CODE}</span>
                <Copy className="w-4 h-4 opacity-80" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
