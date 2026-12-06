import type { RustServerHourlyPoint, RustServerPlayer, RustServerPlayersMeta } from './rust';

export type Cs2ServerCategory = 'all' | 'competitive' | 'community' | 'modded';

export type Cs2ServerTypeLabel = 'Competitive' | 'Community' | 'Modded';

export type Cs2PlayerSort = 'visit' | 'duration' | 'score' | 'name';

export type Cs2ServerHourlyPoint = RustServerHourlyPoint;

export type Cs2ServerPlayer = RustServerPlayer;

export type Cs2ServerPlayersMeta = RustServerPlayersMeta;

export interface Cs2ServerSummary {
  id: string;
  name: string;
  category: Cs2ServerTypeLabel;
  rawTypeLabel: string;
  modeLabel: string;
  ip: string;
  port: number;
  address: string;
  connectCommand: string;
  steamConnectUrl: string;
  countryCode?: string;
  regionLabel?: string;
  players: number;
  maxPlayers: number;
  bots?: number;
  peak24h?: number;
  hourlyPop24h?: Cs2ServerHourlyPoint[];
  tickRate?: string;
  mapName: string;
  mapImageUrl?: string;
  is247?: boolean;
  hasPrime?: boolean;
  hasSkinsPlugin?: boolean;
  online: boolean;
  sourceUrl: string;
}

export interface Cs2ServerDetail {
  server: Cs2ServerSummary;
  bio: string;
  versionLabel?: string;
  globalRank?: string;
  versionRank?: string;
  countryRank?: string;
  mapImageUrl?: string;
  links: Array<{ label: string; url: string; host?: string }>;
  playersMeta: Cs2ServerPlayersMeta;
  players: Cs2ServerPlayer[];
}

export interface Cs2ServerListResponse {
  servers: Cs2ServerSummary[];
  category: Cs2ServerCategory;
  query: string;
  page: number;
  hasMore: boolean;
}

export interface Cs2ServerPlayersResponse {
  playersMeta: Cs2ServerPlayersMeta;
  players: Cs2ServerPlayer[];
}
