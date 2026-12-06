import { decodeHtmlEntities } from './accountForensics.ts';
import { normalizeMixedScriptText, parseVarqHourlySeries } from './rustServers.ts';
import type {
  Cs2ServerCategory,
  Cs2ServerDetail,
  Cs2ServerSummary,
  Cs2ServerTypeLabel,
} from '../types/cs2.ts';

function stripTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

function htmlToCleanMultilineText(html: string): string {
  const withBreaks = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '');
  return decodeHtmlEntities(withBreaks)
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line, idx, arr) => line.length > 0 || (idx > 0 && arr[idx - 1].length > 0))
    .join('\n')
    .trim();
}

export function toProxiedVarqImageUrl(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  if (!/^https:\/\//i.test(rawUrl)) return rawUrl;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    if (host === 'varq.net' || host.endsWith('.varq.net')) {
      return `/api/image-proxy?url=${encodeURIComponent(rawUrl)}`;
    }
  } catch {
    return rawUrl;
  }
  return rawUrl;
}

export function classifyCs2ServerModeAndCategory(
  name: string,
  mapName = '',
  hintCategory?: Cs2ServerCategory,
): {
  category: Cs2ServerTypeLabel;
  modeLabel: string;
  tickRate?: string;
  hasPrime: boolean;
  hasSkinsPlugin: boolean;
} {
  const norm = `${normalizeMixedScriptText(name)} ${mapName.toLowerCase()}`;

  const tickMatch = name.match(/\b(128|100|64)\s*(?:tick|tic|тикрейт|тк)\b/i);
  const tickRate = tickMatch ? `${tickMatch[1]} Tick` : /\b1000\s*fps\b/i.test(name) ? '1000 FPS' : undefined;
  const hasPrime = /\bprime\b|прайм/i.test(name) && !/\bno[\s-]?prime\b/i.test(name);
  const hasSkinsPlugin = /(?:!ws|!skins|!knife|!gloves|\bskins\b|\bws\b|\bskiny\b)/i.test(name);

  let modeLabel = 'Public';
  let category: Cs2ServerTypeLabel = 'Community';

  if (/\b(?:retake|retakes|execute|executes)\b|ретейк/i.test(norm)) {
    modeLabel = 'Retakes';
    category = 'Competitive';
  } else if (/\b(?:5v5|5vs5|5x5|pug|scrim|mix|automix|cw|faceit|matchmaking|premier|comp(?:etitive)?)\b|микс/i.test(norm)) {
    modeLabel = '5v5 Competitive';
    category = 'Competitive';
  } else if (/\b(?:1v1|1vs1|duel|arena)\b|\bam_[a-z0-9_]+/i.test(norm)) {
    modeLabel = '1v1 Arena';
    category = 'Competitive';
  } else if (/\bsurf\b|\bsurf_[a-z0-9_]+|\bsurfheaven\b|серф/i.test(norm)) {
    modeLabel = 'Surf';
    category = 'Modded';
  } else if (/\b(?:bhop|kz|kreedz|climb|movement)\b|\b(?:bhop|kz)_[a-z0-9_]+/i.test(norm)) {
    modeLabel = 'Bhop / KZ';
    category = 'Modded';
  } else if (/\b(?:jail|jailbreak)\b|\b(?:jb|ba_jail)_[a-z0-9_]+/i.test(norm)) {
    modeLabel = 'Jailbreak';
    category = 'Modded';
  } else if (/\b(?:zm|zombie|escape)\b|\b(?:zm|ze)_[a-z0-9_]+/i.test(norm)) {
    modeLabel = 'Zombie Escape';
    category = 'Modded';
  } else if (/\b(?:hvh|cheat|rage|nospread|rapidfire)\b/i.test(norm)) {
    modeLabel = 'HvH';
    category = 'Modded';
  } else if (/\b(?:dm|deathmatch|ffa|hsdm|warmup|aim_botz)\b|\bdm_[a-z0-9_]+|дм|разминка/i.test(norm)) {
    modeLabel = 'Deathmatch';
    category = 'Modded';
  } else if (/\b(?:awp\s*lego|awp\s*only|only\s*awp|noscope|scout)\b|\bawp_[a-z0-9_]+/i.test(norm)) {
    modeLabel = 'AWP / Sniper';
    category = 'Modded';
  } else if (/\b(?:fantasy|diablo|warcraft|wcs|rpg|mod|random\s*skills|superpower|maniac)\b|маньяк/i.test(norm)) {
    modeLabel = 'Modded';
    category = 'Modded';
  } else if (/\b(?:public|casual|classic|паблик|классик)\b/i.test(norm)) {
    modeLabel = 'Classic Public';
    category = 'Community';
  }

  if (hintCategory === 'competitive' && category === 'Community') {
    category = 'Competitive';
    if (modeLabel === 'Public') modeLabel = 'Competitive';
  } else if (hintCategory === 'modded' && category === 'Community') {
    category = 'Modded';
    if (modeLabel === 'Public') modeLabel = hasSkinsPlugin ? 'Custom Plugins' : 'Modded';
  }

  return {
    category,
    modeLabel,
    tickRate,
    hasPrime,
    hasSkinsPlugin,
  };
}

export function parseCs2VarqServerListHtml(
  html: string,
  hintCategory?: Cs2ServerCategory,
): Cs2ServerSummary[] {
  const chunks = html.split(/<li\s+class="srvLs-i"/i);
  if (chunks.length <= 1) return [];

  const servers: Cs2ServerSummary[] = [];
  const seenAddresses = new Set<string>();

  for (let i = 1; i < chunks.length; i++) {
    const tile = chunks[i];
    const idMatch = tile.match(/data-serverId=["'](\d+)["']/i);
    const serverId = idMatch?.[1];
    if (!serverId) continue;

    // Exclude legacy CS:GO-only servers when CS2 version tag/path isn't present
    const verMatch = tile.match(/class="srvLs-iVer"[^>]*>([\s\S]*?)<\/a>/i);
    const verText = verMatch ? stripTags(verMatch[1]).toUpperCase() : '';
    const hrefMatch = tile.match(/href="(\/en\/servers\/[^"]+)"/i);
    const hrefPath = hrefMatch?.[1] || '';
    if (verText && verText !== 'CS2' && !hrefPath.includes('/counter-strike-2/')) {
      continue;
    }
    if (hrefPath.includes('/counter-strike-go/') && verText !== 'CS2') {
      continue;
    }

    const nameMatch = tile.match(/class="srvLs-iName"[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i);
    const name = nameMatch ? stripTags(nameMatch[1]) : '';
    if (!name) continue;

    const addrMatch = tile.match(/class="srvLs-iAdrTbCTxt"[^>]*>\s*([^<\s]+:\d+)\s*<\/span>/i);
    const hrefAddrMatch = tile.match(
      /href="\/(?:en\/)?servers\/counter-strike-2\/(\d{1,3}(?:\.\d{1,3}){3}:\d+)"/i,
    );
    const addressRaw = addrMatch?.[1]?.trim() || hrefAddrMatch?.[1]?.trim() || '';
    const [ip = '', portRaw = '27015'] = addressRaw.split(':');
    const port = Number.parseInt(portRaw, 10) || 27015;
    if (!ip) continue;

    const address = `${ip}:${port}`;
    if (seenAddresses.has(address)) continue;
    seenAddresses.add(address);

    const curMatch = tile.match(/class="srvLs-iPlCur"[^>]*>\s*(\d[\d,]*)/i);
    const maxMatch = tile.match(/class="srvLs-iPlMax"[^>]*>\s*(\d[\d,]*)/i);
    const rawPlayers = curMatch ? Number.parseInt(curMatch[1].replace(/,/g, ''), 10) : 0;
    const maxPlayers = maxMatch ? Number.parseInt(maxMatch[1].replace(/,/g, ''), 10) : 0;

    const botMatch = tile.match(/class="srvLs-iPlBot"[^>]*>[\s\S]*?(\d+)/i);
    const bots = botMatch ? Number.parseInt(botMatch[1], 10) : undefined;

    const mapMatch = tile.match(/class="srvLs-iMap"[^>]*>([\s\S]*?)<\/a>/i);
    const mapName = (mapMatch ? stripTags(mapMatch[1]) : '') || 'de_mirage';
    const is247 = /class="srvLs-iMapOne"/i.test(tile);

    const deferImgMatch = tile.match(/data-deferImage=["']([^"']+)["']/i);
    const rawMapImg = deferImgMatch?.[1]?.trim();
    const mapImageUrl =
      rawMapImg && /^https?:\/\//i.test(rawMapImg) && !/cs2_icon_/i.test(rawMapImg)
        ? toProxiedVarqImageUrl(rawMapImg)
        : undefined;

    const geoMatch = tile.match(
      /class="srvLs-iGeo"[^>]*title="View [^"]*?([^"\s]+(?:\s+[^"\s]+)*) servers"[^>]*>[\s\S]*?([A-Z]{2})\s*<\/a>/i,
    );
    const geoSimpleMatch = tile.match(/class="srvLs-iGeo"[^>]*>[\s\S]*?([A-Z]{2})\s*<\/a>/i);
    const countryCode = geoMatch?.[2] ?? geoSimpleMatch?.[1];
    const regionLabel = geoMatch?.[1]
      ?.replace(/^(?:CS2\/CSGO|CS2|CSGO|Counter[\s-]?Strike\s*(?:2|GO)?)\s*/i, '')
      .trim();

    const online = !/srvLs-iOff/i.test(tile);
    const players = online ? rawPlayers : 0;

    const meta = classifyCs2ServerModeAndCategory(name, mapName, hintCategory);

    servers.push({
      id: `varq-cs2-${serverId}`,
      name,
      category: meta.category,
      rawTypeLabel: meta.category,
      modeLabel: meta.modeLabel,
      ip,
      port,
      address,
      connectCommand: `connect ${address}`,
      steamConnectUrl: `steam://run/730//+connect%20${address}`,
      countryCode,
      regionLabel,
      players,
      maxPlayers,
      bots,
      tickRate: meta.tickRate,
      mapName,
      mapImageUrl,
      is247,
      hasPrime: meta.hasPrime,
      hasSkinsPlugin: meta.hasSkinsPlugin,
      online,
      sourceUrl: `https://varq.net/en/servers/counter-strike-2/${address}`,
    });
  }

  return servers;
}

export function parseCs2VarqServerDetailHtml(
  html: string,
  fallback?: Partial<Cs2ServerSummary>,
): Omit<Cs2ServerDetail, 'players' | 'playersMeta'> {
  const titleMatch = html.match(/class="sPg-ttlNm"[^>]*>([\s\S]*?)<\/span>/i);
  const name = (titleMatch ? stripTags(titleMatch[1]) : '') || fallback?.name || 'CS2 Server';

  const idMatch = html.match(/report\?server=(\d+)-/i);
  const id = fallback?.id || (idMatch ? `varq-cs2-${idMatch[1]}` : 'varq-cs2-0');

  const adrMatch = html.match(/class="sPg-adrText"[^>]*>\s*([^<\s]+:\d+)\s*<\/span>/i);
  const addressRaw = adrMatch?.[1]?.trim() || fallback?.address || '';
  const [ip = fallback?.ip ?? '', portStr = String(fallback?.port ?? 27015)] = addressRaw.split(':');
  const port = Number.parseInt(portStr, 10) || fallback?.port || 27015;
  const address = ip ? `${ip}:${port}` : addressRaw;

  const online = /class="sPg-st sPg-st-1"|class="candypxText-txt"[^>]*>\s*ONLINE\s*</i.test(html);

  const playersMatch = html.match(
    /Players amount[\s\S]*?class="sPg-vrVal"[^>]*>\s*<b>\s*(\d[\d,]*)\s*<\/b>\s*\/\s*(\d[\d,]*)/i,
  );
  const rawDetailPlayers = playersMatch
    ? Number.parseInt(playersMatch[1].replace(/,/g, ''), 10)
    : (fallback?.players ?? 0);
  const players = online ? rawDetailPlayers : 0;
  const maxPlayers = playersMatch
    ? Number.parseInt(playersMatch[2].replace(/,/g, ''), 10)
    : (fallback?.maxPlayers ?? 0);

  const mapMatch = html.match(
    /Current map[\s\S]*?class="candypxText-txt"[^>]*>\s*([\s\S]*?)\s*<\/span>/i,
  );
  const rawMapName = mapMatch ? stripTags(mapMatch[1]) : '';
  const mapName =
    rawMapName && !/^\d+$/.test(rawMapName) ? rawMapName : (fallback?.mapName || 'de_mirage');

  const mapBgMatch = html.match(/https?:\/\/static\d*\.varq\.net\/map\/[^"'\s)]+\.(?:jpg|jpeg|png|webp)/i);
  const mapImageUrl = mapBgMatch?.[0]
    ? toProxiedVarqImageUrl(mapBgMatch[0])
    : fallback?.mapImageUrl;

  const versionMatch = html.match(/Version[\s\S]{0,180}?class="candypxText-txt"[^>]*>\s*([\s\S]*?)\s*<\/span>/i);
  const versionLabel = (versionMatch ? stripTags(versionMatch[1]) : '') || 'CS2';

  const gameRankMatch = html.match(/Game rank[\s\S]{0,240}?(?<!&)#(?:\s|<[^>]+>)*(\d[\d,]*)/i);
  const versionRankMatch = html.match(/Rank by version[\s\S]{0,240}?(?<!&)#(?:\s|<[^>]+>)*(\d[\d,]*)/i);
  const countryRankMatch = html.match(/Rank by country[\s\S]{0,240}?(?<!&)#(?:\s|<[^>]+>)*(\d[\d,]*)/i);
  const globalRank = gameRankMatch ? `#${gameRankMatch[1]}` : undefined;
  const versionRank = versionRankMatch ? `#${versionRankMatch[1]}` : undefined;
  const countryRank = countryRankMatch ? `#${countryRankMatch[1]}` : undefined;

  const hourlyPop24h = parseVarqHourlySeries(html) ?? fallback?.hourlyPop24h;
  const peak24h =
    hourlyPop24h && hourlyPop24h.length > 0
      ? Math.max(...hourlyPop24h.map((p) => p.players), players)
      : fallback?.peak24h;

  const moreDescMatch = html.match(/class="sPg-mnInfITxtMorContent[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const shortDescMatch = html.match(/class="sPg-mnInfITxt"[^>]*>([\s\S]*?)<\/p>/i);
  const rawBioHtml = moreDescMatch?.[1] || shortDescMatch?.[1] || '';
  const bio = rawBioHtml
    ? htmlToCleanMultilineText(
        rawBioHtml.replace(/<span[^>]*class="sPg-mnInfITxtMor"[\s\S]*$/i, ''),
      )
    : '';

  const links: Array<{ label: string; url: string; host?: string }> = [];
  const seenUrls = new Set<string>();
  const addLink = (label: string, rawUrl: string) => {
    try {
      let cleanUrl = decodeHtmlEntities(rawUrl.trim());
      if (cleanUrl.startsWith('/en/external?') || cleanUrl.startsWith('/external?')) {
        const parsed = new URL(`https://varq.net${cleanUrl}`);
        const target = parsed.searchParams.get('u');
        if (target) cleanUrl = target;
      }
      if (!/^https?:\/\//i.test(cleanUrl)) return;
      const normalizedKey = cleanUrl.replace(/\/+$/, '').toLowerCase();
      if (seenUrls.has(normalizedKey)) return;
      seenUrls.add(normalizedKey);
      const parsedHost = new URL(cleanUrl).hostname.replace(/^www\./, '');
      links.push({
        label: label || parsedHost,
        url: cleanUrl,
        host: parsedHost,
      });
    } catch {
      // ignore invalid URL
    }
  };

  const infoItemRegex =
    /<h4[^>]*class="sPg-mnInfITtl"[^>]*>([\s\S]*?)<\/h4>[\s\S]*?<a[^>]*class="sPg-mnInfILk"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let im: RegExpExecArray | null;
  while ((im = infoItemRegex.exec(html)) !== null) {
    addLink(stripTags(im[1]), im[2]);
  }
  for (const urlMatch of bio.matchAll(/https?:\/\/[^\s<>)"']+/gi)) {
    const u = urlMatch[0].replace(/[.,;!?]+$/, '');
    const label = /discord\.gg|discord\.com/i.test(u) ? 'Discord Invite' : 'Server Link';
    addLink(label, u);
  }

  const meta = classifyCs2ServerModeAndCategory(
    `${name}\n${bio}`,
    mapName,
    fallback?.category?.toLowerCase() as Cs2ServerCategory | undefined,
  );

  const server: Cs2ServerSummary = {
    id,
    name,
    category: fallback?.category ?? meta.category,
    rawTypeLabel: fallback?.rawTypeLabel ?? meta.category,
    modeLabel: fallback?.modeLabel && fallback.modeLabel !== 'Public' ? fallback.modeLabel : meta.modeLabel,
    ip,
    port,
    address,
    connectCommand: address ? `connect ${address}` : '',
    steamConnectUrl: address ? `steam://run/730//+connect%20${address}` : '',
    countryCode: fallback?.countryCode,
    regionLabel: fallback?.regionLabel,
    players,
    maxPlayers,
    bots: fallback?.bots,
    peak24h,
    hourlyPop24h,
    tickRate: meta.tickRate ?? fallback?.tickRate,
    mapName,
    mapImageUrl,
    is247: fallback?.is247,
    hasPrime: meta.hasPrime || fallback?.hasPrime,
    hasSkinsPlugin: meta.hasSkinsPlugin || fallback?.hasSkinsPlugin,
    online,
    sourceUrl: address
      ? `https://varq.net/en/servers/counter-strike-2/${address}`
      : 'https://varq.net/en/servers/counter-strike-2/version:cs2',
  };

  return {
    server,
    bio: bio || 'No custom server bio, rules, or plugin notes were published by the administrator.',
    versionLabel,
    globalRank,
    versionRank,
    countryRank,
    mapImageUrl,
    links,
  };
}

export function mergeUniqueCs2Servers(
  existing: Cs2ServerSummary[],
  incoming: Cs2ServerSummary[],
  query = '',
): Cs2ServerSummary[] {
  const byAddress = new Map<string, Cs2ServerSummary>();

  for (const srv of existing) {
    byAddress.set(srv.address, srv);
  }

  for (const srv of incoming) {
    const prev = byAddress.get(srv.address);
    if (!prev) {
      byAddress.set(srv.address, srv);
      continue;
    }

    byAddress.set(srv.address, {
      ...prev,
      ...srv,
      category:
        srv.category !== 'Community'
          ? srv.category
          : prev.category,
      modeLabel:
        srv.modeLabel !== 'Public'
          ? srv.modeLabel
          : prev.modeLabel,
      mapImageUrl: srv.mapImageUrl || prev.mapImageUrl,
      hourlyPop24h: srv.hourlyPop24h?.length ? srv.hourlyPop24h : prev.hourlyPop24h,
      peak24h: Math.max(prev.peak24h ?? 0, srv.peak24h ?? 0, srv.players) || undefined,
      players: srv.online ? srv.players : 0,
    });
  }

  const all = [...byAddress.values()];
  const qNorm = normalizeMixedScriptText(query.trim());
  if (!qNorm) {
    return all.sort((a, b) => b.players - a.players);
  }
  const tokens = qNorm.split(/\s+/).filter(Boolean);

  return all.sort((a, b) => {
    const aName = normalizeMixedScriptText(`${a.name} ${a.mapName}`);
    const bName = normalizeMixedScriptText(`${b.name} ${b.mapName}`);
    const aPhrase = aName.includes(qNorm) ? 2 : tokens.every((t) => aName.includes(t)) ? 1 : 0;
    const bPhrase = bName.includes(qNorm) ? 2 : tokens.every((t) => bName.includes(t)) ? 1 : 0;
    if (aPhrase !== bPhrase) return bPhrase - aPhrase;
    return b.players - a.players;
  });
}

export function filterAndSortCs2Servers(
  servers: Cs2ServerSummary[],
  category: Cs2ServerCategory,
  query: string,
): Cs2ServerSummary[] {
  const qNorm = normalizeMixedScriptText(query.trim());
  const tokens = qNorm.split(/\s+/).filter(Boolean);

  const filtered = servers.filter((srv) => {
    if (category === 'competitive' && srv.category !== 'Competitive') return false;
    if (category === 'community' && srv.category !== 'Community') return false;
    if (category === 'modded' && srv.category !== 'Modded') return false;
    if (tokens.length === 0) return true;

    const haystack = normalizeMixedScriptText(
      [
        srv.name,
        srv.address,
        srv.mapName,
        srv.modeLabel,
        srv.regionLabel ?? '',
        srv.countryCode ?? '',
        srv.tickRate ?? '',
        srv.hasPrime ? 'prime' : '',
        srv.hasSkinsPlugin ? 'skins ws knife' : '',
      ].join(' '),
    );
    return tokens.every((tok) => haystack.includes(tok));
  });

  return mergeUniqueCs2Servers([], filtered, query);
}
