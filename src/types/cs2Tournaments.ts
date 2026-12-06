export type Cs2TournamentFilter = 'all' | 'majors' | 'live' | 'upcoming' | 'finished';

export type Cs2TournamentStatus = 'current' | 'upcoming' | 'finished';

export type Cs2TournamentTier = 's' | 'a' | 'b' | 'c' | 'other';

export interface Cs2TournamentSummary {
  id: number;
  slug: string;
  name: string;
  shortName?: string;
  tier: Cs2TournamentTier;
  tierLabel: string;
  isMajor: boolean;
  status: Cs2TournamentStatus;
  startDate: string;
  endDate: string;
  prizeUsd: number;
  eventType: 'lan' | 'online' | 'unknown';
  imageUrl?: string;
  bannerUrl?: string;
  teamsCount: number;
  stagesCount: number;
  locationLabel?: string;
}

export interface Cs2TournamentStream {
  id: string;
  name: string;
  rawUrl: string;
  embedUrl?: string;
  platform: 'Twitch' | 'YouTube' | 'Kick' | 'Other';
  language: string;
  official: boolean;
  viewers: number;
  isLive: boolean;
  previewImageUrl?: string;
  channelImageUrl?: string;
}

export interface Cs2TournamentPlayer {
  id: number;
  slug: string;
  nickname: string;
  fullName: string;
  isCoach: boolean;
  countryId?: number | null;
  rating6Mo: number | null;
  totalPrizeUsd: number;
  imageUrl?: string;
  joinedAt?: string;
}

export interface Cs2TournamentTeam {
  id: number;
  slug: string;
  name: string;
  acronym?: string;
  rank: number | null;
  countryName?: string;
  countryCode?: string;
  imageUrl?: string;
  place?: string | null;
  prizeMoneyUsd?: number | null;
  players: Cs2TournamentPlayer[];
  coaches: Cs2TournamentPlayer[];
}

export interface Cs2TournamentGameMap {
  id: number;
  mapName?: string;
  team1Score?: number | null;
  team2Score?: number | null;
  winnerTeamId?: number | null;
}

export interface Cs2TournamentMatch {
  id: number;
  slug?: string;
  roundId: number;
  stageId?: number;
  status: Cs2TournamentStatus;
  boType: number;
  startDate?: string;
  team1Id: number | null;
  team2Id: number | null;
  team1Score: number | null;
  team2Score: number | null;
  winnerTeamId: number | null;
  prevMatch1Id: number | null;
  prevMatch2Id: number | null;
  prevMatch1Winner?: boolean | null;
  prevMatch2Winner?: boolean | null;
  team1Name: string;
  team1Acronym?: string;
  team1ImageUrl?: string;
  team2Name: string;
  team2Acronym?: string;
  team2ImageUrl?: string;
  games: Cs2TournamentGameMap[];
  streamsCount: number;
}

export interface Cs2TournamentRound {
  id: number;
  name: string;
  roundIndex: number;
  bracketType: 'upper' | 'lower' | 'grand_final' | 'default';
  matches: Cs2TournamentMatch[];
}

export interface Cs2TournamentStage {
  id: number;
  title: string;
  formatType: 'swiss' | 'playoff' | 'group' | 'round_robin' | 'other';
  status: Cs2TournamentStatus;
  sequenceNumber: number;
  rounds: Cs2TournamentRound[];
}

export interface Cs2StandingRow {
  rank: number;
  team: Cs2TournamentTeam;
  played: number;
  wins: number;
  losses: number;
  mapWins: number;
  mapLosses: number;
  mapDiff: number;
  recordLabel: string;
  placeLabel: string | null;
  prizeUsd: number | null;
}

export interface Cs2TournamentPrizeRow {
  place: string;
  prizeUsd: number;
  teamId: number | null;
}

export interface Cs2TournamentDetail {
  tournament: Cs2TournamentSummary & {
    description?: string;
    countryName?: string;
    cityName?: string;
    venueName?: string;
    eventScope?: string;
  };
  streams: Cs2TournamentStream[];
  teams: Cs2TournamentTeam[];
  stages: Cs2TournamentStage[];
  prizes: Cs2TournamentPrizeRow[];
  totalMatches: number;
  liveMatchesCount: number;
  sourceLabel: string;
  fetchedAt: string;
}

export interface Cs2TournamentListResponse {
  filter: Cs2TournamentFilter;
  query: string;
  page: number;
  totalCount: number;
  hasMore: boolean;
  counts: Record<Cs2TournamentFilter, number>;
  tournaments: Cs2TournamentSummary[];
  fetchedAt: string;
}
