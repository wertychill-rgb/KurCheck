import {
  classifyBlastTierAndMajor,
  dedupeAndRankStreams,
  extractBlastRoundGroup,
  filterAndSortTournaments,
  formatTierBadge,
  mergeUniqueTournaments,
  parsePrizePoolUsd,
  resolveStreamPlatform,
  splitTeamRoster,
  toProxiedTournamentImageUrl,
} from '../src/utils/cs2Tournaments.ts';
import type {
  Cs2TournamentDetail,
  Cs2TournamentFilter,
  Cs2TournamentListResponse,
  Cs2TournamentMatch,
  Cs2TournamentPlayer,
  Cs2TournamentRound,
  Cs2TournamentStage,
  Cs2TournamentStatus,
  Cs2TournamentStream,
  Cs2TournamentSummary,
  Cs2TournamentTeam,
} from '../src/types/cs2Tournaments.ts';

const BLAST_API_BASE = 'https://api.blast.tv/v2';
const BLAST_ASSETS_BASE = 'https://assets.blast.tv/images';
const DIRECTORY_CACHE_TTL_MS = 60_000;
const DETAIL_CACHE_TTL_MS = 45_000;
const ROSTER_CACHE_TTL_MS = 10 * 60_000;
const PAGE_SIZE = 18;

interface CachedDirectory {
  tournaments: Cs2TournamentSummary[];
  fetchedAt: string;
  expiresAt: number;
}

interface CachedDetail {
  detail: Cs2TournamentDetail;
  expiresAt: number;
}

interface CachedRoster {
  players: Cs2TournamentPlayer[];
  coaches: Cs2TournamentPlayer[];
  expiresAt: number;
}

let directoryCache: CachedDirectory | null = null;
const detailCache = new Map<string, CachedDetail>();
const rosterCache = new Map<string, CachedRoster>();
const numericIdToSlug = new Map<number, string>();

const BLAST_HEADERS = {
  'User-Agent': 'KurCheckApp/1.0 (https://kurcheck.app; contact@kurcheck.app)',
  Accept: 'application/json',
};

interface BlastRawCircuit {
  id?: string;
  name?: string | null;
  gameId?: string | null;
}

interface BlastRawTournament {
  id: string;
  name?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  circuitId?: string | null;
  circuit?: BlastRawCircuit | null;
  prizePool?: string | number | null;
  location?: string | null;
  numberOfTeams?: number | null;
  region?: string | null;
  description?: string | null;
  deletedAt?: string | null;
  metadata?: {
    externalStreamUrl?: string | null;
  } | null;
}

interface BlastRawStage {
  id: string;
  name?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  format?: string | null;
  numberOfTeams?: number | null;
  index?: number | null;
}

interface BlastRawTeam {
  id: string;
  name?: string | null;
  shortName?: string | null;
  nationality?: string | null;
  externalId?: string | null;
}

interface BlastRawTournamentTeamEntry {
  team: BlastRawTeam;
  index?: number | null;
  qualificationMethod?: string | null;
  metadata?: {
    seed?: number | null;
  } | null;
}

interface BlastRawMatchTeamSide {
  score?: number | null;
  teamIndex?: number | null;
  team?: BlastRawTeam | null;
}

interface BlastRawMatch {
  stageId?: string | null;
  stageName?: string | null;
  stageIndex?: number | null;
  matchId: string;
  matchType?: string | null;
  matchIndex?: number | null;
  matchName?: string | null;
  scheduledAt?: string | null;
  metadata?: {
    externalStreamUrl?: string | null;
  } | null;
  teams?: BlastRawMatchTeamSide[] | null;
}

interface BlastRawStream {
  id?: string;
  platform?: string | null;
  username?: string | null;
  language?: string | null;
  url?: string | null;
  isOfficial?: boolean | null;
}

interface BlastRawPlayer {
  id: string;
  nickname?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  nationality?: string | null;
  ingameId?: string | null;
  isRetired?: boolean | null;
  role?: string | null;
  fromDate?: string | null;
  csMetadata?: {
    role?: string | null;
    majorAppearances?: number | null;
  } | null;
}

function hashToPositiveInt(key: string): number {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash & 0x7fffffff) || 1;
}

async function fetchJson<T>(url: string, timeoutMs = 8500): Promise<T> {
  const res = await fetch(url, {
    headers: BLAST_HEADERS,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const err = new Error(`Upstream CS2 tournament telemetry returned HTTP ${res.status}`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as T;
}

function resolveDateRangeStatus(startDate?: string | null, endDate?: string | null): Cs2TournamentStatus {
  const now = Date.now();
  const startMs = startDate ? Date.parse(startDate) : Number.NaN;
  const endMs = endDate ? Date.parse(endDate) : Number.NaN;

  if (!Number.isNaN(endMs) && now > endMs + 12 * 3600_000) {
    return 'finished';
  }
  if (!Number.isNaN(startMs) && now < startMs) {
    return 'upcoming';
  }
  if (!Number.isNaN(startMs) && now >= startMs) {
    return 'current';
  }
  return 'upcoming';
}

function isCounterStrikeTournament(raw: BlastRawTournament): boolean {
  if (!raw || raw.deletedAt || !raw.id || !raw.name) return false;
  const gameId = (raw.circuit?.gameId || '').toLowerCase();
  const circuitId = (raw.circuitId || '').toLowerCase();
  if (gameId === 'cs' || gameId === 'cs2' || circuitId.startsWith('cs')) {
    return true;
  }
  return false;
}

function mapSummary(raw: BlastRawTournament): Cs2TournamentSummary {
  const name = raw.name?.trim() || raw.id;
  const prizeUsd = parsePrizePoolUsd(raw.prizePool);
  const { tier, isMajor } = classifyBlastTierAndMajor(name, prizeUsd);
  const location = raw.location?.trim() || undefined;
  const eventType: Cs2TournamentSummary['eventType'] = location
    ? /online/i.test(location)
      ? 'online'
      : 'lan'
    : 'unknown';
  const numericId = hashToPositiveInt(raw.id);
  numericIdToSlug.set(numericId, raw.id);

  return {
    id: numericId,
    slug: raw.id,
    name,
    shortName: name.length > 34 ? name.replace(/\bCounter-Strike\b/i, 'CS2') : undefined,
    tier,
    tierLabel: formatTierBadge(tier, isMajor),
    isMajor,
    status: resolveDateRangeStatus(raw.startDate, raw.endDate),
    startDate: raw.startDate || '',
    endDate: raw.endDate || '',
    prizeUsd,
    eventType,
    imageUrl: toProxiedTournamentImageUrl(
      `${BLAST_ASSETS_BASE}/tournament/${encodeURIComponent(raw.id)}?width=256&format=webp`,
    ),
    teamsCount:
      typeof raw.numberOfTeams === 'number' && Number.isFinite(raw.numberOfTeams)
        ? Math.max(0, raw.numberOfTeams)
        : 0,
    stagesCount: 0,
    locationLabel: location,
  };
}

async function fetchAllCatalogTournaments(refresh: boolean): Promise<CachedDirectory> {
  if (!refresh && directoryCache && directoryCache.expiresAt > Date.now()) {
    return directoryCache;
  }

  const rawList = await fetchJson<BlastRawTournament[]>(`${BLAST_API_BASE}/tournaments`, 9000);
  if (!Array.isArray(rawList) || rawList.length === 0) {
    throw new Error('Unable to load live CS2 tournaments from telemetry feed.');
  }

  const csTournaments = rawList.filter(isCounterStrikeTournament).map(mapSummary);
  if (csTournaments.length === 0) {
    throw new Error('No Counter-Strike tournaments returned by telemetry feed.');
  }

  const merged = mergeUniqueTournaments(csTournaments);
  const entry: CachedDirectory = {
    tournaments: merged,
    fetchedAt: new Date().toISOString(),
    expiresAt: Date.now() + DIRECTORY_CACHE_TTL_MS,
  };
  directoryCache = entry;
  return entry;
}

export async function fetchCs2TournamentList(opts: {
  filter: Cs2TournamentFilter;
  query: string;
  page: number;
  refresh?: boolean;
}): Promise<Cs2TournamentListResponse> {
  const catalog = await fetchAllCatalogTournaments(Boolean(opts.refresh));
  const counts: Record<Cs2TournamentFilter, number> = {
    all: catalog.tournaments.length,
    majors: catalog.tournaments.filter((t) => t.isMajor || t.tier === 's').length,
    live: catalog.tournaments.filter((t) => t.status === 'current').length,
    upcoming: catalog.tournaments.filter((t) => t.status === 'upcoming').length,
    finished: catalog.tournaments.filter((t) => t.status === 'finished').length,
  };

  const filtered = filterAndSortTournaments(catalog.tournaments, opts.filter, opts.query);
  const start = Math.max(0, (opts.page - 1) * PAGE_SIZE);
  const slice = filtered.slice(start, start + PAGE_SIZE);

  return {
    filter: opts.filter,
    query: opts.query,
    page: opts.page,
    totalCount: filtered.length,
    hasMore: start + slice.length < filtered.length,
    counts,
    tournaments: slice,
    fetchedAt: catalog.fetchedAt,
  };
}

function mapTeamBasic(
  raw: BlastRawTeam,
  extra?: { seed?: number | null; qualificationMethod?: string | null },
): Cs2TournamentTeam {
  const name = raw.name?.trim() || 'TBD';
  const acronym = raw.shortName?.trim()
    ? raw.shortName.trim().toUpperCase().slice(0, 6)
    : undefined;
  return {
    id: hashToPositiveInt(raw.id),
    slug: raw.id,
    name,
    acronym,
    rank: typeof extra?.seed === 'number' && Number.isFinite(extra.seed) ? extra.seed : null,
    countryName: raw.nationality || undefined,
    countryCode: raw.nationality || undefined,
    imageUrl: toProxiedTournamentImageUrl(
      `${BLAST_ASSETS_BASE}/teams/${encodeURIComponent(raw.id)}?height=128&format=webp`,
    ),
    place: extra?.qualificationMethod || null,
    prizeMoneyUsd: null,
    players: [],
    coaches: [],
  };
}

function mapRawRosterPlayers(rawPlayers: BlastRawPlayer[]): {
  players: Cs2TournamentPlayer[];
  coaches: Cs2TournamentPlayer[];
} {
  const nonRetired = rawPlayers.filter((p) => !p.isRetired);
  const pool = nonRetired.length > 0 ? nonRetired : rawPlayers;

  // Prefer recent non-substitute players + active coach
  const sorted = [...pool].sort((a, b) => {
    const subA = a.role === 'substitute' ? 1 : 0;
    const subB = b.role === 'substitute' ? 1 : 0;
    if (subA !== subB) return subA - subB;
    const da = a.fromDate ? Date.parse(a.fromDate) : 0;
    const db = b.fromDate ? Date.parse(b.fromDate) : 0;
    return db - da;
  });

  const activeStarters = sorted.filter((p) => p.role !== 'coach' && p.role !== 'substitute').slice(0, 6);
  const subs = activeStarters.length < 5 ? sorted.filter((p) => p.role === 'substitute').slice(0, 5 - activeStarters.length) : [];
  const coachesRaw = sorted.filter((p) => p.role === 'coach').slice(0, 2);
  const selected = [...activeStarters, ...subs, ...coachesRaw];

  const mapped: Cs2TournamentPlayer[] = selected.map((p) => {
    const fullName = [p.firstName?.trim(), p.lastName?.trim()].filter(Boolean).join(' ');
    const roleHint = p.csMetadata?.role ? p.csMetadata.role.toUpperCase() : undefined;
    const displayFull = [fullName || p.nickname?.trim() || 'Unknown', p.nationality, roleHint]
      .filter(Boolean)
      .join(' · ');

    return {
      id: hashToPositiveInt(p.id),
      slug: p.id,
      nickname: p.nickname?.trim() || fullName || `Player`,
      fullName: displayFull || 'CS2 Pro Player',
      isCoach: p.role === 'coach',
      countryId: null,
      rating6Mo: null,
      totalPrizeUsd: 0,
      imageUrl: toProxiedTournamentImageUrl(
        `${BLAST_ASSETS_BASE}/players/${encodeURIComponent(p.id)}?height=128&format=webp`,
      ),
      joinedAt: p.fromDate || undefined,
    };
  });

  return splitTeamRoster(mapped);
}

async function hydrateTeamRosters(teams: Cs2TournamentTeam[]): Promise<void> {
  const targets = teams.slice(0, 32);
  if (targets.length === 0) return;

  const now = Date.now();
  const toFetch: Cs2TournamentTeam[] = [];

  for (const team of targets) {
    const cached = rosterCache.get(team.slug);
    if (cached && cached.expiresAt > now) {
      team.players = cached.players;
      team.coaches = cached.coaches;
    } else {
      toFetch.push(team);
    }
  }

  if (toFetch.length === 0) return;

  const concurrency = 8;
  let cursor = 0;

  async function worker() {
    while (cursor < toFetch.length) {
      const team = toFetch[cursor++];
      if (!team) break;
      try {
        const rawPlayers = await fetchJson<BlastRawPlayer[]>(
          `${BLAST_API_BASE}/teams/${encodeURIComponent(team.slug)}/players`,
          4000,
        );
        if (Array.isArray(rawPlayers) && rawPlayers.length > 0) {
          const split = mapRawRosterPlayers(rawPlayers);
          team.players = split.players;
          team.coaches = split.coaches;
          rosterCache.set(team.slug, {
            players: split.players,
            coaches: split.coaches,
            expiresAt: Date.now() + ROSTER_CACHE_TTL_MS,
          });
        }
      } catch {
        // Ignore individual roster timeout without failing tournament detail
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, toFetch.length) }, () => worker()),
  );
}

function parseBoType(matchType?: string | null): number {
  const match = (matchType || '').match(/bo\s*(\d+)/i);
  if (match) {
    const val = Number.parseInt(match[1], 10);
    if (val === 1 || val === 2 || val === 3 || val === 5) return val;
  }
  return 3;
}

function inferMatchStatus(
  t1Score: number | null,
  t2Score: number | null,
  boType: number,
  scheduledAt?: string | null,
  tournamentStatus?: Cs2TournamentStatus,
): { status: Cs2TournamentStatus; winnerSide: 1 | 2 | null } {
  const winsNeeded = boType === 1 ? 1 : Math.floor(boType / 2) + 1;
  const s1 = t1Score ?? 0;
  const s2 = t2Score ?? 0;
  const hasAnyScore = t1Score !== null && t2Score !== null && (s1 > 0 || s2 > 0);
  const now = Date.now();
  const schedMs = scheduledAt ? Date.parse(scheduledAt) : Number.NaN;

  if (hasAnyScore) {
    if (s1 >= winsNeeded && s1 > s2) {
      return { status: 'finished', winnerSide: 1 };
    }
    if (s2 >= winsNeeded && s2 > s1) {
      return { status: 'finished', winnerSide: 2 };
    }
    // Partial series score (e.g. 1-0 in BO3)
    if (!Number.isNaN(schedMs) && now - schedMs <= 6 * 3600_000 && tournamentStatus === 'current') {
      return { status: 'current', winnerSide: null };
    }
    if (s1 !== s2) {
      return { status: 'finished', winnerSide: s1 > s2 ? 1 : 2 };
    }
    return { status: 'finished', winnerSide: null };
  }

  if (tournamentStatus === 'finished') {
    return { status: 'finished', winnerSide: null };
  }

  if (!Number.isNaN(schedMs) && now >= schedMs && now - schedMs <= 3.5 * 3600_000 && tournamentStatus === 'current') {
    return { status: 'current', winnerSide: null };
  }

  return { status: 'upcoming', winnerSide: null };
}

function normalizeStageFormat(rawFormat?: string | null): Cs2TournamentStage['formatType'] {
  const val = (rawFormat || '').toLowerCase();
  if (val.includes('swiss')) return 'swiss';
  if (val.includes('round-robin') || val.includes('round_robin')) return 'round_robin';
  if (val.includes('group')) return 'group';
  if (val.includes('elim') || val.includes('playoff') || val.includes('bracket') || val === 'custom') {
    return 'playoff';
  }
  return 'other';
}

function mapStreamFromUrl(rawUrl: string, idPrefix: string, official: boolean, language = 'en'): Cs2TournamentStream | null {
  const clean = rawUrl.trim();
  if (!clean.startsWith('https://')) return null;
  let label = 'Broadcast';
  try {
    const parsed = new URL(clean);
    const seg = parsed.pathname.split('/').filter(Boolean)[0];
    if (seg && seg !== 'watch') {
      label = decodeURIComponent(seg).replace(/^@/, '');
    } else if (parsed.hostname.includes('youtube')) {
      label = 'YouTube Broadcast';
    }
  } catch {
    return null;
  }

  return {
    id: `${idPrefix}-${clean}`,
    name: label,
    rawUrl: clean,
    platform: resolveStreamPlatform(null, clean),
    language: language.toLowerCase(),
    official,
    viewers: 0,
    isLive: false,
  };
}

export async function fetchCs2TournamentDetail(opts: {
  slugOrId: string;
  refresh?: boolean;
}): Promise<Cs2TournamentDetail> {
  const rawParam = opts.slugOrId.trim();
  if (!rawParam) {
    throw new Error('Tournament slug or ID is required.');
  }

  const numericLookup = /^\d+$/.test(rawParam) ? numericIdToSlug.get(Number.parseInt(rawParam, 10)) : undefined;
  const slug = (numericLookup || rawParam).toLowerCase();

  const cached = detailCache.get(slug);
  if (!opts.refresh && cached && cached.expiresAt > Date.now()) {
    return cached.detail;
  }

  const [rawTournament, rawStages, rawTeamEntries, rawMatches, rawStreams] = await Promise.all([
    fetchJson<BlastRawTournament>(`${BLAST_API_BASE}/tournaments/${encodeURIComponent(slug)}`, 8500),
    fetchJson<BlastRawStage[]>(`${BLAST_API_BASE}/tournaments/${encodeURIComponent(slug)}/stages`, 8500).catch(
      () => [] as BlastRawStage[],
    ),
    fetchJson<BlastRawTournamentTeamEntry[]>(
      `${BLAST_API_BASE}/tournaments/${encodeURIComponent(slug)}/teams`,
      8500,
    ).catch(() => [] as BlastRawTournamentTeamEntry[]),
    fetchJson<BlastRawMatch[]>(
      `${BLAST_API_BASE}/tournaments/${encodeURIComponent(slug)}/matches`,
      9000,
    ).catch(() => [] as BlastRawMatch[]),
    fetchJson<BlastRawStream[]>(
      `${BLAST_API_BASE}/tournaments/${encodeURIComponent(slug)}/streams`,
      6000,
    ).catch(() => [] as BlastRawStream[]),
  ]);

  if (!rawTournament || !rawTournament.id) {
    const err = new Error('CS2 tournament not found.') as Error & { status?: number };
    err.status = 404;
    throw err;
  }

  const summary = mapSummary(rawTournament);

  // 1. Teams map
  const teamsByUuid = new Map<string, Cs2TournamentTeam>();
  for (const entry of Array.isArray(rawTeamEntries) ? rawTeamEntries : []) {
    if (!entry?.team?.id) continue;
    teamsByUuid.set(
      entry.team.id,
      mapTeamBasic(entry.team, {
        seed: entry.metadata?.seed ?? null,
        qualificationMethod: entry.qualificationMethod ?? null,
      }),
    );
  }

  for (const m of Array.isArray(rawMatches) ? rawMatches : []) {
    for (const side of m.teams || []) {
      if (side?.team?.id && !teamsByUuid.has(side.team.id)) {
        teamsByUuid.set(side.team.id, mapTeamBasic(side.team));
      }
    }
  }

  const teamsList = Array.from(teamsByUuid.values());
  await hydrateTeamRosters(teamsList);

  teamsList.sort((a, b) => {
    const ra = a.rank ?? 9999;
    const rb = b.rank ?? 9999;
    if (ra !== rb) return ra - rb;
    return a.name.localeCompare(b.name);
  });

  // 2. Streams collection (Official API streams + tournament externalStreamUrl + match VOD/streams)
  const collectedStreams: Cs2TournamentStream[] = [];
  for (const s of Array.isArray(rawStreams) ? rawStreams : []) {
    if (!s?.url) continue;
    const mapped = mapStreamFromUrl(
      s.url,
      s.id || 'stream',
      Boolean(s.isOfficial),
      s.language || 'en',
    );
    if (mapped) {
      if (s.username?.trim()) mapped.name = s.username.trim();
      mapped.isLive = summary.status === 'current';
      collectedStreams.push(mapped);
    }
  }

  if (rawTournament.metadata?.externalStreamUrl) {
    const mainStream = mapStreamFromUrl(rawTournament.metadata.externalStreamUrl, 'main', true, 'en');
    if (mainStream) {
      mainStream.isLive = summary.status === 'current';
      collectedStreams.push(mainStream);
    }
  }

  // 3. Build stages -> rounds -> matches
  const stageMetaById = new Map<string, BlastRawStage>();
  for (const st of Array.isArray(rawStages) ? rawStages : []) {
    if (st?.id) stageMetaById.set(st.id, st);
  }

  interface StageAccumulator {
    stage: Cs2TournamentStage;
    roundsByKey: Map<string, Cs2TournamentRound>;
  }

  const stageAccById = new Map<string, StageAccumulator>();

  for (const st of Array.isArray(rawStages) ? rawStages : []) {
    if (!st?.id) continue;
    const stageNumericId = hashToPositiveInt(st.id);
    stageAccById.set(st.id, {
      stage: {
        id: stageNumericId,
        title: st.name?.trim() || 'Stage',
        formatType: normalizeStageFormat(st.format),
        status: resolveDateRangeStatus(st.startDate, st.endDate),
        sequenceNumber: (st.index ?? 0) + 1,
        rounds: [],
      },
      roundsByKey: new Map<string, Cs2TournamentRound>(),
    });
  }

  const sortedMatches = (Array.isArray(rawMatches) ? rawMatches : []).slice().sort((a, b) => {
    const sa = a.stageIndex ?? 99;
    const sb = b.stageIndex ?? 99;
    if (sa !== sb) return sa - sb;
    return (a.matchIndex ?? 999) - (b.matchIndex ?? 999);
  });

  for (const m of sortedMatches) {
    const rawStageId = m.stageId || `stage-${m.stageIndex ?? 0}`;
    let acc = stageAccById.get(rawStageId);
    if (!acc) {
      const stageNumericId = hashToPositiveInt(rawStageId);
      acc = {
        stage: {
          id: stageNumericId,
          title: m.stageName?.trim() || 'Main Stage',
          formatType: normalizeStageFormat(m.stageName),
          status: summary.status,
          sequenceNumber: (m.stageIndex ?? 0) + 1,
          rounds: [],
        },
        roundsByKey: new Map<string, Cs2TournamentRound>(),
      };
      stageAccById.set(rawStageId, acc);
    }

    const rawStageObj = stageMetaById.get(rawStageId);
    const roundGroup = extractBlastRoundGroup(m.matchName, rawStageObj?.format || acc.stage.formatType);
    const roundKey = `${roundGroup.bracketType}::${roundGroup.name}`;
    let round = acc.roundsByKey.get(roundKey);
    if (!round) {
      round = {
        id: hashToPositiveInt(`${rawStageId}:${roundKey}`),
        name: roundGroup.name,
        roundIndex: roundGroup.roundIndex,
        bracketType: roundGroup.bracketType,
        matches: [],
      };
      acc.roundsByKey.set(roundKey, round);
    }

    const side1 = m.teams?.[0];
    const side2 = m.teams?.[1];
    const team1Obj = side1?.team?.id ? teamsByUuid.get(side1.team.id) : undefined;
    const team2Obj = side2?.team?.id ? teamsByUuid.get(side2.team.id) : undefined;

    const team1Id = side1?.team?.id ? hashToPositiveInt(side1.team.id) : null;
    const team2Id = side2?.team?.id ? hashToPositiveInt(side2.team.id) : null;
    const t1Score = typeof side1?.score === 'number' && Number.isFinite(side1.score) ? side1.score : null;
    const t2Score = typeof side2?.score === 'number' && Number.isFinite(side2.score) ? side2.score : null;
    const boType = parseBoType(m.matchType);

    const { status: matchStatus, winnerSide } = inferMatchStatus(
      t1Score,
      t2Score,
      boType,
      m.scheduledAt,
      acc.stage.status,
    );

    const matchStreamCount = m.metadata?.externalStreamUrl ? 1 : 0;

    const normalizedMatch: Cs2TournamentMatch = {
      id: hashToPositiveInt(m.matchId),
      slug: m.matchId,
      roundId: round.id,
      stageId: acc.stage.id,
      status: matchStatus,
      boType,
      startDate: m.scheduledAt || undefined,
      team1Id,
      team2Id,
      team1Score: t1Score,
      team2Score: t2Score,
      winnerTeamId: winnerSide === 1 ? team1Id : winnerSide === 2 ? team2Id : null,
      prevMatch1Id: null,
      prevMatch2Id: null,
      team1Name: team1Obj?.name || side1?.team?.name || 'TBD',
      team1Acronym: team1Obj?.acronym || side1?.team?.shortName?.toUpperCase(),
      team1ImageUrl:
        team1Obj?.imageUrl ||
        (side1?.team?.id
          ? toProxiedTournamentImageUrl(
              `${BLAST_ASSETS_BASE}/teams/${encodeURIComponent(side1.team.id)}?height=128&format=webp`,
            )
          : undefined),
      team2Name: team2Obj?.name || side2?.team?.name || 'TBD',
      team2Acronym: team2Obj?.acronym || side2?.team?.shortName?.toUpperCase(),
      team2ImageUrl:
        team2Obj?.imageUrl ||
        (side2?.team?.id
          ? toProxiedTournamentImageUrl(
              `${BLAST_ASSETS_BASE}/teams/${encodeURIComponent(side2.team.id)}?height=128&format=webp`,
            )
          : undefined),
      games: [],
      streamsCount: matchStreamCount,
    };

    round.matches.push(normalizedMatch);
  }

  const stages: Cs2TournamentStage[] = Array.from(stageAccById.values())
    .sort((a, b) => a.stage.sequenceNumber - b.stage.sequenceNumber)
    .map((acc) => ({
      ...acc.stage,
      rounds: Array.from(acc.roundsByKey.values()).sort(
        (a, b) => a.roundIndex - b.roundIndex || a.id - b.id,
      ),
    }));

  const allMatches = stages.flatMap((s) => s.rounds.flatMap((r) => r.matches));
  const liveMatchesCount = allMatches.filter((m) => m.status === 'current').length;

  const detail: Cs2TournamentDetail = {
    tournament: {
      ...summary,
      teamsCount: Math.max(summary.teamsCount, teamsList.length),
      stagesCount: stages.length,
      description: rawTournament.description?.trim() || undefined,
      countryName: rawTournament.location?.trim() || undefined,
      eventScope: rawTournament.circuit?.name?.trim() || undefined,
    },
    streams: dedupeAndRankStreams(collectedStreams),
    teams: teamsList,
    stages,
    prizes: [],
    totalMatches: allMatches.length,
    liveMatchesCount,
    sourceLabel: 'BLAST.tv Live CS2 Telemetry',
    fetchedAt: new Date().toISOString(),
  };

  detailCache.set(slug, {
    detail,
    expiresAt: Date.now() + DETAIL_CACHE_TTL_MS,
  });

  return detail;
}
