export type RobloxCategory = 'all' | 'top-playing' | 'trending' | 'rising';

export type RobloxCategoryLabel = 'Top Playing' | 'Trending' | 'Rising' | 'Experience';

export type RobloxServerSort = 'players' | 'ping' | 'fps' | 'open-slots';

export interface RobloxShardHeatPoint {
  index: number;
  shardId: string;
  players: number;
  maxPlayers: number;
  ping?: number;
  fps?: number;
}

export interface RobloxExperienceSummary {
  id: string; // universeId as string
  universeId: number;
  rootPlaceId: number;
  name: string;
  category: RobloxCategoryLabel;
  genre: string;
  creatorName: string;
  creatorId?: number;
  creatorType?: 'User' | 'Group';
  creatorVerified?: boolean;
  playing: number;
  maxPlayers: number;
  visits: number;
  favoritedCount?: number;
  upVotes: number;
  downVotes: number;
  approvalPct?: number;
  ageRating?: string;
  iconUrl?: string;
  gameUrl: string;
  launchUrl: string;
  shardsPreview?: RobloxShardHeatPoint[];
  avgPingMs?: number;
  avgFps?: number;
}

export interface RobloxPublicServerInstance {
  id: string; // Roblox JobId UUID
  playing: number;
  maxPlayers: number;
  fps?: number;
  ping?: number;
  joinUrl: string;
}

export interface RobloxBadgeSummary {
  id: number;
  name: string;
  description?: string;
  awardedCount: number;
  pastDayAwardedCount: number;
  winRatePct?: number;
}

export interface RobloxCommunityMember {
  userId: number;
  username: string;
  displayName: string;
  roleName?: string;
  profileUrl: string;
}

export interface RobloxExperienceDetail {
  experience: RobloxExperienceSummary;
  description: string;
  createdAt?: string;
  updatedAt?: string;
  coverImageUrl?: string;
  avatarRigType?: string;
  vipServersAllowed?: boolean;
  badges: RobloxBadgeSummary[];
  communityMembers: RobloxCommunityMember[];
  instances: RobloxPublicServerInstance[];
  nextPageCursor?: string | null;
  instanceStats: {
    sampleCount: number;
    avgFillPct: number;
    avgPingMs: number;
    avgFps: number;
    openShards: number;
  };
}

export interface RobloxServerListResponse {
  experiences: RobloxExperienceSummary[];
  category: RobloxCategory;
  query: string;
  page: number;
  hasMore: boolean;
}

export interface RobloxServerInstancesResponse {
  instances: RobloxPublicServerInstance[];
  nextPageCursor?: string | null;
  totalSampled: number;
}
