import type {
  RustClanWikiEntry,
  RustClansWikiResponse,
  RustWikiArticleSnippet,
} from '../src/types/rustClans.ts';

const WIKI_CACHE_TTL_MS = 10 * 60_000;

let cachedWikiPayload: {
  data: RustClansWikiResponse;
  expiresAt: number;
} | null = null;

const BASE_WIKI_ARTICLES: RustWikiArticleSnippet[] = [
  {
    title: 'Clan War (Rust Wiki)',
    url: 'https://rust.fandom.com/wiki/Clan_War',
    extract:
      'A clan war occurs when organized Rust groups battle across a wipe cycle for monument dominance, sulfur economy control, and base raids.',
  },
  {
    title: 'DMG (Rust Wiki Entry)',
    url: 'https://rust.fandom.com/wiki/DMG',
    extract:
      'One of the earliest named Rustopia server clans explicitly indexed on the Rust Fandom Wiki.',
  },
  {
    title: 'Jargon — Zerg & Clan Scale',
    url: 'https://rust.fandom.com/wiki/Jargon',
    extract:
      'Community slang distinguishes compact 3–8 player core squads (matching the vanilla 8-slot Team UI) from 12–40+ player "zerg" mega-clans.',
  },
  {
    title: 'Rustoria Clans Leaderboard Ecosystem',
    url: 'https://rustoria.co/clans',
    extract:
      'Competitive Main servers track live clan rosters, sulfur farmed, rockets fired, kills, and raid totals across weekly and monthly wipes.',
  },
];

export const POPULAR_RUST_CLANS_CATALOG: RustClanWikiEntry[] = [
  {
    id: 'wiki-ot-oilteam',
    name: 'OilTeam',
    tag: 'OT',
    era: '2020–Present · Modern Main Scene',
    statusLabel: 'Popular Competitive Clan',
    region: 'Global / NA / EU',
    rosterSize: '12–30+ Competitive',
    playstyle: 'Monument Control & Online Mega-Raids',
    primaryServers: ['Vital Monthly', 'Rustoria Main', 'OilTeam Events'],
    summary:
      'Widely recognized across Rust competitive wipes and tournament circles, OilTeam combines elite PvP coordination with large-scale base defenses on Vital and Rustoria, and organizes community Clan Battles and Rust Wars.',
    tactics: [
      'Drops directly at Launch Site or Arctic Research Base on wipe hour',
      'Synchronized online FOB sieges and heavy MLRS / rocket barrages',
      'Hosts structured Clan vs. Clan competitive tournaments',
    ],
    notableMembers: ['dinling'],
    crestPath: 'oilteam',
    wikiSources: [
      { label: 'OilTeam Official Hub', url: 'https://oilteam.gg' },
      { label: 'Rustoria Clans System', url: 'https://rustoria.co/clans' },
      { label: 'Rust Wiki: Clan War', url: 'https://rust.fandom.com/wiki/Clan_War' },
    ],
    screenshots: [],
    videos: [],
  },
  {
    id: 'wiki-cml-legion',
    name: 'Clan Military Legion',
    tag: 'CML',
    era: '2015–Present · Classic Era Icon',
    statusLabel: 'Historic Mega-Clan',
    region: 'NA / EU',
    rosterSize: '20–40+ Zerg',
    playstyle: 'Chain-of-Command Compounds & Wipe Wars',
    primaryServers: ['Rustafied Main', 'Rusty Moose', 'Rustoria'],
    summary:
      'One of the oldest and most notorious large-scale zerg clans in Rust history. Famous across Rust community lore for strict military-style rank hierarchy, sprawling multi-ring China-wall compounds, and massive raid conflicts.',
    tactics: [
      'Multi-layer outer compound shells with dedicated builder and farmer squads',
      '24/7 wipe-day farming quotas and sulfur smelting grids',
      'Frequent centerpiece target of classic Rust solo/duo raid defense movies',
    ],
    notableMembers: [],
    crestPath: 'legion',
    wikiSources: [
      { label: 'Rust Wiki: Clan War', url: 'https://rust.fandom.com/wiki/Clan_War' },
      { label: 'Rust Wiki: Jargon (Zerg)', url: 'https://rust.fandom.com/wiki/Jargon' },
    ],
    screenshots: [],
    videos: [],
  },
  {
    id: 'wiki-nor',
    name: 'Nightmares of Ruin',
    tag: 'NOR',
    era: '2016–2023 · Classic Zerg',
    statusLabel: 'Legacy Main Zerg',
    region: 'NA / EU',
    rosterSize: '15–35+ Zerg',
    playstyle: 'Heavy Compound Architecture & Server Rivalries',
    primaryServers: ['Rustafied Main', 'Rusty Moose Main', 'Rustopia'],
    summary:
      'Long-standing mega-clan prominently featured across years of Rust server politics and documentary wipe histories, known for multi-TC fortress compounds and prolonged multi-day clan wars.',
    tactics: [
      'Grid-wide external TC territory lockdowns around tier-3 monuments',
      'Heavy defensive turret corridors and multi-floor shooting peaks',
    ],
    notableMembers: [],
    crestPath: 'vanguard',
    wikiSources: [
      { label: 'Rust Wiki: Clan War', url: 'https://rust.fandom.com/wiki/Clan_War' },
      { label: 'Rust Wiki: Jargon', url: 'https://rust.fandom.com/wiki/Jargon' },
    ],
    screenshots: [],
    videos: [],
  },
  {
    id: 'wiki-dmg',
    name: 'DMG',
    tag: 'DMG',
    era: 'Rust Wiki Documented · Classic',
    statusLabel: 'Rust Wiki Listed Clan',
    region: 'EU / NA',
    rosterSize: '10–20 Roster',
    playstyle: 'Rustopia Main Contender',
    primaryServers: ['Rustopia US/EU Main'],
    summary:
      'Directly documented on the official Rust Fandom Wiki as a notable clan operating on Rustopia servers during competitive wipe cycles.',
    tactics: [
      'Early tier-2 gun rush to contest Rustopia Main launch/dome monuments',
      'Coordinated group roaming and wipe-long resource staging',
    ],
    notableMembers: [],
    crestPath: 'legion',
    wikiSources: [
      { label: 'Rust Wiki: DMG', url: 'https://rust.fandom.com/wiki/DMG' },
      { label: 'Rust Wiki: Clan War', url: 'https://rust.fandom.com/wiki/Clan_War' },
    ],
    screenshots: [],
    videos: [],
  },
  {
    id: 'wiki-dot',
    name: 'dot',
    tag: 'dot',
    era: '2014–2018 · Golden Era',
    statusLabel: 'Classic Main Powerhouse',
    region: 'NA / EU',
    rosterSize: '12–25 Roster',
    playstyle: 'High-Skill Vanilla Main PvP',
    primaryServers: ['Rustafied Main', 'Rustopia Main'],
    summary:
      'One of the defining clans of Rust’s classic Main-server era, shaping early organized roster templates, structured raid teams, and fierce server-dominance rivalries.',
    tactics: [
      'Disciplined 8-to-16 player roam squads focusing on high PvP win rates',
      'Fast wipe-day workbench progression and early counter-raids',
    ],
    notableMembers: [],
    crestPath: 'vanguard',
    wikiSources: [
      { label: 'Rust Wiki: Clan War', url: 'https://rust.fandom.com/wiki/Clan_War' },
    ],
    screenshots: [],
    videos: [],
  },
  {
    id: 'wiki-r2',
    name: 'R2 Coalition',
    tag: 'R2',
    era: '2021–Present · Competitive Leaderboard',
    statusLabel: 'Main Wipe Contender',
    region: 'EU / Global',
    rosterSize: '15–30 Roster',
    playstyle: 'Sulfur Economy & Top Leaderboard Pushing',
    primaryServers: ['Rustoria EU Main', 'Rustoria Long'],
    summary:
      'High-output competitive group regularly appearing on Rustoria clan rankings and large wipe documentaries, prioritizing fast sulfur scaling and coordinated multi-hundred-rocket raids.',
    tactics: [
      'Industrial electric furnace arrays for continuous gunpowder output',
      'Multi-angle rocket splash raids targeting core external TCs',
    ],
    notableMembers: [],
    crestPath: 'oilteam',
    wikiSources: [
      { label: 'Rustoria Clans', url: 'https://rustoria.co/clans' },
      { label: 'Rust Wiki: Clan War', url: 'https://rust.fandom.com/wiki/Clan_War' },
    ],
    screenshots: [],
    videos: [],
  },
  {
    id: 'wiki-xen',
    name: 'Xeneras',
    tag: 'XEN',
    era: '2022–Present · Modern Competitive',
    statusLabel: 'Active Main / Vital Clan',
    region: 'EU / NA',
    rosterSize: '10–24 Roster',
    playstyle: 'Fast Wipe Progression & Monument Lockdowns',
    primaryServers: ['Vital 2x/10x', 'Rustoria Medium'],
    summary:
      'Active modern competitive clan contesting high-population Main and Vital wipes with structured PvP roam callers, builders, and monument control teams.',
    tactics: [
      'Rapid Oil Rig and Cargo Ship rotations for early wipe tier-3 kits',
      'Open-core shooting-floor main bases with wide-gap peeks',
    ],
    notableMembers: [],
    crestPath: 'vanguard',
    wikiSources: [
      { label: 'Rustoria Clans', url: 'https://rustoria.co/clans' },
    ],
    screenshots: [],
    videos: [],
  },
  {
    id: 'wiki-vlt',
    name: 'Vital Roster Collective',
    tag: 'VLT',
    era: '2021–Present · Vital & 2x Clan Scene',
    statusLabel: 'Active Clan Division',
    region: 'Global / EU / NA',
    rosterSize: '12–25 Roster',
    playstyle: 'Open-Core Mega Bases & Online Raid Defense',
    primaryServers: ['Vital EU/US Monthly 2x', 'Vital 10x'],
    summary:
      'Competitive clan division active across Vital high-performance wipes, utilizing Calamity-style 4x4 open-core clan bases built specifically to withstand massive online raid sieges.',
    tactics: [
      '4x4 open-core bunkers with disconnectable external TCs',
      'Overwatch FOB counters and rapid kit locker staging',
    ],
    notableMembers: [],
    crestPath: 'legion',
    wikiSources: [
      { label: 'Rust Wiki: Rust Bounty Raid Bubble', url: 'https://rust.fandom.com/wiki/Rust_bounty_raid_bubble' },
    ],
    screenshots: [],
    videos: [],
  },
];

function stripHtmlToCleanExtract(html: string, maxLen = 280): string {
  const plain = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/\[\s*\d+\s*\]|\[\s*edit\s*\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= maxLen) return plain;
  return `${plain.slice(0, maxLen - 1).trim()}…`;
}

async function fetchLiveFandomPageExtract(pageTitle: string): Promise<string | null> {
  try {
    const url = `https://rust.fandom.com/api.php?action=parse&page=${encodeURIComponent(pageTitle)}&prop=text&format=json`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'KurCheck/1.0 (+https://rust.fandom.com)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { parse?: { text?: { '*'?: string } } };
    const html = json.parse?.text?.['*'];
    if (!html) return null;
    const cleaned = stripHtmlToCleanExtract(html, 280);
    return cleaned.length > 20 ? cleaned : null;
  } catch {
    return null;
  }
}

export async function fetchRustClansWiki(refresh = false): Promise<RustClansWikiResponse> {
  if (!refresh && cachedWikiPayload && Date.now() < cachedWikiPayload.expiresAt) {
    return cachedWikiPayload.data;
  }

  const [clanWarExtract, dmgExtract, raidBubbleExtract] = await Promise.all([
    fetchLiveFandomPageExtract('Clan_War'),
    fetchLiveFandomPageExtract('DMG'),
    fetchLiveFandomPageExtract('Rust_bounty_raid_bubble'),
  ]);

  const articles: RustWikiArticleSnippet[] = BASE_WIKI_ARTICLES.map((art) => {
    if (art.title.startsWith('Clan War') && clanWarExtract) {
      return { ...art, extract: clanWarExtract };
    }
    if (art.title.startsWith('DMG') && dmgExtract) {
      return { ...art, extract: dmgExtract };
    }
    if (art.title.includes('Leaderboard') && raidBubbleExtract) {
      return {
        title: 'Rust Bounty Raid Bubble (Rust Wiki)',
        url: 'https://rust.fandom.com/wiki/Rust_bounty_raid_bubble',
        extract: raidBubbleExtract,
      };
    }
    return art;
  });

  const payload: RustClansWikiResponse = {
    articles,
    clans: POPULAR_RUST_CLANS_CATALOG,
    fetchedAt: new Date().toISOString(),
  };

  cachedWikiPayload = {
    data: payload,
    expiresAt: Date.now() + WIKI_CACHE_TTL_MS,
  };

  return payload;
}
