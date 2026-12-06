import { decodeHtmlEntities } from './accountForensics.ts';
import type {
  RustServerCategory,
  RustServerDetail,
  RustServerHourlyPoint,
  RustServerPlayer,
  RustServerSummary,
  RustServerTypeLabel,
  RustServerWipeEntry,
} from '../types/rust.ts';

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const WEEKDAY_SHORT_MAP: Record<string, string> = {
  mon: 'Monday',
  monday: 'Monday',
  tue: 'Tuesday',
  tues: 'Tuesday',
  tuesday: 'Tuesday',
  wed: 'Wednesday',
  wednesday: 'Wednesday',
  thu: 'Thursday',
  thur: 'Thursday',
  thurs: 'Thursday',
  thursday: 'Thursday',
  fri: 'Friday',
  friday: 'Friday',
  sat: 'Saturday',
  saturday: 'Saturday',
  sun: 'Sunday',
  sunday: 'Sunday',
};

export function mapJustWipedTypeToCategory(rawType: string): RustServerTypeLabel {
  const normalized = rawType.trim().toLowerCase();
  if (normalized === 'official') return 'Official';
  if (normalized === 'modded') return 'Modded';
  return 'Community';
}

export function normalizeMixedScriptText(input: string): string {
  const map: Record<string, string> = {
    а: 'a',
    в: 'b',
    е: 'e',
    ё: 'e',
    к: 'k',
    м: 'm',
    н: 'h',
    о: 'o',
    р: 'p',
    с: 'c',
    т: 't',
    у: 'y',
    х: 'x',
  };
  return input
    .toLowerCase()
    .replace(/[авеёкмнорстух]/g, (ch) => map[ch] ?? ch);
}

export function classifyVarqServerCategory(
  name: string,
  hintCategory?: RustServerCategory,
): RustServerTypeLabel {
  const isModded =
    /(?:\bmodded\b|\b(?:[2-9]|1\d+|100)x\b|\bx(?:[2-9]|1\d+|100)\b|\bvanilla\+|2x2\b|\bloot\+|\bkits\b|\btp\b|\bbgrade\b|\bno[\s-]?bp\b|\baimtrain\b|\bbedwars\b|\bcreative\b|\barena\b|\bsandbox\b|\bbattlefield\b|\bpve\b)/i.test(
      name,
    );

  if (isModded) {
    return 'Modded';
  }

  const isOfficialNetwork =
    (/\b(facepunch|official)\b/i.test(name) &&
      !/\b(unofficial|non[\s-]?official|not official)\b/i.test(name)) ||
    /\b(rustafied(?:\.com)?|rustoria(?:\.co)?|rusty\s*moose|rusticated(?:\.com)?)\b/i.test(name) ||
    /reddit\.com\/r\/playrust/i.test(name);

  if (hintCategory === 'official' || isOfficialNetwork) {
    return 'Official';
  }
  if (hintCategory === 'modded') return 'Modded';
  return 'Community';
}

export function extractRustTitleMetadata(text: string): {
  rate?: string;
  groupLimit?: string;
  wipeCycle?: string;
  wipeDay?: string;
} {
  const rateMatch =
    text.match(/\b((?:100|[1-9]\d?)x)\b/i) ?? text.match(/\b(x(?:100|[1-9]\d?))\b/i);
  const rate = rateMatch ? rateMatch[1].toLowerCase().replace(/^x(\d+)$/, '$1x') : undefined;

  let groupLimit: string | undefined;
  if (/solo\s*\/\s*duo\s*\/\s*trio\s*\/\s*quad/i.test(text)) groupLimit = 'Quad';
  else if (/solo\s*\/\s*duo\s*\/\s*trio/i.test(text)) groupLimit = 'Trio';
  else if (/solo\s*\/\s*duo/i.test(text)) groupLimit = 'Duo';
  else {
    const maxMatch = text.match(/\bmax\s*(\d+)\b/i);
    if (maxMatch) groupLimit = `Max ${maxMatch[1]}`;
    else if (/\bno\s*limit\b|\bnolimit\b|лимит команды:\s*нет/i.test(text)) groupLimit = 'No Limit';
    else if (/\bsolo\s*only\b|\(solo\)/i.test(text)) groupLimit = 'Solo';
  }

  let wipeCycle: string | undefined;
  if (/\bmonthly\b|\blong\b|каждый месяц/i.test(text)) wipeCycle = 'Monthly';
  else if (/\bbi[\s-]?weekly\b|каждые\s+две\s+недели|раз\s+в\s+2\s+недели/i.test(text)) {
    wipeCycle = 'Bi-weekly';
  } else if (
    /\bweekly\b|\bmondays?\b|\bfriday\b|\bthursday\b|каждую\s+(?:неделю|пятницу|четверг|среду|субботу|воскресенье)|каждый\s+(?:понедельник|вторник)/i.test(
      text,
    )
  ) {
    wipeCycle = 'Weekly';
  }

  let wipeDay = extractWipeDayFromText(text);
  if (!wipeDay) {
    const ruWeekdays: Array<[RegExp, string]> = [
      [/понедельник/i, 'Monday'],
      [/вторник/i, 'Tuesday'],
      [/сред[ау]/i, 'Wednesday'],
      [/четверг/i, 'Thursday'],
      [/пятниц[ау]/i, 'Friday'],
      [/суббот[ау]/i, 'Saturday'],
      [/воскресень/i, 'Sunday'],
    ];
    for (const [rx, day] of ruWeekdays) {
      if (rx.test(text)) {
        wipeDay = day;
        break;
      }
    }
  }

  if (!wipeDay) {
    const dateWipeMatch = normalizeMixedScriptText(text).match(
      /(?:wipe|baйп|вайп)\s*(\d{1,2}\.\d{1,2})/i,
    );
    if (dateWipeMatch) wipeDay = `Wiped ${dateWipeMatch[1]}`;
  }

  return { rate, groupLimit, wipeCycle, wipeDay };
}

function parseDayMonthScore(label?: string): number {
  if (!label) return 0;
  const m = label.match(/(\d{1,2})\.(\d{1,2})/);
  if (!m) return 0;
  const day = Number.parseInt(m[1], 10);
  const month = Number.parseInt(m[2], 10);
  if (!Number.isFinite(day) || !Number.isFinite(month)) return 0;
  return month * 100 + day;
}

function mergeTwoRustServers(prev: RustServerSummary, srv: RustServerSummary): RustServerSummary {
  const prevIsJw = /^\d+$/.test(prev.id);
  const nextIsJw = /^\d+$/.test(srv.id);

  if (prevIsJw !== nextIsJw) {
    const jw = prevIsJw ? prev : srv;
    const varq = prevIsJw ? srv : prev;

    // Varq tracks real-time A2S player counts & caps more frequently than Just-Wiped list tiles
    const jwCapStuck = jw.players === 750 && varq.players > 0 && varq.players !== 750;
    const varqHigherCap = varq.maxPlayers > jw.maxPlayers && varq.online;
    const varqHasMoreLive = varq.online && varq.players > jw.players;
    const jwOfflineVarqOnline = !jw.online && varq.online;
    const useVarqPop = jwCapStuck || varqHigherCap || varqHasMoreLive || jwOfflineVarqOnline;

    const varqWipeScore = parseDayMonthScore(varq.wipeDay || varq.name);
    const jwWipeScore = parseDayMonthScore(jw.wipeDay || jw.name);
    const preferVarqWipe = varqWipeScore > jwWipeScore;

    const mergedPlayers = useVarqPop ? varq.players : jw.players;
    const mergedMax = useVarqPop && varq.maxPlayers > 0 ? varq.maxPlayers : Math.max(jw.maxPlayers, varq.maxPlayers);
    const mergedPeak = Math.max(jw.peak24h ?? 0, varq.peak24h ?? 0, mergedPlayers) || undefined;

    return {
      ...jw,
      name: preferVarqWipe ? varq.name : jw.name,
      online: varq.online || jw.online,
      players: (varq.online || jw.online) ? mergedPlayers : 0,
      maxPlayers: mergedMax,
      peak24h: mergedPeak,
      hourlyPop24h: varq.hourlyPop24h?.length ? varq.hourlyPop24h : jw.hourlyPop24h,
      wipeDay: preferVarqWipe ? (varq.wipeDay ?? jw.wipeDay) : (jw.wipeDay ?? varq.wipeDay),
      wipeCycle: jw.wipeCycle ?? varq.wipeCycle,
      rate: jw.rate ?? varq.rate,
      groupLimit: jw.groupLimit ?? varq.groupLimit,
      mapName: jw.mapName !== 'Procedural Map' ? jw.mapName : varq.mapName,
    };
  }

  // Same source: keep whichever is online / fresher higher live count, preserving hourly series
  if (srv.online && (!prev.online || srv.players >= prev.players)) {
    return {
      ...srv,
      hourlyPop24h: srv.hourlyPop24h?.length ? srv.hourlyPop24h : prev.hourlyPop24h,
      peak24h: Math.max(srv.peak24h ?? 0, prev.peak24h ?? 0, srv.players) || undefined,
    };
  }
  if (!prev.hourlyPop24h?.length && srv.hourlyPop24h?.length) {
    return {
      ...prev,
      hourlyPop24h: srv.hourlyPop24h,
      peak24h: Math.max(prev.peak24h ?? 0, srv.peak24h ?? 0, prev.players) || undefined,
    };
  }
  return prev;
}

export function mergeUniqueRustServers(
  existing: RustServerSummary[],
  incoming: RustServerSummary[],
  query = '',
): RustServerSummary[] {
  const byAddress = new Map<string, RustServerSummary>();

  const upsert = (srv: RustServerSummary) => {
    const key = srv.address || srv.id;
    const prev = byAddress.get(key);
    if (!prev) {
      byAddress.set(key, srv);
      return;
    }
    byAddress.set(key, mergeTwoRustServers(prev, srv));
  };

  for (const srv of existing) upsert(srv);
  for (const srv of incoming) upsert(srv);

  return sortRustServersByRelevanceAndPop(Array.from(byAddress.values()), query);
}

export function stripTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

export function htmlToCleanMultilineText(html: string): string {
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

export function extractWipeDayFromText(text?: string, isoTimestamp?: string): string | undefined {
  if (isoTimestamp) {
    const dt = new Date(isoTimestamp);
    if (!Number.isNaN(dt.getTime())) {
      return WEEKDAY_NAMES[dt.getUTCDay()];
    }
  }
  if (!text) return undefined;
  const match = text.match(
    /\b(monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat|sunday|sun)\b/i,
  );
  if (match) {
    return WEEKDAY_SHORT_MAP[match[1].toLowerCase()];
  }
  return undefined;
}

export function normalizeWipeDayLabel(raw?: string): string | undefined {
  if (!raw) return undefined;
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (!clean || /no schedule found|unknown/i.test(clean)) return undefined;
  const matchedDays = [
    ...clean.matchAll(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/gi),
  ].map((m) => m[1][0].toUpperCase() + m[1].slice(1).toLowerCase());
  if (matchedDays.length === 1) return matchedDays[0];
  if (matchedDays.length > 1) {
    return matchedDays.map((d) => d.slice(0, 3)).join(', ');
  }
  return clean;
}

export function parseJustWipedSparkline24h(
  tileHtml: string,
  players: number,
  maxPlayers: number,
  peak24h?: number,
): RustServerHourlyPoint[] | undefined {
  const lineMatch = tileHtml.match(/class=['"]spark__line['"][^>]*d=['"]([^'"]+)['"]/i);
  if (!lineMatch) return undefined;
  const coords = [...lineMatch[1].matchAll(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g)];
  if (coords.length < 4) return undefined;

  const scaleTop = Math.max(maxPlayers || 0, peak24h || 0, players || 0, 1);
  const len = coords.length;
  return coords.map((pt, idx) => {
    const y = Number.parseFloat(pt[2]);
    const clampedY = Math.max(0, Math.min(36, y));
    const estPlayers = Math.max(0, Math.round(((36 - clampedY) / 36) * scaleTop));
    const hourOffset = idx - (len - 1);
    return {
      hourOffset,
      label: hourOffset === 0 ? 'Now' : `${hourOffset}h`,
      players: estPlayers,
    };
  });
}

export function parseJustWipedServerListHtml(html: string): RustServerSummary[] {
  const chunks = html.split(/<article\s+class=['"]server-tile\b/gi);
  if (chunks.length <= 1) return [];

  const servers: RustServerSummary[] = [];
  const seenIds = new Set<string>();

  for (let i = 1; i < chunks.length; i++) {
    const tile = chunks[i];
    const idMatch = tile.match(/href=["']\/rust_servers\/(\d+)["']/i);
    if (!idMatch) continue;
    const id = idMatch[1];
    if (seenIds.has(id)) continue;

    const nameMatch =
      tile.match(/class=["']server-tile__name["'][^>]*title=["']([^"']+)["']/i) ??
      tile.match(/class=["']server-tile__name["'][^>]*>([^<]+)</i);
    const name = decodeHtmlEntities((nameMatch?.[1] ?? `Rust Server #${id}`).trim());

    const addrMatch = tile.match(/<code>\s*([^<\s]+:\d+)\s*<\/code>/i);
    const addressRaw = addrMatch?.[1]?.trim() ?? '';
    const [ip = '', portRaw = '28015'] = addressRaw.split(':');
    const port = Number.parseInt(portRaw, 10) || 28015;
    if (!ip) continue;

    const specs: Record<string, string> = {};
    const specRegex = /<dt>\s*([^<]+)\s*<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/gi;
    let specMatch: RegExpExecArray | null;
    while ((specMatch = specRegex.exec(tile)) !== null) {
      const key = stripTags(specMatch[1]).toLowerCase();
      const val = stripTags(specMatch[2]);
      specs[key] = val;
    }

    const rawTypeLabel = specs['type'] || 'Vanilla';
    const category = mapJustWipedTypeToCategory(rawTypeLabel);

    const rateRaw = specs['rate'];
    const rate = rateRaw && !/unknown|^[–-]$/i.test(rateRaw) ? rateRaw : undefined;

    const groupRaw = specs['group'];
    const groupLimit = groupRaw && !/unknown|^[–-]$/i.test(groupRaw) ? groupRaw : undefined;

    const mapName = specs['map'] && !/^[–-]$/.test(specs['map']) ? specs['map'] : 'Procedural Map';

    const scoreMatch = specs['score']?.match(/(\d+)\s*%/);
    const scorePct = scoreMatch ? Number.parseInt(scoreMatch[1], 10) : undefined;

    const countryMatch =
      tile.match(/class=['"]server-tile__geo['"][^>]*>[\s\S]*?<\/img>|flags_s\/([A-Z]{2})/i) ??
      tile.match(/server-tile__geo['"][^>]*>[\s\S]*?([A-Z]{2})\s*<\/span>/i);
    const countryFlagMatch = tile.match(/flags_s\/([A-Z]{2})-/i);
    const countryTextMatch = tile.match(/class=['"]server-tile__geo['"][\s\S]*?>\s*([A-Z]{2})\s*<\/span>/i);
    const countryCode = countryFlagMatch?.[1] ?? countryTextMatch?.[1] ?? countryMatch?.[1];

    const subMatch = tile.match(/class=['"]server-tile__sub['"][^>]*>([\s\S]*?)<\/span>/i);
    const regionLabel = subMatch ? stripTags(subMatch[1]) : undefined;

    const commMatch = tile.match(/class=["']server-tile__community["'][^>]*>([\s\S]*?)<\/a>/i);
    const communityName = commMatch
      ? stripTags(commMatch[1]).replace(/\s*·\s*\d+\s+servers?$/i, '').trim()
      : undefined;

    const playersMatch = tile.match(
      /class=['"]server-tile__count['"][^>]*>\s*(\d[\d,]*)\s*<small>\s*\/\s*(\d[\d,]*)\s*<\/small>/i,
    );
    const rawPlayers = playersMatch ? Number.parseInt(playersMatch[1].replace(/,/g, ''), 10) : 0;
    const maxPlayers = playersMatch
      ? Number.parseInt(playersMatch[2].replace(/,/g, ''), 10)
      : 0;

    const peakMatch = tile.match(/peak\s+(\d[\d,]*)/i);
    const peak24h = peakMatch ? Number.parseInt(peakMatch[1].replace(/,/g, ''), 10) : undefined;

    const hasOfflineLabel = /server-tile__label--offline/i.test(tile);
    const online = !hasOfflineLabel && (/server-tile__label--live/i.test(tile) || rawPlayers > 0);
    const players = online ? rawPlayers : 0;

    const fpsMatch = tile.match(/class=['"]server-tile__fps['"][^>]*>\s*FPS\s*(\d+)/i);
    const fps = fpsMatch ? Number.parseInt(fpsMatch[1], 10) : undefined;

    const cycleMatch = tile.match(/class=['"]server-tile__cycle-text['"][^>]*>([\s\S]*?)<\/span>\s*<\/div>/i);
    const cycleText = cycleMatch ? stripTags(cycleMatch[1]) : '';
    const cycleParts = cycleText.split('·').map((s) => s.trim()).filter(Boolean);
    const rawCycle = cycleParts[0] || undefined;
    const wipeCycle = rawCycle && !/no schedule found|unknown/i.test(rawCycle) ? rawCycle : undefined;
    const wipeTimeUtc = cycleParts.length > 1 ? cycleParts.slice(1).join(' · ') : undefined;

    const weekJsonMatch = tile.match(/data-local-week=['"]([^'"]+)['"]/i);
    let nextWipeIso: string | undefined;
    if (weekJsonMatch) {
      try {
        const parsedDates = JSON.parse(decodeHtmlEntities(weekJsonMatch[1])) as string[];
        if (Array.isArray(parsedDates) && parsedDates[0]) {
          const parsedTime = Date.parse(parsedDates[0]);
          if (Number.isFinite(parsedTime) && parsedTime >= Date.now() - 3_600_000) {
            nextWipeIso = parsedDates[0];
          }
        }
      } catch {
        // ignore JSON parse issues
      }
    }

    const wipeAriaMatch = tile.match(/aria-label=['"]Wipes on ([^('"]+)/i);
    const wipeDay =
      normalizeWipeDayLabel(wipeAriaMatch?.[1]) ||
      extractWipeDayFromText(cycleText, nextWipeIso) ||
      extractWipeDayFromText(name);

    const nextMatch = tile.match(/class=['"]server-tile__next['"][^>]*>([\s\S]*?)<\/span>/i);
    const nextWipeRaw = nextMatch
      ? stripTags(nextMatch[1]).replace(/^Next\s*/i, '').replace(/\s*·\s*estimated$/i, '').trim()
      : undefined;
    const nextWipeLabel =
      nextWipeRaw && !/^[–-]$/.test(nextWipeRaw) && !/ago|-\d+/i.test(nextWipeRaw)
        ? nextWipeRaw
        : undefined;

    const hourlyPop24h = parseJustWipedSparkline24h(tile, players, maxPlayers, peak24h);

    seenIds.add(id);
    servers.push({
      id,
      name,
      category,
      rawTypeLabel,
      ip,
      port,
      address: `${ip}:${port}`,
      connectCommand: `client.connect ${ip}:${port}`,
      steamConnectUrl: `steam://run/252490//+connect%20${ip}:${port}`,
      countryCode,
      regionLabel,
      communityName,
      players,
      maxPlayers,
      peak24h,
      hourlyPop24h,
      fps,
      rate,
      groupLimit,
      mapName,
      scorePct,
      online,
      wipeCycle,
      wipeDay,
      wipeTimeUtc,
      nextWipeLabel,
      nextWipeIso,
      sourceUrl: `https://just-wiped.net/rust_servers/${id}`,
    });
  }

  return servers;
}

export function parseJustWipedServerDetailHtml(
  html: string,
  fallback?: Partial<RustServerSummary>,
): Omit<RustServerDetail, 'players' | 'playersMeta'> {
  const titleMatch = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const nameFromTitle = html.match(/<title>([^<]+?)\s*::\s*Just Wiped<\/title>/i)?.[1];
  const name =
    (titleMatch ? stripTags(titleMatch[1]) : '') ||
    (nameFromTitle ? decodeHtmlEntities(nameFromTitle.trim()) : '') ||
    fallback?.name ||
    'Rust Server';

  const idMatch =
    html.match(/data-live=['"](\d+)['"]/i) ??
    html.match(/\/rust_servers\/(\d+)/i);
  const id = idMatch?.[1] ?? fallback?.id ?? '0';

  const ipPortMatch =
    html.match(/class=['"]sh-ip['"][^>]*>\s*([^<\s]+:\d+)\s*<\/span>/i) ??
    html.match(/steam:\/\/run\/252490\/\/\+connect%20([^\s"']+:\d+)/i);
  const addressRaw = ipPortMatch?.[1]?.trim() || fallback?.address || '';
  const [ip = fallback?.ip ?? '', portStr = String(fallback?.port ?? 28015)] = addressRaw.split(':');
  const port = Number.parseInt(portStr, 10) || fallback?.port || 28015;

  const onlineAttrMatch = html.match(/data-online=['"](true|false)['"]/i);
  const online = onlineAttrMatch
    ? onlineAttrMatch[1].toLowerCase() === 'true'
    : Boolean(fallback?.online);

  const playersMatch = html.match(
    /data-live-field=['"]players['"][^>]*>\s*(\d[\d,]*)\s*<\/span>\s*<small[^>]*data-live-field=['"]max['"][^>]*>\s*\/\s*(\d[\d,]*)/i,
  );
  const rawDetailPlayers = playersMatch
    ? Number.parseInt(playersMatch[1].replace(/,/g, ''), 10)
    : (fallback?.players ?? 0);
  const players = online ? rawDetailPlayers : 0;
  const maxPlayers = playersMatch
    ? Number.parseInt(playersMatch[2].replace(/,/g, ''), 10)
    : (fallback?.maxPlayers ?? 0);

  const queueMatch = html.match(/data-live-field=['"]queue['"][^>]*>\s*(\d[\d,]*)\s*<\/(?:b|span)>/i);
  const queue = queueMatch ? Number.parseInt(queueMatch[1].replace(/,/g, ''), 10) : fallback?.queue;

  const lastWipeValMatch = html.match(/data-live-field=['"]wiped-value['"][^>]*>([\s\S]*?)<\/(?:span|b|div)>/i);
  const lastWipeAtMatch = html.match(
    /data-live-field=["']wiped-at["'][^>]*datetime=["']([^"']+)["'][^>]*>([\s\S]*?)<\/time>/i,
  );
  const lastWipeValText = lastWipeValMatch ? stripTags(lastWipeValMatch[1]) : '';
  const lastWipeLabel = lastWipeValText ? `${lastWipeValText} ago` : undefined;
  const lastWipeIso = lastWipeAtMatch?.[1] ?? undefined;
  const lastWipeAt = lastWipeAtMatch ? stripTags(lastWipeAtMatch[2]) : undefined;

  const nextWipeValMatch = html.match(/data-live-field=['"]next-value['"][^>]*>([\s\S]*?)<\/(?:b|span|div)>/i);
  const nextWipeWinMatch = html.match(/data-live-field=['"]next-window['"][^>]*>([\s\S]*?)<\/span>\s*<span class=["']trust/i);
  const rawNextLabel = nextWipeValMatch ? stripTags(nextWipeValMatch[1]) : '';
  const nextWipeLabel =
    rawNextLabel && !/ago|-\d+/i.test(rawNextLabel)
      ? rawNextLabel
      : fallback?.nextWipeLabel;
  const nextWipeWindow = nextWipeWinMatch ? stripTags(nextWipeWinMatch[1]) : undefined;

  const cycleValMatch = html.match(/class=['"]sh-fig sh-fig--cycle['"][\s\S]*?<b[^>]*>([^<]+)<\/b>/i);
  const wipeCycle = cycleValMatch ? stripTags(cycleValMatch[1]) : fallback?.wipeCycle;

  // About / Bio
  const aboutMatch = html.match(/id=['"]about-body['"][^>]*>([\s\S]*?)<\/div>\s*<button/i) ??
    html.match(/id=['"]about-body['"][^>]*>([\s\S]*?)<\/div>/i);
  const bio = aboutMatch ? htmlToCleanMultilineText(aboutMatch[1]) : '';

  // Contacts & Links
  const links: Array<{ label: string; url: string; host?: string }> = [];
  const seenUrls = new Set<string>();
  const contactSectionMatch = html.match(/id=['"]contact['"][\s\S]*?<\/section>/i);
  if (contactSectionMatch) {
    const linkRegex = /<a[^>]+href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let lm: RegExpExecArray | null;
    while ((lm = linkRegex.exec(contactSectionMatch[0])) !== null) {
      const url = decodeHtmlEntities(lm[1].trim());
      if (seenUrls.has(url)) continue;
      seenUrls.add(url);
      const labelMatch = lm[2].match(/contact-way__t['"][^>]*>([^<]+)</i);
      const hostMatch = lm[2].match(/contact-way__host['"][^>]*>([^<]+)</i);
      links.push({
        label: labelMatch ? stripTags(labelMatch[1]) : stripTags(lm[2]) || url,
        url,
        host: hostMatch ? stripTags(hostMatch[1]) : undefined,
      });
    }
  }

  // Current Map
  const mapSectionMatch = html.match(/id=['"]h-map['"][\s\S]*?<\/section>/i);
  let mapImageUrl: string | undefined;
  let mapName = fallback?.mapName || 'Procedural Map';
  let mapSize: string | undefined;
  if (mapSectionMatch) {
    const imgMatch = mapSectionMatch[0].match(/<img[^>]+src=["']([^"']+)["']/i);
    mapImageUrl = imgMatch?.[1];
    const mNameMatch = mapSectionMatch[0].match(/class=['"]map-card__name['"][^>]*>([^<]+)</i);
    if (mNameMatch) mapName = stripTags(mNameMatch[1]);
    const mMetaMatch = mapSectionMatch[0].match(/class=['"]map-card__meta['"][^>]*>([\s\S]*?)<\/span>/i);
    if (mMetaMatch) {
      const sizeNum = stripTags(mMetaMatch[1]).match(/^([\d,]+)/);
      if (sizeNum) mapSize = sizeNum[1];
    }
  }

  // Facts table (`Wipe cycle`, `Type`, `Rate`, `Group`, `Country`)
  const facts: Record<string, string> = {};
  const factsMatch = html.match(/class=['"]kv server-facts['"][\s\S]*?<\/table>/i);
  if (factsMatch) {
    const rowRegex = /<th[^>]*>([\s\S]*?)<\/th>\s*<td[^>]*>([\s\S]*?)<\/td>/gi;
    let rm: RegExpExecArray | null;
    while ((rm = rowRegex.exec(factsMatch[0])) !== null) {
      facts[stripTags(rm[1]).toLowerCase()] = stripTags(rm[2]);
    }
  }

  const rawTypeLabel = facts['type'] || fallback?.rawTypeLabel || 'Vanilla';
  const category = fallback?.category ?? mapJustWipedTypeToCategory(rawTypeLabel);
  const rate = facts['rate'] || fallback?.rate;
  const groupLimit = facts['group'] || fallback?.groupLimit;

  // Details table (Rank, First seen, Last seen)
  let globalRank: string | undefined;
  let regionRank: string | undefined;
  let countryRank: string | undefined;
  let firstSeen: string | undefined;
  let lastSeen: string | undefined;

  const detailsMatch = html.match(/id=['"]h-details['"][\s\S]*?<\/section>/i);
  if (detailsMatch) {
    const gMatch = detailsMatch[0].match(/Global\s+(\d[\d,]*)/i);
    const rMatch = detailsMatch[0].match(/Region\s+(\d[\d,]*)/i);
    const cMatch = detailsMatch[0].match(/Country\s+(\d[\d,]*)/i);
    if (gMatch) globalRank = `#${gMatch[1]}`;
    if (rMatch) regionRank = `#${rMatch[1]}`;
    if (cMatch) countryRank = `#${cMatch[1]}`;
    const fsMatch = detailsMatch[0].match(/First seen<\/th>\s*<td[^>]*>([\s\S]*?)<\/td>/i);
    const lsMatch = detailsMatch[0].match(/Last seen<\/th>\s*<td[^>]*>([\s\S]*?)<\/td>/i);
    if (fsMatch) firstSeen = stripTags(fsMatch[1]);
    if (lsMatch) lastSeen = stripTags(lsMatch[1]);
  }

  // Score breakdown
  const scoreBreakdown: Array<{ label: string; pct: number | null }> = [];
  const ratingMatch = html.match(/id=['"]h-rating['"][\s\S]*?<\/section>/i);
  let totalScorePct = fallback?.scorePct;
  if (ratingMatch) {
    const barRegex = /class=['"]bars__row['"][\s\S]*?bars__l['"][^>]*>([\s\S]*?)<\/span>[\s\S]*?bars__v['"][^>]*>([\s\S]*?)<\/span>/gi;
    let bm: RegExpExecArray | null;
    while ((bm = barRegex.exec(ratingMatch[0])) !== null) {
      const label = stripTags(bm[1]);
      const valText = stripTags(bm[2]);
      const numMatch = valText.match(/(\d+)\s*%/);
      const pct = numMatch ? Number.parseInt(numMatch[1], 10) : null;
      if (label.toLowerCase() === 'total' && pct !== null) {
        totalScorePct = pct;
      } else {
        scoreBreakdown.push({ label, pct });
      }
    }
  }

  // Wipe history rows
  const wipeHistory: RustServerWipeEntry[] = [];
  const historyMatch = html.match(/data-live-field=['"]history-rows['"][\s\S]*?<\/tbody>/i);
  if (historyMatch) {
    const trRegex = /<tr([^>]*)>([\s\S]*?)<\/tr>/gi;
    let tm: RegExpExecArray | null;
    while ((tm = trRegex.exec(historyMatch[0])) !== null && wipeHistory.length < 8) {
      const rowAttrs = tm[1];
      if (/upcoming-wipe/i.test(rowAttrs)) continue;
      const rowHtml = tm[2];
      const isRunning = /·\s*running/i.test(rowHtml);
      const timeMatch = rowHtml.match(/<time[^>]+datetime=["']([^"']+)["'][^>]*>([^<]+)<\/time>/i);
      const colTypeMatch = rowHtml.match(/<td[^>]*class=['"][^'"]*col-type[^'"]*['"][^>]*>([\s\S]*?)<\/td>/i);
      const tds = [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => stripTags(m[1]));
      const startedLabel = timeMatch ? stripTags(timeMatch[2]) : (tds[1] || 'Unknown');
      const colTypeText = colTypeMatch ? stripTags(colTypeMatch[1]) : '';
      const typeLabel =
        colTypeText ||
        tds.slice(2).find((val) => /full|map|bp|forced|wipe/i.test(val)) ||
        tds.find((val) => /^(?:full|map|bp|forced)\s*wipe$/i.test(val)) ||
        'Map Wipe';
      const lengthLabel = tds[tds.length - 1] || '—';
      if (startedLabel) {
        wipeHistory.push({
          startedAt: timeMatch?.[1],
          startedLabel,
          lengthLabel,
          typeLabel,
          isRunning,
        });
      }
    }
  }

  const wipeDay =
    extractWipeDayFromText(lastWipeAt || nextWipeWindow, lastWipeIso) ||
    fallback?.wipeDay ||
    extractWipeDayFromText(bio);

  const server: RustServerSummary = {
    id,
    name,
    category,
    rawTypeLabel,
    ip,
    port,
    address: ip ? `${ip}:${port}` : addressRaw,
    connectCommand: ip ? `client.connect ${ip}:${port}` : '',
    steamConnectUrl: ip ? `steam://run/252490//+connect%20${ip}:${port}` : '',
    countryCode: fallback?.countryCode,
    regionLabel: fallback?.regionLabel,
    communityName: fallback?.communityName,
    players,
    maxPlayers,
    peak24h: fallback?.peak24h,
    hourlyPop24h: fallback?.hourlyPop24h,
    queue,
    fps: fallback?.fps,
    rate,
    groupLimit,
    mapName,
    scorePct: totalScorePct,
    online,
    wipeCycle: wipeCycle || fallback?.wipeCycle,
    wipeDay,
    wipeTimeUtc: lastWipeAt || fallback?.wipeTimeUtc,
    nextWipeLabel,
    nextWipeIso: fallback?.nextWipeIso,
    sourceUrl: `https://just-wiped.net/rust_servers/${id}`,
  };

  return {
    server,
    bio: bio || 'No custom server bio or rules text was published by the administrator.',
    lastWipeLabel,
    lastWipeAt,
    lastWipeIso,
    nextWipeWindow,
    mapSize,
    mapImageUrl,
    globalRank,
    regionRank,
    countryRank,
    firstSeen,
    lastSeen,
    links,
    scoreBreakdown,
    wipeHistory,
  };
}

export interface VarqHeadAndParams {
  head: {
    filesVer?: string | number;
    apiVer?: string | number;
    aut: string;
    monitorApiUrl: string;
  };
  params: {
    serverId: number;
    page?: number;
    match?: string;
    token: string;
    [key: string]: unknown;
  };
}

export function extractVarqHeadAndParams(html: string): VarqHeadAndParams | null {
  const headMatch = html.match(/window\.VarqHead\s*=\s*(\{[\s\S]*?\});/);
  const paramsMatch = html.match(/data-params='([^']+)'/) ?? html.match(/data-params="([^"]+)"/);
  if (!headMatch || !paramsMatch) return null;

  try {
    const head = JSON.parse(headMatch[1]) as {
      filesVer?: string | number;
      apiVer?: string | number;
      aut?: string;
      monitorApiUrl?: string;
    };
    const params = JSON.parse(decodeHtmlEntities(paramsMatch[1])) as {
      serverId?: number;
      page?: number;
      match?: string;
      token?: string;
    };
    if (!head.aut || !head.monitorApiUrl || !params.serverId || !params.token) {
      return null;
    }
    return {
      head: {
        filesVer: head.filesVer,
        apiVer: head.apiVer,
        aut: head.aut,
        monitorApiUrl: head.monitorApiUrl,
      },
      params: {
        ...params,
        serverId: params.serverId,
        token: params.token,
      },
    };
  } catch {
    return null;
  }
}

export function extractVarqServerCandidates(html: string): string[] {
  // Scope strictly to actual server directory result rows (<li class="srvLs-i">) so sidebar/featured widgets never hijack matches
  const listItems = parseVarqServerListHtml(html);
  if (listItems.length > 0) {
    return listItems.map((item) => item.address);
  }
  const chunks = html.split(/<li\s+class="srvLs-i"/i);
  if (chunks.length > 1) {
    const seen = new Set<string>();
    for (let i = 1; i < chunks.length; i++) {
      const m = chunks[i].match(/href=["']\/(?:en\/)?servers\/rust\/(\d{1,3}(?:\.\d{1,3}){3}:\d+)["']/i);
      if (m) seen.add(m[1]);
    }
    return Array.from(seen);
  }
  // Minimal unit-test HTML snippets without <li class="srvLs-i"> (no sidebar present)
  if (!/srvLs-/i.test(html)) {
    const seen = new Set<string>();
    const regex = /href=["']\/(?:en\/)?servers\/rust\/(\d{1,3}(?:\.\d{1,3}){3}:\d+)["']/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(html)) !== null) {
      seen.add(match[1]);
    }
    return Array.from(seen);
  }
  return [];
}

export function detectStreamerModeRoster(players: RustServerPlayer[]): boolean {
  if (players.length < 6) return false;
  let lowercaseAliasCount = 0;
  for (const pl of players) {
    if (/^[a-z]{2,14}$/.test(pl.name.trim())) {
      lowercaseAliasCount++;
    }
  }
  return lowercaseAliasCount / players.length >= 0.85;
}

export function parseVarqPlayerListHtml(contentHtml: string): {
  totalTracked: number;
  trackedSince?: string;
  streamerMasked: boolean;
  players: RustServerPlayer[];
} {
  const totalMatch = contentHtml.match(/class="srvPage-topBriefIVal"[^>]*>([\s\S]*?)<\/span>/i);
  const totalDigits = totalMatch ? stripTags(totalMatch[1]).replace(/[^\d]/g, '') : '';
  const totalTracked = totalDigits ? Number.parseInt(totalDigits, 10) : 0;

  const sinceMatch = contentHtml.match(
    /Player data is collected starting from\s*<b>\s*([\s\S]*?)\s*<\/b>/i,
  );
  const trackedSince = sinceMatch ? stripTags(sinceMatch[1]) : undefined;

  const chunks = contentHtml.split(/class="srvPage-topI2"/i);
  const players: RustServerPlayer[] = [];

  for (let i = 1; i < chunks.length; i++) {
    const row = chunks[i];
    const posMatch = row.match(/class="srvPage-topI2Pos"[^>]*>\s*(\d+)/i);
    const rank = posMatch ? Number.parseInt(posMatch[1], 10) : i;

    const nameMatch = row.match(
      /<a[^>]+class="srvPage-topI2PropValue"[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/i,
    );
    const fallbackNameMatch = row.match(
      /class="srvPage-topI2PropValue"[^>]*>\s*([^<\s][^<]*)\s*<\/div>/i,
    );
    const name = decodeHtmlEntities((nameMatch?.[2] ?? fallbackNameMatch?.[1] ?? '').trim());
    if (!name) continue;

    const rawHref = nameMatch?.[1]?.trim();
    const profileUrl = rawHref
      ? rawHref.startsWith('http')
        ? rawHref
        : `https://varq.net${rawHref}`
      : undefined;

    const online = /class="srvPage-topIOnline"[^>]*>\s*online\s*</i.test(row);

    const timeMatch = row.match(
      /Total playing time[\s\S]*?srvPage-topI2PropValue"[^>]*>([\s\S]*?)<\/div>/i,
    );
    const totalHoursRaw = timeMatch ? stripTags(timeMatch[1]) : undefined;
    const totalHours = totalHoursRaw && totalHoursRaw !== '—' ? totalHoursRaw : undefined;

    const recentMatch = row.match(
      /Playing time for mo\/wk[\s\S]*?srvPage-topI2PropValue"[^>]*>([\s\S]*?)<\/div>/i,
    );
    const recentRaw = recentMatch ? stripTags(recentMatch[1]).replace(/\s*\/\s*/g, ' / ') : undefined;
    const recentHours =
      recentRaw && recentRaw !== '— / —' && recentRaw !== '—' ? recentRaw : undefined;

    const scoreMatch = row.match(
      /srvPage-topI2Prop-Score"[\s\S]*?Total score[\s\S]*?srvPage-topI2PropValue"[^>]*>([\s\S]*?)<\/div>/i,
    );
    const scoreRaw = scoreMatch ? stripTags(scoreMatch[1]) : undefined;
    const score = scoreRaw && scoreRaw !== '—' ? scoreRaw : undefined;

    players.push({
      rank,
      name,
      online,
      totalHours,
      recentHours,
      score,
      profileUrl,
    });
  }

  return {
    totalTracked,
    trackedSince,
    streamerMasked: detectStreamerModeRoster(players),
    players,
  };
}

export function parseVarqServerListHtml(
  html: string,
  hintCategory?: RustServerCategory,
): RustServerSummary[] {
  const chunks = html.split(/<li\s+class="srvLs-i"/i);
  if (chunks.length <= 1) return [];

  const servers: RustServerSummary[] = [];
  const seenAddresses = new Set<string>();

  for (let i = 1; i < chunks.length; i++) {
    const tile = chunks[i];
    const idMatch = tile.match(/data-serverId=["'](\d+)["']/i);
    const serverId = idMatch?.[1];
    if (!serverId) continue;

    const nameMatch = tile.match(/class="srvLs-iName"[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i);
    const name = nameMatch ? stripTags(nameMatch[1]) : '';
    if (!name) continue;

    const addrMatch = tile.match(/class="srvLs-iAdrTbCTxt"[^>]*>\s*([^<\s]+:\d+)\s*<\/span>/i);
    const hrefAddrMatch = tile.match(/href="\/(?:en\/)?servers\/rust\/(\d{1,3}(?:\.\d{1,3}){3}:\d+)"/i);
    const addressRaw = addrMatch?.[1]?.trim() || hrefAddrMatch?.[1]?.trim() || '';
    const [ip = '', portRaw = '28015'] = addressRaw.split(':');
    const port = Number.parseInt(portRaw, 10) || 28015;
    if (!ip) continue;

    const address = `${ip}:${port}`;
    if (seenAddresses.has(address)) continue;
    seenAddresses.add(address);

    const curMatch = tile.match(/class="srvLs-iPlCur"[^>]*>\s*(\d[\d,]*)/i);
    const maxMatch = tile.match(/class="srvLs-iPlMax"[^>]*>\s*(\d[\d,]*)/i);
    const rawPlayers = curMatch ? Number.parseInt(curMatch[1].replace(/,/g, ''), 10) : 0;
    const maxPlayers = maxMatch ? Number.parseInt(maxMatch[1].replace(/,/g, ''), 10) : 0;

    const geoMatch = tile.match(/class="srvLs-iGeo"[^>]*title="View Rust ([^"]+) servers"[^>]*>[\s\S]*?([A-Z]{2})\s*<\/a>/i);
    const geoSimpleMatch = tile.match(/class="srvLs-iGeo"[^>]*>[\s\S]*?([A-Z]{2})\s*<\/a>/i);
    const countryCode = geoMatch?.[2] ?? geoSimpleMatch?.[1];
    const regionLabel = geoMatch?.[1]?.trim();

    const mapMatch = tile.match(/class="srvLs-iMap"[^>]*>([\s\S]*?)<\/a>/i);
    const rawMapName = (mapMatch ? stripTags(mapMatch[1]) : '') || 'Procedural Map';
    const mapIsWipeAge = /(?:вайп|baйп|wiped)\s*(?:был)?\s*\d+/i.test(rawMapName);
    const mapName = mapIsWipeAge ? 'Procedural Map' : rawMapName;

    const category = classifyVarqServerCategory(name, hintCategory);
    const meta = extractRustTitleMetadata(name);
    const online = !/srvLs-iOff/i.test(tile);
    const players = online ? rawPlayers : 0;

    servers.push({
      id: `varq-${serverId}`,
      name,
      category,
      rawTypeLabel: category,
      ip,
      port,
      address,
      connectCommand: `client.connect ${address}`,
      steamConnectUrl: `steam://run/252490//+connect%20${address}`,
      countryCode,
      regionLabel,
      players,
      maxPlayers,
      rate: meta.rate,
      groupLimit: meta.groupLimit,
      mapName,
      online,
      wipeCycle: meta.wipeCycle,
      wipeDay: meta.wipeDay,
      sourceUrl: `https://varq.net/en/servers/rust/${address}`,
    });
  }

  return servers;
}

export function parseVarqHourlySeries(html: string): RustServerHourlyPoint[] | undefined {
  const matches = [...html.matchAll(/class="[^"]*\bsPg-aaChI\b[^"]*"([^>]*)>/gi)];
  if (matches.length === 0) return undefined;

  const parsed: Array<{ utime?: number; count: number }> = [];
  for (const m of matches) {
    const attrs = m[1];
    const countMatch = attrs.match(/data-count=["'](\d+)["']/i);
    if (!countMatch) continue;
    const count = Number.parseInt(countMatch[1], 10);
    if (!Number.isFinite(count)) continue;
    const utimeMatch = attrs.match(/data-utime=["'](\d+)["']/i);
    const utime = utimeMatch ? Number.parseInt(utimeMatch[1], 10) : undefined;
    parsed.push({ utime, count });
  }

  if (parsed.length === 0) return undefined;
  const recent = parsed.slice(-24);
  const len = recent.length;
  return recent.map((pt, idx) => {
    const hourOffset = idx - (len - 1);
    const utcHour =
      pt.utime !== undefined && Number.isFinite(pt.utime)
        ? String(new Date(pt.utime * 1000).getUTCHours()).padStart(2, '0')
        : null;
    return {
      hourOffset,
      label:
        hourOffset === 0
          ? 'Now'
          : utcHour !== null
            ? `${utcHour}:00 UTC (${hourOffset}h)`
            : `${hourOffset}h`,
      players: pt.count,
    };
  });
}

export function compute24hPopulationStats(
  series: RustServerHourlyPoint[] | undefined,
  fallbackPlayers: number,
  fallbackPeak?: number,
): { min: number; avg: number; peak: number; current: number } {
  if (!series || series.length === 0) {
    const peak = Math.max(fallbackPeak ?? 0, fallbackPlayers);
    return { min: fallbackPlayers, avg: fallbackPlayers, peak, current: fallbackPlayers };
  }
  let min = Number.POSITIVE_INFINITY;
  let maxVal = 0;
  let sum = 0;
  for (const pt of series) {
    if (pt.players < min) min = pt.players;
    if (pt.players > maxVal) maxVal = pt.players;
    sum += pt.players;
  }
  return {
    min: Number.isFinite(min) ? min : 0,
    avg: Math.round(sum / series.length),
    peak: Math.max(maxVal, fallbackPeak ?? 0),
    current: series[series.length - 1]?.players ?? fallbackPlayers,
  };
}

export function parseVarqServerDetailHtml(
  html: string,
  fallback?: Partial<RustServerSummary>,
): Omit<RustServerDetail, 'players' | 'playersMeta'> {
  const titleMatch = html.match(/class="sPg-ttlNm"[^>]*>([\s\S]*?)<\/span>/i);
  const name = (titleMatch ? stripTags(titleMatch[1]) : '') || fallback?.name || 'Rust Server';

  const idMatch = html.match(/report\?server=(\d+)-/i);
  const id = fallback?.id || (idMatch ? `varq-${idMatch[1]}` : 'varq-0');

  const adrMatch = html.match(/class="sPg-adrText"[^>]*>\s*([^<\s]+:\d+)\s*<\/span>/i);
  const addressRaw = adrMatch?.[1]?.trim() || fallback?.address || '';
  const [ip = fallback?.ip ?? '', portStr = String(fallback?.port ?? 28015)] = addressRaw.split(':');
  const port = Number.parseInt(portStr, 10) || fallback?.port || 28015;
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
  const wipeAgeMatch = normalizeMixedScriptText(rawMapName).match(
    /(?:baйп|вайп|wipe)\s*(?:был)?\s*(\d+)\s*(д|ч|м|d|h|m)/i,
  );
  const lastWipeLabel = wipeAgeMatch
    ? `${wipeAgeMatch[1]}${
        wipeAgeMatch[2] === 'д' || wipeAgeMatch[2] === 'd'
          ? 'd'
          : wipeAgeMatch[2] === 'ч' || wipeAgeMatch[2] === 'h'
            ? 'h'
            : 'm'
      } ago`
    : undefined;
  const mapIsNumeric = /^\d+$/.test(rawMapName);
  const mapName =
    rawMapName && !wipeAgeMatch && !mapIsNumeric
      ? rawMapName
      : (fallback?.mapName || 'Procedural Map');

  const gameRankMatch = html.match(/Game rank[\s\S]{0,200}?(?<!&)#\s*(\d[\d,]*)/i);
  const countryRankMatch = html.match(/Rank by country[\s\S]{0,200}?(?<!&)#\s*(\d[\d,]*)/i);
  const globalRank = gameRankMatch ? `#${gameRankMatch[1]}` : undefined;
  const countryRank = countryRankMatch ? `#${countryRankMatch[1]}` : undefined;

  const hourlyPop24h = parseVarqHourlySeries(html) ?? fallback?.hourlyPop24h;
  const peak24h =
    hourlyPop24h && hourlyPop24h.length > 0
      ? Math.max(...hourlyPop24h.map((p) => p.players), players)
      : fallback?.peak24h;

  // Full description
  const moreDescMatch = html.match(/class="sPg-mnInfITxtMorContent[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const shortDescMatch = html.match(/class="sPg-mnInfITxt"[^>]*>([\s\S]*?)<\/p>/i);
  const rawBioHtml = moreDescMatch?.[1] || shortDescMatch?.[1] || '';
  const bio = rawBioHtml
    ? htmlToCleanMultilineText(
        rawBioHtml.replace(/<span[^>]*class="sPg-mnInfITxtMor"[\s\S]*$/i, ''),
      )
    : '';

  // Links (from admin manage info + bio URLs)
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

  const meta = extractRustTitleMetadata(`${name}\n${bio}`);
  const category = fallback?.category ?? classifyVarqServerCategory(name);

  const server: RustServerSummary = {
    id,
    name,
    category,
    rawTypeLabel: fallback?.rawTypeLabel ?? category,
    ip,
    port,
    address,
    connectCommand: address ? `client.connect ${address}` : '',
    steamConnectUrl: address ? `steam://run/252490//+connect%20${address}` : '',
    countryCode: fallback?.countryCode,
    regionLabel: fallback?.regionLabel,
    communityName: fallback?.communityName,
    players,
    maxPlayers,
    peak24h,
    hourlyPop24h,
    rate: meta.rate || fallback?.rate,
    groupLimit: meta.groupLimit || fallback?.groupLimit,
    mapName,
    online,
    wipeCycle: meta.wipeCycle || fallback?.wipeCycle,
    wipeDay: meta.wipeDay || fallback?.wipeDay,
    wipeTimeUtc: fallback?.wipeTimeUtc,
    nextWipeLabel: fallback?.nextWipeLabel,
    sourceUrl: address ? `https://varq.net/en/servers/rust/${address}` : 'https://varq.net/en/servers/rust',
  };

  return {
    server,
    bio: bio || 'No custom server bio or rules text was published by the administrator.',
    lastWipeLabel,
    globalRank,
    countryRank,
    links,
    scoreBreakdown: [],
    wipeHistory: [],
  };
}

export function mergeDetailWithFreshVarq(
  jwDetail: Omit<RustServerDetail, 'players' | 'playersMeta'>,
  varqDetail: Omit<RustServerDetail, 'players' | 'playersMeta'>,
): Omit<RustServerDetail, 'players' | 'playersMeta'> {
  const jw = jwDetail.server;
  const vq = varqDetail.server;

  const jwCapStuck = jw.players === 750 && vq.players > 0 && vq.players !== 750;
  const vqHigherCap = vq.maxPlayers > jw.maxPlayers && vq.online;
  const vqDiffersAndOnline = vq.online && (jwCapStuck || vqHigherCap || Math.abs(vq.players - jw.players) >= 3 || !jw.online);

  const mergedPlayers = vqDiffersAndOnline ? vq.players : jw.players;
  const mergedMax = vqDiffersAndOnline && vq.maxPlayers > 0 ? vq.maxPlayers : Math.max(jw.maxPlayers, vq.maxPlayers);
  const mergedHourly = vq.hourlyPop24h?.length ? vq.hourlyPop24h : jw.hourlyPop24h;
  const mergedPeak = Math.max(jw.peak24h ?? 0, vq.peak24h ?? 0, mergedPlayers) || undefined;

  const vqWipeScore = parseDayMonthScore(vq.wipeDay || vq.name);
  const jwWipeScore = parseDayMonthScore(jw.wipeDay || jw.name);
  const useVqWipe = vqWipeScore > jwWipeScore;

  return {
    ...jwDetail,
    server: {
      ...jw,
      name: useVqWipe ? vq.name : jw.name,
      online: vq.online || jw.online,
      players: (vq.online || jw.online) ? mergedPlayers : 0,
      maxPlayers: mergedMax,
      peak24h: mergedPeak,
      hourlyPop24h: mergedHourly,
      wipeDay: useVqWipe ? (vq.wipeDay ?? jw.wipeDay) : (jw.wipeDay ?? vq.wipeDay),
    },
    lastSeen: vqDiffersAndOnline
      ? 'Live via Varq Monitor'
      : jwDetail.lastSeen,
  };
}

export function sortRustServersByRelevanceAndPop(
  servers: RustServerSummary[],
  query: string,
): RustServerSummary[] {
  const qNorm = normalizeMixedScriptText(query.trim());
  if (!qNorm) {
    return [...servers].sort((a, b) => b.players - a.players);
  }
  const tokens = qNorm.split(/\s+/).filter(Boolean);

  return [...servers].sort((a, b) => {
    const aName = normalizeMixedScriptText(a.name);
    const bName = normalizeMixedScriptText(b.name);

    const aPhrase = aName.includes(qNorm) ? 2 : tokens.every((t) => aName.includes(t)) ? 1 : 0;
    const bPhrase = bName.includes(qNorm) ? 2 : tokens.every((t) => bName.includes(t)) ? 1 : 0;
    if (aPhrase !== bPhrase) return bPhrase - aPhrase;

    return b.players - a.players;
  });
}

export function filterAndSortRustServers(
  servers: RustServerSummary[],
  category: RustServerCategory,
  query: string,
): RustServerSummary[] {
  const qNorm = normalizeMixedScriptText(query.trim());
  const tokens = qNorm.split(/\s+/).filter(Boolean);

  const filtered = servers.filter((srv) => {
    if (category === 'official' && srv.category !== 'Official') return false;
    if (category === 'community' && srv.category !== 'Community') return false;
    if (category === 'modded' && srv.category !== 'Modded') return false;
    if (tokens.length === 0) return true;
    const haystack = normalizeMixedScriptText(
      [
        srv.name,
        srv.address,
        srv.communityName ?? '',
        srv.mapName,
        srv.regionLabel ?? '',
        srv.countryCode ?? '',
        srv.wipeDay ?? '',
        srv.wipeCycle ?? '',
        srv.rate ?? '',
        srv.groupLimit ?? '',
      ].join(' '),
    );
    return tokens.every((token) => haystack.includes(token));
  });

  return sortRustServersByRelevanceAndPop(filtered, query);
}
