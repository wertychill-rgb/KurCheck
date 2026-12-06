import type {
  AccountDossier,
  BanStatus,
  ContactEntry,
  CountryOriginInfo,
  ForensicAssessment,
  ForensicSignal,
  FriendProfile,
  GamePlaytime,
  GiftProfileItem,
  GroupMembership,
  InventoryItem,
  Platform,
  PrivacyFlags,
  RarityAssessment,
  RarityTier,
  RiskLevel,
  SocialPost,
  SteamCurrentGame,
} from '../types/account';

export function isSocialPlatform(platform: Platform): boolean {
  return (
    platform === 'telegram' ||
    platform === 'discord' ||
    platform === 'instagram' ||
    platform === 'facebook'
  );
}

export function getRiskMetricLabel(platform: Platform): 'Scam Rate' | 'Cheater Risk' {
  return isSocialPlatform(platform) ? 'Scam Rate' : 'Cheater Risk';
}

export interface ParsedLookupQuery {
  platform: Platform;
  identifier: string;
  idType:
    | 'steamid64'
    | 'vanity'
    | 'robloxId'
    | 'username'
    | 'telegramUsername'
    | 'discordId'
    | 'discordUsername'
    | 'instagramUsername'
    | 'facebookUsername';
}

export function decodeDiscordSnowflakeDate(id: string): { iso: string; years: number } | null {
  if (!/^\d{17,20}$/.test(id)) return null;
  try {
    const discordEpoch = 1420070400000n;
    const ms = Number((BigInt(id) >> 22n) + discordEpoch);
    if (!Number.isFinite(ms) || ms < 1420070400000) return null;
    const date = new Date(ms);
    if (Number.isNaN(date.getTime())) return null;
    const diffYears = Math.max(0, (Date.now() - date.getTime()) / (1000 * 60 * 60 * 24 * 365.25));
    return {
      iso: date.toISOString().slice(0, 10),
      years: Math.round(diffYears * 10) / 10,
    };
  } catch {
    return null;
  }
}

export function parseSteamLegacyTo64(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  const steam2 = trimmed.match(/^STEAM_[0-5]:([01]):(\d{1,12})$/i);
  if (steam2) {
    try {
      const y = BigInt(steam2[1]);
      const z = BigInt(steam2[2]);
      return (z * 2n + y + 76561197960265728n).toString();
    } catch {
      return null;
    }
  }
  const steam3 = trimmed.match(/^\[?U:1:(\d{1,12})\]?$/i);
  if (steam3) {
    try {
      return (BigInt(steam3[1]) + 76561197960265728n).toString();
    } catch {
      return null;
    }
  }
  return null;
}

export function formatSteamLegacyIds(steamId64: string): {
  accountId32: string;
  steam2Id: string;
  steam3Id: string;
  hexId: string;
} | null {
  if (!/^\d{17}$/.test(steamId64)) return null;
  try {
    const id64 = BigInt(steamId64);
    const id32 = id64 - 76561197960265728n;
    if (id32 <= 0n) return null;
    const y = id32 % 2n;
    const z = (id32 - y) / 2n;
    return {
      accountId32: id32.toString(),
      steam2Id: `STEAM_0:${y.toString()}:${z.toString()}`,
      steam3Id: `[U:1:${id32.toString()}]`,
      hexId: id64.toString(16),
    };
  } catch {
    return null;
  }
}

export function parseLookupInput(
  rawInput: string,
  preferredPlatform: Platform | 'auto' = 'auto',
): { ok: true; data: ParsedLookupQuery } | { ok: false; error: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Enter a Steam, Roblox, Telegram, Discord, Instagram, or Facebook username, ID, or profile URL.',
    };
  }

  // 0. SteamID2 (STEAM_0:0:11101) or SteamID3 ([U:1:22202])
  const legacySteam64 = parseSteamLegacyTo64(trimmed);
  if (legacySteam64) {
    return {
      ok: true,
      data: {
        platform: 'steam',
        identifier: legacySteam64,
        idType: 'steamid64',
      },
    };
  }

  // 1. Steam profile URL: /profiles/7656... or /id/vanity
  const steamProfileMatch = trimmed.match(/steamcommunity\.com\/profiles\/(\d{17})/i);
  if (steamProfileMatch) {
    return {
      ok: true,
      data: {
        platform: 'steam',
        identifier: steamProfileMatch[1],
        idType: 'steamid64',
      },
    };
  }

  const steamVanityMatch = trimmed.match(/steamcommunity\.com\/id\/([a-zA-Z0-9_-]+)/i);
  if (steamVanityMatch) {
    return {
      ok: true,
      data: {
        platform: 'steam',
        identifier: steamVanityMatch[1],
        idType: 'vanity',
      },
    };
  }

  // 2. Roblox profile URL: roblox.com/users/123456/profile
  const robloxUrlMatch = trimmed.match(/roblox\.com\/users\/(\d+)/i);
  if (robloxUrlMatch) {
    return {
      ok: true,
      data: {
        platform: 'roblox',
        identifier: robloxUrlMatch[1],
        idType: 'robloxId',
      },
    };
  }

  // 3. Telegram URL: t.me/<username>, t.me/s/<username>, telegram.me/<username>, telegram.dog/<username>
  const telegramUrlMatch = trimmed.match(
    /(?:t\.me|telegram\.me|telegram\.dog)\/(?:s\/)?([a-zA-Z0-9_]{3,32})/i,
  );
  if (telegramUrlMatch) {
    return {
      ok: true,
      data: {
        platform: 'telegram',
        identifier: telegramUrlMatch[1],
        idType: 'telegramUsername',
      },
    };
  }

  // 4. Discord profile URL: discord.com/users/<id> or discordapp.com/users/<id>
  const discordUrlMatch = trimmed.match(/discord(?:app)?\.com\/users\/(\d{17,20})/i);
  if (discordUrlMatch) {
    return {
      ok: true,
      data: {
        platform: 'discord',
        identifier: discordUrlMatch[1],
        idType: 'discordId',
      },
    };
  }

  // 4b. Instagram URL: instagram.com/<username> or instagr.am/<username> (strips ?igsh=... & subpaths)
  const instagramUrlMatch = trimmed.match(
    /(?:instagram\.com|instagr\.am)\/(?!p\/|reel\/|reels\/|stories\/|explore\/|accounts\/)([a-zA-Z0-9._]{1,30})/i,
  );
  if (instagramUrlMatch) {
    return {
      ok: true,
      data: {
        platform: 'instagram',
        identifier: instagramUrlMatch[1].replace(/[/?#].*$/, '').toLowerCase(),
        idType: 'instagramUsername',
      },
    };
  }

  // 4c. Facebook profile URL: facebook.com/profile.php?id=<num> or facebook.com/<slug>
  const fbProfileIdMatch = trimmed.match(/facebook\.com\/profile\.php\?[^#\s]*id=(\d{1,22})/i);
  if (fbProfileIdMatch) {
    return {
      ok: true,
      data: {
        platform: 'facebook',
        identifier: fbProfileIdMatch[1],
        idType: 'facebookUsername',
      },
    };
  }
  const fbPeopleIdMatch = trimmed.match(/facebook\.com\/people\/[^/]+\/(\d{1,22})/i);
  if (fbPeopleIdMatch) {
    return {
      ok: true,
      data: {
        platform: 'facebook',
        identifier: fbPeopleIdMatch[1],
        idType: 'facebookUsername',
      },
    };
  }
  const fbUrlMatch = trimmed.match(
    /(?:www\.|m\.|mbasic\.)?(?:facebook\.com|fb\.com)\/(?!watch|groups|events|marketplace|share|reel|plugins|profile\.php)([a-zA-Z0-9._-]{2,64})/i,
  );
  if (fbUrlMatch) {
    return {
      ok: true,
      data: {
        platform: 'facebook',
        identifier: fbUrlMatch[1].replace(/[/?#].*$/, ''),
        idType: 'facebookUsername',
      },
    };
  }

  // 5. Discord Snowflake ID (17-20 digits when Discord selected, or non-7656 17-20 digits on Auto)
  if (/^\d{17,20}$/.test(trimmed)) {
    if (preferredPlatform === 'discord' || !trimmed.startsWith('7656')) {
      return {
        ok: true,
        data: {
          platform: 'discord',
          identifier: trimmed,
          idType: 'discordId',
        },
      };
    }
    return {
      ok: true,
      data: {
        platform: 'steam',
        identifier: trimmed,
        idType: 'steamid64',
      },
    };
  }

  // 6. Numeric Roblox ID (1 to 12 digits)
  if (/^\d{1,12}$/.test(trimmed)) {
    const resolvedPlatform: Platform =
      preferredPlatform === 'steam'
        ? 'steam'
        : preferredPlatform === 'facebook'
          ? 'facebook'
          : 'roblox';
    return {
      ok: true,
      data: {
        platform: resolvedPlatform,
        identifier: trimmed,
        idType:
          resolvedPlatform === 'roblox'
            ? 'robloxId'
            : resolvedPlatform === 'facebook'
              ? 'facebookUsername'
              : 'vanity',
      },
    };
  }

  // Normalize leading @ for username lookups
  const cleanedHandle = trimmed.replace(/^@+/, '');

  // 7. Legacy Discord discriminator tag (name#1234)
  const legacyDiscordMatch = cleanedHandle.match(/^([^#@\s]{2,32})#(\d{4})$/);
  if (legacyDiscordMatch && (preferredPlatform === 'discord' || preferredPlatform === 'auto')) {
    return {
      ok: true,
      data: {
        platform: 'discord',
        identifier: cleanedHandle,
        idType: 'discordUsername',
      },
    };
  }

  if (preferredPlatform === 'telegram') {
    if (!/^[a-zA-Z0-9_]{3,32}$/.test(cleanedHandle)) {
      return {
        ok: false,
        error: 'Telegram usernames must be 3–32 characters using letters, numbers, or underscores.',
      };
    }
    return {
      ok: true,
      data: {
        platform: 'telegram',
        identifier: cleanedHandle,
        idType: 'telegramUsername',
      },
    };
  }

  if (preferredPlatform === 'discord') {
    if (!/^[a-zA-Z0-9._]{2,32}$/.test(cleanedHandle)) {
      return {
        ok: false,
        error: 'Discord usernames must be 2–32 characters (letters, numbers, periods, or underscores) or a 17–20 digit User ID.',
      };
    }
    return {
      ok: true,
      data: {
        platform: 'discord',
        identifier: cleanedHandle.toLowerCase(),
        idType: 'discordUsername',
      },
    };
  }

  if (preferredPlatform === 'instagram') {
    if (!/^[a-zA-Z0-9._]{1,30}$/.test(cleanedHandle)) {
      return {
        ok: false,
        error: 'Instagram usernames must be 1–30 characters using letters, numbers, periods, or underscores.',
      };
    }
    return {
      ok: true,
      data: {
        platform: 'instagram',
        identifier: cleanedHandle.toLowerCase(),
        idType: 'instagramUsername',
      },
    };
  }

  if (preferredPlatform === 'facebook') {
    if (!/^[a-zA-Z0-9._-]{2,64}$/.test(cleanedHandle)) {
      return {
        ok: false,
        error: 'Facebook handles must be 2–64 characters or a full facebook.com profile URL.',
      };
    }
    return {
      ok: true,
      data: {
        platform: 'facebook',
        identifier: cleanedHandle,
        idType: 'facebookUsername',
      },
    };
  }

  // 8. Plain username / vanity string
  if (!/^[a-zA-Z0-9._-]{2,64}$/.test(cleanedHandle)) {
    return {
      ok: false,
      error: 'Handle contains unsupported characters or is too short (min 2 characters).',
    };
  }

  const platform: Platform = preferredPlatform === 'roblox' ? 'roblox' : 'steam';
  return {
    ok: true,
    data: {
      platform,
      identifier: cleanedHandle,
      idType: platform === 'steam' ? 'vanity' : 'username',
    },
  };
}

export interface RiskInput {
  platform: Platform;
  accountAgeYears: number;
  totalHours: number;
  recentHours2Wk: number;
  bans: BanStatus;
  privacy: PrivacyFlags;
  friends: FriendProfile[];
  inventoryValueUsd: number;
  gamesCount: number;
  isLimitedAccount?: boolean;
  verified?: boolean;
  fragmentTonPrice?: number;
  discordHandleOnly?: boolean;
}

export function evaluateCheaterRisk(input: RiskInput): ForensicAssessment {
  const signals: ForensicSignal[] = [];
  let score = 0;

  if (input.bans.vacBanned || input.bans.vacBanCount > 0) {
    const count = Math.max(1, input.bans.vacBanCount || 1);
    const recentBoost =
      input.bans.daysSinceLastBan !== null && input.bans.daysSinceLastBan <= 365 ? 10 : 0;
    const vacWeight = 58 + Math.min(20, (count - 1) * 8) + recentBoost;
    score += vacWeight;
    signals.push({
      id: 'vac-ban',
      label: `${count} VAC Ban(s) Recorded`,
      detail:
        input.bans.daysSinceLastBan !== null
          ? `Last anti-cheat enforcement recorded ${input.bans.daysSinceLastBan} days ago.`
          : 'Active Valve Anti-Cheat enforcement on record.',
      severity: 'critical',
      weight: vacWeight,
    });
  }

  if (input.bans.gameBanCount > 0) {
    const gbWeight = 56 + Math.min(20, (input.bans.gameBanCount - 1) * 8);
    score += gbWeight;
    signals.push({
      id: 'game-ban',
      label: `${input.bans.gameBanCount} Game Ban(s) on File`,
      detail: 'Developer or Overwatch/EAC anti-cheat game ban detected on public records.',
      severity: 'critical',
      weight: gbWeight,
    });
  }

  if (input.bans.communityBanned) {
    const commWeight = 40;
    score += commWeight;
    signals.push({
      id: 'community-ban',
      label: 'Steam Community Ban Active',
      detail: 'Account carries an active Steam Community restriction or moderation ban.',
      severity: 'critical',
      weight: commWeight,
    });
  }

  if (input.bans.tradeBanned || input.bans.robloxBanned) {
    const modWeight = input.bans.robloxBanned ? 58 : 32;
    score += modWeight;
    signals.push({
      id: 'platform-moderation',
      label: input.platform === 'roblox' ? 'Roblox Account Moderation Flag' : 'Trade / Economy Ban Active',
      detail: 'Account carries platform-level restriction or economy enforcement.',
      severity: 'critical',
      weight: modWeight,
    });
  }

  // Fresh account + high recent velocity (Steam / Roblox only)
  if (
    (input.platform === 'steam' || input.platform === 'roblox') &&
    input.accountAgeYears < 1.2 &&
    (input.recentHours2Wk >= 70 || (input.totalHours > 0 && input.totalHours < 140 && input.gamesCount <= 3))
  ) {
    score += 22;
    signals.push({
      id: 'fresh-alt-velocity',
      label: 'Low-Age Alt / Smurf Profile Pattern',
      detail: `Account is ${input.accountAgeYears.toFixed(1)} yrs old with ${input.gamesCount} visible games and ${input.recentHours2Wk}h recent activity.`,
      severity: 'caution',
      weight: 22,
    });
  } else if (
    !input.discordHandleOnly &&
    input.accountAgeYears >= 5 &&
    !input.bans.vacBanned &&
    input.bans.gameBanCount === 0
  ) {
    signals.push({
      id: 'established-tenure',
      label: `Established ${input.accountAgeYears.toFixed(1)}-Year Tenure`,
      detail: isSocialPlatform(input.platform)
        ? 'Established multi-year social account tenure with zero scam or impersonation flags.'
        : 'Long-standing account history with zero recorded anti-cheat bans.',
      severity: 'positive',
      weight: 0,
    });
  }

  // Telegram / Discord / Instagram / Facebook positive authenticity signals
  if (input.verified) {
    signals.push({
      id: 'platform-verified',
      label:
        input.platform === 'telegram'
          ? 'Official Telegram Verification'
          : input.platform === 'instagram'
            ? 'Verified Instagram Account'
            : input.platform === 'facebook'
              ? 'Verified Facebook Profile / Page'
              : 'Verified Platform Identity',
      detail: 'Carries an official verification mark on public profile telemetry.',
      severity: 'positive',
      weight: 0,
    });
  }

  if (input.platform === 'telegram' && input.fragmentTonPrice && input.fragmentTonPrice > 0) {
    signals.push({
      id: 'fragment-onchain-handle',
      label: `On-Chain Fragment Handle (${input.fragmentTonPrice.toLocaleString()} TON)`,
      detail: 'Username is minted on TON via Fragment with verifiable purchase provenance.',
      severity: 'positive',
      weight: 0,
    });
  }

  if (input.platform === 'discord' && input.discordHandleOnly) {
    signals.push({
      id: 'discord-username-registry-verified',
      label: 'Live Discord Handle Registration Confirmed',
      detail: 'Verified as an active claimed handle via Discord public username registry. Supply a Discord Snowflake ID to unlock avatar, badges, and exact account age.',
      severity: 'positive',
      weight: 0,
    });
  }

  // Playtime boost / hour idling check (336 hours in 2 weeks max)
  if (input.platform === 'steam' && input.recentHours2Wk >= 165) {
    score += 16;
    signals.push({
      id: 'hour-boost-spike',
      label: `Elevated 2-Week Playtime (${input.recentHours2Wk}h)`,
      detail: 'Exceeds typical active play cadence; may indicate background hour idling.',
      severity: 'caution',
      weight: 16,
    });
  }

  // Privacy mismatch: hidden hours/games while holding high-value skins (Steam only; Roblox does not expose hours)
  if (input.platform === 'steam' && input.privacy.hoursPrivate && input.inventoryValueUsd >= 350) {
    score += 18;
    signals.push({
      id: 'private-hours-high-inv',
      label: 'Hidden Playtime with High-Tier Inventory',
      detail: 'Game hours are private while holding $350+ in visible items.',
      severity: 'caution',
      weight: 18,
    });
  } else if (input.platform === 'steam' && input.privacy.profilePrivate) {
    score += 25;
    signals.push({
      id: 'restricted-visibility',
      label: 'Fully Private Steam Profile',
      detail: 'Profile visibility is private, concealing game hours, library, and inventory telemetry.',
      severity: 'caution',
      weight: 25,
    });
  } else if (
    (input.platform === 'steam' && input.privacy.hoursPrivate && input.privacy.inventoryPrivate) ||
    (input.platform === 'roblox' &&
      (input.privacy.profilePrivate ||
        (input.privacy.inventoryPrivate && input.privacy.friendsPrivate)))
  ) {
    score += 12;
    signals.push({
      id: 'restricted-visibility',
      label: 'Restricted Telemetry Visibility',
      detail: 'Profile, inventory, or network details are set to private by account owner.',
      severity: 'caution',
      weight: 12,
    });
  }

  // Friends network risk ratio
  const flaggedFriends = input.friends.filter((f) => f.riskFlag === 'Banned');
  if (input.friends.length >= 3 && flaggedFriends.length > 0) {
    const ratio = flaggedFriends.length / input.friends.length;
    if (ratio >= 0.25) {
      const friendWeight = 18;
      score += friendWeight;
      signals.push({
        id: 'flagged-friend-cluster',
        label: `Elevated Banned Friends Ratio (${flaggedFriends.length}/${input.friends.length})`,
        detail: `${Math.round(ratio * 100)}% of sampled friends carry ban or risk flags.`,
        severity: 'caution',
        weight: friendWeight,
      });
    }
  } else if (input.friends.length >= 4 && flaggedFriends.length === 0) {
    signals.push({
      id: 'clean-network',
      label: 'Clean Sampled Friend Network',
      detail: `0 banned connections across ${input.friends.length} inspected friends.`,
      severity: 'positive',
      weight: 0,
    });
  }

  if (input.isLimitedAccount) {
    score += 12;
    signals.push({
      id: 'limited-steam',
      label: 'Limited Steam Account ($5 Spend Threshold Unmet)',
      detail: 'Common trait of newly provisioned burner or alt accounts.',
      severity: 'caution',
      weight: 12,
    });
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
  let level: RiskLevel = 'Clean';
  if (clampedScore >= 55) {
    level = 'High Risk';
  } else if (clampedScore >= 25) {
    level = 'Watchlist';
  }

  const summary =
    level === 'High Risk'
      ? 'Multiple high-severity enforcement or alt-account indicators detected.'
      : level === 'Watchlist'
        ? 'Anomalous playtime, visibility, or network traits warrant manual review.'
        : input.platform === 'telegram' ||
            input.platform === 'discord' ||
            input.platform === 'instagram' ||
            input.platform === 'facebook'
          ? 'Public standing, verification signals, and profile authenticity show no risk flags.'
          : 'No enforcement flags or high-risk behavioral anomalies detected.';

  return {
    score: clampedScore,
    level,
    summary,
    signals,
  };
}

export interface RarityInput {
  platform: Platform;
  username?: string;
  numericId?: number;
  accountAgeYears: number;
  createdAt: string;
  inventory: InventoryItem[];
  badges: string[];
  totalHours: number;
  verified?: boolean;
  fragmentTonPrice?: number;
  subscribersOrMembersCount?: number;
}

export function evaluateAccountRarity(input: RarityInput): RarityAssessment {
  const estimatedTotalUsd = Math.round(
    input.inventory.reduce((acc, item) => acc + (item.estimatedUsd || 0), 0),
  );
  const estimatedRobuxRap = Math.round(
    input.inventory.reduce((acc, item) => acc + (item.robuxRap || 0), 0),
  );
  const rareItemCount = input.inventory.filter((item) =>
    ['Covert', 'Contraband', 'Limited', 'Limited U', 'Mythical'].includes(item.rarity),
  ).length;

  const ogMilestones: string[] = [];
  const createdYear = Number(input.createdAt.slice(0, 4)) || 2026;
  const cleanHandle = (input.username ?? '').replace(/^@/, '');

  if (input.platform === 'discord' && createdYear <= 2017 && input.createdAt !== 'ID Required') {
    ogMilestones.push(
      `Early Discord Era Account (Est. ${createdYear}${input.accountAgeYears >= 10 ? ` · ${Math.floor(input.accountAgeYears)}+ yrs` : ''})`,
    );
  } else if (input.accountAgeYears >= 15) {
    ogMilestones.push(`15+ Year Legacy Account (Est. ${createdYear})`);
  } else if (input.accountAgeYears >= 10) {
    ogMilestones.push(`10+ Year Veteran Tenure (Est. ${createdYear})`);
  }

  if (input.platform === 'roblox' && input.numericId && input.numericId > 0) {
    if (input.numericId < 1_000_000) {
      ogMilestones.push(`Sub-1M Legacy Roblox User ID (#${input.numericId.toLocaleString()})`);
    } else if (input.numericId < 10_000_000) {
      ogMilestones.push(`Early 8-Digit Roblox User ID (#${input.numericId.toLocaleString()})`);
    }
  }

  if ((input.platform === 'telegram' || input.platform === 'discord' || input.platform === 'instagram' || input.platform === 'facebook') && cleanHandle) {
    const alphaOnly = /^[a-zA-Z]+$/.test(cleanHandle);
    if (cleanHandle.length <= 4) {
      ogMilestones.push(`Ultra-Short ${cleanHandle.length}-Char Handle (@${cleanHandle})`);
    } else if (cleanHandle.length <= 5 && alphaOnly) {
      ogMilestones.push(`5-Letter Clean Dictionary Handle (@${cleanHandle})`);
    }
  }

  if (input.platform === 'telegram' || input.platform === 'instagram' || input.platform === 'facebook') {
    if (input.verified) {
      ogMilestones.push(`Officially Verified ${input.platform === 'telegram' ? 'Telegram' : input.platform === 'instagram' ? 'Instagram' : 'Facebook'} Entity`);
    }
    if (input.fragmentTonPrice && input.fragmentTonPrice > 0) {
      ogMilestones.push(`Fragment TON Collectible (${input.fragmentTonPrice.toLocaleString()} TON)`);
    }
    if (input.subscribersOrMembersCount && input.subscribersOrMembersCount >= 100_000) {
      ogMilestones.push(`${input.subscribersOrMembersCount.toLocaleString()}+ Public Audience Reach`);
    }
  }

  if (input.platform === 'steam' && input.totalHours >= 4000) {
    ogMilestones.push(`${Math.round(input.totalHours).toLocaleString()}+ Cumulative Hours Logged`);
  }

  if (rareItemCount > 0) {
    ogMilestones.push(`${rareItemCount} High-Tier / Limited Collectible(s)`);
  }

  for (const badge of input.badges.slice(0, 2)) {
    if (!ogMilestones.includes(badge)) {
      ogMilestones.push(badge);
    }
  }

  const hasRareDiscordBadge =
    input.platform === 'discord' &&
    input.badges.some((b) =>
      ['Early Supporter', 'Discord Staff', 'Partnered Server Owner', 'Early Verified Bot Developer', 'Bug Hunter', 'HypeSquad Events'].some((rare) =>
        b.toLowerCase().includes(rare.toLowerCase()),
      ),
    );

  let tier: RarityTier = 'Standard';
  if (
    estimatedTotalUsd >= 2500 ||
    estimatedRobuxRap >= 250_000 ||
    (input.accountAgeYears >= 14 && rareItemCount >= 2) ||
    (input.platform === 'roblox' && input.numericId !== undefined && input.numericId < 500_000) ||
    (input.fragmentTonPrice !== undefined && input.fragmentTonPrice >= 1000) ||
    ((input.platform === 'telegram' || input.platform === 'discord' || input.platform === 'instagram' || input.platform === 'facebook') && cleanHandle.length > 0 && cleanHandle.length <= 4) ||
    ((input.platform === 'instagram' || input.platform === 'facebook') && Boolean(input.verified) && (input.subscribersOrMembersCount ?? 0) >= 1_000_000) ||
    hasRareDiscordBadge
  ) {
    tier = 'Ultra-Rare OG';
  } else if (
    estimatedTotalUsd >= 500 ||
    estimatedRobuxRap >= 35_000 ||
    input.accountAgeYears >= 10 ||
    rareItemCount >= 3 ||
    (input.fragmentTonPrice !== undefined && input.fragmentTonPrice >= 50) ||
    Boolean(input.verified) ||
    ((input.platform === 'telegram' || input.platform === 'discord' || input.platform === 'instagram' || input.platform === 'facebook') && cleanHandle.length === 5 && /^[a-zA-Z]+$/.test(cleanHandle)) ||
    (input.platform === 'discord' && createdYear <= 2016 && input.createdAt !== 'ID Required')
  ) {
    tier = 'Collector';
  } else if (
    estimatedTotalUsd >= 75 ||
    estimatedRobuxRap >= 3_000 ||
    input.accountAgeYears >= 5 ||
    rareItemCount >= 1 ||
    (input.fragmentTonPrice !== undefined && input.fragmentTonPrice > 0) ||
    (input.platform === 'discord' && input.badges.length > 0) ||
    ((input.platform === 'instagram' || input.platform === 'facebook') && (input.subscribersOrMembersCount ?? 0) >= 10_000)
  ) {
    tier = 'Notable';
  }

  const summary =
    tier === 'Ultra-Rare OG'
      ? 'Exceptional legacy tenure, scarce identifier, or high-tier collector asset.'
      : tier === 'Collector'
        ? 'Strong veteran standing paired with notable handles, badges, or collectible assets.'
        : tier === 'Notable'
          ? 'Moderately aged or distinct profile with select rare items, badges, or clean handle traits.'
          : 'Standard consumer account profile with common public footprint.';

  return {
    tier,
    estimatedTotalUsd,
    estimatedRobuxRap,
    rareItemCount,
    ogMilestones,
    summary,
  };
}

export function filterAndSortInventory(
  items: InventoryItem[],
  search: string,
  category: string,
  sortBy: 'value-desc' | 'value-asc' | 'rarity' | 'name',
): InventoryItem[] {
  const q = search.trim().toLowerCase();
  const rarityRank: Record<string, number> = {
    Contraband: 7,
    'Limited U': 6,
    Limited: 5,
    Covert: 4,
    Mythical: 3,
    Rare: 2,
    Uncommon: 1,
    Common: 0,
  };

  return items
    .filter((item) => {
      if (category !== 'All' && item.game !== category && item.category !== category) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.game.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.rarity.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (sortBy === 'value-desc') {
        return b.estimatedUsd - a.estimatedUsd || (b.robuxRap ?? 0) - (a.robuxRap ?? 0);
      }
      if (sortBy === 'value-asc') {
        return a.estimatedUsd - b.estimatedUsd || (a.robuxRap ?? 0) - (b.robuxRap ?? 0);
      }
      if (sortBy === 'rarity') {
        return (rarityRank[b.rarity] ?? 0) - (rarityRank[a.rarity] ?? 0) || b.estimatedUsd - a.estimatedUsd;
      }
      return a.name.localeCompare(b.name);
    });
}

export function filterAndSortGames(
  games: GamePlaytime[],
  search: string,
  sortBy: 'hours-desc' | 'recent-desc' | 'name',
): GamePlaytime[] {
  const q = search.trim().toLowerCase();
  return games
    .filter((g) => !q || g.name.toLowerCase().includes(q))
    .sort((a, b) => {
      if (sortBy === 'hours-desc') return b.hoursTotal - a.hoursTotal;
      if (sortBy === 'recent-desc') return b.hoursRecent2Wk - a.hoursRecent2Wk || b.hoursTotal - a.hoursTotal;
      return a.name.localeCompare(b.name);
    });
}

export interface SteamPlayingInput {
  onlineState?: string;
  stateMessage?: string;
  inGameInfo?: {
    gameName?: string;
    gameLink?: string;
    gameIcon?: string;
    gameLogo?: string;
    gameLogoSmall?: string;
  };
  miniProfileInGame?: {
    name?: string;
    rich_presence?: string;
    logo?: string;
    is_non_steam?: boolean;
  } | null;
  games?: GamePlaytime[];
}

function cleanSteamTextLines(raw?: string): string[] {
  if (!raw) return [];
  const withBreaks = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
  return withBreaks
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

export function parseSteamPlayingStatus(input: SteamPlayingInput): {
  onlineStatus: string;
  currentGame?: SteamCurrentGame;
} {
  const onlineStateRaw = (input.onlineState || '').trim();
  const onlineStateLower = onlineStateRaw.toLowerCase();
  const stateLines = cleanSteamTextLines(input.stateMessage);
  const mp = input.miniProfileInGame;
  const info = input.inGameInfo;

  const isPlaying =
    onlineStateLower === 'in-game' ||
    Boolean(mp?.name?.trim()) ||
    Boolean(info?.gameName?.trim()) ||
    (stateLines[0]?.toLowerCase() === 'in-game' && stateLines.length >= 2);

  if (!isPlaying) {
    const fallbackStatus =
      stateLines.join(' · ') ||
      (onlineStateLower === 'online'
        ? 'Online'
        : onlineStateLower === 'offline'
          ? 'Offline'
          : onlineStateRaw || 'Offline');
    return {
      onlineStatus: fallbackStatus,
      currentGame: undefined,
    };
  }

  const lineGameName =
    stateLines[0]?.toLowerCase() === 'in-game'
      ? stateLines.slice(1).join(' · ').trim()
      : stateLines.join(' · ').trim();

  const gameName =
    mp?.name?.trim() ||
    info?.gameName?.trim() ||
    (lineGameName && lineGameName.toLowerCase() !== 'in-game' ? lineGameName : '') ||
    'Active Steam Game';

  const matchedGame = (input.games ?? []).find(
    (g) => g.name.toLowerCase() === gameName.toLowerCase(),
  );

  const logoAppId = mp?.logo?.match(/\/apps\/(\d+)\//)?.[1];
  const linkAppId = info?.gameLink?.match(/\/app\/(\d+)/)?.[1];
  const tableAppId = matchedGame && /^\d+$/.test(matchedGame.id) ? matchedGame.id : undefined;
  const appId = logoAppId || linkAppId || tableAppId;

  const isNonSteam = Boolean(mp?.is_non_steam);
  const storeUrl = appId && !isNonSteam ? `https://store.steampowered.com/app/${appId}` : undefined;
  const logoUrl =
    mp?.logo?.trim() ||
    info?.gameLogo?.trim() ||
    info?.gameIcon?.trim() ||
    matchedGame?.iconUrl ||
    (appId && !isNonSteam
      ? `https://shared.fastly.steamstatic.com/steam/apps/${appId}/capsule_231x87.jpg`
      : undefined);

  const richPresence = mp?.rich_presence?.trim() || undefined;

  return {
    onlineStatus: `In-Game · ${gameName}`,
    currentGame: {
      name: gameName,
      appId,
      richPresence,
      logoUrl,
      storeUrl,
      isNonSteam,
    },
  };
}

export interface ParsedSteamBanSnippet {
  vacBanCount: number;
  gameBanCount: number;
  daysSinceLastBan: number | null;
  tradeBanned: boolean;
  communityBanned: boolean;
}

export function parseSteamHtmlBans(html: string): ParsedSteamBanSnippet {
  if (!html) {
    return {
      vacBanCount: 0,
      gameBanCount: 0,
      daysSinceLastBan: null,
      tradeBanned: false,
      communityBanned: false,
    };
  }

  const banIdx = html.indexOf('profile_ban_status');
  const snippet = banIdx >= 0 ? html.slice(banIdx, banIdx + 1200) : '';
  const text = snippet.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

  let vacBanCount = 0;
  const vacNumMatch = text.match(/(\d+)\s+VAC\s+bans?\s+on\s+record/i);
  if (vacNumMatch) {
    vacBanCount = Number(vacNumMatch[1]) || 1;
  } else if (/Multiple\s+VAC\s+bans\s+on\s+record/i.test(text)) {
    vacBanCount = 2;
  } else if (/VAC\s+ban/i.test(text)) {
    vacBanCount = 1;
  }

  let gameBanCount = 0;
  const gbNumMatch = text.match(/(\d+)\s+game\s+bans?\s+on\s+record/i);
  if (gbNumMatch) {
    gameBanCount = Number(gbNumMatch[1]) || 1;
  } else if (/Multiple\s+game\s+bans\s+on\s+record/i.test(text)) {
    gameBanCount = 2;
  } else if (/game\s+ban/i.test(text)) {
    gameBanCount = 1;
  }

  const daysMatch = text.match(/(\d+)\s+day\(s\)\s+since\s+last\s+ban/i);
  const daysSinceLastBan = daysMatch ? Number(daysMatch[1]) : null;
  const tradeBanned = /currently\s+trade\s+banned/i.test(text) || /trade\s+ban/i.test(text);
  const communityBanned = /currently\s+community\s+banned/i.test(text) || /community\s+ban/i.test(text);

  return {
    vacBanCount,
    gameBanCount,
    daysSinceLastBan,
    tradeBanned,
    communityBanned,
  };
}

export function parseSteamIdProBans(html: string): ParsedSteamBanSnippet {
  const empty: ParsedSteamBanSnippet = {
    vacBanCount: 0,
    gameBanCount: 0,
    daysSinceLastBan: null,
    tradeBanned: false,
    communityBanned: false,
  };
  if (!html) return empty;

  const extractCell = (label: string): string => {
    const re = new RegExp(
      `<td[^>]*>\\s*${label}\\s*<\\/td>\\s*<td[^>]*>([\\s\\S]*?)<\\/td>`,
      'i',
    );
    const m = html.match(re);
    return m ? m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '';
  };

  const gbCell = extractCell('Game Bans');
  const vacCell = extractCell('VAC Bans');
  const commCell = extractCell('Community Ban');
  const tradeCell = extractCell('Trade Ban');

  let gameBanCount = 0;
  if (gbCell && !/in good standing/i.test(gbCell)) {
    const n = gbCell.match(/(\d+)/);
    gameBanCount = n ? Number(n[1]) || 1 : /banned/i.test(gbCell) ? 1 : 0;
  }

  let vacBanCount = 0;
  let daysSinceLastBan: number | null = null;
  if (vacCell && !/in good standing/i.test(vacCell)) {
    const n = vacCell.match(/(\d+)\s*Ban/i) ?? vacCell.match(/^(\d+)/);
    vacBanCount = n ? Number(n[1]) || 1 : /banned/i.test(vacCell) ? 1 : 0;
    const d = vacCell.match(/\((\d+)\s*days?\s*ago\)/i);
    if (d) daysSinceLastBan = Number(d[1]);
  }

  const communityBanned = Boolean(commCell && !/in good standing/i.test(commCell) && /banned/i.test(commCell));
  const tradeBanned = Boolean(tradeCell && !/in good standing/i.test(tradeCell) && /banned|probation/i.test(tradeCell));

  return {
    vacBanCount,
    gameBanCount,
    daysSinceLastBan,
    tradeBanned,
    communityBanned,
  };
}

const KNOWN_STEAM_APP_NAME_TO_ID: Array<[RegExp, string]> = [
  [/counter-strike\s*2|cs:?go/i, '730'],
  [/^rust$/i, '252490'],
  [/team\s*fortress\s*2/i, '440'],
  [/dota\s*2/i, '570'],
  [/pubg|playerunknown/i, '578080'],
  [/unturned/i, '304930'],
  [/killing\s*floor\s*2/i, '232090'],
  [/payday\s*2/i, '218620'],
];

export function extractSteamAppIdFromUrlOrName(gameLink?: string, gameName?: string): string | undefined {
  if (gameLink) {
    const m = gameLink.match(/\/app\/(\d+)/i);
    if (m) return m[1];
  }
  if (gameName) {
    const clean = gameName.trim();
    for (const [re, id] of KNOWN_STEAM_APP_NAME_TO_ID) {
      if (re.test(clean)) return id;
    }
  }
  return undefined;
}

export function extractSteamProfileHtmlGames(html: string): GamePlaytime[] {
  if (!html) return [];
  const games: GamePlaytime[] = [];
  const seen = new Set<string>();
  const blocks = html.split('<div class="recent_game">').slice(1, 12);

  for (const block of blocks) {
    const appMatch = block.match(/steamcommunity\.com\/app\/(\d+)/i) || block.match(/store\.steampowered\.com\/app\/(\d+)/i);
    const nameMatch = block.match(/class="game_name"[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i);
    const name = nameMatch ? decodeHtmlEntities(nameMatch[1].replace(/<[^>]+>/g, '').trim()) : '';
    if (!name) continue;
    const id = appMatch?.[1] || extractSteamAppIdFromUrlOrName(undefined, name) || `html_${games.length}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const detailsMatch = block.match(/class="game_info_details"[^>]*>([\s\S]*?)<\/div>/i);
    const detailsText = detailsMatch
      ? detailsMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      : '';
    const hrsMatch = detailsText.match(/([\d,.]+)\s*hrs?\s*on\s*record/i);
    const hoursTotal = hrsMatch ? Number(hrsMatch[1].replace(/,/g, '')) || 0 : 0;
    const capMatch = block.match(/class="game_capsule"[^>]*src="([^"]+)"/i);

    games.push({
      id,
      name,
      hoursTotal,
      hoursRecent2Wk: 0,
      iconUrl: capMatch ? decodeHtmlEntities(capMatch[1]) : undefined,
    });
  }

  return games;
}

export interface SteamShowcaseClassRef {
  appId: number;
  classId: string;
  instanceId: string;
}

export function extractSteamShowcaseEconomyClasses(html: string, maxItems = 12): SteamShowcaseClassRef[] {
  if (!html) return [];
  const results: SteamShowcaseClassRef[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/data-economy-item="classinfo\/(\d+)\/(\d+)\/(\d+)"/gi)) {
    const appId = Number(m[1]);
    const classId = m[2];
    const instanceId = m[3];
    if (!Number.isFinite(appId) || appId <= 0) continue;
    const key = `${appId}_${classId}_${instanceId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({ appId, classId, instanceId });
    if (results.length >= maxItems) break;
  }
  return results;
}

export interface SteamHoverItemPayload {
  appid?: string | number;
  classid?: string;
  instanceid?: string;
  name?: string;
  market_hash_name?: string;
  type?: string;
  icon_url?: string;
  tradable?: number;
  marketable?: number;
  tags?: Array<{
    category?: string;
    localized_tag_name?: string;
    internal_name?: string;
    name?: string;
  }>;
}

export function parseSteamItemHoverBuildJson(hoverHtml: string): SteamHoverItemPayload | null {
  if (!hoverHtml) return null;
  const idx = hoverHtml.indexOf('BuildHover(');
  if (idx < 0) return null;
  const braceStart = hoverHtml.indexOf('{', idx);
  if (braceStart < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  let braceEnd = -1;

  for (let i = braceStart; i < hoverHtml.length; i++) {
    const ch = hoverHtml[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        braceEnd = i;
        break;
      }
    }
  }

  if (braceEnd < 0) return null;
  try {
    const parsed = JSON.parse(hoverHtml.slice(braceStart, braceEnd + 1)) as SteamHoverItemPayload;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function shouldFlagInventoryRateLimited(opts: {
  itemCount: number;
  inventoryPrivate: boolean;
  hadRateLimit: boolean;
}): boolean {
  return opts.itemCount === 0 && !opts.inventoryPrivate && opts.hadRateLimit;
}

export interface ThreatRadarPoint {
  factor: string;
  risk: number;
  fullMark: number;
  detail: string;
}

export function computeThreatRadarData(dossier: AccountDossier): ThreatRadarPoint[] {
  const { bans, privacy, accountAgeYears, createdAt, friends, forensics, recentHours2Wk, games, platform } = dossier;

  const vacCount = Math.max(bans.vacBanCount, bans.vacBanned ? 1 : 0);
  const vacRisk =
    vacCount > 0
      ? Math.min(
          100,
          75 +
            Math.min(20, (vacCount - 1) * 6) +
            (bans.daysSinceLastBan !== null && bans.daysSinceLastBan <= 365 ? 10 : 0),
        )
      : 0;

  const gameBanRisk =
    bans.gameBanCount > 0 ? Math.min(100, 75 + Math.min(25, (bans.gameBanCount - 1) * 6)) : 0;

  const commTradeRisk = Math.min(
    100,
    (bans.communityBanned ? 65 : 0) +
      (bans.tradeBanned ? 60 : 0) +
      (bans.robloxBanned ? 85 : 0) +
      (forensics.signals.some((s) => s.id === 'limited-steam') ? 30 : 0),
  );

  let ageRisk = 5;
  if (createdAt === 'Unknown' || createdAt === 'ID Required' || createdAt === 'Not Public') {
    ageRisk = 45;
  } else if (accountAgeYears < 0.5) {
    ageRisk = 95;
  } else if (accountAgeYears < 1.5) {
    ageRisk = 70;
  } else if (accountAgeYears < 3) {
    ageRisk = 40;
  } else if (accountAgeYears < 6) {
    ageRisk = 20;
  }

  let privacyRisk = 0;
  if (platform === 'steam') {
    privacyRisk = Math.min(
      100,
      (privacy.profilePrivate ? 45 : 0) +
        (privacy.hoursPrivate ? 30 : 0) +
        (privacy.inventoryPrivate ? 25 : 0),
    );
  } else if (platform === 'roblox') {
    privacyRisk = Math.min(
      100,
      (privacy.profilePrivate ? 50 : 0) +
        (privacy.inventoryPrivate ? 30 : 0) +
        (privacy.friendsPrivate ? 20 : 0),
    );
  } else if (platform === 'telegram' || platform === 'instagram' || platform === 'facebook') {
    privacyRisk = privacy.profilePrivate ? 55 : 5;
  } else {
    privacyRisk = dossier.entityKind === 'Handle' ? 40 : 10;
  }

  const flaggedFriends = friends.filter((f) => f.riskFlag === 'Banned').length;
  const friendClusterRisk =
    friends.length >= 3 && flaggedFriends > 0
      ? Math.min(100, Math.round((flaggedFriends / friends.length) * 120))
      : 0;
  const velocityRisk =
    (platform === 'steam' && recentHours2Wk >= 165 ? 55 : 0) +
    (forensics.signals.some((s) => s.id === 'fresh-alt-velocity') ? 65 : 0) +
    (platform === 'steam' && !privacy.hoursPrivate && games.length > 0 && games.length <= 2 && dossier.totalHours < 50 ? 25 : 0);
  const behaviorRisk = Math.min(100, Math.max(friendClusterRisk, velocityRisk));

  if (isSocialPlatform(platform)) {
    const impersonationRisk = dossier.verified
      ? 5
      : dossier.entityKind === 'Handle'
        ? 45
        : dossier.followersCount !== undefined && dossier.followersCount >= 10000
          ? 15
          : 30;
    const verificationRisk = dossier.verified
      ? 0
      : dossier.fragmentTonPrice && dossier.fragmentTonPrice > 0
        ? 15
        : dossier.badges.length > 0
          ? 30
          : 55;
    const footprintCount =
      (dossier.posts?.length ?? 0) +
      (dossier.groups?.length ?? 0) +
      (dossier.contacts?.length ?? 0) +
      (dossier.giftsProfile?.items.length ?? 0);
    const footprintRisk =
      footprintCount >= 3 ? 5 : footprintCount >= 1 ? 20 : 45;
    const scamSignalsRisk = Math.min(100, forensics.score);

    return [
      {
        factor: 'Impersonation',
        risk: impersonationRisk,
        fullMark: 100,
        detail: dossier.verified
          ? 'Official platform verification lowers impersonation exposure'
          : dossier.entityKind === 'Handle'
            ? 'Username-only check without verified Snowflake ID'
            : 'Unverified public identity',
      },
      {
        factor: 'Verification',
        risk: verificationRisk,
        fullMark: 100,
        detail: dossier.verified
          ? 'Platform verification badge confirmed'
          : dossier.fragmentTonPrice
            ? `On-chain Fragment TON ownership (${dossier.fragmentTonPrice.toLocaleString()} TON)`
            : 'No official verification badge',
      },
      {
        factor: 'Account Age',
        risk: ageRisk,
        fullMark: 100,
        detail:
          createdAt === 'Unknown' || createdAt === 'ID Required' || createdAt === 'Not Public'
            ? 'Creation date unverified'
            : `${accountAgeYears.toFixed(1)} yrs old`,
      },
      {
        factor: 'Privacy Gaps',
        risk: privacyRisk,
        fullMark: 100,
        detail:
          privacyRisk > 15
            ? 'Partial or restricted public telemetry'
            : 'Public telemetry open',
      },
      {
        factor: 'Footprint',
        risk: footprintRisk,
        fullMark: 100,
        detail:
          footprintCount > 0
            ? `${footprintCount} public posts, contacts, gifts, or groups indexed`
            : 'Minimal public activity footprint',
      },
      {
        factor: 'Scam Signals',
        risk: scamSignalsRisk,
        fullMark: 100,
        detail:
          scamSignalsRisk > 0
            ? `Scam rate score ${scamSignalsRisk}/100`
            : 'Zero scam or authenticity anomalies detected',
      },
    ];
  }

  return [
    {
      factor: 'VAC Status',
      risk: vacRisk,
      fullMark: 100,
      detail: vacCount > 0 ? `${vacCount} VAC ban(s) recorded` : 'No VAC bans',
    },
    {
      factor: 'Game Bans',
      risk: gameBanRisk,
      fullMark: 100,
      detail: bans.gameBanCount > 0 ? `${bans.gameBanCount} Game ban(s)` : 'No game bans',
    },
    {
      factor: 'Community',
      risk: commTradeRisk,
      fullMark: 100,
      detail:
        bans.communityBanned || bans.tradeBanned || bans.robloxBanned
          ? 'Moderation or trade restriction active'
          : 'In good standing',
    },
    {
      factor: 'Account Age',
      risk: ageRisk,
      fullMark: 100,
      detail:
        createdAt === 'Unknown' || createdAt === 'ID Required' || createdAt === 'Not Public'
          ? 'Creation date unverified'
          : `${accountAgeYears.toFixed(1)} yrs old`,
    },
    {
      factor: 'Privacy Gaps',
      risk: privacyRisk,
      fullMark: 100,
      detail: privacyRisk > 0 ? 'Partial or restricted public telemetry' : 'Public telemetry open',
    },
    {
      factor: 'Behavior',
      risk: behaviorRisk,
      fullMark: 100,
      detail: behaviorRisk > 0 ? 'Alt velocity or network anomalies' : 'Normal activity profile',
    },
  ];
}

export function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#039;|&#x27;/gi, "'")
    .replace(/&#x2f;|&#47;/gi, '/')
    .replace(/&#x2022;|&#xb7;|&middot;/gi, '·')
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

export function decodeEscapedJsonText(input: string): string {
  if (!input) return '';
  return decodeHtmlEntities(
    input
      .replace(/\\u([0-9a-fA-F]{4})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/\\\//g, '/')
      .replace(/\\n/g, '\n')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\'),
  );
}

const FLAG_COUNTRY_MAP: Array<[string, string]> = [
  ['🇺🇸', 'United States'],
  ['🇬🇧', 'United Kingdom'],
  ['🇨🇦', 'Canada'],
  ['🇦🇺', 'Australia'],
  ['🇩🇪', 'Germany'],
  ['🇫🇷', 'France'],
  ['🇪🇸', 'Spain'],
  ['🇮🇹', 'Italy'],
  ['🇳🇱', 'Netherlands'],
  ['🇵🇹', 'Portugal'],
  ['🇧🇷', 'Brazil'],
  ['🇲🇽', 'Mexico'],
  ['🇦🇷', 'Argentina'],
  ['🇷🇺', 'Russia'],
  ['🇺🇦', 'Ukraine'],
  ['🇵🇱', 'Poland'],
  ['🇹🇷', 'Turkey'],
  ['🇸🇦', 'Saudi Arabia'],
  ['🇦🇪', 'United Arab Emirates'],
  ['🇮🇳', 'India'],
  ['🇯🇵', 'Japan'],
  ['🇰🇷', 'South Korea'],
  ['🇨🇳', 'China'],
  ['🇸🇪', 'Sweden'],
  ['🇳🇴', 'Norway'],
  ['🇫🇮', 'Finland'],
  ['🇩🇰', 'Denmark'],
  ['🇨🇭', 'Switzerland'],
  ['🇮🇩', 'Indonesia'],
  ['🇵🇭', 'Philippines'],
  ['🇻🇳', 'Vietnam'],
  ['🇹🇭', 'Thailand'],
];

const PLACE_TO_COUNTRY_HINTS: Array<[RegExp, string]> = [
  [/\b(california|new york|texas|florida|palo alto|los angeles|miami|chicago|seattle|austin|usa|united states|u\.s\.a\.)\b/i, 'United States'],
  [/\b(london|manchester|england|scotland|uk|united kingdom|britain)\b/i, 'United Kingdom'],
  [/\b(dubai|abu dhabi|uae|emirates)\b/i, 'United Arab Emirates'],
  [/\b(toronto|vancouver|montreal|canada)\b/i, 'Canada'],
  [/\b(sydney|melbourne|australia)\b/i, 'Australia'],
  [/\b(berlin|munich|hamburg|germany)\b/i, 'Germany'],
  [/\b(paris|lyon|france)\b/i, 'France'],
  [/\b(lisbon|porto|portugal|madeira)\b/i, 'Portugal'],
  [/\b(madrid|barcelona|spain)\b/i, 'Spain'],
  [/\b(moscow|saint petersburg|st\. petersburg|russia)\b/i, 'Russia'],
  [/\b(kyiv|kiev|lviv|odessa|ukraine)\b/i, 'Ukraine'],
  [/\b(tokyo|osaka|japan)\b/i, 'Japan'],
  [/\b(seoul|korea)\b/i, 'South Korea'],
  [/\b(riyadh|jeddah|saudi arabia)\b/i, 'Saudi Arabia'],
  [/\b(istanbul|ankara|turkey)\b/i, 'Turkey'],
  [/\b(sao paulo|rio de janeiro|brazil|brasil)\b/i, 'Brazil'],
  [/\b(tashkent|uzbekistan|astana|kazakhstan)\b/i, 'Central Asia'],
];

export function inferCountryOfOrigin(
  texts: string[],
  explicitLocation?: string,
  explicitOrigin?: string,
): CountryOriginInfo {
  const cleanLoc = explicitLocation?.trim();
  const cleanOrigin = explicitOrigin?.trim();
  const primaryPlace = cleanOrigin || cleanLoc;

  if (primaryPlace) {
    const matched = PLACE_TO_COUNTRY_HINTS.find(([re]) => re.test(primaryPlace));
    return {
      country: matched ? matched[1] : primaryPlace,
      regionOrCity: cleanLoc && cleanLoc !== matched?.[1] ? cleanLoc : primaryPlace,
      confidence: 'Explicit',
      evidence: cleanOrigin && cleanLoc && cleanOrigin !== cleanLoc
        ? `Public profile states origin "${cleanOrigin}" and current location "${cleanLoc}".`
        : `Public profile explicitly lists "${primaryPlace}".`,
    };
  }

  const combined = texts.filter(Boolean).join('\n');
  for (const [flag, country] of FLAG_COUNTRY_MAP) {
    if (combined.includes(flag)) {
      return {
        country,
        confidence: 'Inferred',
        evidence: `Flag indicator (${flag}) found in public bio or recent posts.`,
      };
    }
  }

  const labeledPinMatch = combined.match(
    /(?:📍|Location\s*:|Based in\s*:?|Lives in\s*:?|(?:^|[\n|•·])\s*From\s*:?)\s*([A-Z][A-Za-z0-9 .,'-]{2,40})/m,
  );
  if (labeledPinMatch) {
    const place = labeledPinMatch[1].split(/[.!?\n|•]/)[0].trim();
    const matched = PLACE_TO_COUNTRY_HINTS.find(([re]) => re.test(place));
    const looksLikeProse = /\b(agencies|spies|people|friends|me|you|them|this|that|everyone|nothing|something|all)\b/i.test(
      place,
    );
    if (place.length >= 2 && (matched || !looksLikeProse)) {
      return {
        country: matched ? matched[1] : place,
        regionOrCity: place,
        confidence: 'Inferred',
        evidence: `Location reference "${place}" detected in public profile text.`,
      };
    }
  }

  const cyrillicCount = (combined.match(/[\u0400-\u04FF]/g) || []).length;
  const arabicCount = (combined.match(/[\u0600-\u06FF]/g) || []).length;
  const cjkCount = (combined.match(/[\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/g) || []).length;

  if (cyrillicCount >= 12) {
    return {
      country: 'Eastern Europe / CIS (Cyrillic Script)',
      confidence: 'Inferred',
      evidence: 'Predominant Cyrillic script detected in public bio/posts; exact country not disclosed.',
    };
  }
  if (arabicCount >= 10) {
    return {
      country: 'MENA Region (Arabic Script)',
      confidence: 'Inferred',
      evidence: 'Arabic script detected in public bio/posts; exact country not disclosed.',
    };
  }
  if (cjkCount >= 8) {
    return {
      country: 'East Asia (CJK Script)',
      confidence: 'Inferred',
      evidence: 'CJK script detected in public bio/posts; exact country not disclosed.',
    };
  }

  return {
    country: 'Unverified (Not Public)',
    confidence: 'Unverified',
    evidence: 'No country, city, flag, or regional origin marker is exposed publicly on this account.',
  };
}

export function extractContactsFromTexts(
  texts: string[],
  selfUsername: string,
): ContactEntry[] {
  const combined = texts.filter(Boolean).join('\n');
  const results: ContactEntry[] = [];
  const seen = new Set<string>();
  const selfLower = selfUsername.replace(/^@+/, '').toLowerCase();

  const push = (entry: Omit<ContactEntry, 'id'>) => {
    const key = `${entry.type}:${entry.value.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push({ ...entry, id: `ct_${results.length}_${entry.type}` });
  };

  for (const m of combined.matchAll(/\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g)) {
    push({ type: 'email', label: 'Public Email', value: m[0], url: `mailto:${m[0]}` });
  }

  for (const m of combined.matchAll(/https?:\/\/[^\s<>"')]+/gi)) {
    const cleanUrl = m[0].replace(/[.,;:!?)]+$/, '');
    if (/telegram\.org\/img/i.test(cleanUrl)) continue;
    let host = cleanUrl;
    try {
      host = new URL(cleanUrl).hostname.replace(/^www\./, '');
    } catch {
      // ignore
    }
    const isSocial = /t\.me|discord\.gg|discord\.com|instagram\.com|facebook\.com|x\.com|twitter\.com|youtube\.com|github\.com/i.test(cleanUrl);
    push({
      type: isSocial ? 'platform' : 'link',
      label: isSocial ? `Linked ${host}` : `Website (${host})`,
      value: cleanUrl.replace(/^https?:\/\//i, '').slice(0, 64),
      url: cleanUrl,
    });
  }

  for (const m of combined.matchAll(/(?:^|[\s(])@([a-zA-Z0-9._]{3,32})\b/g)) {
    const handle = m[1];
    if (handle.toLowerCase() === selfLower) continue;
    push({
      type: 'handle',
      label: 'Mentioned Handle',
      value: `@${handle}`,
    });
  }

  for (const line of texts.filter(Boolean)) {
    const trimmedLine = line.trim();
    if (/^[a-zA-Z0-9][a-zA-Z0-9-]{1,62}\.(?:com|org|net|io|co|gg|me|tv|app|dev|uk|de|fr|es|pt|br|ru|ua|in|jp)$/i.test(trimmedLine)) {
      push({
        type: 'link',
        label: `Website (${trimmedLine.toLowerCase()})`,
        value: trimmedLine.toLowerCase(),
        url: `https://${trimmedLine.toLowerCase()}`,
      });
    }
  }

  return results.slice(0, 16);
}

export function parseCompactCount(raw?: string): number | undefined {
  if (!raw) return undefined;
  let cleaned = raw.trim().toUpperCase();
  if (/^\d{1,3}(?:\.\d{3})+$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '');
  }
  cleaned = cleaned.replace(/,/g, '');
  const m = cleaned.match(/^([\d.]+)\s*([KMB])?$/);
  if (!m) {
    const digits = cleaned.replace(/\D/g, '');
    return digits ? Number(digits) : undefined;
  }
  const num = Number(m[1]);
  if (!Number.isFinite(num)) return undefined;
  const mult = m[2] === 'B' ? 1_000_000_000 : m[2] === 'M' ? 1_000_000 : m[2] === 'K' ? 1_000 : 1;
  return Math.round(num * mult);
}

export function extractHashtagsFromTexts(texts: string[], maxTags = 12): string[] {
  const tags: string[] = [];
  const seen = new Set<string>();
  const combined = texts.filter(Boolean).join('\n');
  for (const m of combined.matchAll(/(?:^|[\s(])#([a-zA-Z0-9_]{2,40})/g)) {
    const tag = `#${m[1]}`;
    const lower = tag.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    tags.push(tag);
    if (tags.length >= maxTags) break;
  }
  return tags;
}

export interface TelegramMediaCounters {
  photos?: string;
  videos?: string;
  links?: string;
  files?: string;
}

export function extractTelegramPostsFromHtml(
  html: string,
  username: string,
): {
  posts: SocialPost[];
  groups: GroupMembership[];
  giftItems: GiftProfileItem[];
  mediaCounters: TelegramMediaCounters;
} {
  const posts: SocialPost[] = [];
  const groupsMap = new Map<string, GroupMembership>();
  const giftsMap = new Map<string, GiftProfileItem>();
  const mediaCounters: TelegramMediaCounters = {};

  if (!html) return { posts, groups: [], giftItems: [], mediaCounters };

  for (const cm of html.matchAll(
    /class="tgme_channel_info_counter"[^>]*>[\s\S]*?counter_value"[^>]*>([^<]+)<[\s\S]*?counter_type"[^>]*>([^<]+)</gi,
  )) {
    const val = cm[1].trim();
    const kind = cm[2].trim().toLowerCase();
    if (kind.includes('photo') && !mediaCounters.photos) mediaCounters.photos = val;
    else if (kind.includes('video') && !mediaCounters.videos) mediaCounters.videos = val;
    else if (kind.includes('link') && !mediaCounters.links) mediaCounters.links = val;
    else if (kind.includes('file') && !mediaCounters.files) mediaCounters.files = val;
  }

  const blocks = html.split(/(?=<div[^>]+class="tgme_widget_message_wrap[^"]*")/gi).filter((b) => /class="tgme_widget_message_wrap/i.test(b));
  for (const block of blocks.slice(-12).reverse()) {
    const postIdMatch = block.match(/data-post="([^"]+)"/);
    const postSlug = postIdMatch?.[1] || `${username}/${posts.length + 1}`;

    const textMatch = block.match(/class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    const text = textMatch
      ? decodeHtmlEntities(
          textMatch[1]
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<[^>]+>/g, ' ')
            .replace(/[ \t]+/g, ' ')
            .trim(),
        )
      : '';

    const timeMatch = block.match(/<time[^>]*datetime="([^"]+)"/i);
    const viewsMatch = block.match(/class="tgme_widget_message_views"[^>]*>([^<]+)</);
    const imgMatch =
      block.match(/class="tgme_widget_message_photo_wrap[^"]*"[^>]*style="[^"]*background-image:url\('([^']+)'\)/i) ||
      block.match(/class="tgme_widget_message_video_thumb[^"]*"[^>]*style="[^"]*background-image:url\('([^']+)'\)/i) ||
      block.match(/class="tgme_widget_message_roundvideo_thumb[^"]*"[^>]*style="[^"]*background-image:url\('([^']+)'\)/i) ||
      block.match(/class="tgme_widget_message_link_preview_image[^"]*"[^>]*style="[^"]*background-image:url\('([^']+)'\)/i);

    const isPinned = /tgme_widget_message_pinned/i.test(block);
    const reactionMatches = [...block.matchAll(/class="tgme_reaction[^"]*"[^>]*>[\s\S]*?(\d[\d.KMB]*)\s*<\/span>/gi)];
    const reactionsLabel =
      reactionMatches.length > 0 ? `${reactionMatches.length} reaction type(s)` : undefined;

    const fwdMatch = block.match(/class="tgme_widget_message_forwarded_from_name"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (fwdMatch) {
      const fwdUrl = fwdMatch[1];
      const fwdName = decodeHtmlEntities(fwdMatch[2].replace(/<[^>]+>/g, '').trim());
      if (fwdName && !groupsMap.has(fwdUrl)) {
        groupsMap.set(fwdUrl, {
          id: fwdUrl,
          name: fwdName,
          role: 'Forwarded Channel / Group',
          url: fwdUrl,
          platformLabel: 'Telegram',
        });
      }
    }

    const searchArea = `${text}\n${block}`;
    for (const gm of searchArea.matchAll(/https?:\/\/t\.me\/nft\/([A-Za-z0-9_-]+)/gi)) {
      const giftSlug = gm[1];
      if (!giftsMap.has(giftSlug)) {
        giftsMap.set(giftSlug, {
          id: `tg_nft_${giftSlug}`,
          name: giftSlug.replace(/-\d+$/, ''),
          type: 'Telegram Collectible Gift',
          valueLabel: `#${giftSlug.split('-').pop() || 'NFT'}`,
          rarity: 'Limited U',
          url: gm[0],
        });
      }
    }
    for (const fm of searchArea.matchAll(/https?:\/\/fragment\.com\/gift\/([A-Za-z0-9_-]+)/gi)) {
      const giftSlug = fm[1];
      if (!giftsMap.has(giftSlug)) {
        giftsMap.set(giftSlug, {
          id: `frag_gift_${giftSlug}`,
          name: giftSlug,
          type: 'Fragment TON Gift',
          valueLabel: 'On-Chain Gift',
          rarity: 'Limited U',
          url: fm[0],
        });
      }
    }

    if (text || imgMatch) {
      posts.push({
        id: postSlug,
        text: text || '(Media Post)',
        publishedAt: timeMatch ? timeMatch[1].slice(0, 10) : undefined,
        views: viewsMatch ? viewsMatch[1].trim() : undefined,
        likes: reactionsLabel,
        url: `https://t.me/${postSlug}`,
        mediaUrl: imgMatch ? decodeHtmlEntities(imgMatch[1]) : undefined,
        sourceLabel: isPinned ? 'Pinned Telegram Post' : 'Telegram Channel Post',
      });
    }
  }

  return {
    posts: posts.slice(0, 10),
    groups: Array.from(groupsMap.values()).slice(0, 12),
    giftItems: Array.from(giftsMap.values()),
    mediaCounters,
  };
}

export interface ParsedFacebookHtml {
  numericId?: string;
  canonicalSlug?: string;
  displayName?: string;
  avatarUrl?: string;
  bannerUrl?: string;
  bio?: string;
  category?: string;
  verified: boolean;
  followersCount?: number;
  followingCount?: number;
  talkingAboutCount?: number;
  livesIn?: string;
  fromLocation?: string;
  worksAt?: string;
  extraContactHints?: string[];
  posts: SocialPost[];
  groups: GroupMembership[];
}

export function extractFacebookProfileFromHtml(html: string, slug: string): ParsedFacebookHtml {
  const numericId =
    html.match(/"userID":"(\d{4,22})"/)?.[1] ||
    html.match(/"pageID":"(\d{4,22})"/)?.[1] ||
    html.match(/"delegate_page":\{"[^"]*":"?(\d{4,22})"?/)?.[1];

  const ogTitle = html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i)?.[1];
  const ogDesc = html.match(/<meta[^>]+property="og:description"[^>]+content="([^"]+)"/i)?.[1];
  const ogImage = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i)?.[1];
  const ogUrl = html.match(/<meta[^>]+property="og:url"[^>]+content="([^"]+)"/i)?.[1];
  const canonicalMatch = ogUrl?.match(/facebook\.com\/(?!profile\.php)([a-zA-Z0-9._-]{2,64})\/?$/i);
  const canonicalSlug = canonicalMatch?.[1];
  const picMatch = html.match(/"profilePicLarge":\{"uri":"([^"]+)"/);
  const coverMatch = html.match(/"cover_photo":\{[\s\S]{0,450}"uri":"([^"]+)"/);
  const bioMatch = html.match(/"bio_text":\{"text":"((?:[^"\\]|\\.)*)"/);
  const catMatch = html.match(/"category_name":"([^"]+)"/);
  const verified = /"is_verified":true/i.test(html) || /aria-label="Verified"/i.test(html);

  const displayName = ogTitle ? decodeHtmlEntities(ogTitle).trim() : undefined;
  const avatarRaw = picMatch?.[1] ? decodeEscapedJsonText(picMatch[1]) : ogImage ? decodeHtmlEntities(ogImage) : undefined;
  const bannerRaw = coverMatch?.[1] ? decodeEscapedJsonText(coverMatch[1]) : undefined;

  const textItems = [...html.matchAll(/"text":"((?:[^"\\]|\\.)*)"/g)].map((m) => decodeEscapedJsonText(m[1]));

  let followersCount: number | undefined;
  let followingCount: number | undefined;
  let talkingAboutCount: number | undefined;
  let livesIn: string | undefined;
  let fromLocation: string | undefined;
  let worksAt: string | undefined;
  const groups: GroupMembership[] = [];

  for (const t of textItems) {
    if (followersCount === undefined) {
      const fm = t.match(/^([\d.,]+[KMB]?)\s+(?:followers|volgers|abonnes)$/i);
      if (fm) followersCount = parseCompactCount(fm[1]);
    }
    if (followingCount === undefined) {
      const fgm = t.match(/^([\d.,]+[KMB]?)\s+(?:following|volgend)$/i);
      if (fgm) followingCount = parseCompactCount(fgm[1]);
    }
    if (!livesIn && /^Lives in /i.test(t)) {
      livesIn = t.replace(/^Lives in /i, '').trim();
    }
    if (!fromLocation && /^From /i.test(t)) {
      fromLocation = t.replace(/^From /i, '').trim();
    }
    const workMatch =
      t.match(/^Works at (.+)$/i) ||
      t.match(/^(?:Founder|Co-Founder|CEO|President|Director|Engineer|Manager|Owner|Creator|Partner)(?:\s+and\s+[A-Za-z-]+)?\s+at\s+(.+)$/i);
    if (workMatch) {
      const orgName = workMatch[1].trim();
      if (!worksAt) worksAt = orgName;
      if (orgName && !groups.some((g) => g.name.toLowerCase() === orgName.toLowerCase())) {
        groups.push({
          id: `fb_work_${groups.length}`,
          name: orgName,
          role: t.toLowerCase().startsWith('works at') ? 'Workplace / Organization' : t.split(/\s+at\s+/i)[0].trim(),
          platformLabel: 'Facebook',
        });
      }
    }
    const eduMatch = t.match(/^(?:Studied(?:\s+.+?)?\s+at|Went to)\s+(.+)$/i);
    if (eduMatch) {
      const schoolName = eduMatch[1].trim();
      if (schoolName && !groups.some((g) => g.name.toLowerCase() === schoolName.toLowerCase())) {
        groups.push({
          id: `fb_edu_${groups.length}`,
          name: schoolName,
          role: 'Education / Alumni',
          platformLabel: 'Facebook',
        });
      }
    }
  }

  if (ogDesc) {
    const ogDec = decodeHtmlEntities(ogDesc);
    if (followersCount === undefined) {
      const fm = ogDec.match(/([\d.,]+[KMB]?)\s+(?:followers|volgers|abonnes|likes|vind-ik-leuks)/i);
      if (fm) followersCount = parseCompactCount(fm[1]);
    }
    const tm = ogDec.match(/([\d.,]+[KMB]?)\s+(?:talking about this|personen praten hierover|en talking|personnes en parlent)/i);
    if (tm) talkingAboutCount = parseCompactCount(tm[1]);
  }

  const posts: SocialPost[] = [];
  const seenPosts = new Set<string>();
  const ignoredPostStrings = [
    /^commenting has been turned off/i,
    /^see more about /i,
    /^log in or sign up/i,
  ];
  for (const pm of html.matchAll(/"message":\{"text":"((?:[^"\\]|\\.)*)"/g)) {
    const text = decodeEscapedJsonText(pm[1]).trim();
    if (!text || text.length < 4 || seenPosts.has(text)) continue;
    if (ignoredPostStrings.some((re) => re.test(text))) continue;
    seenPosts.add(text);
    posts.push({
      id: `fb_post_${posts.length + 1}`,
      text,
      url: `https://www.facebook.com/${canonicalSlug || slug}`,
      sourceLabel: 'Facebook Public Post',
    });
    if (posts.length >= 8) break;
  }

  const cleanOgBio = ogDesc
    ? decodeHtmlEntities(ogDesc)
        .replace(/^[^.]+?\.\s*[\d.,]+[KMB]?\s+(?:followers|volgers|abonnes|likes|vind-ik-leuks)[^.]*\.\s*/i, '')
        .trim() || decodeHtmlEntities(ogDesc).trim()
    : '';
  const bio = bioMatch?.[1]
    ? decodeEscapedJsonText(bioMatch[1])
    : cleanOgBio || undefined;

  const extraContactHints = textItems.filter(
    (t) =>
      /^[a-zA-Z0-9][a-zA-Z0-9-]{1,62}\.(?:com|org|net|io|co|gg|me|tv|app|dev|uk|de|fr|es|pt|br|ru|ua|in|jp)$/i.test(
        t.trim(),
      ) ||
      /https?:\/\//i.test(t) ||
      /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/.test(t),
  );

  return {
    numericId,
    canonicalSlug,
    displayName,
    avatarUrl: avatarRaw,
    bannerUrl: bannerRaw,
    bio,
    category: catMatch?.[1] ? decodeEscapedJsonText(catMatch[1]) : undefined,
    verified,
    followersCount,
    followingCount,
    talkingAboutCount,
    livesIn,
    fromLocation,
    worksAt,
    extraContactHints,
    posts,
    groups,
  };
}

export function extractInstagramOpenGraphFromHtml(
  html: string,
  username: string,
): ParsedInstagramHtml {
  if (!html) return { found: false, verified: false, posts: [] };
  const cleanUser = username.replace(/^@+/, '').toLowerCase();
  const ogTitle = html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i)?.[1];
  const ogDesc = html.match(/<meta[^>]+property="og:description"[^>]+content="([^"]+)"/i)?.[1];
  const ogImage = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i)?.[1];
  const metaDesc =
    html.match(/<meta[^>]+content="([^"]+)"[^>]+name="description"/i)?.[1] ||
    html.match(/<meta[^>]+name="description"[^>]+content="([^"]+)"/i)?.[1];

  const decTitle = ogTitle ? decodeHtmlEntities(ogTitle).trim() : '';
  const decDesc = ogDesc ? decodeHtmlEntities(ogDesc).trim() : '';
  const decImg = ogImage ? decodeHtmlEntities(ogImage).trim() : '';
  const decMetaDesc = metaDesc ? decodeHtmlEntities(metaDesc).trim() : '';

  if (!decTitle && !decDesc) {
    return { found: false, verified: false, posts: [] };
  }
  if (/^(login|instagram|threads)\s*[•|·-]?\s*(instagram)?$/i.test(decTitle) && !decDesc.includes('@')) {
    return { found: false, verified: false, posts: [] };
  }

  const nameMatch = decTitle.match(/^(.+?)\s*\(@([^)]+)\)/);
  const displayName = nameMatch ? nameMatch[1].trim() : undefined;
  const followersMatch = decDesc.match(/([\d.,]+[KMB]?)\s+Followers/i);
  const followingMatch = decDesc.match(/([\d.,]+[KMB]?)\s+Following/i);
  const postsMatch = decDesc.match(/([\d.,]+[KMB]?)\s+(?:Posts|Threads)/i);

  const followersCount = followersMatch ? parseCompactCount(followersMatch[1]) : undefined;
  const followingCount = followingMatch ? parseCompactCount(followingMatch[1]) : undefined;
  const postsCount = postsMatch ? parseCompactCount(postsMatch[1]) : undefined;

  let extractedBio: string | undefined;
  const igBioQuote = decMetaDesc.match(/on Instagram:\s*"([\s\S]+)"\s*$/i);
  if (igBioQuote && igBioQuote[1].trim()) {
    extractedBio = igBioQuote[1].trim();
  } else if (/Threads/i.test(decTitle) && /Followers/i.test(decDesc)) {
    const cleanedThreadsBio = decDesc
      .replace(/^[\d.,]+[KMB]?\s+Followers(?:\s*[•·]\s*[\d.,]+[KMB]?\s+Threads)?\s*[•·]?\s*/i, '')
      .replace(/See the latest conversations with @[a-zA-Z0-9._]+\.?$/i, '')
      .trim();
    if (cleanedThreadsBio) extractedBio = cleanedThreadsBio;
  }

  const hasSignals =
    Boolean(displayName) ||
    followersCount !== undefined ||
    decTitle.toLowerCase().includes(`@${cleanUser}`);
  if (!hasSignals) {
    return { found: false, verified: false, posts: [] };
  }

  return {
    found: true,
    displayName: displayName || `@${cleanUser}`,
    avatarUrl: decImg && !/static\.cdninstagram\.com\/rsrc/i.test(decImg) ? decImg : undefined,
    bio: extractedBio,
    verified: /"is_verified":true/i.test(html),
    followersCount,
    followingCount,
    postsCount,
    posts: [],
  };
}

export interface InstagramEngagementStats {
  averageLikes?: number;
  averageComments?: number;
  averageTimeBetweenPosts?: string;
  totalLikesSampled?: number;
  totalCommentsSampled?: number;
  likeRatePct?: number;
  commentRatePct?: number;
}

export interface ParsedInstagramHtml {
  found: boolean;
  numericId?: string;
  displayName?: string;
  avatarUrl?: string;
  bio?: string;
  externalUrl?: string;
  category?: string;
  isPrivate?: boolean;
  verified: boolean;
  postsCount?: number;
  followersCount?: number;
  followingCount?: number;
  engagementStats?: InstagramEngagementStats;
  posts: SocialPost[];
}

export function decodeBase64UrlSafe(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  try {
    const normalized = trimmed.replace(/-/g, '+').replace(/_/g, '/');
    const decoded =
      typeof Buffer !== 'undefined'
        ? Buffer.from(normalized, 'base64').toString('utf8')
        : atob(normalized);
    const clean = decoded.trim();
    return /^https:\/\//i.test(clean) ? clean : undefined;
  } catch {
    return undefined;
  }
}

function formatCompactMetric(n?: number): string | undefined {
  if (typeof n !== 'number' || !Number.isFinite(n)) return undefined;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

export function extractStoryNavigationProfileFromHtml(
  html: string,
  username: string,
): ParsedInstagramHtml {
  const cleanUser = username.replace(/^@+/, '').toLowerCase();
  const userInfoRaw = html.match(/:user-info-prop="([^"]+)"/i)?.[1];
  if (!userInfoRaw) {
    return { found: false, verified: false, posts: [] };
  }

  let userInfo: Record<string, unknown> | null = null;
  try {
    const parsed = JSON.parse(decodeHtmlEntities(userInfoRaw)) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      userInfo = parsed as Record<string, unknown>;
    }
  } catch {
    userInfo = null;
  }

  if (!userInfo || (!userInfo.id && !userInfo.username)) {
    return { found: false, verified: false, posts: [] };
  }

  const parsedUser = String(userInfo.username ?? cleanUser).toLowerCase();
  if (parsedUser && parsedUser !== cleanUser) {
    return { found: false, verified: false, posts: [] };
  }

  const postsRaw = html.match(/:posts-prop="([^"]+)"/i)?.[1];
  const posts: SocialPost[] = [];
  if (postsRaw) {
    try {
      const parsedPosts = JSON.parse(decodeHtmlEntities(postsRaw)) as Array<{
        id?: string;
        type?: string;
        isVideo?: boolean;
        caption?: string;
        likesCount?: number;
        commentsCount?: number;
        createdTime?: string;
        thumbnailUrl?: string;
      }>;
      if (Array.isArray(parsedPosts)) {
        for (const p of parsedPosts.slice(0, 10)) {
          const mediaUrl = decodeBase64UrlSafe(p.thumbnailUrl);
          const caption = typeof p.caption === 'string' ? p.caption.trim() : '';
          const fallbackLabel = p.isVideo
            ? 'Instagram Reel / Video Post'
            : p.type === 'sidecar'
              ? 'Instagram Carousel Post'
              : 'Instagram Photo Post';
          posts.push({
            id: p.id ? `ig_sn_${p.id}` : `ig_sn_${posts.length + 1}`,
            text: caption || fallbackLabel,
            publishedAt: p.createdTime ? p.createdTime.split(' ').slice(0, 3).join(' ') : undefined,
            likes: formatCompactMetric(p.likesCount),
            comments: formatCompactMetric(p.commentsCount),
            mediaUrl,
            url: p.id
              ? `https://www.instagram.com/p/${encodeURIComponent(p.id)}/`
              : `https://www.instagram.com/${cleanUser}/`,
            sourceLabel: p.isVideo ? 'Instagram Video / Reel' : 'Instagram Post',
          });
        }
      }
    } catch {
      // Ignore malformed posts JSON
    }
  }

  const statsRaw = html.match(/:posts-statistics-prop="([^"]+)"/i)?.[1];
  let engagementStats: InstagramEngagementStats | undefined;
  if (statsRaw) {
    try {
      const st = JSON.parse(decodeHtmlEntities(statsRaw)) as Record<string, unknown>;
      if (st && typeof st === 'object' && !Array.isArray(st)) {
        engagementStats = {
          averageLikes: typeof st.averageCountOfLikes === 'number' ? st.averageCountOfLikes : undefined,
          averageComments:
            typeof st.averageCountOfComments === 'number' ? st.averageCountOfComments : undefined,
          averageTimeBetweenPosts:
            typeof st.averageTimeBetweenPosts === 'string' && st.averageTimeBetweenPosts.trim()
              ? st.averageTimeBetweenPosts.trim()
              : undefined,
          totalLikesSampled: typeof st.likesCount === 'number' ? st.likesCount : undefined,
          totalCommentsSampled: typeof st.commentsCount === 'number' ? st.commentsCount : undefined,
          likeRatePct:
            typeof st.percentOfFollowersWhoLikes === 'number'
              ? st.percentOfFollowersWhoLikes
              : undefined,
          commentRatePct:
            typeof st.percentOfFollowersWhoComments === 'number'
              ? st.percentOfFollowersWhoComments
              : undefined,
        };
      }
    } catch {
      // Ignore malformed stats JSON
    }
  }

  const fullName = typeof userInfo.fullName === 'string' ? userInfo.fullName.trim() : '';
  const bio = typeof userInfo.biography === 'string' ? userInfo.biography.trim() : '';
  const extUrl = typeof userInfo.externalUrl === 'string' ? userInfo.externalUrl.trim() : '';

  return {
    found: true,
    numericId: userInfo.id !== undefined && userInfo.id !== null ? String(userInfo.id) : undefined,
    displayName: fullName || undefined,
    avatarUrl: decodeBase64UrlSafe(
      typeof userInfo.profilePicUrl === 'string' ? userInfo.profilePicUrl : undefined,
    ),
    bio: bio || undefined,
    externalUrl: extUrl || undefined,
    isPrivate: typeof userInfo.isPrivate === 'boolean' ? userInfo.isPrivate : undefined,
    verified: Boolean(userInfo.isVerified),
    postsCount: typeof userInfo.mediaCount === 'number' ? userInfo.mediaCount : undefined,
    followersCount:
      typeof userInfo.followedByCount === 'number' ? userInfo.followedByCount : undefined,
    followingCount: typeof userInfo.followsCount === 'number' ? userInfo.followsCount : undefined,
    engagementStats,
    posts,
  };
}

export function extractInstaStoriesViewerProfileFromHtml(
  html: string,
  username: string,
): ParsedInstagramHtml {
  const cleanUser = username.replace(/^@+/, '').toLowerCase();
  const avatarMatch =
    html.match(/<img[^>]+class="[^"]*profile__avatar-pic[^"]*"[^>]+src="([^"]+)"/i) ||
    html.match(/<img[^>]+src="([^"]+)"[^>]+class="[^"]*profile__avatar-pic[^"]*"/i);
  const avatarUrl = avatarMatch ? decodeHtmlEntities(avatarMatch[1]).trim() : undefined;

  const postsRaw = html.match(/profile__stats-posts"[^>]*>\s*([^<]+?)\s*</i)?.[1];
  const followersRaw = html.match(/profile__stats-followers"[^>]*>\s*([^<]+?)\s*</i)?.[1];
  const followingRaw = html.match(/profile__stats-follows"[^>]*>\s*([^<]+?)\s*</i)?.[1];
  const descMatch = html.match(/class="profile__description"[^>]*>([\s\S]*?)<\/div>/i);
  const bio = descMatch
    ? decodeHtmlEntities(descMatch[1].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').trim())
    : '';

  const postsCount = parseCompactCount(postsRaw);
  const followersCount = parseCompactCount(followersRaw);
  const followingCount = parseCompactCount(followingRaw);

  const hasStats =
    (postsCount !== undefined && postsCount > 0) ||
    (followersCount !== undefined && followersCount > 0) ||
    (followingCount !== undefined && followingCount > 0);
  const hasRealAvatar = Boolean(avatarUrl && /iqsaved\.com|cdninstagram|fbcdn/i.test(avatarUrl));

  if (!hasStats && !bio && !hasRealAvatar) {
    return { found: false, verified: false, posts: [] };
  }

  return {
    found: true,
    displayName: `@${cleanUser}`,
    avatarUrl: hasRealAvatar ? avatarUrl : undefined,
    bio: bio || undefined,
    verified: /profile__verified|verified-badge/i.test(html),
    postsCount,
    followersCount,
    followingCount,
    posts: [],
  };
}

export function extractInstagramProfileFromHtml(html: string, username: string): ParsedInstagramHtml {
  const cleanUser = username.replace(/^@+/, '').toLowerCase();
  const escapedUser = cleanUser.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const h1Match = html.match(new RegExp(`<h1[^>]*>\\s*@?${escapedUser}\\s*<\\/h1>`, 'i'));
  const avatarMatch =
    html.match(new RegExp(`src="([^"]+)"[^>]*alt="${escapedUser} avatar"`, 'i')) ||
    html.match(new RegExp(`alt="${escapedUser} avatar"[^>]*src="([^"]+)"`, 'i')) ||
    html.match(/src="(https:\/\/media\.(?:dumpor|greatfon)\.io\/[^"]+)"/i);

  if (!avatarMatch && !h1Match) {
    return { found: false, verified: false, posts: [] };
  }

  const avIdx = html.toLowerCase().indexOf(`${cleanUser} avatar`);
  const anchorIdx = avIdx >= 0 ? avIdx : Math.max(0, (h1Match?.index ?? 0) - 1500);
  const section = html.slice(anchorIdx, anchorIdx + 14000);
  const verified = /Verified<\/span>/i.test(section) || /check-badge/i.test(section);

  const nameBioMatch = section.match(
    /<div class="space-y-1 text-sm">\s*<p[^>]*>([\s\S]*?)<\/p>\s*<p[^>]*>([\s\S]*?)<\/p>/i,
  );
  const displayName = nameBioMatch
    ? decodeHtmlEntities(nameBioMatch[1].replace(/<[^>]+>/g, '').trim())
    : undefined;
  const bio = nameBioMatch
    ? decodeHtmlEntities(nameBioMatch[2].replace(/<[^>]+>/g, '').trim())
    : undefined;

  const extractStat = (label: string): number | undefined => {
    const ddRe = new RegExp(
      `<span>${label}<\\/span>[\\s\\S]{0,650}?<dd[^>]*>\\s*([\\d.,]+[KMB]?)\\s*<\\/dd>`,
      'i',
    );
    const ddMatch = section.match(ddRe);
    if (ddMatch) return parseCompactCount(ddMatch[1]);
    const fallbackRe = new RegExp(`${label}[\\s\\S]{0,220}?>\\s*([\\d.,]+[KMB]?)\\s*<`, 'i');
    const fallbackMatch = section.match(fallbackRe);
    return fallbackMatch ? parseCompactCount(fallbackMatch[1]) : undefined;
  };

  const postsCount = extractStat('Posts');
  const followersCount = extractStat('Followers');
  const followingCount = extractStat('Following');

  const posts: SocialPost[] = [];
  for (const pm of section.matchAll(/<img[^>]+src="(https:\/\/media\.(?:dumpor|greatfon)\.io\/[^"]+)"[^>]*alt="([^"]*)"/gi)) {
    const alt = decodeHtmlEntities(pm[2]).trim();
    if (!alt || alt.toLowerCase() === `${cleanUser} avatar`) continue;
    posts.push({
      id: `ig_post_${posts.length + 1}`,
      text: alt,
      mediaUrl: decodeHtmlEntities(pm[1]),
      url: `https://www.instagram.com/${cleanUser}/`,
      sourceLabel: 'Instagram Public Post',
    });
    if (posts.length >= 8) break;
  }

  return {
    found: true,
    displayName: displayName || `@${cleanUser}`,
    avatarUrl: avatarMatch ? decodeHtmlEntities(avatarMatch[1]) : undefined,
    bio,
    verified,
    postsCount,
    followersCount,
    followingCount,
    posts,
  };
}

export function buildAccountNarrativeAndExplanation(
  dossier: Pick<
    AccountDossier,
    | 'platform'
    | 'displayName'
    | 'username'
    | 'entityKind'
    | 'verified'
    | 'createdAt'
    | 'accountAgeYears'
    | 'bans'
    | 'forensics'
    | 'rarity'
    | 'privacy'
    | 'subscribersOrMembersCount'
    | 'followersCount'
    | 'friendsCount'
    | 'postsCount'
    | 'posts'
    | 'countryOfOrigin'
    | 'contacts'
    | 'giftsProfile'
    | 'groups'
    | 'totalHours'
    | 'currentGame'
  >,
): { summaryNarrative: string; accountExplanation: string } {
  const platNames: Record<Platform, string> = {
    steam: 'Steam',
    roblox: 'Roblox',
    telegram: 'Telegram',
    discord: 'Discord',
    instagram: 'Instagram',
    facebook: 'Facebook',
  };
  const plat = platNames[dossier.platform];
  const reach =
    dossier.subscribersOrMembersCount ??
    dossier.followersCount ??
    (dossier.friendsCount > 0 ? dossier.friendsCount : undefined);

  const social = isSocialPlatform(dossier.platform);
  const banClause =
    dossier.bans.vacBanned || dossier.bans.gameBanCount > 0 || dossier.bans.communityBanned || dossier.bans.tradeBanned || dossier.bans.robloxBanned
      ? `Forensic screening flagged active enforcement (${dossier.bans.vacBanCount} VAC, ${dossier.bans.gameBanCount} Game, ${dossier.bans.communityBanned ? 'Community Ban' : 'No Community Ban'}).`
      : social
        ? 'No scam, impersonation, or authenticity red flags were detected across public records.'
        : 'No public anti-cheat, moderation, or economy bans were found across checked registries.';

  const originClause =
    dossier.countryOfOrigin && dossier.countryOfOrigin.confidence !== 'Unverified'
      ? ` Origin indicators point to ${dossier.countryOfOrigin.country} (${dossier.countryOfOrigin.confidence}).`
      : '';

  const reachClause =
    reach !== undefined
      ? ` Public audience/network footprint shows ${reach.toLocaleString()} ${dossier.platform === 'roblox' ? 'connections' : 'followers/subscribers'}.`
      : '';

  const postsClause =
    dossier.posts && dossier.posts.length > 0
      ? ` Indexed ${dossier.posts.length} recent public post(s).`
      : '';

  const summaryNarrative = `${dossier.displayName} (@${dossier.username}) is a ${dossier.verified ? 'verified ' : ''}${plat} ${dossier.entityKind ?? 'account'} rated ${dossier.forensics.level} (${dossier.forensics.score}/100 ${getRiskMetricLabel(dossier.platform)}) with ${dossier.rarity.tier} rarity standing.${reachClause}${originClause}${postsClause} ${banClause}`;

  let accountExplanation = '';
  if (dossier.platform === 'discord') {
    accountExplanation =
      dossier.entityKind === 'Handle'
        ? `This scan queried a Discord username directly against Discord's unauthenticated handle registry. Discord intentionally restricts username-to-UserID resolution so third parties cannot scrape private profiles by handle alone. Paste this user's 17–20 digit Snowflake User ID (Settings → Advanced → Developer Mode → Copy User ID) to unlock their PFP, banner, Nitro/Shop decorations, exact creation date, and public badges.`
        : `This Discord account was resolved using its 64-bit Snowflake ID, which mathematically encodes its exact creation timestamp (${dossier.createdAt}) alongside public profile CDN assets (avatar, banner, collectible decorations, and guild clan tag). Note that Discord only exposes mutual server lists, DMs, or friend graphs via authenticated user OAuth—never publicly.`;
  } else if (dossier.platform === 'telegram') {
    accountExplanation =
      dossier.entityKind === 'Channel' || dossier.entityKind === 'Group'
        ? `This is a public Telegram ${dossier.entityKind.toLowerCase()} indexed through t.me and Telegram's web post feed (/s/). Public channels expose avatar, member/subscriber count, pinned bio, recent posts with view metrics, forwarded communities, and any TON Fragment username or Collectible NFT Gift ownership.`
        : `This is a personal Telegram user or bot handle checked across t.me and Fragment TON auctions. Telegram shields private user signup dates, personal chat groups, and contact books by design; only public photo, bio, verification, and on-chain Fragment/Gift collectibles are visible without mutual contact consent.`;
  } else if (dossier.platform === 'instagram') {
    accountExplanation = dossier.privacy.profilePrivate
      ? `This Instagram account is marked Private, so post media and follower lists remain locked by Instagram. KurCheck cross-checked public mirrors, Threads, and OpenGraph metadata to still expose avatar, display name, numeric ID, bio, and follower/following/post counts.`
      : `This Instagram profile was queried across public profile mirrors and OpenGraph/Threads cross-checks to retrieve its profile picture, bio, verification badge, follower/following totals, engagement averages, and visible public post metadata.`;
  } else if (dossier.platform === 'facebook') {
    accountExplanation = `This Facebook profile or public page was fetched live across localized public profile HTML, OpenGraph crawler telemetry, and Page Plugin endpoints to surface imagery, verification status, numeric ID, category, intro details, follower/engagement metrics, and recent posts.`;
  } else if (dossier.platform === 'steam') {
    accountExplanation = dossier.privacy.profilePrivate
      ? `This Steam account has restricted visibility; KurCheck automatically cross-checked public third-party registries (VacList, PlayerDB, SteamID.pro, and Steam MiniProfile) to still inspect VAC/Game/Trade ban standing, persona, level, SteamID2/SteamID3 conversions, and creation era without bypassing authentication.`
      : `This Steam dossier combines Steam Community XML/HTML, Steam MiniProfile live game status, VacList, PlayerDB, and SteamID.pro to surface VAC/Game/Community bans, currently playing game status, hours, showcases, and tradable CS2/Rust/TF2/Dota 2 assets.`;
  } else {
    accountExplanation = `This Roblox dossier queries Roblox's official Users, Username History, Games, Thumbnails, Avatar, Collectibles, Badges, and Groups APIs to verify creation era, past usernames, legacy User ID scarcity, Limited RAP holdings, equipped items, and community roles.`;
  }

  return { summaryNarrative, accountExplanation };
}

export function buildAiContextSummary(dossier: AccountDossier): string {
  return JSON.stringify({
    platform: dossier.platform,
    id: dossier.id,
    username: dossier.username,
    displayName: dossier.displayName,
    entityKind: dossier.entityKind ?? null,
    verified: dossier.verified ?? false,
    accountCreated: dossier.createdAt,
    accountAgeYears: dossier.accountAgeYears,
    bio: dossier.bio || '(empty)',
    onlineStatus: dossier.onlineStatus,
    currentlyPlayingGame:
      dossier.platform === 'steam' ? (dossier.currentGame ?? null) : undefined,
    countryOfOrigin: dossier.countryOfOrigin ?? null,
    contactsCount: dossier.contacts?.length ?? 0,
    contacts: (dossier.contacts ?? []).slice(0, 8),
    giftsProfile: dossier.giftsProfile ?? null,
    postsCount: dossier.postsCount ?? dossier.posts?.length ?? 0,
    recentPosts: (dossier.posts ?? []).slice(0, 5).map((p) => ({
      text: p.text.slice(0, 220),
      publishedAt: p.publishedAt ?? null,
      views: p.views ?? null,
    })),
    groups: (dossier.groups ?? []).slice(0, 8),
    badges: dossier.badges,
    bans: dossier.bans,
    totalHours: dossier.totalHours,
    recentHours2Wk: dossier.recentHours2Wk,
    followersCount: dossier.followersCount ?? null,
    followingCount: dossier.followingCount ?? null,
    subscribersOrMembersCount: dossier.subscribersOrMembersCount ?? null,
    fragmentStatus: dossier.fragmentStatus ?? null,
    fragmentTonPrice: dossier.fragmentTonPrice ?? null,
    fragmentOwner: dossier.fragmentOwner ?? null,
    discordClanTag: dossier.discordClanTag ?? null,
    topGames: dossier.games.slice(0, 6).map((g) => ({
      name: g.name,
      hoursTotal: g.hoursTotal,
      hoursRecent2Wk: g.hoursRecent2Wk,
    })),
    favoritedGames: dossier.favoritedGames.slice(0, 6).map((f) => f.name),
    inventoryCount: dossier.inventory.length,
    topItems: dossier.inventory.slice(0, 8).map((i) => ({
      name: i.name,
      rarity: i.rarity,
      estimatedUsd: i.estimatedUsd,
      robuxRap: i.robuxRap ?? null,
    })),
    friendsCount: dossier.friendsCount,
    flaggedFriends: dossier.friends.filter((f) => f.riskFlag !== 'Clean').map((f) => ({
      username: f.username,
      riskFlag: f.riskFlag,
      note: f.statusNote,
    })),
    privacy: dossier.privacy,
    extraDetails: dossier.extraDetails ?? [],
    forensicRisk: {
      score: dossier.forensics.score,
      level: dossier.forensics.level,
      signals: dossier.forensics.signals.map((s) => `${s.label}: ${s.detail}`),
    },
    rarity: dossier.rarity,
  });
}
