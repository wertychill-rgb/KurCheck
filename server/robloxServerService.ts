import {
  buildRobloxGameUrl,
  buildRobloxLaunchUrl,
  computeApprovalPct,
  computeServerInstancesStats,
  mergeUniqueRobloxExperiences,
  parseExploreGamesToSummaries,
  toProxiedRbxImageUrl,
  toShardHeatPoints,
  type RawExploreGame,
} from '../src/utils/robloxServers.ts';
import type {
  RobloxBadgeSummary,
  RobloxCategory,
  RobloxCommunityMember,
  RobloxExperienceDetail,
  RobloxExperienceSummary,
  RobloxPublicServerInstance,
  RobloxServerInstancesResponse,
  RobloxServerListResponse,
  RobloxShardHeatPoint,
} from '../src/types/roblox.ts';

const ROBLOX_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json',
};

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const ROBLOX_CACHE = new Map<string, CacheEntry<unknown>>();
const SHARDS_CACHE = new Map<
  number,
  CacheEntry<{
    instances: RobloxPublicServerInstance[];
    nextPageCursor: string | null;
    shards: RobloxShardHeatPoint[];
    avgPingMs?: number;
    avgFps?: number;
  }>
>();

const LIST_TTL_MS = 45_000;
const DETAIL_TTL_MS = 25_000;
const SHARDS_TTL_MS = 45_000;
const PAGE_SIZE = 36;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getCache<T>(key: string): T | undefined {
  const hit = ROBLOX_CACHE.get(key);
  if (!hit) return undefined;
  if (Date.now() > hit.expiresAt) {
    ROBLOX_CACHE.delete(key);
    return undefined;
  }
  return hit.value as T;
}

function setCache<T>(key: string, value: T, ttlMs: number): void {
  if (ROBLOX_CACHE.size >= 300) {
    const oldest = ROBLOX_CACHE.keys().next().value;
    if (oldest) ROBLOX_CACHE.delete(oldest);
  }
  ROBLOX_CACHE.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function getShardsCache(placeId: number) {
  const hit = SHARDS_CACHE.get(placeId);
  if (!hit) return undefined;
  if (Date.now() > hit.expiresAt) {
    SHARDS_CACHE.delete(placeId);
    return undefined;
  }
  return hit.value;
}

function setShardsCache(
  placeId: number,
  value: {
    instances: RobloxPublicServerInstance[];
    nextPageCursor: string | null;
    shards: RobloxShardHeatPoint[];
    avgPingMs?: number;
    avgFps?: number;
  },
): void {
  if (SHARDS_CACHE.size >= 800) {
    const oldest = SHARDS_CACHE.keys().next().value;
    if (oldest !== undefined) SHARDS_CACHE.delete(oldest);
  }
  SHARDS_CACHE.set(placeId, { value, expiresAt: Date.now() + SHARDS_TTL_MS });
}

async function fetchJson<T>(url: string, timeoutMs = 7500): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: ROBLOX_HEADERS,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function fetchJsonWithRateRetry<T>(url: string, timeoutMs = 6500): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: ROBLOX_HEADERS,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 429) {
      await sleep(450);
      const retry = await fetch(url, {
        headers: ROBLOX_HEADERS,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!retry.ok) return null;
      return (await retry.json()) as T;
    }
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

interface RawGameDetail {
  id: number;
  rootPlaceId: number;
  name: string;
  description?: string;
  creator?: {
    id?: number;
    name?: string;
    type?: 'User' | 'Group';
    hasVerifiedBadge?: boolean;
  };
  playing?: number;
  visits?: number;
  maxPlayers?: number;
  created?: string;
  updated?: string;
  favoritedCount?: number;
  genre?: string;
  genre_l1?: string;
  universeAvatarType?: string;
  createVipServersAllowed?: boolean;
}

interface RawVoteEntry {
  id: number;
  upVotes: number;
  downVotes: number;
}

interface RawIconEntry {
  targetId: number;
  state?: string;
  imageUrl?: string;
}

interface RawServerInstance {
  id: string;
  maxPlayers?: number;
  playing?: number;
  fps?: number;
  ping?: number;
}

function normalizeServerInstances(
  placeId: number,
  rows: RawServerInstance[] | undefined,
): RobloxPublicServerInstance[] {
  if (!Array.isArray(rows)) return [];
  const out: RobloxPublicServerInstance[] = [];
  for (const row of rows) {
    if (!row?.id) continue;
    out.push({
      id: row.id,
      playing: Math.max(0, Number(row.playing ?? 0)),
      maxPlayers: Math.max(1, Number(row.maxPlayers ?? 1)),
      fps: typeof row.fps === 'number' && Number.isFinite(row.fps) ? Math.round(row.fps * 10) / 10 : undefined,
      ping: typeof row.ping === 'number' && Number.isFinite(row.ping) ? Math.round(row.ping) : undefined,
      joinUrl: buildRobloxLaunchUrl(placeId, row.id),
    });
  }
  return out;
}

async function fetchExploreCatalog(refresh = false): Promise<{
  all: RobloxExperienceSummary[];
  topPlaying: RobloxExperienceSummary[];
  trending: RobloxExperienceSummary[];
  rising: RobloxExperienceSummary[];
}> {
  const cacheKey = 'rbx:explore:sorts';
  if (!refresh) {
    const cached = getCache<{
      all: RobloxExperienceSummary[];
      topPlaying: RobloxExperienceSummary[];
      trending: RobloxExperienceSummary[];
      rising: RobloxExperienceSummary[];
    }>(cacheKey);
    if (cached) return cached;
  }

  const data = await fetchJson<{
    sorts?: Array<{ sortId?: string; games?: RawExploreGame[] }>;
  }>(
    'https://apis.roblox.com/explore-api/v1/get-sorts?sessionId=kurcheck&device=computer&country=all',
    8500,
  );

  if (!data?.sorts?.length) {
    throw new Error('Unable to load live experiences from Roblox Explore API.');
  }

  const topPlayingRaw: RawExploreGame[] = [];
  const trendingRaw: RawExploreGame[] = [];
  const risingRaw: RawExploreGame[] = [];
  const extraRaw: Array<{ sortId: string; games: RawExploreGame[] }> = [];

  for (const sort of data.sorts) {
    if (!sort.sortId || !Array.isArray(sort.games) || sort.games.length === 0) continue;
    if (sort.sortId === 'top-playing-now' || sort.sortId === 'top-revisited') {
      topPlayingRaw.push(...sort.games);
    } else if (sort.sortId === 'top-trending') {
      trendingRaw.push(...sort.games);
    } else if (sort.sortId === 'up-and-coming') {
      risingRaw.push(...sort.games);
    } else {
      extraRaw.push({ sortId: sort.sortId, games: sort.games });
    }
  }

  const topPlaying = mergeUniqueRobloxExperiences(
    [],
    parseExploreGamesToSummaries(topPlayingRaw, 'top-playing-now'),
  );
  const trending = mergeUniqueRobloxExperiences(
    [],
    parseExploreGamesToSummaries(trendingRaw, 'top-trending'),
  );
  const rising = mergeUniqueRobloxExperiences(
    [],
    parseExploreGamesToSummaries(risingRaw, 'up-and-coming'),
  );

  let all = mergeUniqueRobloxExperiences(topPlaying, trending);
  all = mergeUniqueRobloxExperiences(all, rising);
  for (const extra of extraRaw) {
    all = mergeUniqueRobloxExperiences(
      all,
      parseExploreGamesToSummaries(extra.games, extra.sortId),
    );
  }

  const result = { all, topPlaying, trending, rising };
  setCache(cacheKey, result, LIST_TTL_MS);
  return result;
}

async function hydrateExperiencesMetadata(
  experiences: RobloxExperienceSummary[],
): Promise<RobloxExperienceSummary[]> {
  if (experiences.length === 0) return [];

  const universeIds = [...new Set(experiences.map((e) => e.universeId))].slice(0, 50);
  const idParam = universeIds.join(',');

  const [gamesRes, iconsRes, votesRes] = await Promise.all([
    fetchJson<{ data?: RawGameDetail[] }>(
      `https://games.roblox.com/v1/games?universeIds=${idParam}`,
      7500,
    ),
    fetchJson<{ data?: RawIconEntry[] }>(
      `https://thumbnails.roblox.com/v1/games/icons?universeIds=${idParam}&size=256x256&format=Png&isCircular=false`,
      7500,
    ),
    fetchJson<{ data?: RawVoteEntry[] }>(
      `https://games.roblox.com/v1/games/votes?universeIds=${idParam}`,
      7500,
    ),
  ]);

  const gameById = new Map<number, RawGameDetail>();
  for (const g of gamesRes?.data ?? []) {
    if (g?.id) gameById.set(g.id, g);
  }

  const iconById = new Map<number, string>();
  for (const ic of iconsRes?.data ?? []) {
    if (ic?.targetId && ic.imageUrl) {
      const proxied = toProxiedRbxImageUrl(ic.imageUrl);
      if (proxied) iconById.set(ic.targetId, proxied);
    }
  }

  const votesById = new Map<number, RawVoteEntry>();
  for (const v of votesRes?.data ?? []) {
    if (v?.id) votesById.set(v.id, v);
  }

  return experiences.map((exp) => {
    const g = gameById.get(exp.universeId);
    const votes = votesById.get(exp.universeId);
    const iconUrl = iconById.get(exp.universeId) ?? exp.iconUrl;
    const upVotes = votes ? Math.max(0, votes.upVotes) : exp.upVotes;
    const downVotes = votes ? Math.max(0, votes.downVotes) : exp.downVotes;
    const rootPlaceId = g?.rootPlaceId || exp.rootPlaceId;
    const name = g?.name?.trim() || exp.name;

    return {
      ...exp,
      name,
      rootPlaceId,
      genre: (g?.genre_l1 || g?.genre || exp.genre || 'Adventure').trim(),
      creatorName: g?.creator?.name?.trim() || exp.creatorName,
      creatorId: g?.creator?.id ?? exp.creatorId,
      creatorType: g?.creator?.type ?? exp.creatorType,
      creatorVerified: g?.creator?.hasVerifiedBadge ?? exp.creatorVerified,
      playing: g?.playing !== undefined ? Math.max(0, g.playing) : exp.playing,
      maxPlayers: g?.maxPlayers !== undefined ? Math.max(0, g.maxPlayers) : exp.maxPlayers,
      visits: g?.visits !== undefined ? Math.max(0, g.visits) : exp.visits,
      favoritedCount: g?.favoritedCount ?? exp.favoritedCount,
      upVotes,
      downVotes,
      approvalPct: computeApprovalPct(upVotes, downVotes) ?? exp.approvalPct,
      iconUrl,
      gameUrl: buildRobloxGameUrl(rootPlaceId, name),
      launchUrl: buildRobloxLaunchUrl(rootPlaceId),
    };
  });
}

async function hydrateShardPreviews(
  experiences: RobloxExperienceSummary[],
  limit = 8,
  refresh = false,
): Promise<RobloxExperienceSummary[]> {
  const targets = experiences.slice(0, limit);
  const missing: RobloxExperienceSummary[] = [];

  for (const exp of targets) {
    const cached = !refresh ? getShardsCache(exp.rootPlaceId) : undefined;
    if (cached) {
      exp.shardsPreview = cached.shards;
      exp.avgPingMs = cached.avgPingMs;
      exp.avgFps = cached.avgFps;
    } else {
      missing.push(exp);
    }
  }

  if (missing.length === 0) return experiences;

  let cursor = 0;
  const concurrency = Math.min(2, missing.length);

  async function worker() {
    while (cursor < missing.length) {
      const idx = cursor++;
      const exp = missing[idx];
      if (idx > 0) await sleep(80);
      const res = await fetchJsonWithRateRetry<{
        nextPageCursor?: string | null;
        data?: RawServerInstance[];
      }>(
        `https://games.roblox.com/v1/games/${exp.rootPlaceId}/servers/Public?sortOrder=Desc&limit=50&excludeFullGames=false`,
        5500,
      );
      if (!res?.data) continue;
      const instances = normalizeServerInstances(exp.rootPlaceId, res.data);
      const shards = toShardHeatPoints(instances, 24);
      const stats = computeServerInstancesStats(instances);
      const payload = {
        instances,
        nextPageCursor: res.nextPageCursor ?? null,
        shards,
        avgPingMs: stats.avgPingMs || undefined,
        avgFps: stats.avgFps || undefined,
      };
      setShardsCache(exp.rootPlaceId, payload);
      exp.shardsPreview = payload.shards;
      exp.avgPingMs = payload.avgPingMs;
      exp.avgFps = payload.avgFps;
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return experiences;
}

export async function fetchRobloxServerList(options: {
  category: RobloxCategory;
  query: string;
  page: number;
  refresh?: boolean;
}): Promise<RobloxServerListResponse> {
  const category = options.category;
  const query = options.query.trim();
  const page = Math.max(1, Math.trunc(options.page || 1));
  const refresh = Boolean(options.refresh);

  const cacheKey = `rbx:list:v1:${category}:${query.toLowerCase()}:${page}`;
  if (!refresh) {
    const cached = getCache<RobloxServerListResponse>(cacheKey);
    if (cached) return cached;
  }

  if (query) {
    const collected: RobloxExperienceSummary[] = [];

    // Direct numeric PlaceId / UniverseId lookup support
    if (/^\d{4,18}$/.test(query)) {
      const placeLookup = await fetchJson<{ universeId?: number }>(
        `https://apis.roblox.com/universes/v1/places/${query}/universe`,
        5000,
      );
      const candidateUniverseIds = [
        placeLookup?.universeId,
        Number.parseInt(query, 10),
      ].filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0);

      if (candidateUniverseIds.length > 0) {
        const directGames = await fetchJson<{ data?: RawGameDetail[] }>(
          `https://games.roblox.com/v1/games?universeIds=${[...new Set(candidateUniverseIds)].join(',')}`,
          6000,
        );
        for (const g of directGames?.data ?? []) {
          if (!g?.id || !g.rootPlaceId || !g.name) continue;
          collected.push({
            id: String(g.id),
            universeId: g.id,
            rootPlaceId: g.rootPlaceId,
            name: g.name,
            category: 'Experience',
            genre: (g.genre_l1 || g.genre || 'Adventure').trim(),
            creatorName: g.creator?.name || 'Roblox Creator',
            creatorId: g.creator?.id,
            creatorType: g.creator?.type,
            creatorVerified: g.creator?.hasVerifiedBadge,
            playing: Math.max(0, Number(g.playing ?? 0)),
            maxPlayers: Math.max(0, Number(g.maxPlayers ?? 0)),
            visits: Math.max(0, Number(g.visits ?? 0)),
            favoritedCount: g.favoritedCount,
            upVotes: 0,
            downVotes: 0,
            gameUrl: buildRobloxGameUrl(g.rootPlaceId, g.name),
            launchUrl: buildRobloxLaunchUrl(g.rootPlaceId),
          });
        }
      }
    }

    const omni = await fetchJson<{
      searchResults?: Array<{
        contentGroupType?: string;
        contents?: RawExploreGame[];
      }>;
    }>(
      `https://apis.roblox.com/search-api/omni-search?searchQuery=${encodeURIComponent(query)}&sessionId=kurcheck&pageType=all`,
      7500,
    );

    const omniRawGames: RawExploreGame[] = [];
    for (const grp of omni?.searchResults ?? []) {
      if (Array.isArray(grp.contents)) {
        omniRawGames.push(...grp.contents);
      }
    }

    const fromOmni = parseExploreGamesToSummaries(omniRawGames);

    // Also blend matching items from cached/live explore catalog so categories stay accurate
    let fromCatalog: RobloxExperienceSummary[] = [];
    try {
      const catalog = await fetchExploreCatalog(false);
      const qLower = query.toLowerCase();
      fromCatalog = catalog.all.filter(
        (exp) =>
          exp.name.toLowerCase().includes(qLower) ||
          exp.genre.toLowerCase().includes(qLower) ||
          String(exp.rootPlaceId) === query ||
          String(exp.universeId) === query,
      );
    } catch {
      // Ignore explore catalog failure during global omni-search
    }

    let merged = mergeUniqueRobloxExperiences(collected, fromOmni, query);
    merged = mergeUniqueRobloxExperiences(merged, fromCatalog, query);

    if (category === 'top-playing') {
      const filtered = merged.filter((e) => e.category === 'Top Playing');
      if (filtered.length > 0) merged = filtered;
    } else if (category === 'trending') {
      const filtered = merged.filter((e) => e.category === 'Trending');
      if (filtered.length > 0) merged = filtered;
    } else if (category === 'rising') {
      const filtered = merged.filter((e) => e.category === 'Rising');
      if (filtered.length > 0) merged = filtered;
    }

    const slice = merged.slice(0, 36);
    const hydrated = await hydrateExperiencesMetadata(slice);
    await hydrateShardPreviews(hydrated, 5, refresh);

    const result: RobloxServerListResponse = {
      experiences: hydrated,
      category,
      query,
      page: 1,
      hasMore: false,
    };
    setCache(cacheKey, result, LIST_TTL_MS);
    return result;
  }

  const catalog = await fetchExploreCatalog(refresh);
  const pool =
    category === 'top-playing'
      ? catalog.topPlaying
      : category === 'trending'
        ? catalog.trending
        : category === 'rising'
          ? catalog.rising
          : catalog.all;

  const start = (page - 1) * PAGE_SIZE;
  const slice = pool.slice(start, start + PAGE_SIZE);
  const hydrated = await hydrateExperiencesMetadata(slice);
  await hydrateShardPreviews(hydrated, page === 1 ? 8 : 5, refresh);

  const result: RobloxServerListResponse = {
    experiences: hydrated,
    category,
    query: '',
    page,
    hasMore: start + PAGE_SIZE < pool.length,
  };
  setCache(cacheKey, result, LIST_TTL_MS);
  return result;
}

export async function fetchRobloxServerInstances(options: {
  placeId: number;
  cursor?: string;
  refresh?: boolean;
}): Promise<RobloxServerInstancesResponse> {
  const { placeId, cursor, refresh } = options;
  const cacheKey = `rbx:instances:${placeId}:${cursor || 'first'}`;
  if (!refresh) {
    const cached = getCache<RobloxServerInstancesResponse>(cacheKey);
    if (cached) return cached;

    if (!cursor) {
      const shardCached = getShardsCache(placeId);
      if (shardCached && shardCached.instances.length > 0) {
        return {
          instances: shardCached.instances,
          nextPageCursor: shardCached.nextPageCursor,
          totalSampled: shardCached.instances.length,
        };
      }
    }
  }

  const qs = new URLSearchParams({
    sortOrder: 'Desc',
    limit: '50',
    excludeFullGames: 'false',
  });
  if (cursor) qs.set('cursor', cursor);

  const res = await fetchJsonWithRateRetry<{
    nextPageCursor?: string | null;
    data?: RawServerInstance[];
  }>(`https://games.roblox.com/v1/games/${placeId}/servers/Public?${qs.toString()}`, 7500);

  if (!res) {
    if (!cursor) {
      const fallback = getShardsCache(placeId);
      if (fallback && fallback.instances.length > 0) {
        return {
          instances: fallback.instances,
          nextPageCursor: fallback.nextPageCursor,
          totalSampled: fallback.instances.length,
        };
      }
    }
    throw new Error('Unable to fetch live public server shards from Roblox.');
  }

  const instances = normalizeServerInstances(placeId, res.data);
  if (!cursor && instances.length > 0) {
    const stats = computeServerInstancesStats(instances);
    setShardsCache(placeId, {
      instances,
      nextPageCursor: res.nextPageCursor ?? null,
      shards: toShardHeatPoints(instances, 24),
      avgPingMs: stats.avgPingMs || undefined,
      avgFps: stats.avgFps || undefined,
    });
  }
  const payload: RobloxServerInstancesResponse = {
    instances,
    nextPageCursor: res.nextPageCursor ?? null,
    totalSampled: instances.length,
  };
  setCache(cacheKey, payload, DETAIL_TTL_MS);
  return payload;
}

export async function fetchRobloxServerDetail(options: {
  universeId: number;
  placeId?: number;
  refresh?: boolean;
}): Promise<RobloxExperienceDetail> {
  const { universeId, refresh } = options;
  const cacheKey = `rbx:detail:v1:${universeId}`;
  if (!refresh) {
    const cached = getCache<RobloxExperienceDetail>(cacheKey);
    if (cached) return cached;
  }

  const [gamesRes, votesRes, iconsRes, thumbsRes, badgesRes] = await Promise.all([
    fetchJson<{ data?: RawGameDetail[] }>(
      `https://games.roblox.com/v1/games?universeIds=${universeId}`,
      8000,
    ),
    fetchJson<{ data?: RawVoteEntry[] }>(
      `https://games.roblox.com/v1/games/votes?universeIds=${universeId}`,
      7000,
    ),
    fetchJson<{ data?: RawIconEntry[] }>(
      `https://thumbnails.roblox.com/v1/games/icons?universeIds=${universeId}&size=256x256&format=Png&isCircular=false`,
      7000,
    ),
    fetchJson<{
      data?: Array<{ universeId?: number; thumbnails?: Array<{ imageUrl?: string }> }>;
    }>(
      `https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=${universeId}&size=768x432&format=Png&countPerUniverse=1`,
      7000,
    ),
    fetchJson<{
      data?: Array<{
        id: number;
        name?: string;
        displayName?: string;
        description?: string;
        statistics?: {
          awardedCount?: number;
          pastDayAwardedCount?: number;
          winRatePercentage?: number;
        };
      }>;
    }>(
      `https://badges.roblox.com/v1/universes/${universeId}/badges?limit=10&sortOrder=Desc`,
      7000,
    ),
  ]);

  const rawGame = gamesRes?.data?.[0];
  if (!rawGame) {
    throw new Error('Roblox experience not found or temporarily unavailable.');
  }

  const rootPlaceId = options.placeId || rawGame.rootPlaceId;

  const [instancesRes, groupUsersRes] = await Promise.all([
    fetchRobloxServerInstances({ placeId: rootPlaceId, refresh }).catch(() => ({
      instances: [] as RobloxPublicServerInstance[],
      nextPageCursor: null,
      totalSampled: 0,
    })),
    rawGame.creator?.type === 'Group' && rawGame.creator.id
      ? fetchJson<{
          data?: Array<{
            user?: { userId?: number; username?: string; displayName?: string };
            role?: { name?: string };
          }>;
        }>(
          `https://groups.roblox.com/v1/groups/${rawGame.creator.id}/users?limit=25&sortOrder=Desc`,
          7000,
        )
      : Promise.resolve(null),
  ]);

  const votes = votesRes?.data?.[0];
  const upVotes = Math.max(0, votes?.upVotes ?? 0);
  const downVotes = Math.max(0, votes?.downVotes ?? 0);
  const iconUrl = toProxiedRbxImageUrl(iconsRes?.data?.[0]?.imageUrl);
  const coverImageUrl = toProxiedRbxImageUrl(thumbsRes?.data?.[0]?.thumbnails?.[0]?.imageUrl);

  const instanceStats = computeServerInstancesStats(instancesRes.instances);
  const shardsPreview = toShardHeatPoints(instancesRes.instances, 24);

  const experience: RobloxExperienceSummary = {
    id: String(rawGame.id),
    universeId: rawGame.id,
    rootPlaceId,
    name: rawGame.name,
    category: 'Experience',
    genre: (rawGame.genre_l1 || rawGame.genre || 'Adventure').trim(),
    creatorName: rawGame.creator?.name || 'Roblox Creator',
    creatorId: rawGame.creator?.id,
    creatorType: rawGame.creator?.type,
    creatorVerified: rawGame.creator?.hasVerifiedBadge,
    playing: Math.max(0, Number(rawGame.playing ?? 0)),
    maxPlayers: Math.max(0, Number(rawGame.maxPlayers ?? 0)),
    visits: Math.max(0, Number(rawGame.visits ?? 0)),
    favoritedCount: rawGame.favoritedCount,
    upVotes,
    downVotes,
    approvalPct: computeApprovalPct(upVotes, downVotes),
    iconUrl,
    gameUrl: buildRobloxGameUrl(rootPlaceId, rawGame.name),
    launchUrl: buildRobloxLaunchUrl(rootPlaceId),
    shardsPreview,
    avgPingMs: instanceStats.avgPingMs || undefined,
    avgFps: instanceStats.avgFps || undefined,
  };

  const badges: RobloxBadgeSummary[] = (badgesRes?.data ?? [])
    .filter((b) => b?.id)
    .slice(0, 8)
    .map((b) => ({
      id: b.id,
      name: (b.displayName || b.name || 'Badge').trim(),
      description: b.description?.trim() || undefined,
      awardedCount: Math.max(0, Number(b.statistics?.awardedCount ?? 0)),
      pastDayAwardedCount: Math.max(0, Number(b.statistics?.pastDayAwardedCount ?? 0)),
      winRatePct:
        typeof b.statistics?.winRatePercentage === 'number'
          ? Math.round(b.statistics.winRatePercentage * 100) / 100
          : undefined,
    }));

  const communityMembers: RobloxCommunityMember[] = [];
  for (const row of groupUsersRes?.data ?? []) {
    if (!row.user?.userId || !row.user.username) continue;
    communityMembers.push({
      userId: row.user.userId,
      username: row.user.username,
      displayName: row.user.displayName || row.user.username,
      roleName: row.role?.name,
      profileUrl: `https://www.roblox.com/users/${row.user.userId}/profile`,
    });
  }

  if (communityMembers.length === 0 && rawGame.creator?.type === 'User' && rawGame.creator.id) {
    communityMembers.push({
      userId: rawGame.creator.id,
      username: rawGame.creator.name || String(rawGame.creator.id),
      displayName: rawGame.creator.name || String(rawGame.creator.id),
      roleName: 'Experience Creator',
      profileUrl: `https://www.roblox.com/users/${rawGame.creator.id}/profile`,
    });
  }

  const detail: RobloxExperienceDetail = {
    experience,
    description:
      rawGame.description?.trim() ||
      'No public description is published for this Roblox experience.',
    createdAt: rawGame.created,
    updatedAt: rawGame.updated,
    coverImageUrl,
    avatarRigType: rawGame.universeAvatarType,
    vipServersAllowed: rawGame.createVipServersAllowed,
    badges,
    communityMembers,
    instances: instancesRes.instances,
    nextPageCursor: instancesRes.nextPageCursor,
    instanceStats,
  };

  setCache(cacheKey, detail, DETAIL_TTL_MS);
  return detail;
}
