export type Platform = 'steam' | 'roblox' | 'telegram' | 'discord' | 'instagram' | 'facebook';

export type WorkspaceTab =
  | 'overview'
  | 'hours'
  | 'inventory'
  | 'friends'
  | 'compare'
  | 'rust-clans'
  | 'rust-servers'
  | 'cs2-servers'
  | 'cs2-tournaments'
  | 'roblox-servers';

export type RiskLevel = 'Clean' | 'Watchlist' | 'High Risk';

export type RarityTier = 'Standard' | 'Notable' | 'Collector' | 'Ultra-Rare OG';

export interface BanStatus {
  vacBanned: boolean;
  vacBanCount: number;
  gameBanCount: number;
  daysSinceLastBan: number | null;
  tradeBanned: boolean;
  communityBanned: boolean;
  robloxBanned: boolean;
}

export interface GamePlaytime {
  id: string;
  name: string;
  hoursTotal: number;
  hoursRecent2Wk: number;
  iconUrl?: string;
  lastPlayed?: string;
  achievementsUnlocked?: number;
  achievementsTotal?: number;
  isFavorited?: boolean;
}

export interface FavoriteGame {
  id: string;
  name: string;
  creator?: string;
  visits?: number;
  playingNow?: number;
  iconUrl?: string;
  url?: string;
  hoursPlayed?: number;
}

export type ItemRarity = 'Common' | 'Uncommon' | 'Rare' | 'Mythical' | 'Covert' | 'Contraband' | 'Limited' | 'Limited U';

export interface InventoryItem {
  id: string;
  name: string;
  game: string;
  category: string;
  rarity: ItemRarity;
  estimatedUsd: number;
  robuxRap?: number;
  tradable: boolean;
  marketable: boolean;
  iconUrl?: string;
  serialNumber?: number | null;
  floatValue?: string;
}

export interface FriendProfile {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  platform: Platform;
  statusNote: string;
  riskFlag: 'Clean' | 'Watchlist' | 'Banned';
  hoursOrAgeNote: string;
}

export interface ForensicSignal {
  id: string;
  label: string;
  detail: string;
  severity: 'positive' | 'caution' | 'critical';
  weight: number;
}

export interface ForensicAssessment {
  score: number;
  level: RiskLevel;
  summary: string;
  signals: ForensicSignal[];
}

export interface RarityAssessment {
  tier: RarityTier;
  estimatedTotalUsd: number;
  estimatedRobuxRap: number;
  rareItemCount: number;
  ogMilestones: string[];
  summary: string;
}

export interface PrivacyFlags {
  profilePrivate: boolean;
  hoursPrivate: boolean;
  inventoryPrivate: boolean;
  friendsPrivate: boolean;
  inventoryRateLimited?: boolean;
}

export interface SteamCurrentGame {
  name: string;
  appId?: string;
  richPresence?: string;
  logoUrl?: string;
  storeUrl?: string;
  isNonSteam?: boolean;
}

export interface CountryOriginInfo {
  country: string;
  regionOrCity?: string;
  confidence: 'Explicit' | 'Inferred' | 'Unverified';
  evidence: string;
}

export interface ContactEntry {
  id: string;
  type: 'handle' | 'link' | 'email' | 'phone' | 'platform';
  label: string;
  value: string;
  url?: string;
}

export interface GiftProfileItem {
  id: string;
  name: string;
  type: string;
  valueLabel: string;
  rarity?: string;
  iconUrl?: string;
  url?: string;
}

export interface GiftsProfile {
  summary: string;
  totalEstimatedUsd?: number;
  items: GiftProfileItem[];
}

export interface SocialPost {
  id: string;
  text: string;
  publishedAt?: string;
  views?: string;
  likes?: string;
  comments?: string;
  url?: string;
  mediaUrl?: string;
  sourceLabel?: string;
}

export interface PublicDetailEntry {
  label: string;
  value: string;
  url?: string;
}

export interface GroupMembership {
  id: number | string;
  name: string;
  role: string;
  memberCount?: number;
  url?: string;
  platformLabel?: string;
}

export interface AccountDossier {
  id: string;
  platform: Platform;
  dataSource: 'live' | 'sample';
  username: string;
  displayName: string;
  profileUrl: string;
  avatarUrl: string;
  bio: string;
  createdAt: string;
  accountAgeYears: number;
  onlineStatus: string;
  currentGame?: SteamCurrentGame;
  levelOrBadgesCount: number;
  badges: string[];
  bans: BanStatus;
  totalHours: number;
  recentHours2Wk: number;
  games: GamePlaytime[];
  favoritedGames: FavoriteGame[];
  inventory: InventoryItem[];
  friendsCount: number;
  followersCount?: number;
  followingCount?: number;
  postsCount?: number;
  groups?: GroupMembership[];
  avatarRigType?: string;
  verified?: boolean;
  entityKind?: 'User' | 'Channel' | 'Group' | 'Bot' | 'Handle' | 'Page' | 'Creator';
  subscribersOrMembersCount?: number;
  fragmentStatus?: string;
  fragmentTonPrice?: number;
  fragmentOwner?: string;
  fragmentPurchasedAt?: string;
  bannerUrl?: string;
  accentHex?: string;
  discordClanTag?: string;
  lookupResolutionNote?: string;
  summaryNarrative?: string;
  accountExplanation?: string;
  countryOfOrigin?: CountryOriginInfo;
  contacts?: ContactEntry[];
  giftsProfile?: GiftsProfile;
  posts?: SocialPost[];
  extraDetails?: PublicDetailEntry[];
  friends: FriendProfile[];
  privacy: PrivacyFlags;
  forensics: ForensicAssessment;
  rarity: RarityAssessment;
  scannedAt: string;
  isSampleId?: string;
  selfVerified?: boolean;
}

export interface SteamAuthUser {
  steamId64: string;
  displayName: string;
  avatarUrl: string;
  profileUrl: string;
  signedInAt: string;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}
