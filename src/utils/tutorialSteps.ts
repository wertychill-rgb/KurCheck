export interface TutorialExample {
  label: string;
  value: string;
}

export interface TutorialStep {
  id: string;
  title: string;
  summary: string;
  mascotLine: string;
  highlights: string[];
  examples?: TutorialExample[];
  tip: string;
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'search-account',
    title: '1. Search Any Account, Handle, ID, or URL',
    summary:
      'Choose a platform tab at the top (or leave Auto Detect active), enter a username, ID, or profile link, and press Inspect Account to pull live public telemetry across six platforms.',
    mascotLine: "Cluck! I'm Pituh — drop a Steam, Roblox, or @social handle and I will dig up live telemetry.",
    highlights: [
      'Steam: Paste a 17-digit SteamID64, custom vanity name, or steamcommunity.com URL to inspect bans, hours, inventories, and currently playing game.',
      'Roblox: Enter any username or numeric User ID to load avatar thumbnails, badges, Limited RAP holdings, favorited games, and groups.',
      'Social Apps (Telegram, Discord, Instagram, Facebook): Enter @handles, channel links, Snowflake IDs, or profile URLs for full OSINT.',
    ],
    examples: [
      { label: 'Steam', value: 'steamcommunity.com/id/...' },
      { label: 'Instagram', value: '@username or instagram.com/...' },
      { label: 'Telegram', value: '@handle or t.me/...' },
      { label: 'Discord', value: '17–20 digit User ID' },
    ],
    tip: 'Use Auto Detect for URLs and SteamID64/Discord IDs, or click a platform tab when searching plain usernames.',
  },
  {
    id: 'risk-vs-scam',
    title: '2. Understanding Cheater Risk vs. Scam Rate',
    summary:
      'KurCheck automatically switches forensic scoring models between gaming platforms and social media networks so every threat score matches real platform abuse vectors.',
    mascotLine: 'Keep an eye on VAC bans, trade flags, and sketchy impersonator bios!',
    highlights: [
      'Cheater Risk (Steam & Roblox): Measures active or historical VAC bans, Game Bans, Trade/Community flags, account age, playtime density, and hidden inventory gaps.',
      'Scam Rate (Telegram, Discord, Instagram, Facebook): Measures verification standing, impersonation exposure, identity/privacy gaps, Fragment TON history, and public footprint.',
      '6-Axis Radar Chart: Inspect the Threat / Scam Rate Radar on Overview to pinpoint exactly which factor drove a Clean, Watchlist, or High Risk rating.',
    ],
    tip: 'Click "Ask AI to Audit Risk" or "Audit Scam Rate" inside the score card for an automated breakdown.',
  },
  {
    id: 'deep-osint-tabs',
    title: '3. Full Public Info, Origin, Contacts & Discord IDs',
    summary:
      'Scroll down Overview to view All Available Public Telemetry (numeric IDs, engagement rates, workplaces, external links), Country of Origin evidence, Contacts, Collectible Gifts, Groups, and Recent Posts.',
    mascotLine: 'Discord Snowflake IDs unlock hidden profile banners, clan tags, and exact birthdays!',
    highlights: [
      'All Public Telemetry Grid: Displays every exposed field—numeric Instagram/Roblox/Steam IDs, engagement percentages, Fragment TON wallet owners, and privacy flags.',
      'Discord Snowflake Guide: Turn on Settings → Advanced → Developer Mode in Discord, right-click any user → Copy User ID, and paste that 17–20 digit ID to unlock PFPs, banners, and exact creation date.',
      'Left Rail Tabs: Jump to Games & Hours, Inventory & Assets, or Contacts & Friends for deeper filtering and valuation sorting.',
    ],
    tip: 'Click any @handle or external contact inside Contacts & Links to immediately chain a follow-up scan.',
  },
  {
    id: 'compare-and-ai',
    title: '4. Rust Clans, Servers, CS2 Majors & AI',
    summary:
      'Explore popular Rust Wiki clans, submit your own clan with screenshots and video edits for admin review, browse live Rust/CS2/Roblox servers, and track CS2 Majors.',
    mascotLine: 'Check out Rust Clans to calculate raid sulfur or submit your squad screenshots & edits!',
    highlights: [
      'Rust Clans & Admin Registry: Browse famous Rust clans sourced from Rust Wiki & Main scene lore, compute exact raid sulfur costs, or sign in with Google to submit your clan, screenshots, and video edits for admin approval.',
      'Game Server Browsers & CS2 Majors: Switch between Rust Servers, CS2 Servers, CS2 Tournaments (brackets, standings, streams & pro rosters), and Roblox Servers.',
      'Compare & AI Analyst: Compare two scanned accounts side-by-side, ask the AI Analyst about any dossier, or customize Wallpaper & Theme in the left sidebar.',
    ],
    tip: 'Click Minimize at the top-right of this guide anytime to collapse it into a compact Pituh Tutorial chip.',
  },
];

export function clampTutorialStepIndex(index: number): number {
  if (!Number.isFinite(index)) return 0;
  return Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, Math.trunc(index)));
}

export function getTutorialProgressLabel(index: number): string {
  const safeIndex = clampTutorialStepIndex(index);
  return `Step ${safeIndex + 1} of ${TUTORIAL_STEPS.length}`;
}
