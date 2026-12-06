import orangeAuraImg from '../assets/images/theme_orange_aura_1796434210221.jpg';
import emberGridImg from '../assets/images/theme_ember_grid_1796434210670.jpg';
import crimsonFlareImg from '../assets/images/theme_crimson_flare_1796434211490.jpg';
import solarGoldImg from '../assets/images/theme_solar_gold_1796434211900.jpg';
import midnightDotsImg from '../assets/images/theme_midnight_dots_1796434211593.jpg';
import arcticSlateImg from '../assets/images/theme_arctic_slate_1796434211924.jpg';
import type { BackdropPresetId } from './appearance';

export const THEME_STOCK_IMAGES: Record<
  Exclude<BackdropPresetId, 'custom-image'>,
  string
> = {
  'orange-aura': orangeAuraImg,
  'ember-grid': emberGridImg,
  'crimson-flare': crimsonFlareImg,
  'gold-horizon': solarGoldImg,
  'midnight-dots': midnightDotsImg,
  'arctic-slate': arcticSlateImg,
};

export function resolvePresetStockImage(id: BackdropPresetId): string | null {
  if (id === 'custom-image') return null;
  return THEME_STOCK_IMAGES[id] ?? THEME_STOCK_IMAGES['orange-aura'];
}
