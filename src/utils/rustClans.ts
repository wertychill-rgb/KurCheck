import type {
  ClanScreenshotItem,
  ClanVideoItem,
  RustClanWikiEntry,
} from '../types/rustClans';

export const CLAN_LIMITS = {
  NAME_MIN: 2,
  NAME_MAX: 64,
  TAG_MIN: 1,
  TAG_MAX: 12,
  REGION_MIN: 2,
  REGION_MAX: 24,
  ROSTER_MIN: 1,
  ROSTER_MAX: 32,
  PLAYSTYLE_MIN: 2,
  PLAYSTYLE_MAX: 40,
  SUMMARY_MIN: 12,
  SUMMARY_MAX: 2000,
  EDIT_SUMMARY_MIN: 8,
  EDIT_SUMMARY_MAX: 1500,
  URL_MAX: 240,
  MEDIA_URL_MAX: 500,
  CAPTION_MAX: 120,
  SERVERS_MAX: 6,
  MEMBERS_MAX: 12,
  SCREENSHOTS_MAX: 8,
  VIDEOS_MAX: 8,
} as const;

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  const suffix = Math.random().toString(36).slice(2, 8);
  const base = cleaned || 'clan';
  return `${base}-${suffix}`.slice(0, 120);
}

export function normalizeHttpsUrl(raw: string, maxLen: number = CLAN_LIMITS.MEDIA_URL_MAX): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const hasAnyScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  if (hasAnyScheme && !/^https:\/\//i.test(trimmed)) {
    return '';
  }
  const withScheme = /^https:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:' || !parsed.hostname.includes('.')) return '';
    const serialized = parsed.toString();
    if (serialized.length > maxLen) return '';
    return serialized;
  } catch {
    return '';
  }
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0] || '';
      return /^[a-zA-Z0-9_-]{6,16}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,16}$/.test(v)) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
        return /^[a-zA-Z0-9_-]{6,16}$/.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function getVideoPlatformLabel(rawUrl: string): string {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
    if (host.includes('youtube.com') || host === 'youtu.be') return 'YouTube';
    if (host.includes('twitch.tv')) return 'Twitch';
    if (host.includes('streamable.com')) return 'Streamable';
    if (host.includes('medal.tv')) return 'Medal.tv';
    if (host.includes('tiktok.com')) return 'TikTok';
    return host;
  } catch {
    return 'Video Link';
  }
}

export function sanitizeStringList(rawList: string[], maxItems: number, itemMaxLen = 64): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawList) {
    const clean = item.trim().slice(0, itemMaxLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function parseServerListText(rawText: string, maxItems: number = CLAN_LIMITS.SERVERS_MAX): string[] {
  return sanitizeStringList(rawText.split(/[,;\n]/), maxItems, 64);
}

export function toggleServerInList(
  currentText: string,
  serverName: string,
  maxItems: number = CLAN_LIMITS.SERVERS_MAX,
): string {
  const cleanTarget = serverName.trim().slice(0, 64);
  if (!cleanTarget) return currentText;
  const list = parseServerListText(currentText, maxItems + 4);
  const targetKey = cleanTarget.toLowerCase();
  const exists = list.some((s) => s.toLowerCase() === targetKey);
  if (exists) {
    return list.filter((s) => s.toLowerCase() !== targetKey).join(', ');
  }
  const next = [...list, cleanTarget].slice(0, maxItems);
  return next.join(', ');
}

export function extractResearchLinks(rawText: string, extraUrls: string[] = [], maxLinks = 10): string[] {
  const candidates = [
    ...rawText.split(/[\s,\n;]+/),
    ...extraUrls,
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of candidates) {
    const clean = normalizeHttpsUrl(raw, 400);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= maxLinks) break;
  }
  return out;
}

export function sanitizeScreenshots(items: ClanScreenshotItem[]): ClanScreenshotItem[] {
  const seen = new Set<string>();
  const out: ClanScreenshotItem[] = [];
  for (const item of items) {
    const url = normalizeHttpsUrl(item.url, CLAN_LIMITS.MEDIA_URL_MAX);
    if (!url || url.length < 8) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    out.push({
      url,
      caption: (item.caption || '').trim().slice(0, CLAN_LIMITS.CAPTION_MAX),
    });
    if (out.length >= CLAN_LIMITS.SCREENSHOTS_MAX) break;
  }
  return out;
}

export function sanitizeVideos(items: ClanVideoItem[]): ClanVideoItem[] {
  const seen = new Set<string>();
  const out: ClanVideoItem[] = [];
  for (const item of items) {
    const url = normalizeHttpsUrl(item.url, CLAN_LIMITS.MEDIA_URL_MAX);
    if (!url || url.length < 8) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    out.push({
      url,
      title: (item.title || '').trim().slice(0, CLAN_LIMITS.CAPTION_MAX),
      mediaType: item.mediaType === 'edit' ? 'edit' : 'video',
    });
    if (out.length >= CLAN_LIMITS.VIDEOS_MAX) break;
  }
  return out;
}

export interface SanitizedClanDraft {
  name: string;
  tag: string;
  region: string;
  rosterSize: string;
  primaryServers: string[];
  playstyle: string;
  summary: string;
  notableMembers: string[];
  screenshots: ClanScreenshotItem[];
  videos: ClanVideoItem[];
  discordUrl: string;
  websiteUrl: string;
}

export function validateAndSanitizeClanDraft(draft: {
  name: string;
  tag: string;
  region: string;
  rosterSize: string;
  serversText: string;
  playstyle: string;
  summary: string;
  membersText: string;
  screenshots: ClanScreenshotItem[];
  videos: ClanVideoItem[];
  discordUrl: string;
  websiteUrl: string;
}): { ok: true; data: SanitizedClanDraft } | { ok: false; error: string } {
  const name = draft.name.trim().slice(0, CLAN_LIMITS.NAME_MAX);
  if (name.length < CLAN_LIMITS.NAME_MIN) {
    return { ok: false, error: `Clan name must be at least ${CLAN_LIMITS.NAME_MIN} characters.` };
  }

  const tag = draft.tag.trim().replace(/^\[+|\]+$/g, '').slice(0, CLAN_LIMITS.TAG_MAX);
  if (tag.length < CLAN_LIMITS.TAG_MIN) {
    return { ok: false, error: 'Enter a clan tag (1–12 characters).' };
  }

  const region = draft.region.trim().slice(0, CLAN_LIMITS.REGION_MAX);
  if (region.length < CLAN_LIMITS.REGION_MIN) {
    return { ok: false, error: 'Region must be at least 2 characters.' };
  }

  const rosterSize = draft.rosterSize.trim().slice(0, CLAN_LIMITS.ROSTER_MAX);
  if (rosterSize.length < CLAN_LIMITS.ROSTER_MIN) {
    return { ok: false, error: 'Specify typical clan roster size.' };
  }

  const playstyle = draft.playstyle.trim().slice(0, CLAN_LIMITS.PLAYSTYLE_MAX);
  if (playstyle.length < CLAN_LIMITS.PLAYSTYLE_MIN) {
    return { ok: false, error: 'Specify clan playstyle or focus.' };
  }

  const summary = draft.summary.trim().slice(0, CLAN_LIMITS.SUMMARY_MAX);
  if (summary.length < CLAN_LIMITS.SUMMARY_MIN) {
    return { ok: false, error: `General info / lore must be at least ${CLAN_LIMITS.SUMMARY_MIN} characters.` };
  }

  const discordTrimmed = draft.discordUrl.trim();
  const discordUrl = discordTrimmed ? normalizeHttpsUrl(discordTrimmed, CLAN_LIMITS.URL_MAX) : '';
  if (discordTrimmed && !discordUrl) {
    return { ok: false, error: 'Discord link must be a valid https:// URL.' };
  }

  const websiteTrimmed = draft.websiteUrl.trim();
  const websiteUrl = websiteTrimmed ? normalizeHttpsUrl(websiteTrimmed, CLAN_LIMITS.URL_MAX) : '';
  if (websiteTrimmed && !websiteUrl) {
    return { ok: false, error: 'Website / wiki link must be a valid https:// URL.' };
  }

  const primaryServers = sanitizeStringList(
    draft.serversText.split(/[,;\n]/),
    CLAN_LIMITS.SERVERS_MAX,
  );
  const notableMembers = sanitizeStringList(
    draft.membersText.split(/[,;\n]/),
    CLAN_LIMITS.MEMBERS_MAX,
  );

  return {
    ok: true,
    data: {
      name,
      tag,
      region,
      rosterSize,
      primaryServers,
      playstyle,
      summary,
      notableMembers,
      screenshots: sanitizeScreenshots(draft.screenshots),
      videos: sanitizeVideos(draft.videos),
      discordUrl,
      websiteUrl,
    },
  };
}

export function filterRustClans<T extends Pick<RustClanWikiEntry, 'name' | 'tag' | 'region' | 'playstyle' | 'primaryServers' | 'summary'>>(
  clans: T[],
  query: string,
  regionFilter: string,
): T[] {
  const q = query.trim().toLowerCase();
  const r = regionFilter.trim().toLowerCase();
  return clans.filter((clan) => {
    if (r && r !== 'all' && !clan.region.toLowerCase().includes(r)) {
      return false;
    }
    if (!q) return true;
    const hay = `${clan.name} ${clan.tag} ${clan.region} ${clan.playstyle} ${clan.primaryServers.join(' ')} ${clan.summary}`.toLowerCase();
    return hay.includes(q);
  });
}

// Rust Wiki Explosive Raid Cost Specifications
export type RaidExplosiveMethod = 'rockets' | 'c4' | 'satchels' | 'explosive556';

export interface RaidTargetSpec {
  id: string;
  label: string;
  hp: number;
  costs: Record<RaidExplosiveMethod, number>;
}

export const RUST_RAID_TARGETS: RaidTargetSpec[] = [
  {
    id: 'stone_wall',
    label: 'Stone Wall / Foundation',
    hp: 500,
    costs: { rockets: 4, c4: 2, satchels: 10, explosive556: 185 },
  },
  {
    id: 'metal_wall',
    label: 'Sheet Metal Wall',
    hp: 1000,
    costs: { rockets: 8, c4: 4, satchels: 23, explosive556: 400 },
  },
  {
    id: 'armored_wall',
    label: 'Armored (HQM) Wall',
    hp: 2000,
    costs: { rockets: 15, c4: 8, satchels: 46, explosive556: 799 },
  },
  {
    id: 'garage_door',
    label: 'Garage Door',
    hp: 600,
    costs: { rockets: 3, c4: 2, satchels: 9, explosive556: 150 },
  },
  {
    id: 'metal_door',
    label: 'Sheet Metal Door',
    hp: 250,
    costs: { rockets: 2, c4: 1, satchels: 4, explosive556: 63 },
  },
  {
    id: 'armored_door',
    label: 'Armored Door',
    hp: 1000,
    costs: { rockets: 5, c4: 3, satchels: 15, explosive556: 250 },
  },
  {
    id: 'high_stone_wall',
    label: 'High External Stone Wall',
    hp: 500,
    costs: { rockets: 4, c4: 2, satchels: 10, explosive556: 185 },
  },
  {
    id: 'auto_turret',
    label: 'Auto Turret (100 HP)',
    hp: 100,
    costs: { rockets: 1, c4: 1, satchels: 2, explosive556: 112 },
  },
];

// Rust Wiki per-explosive Sulfur, Charcoal, Gunpowder & Low Grade Fuel crafting totals
export const EXPLOSIVE_CRAFT_COSTS: Record<
  RaidExplosiveMethod,
  { label: string; sulfur: number; charcoal: number; gunpowder: number; lowGrade: number }
> = {
  rockets: { label: 'Rockets', sulfur: 1400, charcoal: 1950, gunpowder: 650, lowGrade: 30 },
  c4: { label: 'Timed Explosive (C4)', sulfur: 2200, charcoal: 3000, gunpowder: 1000, lowGrade: 60 },
  satchels: { label: 'Satchel Charges', sulfur: 480, charcoal: 720, gunpowder: 240, lowGrade: 0 },
  explosive556: { label: 'Explosive 5.56 Rounds', sulfur: 25, charcoal: 30, gunpowder: 10, lowGrade: 0 },
};

export interface RaidTotals {
  explosiveCount: number;
  sulfur: number;
  charcoal: number;
  gunpowder: number;
  lowGrade: number;
  sulfurNodes: number; // 300 Sulfur per Sulfur Ore node
}

export function computeRaidCosts(
  quantities: Record<string, number>,
  method: RaidExplosiveMethod,
): RaidTotals {
  let explosiveCount = 0;
  for (const spec of RUST_RAID_TARGETS) {
    const qty = Math.max(0, Math.min(999, Math.trunc(quantities[spec.id] || 0)));
    if (qty > 0) {
      explosiveCount += qty * spec.costs[method];
    }
  }
  const unit = EXPLOSIVE_CRAFT_COSTS[method];
  const sulfur = explosiveCount * unit.sulfur;
  return {
    explosiveCount,
    sulfur,
    charcoal: explosiveCount * unit.charcoal,
    gunpowder: explosiveCount * unit.gunpowder,
    lowGrade: explosiveCount * unit.lowGrade,
    sulfurNodes: Math.ceil(sulfur / 300),
  };
}
