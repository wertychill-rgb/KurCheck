import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, Laptop, Share, Smartphone, Terminal, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (isInstalled) {
    return null;
  }

  const handleTriggerInstall = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuideModal(true);
  };

  const handleCopyCommand = (key: string, cmd: string) => {
    try {
      navigator.clipboard?.writeText(cmd);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const modalNode =
    showGuideModal && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm select-text"
            role="dialog"
            aria-modal="true"
            aria-labelledby="kurcheck-get-app-title"
          >
          <div className="w-full max-w-xl bg-[#070709] border border-white/80 rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.9)] overflow-hidden text-white">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/25 bg-[#0D0D11]">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--kur-accent)]">
                  Standalone Desktop &amp; Mobile App
                </div>
                <h2 id="kurcheck-get-app-title" className="font-display text-lg font-bold text-white">
                  Make KurCheck an Actual App
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Close app install guide"
                className="p-1.5 rounded-lg border border-white/30 text-neutral-300 hover:text-white hover:border-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-neutral-300 max-h-[75vh] overflow-y-auto">
              <div className="p-3.5 rounded-xl bg-[#0D0D11] border border-white/25 space-y-2">
                <div className="font-semibold text-white flex items-center gap-2">
                  <Laptop className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
                  <span>Option 1: Instant App Install (Zero Extra Code — PWA Ready)</span>
                </div>
                {isIOS ? (
                  <p className="leading-relaxed">
                    On iPhone/iPad Safari, tap{' '}
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 text-white font-semibold">
                      <Share className="w-3 h-3" aria-hidden="true" /> Share
                    </span>{' '}
                    and select <strong>Add to Home Screen</strong>. KurCheck launches full-screen
                    like a native iOS app.
                  </p>
                ) : (
                  <p className="leading-relaxed">
                    KurCheck is already a Progressive Web App with a web manifest &amp; service
                    worker. Open KurCheck in its own tab (outside an embedded preview frame) in
                    Chrome, Edge, or Brave and click the <strong>Install KurCheck</strong> icon in
                    the address bar (or <strong>Install App</strong> above) to run it in its own
                    standalone Windows/Mac/Android app window.
                  </p>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-[#0D0D11] border border-white/25 space-y-2">
                <div className="font-semibold text-white flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
                  <span>Option 2: Package as Desktop Installer (.exe / .dmg / .AppImage)</span>
                </div>
                <p className="leading-relaxed text-neutral-400">
                  Because KurCheck uses an Express lookup backend (<code>server.ts</code>), wrap it
                  with <strong>Electron</strong> or deploy the server to Cloud Run / Railway / VPS
                  and wrap the URL with <strong>Tauri</strong>:
                </p>
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-black border border-white/20 font-mono text-[11px] text-neutral-200">
                  <code className="truncate">npm run build &amp;&amp; npm start</code>
                  <button
                    type="button"
                    onClick={() => handleCopyCommand('build', 'npm run build && npm start')}
                    aria-label="Copy production build command"
                    className="p-1 rounded hover:bg-white/10 text-neutral-300 hover:text-white cursor-pointer shrink-0"
                  >
                    {copiedKey === 'build' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0D0D11] border border-white/25 space-y-2">
                <div className="font-semibold text-white flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
                  <span>Option 3: Native Android APK / iOS App (Capacitor)</span>
                </div>
                <p className="leading-relaxed text-neutral-400">
                  Host the KurCheck server online so <code>/api/lookup</code> works from phones,
                  then wrap the Vite bundle with Capacitor:
                </p>
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-black border border-white/20 font-mono text-[11px] text-neutral-200">
                  <code className="truncate">npx cap init KurCheck com.kurcheck.app &amp;&amp; npx cap add android</code>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyCommand('cap', 'npx cap init KurCheck com.kurcheck.app && npx cap add android')
                    }
                    aria-label="Copy Capacitor mobile command"
                    className="p-1 rounded hover:bg-white/10 text-neutral-300 hover:text-white cursor-pointer shrink-0"
                  >
                    {copiedKey === 'cap' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-white/20 bg-[#0D0D11] flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-white text-black hover:bg-[var(--kur-accent)] transition-colors cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        type="button"
        onClick={handleTriggerInstall}
        aria-label={isInstallable ? 'Install KurCheck App' : 'Get KurCheck App'}
        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/50 bg-[#0D0D11] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        <span className="hidden md:inline">{isInstallable ? 'Install App' : 'Get App'}</span>
      </button>
      {modalNode}
    </>
  );
}
