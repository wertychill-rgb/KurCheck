import { useEffect, useRef, useState } from 'react';
import { Check, ImagePlus, RotateCcw, Sparkles, Upload, X } from 'lucide-react';
import {
  ACCENT_PRESETS,
  BACKDROP_PRESETS,
  DEFAULT_APPEARANCE,
  validateWallpaperUrl,
  type AppearanceSettings,
  type OutlineWeight,
  type WindowSurfaceMode,
} from '../utils/appearance';
import { formatNumberCodedError } from '../utils/errorCodes';
import { THEME_STOCK_IMAGES } from '../utils/themeAssets';

interface AppearancePopoverProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppearanceSettings;
  onChangeSettings: (next: AppearanceSettings) => void;
}

async function resizeImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        reject(new Error('Selected file could not be decoded as an image.'));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const maxWidth = 1920;
        const maxHeight = 1080;
        let { width, height } = img;

        if (width <= maxWidth && height <= maxHeight && file.size < 900_000) {
          resolve(result);
          return;
        }

        const scale = Math.min(maxWidth / width, maxHeight / height, 1);
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

export function AppearancePopover({
  isOpen,
  onClose,
  settings,
  onChangeSettings,
}: AppearancePopoverProps) {
  const [urlDraft, setUrlDraft] = useState(settings.customWallpaperUrl);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setUrlDraft(settings.customWallpaperUrl);
  }, [settings.customWallpaperUrl]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const update = (patch: Partial<AppearanceSettings>) => {
    onChangeSettings({ ...settings, ...patch });
  };

  const handleApplyUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateWallpaperUrl(urlDraft);
    if (!check.valid) {
      setUrlError('Error 400');
      return;
    }
    setUrlError(null);
    update({
      backdropId: 'custom-image',
      customWallpaperUrl: check.url,
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUrlError('Error 415');
      return;
    }

    setIsUploading(true);
    setUrlError(null);
    try {
      const dataUrl = await resizeImageFileToDataUrl(file);
      setUrlDraft('');
      update({
        backdropId: 'custom-image',
        customWallpaperUrl: dataUrl,
      });
    } catch (err) {
      setUrlError(formatNumberCodedError(err, 400));
    } finally {
      setIsUploading(false);
    }
  };

  const handleReset = () => {
    setUrlDraft('');
    setUrlError(null);
    onChangeSettings({ ...DEFAULT_APPEARANCE });
  };

  return (
    <div className="fixed inset-0 z-50 pointer-events-auto">
      {/* Click-outside dismiss scrim (kept transparent so live wallpaper changes show clearly) */}
      <div
        className="absolute inset-0 bg-black/45 md:bg-black/25"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Bottom-Left Anchored Customization Dialog */}
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Customize Background and Appearance"
        className="absolute left-3 right-3 bottom-3 md:left-6 md:right-auto md:bottom-6 w-auto md:w-[410px] max-h-[82vh] flex flex-col bg-[#070709] text-white border-[1.5px] border-white/90 rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.9)] overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-white/25 bg-[#0A0A0E] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-white">
              Background &amp; Style
            </h2>
            <p className="text-xs text-neutral-400">
              Wallpaper, dynamic aura, accent color &amp; window finish
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close customization panel"
            className="p-1.5 text-neutral-300 hover:text-white border border-white/30 hover:border-white rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Controls */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* 1. Ambient & Wallpaper Presets */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-neutral-200">
                Backdrop Presets
              </span>
              <button
                type="button"
                onClick={() => update({ motionEnabled: !settings.motionEnabled })}
                aria-pressed={settings.motionEnabled}
                className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                  settings.motionEnabled
                    ? 'bg-white text-black border-white'
                    : 'bg-[#0D0D11] text-neutral-300 border-white/35 hover:border-white'
                }`}
              >
                {settings.motionEnabled ? 'Motion On' : 'Motion Off'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {BACKDROP_PRESETS.map((preset) => {
                const isSelected = settings.backdropId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => update({ backdropId: preset.id })}
                    className={`flex items-center gap-2.5 p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#121218] border-white text-white'
                        : 'bg-[#0D0D11] border-white/25 text-neutral-300 hover:border-white/60 hover:text-white'
                    }`}
                  >
                    <span
                      className="w-8 h-8 rounded-lg border border-white/40 shrink-0 flex items-center justify-center bg-cover bg-center"
                      style={{
                        backgroundImage: `url(${THEME_STOCK_IMAGES[preset.id]}), ${preset.previewGradient}`,
                      }}
                      aria-hidden="true"
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 text-white drop-shadow" />}
                    </span>
                    <span className="text-xs font-medium truncate">{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Custom Wallpaper Upload / URL */}
          <div className="pt-4 border-t border-white/15 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-neutral-200 flex items-center gap-1.5">
                <ImagePlus className="w-3.5 h-3.5 text-[var(--kur-accent)]" aria-hidden="true" />
                <span>Custom Wallpaper</span>
              </span>
              {settings.customWallpaperUrl && (
                <button
                  type="button"
                  onClick={() =>
                    update({
                      customWallpaperUrl: '',
                      backdropId:
                        settings.backdropId === 'custom-image'
                          ? DEFAULT_APPEARANCE.backdropId
                          : settings.backdropId,
                    })
                  }
                  className="text-xs text-neutral-400 hover:text-white transition-colors cursor-pointer"
                >
                  Clear Image
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="sr-only"
                aria-label="Upload custom wallpaper image"
              />
              <button
                type="button"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-2 px-3 text-xs font-semibold bg-[#0D0D11] text-white border border-white/50 hover:border-white rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isUploading ? 'Processing Image...' : 'Upload Wallpaper File'}</span>
              </button>
            </div>

            <form onSubmit={handleApplyUrl} className="flex items-center gap-2">
              <label htmlFor="custom-wallpaper-url" className="sr-only">
                Custom wallpaper image URL
              </label>
              <input
                id="custom-wallpaper-url"
                type="text"
                value={urlDraft.startsWith('data:') ? '' : urlDraft}
                onChange={(e) => {
                  setUrlDraft(e.target.value);
                  if (urlError) setUrlError(null);
                }}
                placeholder={
                  settings.customWallpaperUrl.startsWith('data:')
                    ? 'Uploaded local image active (or paste URL)...'
                    : 'Or paste image URL (https://...)'
                }
                className="flex-1 min-w-0 px-3 py-1.5 text-xs bg-[#0D0D11] text-white placeholder:text-neutral-500 border border-white/40 rounded-lg focus:outline-none focus:border-[var(--kur-accent)]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-semibold bg-[var(--kur-accent)] text-black border border-white rounded-lg hover:brightness-110 transition-all shrink-0 cursor-pointer"
              >
                Apply
              </button>
            </form>

            {urlError && (
              <div role="alert" className="text-xs text-red-400">
                {formatNumberCodedError(urlError, 400)}
              </div>
            )}

            {/* Wallpaper Dim & Blur Sliders */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <label className="space-y-1 text-xs">
                <span className="flex items-center justify-between text-neutral-300">
                  <span>Backdrop Dim</span>
                  <span className="font-mono-tabular text-neutral-400">{settings.wallpaperDim}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={80}
                  step={5}
                  value={settings.wallpaperDim}
                  onChange={(e) => update({ wallpaperDim: Number(e.target.value) })}
                  className="w-full accent-[var(--kur-accent)] cursor-pointer"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="flex items-center justify-between text-neutral-300">
                  <span>Backdrop Blur</span>
                  <span className="font-mono-tabular text-neutral-400">{settings.wallpaperBlur}px</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={16}
                  step={1}
                  value={settings.wallpaperBlur}
                  onChange={(e) => update({ wallpaperBlur: Number(e.target.value) })}
                  className="w-full accent-[var(--kur-accent)] cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* 3. Accent Color */}
          <div className="pt-4 border-t border-white/15 space-y-2.5">
            <div className="text-xs font-semibold text-neutral-200 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[var(--kur-accent)]" aria-hidden="true" />
              <span>Highlight Accent</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {ACCENT_PRESETS.map((accent) => {
                const isSelected = settings.accentId === accent.id;
                return (
                  <button
                    key={accent.id}
                    type="button"
                    onClick={() => update({ accentId: accent.id })}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#14141A] border-white text-white'
                        : 'bg-[#0D0D11] border-white/25 text-neutral-300 hover:border-white/60 hover:text-white'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-sm border border-white/50 shrink-0"
                      style={{ backgroundColor: accent.hex }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{accent.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Window Surface & Outline */}
          <div className="pt-4 border-t border-white/15 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-neutral-200">Window Surface</div>
              <div className="flex items-center p-0.5 bg-[#0D0D11] border border-white/30 rounded-lg">
                {(
                  [
                    { id: 'solid', label: 'Solid' },
                    { id: 'glass', label: 'Glass' },
                  ] as Array<{ id: WindowSurfaceMode; label: string }>
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => update({ windowSurface: mode.id })}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      settings.windowSurface === mode.id
                        ? 'bg-white text-black'
                        : 'text-neutral-300 hover:text-white'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-neutral-200">White Outline</div>
              <div className="flex items-center p-0.5 bg-[#0D0D11] border border-white/30 rounded-lg">
                {(
                  [
                    { id: 'subtle', label: 'Subtle' },
                    { id: 'crisp', label: 'Crisp' },
                    { id: 'bold', label: 'Bold' },
                  ] as Array<{ id: OutlineWeight; label: string }>
                ).map((weight) => (
                  <button
                    key={weight.id}
                    type="button"
                    onClick={() => update({ outlineWeight: weight.id })}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      settings.outlineWeight === weight.id
                        ? 'bg-white text-black'
                        : 'text-neutral-300 hover:text-white'
                    }`}
                  >
                    {weight.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-white/25 bg-[#0A0A0E] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-300 hover:text-white border border-white/30 hover:border-white rounded-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Default</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold bg-white text-black rounded-lg hover:bg-neutral-200 transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </section>
    </div>
  );
}
