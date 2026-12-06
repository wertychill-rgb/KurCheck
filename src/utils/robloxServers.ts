import { normalizeMixedScriptText } from './rustServers.ts';
import type {
  RobloxCategory,
  RobloxCategoryLabel,
  RobloxExperienceSummary,
  RobloxPublicServerInstance,
  RobloxServerSort,
  RobloxShardHeatPoint,
} from '../types/roblox.ts';

export function toProxiedRbxImageUrl(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  const clean = rawUrl.trim();
  if (!/^https:\/\//i.test(clean)) return clean;
  try {
    const host = new URL(clean).hostname.toLowerCase();
    if (host === 'rbxcdn.com' || host.endsWith('.rbxcdn.com')) {
      return `/api/image-proxy?url=${encodeURIComponent(clean)}`;
    }
  } catch {
    return clean;
  }
  return clean;
}

export function buildRobloxGameUrl(placeId: number, name?: string): string {
  const slug = (name || 'Experience')
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60) || 'Experience';
  return `https://www.roblox.com/games/${placeId}/${slug}`;
}

export function buildRobloxLaunchUrl(placeId: number, instanceId?: string): string {
  if (instanceId) {
    return `roblox://experiences/start?placeId=${placeId}&gameInstanceId=${encodeURIComponent(instanceId)}`;
  }
  return `roblox://experiences/start?placeId=${placeId}`;
}

export function computeApprovalPct(upVotes: number, downVotes: number): number | undefined {
  const total = upVotes + downVotes;
  if (total <= 0) return undefined;
  return Math.round((upVotes / total) * 100);
}

export function formatCompactRobloxCount(num: number): string {
  if (!Number.isFinite(num) || num <= 0) return '0';
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return num.toLocaleString();
}

export function mapSortIdToCategoryLabel(sortId?: string): RobloxCategoryLabel {
  if (sortId === 'top-playing-now' || sortId === 'top-revisited') return 'Top Playing';
  if (sortId === 'top-trending') return 'Trending';
  if (sortId === 'up-and-coming') return 'Rising';
  return 'Experience';
}

export interface RawExploreGame {
  universeId?: number;
  rootPlaceId?: number;
  name?: string;
  playerCount?: number;
  totalUpVotes?: number;
  totalDownVotes?: number;
  ageRecommendationDisplayName?: string;
  genreL1?: string;
  isSponsored?: boolean;
}

export function parseExploreGamesToSummaries(
  rawGames: RawExploreGame[],
  sortId?: string,
): RobloxExperienceSummary[] {
  const category = mapSortIdToCategoryLabel(sortId);
  const out: RobloxExperienceSummary[] = [];

  for (const g of rawGames) {
    if (!g.universeId || !g.rootPlaceId || !g.name) continue;
    const upVotes = Math.max(0, Number(g.totalUpVotes ?? 0));
    const downVotes = Math.max(0, Number(g.totalDownVotes ?? 0));
    const playing = Math.max(0, Number(g.playerCount ?? 0));

    out.push({
      id: String(g.universeId),
      universeId: g.universeId,
      rootPlaceId: g.rootPlaceId,
      name: g.name.trim(),
      category,
      genre: (g.genreL1 || 'Adventure').trim(),
      creatorName: 'Roblox Creator',
      playing,
      maxPlayers: 0,
      visits: 0,
      upVotes,
      downVotes,
      approvalPct: computeApprovalPct(upVotes, downVotes),
      ageRating: g.ageRecommendationDisplayName?.replace(/^Maturity:\s*/i, '').trim(),
      gameUrl: buildRobloxGameUrl(g.rootPlaceId, g.name),
      launchUrl: buildRobloxLaunchUrl(g.rootPlaceId),
    });
  }

  return out;
}

const CATEGORY_PRIORITY: Record<RobloxCategoryLabel, number> = {
  'Top Playing': 3,
  Trending: 2,
  Rising: 1,
  Experience: 0,
};

export function mergeUniqueRobloxExperiences(
  existing: RobloxExperienceSummary[],
  incoming: RobloxExperienceSummary[],
  query = '',
): RobloxExperienceSummary[] {
  const byUniverse = new Map<number, RobloxExperienceSummary>();

  for (const exp of existing) {
    byUniverse.set(exp.universeId, exp);
  }

  for (const exp of incoming) {
    const prev = byUniverse.get(exp.universeId);
    if (!prev) {
      byUniverse.set(exp.universeId, exp);
      continue;
    }

    const bestCategory =
      CATEGORY_PRIORITY[exp.category] >= CATEGORY_PRIORITY[prev.category]
        ? exp.category
        : prev.category;

    byUniverse.set(exp.universeId, {
      ...prev,
      ...exp,
      category: bestCategory,
      genre: exp.genre && exp.genre !== 'Adventure' ? exp.genre : prev.genre || exp.genre,
      creatorName:
        exp.creatorName && exp.creatorName !== 'Roblox Creator'
          ? exp.creatorName
          : prev.creatorName,
      playing: Math.max(prev.playing, exp.playing),
      maxPlayers: Math.max(prev.maxPlayers, exp.maxPlayers),
      visits: Math.max(prev.visits, exp.visits),
      upVotes: Math.max(prev.upVotes, exp.upVotes),
      downVotes: Math.max(prev.downVotes, exp.downVotes),
      approvalPct: exp.approvalPct ?? prev.approvalPct,
      iconUrl: exp.iconUrl || prev.iconUrl,
      shardsPreview: exp.shardsPreview?.length ? exp.shardsPreview : prev.shardsPreview,
      avgPingMs: exp.avgPingMs ?? prev.avgPingMs,
      avgFps: exp.avgFps ?? prev.avgFps,
    });
  }

  const all = [...byUniverse.values()];
  const qNorm = normalizeMixedScriptText(query.trim());
  if (!qNorm) {
    return all.sort((a, b) => b.playing - a.playing);
  }

  const tokens = qNorm.split(/\s+/).filter(Boolean);
  return all.sort((a, b) => {
    const aName = normalizeMixedScriptText(`${a.name} ${a.creatorName} ${a.genre}`);
    const bName = normalizeMixedScriptText(`${b.name} ${b.creatorName} ${b.genre}`);
    const aPhrase = aName.includes(qNorm) ? 2 : tokens.every((t) => aName.includes(t)) ? 1 : 0;
    const bPhrase = bName.includes(qNorm) ? 2 : tokens.every((t) => bName.includes(t)) ? 1 : 0;
    if (aPhrase !== bPhrase) return bPhrase - aPhrase;
    return b.playing - a.playing;
  });
}

export function filterAndSortRobloxExperiences(
  experiences: RobloxExperienceSummary[],
  category: RobloxCategory,
  query: string,
): RobloxExperienceSummary[] {
  const qNorm = normalizeMixedScriptText(query.trim());
  const tokens = qNorm.split(/\s+/).filter(Boolean);

  const filtered = experiences.filter((exp) => {
    if (category === 'top-playing' && exp.category !== 'Top Playing') return false;
    if (category === 'trending' && exp.category !== 'Trending') return false;
    if (category === 'rising' && exp.category !== 'Rising') return false;
    if (tokens.length === 0) return true;

    const haystack = normalizeMixedScriptText(
      [
        exp.name,
        exp.creatorName,
        exp.genre,
        String(exp.rootPlaceId),
        String(exp.universeId),
        exp.category,
      ].join(' '),
    );
    return tokens.every((tok) => haystack.includes(tok));
  });

  return mergeUniqueRobloxExperiences([], filtered, query);
}

export function toShardHeatPoints(
  instances: Array<{ id: string; playing: number; maxPlayers: number; ping?: number; fps?: number }>,
  limit = 24,
): RobloxShardHeatPoint[] {
  return instances.slice(0, limit).map((inst, idx) => ({
    index: idx,
    shardId: inst.id,
    players: Math.max(0, inst.playing),
    maxPlayers: Math.max(1, inst.maxPlayers),
    ping: inst.ping !== undefined ? Math.round(inst.ping) : undefined,
    fps: inst.fps !== undefined ? Math.round(inst.fps * 10) / 10 : undefined,
  }));
}

export function computeServerInstancesStats(
  instances: RobloxPublicServerInstance[],
): {
  sampleCount: number;
  avgFillPct: number;
  avgPingMs: number;
  avgFps: number;
  openShards: number;
} {
  if (instances.length === 0) {
    return {
      sampleCount: 0,
      avgFillPct: 0,
      avgPingMs: 0,
      avgFps: 0,
      openShards: 0,
    };
  }

  let fillSum = 0;
  let pingSum = 0;
  let pingCount = 0;
  let fpsSum = 0;
  let fpsCount = 0;
  let openShards = 0;

  for (const inst of instances) {
    const cap = Math.max(1, inst.maxPlayers);
    fillSum += Math.min(100, (inst.playing / cap) * 100);
    if (inst.playing < inst.maxPlayers) openShards++;
    if (typeof inst.ping === 'number' && Number.isFinite(inst.ping) && inst.ping > 0) {
      pingSum += inst.ping;
      pingCount++;
    }
    if (typeof inst.fps === 'number' && Number.isFinite(inst.fps) && inst.fps > 0) {
      fpsSum += inst.fps;
      fpsCount++;
    }
  }

  return {
    sampleCount: instances.length,
    avgFillPct: Math.round(fillSum / instances.length),
    avgPingMs: pingCount > 0 ? Math.round(pingSum / pingCount) : 0,
    avgFps: fpsCount > 0 ? Math.round((fpsSum / fpsCount) * 10) / 10 : 0,
    openShards,
  };
}

export function filterAndSortRobloxServerInstances(
  instances: RobloxPublicServerInstance[],
  query: string,
  sort: RobloxServerSort,
): RobloxPublicServerInstance[] {
  const q = query.trim().toLowerCase();
  const filtered = q
    ? instances.filter((inst) => {
        if (q === 'open') return inst.playing < inst.maxPlayers;
        if (q === 'full') return inst.playing >= inst.maxPlayers;
        const text = `${inst.id} ${inst.playing}/${inst.maxPlayers} ${inst.ping ?? ''}ms ${Math.round(inst.fps ?? 0)}fps`.toLowerCase();
        return text.includes(q);
      })
    : [...instances];

  return filtered.sort((a, b) => {
    if (sort === 'ping') {
      return (a.ping ?? 9999) - (b.ping ?? 9999);
    }
    if (sort === 'fps') {
      return (b.fps ?? 0) - (a.fps ?? 0);
    }
    if (sort === 'open-slots') {
      const aOpen = Math.max(0, a.maxPlayers - a.playing);
      const bOpen = Math.max(0, b.maxPlayers - b.playing);
      if (aOpen !== bOpen) return bOpen - aOpen;
      return b.playing - a.playing;
    }
    return b.playing - a.playing;
  });
}
