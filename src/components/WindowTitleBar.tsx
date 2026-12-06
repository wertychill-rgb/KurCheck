import { useState } from 'react';
import { Maximize2, Minimize2, Sparkles } from 'lucide-react';
import { APP_LOGO_PATH } from '../utils/appearance';
import { PWAInstallButton } from './PWAInstallButton';

interface WindowTitleBarProps {
  isMaximized: boolean;
  onToggleMaximize: () => void;
  isAiOpen: boolean;
  onToggleAi: () => void;
}

export function WindowTitleBar({
  isMaximized,
  onToggleMaximize,
  isAiOpen,
  onToggleAi,
}: WindowTitleBarProps) {
  const [logoFailed, setLogoFailed] = useState(false);

  return (
    <header className="relative flex items-center justify-between gap-4 px-4 sm:px-6 py-3 border-b border-white/20 bg-gradient-to-r from-[#09090D]/95 via-[#070709]/95 to-[#0D0908]/95 backdrop-blur-md select-none">
      {/* Subtle top specular rim line */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
        aria-hidden="true"
      />

      {/* Brand Wordmark + Pituh Mascot Crest */}
      <div className="flex items-center gap-3 min-w-0">
        {!logoFailed && (
          <img
            src={APP_LOGO_PATH}
            alt="Pituh — KurCheck mascot"
            referrerPolicy="no-referrer"
            onError={() => setLogoFailed(true)}
            className="w-8 h-8 rounded-xl object-cover border border-white/80 bg-white shadow-[0_0_16px_rgba(255,107,0,0.28)] shrink-0"
          />
        )}
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            KurCheck
          </span>
          <span className="hidden sm:inline-block text-xs font-medium text-[var(--kur-accent)] border-l border-white/20 pl-2.5 whitespace-nowrap shrink-0">
            Trust Only Them
          </span>
        </div>
      </div>

      {/* Workspace Utilities & Primary AI Action */}
      <div className="flex items-center gap-2.5 shrink-0">

        <button
          type="button"
          onClick={onToggleMaximize}
          aria-label={isMaximized ? 'Exit fullscreen view' : 'Expand workspace width'}
          title={isMaximized ? 'Restore frame' : 'Expand view'}
          className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-white/25 bg-[#0D0D12] text-neutral-300 hover:text-white hover:border-white/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isMaximized ? (
            <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>

        <PWAInstallButton />

        <button
          type="button"
          onClick={onToggleAi}
          aria-expanded={isAiOpen}
          className={`flex items-center gap-2 px-4 py-1.5 text-xs font-semibold rounded-lg border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
            isAiOpen
              ? 'bg-[var(--kur-accent)] text-black border-white shadow-[0_0_20px_rgba(255,107,0,0.35)]'
              : 'bg-[#0D0D11] text-white border-white/75 hover:bg-[var(--kur-accent)] hover:text-black hover:border-white'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isAiOpen ? 'Close AI Analyst' : 'AI Analyst'}</span>
        </button>
      </div>
    </header>
  );
}
