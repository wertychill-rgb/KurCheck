import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAccountNarrativeAndExplanation,
  buildAiContextSummary,
  computeThreatRadarData,
  decodeBase64UrlSafe,
  decodeDiscordSnowflakeDate,
  evaluateAccountRarity,
  evaluateCheaterRisk,
  extractContactsFromTexts,
  extractFacebookProfileFromHtml,
  extractHashtagsFromTexts,
  extractInstagramOpenGraphFromHtml,
  extractInstagramProfileFromHtml,
  extractInstaStoriesViewerProfileFromHtml,
  extractSteamAppIdFromUrlOrName,
  extractSteamProfileHtmlGames,
  extractSteamShowcaseEconomyClasses,
  extractStoryNavigationProfileFromHtml,
  extractTelegramPostsFromHtml,
  filterAndSortGames,
  filterAndSortInventory,
  formatSteamLegacyIds,
  getRiskMetricLabel,
  inferCountryOfOrigin,
  isSocialPlatform,
  parseCompactCount,
  parseLookupInput,
  parseSteamHtmlBans,
  parseSteamIdProBans,
  parseSteamItemHoverBuildJson,
  parseSteamLegacyTo64,
  parseSteamPlayingStatus,
  shouldFlagInventoryRateLimited,
} from './accountForensics';
import type { AccountDossier, BanStatus, GamePlaytime, InventoryItem, PrivacyFlags } from '../types/account';

const cleanBans: BanStatus = {
  vacBanned: false,
  vacBanCount: 0,
  gameBanCount: 0,
  daysSinceLastBan: null,
  tradeBanned: false,
  communityBanned: false,
  robloxBanned: false,
};

const openPrivacy: PrivacyFlags = {
  profilePrivate: false,
  hoursPrivate: false,
  inventoryPrivate: false,
  friendsPrivate: false,
};

test('parseLookupInput resolves Steam, Roblox, Telegram, and Discord URLs and handles', () => {
  const steamUrl = parseLookupInput('https://steamcommunity.com/id/gaben/');
  assert.equal(steamUrl.ok, true);
  if (steamUrl.ok) {
    assert.equal(steamUrl.data.platform, 'steam');
    assert.equal(steamUrl.data.identifier, 'gaben');
    assert.equal(steamUrl.data.idType, 'vanity');
  }

  const steamId = parseLookupInput('76561197960287930');
  assert.equal(steamId.ok, true);
  if (steamId.ok) {
    assert.equal(steamId.data.platform, 'steam');
    assert.equal(steamId.data.idType, 'steamid64');
  }

  const robloxUrl = parseLookupInput('https://www.roblox.com/users/156/profile');
  assert.equal(robloxUrl.ok, true);
  if (robloxUrl.ok) {
    assert.equal(robloxUrl.data.platform, 'roblox');
    assert.equal(robloxUrl.data.identifier, '156');
    assert.equal(robloxUrl.data.idType, 'robloxId');
  }

  const tgUrl = parseLookupInput('https://t.me/s/durov');
  assert.equal(tgUrl.ok, true);
  if (tgUrl.ok) {
    assert.equal(tgUrl.data.platform, 'telegram');
    assert.equal(tgUrl.data.identifier, 'durov');
    assert.equal(tgUrl.data.idType, 'telegramUsername');
  }

  const tgHandle = parseLookupInput('@dur0v', 'telegram');
  assert.equal(tgHandle.ok, true);
  if (tgHandle.ok) {
    assert.equal(tgHandle.data.platform, 'telegram');
    assert.equal(tgHandle.data.identifier, 'dur0v');
    assert.equal(tgHandle.data.idType, 'telegramUsername');
  }

  const discordHandle = parseLookupInput('@b1nzy.', 'discord');
  assert.equal(discordHandle.ok, true);
  if (discordHandle.ok) {
    assert.equal(discordHandle.data.platform, 'discord');
    assert.equal(discordHandle.data.identifier, 'b1nzy.');
    assert.equal(discordHandle.data.idType, 'discordUsername');
  }

  const discordSnowflake = parseLookupInput('80351110224678912', 'auto');
  assert.equal(discordSnowflake.ok, true);
  if (discordSnowflake.ok) {
    assert.equal(discordSnowflake.data.platform, 'discord');
    assert.equal(discordSnowflake.data.idType, 'discordId');
  }

  const invalid = parseLookupInput('   ');
  assert.equal(invalid.ok, false);
});

test('decodeDiscordSnowflakeDate decodes exact Discord epoch creation dates', () => {
  const decoded = decodeDiscordSnowflakeDate('80351110224678912');
  assert.ok(decoded);
  assert.equal(decoded.iso, '2015-08-10');
  assert.equal(decodeDiscordSnowflakeDate('not-an-id'), null);
});

test('evaluateCheaterRisk flags VAC/game/community bans as High Risk and private Steam profiles as Watchlist', () => {
  const singleVacBan = evaluateCheaterRisk({
    platform: 'steam',
    accountAgeYears: 8.5,
    totalHours: 2400,
    recentHours2Wk: 12,
    bans: { ...cleanBans, vacBanned: true, vacBanCount: 1, daysSinceLastBan: 820 },
    privacy: openPrivacy,
    friends: [],
    inventoryValueUsd: 50,
    gamesCount: 30,
  });
  assert.equal(singleVacBan.level, 'High Risk');
  assert.ok(singleVacBan.score >= 55);

  const singleGameBan = evaluateCheaterRisk({
    platform: 'steam',
    accountAgeYears: 6.0,
    totalHours: 1400,
    recentHours2Wk: 8,
    bans: { ...cleanBans, gameBanCount: 1, daysSinceLastBan: 400 },
    privacy: openPrivacy,
    friends: [],
    inventoryValueUsd: 0,
    gamesCount: 15,
  });
  assert.equal(singleGameBan.level, 'High Risk');
  assert.ok(singleGameBan.score >= 55);
  assert.ok(singleGameBan.signals.some((s) => s.id === 'game-ban'));

  const communityAndTrade = evaluateCheaterRisk({
    platform: 'steam',
    accountAgeYears: 4,
    totalHours: 300,
    recentHours2Wk: 0,
    bans: { ...cleanBans, communityBanned: true, tradeBanned: true },
    privacy: openPrivacy,
    friends: [],
    inventoryValueUsd: 0,
    gamesCount: 5,
  });
  assert.equal(communityAndTrade.level, 'High Risk');
  assert.ok(communityAndTrade.signals.some((s) => s.id === 'community-ban'));

  const privateSteam = evaluateCheaterRisk({
    platform: 'steam',
    accountAgeYears: 3,
    totalHours: 0,
    recentHours2Wk: 0,
    bans: cleanBans,
    privacy: { profilePrivate: true, hoursPrivate: true, inventoryPrivate: true, friendsPrivate: true },
    friends: [],
    inventoryValueUsd: 0,
    gamesCount: 0,
  });
  assert.equal(privateSteam.level, 'Watchlist');
  assert.ok(privateSteam.score >= 25);

  const highRisk = evaluateCheaterRisk({
    platform: 'steam',
    accountAgeYears: 0.4,
    totalHours: 48,
    recentHours2Wk: 82,
    bans: { ...cleanBans, vacBanned: true, vacBanCount: 1, daysSinceLastBan: 45 },
    privacy: openPrivacy,
    friends: [
      { id: '1', username: 'f1', displayName: 'f1', platform: 'steam', statusNote: 'VAC banned', riskFlag: 'Banned', hoursOrAgeNote: '12h' },
      { id: '2', username: 'f2', displayName: 'f2', platform: 'steam', statusNote: 'VAC banned', riskFlag: 'Banned', hoursOrAgeNote: '20h' },
      { id: '3', username: 'f3', displayName: 'f3', platform: 'steam', statusNote: 'Clean', riskFlag: 'Clean', hoursOrAgeNote: '400h' },
    ],
    inventoryValueUsd: 12,
    gamesCount: 1,
    isLimitedAccount: true,
  });

  assert.equal(highRisk.level, 'High Risk');
  assert.ok(highRisk.score >= 55);
  assert.ok(highRisk.signals.some((s) => s.id === 'vac-ban'));
  assert.ok(highRisk.signals.some((s) => s.id === 'fresh-alt-velocity'));

  const clean = evaluateCheaterRisk({
    platform: 'steam',
    accountAgeYears: 11.2,
    totalHours: 4800,
    recentHours2Wk: 24,
    bans: cleanBans,
    privacy: openPrivacy,
    friends: [
      { id: '1', username: 'a', displayName: 'a', platform: 'steam', statusNote: 'Clean', riskFlag: 'Clean', hoursOrAgeNote: '1200h' },
      { id: '2', username: 'b', displayName: 'b', platform: 'steam', statusNote: 'Clean', riskFlag: 'Clean', hoursOrAgeNote: '900h' },
      { id: '3', username: 'c', displayName: 'c', platform: 'steam', statusNote: 'Clean', riskFlag: 'Clean', hoursOrAgeNote: '500h' },
      { id: '4', username: 'd', displayName: 'd', platform: 'steam', statusNote: 'Clean', riskFlag: 'Clean', hoursOrAgeNote: '750h' },
    ],
    inventoryValueUsd: 620,
    gamesCount: 84,
  });

  assert.equal(clean.level, 'Clean');
  assert.equal(clean.score, 0);
  assert.ok(clean.signals.some((s) => s.id === 'established-tenure'));

  const cleanRobloxOg = evaluateCheaterRisk({
    platform: 'roblox',
    accountAgeYears: 18.2,
    totalHours: 0,
    recentHours2Wk: 0,
    bans: cleanBans,
    privacy: { ...openPrivacy, hoursPrivate: true },
    friends: [
      { id: '1', username: 'a', displayName: 'a', platform: 'roblox', statusNote: 'Clean', riskFlag: 'Clean', hoursOrAgeNote: '18 yrs' },
      { id: '2', username: 'b', displayName: 'b', platform: 'roblox', statusNote: 'Clean', riskFlag: 'Clean', hoursOrAgeNote: '16 yrs' },
      { id: '3', username: 'c', displayName: 'c', platform: 'roblox', statusNote: 'Clean', riskFlag: 'Clean', hoursOrAgeNote: '14 yrs' },
      { id: '4', username: 'd', displayName: 'd', platform: 'roblox', statusNote: 'Clean', riskFlag: 'Clean', hoursOrAgeNote: '12 yrs' },
    ],
    inventoryValueUsd: 6677,
    gamesCount: 4,
  });

  assert.equal(cleanRobloxOg.level, 'Clean');
  assert.equal(cleanRobloxOg.score, 0);
  assert.equal(cleanRobloxOg.signals.some((s) => s.id === 'private-hours-high-inv'), false);

  const discordHandleCheck = evaluateCheaterRisk({
    platform: 'discord',
    accountAgeYears: 0,
    totalHours: 0,
    recentHours2Wk: 0,
    bans: cleanBans,
    privacy: { profilePrivate: true, hoursPrivate: true, inventoryPrivate: true, friendsPrivate: true },
    friends: [],
    inventoryValueUsd: 0,
    gamesCount: 0,
    discordHandleOnly: true,
  });
  assert.equal(discordHandleCheck.score, 0);
  assert.ok(discordHandleCheck.signals.some((s) => s.id === 'discord-username-registry-verified'));
});

test('parseSteamHtmlBans and parseSteamIdProBans extract multi-ban counts, days, community and trade flags', () => {
  const steamProfileHtml = `
    <div class="profile_ban_status">
      <div class="profile_ban">2 game bans on record | <a href="#">Info</a></div>
      <div class="profile_ban">1 VAC ban on record | <a href="#">Info</a></div>
      <div class="profile_ban">Currently trade banned</div>
      158 day(s) since last ban
    </div>
  `;
  const parsedSteamHtml = parseSteamHtmlBans(steamProfileHtml);
  assert.equal(parsedSteamHtml.gameBanCount, 2);
  assert.equal(parsedSteamHtml.vacBanCount, 1);
  assert.equal(parsedSteamHtml.daysSinceLastBan, 158);
  assert.equal(parsedSteamHtml.tradeBanned, true);
  assert.equal(parsedSteamHtml.communityBanned, false);

  const steamIdProHtml = `
    <table>
      <tr><td>Game Bans</td><td><span>101</span></td></tr>
      <tr><td>VAC Bans</td><td><span class="badge">116 Ban (469 days ago)</span></td></tr>
      <tr><td>Community Ban</td><td><span class="badge-danger">Banned</span></td></tr>
      <tr><td>Trade Ban</td><td><span>In Good Standing</span></td></tr>
    </table>
  `;
  const parsedPro = parseSteamIdProBans(steamIdProHtml);
  assert.equal(parsedPro.gameBanCount, 101);
  assert.equal(parsedPro.vacBanCount, 116);
  assert.equal(parsedPro.daysSinceLastBan, 469);
  assert.equal(parsedPro.communityBanned, true);
  assert.equal(parsedPro.tradeBanned, false);

  const steamIdProCleanHtml = `
    <table>
      <tr><td>Game Bans</td><td>In Good Standing</td></tr>
      <tr><td>VAC Bans</td><td>In Good Standing</td></tr>
      <tr><td>Community Ban</td><td>In Good Standing</td></tr>
      <tr><td>Trade Ban</td><td>In Good Standing</td></tr>
    </table>
  `;
  const parsedClean = parseSteamIdProBans(steamIdProCleanHtml);
  assert.equal(parsedClean.vacBanCount, 0);
  assert.equal(parsedClean.gameBanCount, 0);
  assert.equal(parsedClean.communityBanned, false);
  assert.equal(parsedClean.tradeBanned, false);
});

test('computeThreatRadarData produces 6 scaled radar points matching High Risk and Clean profiles', () => {
  const base: AccountDossier = {
    id: '76561198169854045',
    platform: 'steam',
    dataSource: 'live',
    username: 'xeonir',
    displayName: 'xeonir',
    profileUrl: 'https://steamcommunity.com/profiles/76561198169854045',
    avatarUrl: '',
    bio: '',
    createdAt: '2014-12-26',
    accountAgeYears: 11.9,
    onlineStatus: 'Offline',
    levelOrBadgesCount: 10,
    badges: [],
    bans: {
      vacBanned: true,
      vacBanCount: 101,
      gameBanCount: 101,
      daysSinceLastBan: 158,
      tradeBanned: false,
      communityBanned: true,
      robloxBanned: false,
    },
    totalHours: 0,
    recentHours2Wk: 0,
    games: [],
    favoritedGames: [],
    inventory: [],
    friendsCount: 0,
    friends: [],
    privacy: { profilePrivate: false, hoursPrivate: true, inventoryPrivate: true, friendsPrivate: true },
    forensics: { score: 100, level: 'High Risk', summary: 'Banned', signals: [] },
    rarity: { tier: 'Collector', estimatedTotalUsd: 0, estimatedRobuxRap: 0, rareItemCount: 0, ogMilestones: [], summary: '' },
    scannedAt: '2026-11-13T00:00:00.000Z',
  };

  const highRiskPoints = computeThreatRadarData(base);
  assert.equal(highRiskPoints.length, 6);
  assert.equal(highRiskPoints.find((p) => p.factor === 'VAC Status')?.risk, 100);
  assert.equal(highRiskPoints.find((p) => p.factor === 'Game Bans')?.risk, 100);
  assert.equal(highRiskPoints.find((p) => p.factor === 'Community')?.risk, 65);
  assert.equal(highRiskPoints.find((p) => p.factor === 'Account Age')?.risk, 5);
  assert.equal(highRiskPoints.find((p) => p.factor === 'Privacy Gaps')?.risk, 55);

  const cleanPoints = computeThreatRadarData({
    ...base,
    bans: cleanBans,
    privacy: openPrivacy,
    forensics: { score: 0, level: 'Clean', summary: 'Clean', signals: [] },
  });
  assert.equal(cleanPoints.length, 6);
  for (const pt of cleanPoints) {
    assert.ok(pt.risk <= 10, `Expected low risk for ${pt.factor}, got ${pt.risk}`);
  }
});

test('evaluateAccountRarity detects Ultra-Rare OG Roblox, Telegram Fragment, and Discord handles', () => {
  const ogRoblox = evaluateAccountRarity({
    platform: 'roblox',
    numericId: 284102,
    accountAgeYears: 17.5,
    createdAt: '2009-04-12',
    inventory: [
      {
        id: 'dom',
        name: 'Dominus Frigidus',
        game: 'Roblox Avatar Shop',
        category: 'Hat',
        rarity: 'Limited U',
        estimatedUsd: 4200,
        robuxRap: 1200000,
        tradable: true,
        marketable: true,
      },
    ],
    badges: ['Veteran', 'Bricksmith'],
    totalHours: 0,
  });

  assert.equal(ogRoblox.tier, 'Ultra-Rare OG');
  assert.equal(ogRoblox.estimatedRobuxRap, 1200000);
  assert.ok(ogRoblox.ogMilestones.some((m) => m.includes('Sub-1M')));

  const tgKing = evaluateAccountRarity({
    platform: 'telegram',
    username: 'king',
    accountAgeYears: 4,
    createdAt: '2022-11-17',
    inventory: [
      {
        id: 'frag_king',
        name: '@king (king.t.me)',
        game: 'Fragment TON Collectibles',
        category: 'Collectible Username',
        rarity: 'Contraband',
        estimatedUsd: 3500000,
        tradable: true,
        marketable: true,
      },
    ],
    badges: ['Fragment Sold Collectible'],
    totalHours: 0,
    fragmentTonPrice: 675000,
  });

  assert.equal(tgKing.tier, 'Ultra-Rare OG');
  assert.ok(tgKing.ogMilestones.some((m) => m.includes('Ultra-Short 4-Char Handle')));
  assert.ok(tgKing.ogMilestones.some((m) => m.includes('675,000 TON')));

  const discordOg = evaluateAccountRarity({
    platform: 'discord',
    username: 'b1nzy.',
    accountAgeYears: 11.2,
    createdAt: '2015-08-10',
    inventory: [],
    badges: ['Early Supporter'],
    totalHours: 0,
  });

  assert.equal(discordOg.tier, 'Ultra-Rare OG');
  assert.ok(discordOg.ogMilestones.some((m) => m.includes('Early Discord Era')));
});

test('filterAndSortInventory and filterAndSortGames return deterministic order', () => {
  const items: InventoryItem[] = [
    { id: '1', name: 'P250 | Sand Dune', game: 'Counter-Strike 2', category: 'Pistol', rarity: 'Common', estimatedUsd: 0.04, tradable: true, marketable: true },
    { id: '2', name: 'Butterfly Knife | Fade', game: 'Counter-Strike 2', category: 'Knife', rarity: 'Covert', estimatedUsd: 2150, tradable: true, marketable: true },
    { id: '3', name: 'Golden Frying Pan', game: 'Team Fortress 2', category: 'Melee', rarity: 'Contraband', estimatedUsd: 5400, tradable: true, marketable: true },
  ];

  const sortedByVal = filterAndSortInventory(items, '', 'All', 'value-desc');
  assert.equal(sortedByVal[0].id, '3');
  assert.equal(sortedByVal[2].id, '1');

  const csOnly = filterAndSortInventory(items, 'knife', 'Counter-Strike 2', 'value-desc');
  assert.equal(csOnly.length, 1);
  assert.equal(csOnly[0].id, '2');

  const games: GamePlaytime[] = [
    { id: '1', name: 'Rust', hoursTotal: 400, hoursRecent2Wk: 45 },
    { id: '2', name: 'Counter-Strike 2', hoursTotal: 3200, hoursRecent2Wk: 18 },
  ];
  const byRecent = filterAndSortGames(games, '', 'recent-desc');
  assert.equal(byRecent[0].name, 'Rust');
});

test('parseSteamPlayingStatus resolves live Steam game, rich presence, XML fallback, and idle states', () => {
  const withMiniProfile = parseSteamPlayingStatus({
    onlineState: 'in-game',
    stateMessage: 'In-Game<br/>Counter-Strike 2',
    miniProfileInGame: {
      name: 'Counter-Strike 2',
      is_non_steam: false,
      logo: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/730/capsule_231x87.jpg',
      rich_presence: 'Competitive - Office [ 0 : 5 ]',
    },
  });
  assert.equal(withMiniProfile.onlineStatus, 'In-Game · Counter-Strike 2');
  assert.ok(withMiniProfile.currentGame);
  assert.equal(withMiniProfile.currentGame?.name, 'Counter-Strike 2');
  assert.equal(withMiniProfile.currentGame?.appId, '730');
  assert.equal(withMiniProfile.currentGame?.richPresence, 'Competitive - Office [ 0 : 5 ]');
  assert.equal(withMiniProfile.currentGame?.storeUrl, 'https://store.steampowered.com/app/730');

  const xmlFallbackOnly = parseSteamPlayingStatus({
    onlineState: 'in-game',
    stateMessage: 'In-Game<br/>Rust',
    miniProfileInGame: null,
    games: [{ id: '252490', name: 'Rust', hoursTotal: 1500, hoursRecent2Wk: 40 }],
  });
  assert.equal(xmlFallbackOnly.onlineStatus, 'In-Game · Rust');
  assert.equal(xmlFallbackOnly.currentGame?.name, 'Rust');
  assert.equal(xmlFallbackOnly.currentGame?.appId, '252490');
  assert.equal(xmlFallbackOnly.currentGame?.storeUrl, 'https://store.steampowered.com/app/252490');

  const nonSteam = parseSteamPlayingStatus({
    onlineState: 'in-game',
    miniProfileInGame: {
      name: 'FiveM Modded RP',
      is_non_steam: true,
    },
  });
  assert.equal(nonSteam.currentGame?.isNonSteam, true);
  assert.equal(nonSteam.currentGame?.storeUrl, undefined);

  const onlineIdle = parseSteamPlayingStatus({
    onlineState: 'online',
    stateMessage: 'Online',
    miniProfileInGame: null,
  });
  assert.equal(onlineIdle.onlineStatus, 'Online');
  assert.equal(onlineIdle.currentGame, undefined);
});

test('buildAiContextSummary only exposes currentlyPlayingGame for Steam dossiers', () => {
  const base: Omit<AccountDossier, 'platform' | 'currentGame'> = {
    id: '1',
    dataSource: 'live',
    username: 'test',
    displayName: 'Test',
    profileUrl: 'https://example.com',
    avatarUrl: '',
    bio: '',
    createdAt: '2020-01-01',
    accountAgeYears: 5,
    onlineStatus: 'Online',
    levelOrBadgesCount: 0,
    badges: [],
    bans: cleanBans,
    totalHours: 0,
    recentHours2Wk: 0,
    games: [],
    favoritedGames: [],
    inventory: [],
    friendsCount: 0,
    friends: [],
    privacy: openPrivacy,
    forensics: { score: 0, level: 'Clean', summary: 'Clean', signals: [] },
    rarity: { tier: 'Standard', estimatedTotalUsd: 0, estimatedRobuxRap: 0, rareItemCount: 0, ogMilestones: [], summary: 'Std' },
    scannedAt: new Date().toISOString(),
  };

  const steamJson = JSON.parse(
    buildAiContextSummary({
      ...base,
      platform: 'steam',
      currentGame: { name: 'Rust', appId: '252490' },
    }),
  );
  assert.equal(steamJson.currentlyPlayingGame.name, 'Rust');

  const robloxJson = JSON.parse(
    buildAiContextSummary({
      ...base,
      platform: 'roblox',
    }),
  );
  assert.equal('currentlyPlayingGame' in robloxJson, false);
});

test('parseLookupInput resolves Instagram and Facebook URLs and handles', () => {
  const igUrl = parseLookupInput('https://www.instagram.com/cristiano/');
  assert.equal(igUrl.ok, true);
  if (igUrl.ok) {
    assert.equal(igUrl.data.platform, 'instagram');
    assert.equal(igUrl.data.identifier, 'cristiano');
    assert.equal(igUrl.data.idType, 'instagramUsername');
  }

  const igHandle = parseLookupInput('@Nasa', 'instagram');
  assert.equal(igHandle.ok, true);
  if (igHandle.ok) {
    assert.equal(igHandle.data.platform, 'instagram');
    assert.equal(igHandle.data.identifier, 'nasa');
  }

  const fbSlug = parseLookupInput('https://www.facebook.com/zuck/');
  assert.equal(fbSlug.ok, true);
  if (fbSlug.ok) {
    assert.equal(fbSlug.data.platform, 'facebook');
    assert.equal(fbSlug.data.identifier, 'zuck');
    assert.equal(fbSlug.data.idType, 'facebookUsername');
  }

  const fbId = parseLookupInput('https://www.facebook.com/profile.php?id=100044260518120');
  assert.equal(fbId.ok, true);
  if (fbId.ok) {
    assert.equal(fbId.data.platform, 'facebook');
    assert.equal(fbId.data.identifier, '100044260518120');
  }
});

test('inferCountryOfOrigin and extractContactsFromTexts extract origin evidence and contacts cleanly', () => {
  const explicit = inferCountryOfOrigin([], 'Palo Alto, California', 'Dobbs Ferry, New York');
  assert.equal(explicit.confidence, 'Explicit');
  assert.equal(explicit.country, 'United States');
  assert.equal(explicit.regionOrCity, 'Palo Alto, California');

  const flagInferred = inferCountryOfOrigin(['Building products in 🇦🇪 Dubai']);
  assert.equal(flagInferred.confidence, 'Inferred');
  assert.equal(flagInferred.country, 'United Arab Emirates');

  const unverified = inferCountryOfOrigin(['Just chilling online with dating options from spy agencies.']);
  assert.equal(unverified.confidence, 'Unverified');

  const contacts = extractContactsFromTexts(
    ['Reach out: press@example.com · https://t.me/durov_news · @durov · @partner_handle', 'cristianoronaldo.com'],
    'durov',
  );
  assert.ok(contacts.some((c) => c.type === 'email' && c.value === 'press@example.com'));
  assert.ok(contacts.some((c) => c.type === 'platform' && c.url === 'https://t.me/durov_news'));
  assert.ok(contacts.some((c) => c.type === 'handle' && c.value === '@partner_handle'));
  assert.ok(contacts.some((c) => c.type === 'link' && c.value === 'cristianoronaldo.com'));
  assert.equal(
    contacts.some((c) => c.type === 'handle' && c.value.toLowerCase() === '@durov'),
    false,
  );
});

test('extractTelegramPostsFromHtml, extractFacebookProfileFromHtml, and extractInstagramProfileFromHtml parse live structures', () => {
  const tgHtml = `
    <div class="tgme_widget_message_wrap" data-post="durov/412">
      <a class="tgme_widget_message_forwarded_from_name" href="https://t.me/telegram">Telegram News</a>
      <div class="tgme_widget_message_text">New gift drop https://t.me/nft/PlushPepe-1 and https://fragment.com/gift/stars</div>
      <span class="tgme_widget_message_views">3.87M</span>
      <time datetime="2026-10-12T10:00:00+00:00"></time>
    </div>
  `;
  const tgParsed = extractTelegramPostsFromHtml(tgHtml, 'durov');
  assert.equal(tgParsed.posts.length, 1);
  assert.equal(tgParsed.posts[0].views, '3.87M');
  assert.equal(tgParsed.posts[0].publishedAt, '2026-10-12');
  assert.equal(tgParsed.groups.length, 1);
  assert.equal(tgParsed.groups[0].name, 'Telegram News');
  assert.equal(tgParsed.giftItems.length, 2);

  const fbHtml = `
    <meta property="og:title" content="Mark Zuckerberg" />
    <meta property="og:description" content="Mark Zuckerberg. 121M followers." />
    <script>
      [{"is_verified":true,"category_name":"Public figure","profilePicLarge":{"uri":"https:\\/\\/scontent.xx.fbcdn.net\\/v\\/pic.jpg"},"cover_photo":{"photo":{"image":{"uri":"https:\\/\\/scontent.xx.fbcdn.net\\/v\\/cover.jpg"}}}},{"text":"Lives in Palo Alto, California"},{"text":"From Dobbs Ferry, New York"},{"text":"Founder and CEO at Meta"},{"text":"Works at Biohub"},{"text":"Studied Computer Science at Harvard University"},{"text":"cristianoronaldo.com"},{"story":{"message":{"text":"AI safety milestone update"}}}]
    </script>
  `;
  const fbParsed = extractFacebookProfileFromHtml(fbHtml, 'zuck');
  assert.equal(fbParsed.displayName, 'Mark Zuckerberg');
  assert.equal(fbParsed.verified, true);
  assert.equal(fbParsed.category, 'Public figure');
  assert.equal(fbParsed.livesIn, 'Palo Alto, California');
  assert.equal(fbParsed.fromLocation, 'Dobbs Ferry, New York');
  assert.equal(fbParsed.worksAt, 'Meta');
  assert.equal(fbParsed.posts.length, 1);
  assert.equal(fbParsed.groups.length, 3);
  assert.ok(fbParsed.extraContactHints?.includes('cristianoronaldo.com'));

  const igHtml = `
    <img src="https://media.dumpor.io/avatar.jpg" alt="cristiano avatar" />
    <span>Verified</span>
    <div class="space-y-1 text-sm"><p>Cristiano Ronaldo</p><p>SIUUUbscribe https://youtube.com/c/ur</p></div>
    <div>Posts</div><div>3,980</div>
    <div>Followers</div><div>667.9M</div>
    <div>Following</div><div>625</div>
  `;
  const igParsed = extractInstagramProfileFromHtml(igHtml, 'cristiano');
  assert.equal(igParsed.found, true);
  assert.equal(igParsed.verified, true);
  assert.equal(igParsed.displayName, 'Cristiano Ronaldo');
  assert.equal(igParsed.postsCount, 3980);
  assert.equal(igParsed.followersCount, 667900000);
  assert.equal(igParsed.followingCount, 625);

  const dumporLiveStyleHtml = `
    <img src="https://media.dumpor.io/live.jpg" alt="cristiano avatar" />
    <div class="space-y-1 text-sm"><p>Cristiano Ronaldo</p><p>SIUUUbscribe</p></div>
    <dl>
      <button><dt class="font-medium text-gray-500 uppercase tracking-[0.08em]"><span>Posts</span><span class="hero-chevron-down h-3.5 w-3.5 shrink-0 text-gray-400"></span></dt><dd class="mt-1 text-base font-semibold">4.1k</dd></button>
      <button><dt class="font-medium text-gray-500 uppercase tracking-[0.08em]"><span>Followers</span></dt><dd class="mt-1 text-base font-semibold">668.4M</dd></button>
      <button><dt class="font-medium text-gray-500 uppercase tracking-[0.08em]"><span>Following</span></dt><dd class="mt-1 text-base font-semibold">628</dd></button>
    </dl>
  `;
  const dumporLiveParsed = extractInstagramProfileFromHtml(dumporLiveStyleHtml, 'cristiano');
  assert.equal(dumporLiveParsed.postsCount, 4100);
  assert.equal(dumporLiveParsed.followersCount, 668400000);
  assert.equal(dumporLiveParsed.followingCount, 628);

  const igNoAvatarHtml = `
    <h1 class="text-lg sm:text-xl font-semibold">@mrbeast</h1>
    <span>Verified</span>
    <div class="space-y-1 text-sm"><p>MrBeast</p><p>Watch my latest video</p></div>
    <dl>
      <button><dt><span>Followers</span></dt><dd>65.2M</dd></button>
    </dl>
  `;
  const igNoAvatarParsed = extractInstagramProfileFromHtml(igNoAvatarHtml, 'mrbeast');
  assert.equal(igNoAvatarParsed.found, true);
  assert.equal(igNoAvatarParsed.displayName, 'MrBeast');
  assert.equal(igNoAvatarParsed.verified, true);
  assert.equal(igNoAvatarParsed.followersCount, 65200000);
});

test('buildAccountNarrativeAndExplanation produces platform-grounded summary and explanation', () => {
  const { summaryNarrative, accountExplanation } = buildAccountNarrativeAndExplanation({
    platform: 'facebook',
    displayName: 'Mark Zuckerberg',
    username: 'zuck',
    entityKind: 'Page',
    verified: true,
    createdAt: 'Not Public',
    accountAgeYears: 0,
    bans: cleanBans,
    forensics: { score: 0, level: 'Clean', summary: 'Clean', signals: [] },
    rarity: { tier: 'Ultra-Rare OG', estimatedTotalUsd: 0, estimatedRobuxRap: 0, rareItemCount: 0, ogMilestones: [], summary: 'OG' },
    privacy: openPrivacy,
    followersCount: 121000000,
    friendsCount: 121000000,
    postsCount: 4,
    countryOfOrigin: { country: 'United States', confidence: 'Explicit', evidence: 'From Dobbs Ferry, New York' },
    totalHours: 0,
  });
  assert.ok(summaryNarrative.includes('Mark Zuckerberg'));
  assert.ok(summaryNarrative.includes('United States'));
  assert.ok(summaryNarrative.includes('Scam Rate'));
  assert.ok(summaryNarrative.includes('scam, impersonation'));
  assert.ok(accountExplanation.includes('Facebook'));
});

test('isSocialPlatform, getRiskMetricLabel, and computeThreatRadarData use Scam Rate vectors on social apps', () => {
  assert.equal(isSocialPlatform('steam'), false);
  assert.equal(isSocialPlatform('roblox'), false);
  assert.equal(isSocialPlatform('telegram'), true);
  assert.equal(isSocialPlatform('discord'), true);
  assert.equal(isSocialPlatform('instagram'), true);
  assert.equal(isSocialPlatform('facebook'), true);

  assert.equal(getRiskMetricLabel('steam'), 'Cheater Risk');
  assert.equal(getRiskMetricLabel('roblox'), 'Cheater Risk');
  assert.equal(getRiskMetricLabel('telegram'), 'Scam Rate');
  assert.equal(getRiskMetricLabel('discord'), 'Scam Rate');
  assert.equal(getRiskMetricLabel('instagram'), 'Scam Rate');
  assert.equal(getRiskMetricLabel('facebook'), 'Scam Rate');

  const socialRadar = computeThreatRadarData({
    id: 'telegram',
    platform: 'telegram',
    dataSource: 'live',
    username: 'telegram',
    displayName: 'Telegram News',
    profileUrl: 'https://t.me/telegram',
    avatarUrl: '',
    bio: '',
    verified: true,
    createdAt: 'Not Public',
    accountAgeYears: 0,
    onlineStatus: 'Channel',
    levelOrBadgesCount: 1,
    badges: ['Official'],
    bans: cleanBans,
    totalHours: 0,
    recentHours2Wk: 0,
    games: [],
    favoritedGames: [],
    inventory: [],
    friendsCount: 0,
    friends: [],
    privacy: openPrivacy,
    forensics: { score: 0, level: 'Clean', summary: 'Clean', signals: [] },
    rarity: { tier: 'Ultra-Rare OG', estimatedTotalUsd: 0, estimatedRobuxRap: 0, rareItemCount: 0, ogMilestones: [], summary: '' },
    scannedAt: '2026-11-13T00:00:00.000Z',
  });
  assert.equal(socialRadar.length, 6);
  assert.ok(socialRadar.some((p) => p.factor === 'Impersonation'));
  assert.ok(socialRadar.some((p) => p.factor === 'Scam Signals'));
  assert.equal(socialRadar.some((p) => p.factor === 'VAC Status'), false);
});

test('extractStoryNavigationProfileFromHtml, extractInstaStoriesViewerProfileFromHtml, and decodeBase64UrlSafe parse rich Instagram telemetry', () => {
  const picB64 = Buffer.from('https://scontent.cdninstagram.com/v/avatar.jpg').toString('base64');
  const thumbB64 = Buffer.from('https://scontent.cdninstagram.com/v/post1.jpg').toString('base64');
  assert.equal(decodeBase64UrlSafe(picB64), 'https://scontent.cdninstagram.com/v/avatar.jpg');
  assert.equal(decodeBase64UrlSafe('javascript:alert(1)'), undefined);

  const userInfoJson = JSON.stringify({
    id: 4180004324,
    username: 'kaicenat',
    fullName: 'Kai Cenat',
    profilePicUrl: picB64,
    biography: 'I create',
    followsCount: 155,
    followedByCount: 17601889,
    mediaCount: 25,
    isPrivate: false,
  }).replace(/"/g, '&quot;');

  const postsJson = JSON.stringify([
    {
      id: 'DfAZqHYEqEm',
      type: 'sidecar',
      isVideo: false,
      caption: 'Stream live tonight',
      likesCount: 1416499,
      commentsCount: 8742,
      createdTime: '27 October 2026 17:32:07',
      thumbnailUrl: thumbB64,
    },
  ]).replace(/"/g, '&quot;');

  const statsJson = JSON.stringify({
    averageCountOfLikes: 2956448,
    averageCountOfComments: 34947,
    averageTimeBetweenPosts: '15 day(s) 13 hour(s)',
    percentOfFollowersWhoLikes: 16.8,
    percentOfFollowersWhoComments: 0.2,
  }).replace(/"/g, '&quot;');

  const snHtml = `<profile-page :user-info-prop="${userInfoJson}" :posts-prop="${postsJson}" :posts-statistics-prop="${statsJson}"></profile-page>`;
  const parsedSn = extractStoryNavigationProfileFromHtml(snHtml, 'kaicenat');
  assert.equal(parsedSn.found, true);
  assert.equal(parsedSn.numericId, '4180004324');
  assert.equal(parsedSn.displayName, 'Kai Cenat');
  assert.equal(parsedSn.avatarUrl, 'https://scontent.cdninstagram.com/v/avatar.jpg');
  assert.equal(parsedSn.followersCount, 17601889);
  assert.equal(parsedSn.followingCount, 155);
  assert.equal(parsedSn.postsCount, 25);
  assert.equal(parsedSn.posts.length, 1);
  assert.equal(parsedSn.posts[0].likes, '1.4M');
  assert.equal(parsedSn.posts[0].comments, '8.7K');
  assert.equal(parsedSn.engagementStats?.averageLikes, 2956448);

  const emptySn = extractStoryNavigationProfileFromHtml(
    '<profile-page :user-info-prop="[]" :posts-prop="[]"></profile-page>',
    'wertychill',
  );
  assert.equal(emptySn.found, false);

  const isvHtml = `
    <img class="profile__avatar-pic" src="https://cdn.iqsaved.com/img2.php?url=abc" />
    <span class="profile__stats-posts">25</span>
    <span class="profile__stats-followers">17.6M</span>
    <span class="profile__stats-follows">155</span>
    <div class="profile__description">I create</div>
  `;
  const parsedIsv = extractInstaStoriesViewerProfileFromHtml(isvHtml, 'kaicenat');
  assert.equal(parsedIsv.found, true);
  assert.equal(parsedIsv.avatarUrl, 'https://cdn.iqsaved.com/img2.php?url=abc');
  assert.equal(parsedIsv.followersCount, 17600000);
  assert.equal(parsedIsv.followingCount, 155);
  assert.equal(parsedIsv.postsCount, 25);

  const zeroIsv = extractInstaStoriesViewerProfileFromHtml(
    '<span class="profile__stats-posts">0</span><span class="profile__stats-followers">0</span><span class="profile__stats-follows">0</span><div class="profile__description"></div>',
    'wertychill',
  );
  assert.equal(zeroIsv.found, false);
});

test('Steam AppID, HTML recent games, showcase economy classes, item hover JSON, and rate-limit helpers work accurately', () => {
  assert.equal(extractSteamAppIdFromUrlOrName('https://steamcommunity.com/app/730', 'Counter-Strike 2'), '730');
  assert.equal(extractSteamAppIdFromUrlOrName(undefined, 'Rust'), '252490');
  assert.equal(extractSteamAppIdFromUrlOrName(undefined, 'Team Fortress 2'), '440');
  assert.equal(extractSteamAppIdFromUrlOrName(undefined, 'Unknown Indie'), undefined);

  const htmlGames = extractSteamProfileHtmlGames(`
    <div class="recent_game">
      <div class="game_info_cap"><a href="https://steamcommunity.com/app/730"><img class="game_capsule" src="https://shared.fastly.steamstatic.com/cs2.jpg"></a></div>
      <div class="game_name"><a href="https://steamcommunity.com/app/730">Counter-Strike 2</a></div>
      <div class="game_info_details">8,708 hrs on record<br>last played on 13 Nov</div>
    </div>
    <div class="recent_game">
      <div class="game_name"><a href="https://steamcommunity.com/app/252490">Rust</a></div>
      <div class="game_info_details">1,250.5 hrs on record</div>
    </div>
  `);
  assert.equal(htmlGames.length, 2);
  assert.equal(htmlGames[0].id, '730');
  assert.equal(htmlGames[0].hoursTotal, 8708);
  assert.equal(htmlGames[1].id, '252490');
  assert.equal(htmlGames[1].hoursTotal, 1250.5);

  const refs = extractSteamShowcaseEconomyClasses(`
    <div data-economy-item="classinfo/730/7993044632/188530139"></div>
    <div data-economy-item="classinfo/730/7993044632/188530139"></div>
    <div data-economy-item="classinfo/252490/111222/0"></div>
  `);
  assert.equal(refs.length, 2);
  assert.deepEqual(refs[0], { appId: 730, classId: '7993044632', instanceId: '188530139' });

  const hoverHtml = `
    <script>
      BuildHover( 'economy_item_1', {"appid":"730","market_hash_name":"★ Karambit | Marble Fade (Factory New)","type":"★ Covert Knife","icon_url":"abc123","tradable":1,"marketable":1,"tags":[{"internal_name":"Rarity_Ancient_Weapon","name":"Covert"}]} );
    </script>
  `;
  const hoverItem = parseSteamItemHoverBuildJson(hoverHtml);
  assert.ok(hoverItem);
  assert.equal(hoverItem?.market_hash_name, '★ Karambit | Marble Fade (Factory New)');
  assert.equal(hoverItem?.tradable, 1);
  assert.equal(parseSteamItemHoverBuildJson('<div>no hover here</div>'), null);

  assert.equal(shouldFlagInventoryRateLimited({ itemCount: 0, inventoryPrivate: false, hadRateLimit: true }), true);
  assert.equal(shouldFlagInventoryRateLimited({ itemCount: 3, inventoryPrivate: false, hadRateLimit: true }), false);
  assert.equal(shouldFlagInventoryRateLimited({ itemCount: 0, inventoryPrivate: true, hadRateLimit: true }), false);
});

test('Steam legacy ID conversions, EU compact counts, hashtags, and new OSINT parsers work accurately', () => {
  assert.equal(parseSteamLegacyTo64('STEAM_0:1:11101'), '76561197960287931');
  assert.equal(parseSteamLegacyTo64('[U:1:22202]'), '76561197960287930');
  const legacyParsed = parseLookupInput('STEAM_0:0:11101');
  assert.equal(legacyParsed.ok, true);
  if (legacyParsed.ok) {
    assert.equal(legacyParsed.data.platform, 'steam');
    assert.equal(legacyParsed.data.identifier, '76561197960287930');
    assert.equal(legacyParsed.data.idType, 'steamid64');
  }

  const formatted = formatSteamLegacyIds('76561197960287930');
  assert.ok(formatted);
  assert.equal(formatted?.accountId32, '22202');
  assert.equal(formatted?.steam2Id, 'STEAM_0:0:11101');
  assert.equal(formatted?.steam3Id, '[U:1:22202]');
  assert.equal(formatted?.hexId, '1100001000056ba');

  assert.equal(parseCompactCount('121.436.854'), 121436854);
  assert.equal(parseCompactCount('1.2M'), 1200000);
  assert.equal(parseCompactCount('17,601,889'), 17601889);

  const tags = extractHashtagsFromTexts(['Welcome #OSINT #TrustOnlyThem #osint #CyberSecurity']);
  assert.deepEqual(tags, ['#OSINT', '#TrustOnlyThem', '#CyberSecurity']);

  const igShare = parseLookupInput('https://www.instagram.com/cristiano/?igsh=MWx2abc==');
  assert.equal(igShare.ok, true);
  if (igShare.ok) {
    assert.equal(igShare.data.platform, 'instagram');
    assert.equal(igShare.data.identifier, 'cristiano');
  }

  const fbPeople = parseLookupInput('https://www.facebook.com/people/Jane-Doe/100012345678901/');
  assert.equal(fbPeople.ok, true);
  if (fbPeople.ok) {
    assert.equal(fbPeople.data.platform, 'facebook');
    assert.equal(fbPeople.data.identifier, '100012345678901');
  }

  const fbLegacyShortId = parseLookupInput('https://www.facebook.com/profile.php?id=4');
  assert.equal(fbLegacyShortId.ok, true);
  if (fbLegacyShortId.ok) {
    assert.equal(fbLegacyShortId.data.platform, 'facebook');
    assert.equal(fbLegacyShortId.data.identifier, '4');
  }

  const tgMediaHtml = `
    <div class="tgme_channel_info_counter"><span class="counter_value">106</span><span class="counter_type">photos</span></div>
    <div class="tgme_channel_info_counter"><span class="counter_value">46</span><span class="counter_type">videos</span></div>
    <div class="tgme_channel_info_counter"><span class="counter_value">203</span><span class="counter_type">links</span></div>
    <div class="tgme_widget_message_wrap tgme_widget_message_pinned" data-post="durov/1">
      <div class="tgme_widget_message_video_thumb" style="background-image:url('https://cdn4.telesco.pe/file/vid.jpg')"></div>
      <div class="tgme_widget_message_text">Pinned announcement</div>
      <span class="tgme_reaction"><span>1.2K</span></span>
    </div>
  `;
  const tgRich = extractTelegramPostsFromHtml(tgMediaHtml, 'durov');
  assert.equal(tgRich.mediaCounters.photos, '106');
  assert.equal(tgRich.mediaCounters.videos, '46');
  assert.equal(tgRich.mediaCounters.links, '203');
  assert.equal(tgRich.posts[0].sourceLabel, 'Pinned Telegram Post');
  assert.equal(tgRich.posts[0].mediaUrl, 'https://cdn4.telesco.pe/file/vid.jpg');
  assert.equal(tgRich.posts[0].likes, '1 reaction type(s)');

  const fbOgHtml = `
    <meta property="og:title" content="Mark Zuckerberg" />
    <meta property="og:description" content="Mark Zuckerberg. 121,436,833 followers · 645,412 talking about this. Bringing the world closer together." />
    <meta property="og:url" content="https://www.facebook.com/zuck" />
    <meta property="og:image" content="https://scontent.xx.fbcdn.net/pic.jpg" />
  `;
  const fbOg = extractFacebookProfileFromHtml(fbOgHtml, '4');
  assert.equal(fbOg.canonicalSlug, 'zuck');
  assert.equal(fbOg.followersCount, 121436833);
  assert.equal(fbOg.talkingAboutCount, 645412);
  assert.equal(fbOg.bio, 'Bringing the world closer together.');

  const igOgHtml = `
    <meta property="og:title" content="Cristiano Ronaldo (@cristiano) • Instagram photos and videos" />
    <meta property="og:description" content="681M Followers, 652 Following, 4,158 Posts - See Instagram photos and videos" />
    <meta name="description" content="681M Followers - Cristiano Ronaldo (@cristiano) on Instagram: &quot;SIUUU&quot;" />
    <meta property="og:image" content="https://scontent.cdninstagram.com/pic.jpg" />
  `;
  const igOg = extractInstagramOpenGraphFromHtml(igOgHtml, 'cristiano');
  assert.equal(igOg.found, true);
  assert.equal(igOg.displayName, 'Cristiano Ronaldo');
  assert.equal(igOg.followersCount, 681000000);
  assert.equal(igOg.followingCount, 652);
  assert.equal(igOg.postsCount, 4158);
  assert.equal(igOg.bio, 'SIUUU');

  const threadsOgHtml = `
    <meta property="og:title" content="Mark Zuckerberg (@zuck) • Threads, Say more" />
    <meta property="og:description" content="5.8M Followers • 175 Threads • Mostly superintelligence takes. See the latest conversations with @zuck." />
  `;
  const thOg = extractInstagramOpenGraphFromHtml(threadsOgHtml, 'zuck');
  assert.equal(thOg.found, true);
  assert.equal(thOg.followersCount, 5800000);
  assert.equal(thOg.postsCount, 175);
  assert.equal(thOg.bio, 'Mostly superintelligence takes.');
});
