import { useMemo, useState } from 'react';
import { Clock, ExternalLink, Gamepad2, Lock, MessageSquare, Search, Star } from 'lucide-react';
import { filterAndSortGames } from '../utils/accountForensics';
import type { AccountDossier, Platform } from '../types/account';

interface HoursGamesPanelProps {
  dossier: AccountDossier;
}

const PLATFORM_NAMES: Record<Platform, string> = {
  steam: 'Steam',
  roblox: 'Roblox',
  telegram: 'Telegram',
  discord: 'Discord',
  instagram: 'Instagram',
  facebook: 'Facebook',
};

export function HoursGamesPanel({ dossier }: HoursGamesPanelProps) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'hours-desc' | 'recent-desc' | 'name'>('hours-desc');
  const [failedMedia, setFailedMedia] = useState<Record<string, boolean>>({});

  const filteredGames = useMemo(
    () => filterAndSortGames(dossier.games, search, sortBy),
    [dossier.games, search, sortBy],
  );

  const isSocialPlatform =
    dossier.platform === 'telegram' ||
    dossier.platform === 'discord' ||
    dossier.platform === 'instagram' ||
    dossier.platform === 'facebook';

  const platformPretty = PLATFORM_NAMES[dossier.platform];

  if (isSocialPlatform) {
    const posts = dossier.posts ?? [];
    const filteredPosts = search.trim()
      ? posts.filter(
          (p) =>
            p.text.toLowerCase().includes(search.toLowerCase()) ||
            (p.sourceLabel || '').toLowerCase().includes(search.toLowerCase()),
        )
      : posts;

    return (
      <div className="space-y-6">
        {/* Top Social Feed Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 bg-[#0D0D11] border border-white/45 rounded-xl">
            <div className="text-xs text-neutral-400">Public Posts Indexed</div>
            <div className="mt-1 font-display text-2xl font-bold text-white font-mono-tabular">
              {(dossier.postsCount ?? posts.length).toLocaleString()}
            </div>
          </div>
          <div className="p-4 bg-[#0D0D11] border border-white/45 rounded-xl">
            <div className="text-xs text-neutral-400">Audience / Reach</div>
            <div className="mt-1 font-display text-2xl font-bold text-[var(--kur-accent)] font-mono-tabular">
              {dossier.subscribersOrMembersCount !== undefined
                ? dossier.subscribersOrMembersCount.toLocaleString()
                : dossier.followersCount !== undefined
                  ? dossier.followersCount.toLocaleString()
                  : dossier.entityKind || 'Public'}
            </div>
          </div>
          <div className="p-4 bg-[#0D0D11] border border-white/45 rounded-xl">
            <div className="text-xs text-neutral-400">Origin Indicator</div>
            <div className="mt-1 font-display text-xl font-bold text-white truncate">
              {dossier.countryOfOrigin?.country || 'Unverified'}
            </div>
          </div>
        </div>

        {/* Full Posts & Live Activity Feed */}
        <section className="p-5 bg-[#0D0D11] border border-white/50 rounded-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/20">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-white">
                {platformPretty} Public Posts &amp; Live Activity
              </h2>
            </div>

            {posts.length > 0 && (
              <div className="relative">
                <label htmlFor="posts-filter" className="sr-only">
                  Filter posts
                </label>
                <Search
                  className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="posts-filter"
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter posts..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-[#070709] text-white border border-white/40 rounded-lg focus:outline-none focus:border-[var(--kur-accent)]"
                />
              </div>
            )}
          </div>

          {filteredPosts.length === 0 ? (
            <div className="p-5 bg-[#070709] border border-white/25 rounded-lg flex items-start gap-3">
              <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="text-sm text-neutral-300 leading-relaxed">
                {posts.length === 0
                  ? `No public timeline posts or live Lanyard activity streams were exposed on this ${platformPretty} profile.`
                  : 'No indexed posts match your current search filter.'}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredPosts.map((post) => (
                <article
                  key={post.id}
                  className="p-4 bg-[#070709] border border-white/30 rounded-xl flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-neutral-400 font-mono-tabular">
                      <span>{post.sourceLabel || `${platformPretty} Post`}</span>
                      <span>
                        {[post.publishedAt, post.views ? `${post.views} views` : undefined]
                          .filter(Boolean)
                          .join(' · ') || 'Public'}
                      </span>
                    </div>
                    {post.mediaUrl && !failedMedia[post.id] && (
                      <div className="h-44 w-full rounded-lg overflow-hidden border border-white/20 bg-[#121218]">
                        <img
                          src={post.mediaUrl}
                          alt="Post media attachment"
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={() => setFailedMedia((prev) => ({ ...prev, [post.id]: true }))}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <p className="text-sm text-neutral-200 leading-relaxed whitespace-pre-line">
                      {post.text}
                    </p>
                  </div>

                  {post.url && (
                    <a
                      href={post.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-[var(--kur-accent)] hover:underline self-start"
                    >
                      <span>Open Original Post</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  const isNonGameHoursPlatform = dossier.platform === 'roblox';

  return (
    <div className="space-y-6">
      {dossier.platform === 'steam' && dossier.currentGame && (
        <div className="p-4 bg-[#0D0D11] border border-emerald-400/70 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-emerald-400">
                Currently Playing on Steam
              </div>
              <div className="text-sm font-semibold text-white truncate">
                {dossier.currentGame.name}
                {dossier.currentGame.richPresence
                  ? ` — ${dossier.currentGame.richPresence}`
                  : ''}
              </div>
            </div>
          </div>
          {dossier.currentGame.storeUrl && (
            <a
              href={dossier.currentGame.storeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-neutral-300 hover:text-[var(--kur-accent)] transition-colors whitespace-nowrap shrink-0"
            >
              <span>View on Steam</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      )}

      {/* Top Playtime Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 bg-[#0D0D11] border border-white/45 rounded-xl">
          <div className="text-xs text-neutral-400">Total Logged Hours</div>
          <div className="mt-1 font-display text-2xl font-bold text-white font-mono-tabular">
            {isNonGameHoursPlatform
              ? `N/A (${platformPretty})`
              : dossier.privacy.hoursPrivate
                ? 'Private'
                : `${dossier.totalHours.toLocaleString()} hrs`}
          </div>
        </div>
        <div className="p-4 bg-[#0D0D11] border border-white/45 rounded-xl">
          <div className="text-xs text-neutral-400">Past 2 Weeks Velocity</div>
          <div className="mt-1 font-display text-2xl font-bold text-[var(--kur-accent)] font-mono-tabular">
            {isNonGameHoursPlatform
              ? 'N/A'
              : dossier.privacy.hoursPrivate
                ? 'Private'
                : `${dossier.recentHours2Wk.toLocaleString()} hrs`}
          </div>
        </div>
        <div className="p-4 bg-[#0D0D11] border border-white/45 rounded-xl">
          <div className="text-xs text-neutral-400">Favorited Experiences</div>
          <div className="mt-1 font-display text-2xl font-bold text-white font-mono-tabular">
            {dossier.favoritedGames.length}
          </div>
        </div>
      </div>

      {/* Favorited Games Showcase */}
      <section className="p-5 bg-[#0D0D11] border border-white/50 rounded-xl space-y-4">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/20">
          <div className="flex items-center gap-2">
            <Star className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-white">Favorited Games</h2>
          </div>
          <span className="text-xs text-neutral-400 font-mono-tabular">
            {dossier.favoritedGames.length} pinned
          </span>
        </div>

        {dossier.favoritedGames.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {dossier.favoritedGames.map((fav) => (
              <div
                key={fav.id}
                className="p-3.5 bg-[#070709] border border-white/35 hover:border-white rounded-xl flex items-center gap-3.5 transition-colors"
              >
                <div className="w-12 h-12 rounded-lg border border-white/30 bg-[#121218] overflow-hidden shrink-0 flex items-center justify-center">
                  {fav.iconUrl ? (
                    <img
                      src={fav.iconUrl}
                      alt={fav.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Gamepad2 className="w-5 h-5 text-neutral-400" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-white truncate">{fav.name}</div>
                  <div className="text-xs text-neutral-400 truncate">
                    {fav.creator || 'Creator'}
                    {fav.hoursPlayed !== undefined ? ` · ${fav.hoursPlayed.toLocaleString()}h` : ''}
                    {fav.visits !== undefined
                      ? ` · ${(fav.visits / 1_000_000).toFixed(1)}M visits`
                      : ''}
                  </div>
                </div>
                {fav.url && (
                  <a
                    href={fav.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${fav.name}`}
                    className="p-1.5 text-neutral-400 hover:text-[var(--kur-accent)] transition-colors shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-neutral-400">
            No public favorited games found on this profile.
          </p>
        )}
      </section>

      {/* Full Playtime Table */}
      <section className="p-5 bg-[#0D0D11] border border-white/50 rounded-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/20">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-white" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-white">Game Hours Breakdown</h2>
          </div>

          {dossier.games.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <label htmlFor="games-filter" className="sr-only">
                  Filter games
                </label>
                <Search
                  className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="games-filter"
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter games..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-[#070709] text-white border border-white/40 rounded-lg focus:outline-none focus:border-[var(--kur-accent)]"
                />
              </div>
              <select
                aria-label="Sort games by"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'hours-desc' | 'recent-desc' | 'name')}
                className="px-3 py-1.5 text-xs bg-[#070709] text-white border border-white/40 rounded-lg focus:outline-none focus:border-[var(--kur-accent)] cursor-pointer"
              >
                <option value="hours-desc">Most Total Hours</option>
                <option value="recent-desc">Most Recent (2 Wks)</option>
                <option value="name">Alphabetical</option>
              </select>
            </div>
          )}
        </div>

        {isNonGameHoursPlatform ? (
          <div className="p-4 bg-[#070709] border border-white/25 rounded-lg flex items-start gap-3">
            <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-sm text-neutral-300">
              Roblox does not publish per-experience playtime hours in its public API. Favorited
              experiences, badges, and collectibles above remain fully inspectable.
            </div>
          </div>
        ) : dossier.privacy.hoursPrivate && dossier.games.length === 0 ? (
          <div className="p-4 bg-[#070709] border border-white/25 rounded-lg flex items-start gap-3">
            <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-sm text-neutral-300">
              This Steam user has set their Game Details privacy setting to Private or Friends-Only.
            </div>
          </div>
        ) : filteredGames.length === 0 ? (
          <p className="text-sm text-neutral-400">No games match your current filter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/25 text-xs text-neutral-400">
                  <th className="py-2.5 pr-4 font-medium">Game Title</th>
                  <th className="py-2.5 px-4 font-medium text-right">Total Hours</th>
                  <th className="py-2.5 px-4 font-medium text-right">Last 2 Weeks</th>
                  <th className="py-2.5 pl-4 font-medium text-right">Share</th>
                </tr>
              </thead>
              <tbody>
                {filteredGames.map((game) => {
                  const pct =
                    dossier.totalHours > 0
                      ? Math.min(100, Math.round((game.hoursTotal / dossier.totalHours) * 100))
                      : 0;
                  const isPlayingNow =
                    dossier.platform === 'steam' &&
                    Boolean(dossier.currentGame) &&
                    ((dossier.currentGame?.appId && game.id === dossier.currentGame.appId) ||
                      game.name.toLowerCase() === dossier.currentGame?.name.toLowerCase());
                  return (
                    <tr
                      key={game.id}
                      className="border-b border-white/10 hover:bg-white/[0.04] transition-colors h-11"
                    >
                      <td className="py-2 pr-4 text-sm font-medium text-white">
                        <div className="flex flex-wrap items-center gap-2">
                          <span>{game.name}</span>
                          {isPlayingNow && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
                              <span>Playing Now</span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-4 text-sm text-right font-mono-tabular text-white">
                        {game.hoursTotal.toLocaleString()}h
                      </td>
                      <td className="py-2 px-4 text-sm text-right font-mono-tabular text-[var(--kur-accent)]">
                        {game.hoursRecent2Wk > 0 ? `${game.hoursRecent2Wk.toLocaleString()}h` : '0h'}
                      </td>
                      <td className="py-2 pl-4 text-xs text-right font-mono-tabular text-neutral-400">
                        {pct}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
