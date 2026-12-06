import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ExternalLink,
  FileText,
  Gamepad2,
  Gift,
  Globe2,
  Layers,
  Link2,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
  User,
} from 'lucide-react';
import { ThreatRadarChart } from './ThreatRadarChart';
import type { AccountDossier, Platform } from '../types/account';

interface OverviewPanelProps {
  dossier: AccountDossier;
  onAskAiPrompt: (prompt: string) => void;
  onInspectQuery?: (query: string, platform: Platform) => Promise<void>;
}

const PLATFORM_LABELS: Record<Platform, string> = {
  steam: 'Steam',
  roblox: 'Roblox',
  telegram: 'Telegram',
  discord: 'Discord',
  instagram: 'Instagram',
  facebook: 'Facebook',
};

export function OverviewPanel({ dossier, onAskAiPrompt, onInspectQuery }: OverviewPanelProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [bannerFailed, setBannerFailed] = useState(false);
  const [gameLogoFailed, setGameLogoFailed] = useState(false);
  const [failedPostMedia, setFailedPostMedia] = useState<Record<string, boolean>>({});
  const [failedGiftMedia, setFailedGiftMedia] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setImgFailed(false);
    setBannerFailed(false);
    setGameLogoFailed(false);
    setFailedPostMedia({});
    setFailedGiftMedia({});
  }, [dossier.id, dossier.avatarUrl, dossier.bannerUrl, dossier.currentGame?.logoUrl]);

  const riskColorClass =
    dossier.forensics.level === 'High Risk'
      ? 'text-red-400 border-red-400/70'
      : dossier.forensics.level === 'Watchlist'
        ? 'text-amber-400 border-amber-400/70'
        : 'text-emerald-400 border-emerald-400/70';

  const RiskIcon =
    dossier.forensics.level === 'High Risk'
      ? ShieldAlert
      : dossier.forensics.level === 'Watchlist'
        ? AlertTriangle
        : ShieldCheck;

  const platformLabel = PLATFORM_LABELS[dossier.platform];
  const isSocial =
    dossier.platform === 'telegram' ||
    dossier.platform === 'discord' ||
    dossier.platform === 'instagram' ||
    dossier.platform === 'facebook';

  const originBadgeClass =
    dossier.countryOfOrigin?.confidence === 'Explicit'
      ? 'text-emerald-400 border-emerald-400/60 bg-emerald-950/30'
      : dossier.countryOfOrigin?.confidence === 'Inferred'
        ? 'text-amber-300 border-amber-400/60 bg-amber-950/30'
        : 'text-neutral-400 border-white/25 bg-[#070709]';

  const showEntityClassCol1 =
    (dossier.platform === 'telegram' ||
      dossier.platform === 'instagram' ||
      dossier.platform === 'facebook') &&
    dossier.createdAt === 'Not Public';

  return (
    <div className="space-y-6">
      {/* Top Identity, Optional Cover Banner & Avatar Row */}
      <div className="bg-[#0D0D11] border border-white/60 rounded-xl overflow-hidden">
        {dossier.bannerUrl && !bannerFailed ? (
          <div className="relative h-32 sm:h-40 w-full bg-[#070709] border-b border-white/25 overflow-hidden">
            <img
              src={dossier.bannerUrl}
              alt={`${dossier.displayName} cover banner`}
              referrerPolicy="no-referrer"
              onError={() => setBannerFailed(true)}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0D0D11] via-[#0D0D11]/25 to-transparent" />
          </div>
        ) : dossier.accentHex ? (
          <div
            className="h-3 w-full border-b border-white/15"
            style={{ backgroundColor: dossier.accentHex }}
          />
        ) : null}

        <div className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5 min-w-0">
            <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-xl border border-white/80 bg-[#070709] overflow-hidden shrink-0 flex items-center justify-center">
              {dossier.avatarUrl && !imgFailed ? (
                <img
                  src={dossier.avatarUrl}
                  alt={`${dossier.displayName} avatar`}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-10 h-10 text-neutral-500" aria-hidden="true" />
              )}
            </div>

            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight truncate">
                  {dossier.displayName}
                </h1>
                {dossier.verified && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--kur-accent)] shrink-0">
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>Verified</span>
                  </span>
                )}
                {dossier.selfVerified && (
                  <span
                    data-testid="self-verified-badge"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 shrink-0"
                  >
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    <span>Self-Verified (Steam OpenID)</span>
                  </span>
                )}
                <a
                  href={dossier.profileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-neutral-300 hover:text-[var(--kur-accent)] transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Open Profile</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-neutral-300">
                <span className="font-medium text-white">{platformLabel}</span>
                <span aria-hidden="true">·</span>
                <span>@{dossier.username}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">ID {dossier.id}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">
                  {dossier.createdAt === 'ID Required' || dossier.createdAt === 'Not Public'
                    ? `Created: ${dossier.createdAt}`
                    : `Created ${dossier.createdAt}`}
                </span>
                <span aria-hidden="true">·</span>
                <span>{dossier.onlineStatus}</span>
              </div>

              {dossier.platform === 'steam' && (
                dossier.currentGame ? (
                  <div
                    data-testid="steam-current-game"
                    className="p-3 bg-[#070709] border border-emerald-400/70 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 max-w-2xl"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {dossier.currentGame.logoUrl && !gameLogoFailed ? (
                        <img
                          src={dossier.currentGame.logoUrl}
                          alt={dossier.currentGame.name}
                          referrerPolicy="no-referrer"
                          onError={() => setGameLogoFailed(true)}
                          className="w-20 h-9 rounded-md border border-white/25 object-cover shrink-0 bg-[#121218]"
                        />
                      ) : (
                        <div className="w-10 h-9 rounded-md border border-white/25 bg-[#121218] shrink-0 flex items-center justify-center">
                          <Gamepad2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
                          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" aria-hidden="true" />
                          <span>Currently Playing on Steam</span>
                          {dossier.currentGame.isNonSteam && (
                            <span className="text-[11px] font-medium text-neutral-400">
                              · Non-Steam Game
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-semibold text-white truncate">
                          {dossier.currentGame.name}
                        </div>
                        {dossier.currentGame.richPresence && (
                          <div className="text-xs text-neutral-300 truncate">
                            {dossier.currentGame.richPresence}
                          </div>
                        )}
                      </div>
                    </div>
                    {dossier.currentGame.storeUrl && (
                      <a
                        href={dossier.currentGame.storeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-neutral-300 hover:text-[var(--kur-accent)] transition-colors whitespace-nowrap shrink-0"
                      >
                        <span>Store Page</span>
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                ) : (
                  <div
                    data-testid="steam-not-playing"
                    className="px-3 py-2 bg-[#070709] border border-white/25 rounded-lg inline-flex flex-wrap items-center gap-2 text-xs text-neutral-300"
                  >
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        dossier.onlineStatus.toLowerCase() === 'online'
                          ? 'bg-emerald-400'
                          : 'bg-neutral-500'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="font-medium text-white">Not Playing a Game</span>
                    <span className="text-neutral-500" aria-hidden="true">·</span>
                    <span>
                      {dossier.privacy.profilePrivate
                        ? 'Activity Hidden (Private Profile)'
                        : dossier.onlineStatus}
                    </span>
                  </div>
                )
              )}

              <p className="text-sm text-neutral-300 leading-relaxed max-w-2xl whitespace-pre-line">
                {dossier.bio}
              </p>

              {dossier.lookupResolutionNote && (
                <div className="p-3 bg-[#070709] border border-white/25 rounded-lg text-xs text-neutral-300 max-w-2xl leading-relaxed">
                  {dossier.lookupResolutionNote}
                </div>
              )}
            </div>
          </div>

          {/* Verdict Summary Box */}
          <div className={`p-4 bg-[#070709] border rounded-xl shrink-0 min-w-[230px] ${riskColorClass}`}>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-neutral-300">
                {isSocial ? 'Scam Rate' : 'Cheater Risk'}
              </span>
              <RiskIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-3">
              <span className="font-display text-xl font-bold">{dossier.forensics.level}</span>
              <span className="font-mono-tabular text-sm font-semibold">
                {dossier.forensics.score} / 100
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                onAskAiPrompt(
                  isSocial
                    ? 'Run a deep scam rate, impersonation, authenticity, origin, and contacts audit on this social media account using all available forensic signals.'
                    : 'Run a deep cheater, smurf, authenticity, origin, and contacts audit on this account using all available forensic signals.',
                )
              }
              className="mt-3 w-full px-3 py-1.5 text-xs font-semibold bg-white text-black rounded-md hover:bg-[var(--kur-accent)] transition-colors cursor-pointer"
            >
              {isSocial ? 'Ask AI to Audit Scam Rate' : 'Ask AI to Audit Risk'}
            </button>
          </div>
        </div>
      </div>

      {/* 4-Column Key Telemetry Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-4 bg-[#0D0D11] border border-white/40 rounded-xl">
          <div className="text-xs text-neutral-400">
            {showEntityClassCol1 ? 'Entity Classification' : 'Account Age'}
          </div>
          <div className="mt-1 font-display text-2xl font-bold text-white font-mono-tabular">
            {dossier.createdAt === 'ID Required'
              ? 'ID Required'
              : showEntityClassCol1
                ? dossier.entityKind || 'Profile'
                : `${dossier.accountAgeYears.toFixed(1)} yrs`}
          </div>
          <div className="mt-1 text-xs text-neutral-400 font-mono-tabular">
            {dossier.createdAt === 'ID Required'
              ? 'Supply Snowflake ID for exact date'
              : showEntityClassCol1
                ? `${platformLabel} hides signup dates`
                : `Est. ${dossier.createdAt}`}
          </div>
        </div>

        <div className="p-4 bg-[#0D0D11] border border-white/40 rounded-xl">
          <div className="text-xs text-neutral-400">
            {dossier.platform === 'roblox'
              ? 'Social & Favorites'
              : dossier.platform === 'telegram'
                ? 'Audience & Reach'
                : dossier.platform === 'discord'
                  ? 'Lookup Depth'
                  : dossier.platform === 'instagram' || dossier.platform === 'facebook'
                    ? 'Followers & Posts'
                    : 'Playtime Hours'}
          </div>
          <div className="mt-1 font-display text-2xl font-bold text-white font-mono-tabular">
            {dossier.platform === 'roblox'
              ? `${dossier.friendsCount.toLocaleString()} Friends`
              : dossier.platform === 'telegram'
                ? dossier.subscribersOrMembersCount !== undefined
                  ? dossier.subscribersOrMembersCount.toLocaleString()
                  : dossier.entityKind || 'Public User'
                : dossier.platform === 'discord'
                  ? dossier.entityKind === 'Handle'
                    ? 'Handle Check'
                    : 'Snowflake Profile'
                  : dossier.platform === 'instagram' || dossier.platform === 'facebook'
                    ? dossier.followersCount !== undefined
                      ? dossier.followersCount.toLocaleString()
                      : 'Public'
                    : dossier.privacy.hoursPrivate
                      ? 'Private'
                      : `${dossier.totalHours.toLocaleString()}h`}
          </div>
          <div className="mt-1 text-xs text-neutral-400 font-mono-tabular">
            {dossier.platform === 'roblox'
              ? `${
                  dossier.followersCount !== undefined
                    ? `${dossier.followersCount.toLocaleString()} followers · `
                    : ''
                }${dossier.favoritedGames.length} favorited`
              : dossier.platform === 'telegram'
                ? `${dossier.posts?.length ?? 0} indexed posts · ${dossier.entityKind || 'User'}`
                : dossier.platform === 'discord'
                  ? dossier.discordClanTag
                    ? `Clan [${dossier.discordClanTag}] · ${dossier.badges.length} badges`
                    : `${dossier.badges.length} badges indexed`
                  : dossier.platform === 'instagram' || dossier.platform === 'facebook'
                    ? `${dossier.postsCount ?? dossier.posts?.length ?? 0} ${(dossier.postsCount ?? dossier.posts?.length ?? 0) === 1 ? 'post' : 'posts'}${
                        dossier.followingCount !== undefined
                          ? ` · ${dossier.followingCount.toLocaleString()} following`
                          : ''
                      }`
                    : `${dossier.recentHours2Wk}h in past 2 wks`}
          </div>
        </div>

        <div className="p-4 bg-[#0D0D11] border border-white/40 rounded-xl">
          <div className="text-xs text-neutral-400">Rarity Tier</div>
          <div className="mt-1 font-display text-2xl font-bold text-[var(--kur-accent)]">
            {dossier.rarity.tier}
          </div>
          <div className="mt-1 text-xs text-neutral-400 font-mono-tabular">
            {dossier.rarity.rareItemCount} rare assets · {dossier.badges.length} badges
          </div>
        </div>

        <div className="p-4 bg-[#0D0D11] border border-white/40 rounded-xl">
          <div className="text-xs text-neutral-400">
            {dossier.platform === 'telegram'
              ? 'Handle & Gifts Value'
              : dossier.platform === 'instagram' || dossier.platform === 'facebook'
                ? 'Origin & Contacts'
                : 'Inventory & Gifts'}
          </div>
          <div className="mt-1 font-display text-2xl font-bold text-white font-mono-tabular">
            {dossier.platform === 'instagram' || dossier.platform === 'facebook'
              ? dossier.countryOfOrigin && dossier.countryOfOrigin.confidence !== 'Unverified'
                ? dossier.countryOfOrigin.country
                : `${dossier.contacts?.length ?? 0} ${(dossier.contacts?.length ?? 0) === 1 ? 'Contact' : 'Contacts'}`
              : dossier.privacy.inventoryPrivate && dossier.inventory.length === 0
                ? dossier.platform === 'discord' && dossier.entityKind === 'Handle'
                  ? 'ID Required'
                  : 'Private'
                : `$${dossier.rarity.estimatedTotalUsd.toLocaleString()}`}
          </div>
          <div className="mt-1 text-xs text-neutral-400 font-mono-tabular truncate">
            {dossier.platform === 'roblox' && !dossier.privacy.inventoryPrivate
              ? `${dossier.rarity.estimatedRobuxRap.toLocaleString()} RAP`
              : dossier.platform === 'telegram' && dossier.fragmentTonPrice
                ? `${dossier.fragmentTonPrice.toLocaleString()} TON (${dossier.fragmentStatus || 'Fragment'})`
                : dossier.platform === 'telegram'
                  ? `${dossier.giftsProfile?.items.length ?? 0} ${(dossier.giftsProfile?.items.length ?? 0) === 1 ? 'gift' : 'gifts'} · ${dossier.fragmentStatus || 'Off-chain'}`
                  : dossier.platform === 'instagram' || dossier.platform === 'facebook'
                    ? `${dossier.contacts?.length ?? 0} ${(dossier.contacts?.length ?? 0) === 1 ? 'contact' : 'contacts'} · ${dossier.groups?.length ?? 0} ${(dossier.groups?.length ?? 0) === 1 ? 'group' : 'groups'}`
                    : `${dossier.inventory.length} scanned items`}
          </div>
        </div>
      </div>

      {/* Account Summary & Forensic Explanation */}
      {(dossier.summaryNarrative || dossier.accountExplanation) && (
        <section
          data-testid="account-summary-explanation"
          className="p-5 bg-[#0D0D11] border border-white/50 rounded-xl space-y-4"
        >
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/20">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-white">
                Account Summary &amp; Explanation
              </h2>
            </div>
            <span className="text-xs text-neutral-400 font-mono-tabular">
              {platformLabel} · Trust Only Them
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 bg-[#070709] border border-white/25 rounded-lg space-y-1.5">
              <div className="text-xs font-semibold text-[var(--kur-accent)] uppercase tracking-wide">
                Executive Dossier Summary
              </div>
              <p className="text-sm text-neutral-200 leading-relaxed">
                {dossier.summaryNarrative}
              </p>
            </div>
            <div className="p-4 bg-[#070709] border border-white/25 rounded-lg space-y-1.5">
              <div className="text-xs font-semibold text-neutral-300 uppercase tracking-wide">
                Platform Telemetry Explanation
              </div>
              <p className="text-sm text-neutral-300 leading-relaxed">
                {dossier.accountExplanation}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* All Available Public Telemetry & Attributes */}
      {dossier.extraDetails && dossier.extraDetails.length > 0 && (
        <section
          data-testid="all-public-info-section"
          className="p-5 bg-[#0D0D11] border border-white/50 rounded-xl space-y-4"
        >
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/20">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-white">
                All Available Public Telemetry
              </h2>
            </div>
            <span className="text-xs font-mono-tabular text-neutral-400">
              {dossier.extraDetails.length} public attributes
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {dossier.extraDetails.map((detail) => (
              <div
                key={detail.label}
                className="p-3 bg-[#070709] border border-white/20 rounded-lg min-w-0"
              >
                <div className="text-[11px] font-medium text-neutral-400 truncate">
                  {detail.label}
                </div>
                {detail.url ? (
                  <a
                    href={detail.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex items-center gap-1.5 text-xs sm:text-sm font-mono-tabular font-semibold text-[var(--kur-accent)] hover:underline max-w-full truncate"
                  >
                    <span className="truncate">{detail.value}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                  </a>
                ) : (
                  <div className="mt-1 text-xs sm:text-sm font-mono-tabular font-semibold text-white break-words">
                    {detail.value}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Origin, Contacts & Groups Intelligence Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Country of Origin */}
        <section
          data-testid="country-of-origin-card"
          className="p-5 bg-[#0D0D11] border border-white/45 rounded-xl flex flex-col justify-between space-y-3"
        >
          <div>
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/20">
              <div className="flex items-center gap-2">
                <Globe2 className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-white">
                  Country of Origin
                </h2>
              </div>
              <span
                className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${originBadgeClass}`}
              >
                {dossier.countryOfOrigin?.confidence || 'Unverified'}
              </span>
            </div>
            <div className="mt-3 font-display text-xl font-bold text-white">
              {dossier.countryOfOrigin?.country || 'Unverified (Not Public)'}
            </div>
            {dossier.countryOfOrigin?.regionOrCity &&
              dossier.countryOfOrigin.regionOrCity !== dossier.countryOfOrigin.country && (
                <div className="mt-1 text-xs font-mono-tabular text-[var(--kur-accent)]">
                  Region / City: {dossier.countryOfOrigin.regionOrCity}
                </div>
              )}
            <p className="mt-2 text-xs text-neutral-400 leading-relaxed">
              {dossier.countryOfOrigin?.evidence ||
                'No explicit country, location tag, flag, or script clue exposed publicly.'}
            </p>
          </div>
        </section>

        {/* Extracted Public Contacts */}
        <section
          data-testid="contacts-card"
          className="p-5 bg-[#0D0D11] border border-white/45 rounded-xl flex flex-col space-y-3"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/20">
            <div className="flex items-center gap-2">
              <Link2 className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-white">
                Contacts &amp; Links
              </h2>
            </div>
            <span className="text-xs font-mono-tabular text-neutral-400">
              {dossier.contacts?.length ?? 0} found
            </span>
          </div>

          {dossier.contacts && dossier.contacts.length > 0 ? (
            <ul className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {dossier.contacts.slice(0, 8).map((ct) => (
                <li
                  key={ct.id}
                  className="p-2.5 bg-[#070709] border border-white/25 rounded-lg flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] text-neutral-400">{ct.label}</div>
                    <div className="text-xs font-mono-tabular font-semibold text-white truncate">
                      {ct.value}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {ct.type === 'handle' &&
                      onInspectQuery &&
                      (dossier.platform === 'telegram' ||
                        dossier.platform === 'instagram' ||
                        dossier.platform === 'facebook') && (
                        <button
                          type="button"
                          onClick={() => onInspectQuery(ct.value, dossier.platform)}
                          className="px-2 py-1 text-[11px] font-semibold bg-white text-black rounded hover:bg-[var(--kur-accent)] transition-colors cursor-pointer"
                        >
                          Scan
                        </button>
                      )}
                    {ct.url && (
                      <a
                        href={ct.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open contact ${ct.value}`}
                        className="p-1 text-neutral-400 hover:text-[var(--kur-accent)] transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-neutral-400 leading-relaxed">
              No public emails, cross-platform URLs, or @handle contacts were detected in public
              profile bios or recent posts.
            </p>
          )}
        </section>

        {/* Groups & Affiliations */}
        <section
          data-testid="groups-card"
          className="p-5 bg-[#0D0D11] border border-white/45 rounded-xl flex flex-col space-y-3"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/20">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-white">
                Groups &amp; Affiliations
              </h2>
            </div>
            <span className="text-xs font-mono-tabular text-neutral-400">
              {dossier.groups?.length ?? 0} listed
            </span>
          </div>

          {dossier.groups && dossier.groups.length > 0 ? (
            <ul className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {dossier.groups.slice(0, 8).map((grp) => (
                <li
                  key={grp.id}
                  className="p-2.5 bg-[#070709] border border-white/25 rounded-lg flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">{grp.name}</div>
                    <div className="text-[11px] text-neutral-400 truncate font-mono-tabular">
                      {grp.role}
                      {grp.memberCount !== undefined
                        ? ` · ${grp.memberCount.toLocaleString()} members`
                        : ''}
                    </div>
                  </div>
                  {grp.url && (
                    <a
                      href={grp.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open group ${grp.name}`}
                      className="p-1 text-neutral-400 hover:text-[var(--kur-accent)] transition-colors shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-neutral-400 leading-relaxed">
              {dossier.platform === 'discord'
                ? 'Discord hides server lists publicly without OAuth; only primary Guild Clan Tags appear when equipped.'
                : 'No public groups, forwarded channels, or organizations exposed on this profile.'}
            </p>
          )}
        </section>
      </div>

      {/* Gifts & Collectibles Profile (when social / present) */}
      {(isSocial || (dossier.giftsProfile && dossier.giftsProfile.items.length > 0)) && (
        <section
          data-testid="gifts-profile-section"
          className="p-5 bg-[#0D0D11] border border-white/45 rounded-xl space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/20">
            <div className="flex items-center gap-2">
              <Gift className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-white">
                Gifts &amp; Collectibles Profile
              </h2>
            </div>
            <span className="text-xs font-mono-tabular text-neutral-400">
              {dossier.giftsProfile?.items.length ?? 0} verified items
            </span>
          </div>

          <p className="text-xs text-neutral-300 leading-relaxed">
            {dossier.giftsProfile?.summary ||
              'No public collectible gifts or profile shop cosmetics detected.'}
          </p>

          {dossier.giftsProfile && dossier.giftsProfile.items.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {dossier.giftsProfile.items.map((gift) => (
                <div
                  key={gift.id}
                  className="p-3 bg-[#070709] border border-[var(--kur-accent)]/60 rounded-lg flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {gift.iconUrl && !failedGiftMedia[gift.id] ? (
                      <img
                        src={gift.iconUrl}
                        alt={gift.name}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedGiftMedia((prev) => ({ ...prev, [gift.id]: true }))
                        }
                        className="w-10 h-10 rounded-md object-cover border border-white/25 shrink-0 bg-[#121218]"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-md border border-white/25 bg-[#121218] shrink-0 flex items-center justify-center">
                        <Gift className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">{gift.name}</div>
                      <div className="text-[11px] text-neutral-400 truncate">{gift.type}</div>
                      <div className="text-[11px] font-mono-tabular text-[var(--kur-accent)]">
                        {gift.valueLabel}
                      </div>
                    </div>
                  </div>
                  {gift.url && (
                    <a
                      href={gift.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open gift ${gift.name}`}
                      className="p-1 text-neutral-400 hover:text-[var(--kur-accent)] transition-colors shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Recent Public Posts & Live Activity Preview */}
      {isSocial && (
        <section
          data-testid="recent-posts-section"
          className="p-5 bg-[#0D0D11] border border-white/45 rounded-xl space-y-4"
        >
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/20">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-white">
                Recent Public Posts &amp; Live Activity
              </h2>
            </div>
            <span className="text-xs font-mono-tabular text-neutral-400">
              {dossier.posts?.length ?? 0} indexed
            </span>
          </div>

          {dossier.posts && dossier.posts.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {dossier.posts.slice(0, 4).map((post) => (
                <article
                  key={post.id}
                  className="p-3.5 bg-[#070709] border border-white/25 rounded-xl flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-400 font-mono-tabular">
                      <span>{post.sourceLabel || platformLabel}</span>
                      <span>
                        {[
                          post.publishedAt,
                          post.views ? `${post.views} views` : undefined,
                          post.likes ? `${post.likes} likes` : undefined,
                          post.comments ? `${post.comments} comments` : undefined,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Public Feed'}
                      </span>
                    </div>
                    {post.mediaUrl && !failedPostMedia[post.id] && (
                      <div className="h-32 w-full rounded-lg overflow-hidden border border-white/15 bg-[#121218]">
                        <img
                          src={post.mediaUrl}
                          alt="Post media preview"
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedPostMedia((prev) => ({ ...prev, [post.id]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <p className="text-xs text-neutral-200 leading-relaxed line-clamp-4 whitespace-pre-line">
                      {post.text}
                    </p>
                  </div>

                  {post.url && (
                    <a
                      href={post.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--kur-accent)] hover:underline self-start"
                    >
                      <span>View Source Post</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <p className="text-xs text-neutral-400 leading-relaxed">
              No public timeline posts or active rich-presence streams are exposed on this profile.
            </p>
          )}
        </section>
      )}

      {/* Two-Column Forensic Breakdown: Cheater Signals & Rarity Valuation */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
        {/* Cheater & Ban Signals */}
        <section className="p-5 bg-[#0D0D11] border border-white/45 rounded-xl flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/20">
              <h2 className="font-display text-lg font-semibold text-white">
                {isSocial ? 'Scam Rate & Authenticity Forensics' : 'Cheater & Ban Forensics'}
              </h2>
              <span className="text-xs text-neutral-400 font-mono-tabular">
                {dossier.forensics.signals.length} signals
              </span>
            </div>

            <p className="mt-3 text-sm text-neutral-300">{dossier.forensics.summary}</p>

            {/* Explicit Ban Matrix */}
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border-y border-white/15 py-3">
              {dossier.platform === 'steam' ? (
                <>
                  <div>
                    <div className="text-neutral-400">VAC Bans</div>
                    <div
                      className={`mt-0.5 font-mono-tabular font-semibold ${
                        dossier.bans.vacBanned ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {dossier.bans.vacBanned
                        ? `${dossier.bans.vacBanCount || 1} Active${
                            dossier.bans.daysSinceLastBan !== null
                              ? ` (${dossier.bans.daysSinceLastBan}d)`
                              : ''
                          }`
                        : 'None'}
                    </div>
                  </div>
                  <div>
                    <div className="text-neutral-400">Game Bans</div>
                    <div
                      className={`mt-0.5 font-mono-tabular font-semibold ${
                        dossier.bans.gameBanCount > 0 ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {dossier.bans.gameBanCount > 0 ? `${dossier.bans.gameBanCount} Recorded` : 'None'}
                    </div>
                  </div>
                  <div>
                    <div className="text-neutral-400">Trade Status</div>
                    <div
                      className={`mt-0.5 font-semibold ${
                        dossier.bans.tradeBanned ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {dossier.bans.tradeBanned ? 'Banned' : 'In Good Standing'}
                    </div>
                  </div>
                  <div>
                    <div className="text-neutral-400">Community</div>
                    <div
                      className={`mt-0.5 font-semibold ${
                        dossier.bans.communityBanned ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {dossier.bans.communityBanned ? 'Flagged' : 'Clean'}
                    </div>
                  </div>
                </>
              ) : dossier.platform === 'roblox' ? (
                <>
                  <div>
                    <div className="text-neutral-400">Account Status</div>
                    <div
                      className={`mt-0.5 font-semibold ${
                        dossier.bans.robloxBanned ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {dossier.bans.robloxBanned ? 'Moderated' : 'Active'}
                    </div>
                  </div>
                  <div>
                    <div className="text-neutral-400">Inventory Access</div>
                    <div
                      className={`mt-0.5 font-semibold ${
                        dossier.privacy.inventoryPrivate ? 'text-amber-400' : 'text-emerald-400'
                      }`}
                    >
                      {dossier.privacy.inventoryPrivate ? 'Private' : 'Public'}
                    </div>
                  </div>
                  <div>
                    <div className="text-neutral-400">Friends Network</div>
                    <div className="mt-0.5 font-mono-tabular font-semibold text-white">
                      {dossier.friendsCount.toLocaleString()} Listed
                    </div>
                  </div>
                  <div>
                    <div className="text-neutral-400">Platform Flag</div>
                    <div
                      className={`mt-0.5 font-semibold ${
                        dossier.bans.robloxBanned ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {dossier.bans.robloxBanned ? 'Flagged' : 'Clean'}
                    </div>
                  </div>
                </>
              ) : dossier.platform === 'telegram' ? (
                <>
                  <div>
                    <div className="text-neutral-400">Entity Type</div>
                    <div className="mt-0.5 font-semibold text-white">
                      {dossier.entityKind || 'User'}
                    </div>
                  </div>
                  <div>
                    <div className="text-neutral-400">Verification</div>
                    <div
                      className={`mt-0.5 font-semibold ${
                        dossier.verified ? 'text-[var(--kur-accent)]' : 'text-neutral-300'
                      }`}
                    >
                      {dossier.verified ? 'Verified' : 'Standard'}
                    </div>
                  </div>
                  <div>
                    <div className="text-neutral-400">Fragment TON</div>
                    <div className="mt-0.5 font-mono-tabular font-semibold text-white">
                      {dossier.fragmentStatus || 'Off-Chain'}
                    </div>
                  </div>
                  <div>
                    <div className="text-neutral-400">Public Preview</div>
                    <div
                      className={`mt-0.5 font-semibold ${
                        dossier.privacy.profilePrivate ? 'text-amber-400' : 'text-emerald-400'
                      }`}
                    >
                      {dossier.privacy.profilePrivate ? 'Minimal' : 'Open'}
                    </div>
                  </div>
                </>
              ) : dossier.platform === 'instagram' || dossier.platform === 'facebook' ? (
                <>
                  <div>
                    <div className="text-neutral-400">Entity Type</div>
                    <div className="mt-0.5 font-semibold text-white">
                      {dossier.entityKind || 'User'}
                    </div>
                  </div>
                  <div>
                    <div className="text-neutral-400">Verification</div>
                    <div
                      className={`mt-0.5 font-semibold ${
                        dossier.verified ? 'text-[var(--kur-accent)]' : 'text-neutral-300'
                      }`}
                    >
                      {dossier.verified ? 'Verified' : 'Standard'}
                    </div>
                  </div>
                  <div>
                    <div className="text-neutral-400">Followers</div>
                    <div className="mt-0.5 font-mono-tabular font-semibold text-white">
                      {dossier.followersCount !== undefined
                        ? dossier.followersCount.toLocaleString()
                        : 'Not Public'}
                    </div>
                  </div>
                  <div>
                    <div className="text-neutral-400">Posts Indexed</div>
                    <div className="mt-0.5 font-mono-tabular font-semibold text-white">
                      {dossier.postsCount ?? dossier.posts?.length ?? 0}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <div className="text-neutral-400">Handle Claim</div>
                    <div className="mt-0.5 font-semibold text-emerald-400">Registered</div>
                  </div>
                  <div>
                    <div className="text-neutral-400">Snowflake Age</div>
                    <div className="mt-0.5 font-mono-tabular font-semibold text-white">
                      {dossier.createdAt}
                    </div>
                  </div>
                  <div>
                    <div className="text-neutral-400">Badges Indexed</div>
                    <div className="mt-0.5 font-mono-tabular font-semibold text-white">
                      {dossier.badges.length}
                    </div>
                  </div>
                  <div>
                    <div className="text-neutral-400">Profile Access</div>
                    <div
                      className={`mt-0.5 font-semibold ${
                        dossier.entityKind === 'Handle' ? 'text-amber-400' : 'text-emerald-400'
                      }`}
                    >
                      {dossier.entityKind === 'Handle' ? 'Username Only' : 'Snowflake API'}
                    </div>
                  </div>
                </>
              )}
            </div>

            <ThreatRadarChart dossier={dossier} />

            <ul className="mt-4 space-y-3">
              {dossier.forensics.signals.map((sig) => {
                const sigIcon =
                  sig.severity === 'critical' ? (
                    <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                  ) : sig.severity === 'caution' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                  );

                return (
                  <li key={sig.id} className="flex items-start gap-3 pb-3 border-b border-white/10 last:border-b-0 last:pb-0">
                    {sigIcon}
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-white">{sig.label}</div>
                      <div className="text-xs text-neutral-400 mt-0.5">{sig.detail}</div>
                    </div>
                    {sig.weight > 0 && (
                      <span className="font-mono-tabular text-xs font-semibold text-neutral-300 shrink-0">
                        +{sig.weight}
                      </span>
                    )}
                  </li>
                );
              })}
              {dossier.forensics.signals.length === 0 && (
                <li className="text-sm text-neutral-400">
                  No risk anomalies flagged across public profile records.
                </li>
              )}
            </ul>
          </div>
        </section>

        {/* Rarity & OG Milestones */}
        <section className="p-5 bg-[#0D0D11] border border-white/45 rounded-xl flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/20">
              <h2 className="font-display text-lg font-semibold text-white">
                OG Rarity &amp; Milestones
              </h2>
              <span className="text-xs font-semibold text-[var(--kur-accent)]">{dossier.rarity.tier}</span>
            </div>

            <p className="mt-3 text-sm text-neutral-300">{dossier.rarity.summary}</p>

            <div className="mt-4 space-y-2.5">
              <div className="text-xs font-medium text-neutral-400">Verified Milestones</div>
              {dossier.rarity.ogMilestones.length > 0 ? (
                <ul className="space-y-2">
                  {dossier.rarity.ogMilestones.map((milestone) => (
                    <li
                      key={milestone}
                      className="flex items-center gap-2.5 text-sm text-white py-1.5 border-b border-white/10 last:border-b-0"
                    >
                      <Award className="w-4 h-4 text-[var(--kur-accent)] shrink-0" aria-hidden="true" />
                      <span>{milestone}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-neutral-400">
                  No rare legacy milestones or high-value collectibles recorded yet.
                </p>
              )}
            </div>

            {dossier.badges.length > 0 && (
              <div className="mt-5 pt-4 border-t border-white/15">
                <div className="text-xs font-medium text-neutral-400 mb-2">
                  Profile Badges &amp; Honors
                </div>
                <div className="text-xs text-neutral-200 leading-relaxed">
                  {dossier.badges.join(' · ')}
                </div>
              </div>
            )}
          </div>

          <div className="mt-5 pt-4 border-t border-white/15 flex items-center justify-between gap-3">
            <span className="text-xs text-neutral-400">Want a rarity &amp; market appraisal?</span>
            <button
              type="button"
              onClick={() =>
                onAskAiPrompt(
                  'Estimate the OG rarity and collector appeal of this account based on its creation year, badges, and top inventory assets.',
                )
              }
              className="px-3.5 py-1.5 text-xs font-semibold border border-white/70 text-white rounded-md hover:bg-white hover:text-black transition-colors cursor-pointer"
            >
              Appraise with AI
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
