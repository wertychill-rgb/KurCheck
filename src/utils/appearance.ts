export type BackdropPresetId =
  | 'orange-aura'
  | 'ember-grid'
  | 'crimson-flare'
  | 'gold-horizon'
  | 'midnight-dots'
  | 'arctic-slate'
  | 'custom-image';

export type AccentPresetId = 'orange' | 'crimson' | 'gold' | 'emerald' | 'sky' | 'white';

export type WindowSurfaceMode = 'solid' | 'glass';

export type OutlineWeight = 'subtle' | 'crisp' | 'bold';

export interface AppearanceSettings {
  backdropId: BackdropPresetId;
  customWallpaperUrl: string;
  wallpaperDim: number;
  wallpaperBlur: number;
  motionEnabled: boolean;
  accentId: AccentPresetId;
  windowSurface: WindowSurfaceMode;
  outlineWeight: OutlineWeight;
}

export interface BackdropPresetMeta {
  id: Exclude<BackdropPresetId, 'custom-image'>;
  label: string;
  baseBg: string;
  orbA: string;
  orbB: string;
  sweep: string;
  pattern: 'none' | 'grid' | 'dots' | 'scan';
  previewGradient: string;
}

export interface AccentPresetMeta {
  id: AccentPresetId;
  label: string;
  hex: string;
  hoverHex: string;
}

export const APP_LOGO_PATH =
  '/assets/aistudio/Screenshot_2026-11-12_at_19-33-21_chicken_2d_-_______Google_504c707e.png';

export const APPEARANCE_STORAGE_KEY = 'kurcheck_appearance_v1';

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  backdropId: 'orange-aura',
  customWallpaperUrl: '',
  wallpaperDim: 25,
  wallpaperBlur: 0,
  motionEnabled: true,
  accentId: 'orange',
  windowSurface: 'solid',
  outlineWeight: 'crisp',
};

export const BACKDROP_PRESETS: BackdropPresetMeta[] = [
  {
    id: 'orange-aura',
    label: 'Orange Aura',
    baseBg: 'radial-gradient(circle at 18% 20%, #FF6B00 0%, #EA580C 38%, #7C2D12 72%, #1C0A02 100%)',
    orbA: 'radial-gradient(circle, rgba(255,140,36,0.72) 0%, rgba(255,95,0,0.32) 45%, transparent 72%)',
    orbB: 'radial-gradient(circle, rgba(251,146,60,0.62) 0%, rgba(234,88,12,0.28) 45%, transparent 72%)',
    sweep: 'radial-gradient(ellipse at center, rgba(255,130,30,0.42) 0%, rgba(255,107,0,0.18) 50%, transparent 75%)',
    pattern: 'none',
    previewGradient: 'linear-gradient(135deg, #FF6B00 0%, #EA580C 52%, #1C0A02 100%)',
  },
  {
    id: 'ember-grid',
    label: 'Ember Grid',
    baseBg: 'radial-gradient(circle at 24% 22%, #C2410C 0%, #7C2D12 42%, #170904 82%, #090402 100%)',
    orbA: 'radial-gradient(circle, rgba(255,107,0,0.62) 0%, rgba(234,88,12,0.25) 48%, transparent 74%)',
    orbB: 'radial-gradient(circle, rgba(251,191,36,0.36) 0%, rgba(194,65,12,0.2) 45%, transparent 72%)',
    sweep: 'radial-gradient(ellipse at center, rgba(255,122,26,0.34) 0%, transparent 72%)',
    pattern: 'grid',
    previewGradient: 'linear-gradient(135deg, #FF6B00 0%, #7C2D12 50%, #090402 100%)',
  },
  {
    id: 'crimson-flare',
    label: 'Crimson Flare',
    baseBg: 'radial-gradient(circle at 20% 18%, #DC2626 0%, #991B1B 38%, #450A0A 74%, #140305 100%)',
    orbA: 'radial-gradient(circle, rgba(248,113,113,0.58) 0%, rgba(220,38,38,0.28) 45%, transparent 72%)',
    orbB: 'radial-gradient(circle, rgba(251,146,60,0.46) 0%, rgba(185,28,28,0.25) 45%, transparent 72%)',
    sweep: 'radial-gradient(ellipse at center, rgba(244,63,94,0.38) 0%, transparent 75%)',
    pattern: 'none',
    previewGradient: 'linear-gradient(135deg, #EF4444 0%, #991B1B 55%, #140305 100%)',
  },
  {
    id: 'gold-horizon',
    label: 'Solar Gold',
    baseBg: 'radial-gradient(circle at 22% 16%, #F59E0B 0%, #B45309 40%, #451A03 76%, #140902 100%)',
    orbA: 'radial-gradient(circle, rgba(251,191,36,0.68) 0%, rgba(217,119,6,0.28) 45%, transparent 72%)',
    orbB: 'radial-gradient(circle, rgba(255,107,0,0.48) 0%, rgba(180,83,9,0.25) 45%, transparent 72%)',
    sweep: 'radial-gradient(ellipse at center, rgba(252,211,77,0.34) 0%, transparent 74%)',
    pattern: 'scan',
    previewGradient: 'linear-gradient(135deg, #FBBF24 0%, #B45309 55%, #140902 100%)',
  },
  {
    id: 'midnight-dots',
    label: 'Midnight Dots',
    baseBg: 'radial-gradient(circle at 50% 25%, #27272A 0%, #141418 48%, #060608 100%)',
    orbA: 'radial-gradient(circle, rgba(255,255,255,0.16) 0%, rgba(161,161,170,0.06) 45%, transparent 72%)',
    orbB: 'radial-gradient(circle, rgba(255,107,0,0.22) 0%, rgba(255,107,0,0.06) 45%, transparent 72%)',
    sweep: 'radial-gradient(ellipse at center, rgba(255,255,255,0.12) 0%, transparent 74%)',
    pattern: 'dots',
    previewGradient: 'linear-gradient(135deg, #3F3F46 0%, #18181B 55%, #060608 100%)',
  },
  {
    id: 'arctic-slate',
    label: 'Arctic Slate',
    baseBg: 'radial-gradient(circle at 20% 20%, #0284C7 0%, #0F172A 54%, #020617 100%)',
    orbA: 'radial-gradient(circle, rgba(56,189,248,0.52) 0%, rgba(14,165,233,0.22) 45%, transparent 72%)',
    orbB: 'radial-gradient(circle, rgba(34,211,238,0.38) 0%, rgba(2,132,199,0.18) 45%, transparent 72%)',
    sweep: 'radial-gradient(ellipse at center, rgba(56,189,248,0.28) 0%, transparent 75%)',
    pattern: 'grid',
    previewGradient: 'linear-gradient(135deg, #38BDF8 0%, #0F172A 60%, #020617 100%)',
  },
];

export const ACCENT_PRESETS: AccentPresetMeta[] = [
  { id: 'orange', label: 'Orange', hex: '#FF6B00', hoverHex: '#FF7F24' },
  { id: 'gold', label: 'Solar Gold', hex: '#FBBF24', hoverHex: '#FCD34D' },
  { id: 'crimson', label: 'Rose Red', hex: '#FB7185', hoverHex: '#FDA4AF' },
  { id: 'emerald', label: 'Emerald', hex: '#34D399', hoverHex: '#6EE7B7' },
  { id: 'sky', label: 'Sky Blue', hex: '#38BDF8', hoverHex: '#7DD3FC' },
  { id: 'white', label: 'Pure White', hex: '#FFFFFF', hoverHex: '#E5E7EB' },
];

const VALID_BACKDROP_IDS = new Set<BackdropPresetId>([
  'orange-aura',
  'ember-grid',
  'crimson-flare',
  'gold-horizon',
  'midnight-dots',
  'arctic-slate',
  'custom-image',
]);

const VALID_ACCENT_IDS = new Set<AccentPresetId>([
  'orange',
  'crimson',
  'gold',
  'emerald',
  'sky',
  'white',
]);

export function validateWallpaperUrl(rawUrl: string): { valid: boolean; url: string; error?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, url: '', error: 'Enter an image URL or upload an image file.' };
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(trimmed)) {
    return { valid: true, url: trimmed };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return { valid: true, url: parsed.toString() };
    }
    return { valid: false, url: '', error: 'Only http://, https://, or uploaded image files are supported.' };
  } catch {
    return { valid: false, url: '', error: 'Please enter a valid http(s) image URL.' };
  }
}

export function sanitizeAppearanceSettings(raw: unknown): AppearanceSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_APPEARANCE };
  }
  const obj = raw as Record<string, unknown>;

  let backdropId: BackdropPresetId =
    typeof obj.backdropId === 'string' && VALID_BACKDROP_IDS.has(obj.backdropId as BackdropPresetId)
      ? (obj.backdropId as BackdropPresetId)
      : DEFAULT_APPEARANCE.backdropId;

  const urlCheck =
    typeof obj.customWallpaperUrl === 'string' && obj.customWallpaperUrl.trim()
      ? validateWallpaperUrl(obj.customWallpaperUrl)
      : { valid: false, url: '' };
  const customWallpaperUrl = urlCheck.valid ? urlCheck.url : '';

  if (backdropId === 'custom-image' && !customWallpaperUrl) {
    backdropId = DEFAULT_APPEARANCE.backdropId;
  }

  const rawDim = typeof obj.wallpaperDim === 'number' && Number.isFinite(obj.wallpaperDim)
    ? obj.wallpaperDim
    : DEFAULT_APPEARANCE.wallpaperDim;
  const wallpaperDim = Math.max(0, Math.min(80, Math.round(rawDim)));

  const rawBlur = typeof obj.wallpaperBlur === 'number' && Number.isFinite(obj.wallpaperBlur)
    ? obj.wallpaperBlur
    : DEFAULT_APPEARANCE.wallpaperBlur;
  const wallpaperBlur = Math.max(0, Math.min(16, Math.round(rawBlur)));

  const motionEnabled =
    typeof obj.motionEnabled === 'boolean' ? obj.motionEnabled : DEFAULT_APPEARANCE.motionEnabled;

  const accentId: AccentPresetId =
    typeof obj.accentId === 'string' && VALID_ACCENT_IDS.has(obj.accentId as AccentPresetId)
      ? (obj.accentId as AccentPresetId)
      : DEFAULT_APPEARANCE.accentId;

  const windowSurface: WindowSurfaceMode =
    obj.windowSurface === 'glass' ? 'glass' : 'solid';

  const outlineWeight: OutlineWeight =
    obj.outlineWeight === 'subtle' || obj.outlineWeight === 'bold'
      ? obj.outlineWeight
      : 'crisp';

  return {
    backdropId,
    customWallpaperUrl,
    wallpaperDim,
    wallpaperBlur,
    motionEnabled,
    accentId,
    windowSurface,
    outlineWeight,
  };
}

export function getBackdropPreset(id: BackdropPresetId): BackdropPresetMeta {
  return BACKDROP_PRESETS.find((p) => p.id === id) ?? BACKDROP_PRESETS[0];
}

export function getAccentPreset(id: AccentPresetId): AccentPresetMeta {
  return ACCENT_PRESETS.find((p) => p.id === id) ?? ACCENT_PRESETS[0];
}
