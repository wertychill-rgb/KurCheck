import type {
  Cs2StandingRow,
  Cs2TournamentFilter,
  Cs2TournamentMatch,
  Cs2TournamentPlayer,
  Cs2TournamentRound,
  Cs2TournamentStage,
  Cs2TournamentStatus,
  Cs2TournamentStream,
  Cs2TournamentSummary,
  Cs2TournamentTeam,
  Cs2TournamentTier,
} from '../types/cs2Tournaments';

export function normalizeTournamentTier(rawTier?: string | null): Cs2TournamentTier {
  const val = (rawTier || '').trim().toLowerCase();
  if (val === 's' || val === 's-tier') return 's';
  if (val === 'a' || val === 'a-tier') return 'a';
  if (val === 'b' || val === 'b-tier') return 'b';
  if (val === 'c' || val === 'c-tier') return 'c';
  return 'other';
}

export function isMajorTournament(name: string, tier: Cs2TournamentTier): boolean {
  return /\bmajor\b/i.test(name) && (tier === 's' || tier === 'a' || !/qualifier|rmr|open/i.test(name));
}

export function formatTierBadge(tier: Cs2TournamentTier, isMajor: boolean): string {
  if (isMajor) return 'Major';
  if (tier === 's') return 'S-Tier';
  if (tier === 'a') return 'A-Tier';
  if (tier === 'b') return 'B-Tier';
  if (tier === 'c') return 'C-Tier';
  return 'Event';
}

export function normalizeTournamentStatus(rawStatus?: string | null): Cs2TournamentStatus {
  const val = (rawStatus || '').trim().toLowerCase();
  if (val === 'current' || val === 'live' || val === 'ongoing') return 'current';
  if (val === 'upcoming' || val === 'scheduled') return 'upcoming';
  return 'finished';
}

export function formatPrizePool(usd?: number | null): string {
  const amount = typeof usd === 'number' && Number.isFinite(usd) ? Math.max(0, usd) : 0;
  if (amount <= 0) return 'TBD';
  return `$${Math.round(amount).toLocaleString('en-US')}`;
}

export function formatTournamentDateRange(startIso?: string | null, endIso?: string | null): string {
  if (!startIso && !endIso) return 'Dates TBD';
  const fmt = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  };
  if (startIso && endIso) {
    const s = new Date(startIso);
    const e = new Date(endIso);
    if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime())) {
      const sameYear = s.getUTCFullYear() === e.getUTCFullYear();
      const startShort = s.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        ...(sameYear ? {} : { year: 'numeric' }),
        timeZone: 'UTC',
      });
      return `${startShort} – ${fmt(endIso)}`;
    }
    return `${startIso} – ${endIso}`;
  }
  return fmt(startIso || endIso || '');
}

export function toProxiedTournamentImageUrl(rawUrl?: string | null): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('https://')) return undefined;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    // Kick and CloudFront block hotlinking / server proxies via Cloudflare/ORB; skip safely to UI fallback
    if (
      host === 'kick.com' ||
      host.endsWith('.kick.com') ||
      host.endsWith('.cloudfront.net')
    ) {
      return undefined;
    }
    if (
      host === 'bo3.gg' ||
      host.endsWith('.bo3.gg') ||
      host === 'blast.tv' ||
      host.endsWith('.blast.tv') ||
      host === 'jtvnw.net' ||
      host.endsWith('.jtvnw.net') ||
      host === 'ggpht.com' ||
      host.endsWith('.ggpht.com') ||
      host === 'googleusercontent.com' ||
      host.endsWith('.googleusercontent.com')
    ) {
      return `/api/image-proxy?url=${encodeURIComponent(trimmed)}`;
    }
  } catch {
    return undefined;
  }
  return trimmed;
}

export function formatCs2MapName(rawMap?: string | null): string | undefined {
  if (!rawMap) return undefined;
  const cleaned = rawMap.trim().replace(/^de_/i, '').replace(/^cs_/i, '');
  if (!cleaned) return undefined;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function mergeUniqueTournaments(list: Cs2TournamentSummary[]): Cs2TournamentSummary[] {
  const map = new Map<number, Cs2TournamentSummary>();
  for (const item of list) {
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
    } else {
      map.set(item.id, {
        ...existing,
        ...item,
        teamsCount: Math.max(existing.teamsCount, item.teamsCount),
        stagesCount: Math.max(existing.stagesCount, item.stagesCount),
        imageUrl: item.imageUrl || existing.imageUrl,
        bannerUrl: item.bannerUrl || existing.bannerUrl,
        locationLabel: item.locationLabel || existing.locationLabel,
      });
    }
  }
  return Array.from(map.values());
}

const STATUS_WEIGHT: Record<Cs2TournamentStatus, number> = {
  current: 0,
  upcoming: 1,
  finished: 2,
};

const TIER_WEIGHT: Record<Cs2TournamentTier, number> = {
  s: 0,
  a: 1,
  b: 2,
  c: 3,
  other: 4,
};

export function filterAndSortTournaments(
  list: Cs2TournamentSummary[],
  filter: Cs2TournamentFilter,
  query: string,
): Cs2TournamentSummary[] {
  const q = query.trim().toLowerCase();

  const matchesFilter = (t: Cs2TournamentSummary): boolean => {
    if (filter === 'majors') return t.isMajor || t.tier === 's';
    if (filter === 'live') return t.status === 'current';
    if (filter === 'upcoming') return t.status === 'upcoming';
    if (filter === 'finished') return t.status === 'finished';
    return true;
  };

  const matchesQuery = (t: Cs2TournamentSummary): boolean => {
    if (!q) return true;
    const haystack = [
      t.name,
      t.shortName || '',
      t.slug,
      t.tierLabel,
      t.locationLabel || '',
      t.eventType,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  };

  return list
    .filter((t) => matchesFilter(t) && matchesQuery(t))
    .sort((a, b) => {
      if (filter === 'all' || filter === 'majors') {
        const sw = STATUS_WEIGHT[a.status] - STATUS_WEIGHT[b.status];
        if (sw !== 0) return sw;
        if (a.isMajor !== b.isMajor) return a.isMajor ? -1 : 1;
      }

      if (a.status === 'upcoming' && b.status === 'upcoming') {
        const ta = Date.parse(a.startDate) || Number.MAX_SAFE_INTEGER;
        const tb = Date.parse(b.startDate) || Number.MAX_SAFE_INTEGER;
        if (ta !== tb) return ta - tb;
      }

      const tbDate = Date.parse(b.startDate) || 0;
      const taDate = Date.parse(a.startDate) || 0;
      if (a.status === 'current' && b.status === 'current') {
        if (a.isMajor !== b.isMajor) return a.isMajor ? -1 : 1;
        const tw = TIER_WEIGHT[a.tier] - TIER_WEIGHT[b.tier];
        if (tw !== 0) return tw;
        return b.prizeUsd - a.prizeUsd;
      }

      if (tbDate !== taDate) return tbDate - taDate;
      return TIER_WEIGHT[a.tier] - TIER_WEIGHT[b.tier];
    });
}

export function resolveStreamPlatform(
  platformNum?: number | null,
  rawUrl?: string | null,
): Cs2TournamentStream['platform'] {
  const url = (rawUrl || '').toLowerCase();
  if (url.includes('twitch.tv') || platformNum === 1) return 'Twitch';
  if (url.includes('youtube.com') || url.includes('youtu.be') || platformNum === 2) return 'YouTube';
  if (url.includes('kick.com') || platformNum === 3) return 'Kick';
  return 'Other';
}

export function dedupeAndRankStreams(streams: Cs2TournamentStream[]): Cs2TournamentStream[] {
  const byKey = new Map<string, Cs2TournamentStream>();
  for (const s of streams) {
    if (!s.rawUrl) continue;
    const key = s.rawUrl.trim().toLowerCase().replace(/\/+$/, '');
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, s);
    } else {
      byKey.set(key, {
        ...prev,
        ...s,
        official: prev.official || s.official,
        viewers: Math.max(prev.viewers, s.viewers),
        isLive: prev.isLive || s.isLive,
        previewImageUrl: s.previewImageUrl || prev.previewImageUrl,
        channelImageUrl: s.channelImageUrl || prev.channelImageUrl,
      });
    }
  }

  return Array.from(byKey.values()).sort((a, b) => {
    if (a.official !== b.official) return a.official ? -1 : 1;
    if (a.viewers !== b.viewers) return b.viewers - a.viewers;
    if (a.language === 'en' && b.language !== 'en') return -1;
    if (b.language === 'en' && a.language !== 'en') return 1;
    return a.name.localeCompare(b.name);
  });
}

export function splitTeamRoster(rawPlayers: Cs2TournamentPlayer[]): {
  players: Cs2TournamentPlayer[];
  coaches: Cs2TournamentPlayer[];
} {
  const seen = new Set<number>();
  const players: Cs2TournamentPlayer[] = [];
  const coaches: Cs2TournamentPlayer[] = [];

  for (const p of rawPlayers) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    if (p.isCoach) {
      coaches.push(p);
    } else {
      players.push(p);
    }
  }

  players.sort((a, b) => (b.rating6Mo ?? -1) - (a.rating6Mo ?? -1));
  return { players, coaches };
}

export function parsePlacementRank(place?: string | null): number {
  if (!place) return 9999;
  const match = place.match(/\d+/);
  return match ? Number.parseInt(match[0], 10) : 9999;
}

export function computeStageStandings(
  stage: Cs2TournamentStage | null,
  allMatches: Cs2TournamentMatch[],
  teams: Cs2TournamentTeam[],
): Cs2StandingRow[] {
  const teamMap = new Map<number, Cs2TournamentTeam>();
  for (const t of teams) teamMap.set(t.id, t);

  const stageMatches = stage
    ? allMatches.filter((m) => m.stageId === stage.id || stage.rounds.some((r) => r.id === m.roundId))
    : allMatches;

  const participantIds = new Set<number>();
  for (const m of stageMatches) {
    if (m.team1Id) participantIds.add(m.team1Id);
    if (m.team2Id) participantIds.add(m.team2Id);
  }
  // If stage hasn't populated team IDs yet (upcoming playoffs), fall back cleanly to tournament teams
  const targetTeamIds =
    participantIds.size > 0
      ? Array.from(participantIds)
      : teams.map((t) => t.id);

  const stats = new Map<
    number,
    { played: number; wins: number; losses: number; mapWins: number; mapLosses: number }
  >();
  for (const tid of targetTeamIds) {
    stats.set(tid, { played: 0, wins: 0, losses: 0, mapWins: 0, mapLosses: 0 });
  }

  for (const m of stageMatches) {
    if (m.status !== 'finished') continue;
    if (!m.team1Id || !m.team2Id) continue;

    const s1 = stats.get(m.team1Id) ?? { played: 0, wins: 0, losses: 0, mapWins: 0, mapLosses: 0 };
    const s2 = stats.get(m.team2Id) ?? { played: 0, wins: 0, losses: 0, mapWins: 0, mapLosses: 0 };

    const score1 = typeof m.team1Score === 'number' ? m.team1Score : 0;
    const score2 = typeof m.team2Score === 'number' ? m.team2Score : 0;

    s1.played += 1;
    s2.played += 1;
    s1.mapWins += score1;
    s1.mapLosses += score2;
    s2.mapWins += score2;
    s2.mapLosses += score1;

    const team1Won =
      m.winnerTeamId != null
        ? m.winnerTeamId === m.team1Id
        : score1 > score2;
    const team2Won =
      m.winnerTeamId != null
        ? m.winnerTeamId === m.team2Id
        : score2 > score1;

    if (team1Won) {
      s1.wins += 1;
      s2.losses += 1;
    } else if (team2Won) {
      s2.wins += 1;
      s1.losses += 1;
    }

    stats.set(m.team1Id, s1);
    stats.set(m.team2Id, s2);
  }

  const rows: Cs2StandingRow[] = [];
  for (const tid of targetTeamIds) {
    const team = teamMap.get(tid);
    if (!team) continue;
    const st = stats.get(tid) ?? { played: 0, wins: 0, losses: 0, mapWins: 0, mapLosses: 0 };
    rows.push({
      rank: 0,
      team,
      played: st.played,
      wins: st.wins,
      losses: st.losses,
      mapWins: st.mapWins,
      mapLosses: st.mapLosses,
      mapDiff: st.mapWins - st.mapLosses,
      recordLabel: `${st.wins}-${st.losses}`,
      placeLabel: team.place ?? null,
      prizeUsd: team.prizeMoneyUsd ?? null,
    });
  }

  rows.sort((a, b) => {
    // If stage has played matches, sort primarily by match wins then map diff
    if (a.played > 0 || b.played > 0) {
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (a.losses !== b.losses) return a.losses - b.losses;
      if (b.mapDiff !== a.mapDiff) return b.mapDiff - a.mapDiff;
      if (b.mapWins !== a.mapWins) return b.mapWins - a.mapWins;
    }
    const pa = parsePlacementRank(a.placeLabel);
    const pb = parsePlacementRank(b.placeLabel);
    if (pa !== pb) return pa - pb;
    const ra = a.team.rank ?? 9999;
    const rb = b.team.rank ?? 9999;
    if (ra !== rb) return ra - rb;
    return a.team.name.localeCompare(b.team.name);
  });

  return rows.map((row, idx) => ({ ...row, rank: idx + 1 }));
}

export interface BracketColumnPartition {
  mode: 'elimination' | 'swiss';
  upperRounds: Cs2TournamentRound[];
  lowerRounds: Cs2TournamentRound[];
  grandFinalRounds: Cs2TournamentRound[];
  swissRounds: Cs2TournamentRound[];
}

export function partitionStageBracket(stage: Cs2TournamentStage): BracketColumnPartition {
  const sortedRounds = [...stage.rounds].sort((a, b) => a.roundIndex - b.roundIndex || a.id - b.id);

  if (stage.formatType === 'swiss' || stage.formatType === 'round_robin') {
    return {
      mode: 'swiss',
      upperRounds: [],
      lowerRounds: [],
      grandFinalRounds: [],
      swissRounds: sortedRounds,
    };
  }

  const lowerRounds = sortedRounds.filter((r) => r.bracketType === 'lower');
  const grandFinalRounds = sortedRounds.filter((r) => r.bracketType === 'grand_final');
  const upperRounds = sortedRounds.filter(
    (r) => r.bracketType === 'upper' || r.bracketType === 'default',
  );

  // Notice: in single elimination (Quarterfinal -> Semifinal -> Grand final),
  // put grandFinalRounds right after upperRounds if there is no lower bracket!
  if (lowerRounds.length === 0) {
    return {
      mode: 'elimination',
      upperRounds: [...upperRounds, ...grandFinalRounds].sort(
        (a, b) => a.roundIndex - b.roundIndex || a.id - b.id,
      ),
      lowerRounds: [],
      grandFinalRounds: [],
      swissRounds: [],
    };
  }

  return {
    mode: 'elimination',
    upperRounds,
    lowerRounds,
    grandFinalRounds,
    swissRounds: [],
  };
}

export function parsePrizePoolUsd(raw?: string | number | null): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 0;
  }
  if (typeof raw !== 'string') return 0;
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return 0;
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 0;
}

export function classifyBlastTierAndMajor(
  name: string,
  prizeUsd: number,
): { tier: Cs2TournamentTier; isMajor: boolean } {
  const cleanName = name.trim();
  const isMajor = /\bmajor\b/i.test(cleanName) && !/\b(rmr|qualifier|open|showdown)\b/i.test(cleanName);
  if (isMajor) {
    return { tier: 's', isMajor: true };
  }
  if (
    prizeUsd >= 250_000 ||
    /\b(iem|intel extreme masters|esl pro league|blast premier|esports world cup|pgl|fissure|starladder|thunderpick world championship)\b/i.test(
      cleanName,
    )
  ) {
    return { tier: 's', isMajor: false };
  }
  if (prizeUsd >= 75_000 || /\b(challenger|rising|showdown)\b/i.test(cleanName)) {
    return { tier: 'a', isMajor: false };
  }
  if (prizeUsd >= 20_000) {
    return { tier: 'b', isMajor: false };
  }
  return { tier: prizeUsd > 0 ? 'c' : 'a', isMajor: false };
}

export function extractBlastRoundGroup(
  matchName?: string | null,
  stageFormat?: string | null,
): {
  name: string;
  roundIndex: number;
  bracketType: Cs2TournamentRound['bracketType'];
} {
  const raw = (matchName || '').trim();
  const fmt = (stageFormat || '').toLowerCase();

  // Swiss pattern e.g. "0-0 Match 1", "2-1 Match 3"
  const swissMatch = raw.match(/^(\d+)\s*-\s*(\d+)\b/i);
  if (swissMatch || fmt.includes('swiss')) {
    if (swissMatch) {
      const wins = Number.parseInt(swissMatch[1], 10);
      const losses = Number.parseInt(swissMatch[2], 10);
      const swissRoundNum = wins + losses + 1;
      // Order within same round: higher wins first (2-0 before 1-1 before 0-2)
      const roundIndex = swissRoundNum * 10 + (losses - wins + 5);
      return {
        name: `Round ${swissRoundNum} (${wins}-${losses})`,
        roundIndex,
        bracketType: 'default',
      };
    }
    const stripped = raw.replace(/\s*(?:match|game)\s*#?\d+$/i, '').trim() || 'Swiss Round';
    return { name: stripped, roundIndex: 50, bracketType: 'default' };
  }

  const lowerName = raw.toLowerCase();
  const isLower = /\b(lower|lb|loser)\b/i.test(lowerName);
  const isGrandFinal = /\bgrand\s*final\b/i.test(lowerName);
  const isConsolidation = /\bconsolidation\b/i.test(lowerName);
  const bracketType: Cs2TournamentRound['bracketType'] = isGrandFinal
    ? 'grand_final'
    : isLower
      ? 'lower'
      : 'upper';

  if (isGrandFinal) {
    return { name: 'Grand Final', roundIndex: 90, bracketType: 'grand_final' };
  }
  if (/\b3rd\s*place|third\s*place\b/i.test(lowerName)) {
    return { name: '3rd Place Decider', roundIndex: 85, bracketType: 'grand_final' };
  }
  if (isConsolidation) {
    return { name: 'Consolidation Final', roundIndex: 80, bracketType: isLower ? 'lower' : 'upper' };
  }
  if (/\bsemi[\s-]*final/i.test(lowerName)) {
    return {
      name: isLower ? 'Lower Semifinals' : 'Semifinals',
      roundIndex: isLower ? 60 : 50,
      bracketType,
    };
  }
  if (/\bquarter[\s-]*final/i.test(lowerName)) {
    return {
      name: isLower ? 'Lower Quarterfinals' : 'Quarterfinals',
      roundIndex: isLower ? 40 : 30,
      bracketType,
    };
  }
  if (/\bfinal\b/i.test(lowerName)) {
    return {
      name: isLower ? 'Lower Final' : 'Upper Final',
      roundIndex: isLower ? 75 : 70,
      bracketType,
    };
  }
  if (/\bround of (\d+)/i.test(lowerName)) {
    const num = Number.parseInt(lowerName.match(/\bround of (\d+)/i)?.[1] || '16', 10);
    return {
      name: `${isLower ? 'Lower ' : ''}Round of ${num}`,
      roundIndex: Math.max(1, 30 - num),
      bracketType,
    };
  }
  const roundNumMatch = lowerName.match(/\bround\s*(\d+)/i);
  if (roundNumMatch) {
    const r = Number.parseInt(roundNumMatch[1], 10);
    return {
      name: `${isLower ? 'Lower ' : ''}Round ${r}`,
      roundIndex: r * 5,
      bracketType,
    };
  }

  const cleaned = raw.replace(/\s*(?:match|game)\s*#?\d+$/i, '').trim() || 'Bracket';
  return { name: cleaned, roundIndex: 20, bracketType };
}
