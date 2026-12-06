import { XMLParser } from 'fast-xml-parser';
import {
  buildAccountNarrativeAndExplanation,
  decodeDiscordSnowflakeDate,
  decodeHtmlEntities,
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
  formatSteamLegacyIds,
  inferCountryOfOrigin,
  parseCompactCount,
  parseLookupInput,
  parseSteamHtmlBans,
  parseSteamIdProBans,
  parseSteamItemHoverBuildJson,
  parseSteamPlayingStatus,
  shouldFlagInventoryRateLimited,
  type ParsedFacebookHtml,
  type ParsedInstagramHtml,
} from '../src/utils/accountForensics.ts';
import type {
  AccountDossier,
  BanStatus,
  FavoriteGame,
  FriendProfile,
  GamePlaytime,
  GiftProfileItem,
  GroupMembership,
  InventoryItem,
  ItemRarity,
  Platform,
  PrivacyFlags,
  PublicDetailEntry,
  SocialPost,
} from '../src/types/account.ts';

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  trimValues: true,
});

const FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; KurCheck/1.0)',
  Accept: 'application/json, application/xml, text/xml;q=0.9',
};

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Fetch-Dest': 'document',
};

function toProxiedImageUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  const clean = decodeHtmlEntities(rawUrl.trim());
  if (!clean.startsWith('https://')) return clean;
  try {
    const host = new URL(clean).hostname.toLowerCase();
    const needsProxy = [
      'telesco.pe',
      'telesco.me',
      'telegram.org',
      'fbcdn.net',
      'fbsbx.com',
      'facebook.com',
      'cdninstagram.com',
      'dumpor.io',
      'greatfon.io',
      'iqsaved.com',
      'storynavigation.com',
      'discordapp.com',
      'discordapp.net',
    ].some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
    return needsProxy ? `/api/image-proxy?url=${encodeURIComponent(clean)}` : clean;
  } catch {
    return clean;
  }
}

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const SHORT_CACHE = new Map<string, CacheEntry<unknown>>();
const CACHE_TTL_MS = 60_000;

function getCachedValue<T>(key: string): T | undefined {
  const hit = SHORT_CACHE.get(key);
  if (!hit) return undefined;
  if (Date.now() > hit.expiresAt) {
    SHORT_CACHE.delete(key);
    return undefined;
  }
  return hit.value as T;
}

function setCachedValue<T>(key: string, value: T, ttlMs = CACHE_TTL_MS): void {
  if (SHORT_CACHE.size >= 250) {
    const oldestKey = SHORT_CACHE.keys().next().value;
    if (oldestKey) SHORT_CACHE.delete(oldestKey);
  }
  SHORT_CACHE.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function fetchJson<T>(
  url: string,
  init?: RequestInit & { timeoutMs?: number },
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  try {
    const { timeoutMs = 6500, ...restInit } = init ?? {};
    const res = await fetch(url, {
      ...restInit,
      headers: {
        ...FETCH_HEADERS,
        ...(restInit.headers ?? {}),
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      return { ok: false, status: res.status, error: `Upstream HTTP ${res.status}` };
    }
    const data = (await res.json()) as T;
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: err instanceof Error ? err.message : 'Network request failed',
    };
  }
}

async function fetchText(
  url: string,
  timeoutMs = 6500,
  customHeaders?: Record<string, string>,
): Promise<{ ok: true; text: string } | { ok: false; status: number; error: string }> {
  try {
    const res = await fetch(url, {
      headers: customHeaders ?? FETCH_HEADERS,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      return { ok: false, status: res.status, error: `Upstream HTTP ${res.status}` };
    }
    const text = await res.text();
    return { ok: true, text };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: err instanceof Error ? err.message : 'Network request failed',
    };
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJsonWithRetry<T>(
  url: string,
  init?: RequestInit & { timeoutMs?: number },
  retries = 1,
  retryDelayMs = 550,
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  const first = await fetchJson<T>(url, init);
  if (first.ok || first.status !== 429 || retries <= 0) {
    return first;
  }
  await sleep(retryDelayMs);
  return fetchJson<T>(url, init);
}

function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function yearsSince(isoOrDateString: string): { iso: string; years: number } {
  const parsed = new Date(isoOrDateString);
  if (Number.isNaN(parsed.getTime())) {
    return { iso: 'Unknown', years: 1.0 };
  }
  const now = new Date();
  const diffYears = Math.max(0, (now.getTime() - parsed.getTime()) / (1000 * 60 * 60 * 24 * 365.25));
  return {
    iso: parsed.toISOString().slice(0, 10),
    years: Math.round(diffYears * 10) / 10,
  };
}

function mapSteamRarity(
  tags: Array<{ category?: string; localized_tag_name?: string; internal_name?: string; name?: string }> = [],
  appId?: number,
  itemName = '',
  itemType = '',
  marketable = true,
): {
  rarity: ItemRarity;
  estUsd: number;
} {
  const joined = tags
    .map((t) => `${t.localized_tag_name ?? t.name ?? ''} ${t.internal_name ?? ''}`)
    .join(' ')
    .toLowerCase();
  const nameLower = itemName.toLowerCase();
  const typeLower = itemType.toLowerCase();

  if (appId === 252490) {
    if (!marketable) {
      if (nameLower.includes('twitch') || joined.includes('twitch')) {
        return { rarity: 'Rare', estUsd: 0 };
      }
      return { rarity: 'Common', estUsd: 0 };
    }
    if (
      ['big grin', 'punishment mask', 'alien red', 'glory', 'fire jacket', 'horror bag'].some((k) =>
        nameLower.includes(k),
      )
    ) {
      return { rarity: 'Covert', estUsd: 165 };
    }
    if (
      [
        'tempered',
        'blackout',
        'whiteout',
        'forest raiders',
        'no mercy',
        'plate carrier',
        'weapon barrel',
        'high quality bag',
        'neon',
        'from hell',
      ].some((k) => nameLower.includes(k))
    ) {
      return { rarity: 'Mythical', estUsd: 18 };
    }
    if (
      typeLower.includes('workshop') ||
      joined.includes('weapon') ||
      joined.includes('clothing') ||
      joined.includes('deployable') ||
      ['facemask', 'chestplate', 'ak', 'mp5', 'sar', 'thompson', 'garage', 'door', 'sleeping bag', 'crate', 'barrel'].some((k) =>
        nameLower.includes(k),
      )
    ) {
      return { rarity: 'Rare', estUsd: 3.5 };
    }
    return { rarity: 'Uncommon', estUsd: 0.75 };
  }

  if (joined.includes('contraband') || joined.includes('unusual')) {
    return { rarity: 'Contraband', estUsd: 480 };
  }
  if (
    itemName.startsWith('★') ||
    typeLower.includes('knife') ||
    typeLower.includes('gloves') ||
    joined.includes('rarity_ancient_weapon')
  ) {
    return { rarity: 'Covert', estUsd: 285 };
  }
  if (
    joined.includes('covert') ||
    joined.includes('extraordinary') ||
    joined.includes('immortal') ||
    joined.includes('arcana')
  ) {
    return { rarity: 'Covert', estUsd: 165 };
  }
  if (joined.includes('classified') || joined.includes('mythical') || joined.includes('ancient')) {
    return { rarity: 'Mythical', estUsd: 24 };
  }
  if (joined.includes('restricted') || joined.includes('rare') || joined.includes('strange')) {
    return { rarity: 'Rare', estUsd: 4.5 };
  }
  if (joined.includes('mil-spec') || joined.includes('uncommon') || joined.includes('unique')) {
    return { rarity: 'Uncommon', estUsd: 0.65 };
  }
  return { rarity: 'Common', estUsd: 0.08 };
}

async function fetchRobloxPaginated<T>(
  baseUrl: string,
  maxPages = 3,
): Promise<{ ok: boolean; status: number; items: T[] }> {
  const items: T[] = [];
  let cursor: string | null = null;
  let lastStatus = 200;

  for (let page = 0; page < maxPages; page++) {
    const sep = baseUrl.includes('?') ? '&' : '?';
    const url: string = cursor ? `${baseUrl}${sep}cursor=${encodeURIComponent(cursor)}` : baseUrl;
    const res = await fetchJson<{ data?: T[]; nextPageCursor?: string | null }>(url);
    if (!res.ok) {
      return { ok: page > 0, status: res.status, items };
    }
    lastStatus = 200;
    if (Array.isArray(res.data.data)) {
      items.push(...res.data.data);
    }
    cursor = res.data.nextPageCursor ?? null;
    if (!cursor) break;
  }

  return { ok: true, status: lastStatus, items };
}

async function lookupRobloxLive(identifier: string, idType: 'robloxId' | 'username'): Promise<AccountDossier> {
  const dossierCacheKey = `roblox_dossier_${idType}_${identifier.toLowerCase()}`;
  const cachedDossier = getCachedValue<AccountDossier>(dossierCacheKey);
  if (cachedDossier) {
    return { ...cachedDossier, scannedAt: new Date().toISOString() };
  }

  let userId = identifier;

  if (idType === 'username') {
    const resolveRes = await fetchJson<{ data: Array<{ id: number; name: string; displayName: string }> }>(
      'https://users.roblox.com/v1/usernames/users',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usernames: [identifier], excludeBannedUsers: false }),
      },
    );
    if (resolveRes.ok && resolveRes.data.data?.length) {
      userId = String(resolveRes.data.data[0].id);
    } else {
      // Fallback to keyword search in case of display name or casing variations
      const searchRes = await fetchJson<{ data: Array<{ id: number; name: string; displayName: string }> }>(
        `https://users.roblox.com/v1/users/search?keyword=${encodeURIComponent(identifier)}&limit=10`,
      );
      const exact = searchRes.ok
        ? searchRes.data.data?.find(
            (u) =>
              u.name.toLowerCase() === identifier.toLowerCase() ||
              u.displayName.toLowerCase() === identifier.toLowerCase(),
          ) ?? searchRes.data.data?.[0]
        : undefined;
      if (!exact) {
        throw new Error(`Roblox user "${identifier}" was not found.`);
      }
      userId = String(exact.id);
    }
  }

  const userRes = await fetchJson<{
    id: number;
    name: string;
    displayName: string;
    description: string;
    created: string;
    isBanned: boolean;
    hasVerifiedBadge?: boolean;
  }>(`https://users.roblox.com/v1/users/${userId}`);

  if (!userRes.ok) {
    throw new Error(`Unable to fetch Roblox profile #${userId} (${userRes.error}).`);
  }

  const user = userRes.data;
  const ageInfo = yearsSince(user.created);

  const inventoryCategories: Array<{ typeId: number; label: string }> = [
    { typeId: 8, label: 'Hat' },
    { typeId: 41, label: 'Hair Accessory' },
    { typeId: 42, label: 'Face Accessory' },
    { typeId: 43, label: 'Neck Accessory' },
    { typeId: 44, label: 'Shoulder Accessory' },
    { typeId: 45, label: 'Front Accessory' },
    { typeId: 46, label: 'Back Accessory' },
    { typeId: 47, label: 'Waist Accessory' },
    { typeId: 18, label: 'Face' },
    { typeId: 19, label: 'Gear' },
    { typeId: 11, label: 'Shirt' },
    { typeId: 12, label: 'Pants' },
    { typeId: 2, label: 'T-Shirt' },
    { typeId: 17, label: 'Classic Head' },
    { typeId: 79, label: 'Dynamic Head' },
    { typeId: 61, label: 'Emote' },
    { typeId: 64, label: 'Layered T-Shirt' },
    { typeId: 65, label: 'Layered Shirt' },
    { typeId: 66, label: 'Layered Pants' },
    { typeId: 67, label: 'Jacket' },
    { typeId: 68, label: 'Sweater' },
    { typeId: 69, label: 'Shorts' },
    { typeId: 70, label: 'Left Shoe' },
    { typeId: 71, label: 'Right Shoe' },
    { typeId: 72, label: 'Dress / Skirt' },
  ];

  const [
    avatarThumbRes,
    avatarV2ResRaw,
    presenceRes,
    friendsCountRes,
    followersCountRes,
    followingsCountRes,
    friendsRes,
    favoritesRes,
    collectiblesRes,
    robloxBadgesRes,
    groupsRes,
    bundlesRes,
    hatInventoryRes,
    usernameHistoryRes,
    createdGamesRes,
  ] = await Promise.all([
    fetchJson<{ data: Array<{ imageUrl: string }> }>(
      `https://thumbnails.roblox.com/v1/users/avatar?userIds=${userId}&size=420x420&format=Png&isCircular=false`,
      { timeoutMs: 5000 },
    ),
    fetchJsonWithRetry<{
      playerAvatarType?: string;
      assets?: Array<{ id: number; name: string; assetType?: { id: number; name: string } }>;
    }>(`https://avatar.roblox.com/v2/avatar/users/${userId}/avatar`, { timeoutMs: 5000 }),
    fetchJson<{
      userPresences?: Array<{
        userPresenceType: number;
        lastLocation?: string;
      }>;
    }>('https://presence.roblox.com/v1/presence/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userIds: [Number(userId)] }),
      timeoutMs: 4500,
    }),
    fetchJson<{ count: number }>(`https://friends.roblox.com/v1/users/${userId}/friends/count`, { timeoutMs: 4500 }),
    fetchJson<{ count: number }>(`https://friends.roblox.com/v1/users/${userId}/followers/count`, { timeoutMs: 4500 }),
    fetchJson<{ count: number }>(`https://friends.roblox.com/v1/users/${userId}/followings/count`, { timeoutMs: 4500 }),
    fetchJson<{ data: Array<{ id: number; name: string; displayName: string; isBanned?: boolean }> }>(
      `https://friends.roblox.com/v1/users/${userId}/friends`,
      { timeoutMs: 4000 },
    ),
    fetchRobloxPaginated<{
      id: number;
      name: string;
      creator?: { name?: string };
      placeVisits?: number;
      rootPlace?: { id?: number };
    }>(`https://games.roblox.com/v2/users/${userId}/favorite/games?sortOrder=Desc&limit=50`, 2),
    fetchRobloxPaginated<{
      userAssetId: number;
      assetId: number;
      name: string;
      serialNumber: number | null;
      recentAveragePrice: number | null;
    }>(`https://inventory.roblox.com/v1/users/${userId}/assets/collectibles?sortOrder=Desc&limit=100`, 2),
    fetchJson<Array<{ id: number; name: string; description?: string }>>(
      `https://accountinformation.roblox.com/v1/users/${userId}/roblox-badges`,
      { timeoutMs: 4500 },
    ),
    fetchJson<{
      data: Array<{
        group: { id: number; name: string; memberCount?: number };
        role: { name: string };
      }>;
    }>(`https://groups.roblox.com/v2/users/${userId}/groups/roles`, { timeoutMs: 4500 }),
    fetchJsonWithRetry<{
      data?: Array<{ id: number; name: string; bundleType?: string }>;
    }>(`https://catalog.roblox.com/v1/users/${userId}/bundles?limit=25&sortOrder=Desc`, {
      timeoutMs: 4500,
    }),
    fetchJsonWithRetry<{
      data?: Array<{
        userAssetId: number;
        assetId: number;
        assetName: string;
        serialNumber: number | null;
        collectibleItemId?: string | null;
      }>;
    }>(`https://inventory.roblox.com/v2/users/${userId}/inventory/${inventoryCategories[0].typeId}?limit=50&sortOrder=Desc`, {
      timeoutMs: 4500,
    }),
    fetchJson<{ data?: Array<{ name: string }> }>(
      `https://users.roblox.com/v1/users/${userId}/username-history?limit=10&sortOrder=Desc`,
      { timeoutMs: 4000 },
    ),
    fetchJson<{
      data?: Array<{
        id: number;
        name: string;
        placeVisits?: number;
        rootPlace?: { id?: number };
      }>;
    }>(`https://games.roblox.com/v2/users/${userId}/games?accessFilter=Public&limit=10&sortOrder=Desc`, {
      timeoutMs: 4000,
    }),
  ]);

  let avatarV2Res = avatarV2ResRaw;
  if (!avatarV2Res.ok) {
    avatarV2Res = await fetchJsonWithRetry<{
      playerAvatarType?: string;
      assets?: Array<{ id: number; name: string; assetType?: { id: number; name: string } }>;
    }>(`https://avatar.roblox.com/v1/users/${userId}/avatar`, { timeoutMs: 5000 });
  }

  type RobloxV2InvResp = typeof hatInventoryRes;
  const v2InventoryResults: RobloxV2InvResp[] = [hatInventoryRes];

  // Skip querying remaining inventory endpoints when Roblox inventory is confirmed private (403/401)
  const confirmedPrivateRobloxInv =
    !collectiblesRes.ok &&
    (collectiblesRes.status === 403 || collectiblesRes.status === 401) &&
    !hatInventoryRes.ok &&
    (hatInventoryRes.status === 403 || hatInventoryRes.status === 401);

  if (!confirmedPrivateRobloxInv) {
    const restCats = inventoryCategories.slice(1);
    for (let i = 0; i < restCats.length; i += 4) {
      const batch = restCats.slice(i, i + 4);
      const batchRes = await Promise.all(
        batch.map((cat) =>
          fetchJsonWithRetry<{
            data?: Array<{
              userAssetId: number;
              assetId: number;
              assetName: string;
              serialNumber: number | null;
              collectibleItemId?: string | null;
            }>;
          }>(`https://inventory.roblox.com/v2/users/${userId}/inventory/${cat.typeId}?limit=50&sortOrder=Desc`, {
            timeoutMs: 4200,
          }),
        ),
      );
      v2InventoryResults.push(...batchRes);
      if (batchRes.every((r) => !r.ok && (r.status === 403 || r.status === 401))) {
        break;
      }
      if (i + 4 < restCats.length) {
        await sleep(90);
      }
    }
  }

  const avatarUrl = avatarThumbRes.ok && avatarThumbRes.data.data?.[0]?.imageUrl ? avatarThumbRes.data.data[0].imageUrl : '';
  const friendsCount = friendsCountRes.ok ? friendsCountRes.data.count : 0;
  const followersCount = followersCountRes.ok ? followersCountRes.data.count : undefined;
  const followingCount = followingsCountRes.ok ? followingsCountRes.data.count : undefined;

  // Determine accurate online presence
  let onlineStatus = user.isBanned ? 'Account Suspended' : 'Offline';
  if (!user.isBanned && presenceRes.ok && presenceRes.data.userPresences?.[0]) {
    const p = presenceRes.data.userPresences[0];
    if (p.userPresenceType === 1) onlineStatus = 'Online · Website';
    else if (p.userPresenceType === 2) onlineStatus = p.lastLocation ? `In-Game · ${p.lastLocation}` : 'In-Game';
    else if (p.userPresenceType === 3) onlineStatus = p.lastLocation ? `In Studio · ${p.lastLocation}` : 'In Roblox Studio';
  }

  const friendListRaw = friendsRes.ok ? friendsRes.data.data ?? [] : [];
  const favGamesRaw = favoritesRes.items;
  const collectiblesRaw = collectiblesRes.items;

  // Check if all v2 inventory calls failed with 403/401 -> inventory is genuinely private
  const v2AllForbidden =
    v2InventoryResults.length > 0 &&
    v2InventoryResults.every((r) => !r.ok && (r.status === 403 || r.status === 401));
  const inventoryPrivate =
    !collectiblesRes.ok &&
    (collectiblesRes.status === 403 || collectiblesRes.status === 401) &&
    v2AllForbidden;
  const hadRobloxRateLimit =
    collectiblesRes.status === 429 ||
    (!avatarV2Res.ok && avatarV2Res.status === 429) ||
    v2InventoryResults.some((r) => !r.ok && r.status === 429);

  // Build unified inventory: Collectibles (with RAP) -> Regular Owned Items -> Bundles -> Equipped Avatar Assets
  const equippedIds = new Set<number>(
    avatarV2Res.ok ? (avatarV2Res.data.assets ?? []).map((a) => a.id) : [],
  );

  const inventoryMap = new Map<string, InventoryItem>();
  const itemAssetIdMap = new Map<string, number>();
  const seenAssetIds = new Set<number>();

  // Sort collectibles by RAP descending so highest-value limiteds always receive thumbnails first
  collectiblesRaw.sort((a, b) => (b.recentAveragePrice ?? 0) - (a.recentAveragePrice ?? 0));

  for (const item of collectiblesRaw) {
    seenAssetIds.add(item.assetId);
    const rap = item.recentAveragePrice ?? 0;
    const isUnique = item.serialNumber !== null && item.serialNumber !== undefined;
    const itemId = String(item.userAssetId || item.assetId);
    itemAssetIdMap.set(itemId, item.assetId);
    inventoryMap.set(`col_${item.userAssetId || item.assetId}`, {
      id: itemId,
      name: item.name,
      game: 'Roblox Limiteds',
      category: equippedIds.has(item.assetId)
        ? isUnique
          ? 'Equipped · Limited U'
          : 'Equipped · Limited'
        : isUnique
          ? 'Limited Unique'
          : 'Limited Collectible',
      rarity: isUnique ? 'Limited U' : 'Limited',
      robuxRap: rap,
      estimatedUsd: Math.round(rap * 0.0035 * 100) / 100,
      tradable: true,
      marketable: true,
      serialNumber: item.serialNumber,
    });
  }

  // Merge standard public inventory v2 items
  v2InventoryResults.forEach((res, idx) => {
    if (!res.ok || !res.data.data) return;
    const catLabel = inventoryCategories[idx].label;
    for (const item of res.data.data) {
      if (seenAssetIds.has(item.assetId)) continue;
      seenAssetIds.add(item.assetId);
      const isEquipped = equippedIds.has(item.assetId);
      const itemId = String(item.userAssetId || item.assetId);
      itemAssetIdMap.set(itemId, item.assetId);
      inventoryMap.set(`inv_${item.assetId}`, {
        id: itemId,
        name: item.assetName || `Asset #${item.assetId}`,
        game: 'Roblox Avatar Inventory',
        category: isEquipped ? `Equipped · ${catLabel}` : catLabel,
        rarity: item.collectibleItemId ? 'Rare' : isEquipped ? 'Uncommon' : 'Common',
        estimatedUsd: 0,
        tradable: false,
        marketable: Boolean(item.collectibleItemId),
        serialNumber: item.serialNumber ?? null,
      });
    }
  });

  // Always include currently equipped avatar items (even when inventory is private!)
  if (avatarV2Res.ok && avatarV2Res.data.assets) {
    for (const asset of avatarV2Res.data.assets) {
      if (seenAssetIds.has(asset.id)) continue;
      seenAssetIds.add(asset.id);
      const itemId = `eq_${asset.id}`;
      itemAssetIdMap.set(itemId, asset.id);
      inventoryMap.set(itemId, {
        id: itemId,
        name: asset.name,
        game: 'Currently Wearing',
        category: `Equipped · ${asset.assetType?.name || 'Avatar Item'}`,
        rarity: 'Uncommon',
        estimatedUsd: 0,
        tradable: false,
        marketable: false,
      });
    }
  }

  // Include owned Roblox Bundles (Dynamic Heads, Body Parts, Avatar Packages)
  const bundleIdsToThumb: number[] = [];
  const bundleItemIdToBundleId = new Map<string, number>();
  if (bundlesRes.ok && Array.isArray(bundlesRes.data.data)) {
    for (const bundle of bundlesRes.data.data) {
      const itemId = `bundle_${bundle.id}`;
      if (inventoryMap.has(itemId)) continue;
      bundleIdsToThumb.push(bundle.id);
      bundleItemIdToBundleId.set(itemId, bundle.id);
      inventoryMap.set(itemId, {
        id: itemId,
        name: bundle.name.trim() || `Roblox Bundle #${bundle.id}`,
        game: 'Roblox Bundles',
        category: bundle.bundleType || 'Avatar Bundle',
        rarity: 'Uncommon',
        estimatedUsd: 0,
        tradable: false,
        marketable: false,
      });
    }
  }

  const allInventory = Array.from(inventoryMap.values());
  const assetIdsToThumb = Array.from(seenAssetIds).slice(0, 100);
  const friendIds = friendListRaw.map((f) => f.id).slice(0, 18);
  const createdGamesRaw = createdGamesRes.ok ? createdGamesRes.data.data ?? [] : [];
  const favUniverseIds = Array.from(
    new Set([...favGamesRaw.map((g) => g.id), ...createdGamesRaw.map((g) => g.id)]),
  ).slice(0, 45);

  const [friendThumbsRes, gameThumbsRes, assetThumbsRes, bundleThumbsRes] = await Promise.all([
    friendIds.length
      ? fetchJson<{ data: Array<{ targetId: number; imageUrl: string }> }>(
          `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${friendIds.join(',')}&size=150x150&format=Png&isCircular=false`,
        )
      : Promise.resolve({ ok: false as const, status: 200, error: '' }),
    favUniverseIds.length
      ? fetchJson<{ data: Array<{ targetId: number; imageUrl: string }> }>(
          `https://thumbnails.roblox.com/v1/games/icons?universeIds=${favUniverseIds.join(',')}&size=256x256&format=Png&isCircular=false`,
        )
      : Promise.resolve({ ok: false as const, status: 200, error: '' }),
    assetIdsToThumb.length
      ? fetchJsonWithRetry<{ data: Array<{ targetId: number; imageUrl: string }> }>(
          `https://thumbnails.roblox.com/v1/assets?assetIds=${assetIdsToThumb.join(',')}&size=150x150&format=Png`,
        )
      : Promise.resolve({ ok: false as const, status: 200, error: '' }),
    bundleIdsToThumb.length
      ? fetchJson<{ data: Array<{ targetId: number; imageUrl?: string }> }>(
          'https://thumbnails.roblox.com/v1/batch',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(
              bundleIdsToThumb.slice(0, 25).map((id) => ({
                requestId: `bundle_${id}`,
                targetId: id,
                type: 'BundleThumbnail',
                size: '150x150',
                format: 'Png',
              })),
            ),
            timeoutMs: 4500,
          },
        )
      : Promise.resolve({ ok: false as const, status: 200, error: '' }),
  ]);

  const friendThumbMap = new Map<number, string>();
  if (friendThumbsRes.ok) {
    for (const t of friendThumbsRes.data.data ?? []) {
      friendThumbMap.set(t.targetId, t.imageUrl);
    }
  }

  const gameThumbMap = new Map<number, string>();
  if (gameThumbsRes.ok) {
    for (const t of gameThumbsRes.data.data ?? []) {
      gameThumbMap.set(t.targetId, t.imageUrl);
    }
  }

  const assetThumbMap = new Map<number, string>();
  if (assetThumbsRes.ok) {
    for (const t of assetThumbsRes.data.data ?? []) {
      assetThumbMap.set(t.targetId, t.imageUrl);
    }
  }

  const bundleThumbMap = new Map<number, string>();
  if (bundleThumbsRes.ok) {
    for (const t of bundleThumbsRes.data.data ?? []) {
      if (t.imageUrl) bundleThumbMap.set(t.targetId, t.imageUrl);
    }
  }

  // Attach asset and bundle thumbnails to inventory items
  const inventory: InventoryItem[] = allInventory.map((item) => {
    const assetId = itemAssetIdMap.get(item.id);
    const bundleId = bundleItemIdToBundleId.get(item.id);
    return {
      ...item,
      iconUrl: assetId
        ? assetThumbMap.get(assetId)
        : bundleId
          ? bundleThumbMap.get(bundleId)
          : undefined,
    };
  });

  const friends: FriendProfile[] = friendListRaw.map((f) => ({
    id: String(f.id),
    username: f.name,
    displayName: f.displayName,
    avatarUrl: friendThumbMap.get(f.id),
    platform: 'roblox',
    statusNote: f.isBanned ? 'Moderated / Banned' : 'Public Connection',
    riskFlag: f.isBanned ? 'Banned' : 'Clean',
    hoursOrAgeNote: `ID #${f.id.toLocaleString()}`,
  }));

  const favGameEntries: FavoriteGame[] = favGamesRaw.map((g) => ({
    id: String(g.id),
    name: g.name,
    creator: g.creator?.name ?? 'Roblox Creator',
    visits: g.placeVisits,
    iconUrl: gameThumbMap.get(g.id),
    url: g.rootPlace?.id ? `https://www.roblox.com/games/${g.rootPlace.id}` : undefined,
  }));
  const seenGameIds = new Set(favGameEntries.map((g) => g.id));
  const createdGameEntries: FavoriteGame[] = createdGamesRaw
    .filter((g) => !seenGameIds.has(String(g.id)))
    .map((g) => ({
      id: String(g.id),
      name: g.name,
      creator: `Created by @${user.name}`,
      visits: g.placeVisits,
      iconUrl: gameThumbMap.get(g.id),
      url: g.rootPlace?.id ? `https://www.roblox.com/games/${g.rootPlace.id}` : undefined,
    }));
  const favoritedGames: FavoriteGame[] = [...favGameEntries, ...createdGameEntries].slice(0, 48);

  const pastUsernames =
    usernameHistoryRes.ok && Array.isArray(usernameHistoryRes.data.data)
      ? usernameHistoryRes.data.data.map((u) => u.name).filter(Boolean)
      : [];
  const totalCreatedVisits = createdGamesRaw.reduce((sum, g) => sum + (g.placeVisits ?? 0), 0);

  const badges = robloxBadgesRes.ok && Array.isArray(robloxBadgesRes.data)
    ? robloxBadgesRes.data.map((b) => b.name)
    : [];
  if (user.hasVerifiedBadge) {
    badges.unshift('Roblox Verified Badge');
  }
  if (pastUsernames.length > 0) {
    badges.push(`${pastUsernames.length} Past Username(s)`);
  }

  const groups = groupsRes.ok
    ? (groupsRes.data.data ?? []).slice(0, 18).map((g) => ({
        id: g.group.id,
        name: g.group.name,
        role: g.role.name,
        memberCount: g.group.memberCount,
      }))
    : [];

  const bans: BanStatus = {
    vacBanned: false,
    vacBanCount: 0,
    gameBanCount: 0,
    daysSinceLastBan: null,
    tradeBanned: false,
    communityBanned: false,
    robloxBanned: Boolean(user.isBanned),
  };

  const inventoryRateLimited = shouldFlagInventoryRateLimited({
    itemCount: inventory.length,
    inventoryPrivate,
    hadRateLimit: hadRobloxRateLimit,
  });

  const privacy: PrivacyFlags = {
    profilePrivate: false,
    hoursPrivate: true, // Roblox public API does not expose player playtime hours
    inventoryPrivate,
    friendsPrivate: !friendsRes.ok,
    inventoryRateLimited,
  };

  const inventoryValueUsd = inventory.reduce((s, i) => s + i.estimatedUsd, 0);

  const forensics = evaluateCheaterRisk({
    platform: 'roblox',
    accountAgeYears: ageInfo.years,
    totalHours: 0,
    recentHours2Wk: 0,
    bans,
    privacy: { ...privacy, hoursPrivate: false },
    friends,
    inventoryValueUsd,
    gamesCount: favoritedGames.length,
  });

  const rarity = evaluateAccountRarity({
    platform: 'roblox',
    numericId: user.id,
    accountAgeYears: ageInfo.years,
    createdAt: ageInfo.iso,
    inventory,
    badges,
    totalHours: 0,
  });

  const robloxBio = user.description?.trim() || 'No bio provided on Roblox profile.';
  const countryOfOrigin = inferCountryOfOrigin([robloxBio]);
  const contacts = extractContactsFromTexts([robloxBio], user.name);
  const { summaryNarrative, accountExplanation } = buildAccountNarrativeAndExplanation({
    platform: 'roblox',
    displayName: user.displayName,
    username: user.name,
    entityKind: 'User',
    verified: Boolean(user.hasVerifiedBadge),
    createdAt: ageInfo.iso,
    accountAgeYears: ageInfo.years,
    bans,
    forensics,
    rarity,
    privacy,
    followersCount,
    friendsCount,
    countryOfOrigin,
    contacts,
    groups,
    totalHours: 0,
  });

  const robloxExtraDetails: PublicDetailEntry[] = [
    { label: 'Roblox User ID', value: String(user.id) },
    { label: 'Handle / Display Name', value: `@${user.name} (${user.displayName})` },
    { label: 'Verified Badge', value: user.hasVerifiedBadge ? 'Verified' : 'Standard' },
    { label: 'Account Status', value: user.isBanned ? 'Moderated / Banned' : 'Active' },
    {
      label: 'Past Usernames',
      value: pastUsernames.length > 0 ? pastUsernames.slice(0, 6).join(', ') : 'None Recorded',
    },
    { label: 'Avatar Rig Type', value: avatarV2Res.ok && avatarV2Res.data.playerAvatarType ? avatarV2Res.data.playerAvatarType : 'Not Exposed' },
    { label: 'Friends / Followers / Following', value: `${friendsCount.toLocaleString()} / ${(followersCount ?? 0).toLocaleString()} / ${(followingCount ?? 0).toLocaleString()}` },
    {
      label: 'Created Experiences',
      value: createdGamesRaw.length > 0 ? `${createdGamesRaw.length} public (${totalCreatedVisits.toLocaleString()} visits)` : 'None Public',
    },
    {
      label: 'Limiteds & Avatar Gear',
      value: inventoryRateLimited
        ? 'Rate-Limited (Retry Shortly)'
        : inventoryPrivate && inventory.length > 0
          ? `Inventory Private · ${inventory.length} Equipped Avatar Items Exposed`
          : inventoryPrivate && inventory.length === 0
            ? 'Private Inventory'
            : `${inventory.length} items (${rarity.estimatedRobuxRap.toLocaleString()} RAP)`,
    },
    { label: 'Badges & Groups', value: `${badges.length} badges · ${groups.length} groups` },
  ];

  const robloxDossier: AccountDossier = {
    id: String(user.id),
    platform: 'roblox',
    dataSource: 'live',
    username: user.name,
    displayName: user.displayName,
    profileUrl: `https://www.roblox.com/users/${user.id}/profile`,
    avatarUrl,
    bio: robloxBio,
    createdAt: ageInfo.iso,
    accountAgeYears: ageInfo.years,
    onlineStatus,
    levelOrBadgesCount: badges.length,
    badges,
    bans,
    totalHours: 0,
    recentHours2Wk: 0,
    games: [],
    favoritedGames,
    inventory,
    friendsCount,
    followersCount,
    followingCount,
    groups,
    avatarRigType: avatarV2Res.ok ? avatarV2Res.data.playerAvatarType : undefined,
    verified: Boolean(user.hasVerifiedBadge),
    entityKind: 'User',
    countryOfOrigin,
    contacts,
    extraDetails: robloxExtraDetails,
    summaryNarrative,
    accountExplanation,
    friends,
    privacy,
    forensics,
    rarity,
    scannedAt: new Date().toISOString(),
  };

  if (!inventoryRateLimited) {
    setCachedValue(dossierCacheKey, robloxDossier, 45_000);
  }
  return robloxDossier;
}

async function getSteamSessionCookie(steamId64: string, forceRefresh = false): Promise<string> {
  const cacheKey = 'steam_inventory_session_cookie';
  if (!forceRefresh) {
    const cached = getCachedValue<string>(cacheKey);
    if (cached) return cached;
  }
  try {
    const res = await fetch(`https://steamcommunity.com/profiles/${steamId64}/inventory/`, {
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(4500),
    });
    const setCookies =
      typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    const cookieHeader = setCookies.map((c) => c.split(';')[0]).filter(Boolean).join('; ');
    if (cookieHeader) {
      setCachedValue(cacheKey, cookieHeader, 8 * 60_000);
      return cookieHeader;
    }
  } catch {
    // Ignore cookie bootstrap failures and fall back to browser headers alone
  }
  return '';
}

interface SteamInventoryEndpointData {
  success?: number;
  assets?: Array<{ assetid: string; classid: string; instanceid: string }>;
  descriptions?: Array<{
    classid: string;
    instanceid: string;
    market_hash_name?: string;
    name?: string;
    type?: string;
    tradable?: number;
    marketable?: number;
    icon_url?: string;
    tags?: Array<{ category?: string; localized_tag_name?: string; internal_name?: string; name?: string }>;
  }>;
}

async function fetchSteamInventoryApp(
  steamId64: string,
  appId: number,
  gameName: string,
  contextId = 2,
): Promise<{ items: InventoryItem[]; privateOrBlocked: boolean; rateLimited?: boolean }> {
  const cacheKey = `steam_inv_${steamId64}_${appId}_${contextId}`;
  const cached = getCachedValue<{ items: InventoryItem[]; privateOrBlocked: boolean; rateLimited?: boolean }>(cacheKey);
  if (cached) return cached;

  const callInventory = async (cookieHeader: string, count: number) =>
    fetchJson<SteamInventoryEndpointData>(
      `https://steamcommunity.com/inventory/${steamId64}/${appId}/${contextId}?l=english&count=${count}`,
      {
        timeoutMs: 5000,
        headers: {
          ...BROWSER_HEADERS,
          Accept: 'application/json, text/javascript, */*; q=0.01',
          Referer: `https://steamcommunity.com/profiles/${steamId64}/inventory/`,
          'X-Requested-With': 'XMLHttpRequest',
          ...(cookieHeader ? { Cookie: cookieHeader } : {}),
        },
      },
    );

  let cookieHeader = await getSteamSessionCookie(steamId64);
  let res = await callInventory(cookieHeader, 75);

  if (!res.ok && res.status === 429) {
    await sleep(950);
    cookieHeader = await getSteamSessionCookie(steamId64, true);
    res = await callInventory(cookieHeader, 50);
  }

  if (!res.ok) {
    const privateOrBlocked = res.status === 403 || res.status === 401;
    const rateLimited = res.status === 429;
    const result = { items: [], privateOrBlocked, rateLimited };
    if (privateOrBlocked) setCachedValue(cacheKey, result, 30_000);
    return result;
  }

  const assets = res.data.assets ?? [];
  const descriptions = res.data.descriptions ?? [];
  const descMap = new Map<string, (typeof descriptions)[number]>();
  for (const d of descriptions) {
    descMap.set(`${d.classid}_${d.instanceid}`, d);
  }

  const items: InventoryItem[] = [];
  for (const asset of assets.slice(0, 65)) {
    const desc = descMap.get(`${asset.classid}_${asset.instanceid}`);
    if (!desc) continue;
    const itemName = desc.market_hash_name || desc.name || 'Steam Item';
    const { rarity, estUsd } = mapSteamRarity(
      desc.tags,
      appId,
      itemName,
      desc.type || '',
      desc.marketable === 1,
    );
    items.push({
      id: `${appId}_${asset.assetid}`,
      name: itemName,
      game: gameName,
      category: desc.type || 'Item',
      rarity,
      estimatedUsd: estUsd,
      tradable: desc.tradable === 1,
      marketable: desc.marketable === 1,
      iconUrl: desc.icon_url
        ? `https://community.cloudflare.steamstatic.com/economy/image/${desc.icon_url}/256fx256f`
        : undefined,
    });
  }

  const result = { items, privateOrBlocked: false };
  setCachedValue(cacheKey, result);
  return result;
}

const STEAM_APP_NAME_BY_ID: Record<number, string> = {
  730: 'Counter-Strike 2',
  252490: 'Rust',
  440: 'Team Fortress 2',
  570: 'Dota 2',
  578080: 'PUBG: BATTLEGROUNDS',
  304930: 'Unturned',
  753: 'Steam Community',
};

async function fetchSteamShowcaseFallbackItems(
  profileHtml: string,
  maxItems = 6,
): Promise<InventoryItem[]> {
  const refs = extractSteamShowcaseEconomyClasses(profileHtml, maxItems);
  if (refs.length === 0) return [];

  const items: InventoryItem[] = [];
  for (let i = 0; i < refs.length; i += 3) {
    const batch = refs.slice(i, i + 3);
    const batchRes = await Promise.all(
      batch.map((ref) =>
        fetchText(
          `https://steamcommunity.com/economy/itemclasshover/${ref.appId}/${ref.classId}/${ref.instanceId}?content_only=1&l=english`,
          4200,
          BROWSER_HEADERS,
        ),
      ),
    );

    batchRes.forEach((hoverRes, idx) => {
      if (!hoverRes.ok) return;
      const ref = batch[idx];
      const payload = parseSteamItemHoverBuildJson(hoverRes.text);
      if (!payload) return;
      const itemName = payload.market_hash_name || payload.name || '';
      if (!itemName) return;
      const { rarity, estUsd } = mapSteamRarity(
        payload.tags,
        ref.appId,
        itemName,
        payload.type || '',
        payload.marketable === 1,
      );
      items.push({
        id: `showcase_${ref.appId}_${ref.classId}_${ref.instanceId}`,
        name: itemName,
        game: STEAM_APP_NAME_BY_ID[ref.appId] || `Steam App #${ref.appId}`,
        category: payload.type ? `Showcased · ${payload.type}` : 'Showcased Item',
        rarity,
        estimatedUsd: estUsd,
        tradable: payload.tradable === 1,
        marketable: payload.marketable === 1,
        iconUrl: payload.icon_url
          ? `https://community.cloudflare.steamstatic.com/economy/image/${payload.icon_url}/256fx256f`
          : undefined,
      });
    });
  }

  return items;
}

export interface LookupRuntimeOptions {
  bypassCache?: boolean;
  authenticatedSelfSteamId?: string;
}

async function lookupSteamLive(
  identifier: string,
  idType: 'steamid64' | 'vanity',
  opts?: LookupRuntimeOptions,
): Promise<AccountDossier> {
  const dossierCacheKey = `steam_dossier_${idType}_${identifier.toLowerCase()}`;
  const isAuthBypass = Boolean(
    opts?.bypassCache ||
      (opts?.authenticatedSelfSteamId &&
        idType === 'steamid64' &&
        opts.authenticatedSelfSteamId === identifier),
  );
  const cachedDossier = isAuthBypass ? undefined : getCachedValue<AccountDossier>(dossierCacheKey);
  if (cachedDossier) {
    return { ...cachedDossier, scannedAt: new Date().toISOString() };
  }

  const baseUrl =
    idType === 'steamid64'
      ? `https://steamcommunity.com/profiles/${identifier}`
      : `https://steamcommunity.com/id/${identifier}`;

  const [profileRes, playerDbRes] = await Promise.all([
    fetchText(`${baseUrl}/?xml=1`, 6500),
    fetchJson<{
      success?: boolean;
      data?: {
        player?: {
          id?: string;
          username?: string;
          avatar?: string;
          meta?: {
            personaname?: string;
            profileurl?: string;
            avatarfull?: string;
            avatar?: string;
            loccountrycode?: string;
            timecreated?: number;
            communityvisibilitystate?: number;
            steam2id?: string;
            steam3id?: string;
          };
        };
      };
    }>(`https://playerdb.co/api/player/steam/${encodeURIComponent(identifier)}`, { timeoutMs: 4500 }),
  ]);

  let parsed: {
    response?: { error?: string };
    profile?: {
      steamID64?: string | number;
      steamID?: string;
      customURL?: string;
      avatarFull?: string;
      summary?: string;
      location?: string;
      memberSince?: string;
      onlineState?: string;
      stateMessage?: string;
      privacyState?: string;
      vacBanned?: number | string;
      tradeBanState?: string;
      isLimitedAccount?: number | string;
      hoursPlayed2Wk?: number | string;
      mostPlayedGames?: {
        mostPlayedGame?:
          | Array<{ gameName?: string; hoursPlayed?: number | string; hoursOnRecord?: number | string; gameLink?: string; gameLogo?: string }>
          | { gameName?: string; hoursPlayed?: number | string; hoursOnRecord?: number | string; gameLink?: string; gameLogo?: string };
      };
      inGameInfo?: {
        gameName?: string;
        gameLink?: string;
        gameIcon?: string;
        gameLogo?: string;
        gameLogoSmall?: string;
      };
      groups?: {
        group?:
          | Array<{ groupName?: string; groupURL?: string; memberCount?: number | string; headline?: string }>
          | { groupName?: string; groupURL?: string; memberCount?: number | string; headline?: string };
      };
    };
  } = {};

  if (profileRes.ok) {
    parsed = xmlParser.parse(profileRes.text) as typeof parsed;
  }

  let steamId64 = parsed.profile?.steamID64 ? String(parsed.profile.steamID64) : '';
  const dbPlayer = playerDbRes.ok && playerDbRes.data.success ? playerDbRes.data.data?.player : undefined;

  if (!steamId64 && dbPlayer?.id && /^\d{17}$/.test(dbPlayer.id)) {
    steamId64 = dbPlayer.id;
  }

  // If Steam XML failed (e.g. HTTP 429) on a vanity lookup, try resolving SteamID64 via Steam HTML page
  if (!steamId64 && idType === 'vanity') {
    const htmlLookup = await fetchText(baseUrl, 5000);
    if (htmlLookup.ok) {
      const m = htmlLookup.text.match(/"steamid":"(\d{17})"/);
      if (m) steamId64 = m[1];
    }
  }

  const steamXmlError = parsed.response?.error;
  if (!steamId64 && idType === 'steamid64') {
    steamId64 = dbPlayer?.id || identifier;
  }

  if (!steamId64 || (steamXmlError && !dbPlayer && idType !== 'steamid64')) {
    throw new Error(
      steamXmlError ||
        (!profileRes.ok
          ? `Unable to reach Steam Community profile (${profileRes.error}).`
          : `Steam profile "${identifier}" not found.`),
    );
  }

  const p = parsed.profile ?? {};
  const recentHours2Wk = Number(p.hoursPlayed2Wk) || 0;

  let accountId32: string | null = null;
  try {
    const id32 = BigInt(steamId64) - 76561197960265728n;
    if (id32 > 0n) accountId32 = id32.toString();
  } catch {
    accountId32 = null;
  }

  const steamApiKey = process.env.STEAM_API_KEY?.trim();

  // Fetch games XML, Steam HTML ban banner, VacList DB, SteamID.pro bans, miniprofile (even when private/XML error), and optional Web API in parallel
  const [
    gamesXmlRes,
    steamHtmlRes,
    vacListRes,
    steamIdProRes,
    miniProfileRes,
    steamApiBansRes,
  ] = await Promise.all([
    steamXmlError
      ? Promise.resolve({ ok: false as const, status: 404, error: steamXmlError })
      : fetchText(`https://steamcommunity.com/profiles/${steamId64}/games?xml=1`, 5000, BROWSER_HEADERS),
    steamXmlError
      ? Promise.resolve({ ok: false as const, status: 404, error: steamXmlError })
      : fetchText(`https://steamcommunity.com/profiles/${steamId64}`, 5000, BROWSER_HEADERS),
    fetchJson<{
      vac_bans?: number;
      game_bans?: number;
      economy_ban?: string;
      last_ban?: number;
      timecreated?: string | number;
      personaname?: string;
      avatar?: string;
      communityvisibilitystate?: number;
      account?: boolean;
    }>(`https://vaclist.net/api/account?q=${steamId64}`, { timeoutMs: 4500 }),
    fetchText(`https://steamid.pro/lookup/${steamId64}`, 4500),
    accountId32
      ? fetchJson<{
          level?: number;
          persona_name?: string;
          avatar_url?: string;
          favorite_badge?: { name?: string; level?: number; xp?: string; description?: string } | null;
          in_game?: {
            name?: string;
            is_non_steam?: boolean;
            logo?: string;
            rich_presence?: string;
          } | null;
        }>(`https://steamcommunity.com/miniprofile/${accountId32}/json`, { timeoutMs: 4000 })
      : Promise.resolve({ ok: false as const, status: 400, error: 'Invalid ID32' }),
    steamApiKey
      ? fetchJson<{
          players?: Array<{
            CommunityBanned?: boolean;
            VACBanned?: boolean;
            NumberOfVACBans?: number;
            DaysSinceLastBan?: number;
            NumberOfGameBans?: number;
            EconomyBan?: string;
          }>;
        }>(
          `https://api.steampowered.com/ISteamUser/GetPlayerBans/v1/?key=${encodeURIComponent(steamApiKey)}&steamids=${steamId64}`,
          { timeoutMs: 4000 },
        )
      : Promise.resolve({ ok: false as const, status: 401, error: 'No key' }),
  ]);

  const vl = vacListRes.ok ? vacListRes.data : null;
  const proBans = steamIdProRes.ok ? parseSteamIdProBans(steamIdProRes.text) : null;
  const apiBan = steamApiBansRes.ok ? steamApiBansRes.data.players?.[0] : undefined;
  const mpData = miniProfileRes.ok ? miniProfileRes.data : null;

  const hasFallbackRecord = Boolean(
    dbPlayer ||
      mpData?.persona_name ||
      (vl && (vl.account || vl.personaname || (vl.vac_bans ?? 0) > 0 || (vl.game_bans ?? 0) > 0)) ||
      (proBans && (proBans.vacBanCount > 0 || proBans.gameBanCount > 0 || proBans.communityBanned || proBans.tradeBanned)) ||
      apiBan,
  );

  if (steamXmlError && !hasFallbackRecord) {
    throw new Error(steamXmlError);
  }

  const privacyState = String(
    p.privacyState ||
      (steamXmlError
        ? 'private'
        : (dbPlayer?.meta?.communityvisibilitystate ?? vl?.communityvisibilitystate) === 3
          ? 'public'
          : 'private'),
  ).toLowerCase();
  const profilePrivate = privacyState !== 'public';

  // Determine exact account creation date: memberSince XML -> VacList timecreated -> PlayerDB timecreated
  let ageInfo = p.memberSince ? yearsSince(String(p.memberSince)) : { iso: 'Unknown', years: 1.0 };
  if (ageInfo.iso === 'Unknown') {
    const rawCreatedSec =
      (vl ? Number(vl.timecreated) : 0) ||
      (dbPlayer?.meta?.timecreated ? Number(dbPlayer.meta.timecreated) : 0);
    if (rawCreatedSec > 946684800) {
      ageInfo = yearsSince(new Date(rawCreatedSec * 1000).toISOString());
    }
  }

  let games: GamePlaytime[] = [];
  let hoursPrivate = profilePrivate;

  if (gamesXmlRes.ok) {
    const gamesParsed = xmlParser.parse(gamesXmlRes.text) as {
      gamesList?: {
        error?: string;
        games?: {
          game?:
            | Array<{
                appID?: number | string;
                name?: string;
                logo?: string;
                hoursLast2Weeks?: number | string;
                hoursOnRecord?: number | string;
              }>
            | {
                appID?: number | string;
                name?: string;
                logo?: string;
                hoursLast2Weeks?: number | string;
                hoursOnRecord?: number | string;
              };
        };
      };
    };

    if (gamesParsed.gamesList?.error) {
      hoursPrivate = true;
    } else if (gamesParsed.gamesList?.games?.game) {
      const rawList = Array.isArray(gamesParsed.gamesList.games.game)
        ? gamesParsed.gamesList.games.game
        : [gamesParsed.gamesList.games.game];

      games = rawList.slice(0, 60).map((g) => ({
        id: String(g.appID ?? g.name ?? Math.random()),
        name: String(g.name ?? 'Steam App'),
        hoursTotal: Number(String(g.hoursOnRecord ?? '0').replace(/,/g, '')) || 0,
        hoursRecent2Wk: Number(String(g.hoursLast2Weeks ?? '0').replace(/,/g, '')) || 0,
        iconUrl: g.logo ? String(g.logo) : undefined,
      }));
      hoursPrivate = false;
    }
  }

  // Fallback to mostPlayedGames from profile XML and Steam profile HTML if /games?xml=1 returned SSR HTML or was blocked
  if (games.length === 0 && p.mostPlayedGames?.mostPlayedGame) {
    const rawMost = Array.isArray(p.mostPlayedGames.mostPlayedGame)
      ? p.mostPlayedGames.mostPlayedGame
      : [p.mostPlayedGames.mostPlayedGame];
    games = rawMost.map((g, idx) => {
      const name = String(g.gameName ?? 'Steam Game');
      const resolvedId = extractSteamAppIdFromUrlOrName(
        g.gameLink ? String(g.gameLink) : undefined,
        name,
      );
      return {
        id: resolvedId || `mp_${idx}`,
        name,
        hoursTotal: Number(String(g.hoursOnRecord ?? '0').replace(/,/g, '')) || 0,
        hoursRecent2Wk: Number(String(g.hoursPlayed ?? '0').replace(/,/g, '')) || 0,
        iconUrl: g.gameLogo ? String(g.gameLogo) : undefined,
      };
    });
    hoursPrivate = false;
  }

  if (steamHtmlRes.ok) {
    const htmlGames = extractSteamProfileHtmlGames(steamHtmlRes.text);
    if (htmlGames.length > 0) {
      const existingIds = new Set(games.map((g) => g.id));
      const existingNames = new Set(games.map((g) => g.name.toLowerCase()));
      for (const hg of htmlGames) {
        if (!existingIds.has(hg.id) && !existingNames.has(hg.name.toLowerCase())) {
          games.push(hg);
        }
      }
      hoursPrivate = false;
    }
  }

  // Smart Steam Inventory Selection: prioritize owned inventory-bearing games, then popular skin titles sequentially
  const ownedIds = new Set(games.map((g) => g.id));
  const candidateInvApps: Array<{ appId: number; name: string; contextId?: number }> = [
    { appId: 730, name: 'Counter-Strike 2', contextId: 2 },
    { appId: 252490, name: 'Rust', contextId: 2 },
    { appId: 440, name: 'Team Fortress 2', contextId: 2 },
    { appId: 570, name: 'Dota 2', contextId: 2 },
    { appId: 578080, name: 'PUBG: BATTLEGROUNDS', contextId: 2 },
    { appId: 304930, name: 'Unturned', contextId: 2 },
  ];

  const targetInvApps: Array<{ appId: number; name: string; contextId?: number }> = [];
  if (!profilePrivate) {
    for (const app of candidateInvApps) {
      if (ownedIds.has(String(app.appId))) {
        targetInvApps.push(app);
      }
    }
    for (const app of candidateInvApps.slice(0, 4)) {
      if (!targetInvApps.some((t) => t.appId === app.appId)) {
        targetInvApps.push(app);
      }
      if (targetInvApps.length >= 4) break;
    }
  }

  const inventoryResults: Array<{ items: InventoryItem[]; privateOrBlocked: boolean; rateLimited?: boolean }> = [];
  for (let i = 0; i < targetInvApps.length; i++) {
    const app = targetInvApps[i];
    const res = await fetchSteamInventoryApp(steamId64, app.appId, app.name, app.contextId ?? 2);
    inventoryResults.push(res);
    if (res.privateOrBlocked) {
      break;
    }
    if (res.rateLimited) {
      break;
    }
    if (i + 1 < targetInvApps.length) {
      await sleep(180);
    }
  }

  let inventory = inventoryResults.flatMap((r) => r.items);

  // If no game items found yet (and not confirmed private), check Steam Community (753/6) items
  const confirmedPrivateSteamInv =
    profilePrivate || inventoryResults.some((r) => r.privateOrBlocked);
  const hadSteamRateLimit = inventoryResults.some((r) => Boolean(r.rateLimited));

  if (inventory.length === 0 && !confirmedPrivateSteamInv && !hadSteamRateLimit && !profilePrivate) {
    await sleep(180);
    const communityRes = await fetchSteamInventoryApp(steamId64, 753, 'Steam Community', 6);
    inventoryResults.push(communityRes);
    inventory = inventoryResults.flatMap((r) => r.items);
  }

  // Always check Steam profile HTML Item Showcases / Items Up For Trade when inventory is sparse, private, or rate-limited
  if (steamHtmlRes.ok && (inventory.length < 6 || hadSteamRateLimit || confirmedPrivateSteamInv)) {
    const showcaseItems = await fetchSteamShowcaseFallbackItems(steamHtmlRes.text, 6);
    if (showcaseItems.length > 0) {
      const existingNames = new Set(inventory.map((it) => it.name.toLowerCase()));
      for (const sc of showcaseItems) {
        if (!existingNames.has(sc.name.toLowerCase())) {
          inventory.push(sc);
          existingNames.add(sc.name.toLowerCase());
        }
      }
    }
  }

  const totalHours = Math.round(games.reduce((sum, g) => sum + g.hoursTotal, 0) * 10) / 10;
  const inventoryPrivate =
    inventory.length === 0 &&
    (profilePrivate || inventoryResults.some((r) => r.privateOrBlocked));
  const inventoryRateLimited = shouldFlagInventoryRateLimited({
    itemCount: inventory.length,
    inventoryPrivate,
    hadRateLimit: hadSteamRateLimit || inventoryResults.some((r) => Boolean(r.rateLimited)),
  });

  const favoritedGames: FavoriteGame[] = games
    .slice()
    .sort((a, b) => b.hoursTotal - a.hoursTotal)
    .slice(0, 6)
    .map((g) => ({
      id: g.id,
      name: g.name,
      creator: 'Steam Library Highlight',
      iconUrl: g.iconUrl,
      hoursPlayed: g.hoursTotal,
      url: `https://store.steampowered.com/app/${g.id}`,
    }));

  // Merge Steam ban telemetry from XML, Steam HTML, VacList, SteamID.pro, and optional Web API
  const htmlBans = steamHtmlRes.ok ? parseSteamHtmlBans(steamHtmlRes.text) : null;

  const xmlVacBanned = Number(p.vacBanned) === 1;
  const vacBanCount = Math.max(
    xmlVacBanned ? 1 : 0,
    htmlBans?.vacBanCount ?? 0,
    proBans?.vacBanCount ?? 0,
    Number(vl?.vac_bans) || 0,
    apiBan?.NumberOfVACBans ?? (apiBan?.VACBanned ? 1 : 0),
  );
  const vacBanned = vacBanCount > 0;

  const gameBanCount = Math.max(
    htmlBans?.gameBanCount ?? 0,
    proBans?.gameBanCount ?? 0,
    Number(vl?.game_bans) || 0,
    apiBan?.NumberOfGameBans ?? 0,
  );

  const tradeBanned =
    (p.tradeBanState ? String(p.tradeBanState).toLowerCase() !== 'none' : false) ||
    Boolean(htmlBans?.tradeBanned) ||
    Boolean(proBans?.tradeBanned) ||
    (vl?.economy_ban !== undefined && vl.economy_ban.toLowerCase() !== 'none') ||
    (apiBan?.EconomyBan !== undefined && apiBan.EconomyBan.toLowerCase() !== 'none');

  const communityBanned =
    Boolean(htmlBans?.communityBanned) ||
    Boolean(proBans?.communityBanned) ||
    Boolean(apiBan?.CommunityBanned);

  const daysCandidates = [
    apiBan?.DaysSinceLastBan,
    htmlBans?.daysSinceLastBan,
    vl?.last_ban,
    proBans?.daysSinceLastBan,
  ].filter((d): d is number => typeof d === 'number' && Number.isFinite(d) && d > 0);
  const daysSinceLastBan = daysCandidates.length > 0 ? daysCandidates[0] : null;

  const bans: BanStatus = {
    vacBanned,
    vacBanCount,
    gameBanCount,
    daysSinceLastBan,
    tradeBanned,
    communityBanned,
    robloxBanned: false,
  };

  const privacy: PrivacyFlags = {
    profilePrivate,
    hoursPrivate,
    inventoryPrivate,
    friendsPrivate: true, // Steam public XML does not expose friend lists without Web API key
    inventoryRateLimited,
  };

  const badges: string[] = [];
  if (ageInfo.iso !== 'Unknown' && ageInfo.years >= 1) {
    badges.push(`${Math.floor(ageInfo.years)} Years of Service`);
  }
  if (p.isLimitedAccount !== undefined && !Number(p.isLimitedAccount)) {
    badges.push('Verified Steam Spender');
  }
  if (mpData && typeof mpData.level === 'number' && mpData.level > 0) {
    badges.push(`Steam Level ${mpData.level}`);
  }
  if (mpData?.favorite_badge?.name) {
    badges.push(`Featured: ${mpData.favorite_badge.name}`);
  }
  const rustGame = games.find((g) => g.id === '252490' || g.name.toLowerCase() === 'rust');
  if (rustGame && rustGame.hoursTotal >= 500) {
    badges.push(`Rust ${Math.round(rustGame.hoursTotal).toLocaleString()}h Logged`);
  }

  const inventoryValueUsd = inventory.reduce((s, i) => s + i.estimatedUsd, 0);

  const forensics = evaluateCheaterRisk({
    platform: 'steam',
    accountAgeYears: ageInfo.years,
    totalHours,
    recentHours2Wk,
    bans,
    privacy,
    friends: [],
    inventoryValueUsd,
    gamesCount: games.length,
    isLimitedAccount: Number(p.isLimitedAccount) === 1,
  });

  const rarity = evaluateAccountRarity({
    platform: 'steam',
    accountAgeYears: ageInfo.years,
    createdAt: ageInfo.iso,
    inventory,
    badges,
    totalHours,
  });

  const playingTelemetry = parseSteamPlayingStatus({
    onlineState: p.onlineState ? String(p.onlineState) : undefined,
    stateMessage: p.stateMessage ? String(p.stateMessage) : undefined,
    inGameInfo: p.inGameInfo,
    miniProfileInGame: mpData ? mpData.in_game : null,
    games,
  });

  const resolvedDisplayName = String(
    p.steamID ||
      mpData?.persona_name ||
      p.customURL ||
      vl?.personaname ||
      dbPlayer?.meta?.personaname ||
      dbPlayer?.username ||
      steamId64,
  );
  const resolvedAvatar = String(
    p.avatarFull || mpData?.avatar_url || dbPlayer?.meta?.avatarfull || dbPlayer?.avatar || vl?.avatar || '',
  );

  const resolvedBio = stripHtml(String(p.summary || '')) || 'No profile bio written.';
  const steamXmlLocation = p.location
    ? stripHtml(String(p.location)).trim()
    : dbPlayer?.meta?.loccountrycode || undefined;
  const steamRawGroups = p.groups?.group
    ? Array.isArray(p.groups.group)
      ? p.groups.group
      : [p.groups.group]
    : [];
  const steamGroups: GroupMembership[] = steamRawGroups
    .filter((g) => Boolean(g.groupName))
    .slice(0, 12)
    .map((g, idx) => ({
      id: `steam_grp_${idx}_${String(g.groupURL || g.groupName)}`,
      name: stripHtml(String(g.groupName)),
      role: g.headline ? stripHtml(String(g.headline)) : 'Steam Community Group',
      memberCount: Number(String(g.memberCount ?? '').replace(/,/g, '')) || undefined,
      url: g.groupURL ? `https://steamcommunity.com/groups/${String(g.groupURL)}` : undefined,
      platformLabel: 'Steam',
    }));

  const countryOfOrigin = inferCountryOfOrigin([resolvedBio], steamXmlLocation);
  const contacts = extractContactsFromTexts([resolvedBio], p.customURL ? String(p.customURL) : steamId64);
  const { summaryNarrative, accountExplanation } = buildAccountNarrativeAndExplanation({
    platform: 'steam',
    displayName: resolvedDisplayName,
    username: p.customURL ? String(p.customURL) : steamId64,
    entityKind: 'User',
    verified: false,
    createdAt: ageInfo.iso,
    accountAgeYears: ageInfo.years,
    bans,
    forensics,
    rarity,
    privacy,
    friendsCount: 0,
    countryOfOrigin,
    contacts,
    groups: steamGroups,
    totalHours,
    currentGame: playingTelemetry.currentGame,
  });

  const legacyIds = formatSteamLegacyIds(steamId64);
  const crossCheckSources = [
    profileRes.ok && !steamXmlError ? 'Steam XML' : null,
    mpData ? 'Steam MiniProfile' : null,
    dbPlayer ? 'PlayerDB' : null,
    vl ? 'VacList' : null,
    proBans ? 'SteamID.pro' : null,
  ].filter(Boolean);

  const steamExtraDetails: PublicDetailEntry[] = [
    { label: 'SteamID64 / Hex', value: legacyIds ? `${steamId64} (0x${legacyIds.hexId})` : steamId64 },
    {
      label: 'SteamID2 / SteamID3',
      value: legacyIds ? `${legacyIds.steam2Id} · ${legacyIds.steam3Id}` : accountId32 || 'Unavailable',
    },
    { label: 'Custom Vanity URL', value: p.customURL ? String(p.customURL) : dbPlayer?.meta?.profileurl?.match(/\/id\/([^/]+)/)?.[1] || 'Unset' },
    {
      label: 'Profile Privacy & OSINT Sources',
      value: `${profilePrivate ? 'Private' : 'Public'} (${crossCheckSources.join(', ') || 'Steam Public'})`,
    },
    { label: 'Declared Location', value: steamXmlLocation || 'Not Public' },
    { label: 'Steam Level', value: mpData && typeof mpData.level === 'number' ? `Level ${mpData.level}` : 'Private / Hidden' },
    ...(mpData?.favorite_badge?.name
      ? [{ label: 'Featured Badge', value: `${mpData.favorite_badge.name}${mpData.favorite_badge.xp ? ` (${mpData.favorite_badge.xp})` : ''}` }]
      : []),
    { label: 'Limited Account Flag', value: Number(p.isLimitedAccount) === 1 ? 'Yes (Limited <$5)' : 'No (Full Access)' },
    { label: 'Currently Playing', value: playingTelemetry.currentGame ? playingTelemetry.currentGame.name : 'Not Playing' },
    { label: 'VAC / Game / Trade / Community', value: `${vacBanCount} VAC · ${gameBanCount} Game · ${tradeBanned ? 'Trade Ban' : 'Trade OK'} · ${communityBanned ? 'Comm Ban' : 'Comm OK'}` },
    { label: 'Days Since Last Ban', value: daysSinceLastBan !== null ? `${daysSinceLastBan} days` : 'None Recorded' },
    { label: 'Games & Inventory Scanned', value: `${games.length} games (${totalHours.toLocaleString()}h) · ${inventory.length} items ($${inventoryValueUsd.toLocaleString()})` },
    { label: 'Steam Groups Indexed', value: `${steamGroups.length} groups` },
  ];

  const isSelfVerified = Boolean(
    opts?.authenticatedSelfSteamId && opts.authenticatedSelfSteamId === steamId64,
  );
  const selfNote =
    isSelfVerified && (hoursPrivate || inventoryPrivate)
      ? 'Signed in via Steam OpenID. Your SteamID64 ownership is verified; any hidden games/items reflect your current Steam Community Privacy Settings ("Game details" & "Inventory").'
      : isSelfVerified
        ? 'Signed in via Steam OpenID — full live self-audit completed.'
        : undefined;

  const dossier: AccountDossier = {
    id: steamId64,
    platform: 'steam',
    dataSource: 'live',
    username: p.customURL ? String(p.customURL) : steamId64,
    displayName: resolvedDisplayName,
    profileUrl: `https://steamcommunity.com/profiles/${steamId64}`,
    avatarUrl: resolvedAvatar,
    bio: resolvedBio,
    createdAt: ageInfo.iso,
    accountAgeYears: ageInfo.years,
    onlineStatus: playingTelemetry.onlineStatus,
    currentGame: playingTelemetry.currentGame,
    levelOrBadgesCount: badges.length,
    badges,
    bans,
    totalHours,
    recentHours2Wk,
    games,
    favoritedGames,
    inventory,
    friendsCount: 0,
    groups: steamGroups,
    entityKind: 'User',
    countryOfOrigin,
    contacts,
    extraDetails: isSelfVerified
      ? [
          { label: 'Steam OpenID Auth', value: 'Verified Self-Audit Session' },
          ...steamExtraDetails,
        ]
      : steamExtraDetails,
    lookupResolutionNote: selfNote,
    summaryNarrative,
    accountExplanation,
    friends: [],
    privacy,
    forensics,
    rarity,
    scannedAt: new Date().toISOString(),
    selfVerified: isSelfVerified || undefined,
  };

  if (!inventoryRateLimited) {
    setCachedValue(dossierCacheKey, dossier);
  }
  return dossier;
}

function parseNumberWithSpaces(raw: string): number | undefined {
  const digits = raw.replace(/[\s,]+/g, '').match(/\d+/);
  if (!digits) return undefined;
  const parsed = Number(digits[0]);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function formatDiscordFlag(flag: string): string {
  const map: Record<string, string> = {
    DISCORD_EMPLOYEE: 'Discord Staff',
    STAFF: 'Discord Staff',
    PARTNERED_SERVER_OWNER: 'Partnered Server Owner',
    PARTNER: 'Partnered Server Owner',
    HYPESQUAD_EVENTS: 'HypeSquad Events',
    HYPESQUAD: 'HypeSquad Events',
    BUG_HUNTER_LEVEL_1: 'Bug Hunter (Level 1)',
    BUG_HUNTER_LEVEL_2: 'Bug Hunter Gold (Level 2)',
    HYPESQUAD_ONLINE_HOUSE_1: 'HypeSquad Bravery',
    HOUSE_BRAVERY: 'HypeSquad Bravery',
    HYPESQUAD_ONLINE_HOUSE_2: 'HypeSquad Brilliance',
    HOUSE_BRILLIANCE: 'HypeSquad Brilliance',
    HYPESQUAD_ONLINE_HOUSE_3: 'HypeSquad Balance',
    HOUSE_BALANCE: 'HypeSquad Balance',
    EARLY_SUPPORTER: 'Early Supporter',
    PREMIUM_EARLY_SUPPORTER: 'Early Supporter',
    EARLY_VERIFIED_BOT_DEVELOPER: 'Early Verified Bot Developer',
    VERIFIED_DEVELOPER: 'Early Verified Bot Developer',
    ACTIVE_DEVELOPER: 'Active Developer',
    DISCORD_CERTIFIED_MODERATOR: 'Certified Moderator',
    CERTIFIED_MODERATOR: 'Certified Moderator',
  };
  if (map[flag]) return map[flag];
  return flag
    .split('_')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ')
    .trim();
}

async function fetchTonSpotUsd(): Promise<number> {
  const spot = await fetchJson<{ data?: { amount?: string } }>(
    'https://api.coinbase.com/v2/prices/TON-USD/spot',
  );
  const price = spot.ok ? Number(spot.data.data?.amount) : NaN;
  return Number.isFinite(price) && price > 0 ? price : 5.0;
}

async function lookupTelegramLive(usernameInput: string): Promise<AccountDossier> {
  const username = usernameInput.replace(/^@+/, '').trim();
  const [tmeRes, tmeWebRes, fragmentRes] = await Promise.all([
    fetchText(`https://t.me/${encodeURIComponent(username)}`, 6500, BROWSER_HEADERS),
    fetchText(`https://t.me/s/${encodeURIComponent(username)}`, 6500, BROWSER_HEADERS),
    fetchText(`https://fragment.com/username/${encodeURIComponent(username)}`, 6500, BROWSER_HEADERS),
  ]);

  if (!tmeRes.ok && !tmeWebRes.ok) {
    throw new Error(`Unable to reach Telegram profile @${username} (${tmeRes.ok ? tmeWebRes.error : tmeRes.error}).`);
  }

  const html = tmeRes.ok ? tmeRes.text : '';
  const webHtml = tmeWebRes.ok ? tmeWebRes.text : '';
  const wrapIdx = html.indexOf('tgme_body_wrap');
  const body = wrapIdx >= 0 ? html.slice(wrapIdx) : html;

  const titleMatch =
    body.match(/class="tgme_page_title"[^>]*>([\s\S]*?)<\/div>/) ||
    webHtml.match(/class="tgme_channel_info_header_title"[^>]*>([\s\S]*?)<\/div>/);
  const rawTitleHtml = titleMatch ? titleMatch[1] : '';
  const verified = /verified-icon/.test(rawTitleHtml) || /verified-icon/.test(body) || /verified-icon/.test(webHtml);
  const cleanTitle = stripHtml(
    rawTitleHtml.replace(/<i\s+class="[^"]*verified-icon[^"]*"[^>]*>[\s\S]*?<\/i>/gi, ''),
  ).trim();

  const extraBlocks = [...body.matchAll(/class="tgme_page_extra"[^>]*>([\s\S]*?)<\/div>/g)]
    .map((m) => stripHtml(m[1]).replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const descFromBody = body.match(/class="tgme_page_description[^"]*"[^>]*>([\s\S]*?)<\/div>/);
  const descFromWeb = webHtml.match(/class="tgme_channel_info_description"[^>]*>([\s\S]*?)<\/div>/);
  const bodyDescText = descFromBody ? stripHtml(descFromBody[1]).trim() : '';
  const webDescText = descFromWeb ? stripHtml(descFromWeb[1]).trim() : '';
  const isBodyGenericPrompt =
    /^if you have telegram, you can contact @/i.test(bodyDescText) ||
    /^you can contact @/i.test(bodyDescText);
  const rawDesc =
    bodyDescText && !isBodyGenericPrompt
      ? bodyDescText
      : webDescText || bodyDescText;
  const isGenericUnclaimedPrompt =
    /^if you have telegram, you can contact @/i.test(rawDesc) ||
    /^you can contact @/i.test(rawDesc);

  // Attribute-order agnostic avatar extraction across both t.me and t.me/s + proxy for CORS/hotlink resilience
  const imgTag =
    body.match(/<img[^>]*tgme_page_photo_image[^>]*>/i)?.[0] ||
    webHtml.match(/tgme_page_photo_image[^>]*>[\s\S]{0,180}?<img[^>]*>/i)?.[0] ||
    webHtml.match(/<img[^>]*tgme_page_photo_image[^>]*>/i)?.[0] ||
    '';
  const imgSrcMatch = imgTag.match(/src="([^"]+)"/i);
  const ogImageMatch =
    html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i) ||
    webHtml.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i);
  const candidateAvatar = decodeHtmlEntities(imgSrcMatch?.[1] || ogImageMatch?.[1] || '');
  const rawAvatarUrl =
    candidateAvatar && !/telegram\.org\/img\/t_logo/i.test(candidateAvatar) ? candidateAvatar : '';
  const avatarUrl = toProxiedImageUrl(rawAvatarUrl);

  const actionMatch = body.match(/class="tgme_action_button_new[^"]*"[^>]*>([\s\S]*?)<\/a>/);
  const actionLabel = actionMatch ? stripHtml(actionMatch[1]).trim() : '';

  let entityKind: AccountDossier['entityKind'] = 'Handle';
  let subscribersOrMembersCount: number | undefined;

  for (const extra of extraBlocks) {
    if (/subscriber/i.test(extra)) {
      entityKind = 'Channel';
      subscribersOrMembersCount = parseNumberWithSpaces(extra);
    } else if (/member/i.test(extra)) {
      entityKind = 'Group';
      subscribersOrMembersCount = parseNumberWithSpaces(extra);
    } else if (/monthly user/i.test(extra)) {
      entityKind = 'Bot';
      subscribersOrMembersCount = parseNumberWithSpaces(extra);
    }
  }

  // Fallback count from t.me/s/<user> counter block (supports compact K/M/B suffixes like 9.13M)
  if (subscribersOrMembersCount === undefined && webHtml) {
    const counterMatches = [
      ...webHtml.matchAll(
        /class="tgme_channel_info_counter"[^>]*>[\s\S]*?counter_value"[^>]*>([^<]+)<[\s\S]*?counter_type"[^>]*>([^<]+)</gi,
      ),
    ];
    const subCounter = counterMatches.find((m) => /subscriber|member/i.test(m[2])) ?? counterMatches[0];
    if (subCounter) {
      entityKind = /member/i.test(subCounter[2]) ? 'Group' : 'Channel';
      subscribersOrMembersCount = parseCompactCount(subCounter[1]);
    }
  }

  if (entityKind === 'Handle') {
    if (/start bot/i.test(actionLabel)) entityKind = 'Bot';
    else if (cleanTitle) entityKind = 'User';
  }

  // Parse Fragment TON collectible status
  let fragmentStatus: string | undefined;
  let fragmentTonPrice: number | undefined;
  let fragmentOwner: string | undefined;
  let fragmentPurchasedAt: string | undefined;

  if (fragmentRes.ok) {
    const fHtml = fragmentRes.text;
    const statusMatch = fHtml.match(/class="[^"]*tm-section-header-status[^"]*"[^>]*>([^<]+)</);
    if (statusMatch) {
      fragmentStatus = stripHtml(statusMatch[1]).trim();
      const statusLower = fragmentStatus.toLowerCase();
      const isTradeableFragment = ['sold', 'on auction', 'for sale'].includes(statusLower);
      const bidIdx = fHtml.indexOf('tm-section-bid-info');
      const bidSection = bidIdx >= 0 ? fHtml.slice(bidIdx, bidIdx + 2500) : '';

      if (isTradeableFragment && bidSection) {
        const tonMatch = bidSection.match(/class="[^"]*icon-ton[^"]*"[^>]*>([^<]+)</);
        if (tonMatch) {
          fragmentTonPrice = parseNumberWithSpaces(tonMatch[1]);
        }
        const ownerMatch = bidSection.match(/class="[^"]*tm-wallet[^"]*"[^>]*>([\s\S]*?)<\/a>/);
        if (ownerMatch) {
          fragmentOwner = stripHtml(ownerMatch[1]).replace(/\s+/g, '');
        }
        const purchasedMatch = bidSection.match(/Purchased on\s*<time\s+datetime="([^"]+)"/i);
        if (purchasedMatch) {
          fragmentPurchasedAt = purchasedMatch[1];
        }
      }
    }
  }

  // Extract public channel/group posts, forwarded groups, and NFT/Star gifts from t.me/s/<user>
  const parsedWebFeed = extractTelegramPostsFromHtml(webHtml, username);
  const posts: SocialPost[] = parsedWebFeed.posts.map((p) => ({
    ...p,
    mediaUrl: p.mediaUrl ? toProxiedImageUrl(p.mediaUrl) : undefined,
  }));

  const hasPublicProfile = Boolean(cleanTitle || avatarUrl || (rawDesc && !isGenericUnclaimedPrompt) || posts.length > 0);
  const isFragmentOwnedOrTaken =
    Boolean(fragmentStatus) &&
    ['sold', 'taken', 'reserved', 'on auction', 'for sale', 'unavailable'].includes(
      (fragmentStatus ?? '').toLowerCase(),
    );

  if (!hasPublicProfile && !isFragmentOwnedOrTaken) {
    throw new Error(`Telegram username "@${username}" is not registered or is currently unclaimed.`);
  }

  const isCollectibleSaleStatus =
    Boolean(fragmentStatus) &&
    ['sold', 'on auction', 'for sale'].includes((fragmentStatus ?? '').toLowerCase());

  const tonSpotUsd =
    isCollectibleSaleStatus && fragmentTonPrice && fragmentTonPrice > 0 ? await fetchTonSpotUsd() : 0;

  const inventory: InventoryItem[] = [];
  const giftItems: GiftProfileItem[] = [...parsedWebFeed.giftItems];

  if (isCollectibleSaleStatus) {
    const estUsd = fragmentTonPrice ? Math.round(fragmentTonPrice * tonSpotUsd) : 0;
    inventory.push({
      id: `fragment_${username.toLowerCase()}`,
      name: `@${username} (${username}.t.me)`,
      game: 'Fragment TON Collectibles',
      category: `Collectible Username · ${fragmentStatus}`,
      rarity:
        fragmentTonPrice && fragmentTonPrice >= 5000
          ? 'Contraband'
          : fragmentTonPrice && fragmentTonPrice >= 150
            ? 'Limited U'
            : 'Limited',
      estimatedUsd: estUsd,
      tradable: true,
      marketable: true,
      iconUrl: avatarUrl || undefined,
    });
    giftItems.unshift({
      id: `frag_user_${username.toLowerCase()}`,
      name: `@${username} Fragment Handle`,
      type: `Fragment TON Collectible (${fragmentStatus})`,
      valueLabel: fragmentTonPrice ? `${fragmentTonPrice.toLocaleString()} TON (~$${estUsd.toLocaleString()})` : fragmentStatus || 'Collectible',
      rarity: 'Contraband',
      iconUrl: avatarUrl || undefined,
      url: `https://fragment.com/username/${username}`,
    });
  }

  for (const g of parsedWebFeed.giftItems) {
    inventory.push({
      id: g.id,
      name: g.name,
      game: 'Telegram Star Gifts',
      category: g.type,
      rarity: 'Limited U',
      estimatedUsd: 0,
      tradable: true,
      marketable: true,
    });
  }

  const badges: string[] = [];
  if (verified) badges.push('Telegram Official Verified');
  if (entityKind !== 'Handle') badges.push(`Telegram ${entityKind}`);
  if (fragmentStatus && fragmentStatus.toLowerCase() !== 'taken') {
    badges.push(`Fragment ${fragmentStatus}`);
  }
  if (fragmentOwner) {
    badges.push(`TON Owner ${fragmentOwner}`);
  }
  if (posts.length > 0) {
    badges.push(`${posts.length} Recent Posts Indexed`);
  }

  const ageSource = fragmentPurchasedAt || '';
  const ageInfo = ageSource ? yearsSince(ageSource) : { iso: 'Not Public', years: 0 };

  const bans: BanStatus = {
    vacBanned: false,
    vacBanCount: 0,
    gameBanCount: 0,
    daysSinceLastBan: null,
    tradeBanned: false,
    communityBanned: false,
    robloxBanned: false,
  };

  const privacy: PrivacyFlags = {
    profilePrivate: !hasPublicProfile,
    hoursPrivate: true,
    inventoryPrivate: false,
    friendsPrivate: true,
  };

  const forensics = evaluateCheaterRisk({
    platform: 'telegram',
    accountAgeYears: ageInfo.years,
    totalHours: 0,
    recentHours2Wk: 0,
    bans,
    privacy,
    friends: [],
    inventoryValueUsd: inventory.reduce((s, i) => s + i.estimatedUsd, 0),
    gamesCount: 0,
    verified,
    fragmentTonPrice,
  });

  const rarity = evaluateAccountRarity({
    platform: 'telegram',
    username,
    accountAgeYears: ageInfo.years,
    createdAt: ageInfo.iso,
    inventory,
    badges,
    totalHours: 0,
    verified,
    fragmentTonPrice,
    subscribersOrMembersCount,
  });

  const bioText =
    rawDesc && !isGenericUnclaimedPrompt
      ? rawDesc
      : fragmentStatus
        ? `Collectible Telegram handle verified via Fragment (${fragmentStatus}${fragmentTonPrice ? ` · ${fragmentTonPrice.toLocaleString()} TON` : ''}). User bio is hidden or unset.`
        : 'Telegram handle has no public bio set on t.me.';

  const textCorpus = [bioText, ...posts.map((p) => p.text)];
  const countryOfOrigin = inferCountryOfOrigin(textCorpus);
  const contacts = extractContactsFromTexts(textCorpus, username);

  // Build groups list: include self if Channel/Group + forwarded/mentioned Telegram communities
  const groupsMap = new Map<string, GroupMembership>();
  if (entityKind === 'Channel' || entityKind === 'Group') {
    groupsMap.set(`https://t.me/${username}`, {
      id: `tg_self_${username}`,
      name: cleanTitle || `@${username}`,
      role: `Primary ${entityKind}`,
      memberCount: subscribersOrMembersCount,
      url: `https://t.me/${username}`,
      platformLabel: 'Telegram',
    });
  }
  for (const grp of parsedWebFeed.groups) {
    groupsMap.set(String(grp.id), grp);
  }
  for (const c of contacts) {
    if (c.type === 'handle') {
      const h = c.value.replace(/^@/, '');
      groupsMap.set(`tg_mention_${h.toLowerCase()}`, {
        id: `tg_mention_${h.toLowerCase()}`,
        name: c.value,
        role: 'Mentioned Contact / Channel',
        url: `https://t.me/${h}`,
        platformLabel: 'Telegram',
      });
    }
  }
  const groups = Array.from(groupsMap.values()).slice(0, 12);

  // Sample clickable Telegram handles mentioned in bio/posts
  const friends: FriendProfile[] = contacts
    .filter((c) => c.type === 'handle')
    .slice(0, 12)
    .map((c) => {
      const handle = c.value.replace(/^@/, '');
      return {
        id: handle,
        username: handle,
        displayName: c.value,
        platform: 'telegram' as const,
        statusNote: 'Referenced in Bio / Posts',
        riskFlag: 'Clean' as const,
        hoursOrAgeNote: 'Telegram Handle',
      };
    });

  const giftsProfile = {
    summary:
      giftItems.length > 0
        ? `${giftItems.length} Fragment TON / Collectible Gift item(s) verified publicly.`
        : 'Telegram does not publish personal Star Gifts received on user profiles unless linked via t.me/nft or Fragment.',
    totalEstimatedUsd: inventory.reduce((s, i) => s + i.estimatedUsd, 0),
    items: giftItems,
  };

  const onlineStatus =
    entityKind === 'Channel' && subscribersOrMembersCount !== undefined
      ? `${subscribersOrMembersCount.toLocaleString()} Subscribers`
      : entityKind === 'Group' && subscribersOrMembersCount !== undefined
        ? `${subscribersOrMembersCount.toLocaleString()} Members`
        : entityKind === 'Bot' && subscribersOrMembersCount !== undefined
          ? `${subscribersOrMembersCount.toLocaleString()} Monthly Users`
          : entityKind === 'Handle'
            ? fragmentStatus || 'Active Handle'
            : `Public ${entityKind}`;

  const { summaryNarrative, accountExplanation } = buildAccountNarrativeAndExplanation({
    platform: 'telegram',
    displayName: cleanTitle || `@${username}`,
    username,
    entityKind,
    verified,
    createdAt: ageInfo.iso,
    accountAgeYears: ageInfo.years,
    bans,
    forensics,
    rarity,
    privacy,
    subscribersOrMembersCount,
    friendsCount: subscribersOrMembersCount ?? friends.length,
    postsCount: posts.length,
    posts,
    countryOfOrigin,
    contacts,
    giftsProfile,
    groups,
    totalHours: 0,
  });

  const tgHashtags = extractHashtagsFromTexts(textCorpus, 10);
  const mediaSummaryParts = [
    parsedWebFeed.mediaCounters.photos ? `${parsedWebFeed.mediaCounters.photos} photos` : null,
    parsedWebFeed.mediaCounters.videos ? `${parsedWebFeed.mediaCounters.videos} videos` : null,
    parsedWebFeed.mediaCounters.links ? `${parsedWebFeed.mediaCounters.links} links` : null,
    parsedWebFeed.mediaCounters.files ? `${parsedWebFeed.mediaCounters.files} files` : null,
  ].filter(Boolean);

  const tgExtraDetails: PublicDetailEntry[] = [
    { label: 'Telegram Handle', value: `@${username}`, url: `https://t.me/${username}` },
    { label: 'Entity Classification', value: entityKind || 'User' },
    { label: 'Official Verification', value: verified ? 'Verified' : 'Standard' },
    {
      label: 'Audience / Reach',
      value:
        subscribersOrMembersCount !== undefined
          ? subscribersOrMembersCount.toLocaleString()
          : 'Not Exposed (Personal User)',
    },
    ...(mediaSummaryParts.length > 0
      ? [{ label: 'Channel Media Counters', value: mediaSummaryParts.join(' · ') }]
      : []),
    { label: 'Fragment TON Status', value: fragmentStatus || 'Off-Chain' },
    {
      label: 'Fragment Valuation',
      value: fragmentTonPrice
        ? `${fragmentTonPrice.toLocaleString()} TON (~$${Math.round(fragmentTonPrice * (tonSpotUsd || 5)).toLocaleString()})`
        : 'Not Priced / Unlisted',
    },
    { label: 'Fragment TON Wallet Owner', value: fragmentOwner || 'Not Exposed' },
    { label: 'Fragment Purchase Date', value: fragmentPurchasedAt ? ageInfo.iso : 'Not Public' },
    { label: 'Public Web Feed Posts', value: `${posts.length} indexed`, url: `https://t.me/s/${username}` },
    ...(tgHashtags.length > 0
      ? [{ label: 'Top Hashtags Indexed', value: tgHashtags.slice(0, 6).join(' ') }]
      : []),
    { label: 'Collectible Gifts & Contacts', value: `${giftItems.length} gifts · ${contacts.length} contacts · ${groups.length} communities` },
  ];

  return {
    id: `@${username}`,
    platform: 'telegram',
    dataSource: 'live',
    username,
    displayName: cleanTitle || `@${username}`,
    profileUrl: `https://t.me/${username}`,
    avatarUrl,
    bio: bioText,
    createdAt: ageInfo.iso,
    accountAgeYears: ageInfo.years,
    onlineStatus,
    levelOrBadgesCount: badges.length,
    badges,
    bans,
    totalHours: 0,
    recentHours2Wk: 0,
    games: [],
    favoritedGames: [],
    inventory,
    friendsCount: subscribersOrMembersCount ?? friends.length,
    postsCount: posts.length,
    groups,
    verified,
    entityKind,
    subscribersOrMembersCount,
    fragmentStatus,
    fragmentTonPrice,
    fragmentOwner,
    fragmentPurchasedAt: fragmentPurchasedAt ? ageInfo.iso : undefined,
    countryOfOrigin,
    contacts,
    giftsProfile,
    posts,
    extraDetails: tgExtraDetails,
    summaryNarrative,
    accountExplanation,
    friends,
    privacy,
    forensics,
    rarity,
    scannedAt: new Date().toISOString(),
  };
}

async function lookupDiscordLive(
  identifier: string,
  idType: 'discordId' | 'discordUsername',
): Promise<AccountDossier> {
  const cleanBans: BanStatus = {
    vacBanned: false,
    vacBanCount: 0,
    gameBanCount: 0,
    daysSinceLastBan: null,
    tradeBanned: false,
    communityBanned: false,
    robloxBanned: false,
  };

  if (idType === 'discordUsername') {
    const cleanInput = identifier.replace(/^@+/, '').trim();
    const legacyMatch = cleanInput.match(/^([^#]+)#(\d{4})$/);
    const checkUsername = (legacyMatch ? legacyMatch[1] : cleanInput).toLowerCase();

    const attemptRes = await fetch('https://discord.com/api/v9/unique-username/username-attempt-unauthed', {
      method: 'POST',
      headers: {
        ...FETCH_HEADERS,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username: checkUsername }),
      signal: AbortSignal.timeout(8500),
    });

    const attemptBody = (await attemptRes.json().catch(() => ({}))) as {
      taken?: boolean;
      message?: string;
      errors?: { username?: { _errors?: Array<{ code?: string; message?: string }> } };
    };

    let handleStatusNote = 'Confirmed claimed via Discord live handle registry.';
    if (!attemptRes.ok) {
      const apiErr = attemptBody?.errors?.username?._errors?.[0]?.message || attemptBody?.message;
      const errCode = attemptBody?.errors?.username?._errors?.[0]?.code;
      if (attemptRes.status === 429) {
        handleStatusNote = 'Discord rate-limited unauthenticated username checks momentarily; supply a Snowflake ID for instant profile telemetry.';
      } else if (errCode && /NOT_ALLOWED|RESERVED|CONTAINS/i.test(errCode)) {
        throw new Error(`Discord username "@${checkUsername}" is reserved or restricted by Discord (${apiErr || errCode}).`);
      } else {
        throw new Error(apiErr || `Discord rejected username "@${checkUsername}" (HTTP ${attemptRes.status}).`);
      }
    } else if (attemptBody.taken === false) {
      throw new Error(`Discord username "@${checkUsername}" is not registered (currently available to claim).`);
    }

    const badges: string[] = ['Registered Discord Handle'];
    if (legacyMatch) {
      badges.push(`Legacy Tag Queried (#${legacyMatch[2]})`);
    }
    if (checkUsername.endsWith('.')) {
      badges.push('Pomelo Period-Suffix Migration');
    }

    const privacy: PrivacyFlags = {
      profilePrivate: true,
      hoursPrivate: true,
      inventoryPrivate: true,
      friendsPrivate: true,
    };

    const forensics = evaluateCheaterRisk({
      platform: 'discord',
      accountAgeYears: 0,
      totalHours: 0,
      recentHours2Wk: 0,
      bans: cleanBans,
      privacy,
      friends: [],
      inventoryValueUsd: 0,
      gamesCount: 0,
      discordHandleOnly: true,
    });

    const rarity = evaluateAccountRarity({
      platform: 'discord',
      username: checkUsername,
      accountAgeYears: 0,
      createdAt: 'ID Required',
      inventory: [],
      badges,
      totalHours: 0,
    });

    const countryOfOrigin = inferCountryOfOrigin([]);
    const giftsProfile = {
      summary: 'Supply a Discord Snowflake ID to inspect Shop Avatar Decorations, Profile Nameplates, and Nitro/Server Boost cosmetics.',
      items: [],
    };
    const { summaryNarrative, accountExplanation } = buildAccountNarrativeAndExplanation({
      platform: 'discord',
      displayName: `@${checkUsername}`,
      username: checkUsername,
      entityKind: 'Handle',
      verified: false,
      createdAt: 'ID Required',
      accountAgeYears: 0,
      bans: cleanBans,
      forensics,
      rarity,
      privacy,
      friendsCount: 0,
      countryOfOrigin,
      contacts: [],
      giftsProfile,
      groups: [],
      totalHours: 0,
    });

    const dcHandleDetails: PublicDetailEntry[] = [
      { label: 'Discord Username', value: `@${checkUsername}` },
      { label: 'Registry Status', value: 'Claimed / Active' },
      { label: 'Snowflake User ID', value: 'Not Supplied (Paste 17–20 digit ID for full profile)' },
      { label: 'Public PFP / Banner / Age', value: 'Requires Snowflake ID' },
    ];

    return {
      id: `@${checkUsername}`,
      platform: 'discord',
      dataSource: 'live',
      username: checkUsername,
      displayName: `@${checkUsername}`,
      profileUrl: 'https://discord.com/app',
      avatarUrl: '',
      bio: `${handleStatusNote} Discord blocks username-to-UserID scraping for privacy—paste the 17–20 digit User ID (right-click user → Copy User ID with Developer Mode enabled) to fetch their real PFP, banner, gifts/decorations, and creation timestamp.`,
      createdAt: 'ID Required',
      accountAgeYears: 0,
      onlineStatus: 'Registered Handle · ID Required for PFP',
      levelOrBadgesCount: badges.length,
      badges,
      bans: cleanBans,
      totalHours: 0,
      recentHours2Wk: 0,
      games: [],
      favoritedGames: [],
      inventory: [],
      friendsCount: 0,
      entityKind: 'Handle',
      lookupResolutionNote: 'Username verified via Discord registry. Supply a Discord Snowflake ID for full profile telemetry & PFP.',
      countryOfOrigin,
      contacts: [],
      giftsProfile,
      posts: [],
      groups: [],
      extraDetails: dcHandleDetails,
      summaryNarrative,
      accountExplanation,
      friends: [],
      privacy,
      forensics,
      rarity,
      scannedAt: new Date().toISOString(),
    };
  }

  // Discord Snowflake ID lookup across japi.rest + discord-lookup-api.vercel.app + Lanyard
  interface JapiDiscordPayload {
    data?: {
      id: string;
      username: string;
      global_name?: string | null;
      avatar?: string | null;
      avatarURL?: string | null;
      defaultAvatarURL?: string | null;
      banner?: string | null;
      bannerURL?: string | null;
      accent_color?: number | null;
      banner_color?: string | null;
      createdAt?: string;
      public_flags_array?: string[];
      avatar_decoration_data?: { asset?: string; sku_id?: string } | null;
      collectibles?: { nameplate?: { asset?: string; label?: string; sku_id?: string; palette?: string } } | null;
      clan?: { tag?: string; identity_guild_id?: string; badge?: string } | null;
      primary_guild?: { tag?: string; identity_guild_id?: string } | null;
      bio?: string | null;
    };
  }

  interface VercelDiscordPayload {
    id: string;
    username: string;
    global_name?: string | null;
    avatar?: { id?: string; link?: string; is_animated?: boolean } | null;
    banner?: { id?: string; link?: string; color?: string | null } | null;
    accent_color?: number | null;
    badges?: string[];
    created_at?: string;
  }

  interface LanyardPayload {
    success?: boolean;
    data?: {
      discord_status?: string;
      kv?: Record<string, string>;
      activities?: Array<{ name?: string; state?: string; details?: string; type?: number }>;
      spotify?: { song?: string; artist?: string; album?: string } | null;
      active_on_discord_desktop?: boolean;
      active_on_discord_mobile?: boolean;
      active_on_discord_web?: boolean;
      discord_user?: {
        id?: string;
        username?: string;
        global_name?: string | null;
        avatar?: string | null;
        primary_guild?: { tag?: string; identity_guild_id?: string } | null;
      };
    };
  }

  const [japiRes, vercelRes, lanyardRes] = await Promise.all([
    fetchJson<JapiDiscordPayload>(`https://japi.rest/discord/v1/user/${identifier}`, { timeoutMs: 5500 }),
    fetchJson<VercelDiscordPayload>(`https://discord-lookup-api.vercel.app/v1/user/${identifier}`, { timeoutMs: 5500 }),
    fetchJson<LanyardPayload>(`https://api.lanyard.rest/v1/users/${identifier}`, { timeoutMs: 4000 }),
  ]);

  let userId = identifier;
  let username = identifier;
  let displayName = identifier;
  let rawAvatarUrl = '';
  let rawBannerUrl: string | undefined;
  let accentHex: string | undefined;
  let createdIso = decodeDiscordSnowflakeDate(identifier)?.iso ?? 'Unknown';
  let ageYears = decodeDiscordSnowflakeDate(identifier)?.years ?? 0;
  let badges: string[] = [];
  let clanTag: string | undefined;
  let clanGuildId: string | undefined;
  let bioText = '';
  const inventory: InventoryItem[] = [];
  const giftItems: GiftProfileItem[] = [];

  const defaultAvatarIndex = (() => {
    try {
      return Number((BigInt(identifier) >> 22n) % 6n);
    } catch {
      return 0;
    }
  })();
  const fallbackDefaultAvatar = `https://cdn.discordapp.com/embed/avatars/${defaultAvatarIndex}.png`;

  if (japiRes.ok && japiRes.data.data?.username) {
    const d = japiRes.data.data;
    userId = d.id || identifier;
    username = d.username;
    displayName = d.global_name || d.username;
    rawAvatarUrl =
      d.avatarURL ||
      (d.avatar
        ? `https://cdn.discordapp.com/avatars/${userId}/${d.avatar}.${d.avatar.startsWith('a_') ? 'gif' : 'png'}?size=512`
        : d.defaultAvatarURL || fallbackDefaultAvatar);
    rawBannerUrl =
      d.bannerURL ||
      (d.banner
        ? `https://cdn.discordapp.com/banners/${userId}/${d.banner}.${d.banner.startsWith('a_') ? 'gif' : 'png'}?size=1024`
        : undefined);
    accentHex =
      d.banner_color ||
      (typeof d.accent_color === 'number' ? `#${d.accent_color.toString(16).padStart(6, '0')}` : undefined);
    if (d.createdAt) {
      const parsedAge = yearsSince(d.createdAt);
      createdIso = parsedAge.iso;
      ageYears = parsedAge.years;
    }
    badges = (d.public_flags_array ?? []).map(formatDiscordFlag).filter(Boolean);
    clanTag = d.primary_guild?.tag || d.clan?.tag || undefined;
    clanGuildId = d.primary_guild?.identity_guild_id || d.clan?.identity_guild_id || undefined;
    if (clanTag) badges.push(`Server Tag [${clanTag}]`);
    bioText = d.bio?.trim() || '';

    if (d.avatar_decoration_data?.asset) {
      const decoIcon = toProxiedImageUrl(
        `https://cdn.discordapp.com/avatar-decoration-presets/${d.avatar_decoration_data.asset}.png`,
      );
      inventory.push({
        id: `dc_deco_${d.avatar_decoration_data.sku_id || d.avatar_decoration_data.asset}`,
        name: 'Discord Avatar Decoration',
        game: 'Discord Collectibles',
        category: 'Equipped · Avatar Decoration',
        rarity: 'Rare',
        estimatedUsd: 8,
        tradable: false,
        marketable: false,
        iconUrl: decoIcon,
      });
      giftItems.push({
        id: `dc_gift_deco_${d.avatar_decoration_data.sku_id || d.avatar_decoration_data.asset}`,
        name: 'Discord Shop Avatar Decoration',
        type: 'Profile Cosmetic / Gift',
        valueLabel: 'Equipped (~$8)',
        rarity: 'Rare',
        iconUrl: decoIcon,
      });
    }
    if (d.collectibles?.nameplate) {
      const np = d.collectibles.nameplate;
      inventory.push({
        id: `dc_np_${np.sku_id || 'nameplate'}`,
        name: np.label || 'Discord Profile Nameplate',
        game: 'Discord Collectibles',
        category: `Nameplate · ${np.palette || 'Shop'}`,
        rarity: 'Mythical',
        estimatedUsd: 10,
        tradable: false,
        marketable: false,
      });
      giftItems.push({
        id: `dc_gift_np_${np.sku_id || 'nameplate'}`,
        name: np.label || 'Discord Profile Nameplate',
        type: `Shop Nameplate (${np.palette || 'Collectible'})`,
        valueLabel: 'Equipped (~$10)',
        rarity: 'Mythical',
      });
    }
  } else if (vercelRes.ok && vercelRes.data.username) {
    const v = vercelRes.data;
    userId = v.id || identifier;
    username = v.username;
    displayName = v.global_name || v.username;
    rawAvatarUrl =
      v.avatar?.link ||
      (v.avatar?.id
        ? `https://cdn.discordapp.com/avatars/${userId}/${v.avatar.id}.${v.avatar.is_animated ? 'gif' : 'png'}?size=512`
        : fallbackDefaultAvatar);
    rawBannerUrl = v.banner?.link || undefined;
    accentHex =
      v.banner?.color ||
      (typeof v.accent_color === 'number' ? `#${v.accent_color.toString(16).padStart(6, '0')}` : undefined);
    if (v.created_at) {
      const parsedAge = yearsSince(v.created_at);
      createdIso = parsedAge.iso;
      ageYears = parsedAge.years;
    }
    badges = (v.badges ?? []).map(formatDiscordFlag).filter(Boolean);
  } else if (lanyardRes.ok && lanyardRes.data.success && lanyardRes.data.data?.discord_user?.username) {
    const lu = lanyardRes.data.data.discord_user;
    username = lu.username || identifier;
    displayName = lu.global_name || username;
    rawAvatarUrl = lu.avatar
      ? `https://cdn.discordapp.com/avatars/${userId}/${lu.avatar}.${lu.avatar.startsWith('a_') ? 'gif' : 'png'}?size=512`
      : fallbackDefaultAvatar;
    clanTag = lu.primary_guild?.tag || undefined;
    clanGuildId = lu.primary_guild?.identity_guild_id || undefined;
  } else {
    throw new Error(`Discord user ID "${identifier}" was not found or public lookup is unavailable.`);
  }

  const avatarUrl = toProxiedImageUrl(rawAvatarUrl || fallbackDefaultAvatar);
  const bannerUrl = rawBannerUrl ? toProxiedImageUrl(rawBannerUrl) : undefined;

  // Enrich live presence, activities/posts, and KV location from Lanyard if user opted in
  const ld = lanyardRes.ok && lanyardRes.data.success ? lanyardRes.data.data : undefined;
  const kvLocation = ld?.kv?.location || ld?.kv?.country || ld?.kv?.city;
  const posts: SocialPost[] = [];
  if (ld?.activities) {
    for (const act of ld.activities.slice(0, 5)) {
      const detail = [act.details, act.state].filter(Boolean).join(' · ');
      if (act.name || detail) {
        posts.push({
          id: `dc_act_${posts.length + 1}`,
          text: `${act.name || 'Status'}${detail ? `: ${detail}` : ''}`,
          sourceLabel: 'Live Discord Activity (Lanyard)',
        });
      }
    }
  }
  if (ld?.spotify?.song) {
    posts.push({
      id: 'dc_spotify',
      text: `Listening to "${ld.spotify.song}" by ${ld.spotify.artist || 'Artist'}`,
      sourceLabel: 'Spotify Rich Presence',
    });
  }

  const groups: GroupMembership[] = [];
  if (clanTag) {
    groups.push({
      id: clanGuildId || `clan_${clanTag}`,
      name: `Guild Tag [${clanTag}]`,
      role: 'Primary Clan / Guild',
      platformLabel: 'Discord',
    });
  }

  const kvTexts = ld?.kv ? Object.values(ld.kv).slice(0, 8) : [];
  const textCorpus = [bioText, ...kvTexts, ...posts.map((p) => p.text)];
  const countryOfOrigin = inferCountryOfOrigin(textCorpus, kvLocation);
  const contacts = extractContactsFromTexts(textCorpus, username);

  const hasNitroOrBoost = badges.some((b) => /nitro|boost/i.test(b));
  if (hasNitroOrBoost && giftItems.length === 0) {
    giftItems.push({
      id: `dc_gift_nitro_${userId}`,
      name: badges.filter((b) => /nitro|boost/i.test(b)).join(' · '),
      type: 'Discord Subscription / Boost Tier',
      valueLabel: 'Active Membership',
      rarity: 'Rare',
    });
  }

  const giftsProfile = {
    summary:
      giftItems.length > 0
        ? `${giftItems.length} Discord Shop Collectible / Cosmetic item(s) verified.`
        : 'No public Avatar Decoration or Nameplate collectibles currently equipped.',
    totalEstimatedUsd: inventory.reduce((s, i) => s + i.estimatedUsd, 0),
    items: giftItems,
  };

  const privacy: PrivacyFlags = {
    profilePrivate: false,
    hoursPrivate: true,
    inventoryPrivate: false,
    friendsPrivate: true,
  };

  const discordVerified = badges.some((b) => /staff|partner|verified/i.test(b));

  const forensics = evaluateCheaterRisk({
    platform: 'discord',
    accountAgeYears: ageYears,
    totalHours: 0,
    recentHours2Wk: 0,
    bans: cleanBans,
    privacy,
    friends: [],
    inventoryValueUsd: inventory.reduce((s, i) => s + i.estimatedUsd, 0),
    gamesCount: 0,
    verified: discordVerified,
  });

  const rarity = evaluateAccountRarity({
    platform: 'discord',
    username,
    accountAgeYears: ageYears,
    createdAt: createdIso,
    inventory,
    badges,
    totalHours: 0,
  });

  const statusSuffix = ld?.discord_status ? ` · ${ld.discord_status.toUpperCase()}` : '';
  const onlineStatus = clanTag
    ? `Clan Tag [${clanTag}] · Public ID${statusSuffix}`
    : `Public Discord ID${statusSuffix}`;

  const resolvedBio = bioText || 'No public Discord bio exposed.';

  const { summaryNarrative, accountExplanation } = buildAccountNarrativeAndExplanation({
    platform: 'discord',
    displayName,
    username,
    entityKind: 'User',
    verified: discordVerified,
    createdAt: createdIso,
    accountAgeYears: ageYears,
    bans: cleanBans,
    forensics,
    rarity,
    privacy,
    friendsCount: 0,
    postsCount: posts.length,
    posts,
    countryOfOrigin,
    contacts,
    giftsProfile,
    groups,
    totalHours: 0,
  });

  const activePlatforms: string[] = [];
  if (ld?.active_on_discord_desktop) activePlatforms.push('Desktop');
  if (ld?.active_on_discord_web) activePlatforms.push('Web');
  if (ld?.active_on_discord_mobile) activePlatforms.push('Mobile');

  const discordExtraDetails: PublicDetailEntry[] = [
    { label: 'Snowflake User ID', value: userId },
    { label: 'Username / Global Name', value: `@${username} · ${displayName}` },
    { label: 'Snowflake Creation Date', value: `${createdIso} (${ageYears.toFixed(1)} yrs)` },
    { label: 'Guild Clan Tag', value: clanTag ? `[${clanTag}]${clanGuildId ? ` (Guild ${clanGuildId})` : ''}` : 'None Equipped' },
    { label: 'Profile Banner & Accent', value: `${rawBannerUrl ? 'Custom Banner Exposed' : 'No Banner'} · ${accentHex || 'Default Accent'}` },
    { label: 'Public Badges Indexed', value: badges.length > 0 ? badges.join(', ') : 'None Public' },
    { label: 'Equipped Cosmetics / Gifts', value: giftItems.length > 0 ? giftItems.map((g) => g.name).join(', ') : 'None Public' },
    { label: 'Live Presence (Lanyard)', value: ld?.discord_status ? `${ld.discord_status.toUpperCase()}${activePlatforms.length ? ` (${activePlatforms.join(', ')})` : ''}` : 'Not Opted Into Lanyard' },
  ];

  return {
    id: userId,
    platform: 'discord',
    dataSource: 'live',
    username,
    displayName,
    profileUrl: `https://discord.com/users/${userId}`,
    avatarUrl,
    bio: resolvedBio,
    createdAt: createdIso,
    accountAgeYears: ageYears,
    onlineStatus,
    levelOrBadgesCount: badges.length,
    badges,
    bans: cleanBans,
    totalHours: 0,
    recentHours2Wk: 0,
    games: [],
    favoritedGames: [],
    inventory,
    friendsCount: 0,
    postsCount: posts.length,
    groups,
    verified: discordVerified,
    entityKind: 'User',
    bannerUrl,
    accentHex,
    discordClanTag: clanTag,
    countryOfOrigin,
    contacts,
    giftsProfile,
    posts,
    extraDetails: discordExtraDetails,
    summaryNarrative,
    accountExplanation,
    friends: [],
    privacy,
    forensics,
    rarity,
    scannedAt: new Date().toISOString(),
  };
}

async function fetchInstaStoriesViewerSocketUserInfo(username: string): Promise<ParsedInstagramHtml> {
  try {
    const connectRes = await fetch('https://insta-stories-viewer.com/connect/', {
      headers: {
        ...BROWSER_HEADERS,
        Referer: `https://insta-stories-viewer.com/${encodeURIComponent(username)}/`,
      },
      signal: AbortSignal.timeout(3200),
    });
    if (!connectRes.ok) return { found: false, verified: false, posts: [] };
    const connectJson = (await connectRes.json()) as { token?: string };
    const token = connectJson?.token;
    if (!token || typeof WebSocket === 'undefined') {
      return { found: false, verified: false, posts: [] };
    }

    return await new Promise<ParsedInstagramHtml>((resolve) => {
      let settled = false;
      const done = (result: ParsedInstagramHtml) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          ws.close();
        } catch {
          // Ignore close errors
        }
        resolve(result);
      };

      const ws = new WebSocket('wss://insta-stories-viewer.com/socket.io/?EIO=4&transport=websocket');
      const timer = setTimeout(() => done({ found: false, verified: false, posts: [] }), 3800);
      const trySend = (frame: string) => {
        try {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(frame);
          }
        } catch {
          done({ found: false, verified: false, posts: [] });
        }
      };

      ws.onmessage = (event) => {
        const msg = String(event.data ?? '');
        if (msg.startsWith('0')) {
          trySend('40');
        } else if (msg.startsWith('40')) {
          trySend(
            `42${JSON.stringify([
              'search',
              { username, date: Date.now(), token, serverType: 'user-info' },
            ])}`,
          );
        } else if (msg === '2') {
          trySend('3');
        } else if (msg.startsWith('42')) {
          try {
            const parsedArr = JSON.parse(msg.slice(2)) as [
              string,
              {
                data?: {
                  status?: string;
                  code?: number;
                  user?: {
                    id?: number | string;
                    full_name?: string;
                    biography?: string;
                    external_url?: string;
                    category_name?: string;
                    business_category_name?: string;
                    is_verified?: boolean;
                    is_private?: boolean;
                    edge_followed_by?: { count?: number };
                    edge_follow?: { count?: number };
                    edges_count?: number;
                  };
                };
              },
            ];
            const payload = parsedArr?.[1]?.data;
            const u = payload?.user;
            if (!u || payload?.code !== 200) {
              done({ found: false, verified: false, posts: [] });
              return;
            }
            done({
              found: true,
              numericId: u.id !== undefined && u.id !== null ? String(u.id) : undefined,
              displayName: u.full_name?.trim() || undefined,
              bio: u.biography?.trim() || undefined,
              externalUrl: u.external_url?.trim() || undefined,
              category: u.category_name?.trim() || u.business_category_name?.trim() || undefined,
              isPrivate: typeof u.is_private === 'boolean' ? u.is_private : undefined,
              verified: Boolean(u.is_verified),
              followersCount: u.edge_followed_by?.count,
              followingCount: u.edge_follow?.count,
              postsCount: u.edges_count,
              posts: [],
            });
          } catch {
            done({ found: false, verified: false, posts: [] });
          }
        }
      };

      ws.onerror = () => done({ found: false, verified: false, posts: [] });
      ws.onclose = () => done({ found: false, verified: false, posts: [] });
    });
  } catch {
    return { found: false, verified: false, posts: [] };
  }
}

async function lookupInstagramLive(usernameInput: string): Promise<AccountDossier> {
  const username = usernameInput.replace(/^@+/, '').trim().toLowerCase();
  const cacheKey = `ig_dossier_v2_${username}`;
  const cached = getCachedValue<AccountDossier>(cacheKey);
  if (cached) return { ...cached, scannedAt: new Date().toISOString() };

  const [storyNavRes, isvHtmlRes, dumporRes, greatfonRes, igOgRes, threadsRes] = await Promise.all([
    fetchText(`https://storynavigation.com/user/${encodeURIComponent(username)}`, 5500, BROWSER_HEADERS),
    fetchText(`https://insta-stories-viewer.com/${encodeURIComponent(username)}/`, 5500, BROWSER_HEADERS),
    fetchText(`https://dumpor.io/v/${encodeURIComponent(username)}`, 5500, BROWSER_HEADERS),
    fetchText(`https://greatfon.io/v/${encodeURIComponent(username)}`, 5500, BROWSER_HEADERS),
    fetchText(`https://www.instagram.com/${encodeURIComponent(username)}/`, 4500, {
      'User-Agent': 'facebookexternalhit/1.1',
      'Accept-Language': 'en-US,en;q=0.9',
    }),
    fetchText(`https://www.threads.net/@${encodeURIComponent(username)}`, 4500, {
      'User-Agent': 'facebookexternalhit/1.1',
      'Accept-Language': 'en-US,en;q=0.9',
    }),
  ]);

  const snParsed = storyNavRes.ok
    ? extractStoryNavigationProfileFromHtml(storyNavRes.text, username)
    : { found: false, verified: false, posts: [] as SocialPost[] };
  const isvParsed = isvHtmlRes.ok
    ? extractInstaStoriesViewerProfileFromHtml(isvHtmlRes.text, username)
    : { found: false, verified: false, posts: [] as SocialPost[] };
  const dumporParsed = dumporRes.ok
    ? extractInstagramProfileFromHtml(dumporRes.text, username)
    : { found: false, verified: false, posts: [] as SocialPost[] };
  const greatfonParsed = greatfonRes.ok
    ? extractInstagramProfileFromHtml(greatfonRes.text, username)
    : { found: false, verified: false, posts: [] as SocialPost[] };
  const igOgParsed = igOgRes.ok
    ? extractInstagramOpenGraphFromHtml(igOgRes.text, username)
    : { found: false, verified: false, posts: [] as SocialPost[] };
  const threadsParsed = threadsRes.ok
    ? extractInstagramOpenGraphFromHtml(threadsRes.text, username)
    : { found: false, verified: false, posts: [] as SocialPost[] };

  const anyHtmlFound =
    snParsed.found ||
    isvParsed.found ||
    dumporParsed.found ||
    greatfonParsed.found ||
    igOgParsed.found ||
    threadsParsed.found;
  const htmlHasVerified =
    snParsed.verified ||
    isvParsed.verified ||
    dumporParsed.verified ||
    greatfonParsed.verified ||
    igOgParsed.verified ||
    threadsParsed.verified;
  const htmlHasDisplayName = Boolean(
    snParsed.displayName ||
      (igOgParsed.displayName && igOgParsed.displayName !== `@${username}`) ||
      (dumporParsed.displayName && dumporParsed.displayName !== `@${username}`) ||
      (greatfonParsed.displayName && greatfonParsed.displayName !== `@${username}`) ||
      (threadsParsed.displayName && threadsParsed.displayName !== `@${username}`),
  );
  const htmlHasCategory = Boolean(snParsed.category || dumporParsed.category || greatfonParsed.category);

  // Use Socket.IO live query when HTML mirrors missed OR to enrich verification / external link / category
  const socketParsed =
    !anyHtmlFound || !htmlHasVerified || !htmlHasDisplayName || !htmlHasCategory
      ? await fetchInstaStoriesViewerSocketUserInfo(username)
      : { found: false, verified: false, posts: [] as SocialPost[] };

  if (!anyHtmlFound && !socketParsed.found) {
    throw new Error(
      `Instagram profile "@${username}" could not be resolved publicly (account may be private, unindexed across public mirrors, or non-existent).`,
    );
  }

  const rawAvatar =
    snParsed.avatarUrl ||
    igOgParsed.avatarUrl ||
    dumporParsed.avatarUrl ||
    greatfonParsed.avatarUrl ||
    isvParsed.avatarUrl ||
    threadsParsed.avatarUrl ||
    '';
  const avatarUrl = toProxiedImageUrl(rawAvatar);
  const numericId = snParsed.numericId || socketParsed.numericId;
  const verified = Boolean(
    snParsed.verified ||
      socketParsed.verified ||
      dumporParsed.verified ||
      greatfonParsed.verified ||
      isvParsed.verified ||
      igOgParsed.verified ||
      threadsParsed.verified,
  );
  const isPrivate = snParsed.isPrivate ?? socketParsed.isPrivate ?? false;
  const externalUrl = snParsed.externalUrl || socketParsed.externalUrl || undefined;
  const category = socketParsed.category || snParsed.category || undefined;
  const displayName =
    snParsed.displayName ||
    socketParsed.displayName ||
    (igOgParsed.displayName && igOgParsed.displayName !== `@${username}` ? igOgParsed.displayName : undefined) ||
    (dumporParsed.displayName && dumporParsed.displayName !== `@${username}`
      ? dumporParsed.displayName
      : undefined) ||
    (greatfonParsed.displayName && greatfonParsed.displayName !== `@${username}`
      ? greatfonParsed.displayName
      : undefined) ||
    (threadsParsed.displayName && threadsParsed.displayName !== `@${username}`
      ? threadsParsed.displayName
      : undefined) ||
    `@${username}`;
  const bio =
    snParsed.bio ||
    socketParsed.bio ||
    igOgParsed.bio ||
    dumporParsed.bio ||
    greatfonParsed.bio ||
    isvParsed.bio ||
    threadsParsed.bio ||
    (isPrivate
      ? 'Private Instagram account; profile bio is restricted or unset.'
      : 'No public Instagram bio written.');

  const followersCount =
    snParsed.followersCount ??
    socketParsed.followersCount ??
    igOgParsed.followersCount ??
    dumporParsed.followersCount ??
    greatfonParsed.followersCount ??
    isvParsed.followersCount;
  const followingCount =
    snParsed.followingCount ??
    socketParsed.followingCount ??
    igOgParsed.followingCount ??
    dumporParsed.followingCount ??
    greatfonParsed.followingCount ??
    isvParsed.followingCount;
  const postsCount =
    snParsed.postsCount ??
    socketParsed.postsCount ??
    igOgParsed.postsCount ??
    dumporParsed.postsCount ??
    greatfonParsed.postsCount ??
    isvParsed.postsCount;
  const engagementStats = snParsed.engagementStats;

  const rawPosts =
    snParsed.posts.length > 0
      ? snParsed.posts
      : dumporParsed.posts.length > 0
        ? dumporParsed.posts
        : greatfonParsed.posts;
  const posts: SocialPost[] = rawPosts.map((p) => ({
    ...p,
    mediaUrl: p.mediaUrl ? toProxiedImageUrl(p.mediaUrl) : undefined,
  }));

  const textCorpus = [bio, externalUrl || '', category || '', ...posts.map((p) => p.text)];
  const countryOfOrigin = inferCountryOfOrigin(textCorpus);
  const contacts = extractContactsFromTexts(textCorpus, username);
  const igHashtags = extractHashtagsFromTexts(textCorpus, 10);
  if (
    externalUrl &&
    !contacts.some((c) => c.url?.toLowerCase() === externalUrl.toLowerCase())
  ) {
    contacts.unshift({
      id: `ig_ext_${username}`,
      type: 'link',
      label: 'Bio External Link',
      value: externalUrl.replace(/^https?:\/\//i, ''),
      url: externalUrl,
    });
  }

  const groups: GroupMembership[] = contacts
    .filter((c) => c.type === 'handle')
    .slice(0, 10)
    .map((c) => {
      const h = c.value.replace(/^@/, '');
      return {
        id: `ig_assoc_${h.toLowerCase()}`,
        name: c.value,
        role: 'Bio / Tagged Association',
        url: `https://www.instagram.com/${h}/`,
        platformLabel: 'Instagram',
      };
    });

  const friends: FriendProfile[] = contacts
    .filter((c) => c.type === 'handle')
    .slice(0, 12)
    .map((c) => {
      const h = c.value.replace(/^@/, '');
      return {
        id: h,
        username: h,
        displayName: c.value,
        platform: 'instagram' as const,
        statusNote: 'Referenced in Bio / Captions',
        riskFlag: 'Clean' as const,
        hoursOrAgeNote: 'Instagram Handle',
      };
    });

  const badges: string[] = [];
  if (verified) badges.push('Instagram Verified Badge');
  if (category) badges.push(category);
  if (isPrivate) badges.push('Private Account');
  if (followersCount !== undefined && followersCount >= 1_000_000) {
    badges.push(`${(followersCount / 1_000_000).toFixed(1)}M+ Followers`);
  }
  if (postsCount !== undefined) {
    badges.push(`${postsCount.toLocaleString()} Posts`);
  }

  const bans: BanStatus = {
    vacBanned: false,
    vacBanCount: 0,
    gameBanCount: 0,
    daysSinceLastBan: null,
    tradeBanned: false,
    communityBanned: false,
    robloxBanned: false,
  };

  const privacy: PrivacyFlags = {
    profilePrivate: isPrivate,
    hoursPrivate: true,
    inventoryPrivate: false,
    friendsPrivate: true,
  };

  const forensics = evaluateCheaterRisk({
    platform: 'instagram',
    accountAgeYears: 0,
    totalHours: 0,
    recentHours2Wk: 0,
    bans,
    privacy,
    friends,
    inventoryValueUsd: 0,
    gamesCount: 0,
    verified,
  });

  const rarity = evaluateAccountRarity({
    platform: 'instagram',
    username,
    accountAgeYears: 0,
    createdAt: 'Not Public',
    inventory: [],
    badges,
    totalHours: 0,
    verified,
    subscribersOrMembersCount: followersCount,
  });

  const giftsProfile = {
    summary: verified
      ? 'Verified Instagram Creator profile; Reels Gifts & Creator Subscriptions are enabled inside mobile app view.'
      : 'Instagram Gifts & Creator Badges are only exposed inside authenticated mobile views.',
    items: verified
      ? [
          {
            id: `ig_verified_${username}`,
            name: 'Verified Creator Status',
            type: category || 'Instagram Authenticity Badge',
            valueLabel: followersCount ? `${followersCount.toLocaleString()} Reach` : 'Verified',
            rarity: 'Limited',
            url: `https://www.instagram.com/${username}/`,
          },
        ]
      : [],
  };

  const { summaryNarrative, accountExplanation } = buildAccountNarrativeAndExplanation({
    platform: 'instagram',
    displayName,
    username,
    entityKind: verified ? 'Creator' : 'User',
    verified,
    createdAt: 'Not Public',
    accountAgeYears: 0,
    bans,
    forensics,
    rarity,
    privacy,
    followersCount,
    friendsCount: followersCount ?? 0,
    postsCount: postsCount ?? posts.length,
    posts,
    countryOfOrigin,
    contacts,
    giftsProfile,
    groups,
    totalHours: 0,
  });

  const igSources = [
    snParsed.found ? 'StoryNavigation' : null,
    socketParsed.found || isvParsed.found ? 'ISV Socket' : null,
    igOgParsed.found ? 'Instagram OG' : null,
    threadsParsed.found ? 'Threads' : null,
    dumporParsed.found ? 'Dumpor' : null,
    greatfonParsed.found ? 'Greatfon' : null,
  ].filter(Boolean);

  const igExtraDetails: PublicDetailEntry[] = [
    { label: 'Instagram Handle', value: `@${username}`, url: `https://www.instagram.com/${username}/` },
    { label: 'Numeric Instagram ID', value: numericId || 'Not Exposed' },
    { label: 'Display / Full Name', value: displayName },
    {
      label: 'Privacy & Verification',
      value: `${isPrivate ? 'Private (OSINT Cross-Checked)' : 'Public Account'} · ${verified ? 'Verified' : 'Standard'}`,
    },
    { label: 'OSINT Cross-Check Sources', value: igSources.join(', ') || 'Public Web' },
    ...(category ? [{ label: 'Profile Category', value: category }] : []),
    ...(externalUrl ? [{ label: 'Bio External Link', value: externalUrl.replace(/^https?:\/\//i, ''), url: externalUrl }] : []),
    {
      label: 'Followers / Following / Posts',
      value: `${followersCount !== undefined ? followersCount.toLocaleString() : 'N/A'} / ${followingCount !== undefined ? followingCount.toLocaleString() : 'N/A'} / ${postsCount !== undefined ? postsCount.toLocaleString() : posts.length}`,
    },
    ...(threadsParsed.found
      ? [
          {
            label: 'Linked Threads Footprint',
            value: threadsParsed.followersCount !== undefined
              ? `${threadsParsed.followersCount.toLocaleString()} Threads followers`
              : 'Active Threads Profile',
            url: `https://www.threads.net/@${username}`,
          },
        ]
      : []),
    ...(igHashtags.length > 0
      ? [{ label: 'Top Hashtags Indexed', value: igHashtags.slice(0, 6).join(' ') }]
      : []),
    ...(engagementStats?.averageLikes !== undefined
      ? [
          {
            label: 'Avg Likes & Comments / Post',
            value: `${engagementStats.averageLikes.toLocaleString()} likes · ${(engagementStats.averageComments ?? 0).toLocaleString()} comments`,
          },
        ]
      : []),
    ...(engagementStats?.likeRatePct !== undefined
      ? [
          {
            label: 'Follower Engagement Rate',
            value: `${engagementStats.likeRatePct}% likes · ${engagementStats.commentRatePct ?? 0}% comments`,
          },
        ]
      : []),
    ...(engagementStats?.averageTimeBetweenPosts
      ? [{ label: 'Avg Posting Cadence', value: engagementStats.averageTimeBetweenPosts }]
      : []),
  ];

  const dossier: AccountDossier = {
    id: numericId || `@${username}`,
    platform: 'instagram',
    dataSource: 'live',
    username,
    displayName,
    profileUrl: `https://www.instagram.com/${username}/`,
    avatarUrl,
    bio,
    createdAt: 'Not Public',
    accountAgeYears: 0,
    onlineStatus:
      followersCount !== undefined
        ? `${followersCount.toLocaleString()} Followers`
        : isPrivate
          ? 'Private Instagram Account'
          : 'Public Instagram Profile',
    levelOrBadgesCount: badges.length,
    badges,
    bans,
    totalHours: 0,
    recentHours2Wk: 0,
    games: [],
    favoritedGames: [],
    inventory: [],
    friendsCount: followersCount ?? 0,
    followersCount,
    followingCount,
    postsCount: postsCount ?? posts.length,
    groups,
    verified,
    entityKind: verified ? 'Creator' : 'User',
    subscribersOrMembersCount: followersCount,
    countryOfOrigin,
    contacts,
    giftsProfile,
    posts,
    extraDetails: igExtraDetails,
    summaryNarrative,
    accountExplanation,
    friends,
    privacy,
    forensics,
    rarity,
    scannedAt: new Date().toISOString(),
  };

  setCachedValue(cacheKey, dossier);
  return dossier;
}

async function lookupFacebookLive(identifierInput: string): Promise<AccountDossier> {
  const slug = identifierInput.replace(/^@+/, '').trim();
  const cacheKey = `fb_dossier_${slug.toLowerCase()}`;
  const cached = getCachedValue<AccountDossier>(cacheKey);
  if (cached) return { ...cached, scannedAt: new Date().toISOString() };

  const targetUrl = /^\d{1,22}$/.test(slug)
    ? `https://www.facebook.com/profile.php?id=${encodeURIComponent(slug)}&locale=en_US`
    : `https://www.facebook.com/${encodeURIComponent(slug)}/?locale=en_US`;
  const cleanFbUrl = targetUrl.replace('?locale=en_US', '').replace('&locale=en_US', '');

  const [res, ogRes, pluginRes] = await Promise.all([
    fetchText(targetUrl, 7000, BROWSER_HEADERS),
    fetchText(cleanFbUrl, 4500, {
      'User-Agent': 'facebookexternalhit/1.1',
      'Accept-Language': 'en-US,en;q=0.9',
    }),
    fetchText(
      `https://www.facebook.com/plugins/page.php?href=${encodeURIComponent(cleanFbUrl)}&tabs=timeline&width=500&height=600`,
      4500,
      BROWSER_HEADERS,
    ),
  ]);

  const emptyFb: ParsedFacebookHtml = {
    verified: false,
    posts: [],
    groups: [],
  };
  const isInvalidFbTitle = (name?: string) =>
    !name || /^(log into facebook|error|facebook|aanmelden|content not found)/i.test(name.trim());

  const wwwParsed = res.ok ? extractFacebookProfileFromHtml(res.text, slug) : emptyFb;
  const ogParsed = ogRes.ok ? extractFacebookProfileFromHtml(ogRes.text, slug) : emptyFb;
  const pluginParsed = pluginRes.ok ? extractFacebookProfileFromHtml(pluginRes.text, slug) : emptyFb;

  const hasWww = !isInvalidFbTitle(wwwParsed.displayName);
  const hasOg = !isInvalidFbTitle(ogParsed.displayName);

  if (!hasWww && !hasOg) {
    throw new Error(
      `Facebook profile "${slug}" was not found or requires authentication (${res.ok ? 'login-walled' : res.error}).`,
    );
  }

  const parsed = {
    numericId: wwwParsed.numericId || ogParsed.numericId || (/^\d{1,22}$/.test(slug) ? slug : undefined),
    canonicalSlug: wwwParsed.canonicalSlug || ogParsed.canonicalSlug || slug,
    displayName: hasWww ? wwwParsed.displayName! : ogParsed.displayName!,
    avatarUrl: wwwParsed.avatarUrl || ogParsed.avatarUrl,
    bannerUrl: wwwParsed.bannerUrl || ogParsed.bannerUrl,
    bio: wwwParsed.bio || ogParsed.bio,
    category: wwwParsed.category || ogParsed.category,
    verified: Boolean(wwwParsed.verified || ogParsed.verified),
    followersCount: wwwParsed.followersCount ?? ogParsed.followersCount ?? pluginParsed.followersCount,
    followingCount: wwwParsed.followingCount ?? ogParsed.followingCount,
    talkingAboutCount: wwwParsed.talkingAboutCount ?? ogParsed.talkingAboutCount,
    livesIn: wwwParsed.livesIn || ogParsed.livesIn,
    fromLocation: wwwParsed.fromLocation || ogParsed.fromLocation,
    worksAt: wwwParsed.worksAt || ogParsed.worksAt,
    extraContactHints: [...(wwwParsed.extraContactHints ?? []), ...(ogParsed.extraContactHints ?? [])],
    posts: wwwParsed.posts.length > 0 ? wwwParsed.posts : ogParsed.posts,
    groups: wwwParsed.groups.length > 0 ? wwwParsed.groups : ogParsed.groups,
  };

  const resolvedSlug = parsed.canonicalSlug || slug;
  const resolvedProfileUrl = /^\d{1,22}$/.test(resolvedSlug)
    ? `https://www.facebook.com/profile.php?id=${encodeURIComponent(resolvedSlug)}`
    : `https://www.facebook.com/${encodeURIComponent(resolvedSlug)}`;

  const avatarUrl = toProxiedImageUrl(parsed.avatarUrl);
  const bannerUrl = parsed.bannerUrl ? toProxiedImageUrl(parsed.bannerUrl) : undefined;
  const bio = parsed.bio || 'No public Facebook bio/intro available.';
  const textCorpus = [
    bio,
    parsed.worksAt || '',
    ...(parsed.extraContactHints ?? []),
    ...parsed.posts.map((p) => p.text),
  ];

  const countryOfOrigin = inferCountryOfOrigin(textCorpus, parsed.livesIn, parsed.fromLocation);
  const contacts = extractContactsFromTexts(textCorpus, resolvedSlug);
  const fbHashtags = extractHashtagsFromTexts(textCorpus, 10);

  const groups: GroupMembership[] = [...parsed.groups];
  for (const c of contacts) {
    if (c.type === 'handle') {
      const h = c.value.replace(/^@/, '');
      groups.push({
        id: `fb_grp_${h.toLowerCase()}`,
        name: c.value,
        role: 'Mentioned Community / Page',
        platformLabel: 'Facebook',
      });
    }
  }

  const friends: FriendProfile[] = contacts
    .filter((c) => c.type === 'handle')
    .slice(0, 12)
    .map((c) => {
      const h = c.value.replace(/^@/, '');
      return {
        id: h,
        username: h,
        displayName: c.value,
        platform: 'facebook' as const,
        statusNote: 'Referenced in Bio / Posts',
        riskFlag: 'Clean' as const,
        hoursOrAgeNote: 'Public Mention',
      };
    });

  const badges: string[] = [];
  if (parsed.verified) badges.push('Facebook Verified Badge');
  if (parsed.category) badges.push(parsed.category);
  if (parsed.worksAt) badges.push(`Works at ${parsed.worksAt}`);
  if (parsed.talkingAboutCount && parsed.talkingAboutCount >= 1000) {
    badges.push(`${parsed.talkingAboutCount.toLocaleString()} Talking About`);
  }

  const bans: BanStatus = {
    vacBanned: false,
    vacBanCount: 0,
    gameBanCount: 0,
    daysSinceLastBan: null,
    tradeBanned: false,
    communityBanned: false,
    robloxBanned: false,
  };

  const privacy: PrivacyFlags = {
    profilePrivate: !hasWww && hasOg,
    hoursPrivate: true,
    inventoryPrivate: false,
    friendsPrivate: true,
  };

  const forensics = evaluateCheaterRisk({
    platform: 'facebook',
    accountAgeYears: 0,
    totalHours: 0,
    recentHours2Wk: 0,
    bans,
    privacy,
    friends,
    inventoryValueUsd: 0,
    gamesCount: 0,
    verified: parsed.verified,
  });

  const rarity = evaluateAccountRarity({
    platform: 'facebook',
    username: resolvedSlug,
    accountAgeYears: 0,
    createdAt: 'Not Public',
    inventory: [],
    badges,
    totalHours: 0,
    verified: parsed.verified,
    subscribersOrMembersCount: parsed.followersCount,
  });

  const giftsProfile = {
    summary: parsed.verified
      ? 'Facebook Stars & Fan Subscriptions eligibility detected on verified public entity.'
      : 'Facebook Stars & Supporter Badges are visible only when creator monetization is active on live streams/reels.',
    items: parsed.verified
      ? [
          {
            id: `fb_stars_${resolvedSlug}`,
            name: 'Verified Facebook Entity',
            type: parsed.category || 'Public Figure / Page',
            valueLabel: parsed.followersCount ? `${parsed.followersCount.toLocaleString()} Followers` : 'Verified',
            rarity: 'Limited',
            url: resolvedProfileUrl,
          },
        ]
      : [],
  };

  const entityKind = parsed.category ? 'Page' : 'User';
  const { summaryNarrative, accountExplanation } = buildAccountNarrativeAndExplanation({
    platform: 'facebook',
    displayName: parsed.displayName,
    username: resolvedSlug,
    entityKind,
    verified: parsed.verified,
    createdAt: 'Not Public',
    accountAgeYears: 0,
    bans,
    forensics,
    rarity,
    privacy,
    followersCount: parsed.followersCount,
    friendsCount: parsed.followersCount ?? 0,
    postsCount: parsed.posts.length,
    posts: parsed.posts,
    countryOfOrigin,
    contacts,
    giftsProfile,
    groups,
    totalHours: 0,
  });

  const fbSources = [
    hasWww ? 'Localized Profile HTML' : null,
    hasOg ? 'OpenGraph Crawler' : null,
    pluginRes.ok ? 'Page Plugin' : null,
  ].filter(Boolean);

  const fbExtraDetails: PublicDetailEntry[] = [
    { label: 'Facebook Identifier', value: resolvedSlug, url: resolvedProfileUrl },
    { label: 'Numeric Facebook ID', value: parsed.numericId || 'Not Exposed' },
    { label: 'Display Name', value: parsed.displayName },
    { label: 'Entity Classification', value: `${entityKind}${parsed.category ? ` · ${parsed.category}` : ''}` },
    { label: 'Verification & Sources', value: `${parsed.verified ? 'Verified' : 'Standard'} (${fbSources.join(', ')})` },
    { label: 'Current City (Lives In)', value: parsed.livesIn || 'Not Public' },
    { label: 'Hometown / Origin', value: parsed.fromLocation || 'Not Public' },
    { label: 'Primary Workplace', value: parsed.worksAt || 'Not Public' },
    {
      label: 'Followers / Following',
      value: `${parsed.followersCount !== undefined ? parsed.followersCount.toLocaleString() : 'N/A'} / ${parsed.followingCount !== undefined ? parsed.followingCount.toLocaleString() : 'N/A'}`,
    },
    ...(parsed.talkingAboutCount !== undefined
      ? [{ label: 'Weekly Active Engagement', value: `${parsed.talkingAboutCount.toLocaleString()} talking about this` }]
      : []),
    ...(fbHashtags.length > 0
      ? [{ label: 'Top Hashtags Indexed', value: fbHashtags.slice(0, 6).join(' ') }]
      : []),
    { label: 'Cover Banner & Posts', value: `${parsed.bannerUrl ? 'Banner Exposed' : 'No Banner'} · ${parsed.posts.length} posts · ${groups.length} affiliations` },
  ];

  const dossier: AccountDossier = {
    id: parsed.numericId || resolvedSlug,
    platform: 'facebook',
    dataSource: 'live',
    username: resolvedSlug,
    displayName: parsed.displayName,
    profileUrl: resolvedProfileUrl,
    avatarUrl,
    bannerUrl,
    bio,
    createdAt: 'Not Public',
    accountAgeYears: 0,
    onlineStatus:
      parsed.followersCount !== undefined
        ? `${parsed.followersCount.toLocaleString()} Followers`
        : parsed.category || 'Public Facebook Profile',
    levelOrBadgesCount: badges.length,
    badges,
    bans,
    totalHours: 0,
    recentHours2Wk: 0,
    games: [],
    favoritedGames: [],
    inventory: [],
    friendsCount: parsed.followersCount ?? 0,
    followersCount: parsed.followersCount,
    followingCount: parsed.followingCount,
    postsCount: parsed.posts.length,
    groups,
    verified: parsed.verified,
    entityKind,
    subscribersOrMembersCount: parsed.followersCount,
    countryOfOrigin,
    contacts,
    giftsProfile,
    posts: parsed.posts,
    extraDetails: fbExtraDetails,
    summaryNarrative,
    accountExplanation,
    friends,
    privacy,
    forensics,
    rarity,
    scannedAt: new Date().toISOString(),
  };

  setCachedValue(cacheKey, dossier);
  return dossier;
}

export async function performLiveLookup(
  rawQuery: string,
  preferredPlatform: Platform | 'auto' = 'auto',
  opts?: LookupRuntimeOptions,
): Promise<AccountDossier> {
  const parsed = parseLookupInput(rawQuery, preferredPlatform);
  if (!parsed.ok) {
    throw new Error(parsed.error);
  }

  if (parsed.data.platform === 'roblox') {
    return lookupRobloxLive(
      parsed.data.identifier,
      parsed.data.idType === 'robloxId' ? 'robloxId' : 'username',
    );
  }

  if (parsed.data.platform === 'telegram') {
    return lookupTelegramLive(parsed.data.identifier);
  }

  if (parsed.data.platform === 'discord') {
    return lookupDiscordLive(
      parsed.data.identifier,
      parsed.data.idType === 'discordId' ? 'discordId' : 'discordUsername',
    );
  }

  if (parsed.data.platform === 'instagram') {
    return lookupInstagramLive(parsed.data.identifier);
  }

  if (parsed.data.platform === 'facebook') {
    return lookupFacebookLive(parsed.data.identifier);
  }

  return lookupSteamLive(
    parsed.data.identifier,
    parsed.data.idType === 'steamid64' ? 'steamid64' : 'vanity',
    opts,
  );
}
