import heroBannerImg from '../assets/images/rust_clans_hero_banner_1796433171995.jpg';
import oilTeamCrestImg from '../assets/images/clan_crest_oilteam_1796433172385.jpg';
import legionCrestImg from '../assets/images/clan_crest_legion_1796433172454.jpg';
import vanguardCrestImg from '../assets/images/clan_crest_vanguard_1796433172361.jpg';

export const RUST_CLANS_HERO_BANNER = heroBannerImg;

export const CLAN_CREST_MAP: Record<string, string> = {
  oilteam: oilTeamCrestImg,
  legion: legionCrestImg,
  vanguard: vanguardCrestImg,
};

export function resolveClanCrestUrl(crestKey?: string): string | undefined {
  if (!crestKey) return undefined;
  return CLAN_CREST_MAP[crestKey];
}
