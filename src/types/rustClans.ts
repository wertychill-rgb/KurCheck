export type ClanSubmissionStatus = 'pending' | 'approved' | 'rejected';

export interface ClanScreenshotItem {
  url: string;
  caption: string;
}

export interface ClanVideoItem {
  url: string;
  title: string;
  mediaType: 'video' | 'edit';
}

export interface RustClanWikiEntry {
  id: string;
  name: string;
  tag: string;
  era: string;
  statusLabel: string;
  region: string;
  rosterSize: string;
  playstyle: string;
  primaryServers: string[];
  summary: string;
  tactics: string[];
  notableMembers: string[];
  crestPath?: string;
  wikiSources: Array<{ label: string; url: string }>;
  screenshots: ClanScreenshotItem[];
  videos: ClanVideoItem[];
}

export interface RustClanSubmission {
  id: string;
  name: string;
  tag: string;
  region: string;
  rosterSize: string;
  primaryServers: string[];
  playstyle: string;
  summary: string;
  notableMembers: string[];
  screenshots: ClanScreenshotItem[];
  videos: ClanVideoItem[];
  discordUrl: string;
  websiteUrl: string;
  status: ClanSubmissionStatus;
  featured: boolean;
  authorUid: string;
  authorName: string;
  reviewNote: string;
  reviewedBy: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface RustClanEditProposal {
  id: string;
  targetClanId: string;
  targetClanName: string;
  editSummary: string;
  proposedServers: string[];
  screenshots: ClanScreenshotItem[];
  videos: ClanVideoItem[];
  status: ClanSubmissionStatus;
  authorUid: string;
  authorName: string;
  reviewNote: string;
  reviewedBy: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface RustWikiArticleSnippet {
  title: string;
  url: string;
  extract: string;
}

export interface RustClansWikiResponse {
  articles: RustWikiArticleSnippet[];
  clans: RustClanWikiEntry[];
  fetchedAt: string;
}

export interface ClanAiPolishResponse {
  mode: 'polish';
  name: string;
  tag: string;
  region: string;
  rosterSize: string;
  playstyle: string;
  summary: string;
  screenshotCaptions: string[];
  videoTitles: string[];
  improvements: string[];
  warnings: string[];
}

export interface ClanAiResearchResponse {
  mode: 'research';
  suggestedName: string;
  suggestedTag: string;
  suggestedRegion: string;
  suggestedRosterSize: string;
  suggestedPlaystyle: string;
  suggestedServers: string[];
  suggestedMembers: string[];
  researchedHistory: string;
  visualNotes: string[];
  sources: Array<{ title: string; url: string }>;
}

