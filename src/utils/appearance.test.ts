import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_APPEARANCE,
  getAccentPreset,
  getBackdropPreset,
  sanitizeAppearanceSettings,
  validateWallpaperUrl,
} from './appearance';

test('validateWallpaperUrl accepts https, http, and image data URLs while rejecting unsafe schemes', () => {
  const httpsCheck = validateWallpaperUrl(' https://example.com/wallpaper.jpg ');
  assert.equal(httpsCheck.valid, true);
  assert.equal(httpsCheck.url, 'https://example.com/wallpaper.jpg');

  const dataCheck = validateWallpaperUrl('data:image/png;base64,iVBORw0KGgo=');
  assert.equal(dataCheck.valid, true);

  const jsCheck = validateWallpaperUrl('javascript:alert(1)');
  assert.equal(jsCheck.valid, false);

  const emptyCheck = validateWallpaperUrl('   ');
  assert.equal(emptyCheck.valid, false);
});

test('sanitizeAppearanceSettings clamps ranges and falls back cleanly on invalid values', () => {
  const sanitized = sanitizeAppearanceSettings({
    backdropId: 'unknown-preset',
    customWallpaperUrl: 'javascript:bad()',
    wallpaperDim: 140,
    wallpaperBlur: -5,
    motionEnabled: false,
    accentId: 'emerald',
    windowSurface: 'glass',
    outlineWeight: 'bold',
  });

  assert.equal(sanitized.backdropId, DEFAULT_APPEARANCE.backdropId);
  assert.equal(sanitized.customWallpaperUrl, '');
  assert.equal(sanitized.wallpaperDim, 80);
  assert.equal(sanitized.wallpaperBlur, 0);
  assert.equal(sanitized.motionEnabled, false);
  assert.equal(sanitized.accentId, 'emerald');
  assert.equal(sanitized.windowSurface, 'glass');
  assert.equal(sanitized.outlineWeight, 'bold');
});

test('sanitizeAppearanceSettings falls back from custom-image when URL is missing', () => {
  const sanitized = sanitizeAppearanceSettings({
    backdropId: 'custom-image',
    customWallpaperUrl: '',
  });
  assert.equal(sanitized.backdropId, DEFAULT_APPEARANCE.backdropId);
});

test('preset lookups return valid fallback metadata', () => {
  assert.equal(getBackdropPreset('ember-grid').pattern, 'grid');
  assert.equal(getBackdropPreset('custom-image').id, 'orange-aura');
  assert.equal(getAccentPreset('orange').hex, '#FF6B00');
  assert.equal(getAccentPreset('sky').hex, '#38BDF8');
});
