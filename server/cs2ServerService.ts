import {
  extractVarqHeadAndParams,
  normalizeMixedScriptText,
  parseVarqHourlySeries,
  parseVarqPlayerListHtml,
} from '../src/utils/rustServers.ts';
import {
  mergeUniqueCs2Servers,
  parseCs2VarqServerDetailHtml,
  parseCs2VarqServerListHtml,
} from '../src/utils/cs2Servers.ts';
import type {
  Cs2PlayerSort,
  Cs2ServerCategory,
  Cs2ServerDetail,
  Cs2ServerHourlyPoint,
  Cs2ServerListResponse,
  Cs2ServerPlayersMeta,
  Cs2ServerPlayersResponse,
  Cs2ServerSummary,
} from '../src/types/cs2.ts';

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

const CS2_CACHE = new Map<string, CacheItem<unknown>>();
const CS2_ADDRESS_CACHE = new Map<string, string>();
const CS2_ID_TO_ADDRESS = new Map<string, string>();
const CS2_HOURLY_CACHE = new Map<string, CacheItem<Cs2ServerHourlyPoint[]>>();

const LIST_TTL_MS = 30_000;
const PLAYER_TTL_MS = 15_000;
const HOURLY_TTL_MS = 60_000;

function getHourlyCache(key: string): Cs2ServerHourlyPoint[] | undefined {
  const hit = CS2_HOURLY_CACHE.get(key);
  if (!hit) return undefined;
  if (Date.now() > hit.expiresAt) {
    CS2_HOURLY_CACHE.delete(key);
    return undefined;
  }
  return hit.value;
}

function setHourlyCache(key: string, value: Cs2ServerHourlyPoint[]): void {
  if (CS2_HOURLY_CACHE.size >= 1500) {
    const oldest = CS2_HOURLY_CACHE.keys().next().value;
    if (oldest) CS2_HOURLY_CACHE.delete(oldest);
  }
  CS2_HOURLY_CACHE.set(key, { value, expiresAt: Date.now() + HOURLY_TTL_MS });
}

function getCache<T>(key: string): T | undefined {
  const hit = CS2_CACHE.get(key);
  if (!hit) return undefined;
  if (Date.now() > hit.expiresAt) {
    CS2_CACHE.delete(key);
    return undefined;
  }
  return hit.value as T;
}

function setCache<T>(key: string, value: T, ttlMs: number): void {
  if (CS2_CACHE.size >= 250) {
    const oldest = CS2_CACHE.keys().next().value;
    if (oldest) CS2_CACHE.delete(oldest);
  }
  CS2_CACHE.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function fetchHtml(url: string, timeoutMs = 8000, noCache = false): Promise<string | null> {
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
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function fetchHtmlPool(
  urls: string[],
  concurrency = 10,
  timeoutMs = 7000,
  noCache = false,
): Promise<Array<string | null>> {
  const results: Array<string | null> = new Array(urls.length).fill(null);
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < urls.length) {
      const idx = cursor++;
      results[idx] = await fetchHtml(urls[idx], timeoutMs, noCache);
    }
  }

  const workerCount = Math.min(concurrency, urls.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

interface BatchSpec {
  url: string;
  hintCategory?: Cs2ServerCategory;
}

function buildCs2VarqListUrl(
  query: string,
  page: number,
  optionSlug?: string,
): string {
  const basePath = optionSlug
    ? `https://varq.net/en/servers/counter-strike-2/version:cs2/option:${optionSlug}`
    : 'https://varq.net/en/servers/counter-strike-2/version:cs2';
  const params = new URLSearchParams();
  if (query.trim()) params.set('match', query.trim());
  if (page > 1) params.set('page', String(page));
  const qs = params.toString();
  return `${basePath}${qs ? `?${qs}` : ''}`;
}

function buildCs2BatchSpecs(
  category: Cs2ServerCategory,
  query: string,
  page: number,
): BatchSpec[] {
  const specs: BatchSpec[] = [];

  if (query) {
    specs.push({ url: buildCs2VarqListUrl(query, page) });
    if (category === 'competitive') {
      specs.push({
        url: buildCs2VarqListUrl(query, page, 'competitive'),
        hintCategory: 'competitive',
      });
      specs.push({
        url: buildCs2VarqListUrl(query, page, 'retakes'),
        hintCategory: 'competitive',
      });
      specs.push({
        url: buildCs2VarqListUrl(query, page, '5vs5'),
        hintCategory: 'competitive',
      });
      specs.push({
        url: buildCs2VarqListUrl(query, page, '1vs1'),
        hintCategory: 'competitive',
      });
    } else if (category === 'modded') {
      specs.push({
        url: buildCs2VarqListUrl(query, page, 'respawn'),
        hintCategory: 'modded',
      });
      specs.push({ url: buildCs2VarqListUrl(query, page + 1) });
    } else if (page === 1) {
      specs.push({ url: buildCs2VarqListUrl(query, 2) });
    }
    return specs;
  }

  if (category === 'competitive') {
    if (page > 2) return [];
    const offset = page === 1 ? 0 : 2;
    for (let i = 1; i <= 2; i++) {
      specs.push({
        url: buildCs2VarqListUrl('', i + offset, 'competitive'),
        hintCategory: 'competitive',
      });
      specs.push({
        url: buildCs2VarqListUrl('', i + offset, 'retakes'),
        hintCategory: 'competitive',
      });
      specs.push({
        url: buildCs2VarqListUrl('', i + offset, '5vs5'),
        hintCategory: 'competitive',
      });
      specs.push({
        url: buildCs2VarqListUrl('', i + offset, '1vs1'),
        hintCategory: 'competitive',
      });
    }
    return specs;
  }

  if (category === 'modded') {
    if (page > 2) return [];
    const startPage = page === 1 ? 1 : 9;
    specs.push({
      url: buildCs2VarqListUrl('', page, 'respawn'),
      hintCategory: 'modded',
    });
    for (let i = 0; i < 8; i++) {
      specs.push({ url: buildCs2VarqListUrl('', startPage + i) });
    }
    return specs;
  }

  if (category === 'community') {
    if (page > 2) return [];
    const startPage = page === 1 ? 1 : 7;
    for (let i = 0; i < 6; i++) {
      specs.push({ url: buildCs2VarqListUrl('', startPage + i) });
    }
    return specs;
  }

  // category === 'all'
  if (page > 2) return [];
  const startPage = page === 1 ? 1 : 7;
  for (let i = 0; i < 6; i++) {
    specs.push({ url: buildCs2VarqListUrl('', startPage + i) });
  }
  if (page === 1) {
    specs.push({
      url: buildCs2VarqListUrl('', 1, 'competitive'),
      hintCategory: 'competitive',
    });
    specs.push({
      url: buildCs2VarqListUrl('', 1, 'retakes'),
      hintCategory: 'competitive',
    });
  }
  return specs;
}

export async function fetchCs2ServerList(options: {
  category: Cs2ServerCategory;
  query: string;
  page: number;
  refresh?: boolean;
}): Promise<Cs2ServerListResponse> {
  const category = options.category;
  const query = options.query.trim();
  const page = Math.max(1, Math.trunc(options.page || 1));
  const refresh = Boolean(options.refresh);
  const cacheKey = `cs2:list:v1:${category}:${query.toLowerCase()}:${page}`;

  if (!refresh) {
    const cached = getCache<Cs2ServerListResponse>(cacheKey);
    if (cached) return cached;
  }

  const specs = buildCs2BatchSpecs(category, query, page);
  if (specs.length === 0) {
    return { servers: [], category, query, page, hasMore: false };
  }

  const htmlPages = await fetchHtmlPool(
    specs.map((s) => s.url),
    10,
    7000,
    refresh,
  );

  const collected: Cs2ServerSummary[] = [];
  let fullPageHits = 0;

  for (let i = 0; i < specs.length; i++) {
    const html = htmlPages[i];
    if (!html) continue;
    const spec = specs[i];
    const parsed = parseCs2VarqServerListHtml(html, spec.hintCategory);
    if (parsed.length >= 40) fullPageHits++;

    for (const srv of parsed) {
      CS2_ID_TO_ADDRESS.set(srv.id, srv.address);
      if (category === 'competitive' && srv.category !== 'Competitive') continue;
      if (category === 'community' && srv.category !== 'Community') continue;
      if (category === 'modded' && srv.category !== 'Modded') continue;
      collected.push(srv);
    }
  }

  const combined = mergeUniqueCs2Servers([], collected, query);

  // Hydrate 24h hourly series from cache or Varq server pages for top listed servers
  const missingTargets: Cs2ServerSummary[] = [];
  const enrichCap = query ? 24 : 18;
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
      continue;
    }
    if (missingTargets.length < enrichCap) {
      missingTargets.push(srv);
    }
  }

  if (missingTargets.length > 0) {
    const detailPages = await fetchHtmlPool(
      missingTargets.map((s) => `https://varq.net/en/servers/counter-strike-2/${s.address}`),
      12,
      6000,
      refresh,
    );
    for (let i = 0; i < missingTargets.length; i++) {
      const html = detailPages[i];
      if (!html) continue;
      const series = parseVarqHourlySeries(html);
      if (series?.length) {
        const srv = missingTargets[i];
        srv.hourlyPop24h = series;
        srv.peak24h = Math.max(...series.map((p) => p.players), srv.players);
        setHourlyCache(srv.id, series);
        setHourlyCache(srv.address, series);
      }
    }
  }

  const hasMore = query
    ? fullPageHits >= 1
    : page < 2 && combined.length > 0;

  const result: Cs2ServerListResponse = {
    servers: combined,
    category,
    query,
    page,
    hasMore,
  };

  setCache(cacheKey, result, LIST_TTL_MS);
  return result;
}

async function resolveCs2VarqServerAddress(
  id: string,
  ip?: string,
  port?: number,
  name?: string,
): Promise<string | null> {
  const mappedAddr = CS2_ID_TO_ADDRESS.get(id);
  const directAddr = ip && port ? `${ip}:${port}` : mappedAddr;
  const cacheKey = `${id}:${ip || ''}:${port || ''}`;
  const cachedAddr = CS2_ADDRESS_CACHE.get(cacheKey);
  if (cachedAddr) return cachedAddr;

  if (directAddr) {
    const directUrl = `https://varq.net/en/servers/counter-strike-2/${directAddr}/players`;
    const directHtml = await fetchHtml(directUrl, 5500);
    if (directHtml && extractVarqHeadAndParams(directHtml)) {
      CS2_ADDRESS_CACHE.set(cacheKey, directAddr);
      return directAddr;
    }
  }

  if (ip) {
    const byIpHtml = await fetchHtml(
      `https://varq.net/en/servers/counter-strike-2/version:cs2?match=${encodeURIComponent(ip)}`,
      5500,
    );
    if (byIpHtml) {
      const candidates = parseCs2VarqServerListHtml(byIpHtml);
      const exactHost = candidates.find((c) => c.ip === ip);
      if (exactHost) {
        CS2_ADDRESS_CACHE.set(cacheKey, exactHost.address);
        return exactHost.address;
      }
    }
  }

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
        `https://varq.net/en/servers/counter-strike-2/version:cs2?match=${encodeURIComponent(cleanTerm)}`,
        5500,
      );
      if (byNameHtml) {
        const listed = parseCs2VarqServerListHtml(byNameHtml);
        const matched = listed.find((row) => {
          const rowNorm = normalizeMixedScriptText(row.name);
          return targetTokens.every((tok) => rowNorm.includes(tok));
        });
        if (matched) {
          CS2_ADDRESS_CACHE.set(cacheKey, matched.address);
          return matched.address;
        }
      }
    }
  }

  return directAddr ?? null;
}

export async function fetchCs2ServerPlayers(options: {
  id: string;
  ip?: string;
  port?: number;
  name?: string;
  playerQuery?: string;
  playerSort?: Cs2PlayerSort;
  playerPage?: number;
  refresh?: boolean;
}): Promise<Cs2ServerPlayersResponse> {
  const playerQuery = (options.playerQuery ?? '').trim();
  const sort: Cs2PlayerSort =
    options.playerSort === 'duration' ||
    options.playerSort === 'score' ||
    options.playerSort === 'name'
      ? options.playerSort
      : 'visit';
  const page = Math.max(1, Math.trunc(options.playerPage || 1));
  const refresh = Boolean(options.refresh);

  const cacheKey = `cs2:players:${options.id}:${options.ip || ''}:${options.port || ''}:${playerQuery.toLowerCase()}:${sort}:${page}`;
  if (!refresh) {
    const cached = getCache<Cs2ServerPlayersResponse>(cacheKey);
    if (cached) return cached;
  }

  const varqAddress = await resolveCs2VarqServerAddress(
    options.id,
    options.ip,
    options.port,
    options.name,
  );

  if (!varqAddress) {
    const emptyMeta: Cs2ServerPlayersMeta = {
      available: false,
      totalTracked: 0,
      matchedQuery: playerQuery,
      sort,
      page,
      note: 'Player telemetry is not yet indexed on Varq Monitor for this CS2 server address.',
    };
    return { playersMeta: emptyMeta, players: [] };
  }

  const urlParams = new URLSearchParams();
  urlParams.set('sort', sort);
  if (playerQuery) urlParams.set('match', playerQuery);
  if (page > 1) urlParams.set('page', String(page));

  const playersPageUrl = `https://varq.net/en/servers/counter-strike-2/${varqAddress}/players?${urlParams.toString()}`;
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
        varqServerUrl: `https://varq.net/en/servers/counter-strike-2/${varqAddress}`,
        note: 'Unable to initialize Varq Monitor player session for this CS2 server.',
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

    const response: Cs2ServerPlayersResponse = {
      playersMeta: {
        available: true,
        totalTracked: parsed.totalTracked,
        trackedSince: parsed.trackedSince,
        matchedQuery: playerQuery,
        sort,
        page,
        streamerMasked: false,
        varqServerUrl: `https://varq.net/en/servers/counter-strike-2/${varqAddress}`,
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
        varqServerUrl: `https://varq.net/en/servers/counter-strike-2/${varqAddress}`,
        note: 'Player roster request timed out. Try refreshing or adjusting your search query.',
      },
      players: [],
    };
  }
}

export async function fetchCs2ServerDetail(options: {
  id: string;
  ip?: string;
  port?: number;
  name?: string;
  category?: Cs2ServerSummary['category'];
  playerQuery?: string;
  playerSort?: Cs2PlayerSort;
  playerPage?: number;
  refresh?: boolean;
}): Promise<Cs2ServerDetail> {
  if (!/^varq-cs2-\d+$/.test(options.id)) {
    throw new Error('Invalid CS2 server ID.');
  }
  const refresh = Boolean(options.refresh);

  const resolvedAddress =
    (options.ip && options.port ? `${options.ip}:${options.port}` : undefined) ??
    CS2_ID_TO_ADDRESS.get(options.id);
  if (!resolvedAddress) {
    throw new Error('Missing server IP address for CS2 server lookup.');
  }

  const [resolvedIp, resolvedPortStr] = resolvedAddress.split(':');
  const resolvedPort = Number.parseInt(resolvedPortStr || '27015', 10) || 27015;

  const [detailHtml, playersResult] = await Promise.all([
    fetchHtml(`https://varq.net/en/servers/counter-strike-2/${resolvedAddress}`, 8500, refresh),
    fetchCs2ServerPlayers({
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
    throw new Error('Unable to load CS2 server telemetry from Varq Monitor.');
  }

  const cachedHourly = !refresh
    ? (getHourlyCache(options.id) ?? getHourlyCache(resolvedAddress))
    : undefined;

  const parsedDetail = parseCs2VarqServerDetailHtml(detailHtml, {
    id: options.id,
    ip: resolvedIp,
    port: resolvedPort,
    address: resolvedAddress,
    name: options.name,
    category: options.category,
    hourlyPop24h: cachedHourly,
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
