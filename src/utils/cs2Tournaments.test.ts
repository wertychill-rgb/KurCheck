import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyBlastTierAndMajor,
  computeStageStandings,
  dedupeAndRankStreams,
  extractBlastRoundGroup,
  filterAndSortTournaments,
  formatCs2MapName,
  formatPrizePool,
  formatTournamentDateRange,
  isMajorTournament,
  mergeUniqueTournaments,
  parsePrizePoolUsd,
  partitionStageBracket,
  splitTeamRoster,
  toProxiedTournamentImageUrl,
} from './cs2Tournaments';
import type {
  Cs2TournamentMatch,
  Cs2TournamentStage,
  Cs2TournamentStream,
  Cs2TournamentSummary,
  Cs2TournamentTeam,
} from '../types/cs2Tournaments';

test('isMajorTournament detects CS2 Majors while excluding RMR/qualifiers', () => {
  assert.equal(isMajorTournament('PGL Major Singapore 2026', 's'), true);
  assert.equal(isMajorTournament('IEM Cologne Major 2026', 's'), true);
  assert.equal(isMajorTournament('Europe RMR Qualifier', 'b'), false);
  assert.equal(isMajorTournament('BLAST Rivals Fall 2026', 's'), false);
});

test('formatPrizePool and date formatting work reliably', () => {
  assert.equal(formatPrizePool(1170000), '$1,170,000');
  assert.equal(formatPrizePool(0), 'TBD');
  assert.equal(formatCs2MapName('de_mirage'), 'Mirage');
  const range = formatTournamentDateRange('2026-11-25T00:00:00Z', '2026-12-13T00:00:00Z');
  assert.match(range, /Nov 25 – Dec 13, 2026/);
});

test('toProxiedTournamentImageUrl wraps allowed external CDN URLs and skips blocked hosts', () => {
  assert.equal(
    toProxiedTournamentImageUrl('https://files.bo3.gg/uploads/team/1.webp'),
    '/api/image-proxy?url=https%3A%2F%2Ffiles.bo3.gg%2Fuploads%2Fteam%2F1.webp',
  );
  assert.equal(
    toProxiedTournamentImageUrl('https://assets.blast.tv/images/tournament/pgl-singapore-major-2026?width=256'),
    '/api/image-proxy?url=https%3A%2F%2Fassets.blast.tv%2Fimages%2Ftournament%2Fpgl-singapore-major-2026%3Fwidth%3D256',
  );
  assert.equal(
    toProxiedTournamentImageUrl('https://static-cdn.jtvnw.net/avatar.png'),
    '/api/image-proxy?url=https%3A%2F%2Fstatic-cdn.jtvnw.net%2Favatar.png',
  );
  assert.equal(toProxiedTournamentImageUrl('https://files.kick.com/images/user/1/a.webp'), undefined);
  assert.equal(toProxiedTournamentImageUrl('https://dbxmjjzl5pc1g.cloudfront.net/a.png'), undefined);
  assert.equal(toProxiedTournamentImageUrl('http://insecure.example/a.png'), undefined);
});

test('filterAndSortTournaments prioritizes live & major events and filters search', () => {
  const sample: Cs2TournamentSummary[] = [
    {
      id: 1,
      slug: 'finished-a',
      name: 'CCT Europe Series',
      tier: 'b',
      tierLabel: 'B-Tier',
      isMajor: false,
      status: 'finished',
      startDate: '2026-11-01T00:00:00Z',
      endDate: '2026-11-10T00:00:00Z',
      prizeUsd: 50000,
      eventType: 'online',
      teamsCount: 16,
      stagesCount: 2,
    },
    {
      id: 2,
      slug: 'pgl-major-singapore-2026',
      name: 'PGL Major Singapore 2026',
      tier: 's',
      tierLabel: 'Major',
      isMajor: true,
      status: 'current',
      startDate: '2026-11-25T00:00:00Z',
      endDate: '2026-12-13T00:00:00Z',
      prizeUsd: 1170000,
      eventType: 'lan',
      teamsCount: 16,
      stagesCount: 3,
      locationLabel: 'Singapore',
    },
    {
      id: 3,
      slug: 'iem-katowice-2027',
      name: 'IEM Katowice 2027',
      tier: 's',
      tierLabel: 'S-Tier',
      isMajor: false,
      status: 'upcoming',
      startDate: '2027-02-01T00:00:00Z',
      endDate: '2027-02-12T00:00:00Z',
      prizeUsd: 1000000,
      eventType: 'lan',
      teamsCount: 24,
      stagesCount: 2,
      locationLabel: 'Katowice, Poland',
    },
  ];

  const all = filterAndSortTournaments(sample, 'all', '');
  assert.equal(all[0].slug, 'pgl-major-singapore-2026');
  assert.equal(all[1].slug, 'iem-katowice-2027');

  const majors = filterAndSortTournaments(sample, 'majors', '');
  assert.equal(majors.length, 2);

  const searchRes = filterAndSortTournaments(sample, 'all', 'singapore');
  assert.equal(searchRes.length, 1);
  assert.equal(searchRes[0].id, 2);

  const merged = mergeUniqueTournaments([sample[0], { ...sample[0], teamsCount: 20 }]);
  assert.equal(merged[0].teamsCount, 20);
});

test('dedupeAndRankStreams ranks official and high-viewer streams first', () => {
  const streams: Cs2TournamentStream[] = [
    {
      id: '1',
      name: 'CommunityCaster',
      rawUrl: 'https://www.twitch.tv/community/',
      platform: 'Twitch',
      language: 'en',
      official: false,
      viewers: 45000,
      isLive: true,
    },
    {
      id: '2',
      name: 'PGL',
      rawUrl: 'https://www.twitch.tv/pgl',
      platform: 'Twitch',
      language: 'en',
      official: true,
      viewers: 12000,
      isLive: true,
    },
    {
      id: '3',
      name: 'PGL Mirror',
      rawUrl: 'https://www.twitch.tv/pgl',
      platform: 'Twitch',
      language: 'en',
      official: true,
      viewers: 18500,
      isLive: true,
    },
  ];

  const ranked = dedupeAndRankStreams(streams);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].name, 'PGL Mirror');
  assert.equal(ranked[0].viewers, 18500);
  assert.equal(ranked[1].name, 'CommunityCaster');
});

test('splitTeamRoster separates coaches and sorts players by rating', () => {
  const { players, coaches } = splitTeamRoster([
    { id: 1, slug: 'c1', nickname: 'B1ad3', fullName: 'Andrii', isCoach: true, rating6Mo: null, totalPrizeUsd: 500000 },
    { id: 2, slug: 'p1', nickname: 'b1t', fullName: 'Valerii', isCoach: false, rating6Mo: 6.2, totalPrizeUsd: 1200000 },
    { id: 3, slug: 'p2', nickname: 'jL', fullName: 'Justinas', isCoach: false, rating6Mo: 6.5, totalPrizeUsd: 900000 },
    { id: 3, slug: 'p2', nickname: 'jL', fullName: 'Justinas', isCoach: false, rating6Mo: 6.5, totalPrizeUsd: 900000 },
  ]);

  assert.equal(coaches.length, 1);
  assert.equal(players.length, 2);
  assert.equal(players[0].nickname, 'jL');
});

test('computeStageStandings calculates W-L, map diff, and placement accurately', () => {
  const teams: Cs2TournamentTeam[] = [
    { id: 10, slug: 'vitality', name: 'Vitality', acronym: 'VIT', rank: 1, place: '1st', prizeMoneyUsd: 500000, players: [], coaches: [] },
    { id: 20, slug: 'navi', name: 'Natus Vincere', acronym: 'NAVI', rank: 3, place: '2nd', prizeMoneyUsd: 170000, players: [], coaches: [] },
  ];
  const stage: Cs2TournamentStage = {
    id: 100,
    title: 'Swiss Stage',
    formatType: 'swiss',
    status: 'finished',
    sequenceNumber: 1,
    rounds: [
      { id: 1, name: 'Round 1', roundIndex: 1, bracketType: 'default', matches: [] },
    ],
  };
  const matches: Cs2TournamentMatch[] = [
    {
      id: 900,
      roundId: 1,
      stageId: 100,
      status: 'finished',
      boType: 3,
      team1Id: 10,
      team2Id: 20,
      team1Score: 2,
      team2Score: 1,
      winnerTeamId: 10,
      prevMatch1Id: null,
      prevMatch2Id: null,
      team1Name: 'Vitality',
      team2Name: 'Natus Vincere',
      games: [],
      streamsCount: 0,
    },
  ];

  const table = computeStageStandings(stage, matches, teams);
  assert.equal(table.length, 2);
  assert.equal(table[0].team.id, 10);
  assert.equal(table[0].wins, 1);
  assert.equal(table[0].mapDiff, 1);
  assert.equal(table[1].team.id, 20);
  assert.equal(table[1].losses, 1);
  assert.equal(table[1].mapDiff, -1);
});

test('partitionStageBracket separates double elimination and merges single elimination grand final', () => {
  const singleStage: Cs2TournamentStage = {
    id: 1,
    title: 'Playoffs',
    formatType: 'playoff',
    status: 'finished',
    sequenceNumber: 1,
    rounds: [
      { id: 1, name: 'Quarterfinal', roundIndex: 1, bracketType: 'default', matches: [] },
      { id: 2, name: 'Semifinal', roundIndex: 2, bracketType: 'default', matches: [] },
      { id: 3, name: 'Grand final', roundIndex: 3, bracketType: 'grand_final', matches: [] },
    ],
  };
  const singlePart = partitionStageBracket(singleStage);
  assert.equal(singlePart.mode, 'elimination');
  assert.equal(singlePart.upperRounds.length, 3);
  assert.equal(singlePart.lowerRounds.length, 0);

  const doubleStage: Cs2TournamentStage = {
    id: 2,
    title: 'Group A',
    formatType: 'playoff',
    status: 'finished',
    sequenceNumber: 1,
    rounds: [
      { id: 10, name: 'UB QF', roundIndex: 1, bracketType: 'upper', matches: [] },
      { id: 11, name: 'LB QF', roundIndex: 2, bracketType: 'lower', matches: [] },
    ],
  };
  const doublePart = partitionStageBracket(doubleStage);
  assert.equal(doublePart.mode, 'elimination');
  assert.equal(doublePart.upperRounds.length, 1);
  assert.equal(doublePart.lowerRounds.length, 1);
});

test('BLAST helpers parse prize pools, classify Majors/S-tier, and group Swiss & Playoff rounds', () => {
  assert.equal(parsePrizePoolUsd('$1,250,000'), 1250000);
  assert.equal(parsePrizePoolUsd(null), 0);

  const major = classifyBlastTierAndMajor('PGL Singapore Major 2026', 1250000);
  assert.equal(major.isMajor, true);
  assert.equal(major.tier, 's');

  const sTier = classifyBlastTierAndMajor('IEM Beijing 2026', 1250000);
  assert.equal(sTier.isMajor, false);
  assert.equal(sTier.tier, 's');

  const swiss = extractBlastRoundGroup('2-1 Match 3', 'swiss-16');
  assert.equal(swiss.name, 'Round 4 (2-1)');
  assert.equal(swiss.bracketType, 'default');

  const qf = extractBlastRoundGroup('Quarter Final 2', 'single-elim-8');
  assert.equal(qf.name, 'Quarterfinals');
  assert.equal(qf.bracketType, 'upper');

  const gf = extractBlastRoundGroup('Grand Final', 'single-elim-8');
  assert.equal(gf.name, 'Grand Final');
  assert.equal(gf.bracketType, 'grand_final');
});
