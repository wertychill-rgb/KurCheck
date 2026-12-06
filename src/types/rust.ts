export type RustServerCategory = 'all' | 'official' | 'community' | 'modded';

export type RustServerTypeLabel = 'Official' | 'Community' | 'Modded';

export type RustPlayerSort = 'visit' | 'duration' | 'score' | 'name';

export interface RustServerHourlyPoint {
  hourOffset: number;
  label: string;
  players: number;
}

export interface RustServerSummary {
  id: string;
  name: string;
  category: RustServerTypeLabel;
  rawTypeLabel: string;
  ip: string;
  port: number;
  address: string;
  connectCommand: string;
  steamConnectUrl: string;
  countryCode?: string;
  regionLabel?: string;
  communityName?: string;
  players: number;
  maxPlayers: number;
  peak24h?: number;
  hourlyPop24h?: RustServerHourlyPoint[];
  queue?: number;
  fps?: number;
  rate?: string;
  groupLimit?: string;
  mapName: string;
  scorePct?: number;
  online: boolean;
  wipeCycle?: string;
  wipeDay?: string;
  wipeTimeUtc?: string;
  nextWipeLabel?: string;
  nextWipeIso?: string;
  sourceUrl: string;
}

export interface RustServerWipeEntry {
  startedAt?: string;
  startedLabel: string;
  lengthLabel: string;
  typeLabel: string;
  isRunning?: boolean;
}

export interface RustServerPlayer {
  rank: number;
  name: string;
  online: boolean;
  totalHours?: string;
  recentHours?: string;
  score?: string;
  profileUrl?: string;
}

export interface RustServerPlayersMeta {
  available: boolean;
  totalTracked: number;
  trackedSince?: string;
  matchedQuery: string;
  sort: RustPlayerSort;
  page: number;
  streamerMasked?: boolean;
  varqServerUrl?: string;
  note?: string;
}

export interface RustServerDetail {
  server: RustServerSummary;
  bio: string;
  lastWipeLabel?: string;
  lastWipeAt?: string;
  lastWipeIso?: string;
  nextWipeWindow?: string;
  mapSize?: string;
  mapImageUrl?: string;
  globalRank?: string;
  regionRank?: string;
  countryRank?: string;
  firstSeen?: string;
  lastSeen?: string;
  links: Array<{ label: string; url: string; host?: string }>;
  scoreBreakdown: Array<{ label: string; pct: number | null }>;
  wipeHistory: RustServerWipeEntry[];
  playersMeta: RustServerPlayersMeta;
  players: RustServerPlayer[];
}

export interface RustServerListResponse {
  servers: RustServerSummary[];
  category: RustServerCategory;
  query: string;
  page: number;
  hasMore: boolean;
}

export interface RustServerPlayersResponse {
  playersMeta: RustServerPlayersMeta;
  players: RustServerPlayer[];
}
