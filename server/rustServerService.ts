import {
  extractVarqHeadAndParams,
  extractVarqServerCandidates,
  mergeDetailWithFreshVarq,
  mergeUniqueRustServers,
  normalizeMixedScriptText,
  parseJustWipedServerDetailHtml,
  parseJustWipedServerListHtml,
  parseVarqHourlySeries,
  parseVarqPlayerListHtml,
  parseVarqServerDetailHtml,
  parseVarqServerListHtml,
} from '../src/utils/rustServers.ts';
import type {
  RustPlayerSort,
  RustServerCategory,
  RustServerDetail,
  RustServerHourlyPoint,
  RustServerListResponse,
  RustServerPlayersMeta,
  RustServerPlayersResponse,
  RustServerSummary,
} from '../src/types/rust.ts';

const WEB_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

interface CacheItem<T> {
  expiresAt: number;
  value: T;
}

const RUST_CACHE = new Map<string, CacheItem<unknown>>();
const VARQ_ADDRESS_CACHE = new Map<string, string>();
const VARQ_ID_TO_ADDRESS = new Map<string, string>();
const GLOBAL_RUST_INDEX = new Map<string, RustServerSummary>();
const HOURLY_24H_CACHE = new Map<string, CacheItem<RustServerHourlyPoint[]>>();

const LIST_TTL_MS = 45_000;
const PLAYER_TTL_MS = 15_000;
const HOURLY_TTL_MS = 90_000;
const JW_BLOCK_COOLDOWN_MS = 5 * 60_000;
let jwBlockedUntil = 0;

function getHourlyCache(key: string): RustServerHourlyPoint[] | undefined {
  const hit = HOURLY_24H_CACHE.get(key);
  if (!hit) return undefined;
  if (Date.now() > hit.expiresAt) {
    HOURLY_24H_CACHE.delete(key);
    return undefined;
  }
  return hit.value;
}

function setHourlyCache(key: string, value: RustServerHourlyPoint[]): void {
  if (HOURLY_24H_CACHE.size >= 1500) {
    const oldest = HOURLY_24H_CACHE.keys().next().value;
    if (oldest) HOURLY_24H_CACHE.delete(oldest);
  }
  HOURLY_24H_CACHE.set(key, { value, expiresAt: Date.now() + HOURLY_TTL_MS });
}

function getCache<T>(key: string): T | undefined {
  const hit = RUST_CACHE.get(key);
  if (!hit) return undefined;
  if (Date.now() > hit.expiresAt) {
    RUST_CACHE.delete(key);
    return undefined;
  }
  return hit.value as T;
}

function setCache<T>(key: string, value: T, ttlMs: number): void {
  if (RUST_CACHE.size >= 300) {
    const oldest = RUST_CACHE.keys().next().value;
    if (oldest) RUST_CACHE.delete(oldest);
  }
  RUST_CACHE.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function indexDiscoveredServers(list: RustServerSummary[]): void {
  for (const srv of list) {
    const key = srv.address || srv.id;
    GLOBAL_RUST_INDEX.set(key, srv);
    if (srv.id.startsWith('varq-') && srv.address) {
      VARQ_ID_TO_ADDRESS.set(srv.id, srv.address);
    }
  }
  if (GLOBAL_RUST_INDEX.size > 4000) {
    const excess = GLOBAL_RUST_INDEX.size - 3500;
    let i = 0;
    for (const k of GLOBAL_RUST_INDEX.keys()) {
      GLOBAL_RUST_INDEX.delete(k);
      if (++i >= excess) break;
    }
  }
}

function searchGlobalIndex(category: RustServerCategory, query: string): RustServerSummary[] {
  const qNorm = normalizeMixedScriptText(query.trim());
  const tokens = qNorm.split(/\s+/).filter(Boolean);
  const matches: RustServerSummary[] = [];

  for (const srv of GLOBAL_RUST_INDEX.values()) {
    if (category === 'official' && srv.category !== 'Official') continue;
    if (category === 'community' && srv.category !== 'Community') continue;
    if (category === 'modded' && srv.category !== 'Modded') continue;
    if (tokens.length > 0) {
      const hay = normalizeMixedScriptText(
        `${srv.name} ${srv.address} ${srv.mapName} ${srv.regionLabel ?? ''} ${srv.countryCode ?? ''}`,
      );
      if (!tokens.every((tok) => hay.includes(tok))) continue;
    }
    matches.push(srv);
  }
  return matches;
}

function toProxiedMapUrl(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  if (!rawUrl.startsWith('https://')) return rawUrl;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    if (host === 'just-wiped.net' || host.endsWith('.just-wiped.net')) {
      return `/api/image-proxy?url=${encodeURIComponent(rawUrl)}`;
    }
  } catch {
    return rawUrl;
  }
  return rawUrl;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchHtml(
  url: string,
  timeoutMs = 7500,
  noCache = false,
  retryOn429 = true,
): Promise<string | null> {
  const isJw = url.includes('just-wiped.net');
  if (isJw && Date.now() < jwBlockedUntil) {
    return null;
  }

  try {
    const res = await fetch(url, {
      headers: noCache
        ? {
            ...WEB_HEADERS,
            'Cache-Control': 'no-cache, no-store, max-age=0',
            Pragma: 'no-cache',
          }
        : WEB_HEADERS,
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (res.status === 403 && isJw) {
      jwBlockedUntil = Date.now() + JW_BLOCK_COOLDOWN_MS;
      return null;
    }
    if (res.status === 429 && retryOn429) {
      await sleep(1100);
      return fetchHtml(url, timeoutMs, noCache, false);
    }
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

/**
 * Fetch HTML pages gently so Varq's ~15-request burst rate-limit is never tripped.
 */
async function fetchHtmlPool(
  urls: string[],
  concurrency = 3,
  timeoutMs = 6500,
  noCache = false,
): Promise<Array<string | null>> {
  const results: Array<string | null> = new Array(urls.length).fill(null);
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < urls.length) {
      const idx = cursor++;
      results[idx] = await fetchHtml(urls[idx], timeoutMs, noCache);
      if (cursor < urls.length) {
        await sleep(90);
      }
    }
  }

  const workerCount = Math.min(concurrency, urls.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

function buildJustWipedUrl(category: RustServerCategory, query: string, page: number): string {
  const params = new URLSearchParams();
  if (category === 'official') params.append('type[]', 'official');
  else if (category === 'community') params.append('type[]', 'vanilla');
  else if (category === 'modded') params.append('type[]', 'modded');
  if (query.trim()) params.set('q', query.trim());
  if (page > 1) params.set('page', String(page));
  const qs = params.toString();
  return `https://just-wiped.net/rust_servers${qs ? `?${qs}` : ''}`;
}

function buildVarqListUrl(
  category: RustServerCategory,
  query: string,
  page: number,
  optionSlug?: string,
): string {
  const basePath = optionSlug
    ? `https://varq.net/en/servers/rust/option:${optionSlug}`
    : category === 'modded'
      ? 'https://varq.net/en/servers/rust/option:modded'
      : 'https://varq.net/en/servers/rust';
  const params = new URLSearchParams();
  if (query.trim()) params.set('match', query.trim());
  if (page > 1) params.set('page', String(page));
  const qs = params.toString();
  return `${basePath}${qs ? `?${qs}` : ''}`;
}

function buildBatchSpecs(
  category: RustServerCategory,
  query: string,
  page: number,
): Array<{ source: 'jw' | 'varq'; url: string }> {
  const specs: Array<{ source: 'jw' | 'varq'; url: string }> = [];
  const jwAvailable = Date.now() >= jwBlockedUntil;

  if (query) {
    if (jwAvailable) {
      const jwStart = (page - 1) * 2 + 1;
      specs.push({ source: 'jw', url: buildJustWipedUrl(category, query, jwStart) });
      specs.push({ source: 'jw', url: buildJustWipedUrl(category, query, jwStart + 1) });
    }
    const varqStart = (page - 1) * 4 + 1;
    for (let i = 0; i < 4; i++) {
      specs.push({ source: 'varq', url: buildVarqListUrl('all', query, varqStart + i) });
    }
    if (category === 'modded') {
      specs.push({ source: 'varq', url: buildVarqListUrl('modded', query, page, 'modded') });
    } else if (category === 'community') {
      specs.push({ source: 'varq', url: buildVarqListUrl('community', query, page, 'classic') });
      specs.push({ source: 'varq', url: buildVarqListUrl('community', query, page, 'vanilla') });
    }
    return specs;
  }

  if (category === 'official') {
    if (page > 4) return [];
    if (jwAvailable) {
      const jwStart = (page - 1) * 4 + 1;
      for (let i = 0; i < 4; i++) {
        specs.push({ source: 'jw', url: buildJustWipedUrl('official', '', jwStart + i) });
      }
    }
    const officialQueries =
      page === 1
        ? ['facepunch', 'rustafied', 'rustoria', 'moose', 'rusticated', 'reddit', 'official']
        : ['facepunch', 'rustafied', 'rustoria', 'moose', 'rusticated'];
    for (const q of officialQueries) {
      specs.push({ source: 'varq', url: buildVarqListUrl('all', q, page) });
    }
    return specs;
  }

  if (category === 'community') {
    if (page > 8) return [];
    if (jwAvailable) {
      const jwStart = (page - 1) * 4 + 1;
      for (let i = 0; i < 4; i++) {
        specs.push({ source: 'jw', url: buildJustWipedUrl('community', '', jwStart + i) });
      }
    }
    const varqStart = (page - 1) * 3 + 1;
    for (let i = 0; i < 3; i++) {
      specs.push({ source: 'varq', url: buildVarqListUrl('community', '', varqStart + i, 'classic') });
      specs.push({ source: 'varq', url: buildVarqListUrl('community', '', varqStart + i, 'vanilla') });
    }
    if (page <= 3) {
      specs.push({ source: 'varq', url: buildVarqListUrl('all', '', page) });
    }
    return specs;
  }

  if (category === 'modded') {
    if (page > 10) return [];
    if (jwAvailable) {
      const jwStart = (page - 1) * 4 + 1;
      for (let i = 0; i < 4; i++) {
        specs.push({ source: 'jw', url: buildJustWipedUrl('modded', '', jwStart + i) });
      }
    }
    const varqStart = (page - 1) * 6 + 1;
    for (let i = 0; i < 6; i++) {
      specs.push({ source: 'varq', url: buildVarqListUrl('modded', '', varqStart + i, 'modded') });
    }
    if (page === 1) {
      specs.push({ source: 'varq', url: buildVarqListUrl('all', '', 1) });
      specs.push({ source: 'varq', url: buildVarqListUrl('all', '', 2) });
    }
    return specs;
  }

  // category === 'all': crawl Varq sequentially in 6-page slices across all ~40+ pages
  if (page > 8) return [];
  if (jwAvailable && page <= 4) {
    const jwStart = (page - 1) * 4 + 1;
    for (let i = 0; i < 4; i++) {
      specs.push({ source: 'jw', url: buildJustWipedUrl('all', '', jwStart + i) });
    }
  }
  const varqStart = (page - 1) * 6 + 1;
  for (let i = 0; i < 6; i++) {
    specs.push({ source: 'varq', url: buildVarqListUrl('all', '', varqStart + i) });
  }
  if (page === 1) {
    // Also seed top Official networks on initial load so Official & Community favorites appear immediately
    specs.push({ source: 'varq', url: buildVarqListUrl('all', 'rustoria', 1) });
    specs.push({ source: 'varq', url: buildVarqListUrl('all', 'rustafied', 1) });
  }
  return specs;
}

export async function fetchRustServerList(options: {
  category: RustServerCategory;
  query: string;
  page: number;
  refresh?: boolean;
}): Promise<RustServerListResponse> {
  const category = options.category;
  const query = options.query.trim();
  const page = Math.max(1, Math.trunc(options.page || 1));
  const refresh = Boolean(options.refresh);
  const cacheKey = `list:v4:${category}:${query.toLowerCase()}:${page}`;
  if (!refresh) {
    const cached = getCache<RustServerListResponse>(cacheKey);
    if (cached) return cached;
  }

  const specs = buildBatchSpecs(category, query, page);
  if (specs.length === 0) {
    return { servers: [], category, query, page, hasMore: false };
  }

  const htmlPages = await fetchHtmlPool(
    specs.map((s) => s.url),
    3,
    6500,
    refresh,
  );

  const collected: RustServerSummary[] = [];
  const rawDiscoveredForIndex: RustServerSummary[] = [];
  let jwFullPageHits = 0;
  let varqFullPageHits = 0;

  for (let i = 0; i < specs.length; i++) {
    const html = htmlPages[i];
    if (!html) continue;
    const spec = specs[i];
    if (spec.source === 'jw') {
      const parsed = parseJustWipedServerListHtml(html);
      if (parsed.length >= 8) jwFullPageHits++;
      for (const srv of parsed) {
        if (srv.hourlyPop24h?.length) {
          setHourlyCache(srv.id, srv.hourlyPop24h);
          setHourlyCache(srv.address, srv.hourlyPop24h);
        }
        rawDiscoveredForIndex.push(srv);
        if (category === 'official' && srv.category !== 'Official') continue;
        if (category === 'community' && srv.category !== 'Community') continue;
        if (category === 'modded' && srv.category !== 'Modded') continue;
        collected.push(srv);
      }
    } else {
      const parsed = parseVarqServerListHtml(html);
      if (parsed.length >= 30) varqFullPageHits++;
      for (const srv of parsed) {
        VARQ_ID_TO_ADDRESS.set(srv.id, srv.address);
        rawDiscoveredForIndex.push(srv);
        if (category === 'official' && srv.category !== 'Official') continue;
        if (category === 'community' && srv.category !== 'Community') continue;
        if (category === 'modded' && srv.category !== 'Modded') continue;
        collected.push(srv);
      }
    }
  }

  indexDiscoveredServers(rawDiscoveredForIndex);

  // When searching or viewing page 1, include matching servers already discovered in GLOBAL_RUST_INDEX
  const indexExtras =
    page === 1 || query ? searchGlobalIndex(category, query) : [];

  const combined = mergeUniqueRustServers(indexExtras, collected, query);

  // Hydrate 24h hourly curves purely from in-memory cache (avoids bursting Varq with 18 extra detail fetches)
  for (const srv of combined) {
    if (srv.hourlyPop24h?.length) continue;
    const cachedSeries = !refresh
      ? (getHourlyCache(srv.address) ?? getHourlyCache(srv.id))
      : undefined;
    if (cachedSeries?.length) {
      srv.hourlyPop24h = cachedSeries;
      if (!srv.peak24h) {
        srv.peak24h = Math.max(...cachedSeries.map((p) => p.players), srv.players);
      }
    }
  }

  const maxPageForCategory =
    category === 'official'
      ? 4
      : category === 'community'
        ? 8
        : category === 'modded'
          ? 10
          : 8;

  const hasMore = query
    ? varqFullPageHits >= 2 || jwFullPageHits >= 2 || collected.length >= 25
    : page < maxPageForCategory &&
      (varqFullPageHits >= 1 || jwFullPageHits >= 1 || collected.length >= 20);

  const result: RustServerListResponse = {
    servers: combined,
    category,
    query,
    page,
    hasMore,
  };

  setCache(cacheKey, result, LIST_TTL_MS);
  return result;
}

async function resolveVarqServerAddress(
  jwId: string,
  ip?: string,
  port?: number,
  name?: string,
): Promise<string | null> {
  const cacheKey = `${jwId}:${ip || ''}:${port || ''}`;
  const cachedAddr = VARQ_ADDRESS_CACHE.get(cacheKey);
  if (cachedAddr) return cachedAddr;

  if (ip && port) {
    const directUrl = `https://varq.net/en/servers/rust/${ip}:${port}/players`;
    const directHtml = await fetchHtml(directUrl, 5500);
    if (directHtml && extractVarqHeadAndParams(directHtml)) {
      const addr = `${ip}:${port}`;
      VARQ_ADDRESS_CACHE.set(cacheKey, addr);
      return addr;
    }
  }

  // Fallback 1: Search Varq by exact IP (catches servers where game port != query port on same host IP)
  if (ip) {
    const byIpHtml = await fetchHtml(
      `https://varq.net/en/servers/rust?match=${encodeURIComponent(ip)}`,
      5500,
    );
    if (byIpHtml) {
      const candidates = extractVarqServerCandidates(byIpHtml);
      const exactHost = candidates.find((c) => c.startsWith(`${ip}:`));
      if (exactHost) {
        VARQ_ADDRESS_CACHE.set(cacheKey, exactHost);
        return exactHost;
      }
    }
  }

  // Fallback 2: Search Varq by concise server name prefix and require matching name tokens
  if (name) {
    const cleanTerm = name
      .replace(/\|.*$/, '')
      .replace(/[^\w.\-\s]/g, ' ')
      .trim()
      .split(/\s+/)
      .slice(0, 3)
      .join(' ');
    const targetTokens = normalizeMixedScriptText(cleanTerm)
      .split(/\s+/)
      .filter((t) => t.length >= 2);
    if (cleanTerm.length >= 3 && targetTokens.length > 0) {
      const byNameHtml = await fetchHtml(
        `https://varq.net/en/servers/rust?match=${encodeURIComponent(cleanTerm)}`,
        5500,
      );
      if (byNameHtml) {
        const listed = parseVarqServerListHtml(byNameHtml);
        const matched = listed.find((row) => {
          const rowNorm = normalizeMixedScriptText(row.name);
          return targetTokens.every((tok) => rowNorm.includes(tok));
        });
        if (matched) {
          VARQ_ADDRESS_CACHE.set(cacheKey, matched.address);
          return matched.address;
        }
      }
    }
  }

  return null;
}

export async function fetchRustServerPlayers(options: {
  id: string;
  ip?: string;
  port?: number;
  name?: string;
  playerQuery?: string;
  playerSort?: RustPlayerSort;
  playerPage?: number;
  refresh?: boolean;
}): Promise<RustServerPlayersResponse> {
  const playerQuery = (options.playerQuery ?? '').trim();
  const sort: RustPlayerSort =
    options.playerSort === 'duration' ||
    options.playerSort === 'score' ||
    options.playerSort === 'name'
      ? options.playerSort
      : 'visit';
  const page = Math.max(1, Math.trunc(options.playerPage || 1));
  const refresh = Boolean(options.refresh);

  const cacheKey = `players:${options.id}:${options.ip || ''}:${options.port || ''}:${playerQuery.toLowerCase()}:${sort}:${page}`;
  if (!refresh) {
    const cached = getCache<RustServerPlayersResponse>(cacheKey);
    if (cached) return cached;
  }

  const varqAddress = await resolveVarqServerAddress(
    options.id,
    options.ip,
    options.port,
    options.name,
  );

  if (!varqAddress) {
    const emptyMeta: RustServerPlayersMeta = {
      available: false,
      totalTracked: 0,
      matchedQuery: playerQuery,
      sort,
      page,
      note: 'Player telemetry is not yet indexed on Varq Monitor for this server address.',
    };
    return { playersMeta: emptyMeta, players: [] };
  }

  const urlParams = new URLSearchParams();
  urlParams.set('sort', sort);
  if (playerQuery) urlParams.set('match', playerQuery);
  if (page > 1) urlParams.set('page', String(page));

  const playersPageUrl = `https://varq.net/en/servers/rust/${varqAddress}/players?${urlParams.toString()}`;
  const pageHtml = await fetchHtml(playersPageUrl, 6500, refresh);
  const tokens = pageHtml ? extractVarqHeadAndParams(pageHtml) : null;

  if (!tokens) {
    return {
      playersMeta: {
        available: false,
        totalTracked: 0,
        matchedQuery: playerQuery,
        sort,
        page,
        varqServerUrl: `https://varq.net/en/servers/rust/${varqAddress}`,
        note: 'Unable to initialize Varq Monitor player session for this server.',
      },
      players: [],
    };
  }

  try {
    const apiRes = await fetch(tokens.head.monitorApiUrl, {
      method: 'POST',
      headers: {
        ...WEB_HEADERS,
        'Content-Type': 'application/json',
        Origin: 'https://varq.net',
        Referer: playersPageUrl,
      },
      body: JSON.stringify({
        meta: {
          filesVer: tokens.head.filesVer,
          apiVer: tokens.head.apiVer,
          originUrl: playersPageUrl,
          aut: tokens.head.aut,
          timezoneOffset: 0,
        },
        act: {
          'server/getServerPlayersContent': tokens.params,
        },
      }),
      signal: AbortSignal.timeout(7500),
    });

    if (!apiRes.ok) {
      throw new Error(`HTTP ${apiRes.status}`);
    }

    const json = (await apiRes.json()) as {
      act?: Record<string, { content?: string }>;
    };
    const contentHtml = json?.act?.['server/getServerPlayersContent']?.content ?? '';
    const parsed = parseVarqPlayerListHtml(contentHtml);

    const response: RustServerPlayersResponse = {
      playersMeta: {
        available: true,
        totalTracked: parsed.totalTracked,
        trackedSince: parsed.trackedSince,
        matchedQuery: playerQuery,
        sort,
        page,
        streamerMasked: parsed.streamerMasked,
        varqServerUrl: `https://varq.net/en/servers/rust/${varqAddress}`,
        note: parsed.streamerMasked
          ? 'This Rust server has Facepunch privacy masking (server.censorplayerlist) enabled, so public A2S queries broadcast Streamer-Mode aliases instead of real Steam nicknames.'
          : undefined,
      },
      players: parsed.players,
    };

    setCache(cacheKey, response, PLAYER_TTL_MS);
    return response;
  } catch {
    return {
      playersMeta: {
        available: false,
        totalTracked: 0,
        matchedQuery: playerQuery,
        sort,
        page,
        varqServerUrl: `https://varq.net/en/servers/rust/${varqAddress}`,
        note: 'Player roster request timed out. Try refreshing or adjusting your search query.',
      },
      players: [],
    };
  }
}

export async function fetchRustServerDetail(options: {
  id: string;
  ip?: string;
  port?: number;
  name?: string;
  category?: RustServerSummary['category'];
  playerQuery?: string;
  playerSort?: RustPlayerSort;
  playerPage?: number;
  refresh?: boolean;
}): Promise<RustServerDetail> {
  const isVarqId = /^varq-\d+$/.test(options.id);
  const isJwId = /^\d+$/.test(options.id);
  if (!isVarqId && !isJwId) {
    throw new Error('Invalid Rust server ID.');
  }
  const refresh = Boolean(options.refresh);

  if (isVarqId) {
    const resolvedAddress =
      (options.ip && options.port ? `${options.ip}:${options.port}` : undefined) ??
      VARQ_ID_TO_ADDRESS.get(options.id);
    if (!resolvedAddress) {
      throw new Error('Missing server IP address for Varq server lookup.');
    }
    const [resolvedIp, resolvedPortStr] = resolvedAddress.split(':');
    const resolvedPort = Number.parseInt(resolvedPortStr || '28015', 10) || 28015;

    const [detailHtml, playersResult] = await Promise.all([
      fetchHtml(`https://varq.net/en/servers/rust/${resolvedAddress}`, 8500, refresh),
      fetchRustServerPlayers({
        id: options.id,
        ip: resolvedIp,
        port: resolvedPort,
        name: options.name,
        playerQuery: options.playerQuery,
        playerSort: options.playerSort,
        playerPage: options.playerPage,
        refresh,
      }),
    ]);

    if (!detailHtml) {
      throw new Error('Unable to load server telemetry from Varq Monitor.');
    }

    const parsedDetail = parseVarqServerDetailHtml(detailHtml, {
      id: options.id,
      ip: resolvedIp,
      port: resolvedPort,
      address: resolvedAddress,
      name: options.name,
      category: options.category,
    });

    if (parsedDetail.server.hourlyPop24h?.length) {
      setHourlyCache(options.id, parsedDetail.server.hourlyPop24h);
      setHourlyCache(resolvedAddress, parsedDetail.server.hourlyPop24h);
    }

    return {
      ...parsedDetail,
      playersMeta: playersResult.playersMeta,
      players: playersResult.players,
    };
  }

  const detailHtmlPromise = fetchHtml(`https://just-wiped.net/rust_servers/${options.id}`, 8500, refresh);
  const initialPlayersPromise =
    options.ip || options.name
      ? fetchRustServerPlayers({
          id: options.id,
          ip: options.ip,
          port: options.port,
          name: options.name,
          playerQuery: options.playerQuery,
          playerSort: options.playerSort,
          playerPage: options.playerPage,
          refresh,
        })
      : null;

  const varqLiveUrlPromise =
    options.ip && options.port
      ? fetchHtml(`https://varq.net/en/servers/rust/${options.ip}:${options.port}`, 5500, refresh)
      : Promise.resolve(null);

  const [detailHtml, varqDirectHtml] = await Promise.all([detailHtmlPromise, varqLiveUrlPromise]);
  if (!detailHtml) {
    // Graceful fallback to Varq Monitor when Just-Wiped is unreachable/blocked
    const fallbackAddr =
      (options.ip && options.port ? `${options.ip}:${options.port}` : null) ??
      (await resolveVarqServerAddress(options.id, options.ip, options.port, options.name));
    const fallbackHtml =
      varqDirectHtml ??
      (fallbackAddr ? await fetchHtml(`https://varq.net/en/servers/rust/${fallbackAddr}`, 7500, refresh) : null);

    if (fallbackHtml && fallbackAddr) {
      const [fbIp, fbPortStr] = fallbackAddr.split(':');
      const fbPort = Number.parseInt(fbPortStr || '28015', 10) || 28015;
      const playersRes = initialPlayersPromise
        ? await initialPlayersPromise
        : await fetchRustServerPlayers({
            id: options.id,
            ip: fbIp,
            port: fbPort,
            name: options.name,
            playerQuery: options.playerQuery,
            playerSort: options.playerSort,
            playerPage: options.playerPage,
            refresh,
          });
      const parsedVarq = parseVarqServerDetailHtml(fallbackHtml, {
        id: options.id,
        ip: fbIp,
        port: fbPort,
        address: fallbackAddr,
        name: options.name,
        category: options.category,
      });
      if (parsedVarq.server.hourlyPop24h?.length) {
        setHourlyCache(options.id, parsedVarq.server.hourlyPop24h);
        setHourlyCache(fallbackAddr, parsedVarq.server.hourlyPop24h);
      }
      return {
        ...parsedVarq,
        playersMeta: playersRes.playersMeta,
        players: playersRes.players,
      };
    }

    throw new Error('Unable to load server telemetry from Just-Wiped or Varq Monitor.');
  }

  const cachedHourly = !refresh
    ? (getHourlyCache(options.id) ??
        (options.ip && options.port ? getHourlyCache(`${options.ip}:${options.port}`) : undefined))
    : undefined;

  let parsedDetail = parseJustWipedServerDetailHtml(detailHtml, {
    id: options.id,
    ip: options.ip,
    port: options.port,
    name: options.name,
    category: options.category,
    hourlyPop24h: cachedHourly,
  });

  if (parsedDetail.mapImageUrl) {
    parsedDetail.mapImageUrl = toProxiedMapUrl(parsedDetail.mapImageUrl);
  }

  const playersResult = initialPlayersPromise
    ? await initialPlayersPromise
    : await fetchRustServerPlayers({
        id: options.id,
        ip: parsedDetail.server.ip,
        port: parsedDetail.server.port,
        name: parsedDetail.server.name,
        playerQuery: options.playerQuery,
        playerSort: options.playerSort,
        playerPage: options.playerPage,
        refresh,
      });

  // Cross-validate live pop/cap/24h cycle from Varq if available (direct or via resolved varqServerUrl)
  let varqLiveHtml = varqDirectHtml;
  const resolvedVarqUrl = playersResult.playersMeta.varqServerUrl;
  if (!varqLiveHtml && resolvedVarqUrl && resolvedVarqUrl !== `https://varq.net/en/servers/rust/${options.ip}:${options.port}`) {
    varqLiveHtml = await fetchHtml(resolvedVarqUrl, 4500, refresh);
  }

  if (varqLiveHtml) {
    const parsedVarq = parseVarqServerDetailHtml(varqLiveHtml, {
      id: `varq-${options.id}`,
      ip: parsedDetail.server.ip,
      port: parsedDetail.server.port,
      address: parsedDetail.server.address,
      name: parsedDetail.server.name,
      category: parsedDetail.server.category,
    });
    parsedDetail = mergeDetailWithFreshVarq(parsedDetail, parsedVarq);
  }

  if (parsedDetail.server.hourlyPop24h?.length) {
    setHourlyCache(options.id, parsedDetail.server.hourlyPop24h);
    if (parsedDetail.server.address) {
      setHourlyCache(parsedDetail.server.address, parsedDetail.server.hourlyPop24h);
    }
  }

  return {
    ...parsedDetail,
    playersMeta: playersResult.playersMeta,
    players: playersResult.players,
  };
}
