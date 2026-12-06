import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, ExternalLink, Layers, Link2, Lock, Search, Users } from 'lucide-react';
import type { AccountDossier, Platform } from '../types/account';

interface FriendsPanelProps {
  dossier: AccountDossier;
  onInspectFriend: (query: string, platform: Platform) => Promise<void>;
}

const PLATFORM_NAMES: Record<Platform, string> = {
  steam: 'Steam',
  roblox: 'Roblox',
  telegram: 'Telegram',
  discord: 'Discord',
  instagram: 'Instagram',
  facebook: 'Facebook',
};

export function FriendsPanel({ dossier, onInspectFriend }: FriendsPanelProps) {
  const [search, setSearch] = useState('');
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setFailedAvatars({});
  }, [dossier.id]);

  const filteredFriends = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return dossier.friends;
    return dossier.friends.filter(
      (f) =>
        f.username.toLowerCase().includes(q) ||
        f.displayName.toLowerCase().includes(q) ||
        f.statusNote.toLowerCase().includes(q),
    );
  }, [dossier.friends, search]);

  const contacts = dossier.contacts ?? [];
  const groups = dossier.groups ?? [];
  const isSocial =
    dossier.platform === 'telegram' ||
    dossier.platform === 'discord' ||
    dossier.platform === 'instagram' ||
    dossier.platform === 'facebook';
  const platformPretty = PLATFORM_NAMES[dossier.platform];

  return (
    <div className="space-y-6">
      <div className="p-5 bg-[#0D0D11] border border-white/50 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            {isSocial ? `${platformPretty} Contacts, Groups & Network` : 'Friends & Network Graph'}
          </h2>
          <p className="mt-1 text-xs text-neutral-400 font-mono-tabular">
            {dossier.platform === 'telegram'
              ? dossier.subscribersOrMembersCount !== undefined
                ? `${dossier.subscribersOrMembersCount.toLocaleString()} public ${dossier.entityKind === 'Bot' ? 'monthly users' : dossier.entityKind === 'Group' ? 'members' : 'subscribers'}`
                : 'Personal Telegram subscriber/contact rosters are private'
              : dossier.platform === 'instagram' || dossier.platform === 'facebook'
                ? dossier.followersCount !== undefined
                  ? `${dossier.followersCount.toLocaleString()} followers`
                  : `${platformPretty} public profile`
                : dossier.platform === 'discord'
                  ? `${groups.length} server/guild tags · ${contacts.length} public contacts`
                  : `${dossier.friendsCount.toLocaleString()} friends`}
            {dossier.platform === 'roblox' && dossier.followersCount !== undefined
              ? ` · ${dossier.followersCount.toLocaleString()} followers`
              : ''}
            {dossier.followingCount !== undefined
              ? ` · ${dossier.followingCount.toLocaleString()} following`
              : ''}
            {contacts.length > 0 ? ` · ${contacts.length} contacts` : ''}
            {groups.length > 0 ? ` · ${groups.length} groups` : ''}
          </p>
        </div>

        {dossier.friends.length > 0 && (
          <div className="relative">
            <label htmlFor="friends-search" className="sr-only">
              Filter connections
            </label>
            <Search
              className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="friends-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter handles or flags..."
              className="pl-8 pr-3 py-1.5 text-xs bg-[#070709] text-white border border-white/45 rounded-lg focus:outline-none focus:border-[var(--kur-accent)]"
            />
          </div>
        )}
      </div>

      {/* Contacts Directory */}
      <section className="p-5 bg-[#0D0D11] border border-white/45 rounded-xl space-y-3">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/20">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-white">
              Extracted Contacts Directory ({contacts.length})
            </h3>
          </div>
          <span className="text-xs text-neutral-400">Emails, Handles &amp; Cross-Links</span>
        </div>

        {contacts.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {contacts.map((ct) => (
              <div
                key={ct.id}
                className="p-3.5 bg-[#070709] border border-white/30 rounded-lg flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs text-neutral-400">{ct.label}</div>
                  <div className="text-sm font-mono-tabular font-semibold text-white truncate">
                    {ct.value}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {ct.type === 'handle' &&
                    (dossier.platform === 'telegram' ||
                      dossier.platform === 'instagram' ||
                      dossier.platform === 'facebook') && (
                      <button
                        type="button"
                        onClick={() => onInspectFriend(ct.value, dossier.platform)}
                        className="px-2.5 py-1 text-xs font-semibold bg-white text-black rounded hover:bg-[var(--kur-accent)] transition-colors cursor-pointer"
                      >
                        Scan
                      </button>
                    )}
                  {ct.url && (
                    <a
                      href={ct.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${ct.value}`}
                      className="p-1.5 text-neutral-400 hover:text-[var(--kur-accent)] transition-colors"
                    >
                      <ExternalLink className="w-4 h-4" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-neutral-400">
            No public email addresses, cross-platform URLs, or @handle mentions appeared in this
            account&apos;s public bio or recent posts.
          </p>
        )}
      </section>

      {/* Groups & Communities Network */}
      <section className="p-5 bg-[#0D0D11] border border-white/45 rounded-xl space-y-3">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/20">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-white">
              Groups &amp; Affiliations ({groups.length})
            </h3>
          </div>
          <span className="text-xs text-neutral-400">Public Communities &amp; Guilds</span>
        </div>

        {groups.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {groups.map((grp) => (
              <div
                key={grp.id}
                className="p-3 bg-[#070709] border border-white/30 rounded-lg flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white truncate">{grp.name}</div>
                  <div className="text-xs text-neutral-400 truncate font-mono-tabular">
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
                    className="p-1.5 text-neutral-400 hover:text-[var(--kur-accent)] transition-colors shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-neutral-400">
            {dossier.platform === 'discord'
              ? 'Discord hides joined server lists from public endpoints without user OAuth.'
              : `No public groups, forwarded channels, or workplaces exposed on this ${platformPretty} account.`}
          </p>
        )}
      </section>

      {dossier.privacy.friendsPrivate && dossier.friends.length === 0 ? (
        <div className="p-6 bg-[#0D0D11] border border-white/45 rounded-xl flex items-start gap-3.5">
          <Lock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <div className="text-sm font-semibold text-white">
              {dossier.platform === 'roblox'
                ? 'Individual Friend Profiles Require Roblox Auth'
                : dossier.platform === 'telegram'
                  ? 'Telegram Contact Graph Not Public'
                  : dossier.platform === 'discord'
                    ? 'Discord Friend Lists Require User OAuth'
                    : dossier.platform === 'instagram' || dossier.platform === 'facebook'
                      ? `${platformPretty} Follower / Friend Roster Not Public`
                      : 'Friends List Not Exposed Publicly'}
            </div>
            <p className="mt-1 text-xs text-neutral-400">
              {dossier.platform === 'steam'
                ? 'Steam public XML profiles do not expose friend rosters without an authenticated session, or the user has hidden their friends list.'
                : dossier.platform === 'roblox'
                  ? `Roblox now restricts unauthenticated access to individual friend lists (count shown above is live: ${dossier.friendsCount.toLocaleString()} friends).`
                  : dossier.platform === 'telegram'
                    ? 'Telegram never publishes personal contact or subscriber lists publicly; public channels and mentioned @handles are extracted above.'
                    : dossier.platform === 'discord'
                      ? 'Discord keeps user friend relationships and mutual servers private without authenticated client OAuth.'
                      : `${platformPretty} hides full follower and friend rosters without an authenticated session; total follower counts and @mentioned contacts appear above.`}
            </p>
          </div>
        </div>
      ) : filteredFriends.length === 0 ? (
        <div className="p-6 bg-[#0D0D11] border border-white/40 rounded-xl text-sm text-neutral-400">
          No friends or mentioned handles match your search filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredFriends.map((friend) => {
            const flagColor =
              friend.riskFlag === 'Banned'
                ? 'text-red-400'
                : friend.riskFlag === 'Watchlist'
                  ? 'text-amber-400'
                  : 'text-emerald-400';

            return (
              <div
                key={friend.id}
                className="p-4 bg-[#0D0D11] border border-white/40 hover:border-white rounded-xl flex items-center justify-between gap-3 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-lg border border-white/40 bg-[#070709] overflow-hidden shrink-0 flex items-center justify-center">
                    {friend.avatarUrl && !failedAvatars[friend.id] ? (
                      <img
                        src={friend.avatarUrl}
                        alt={friend.displayName}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedAvatars((prev) => ({ ...prev, [friend.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Users className="w-5 h-5 text-neutral-400" aria-hidden="true" />
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      {friend.displayName}
                    </div>
                    <div className="text-xs text-neutral-400 truncate font-mono-tabular">
                      @{friend.username} · {friend.hoursOrAgeNote}
                    </div>
                    <div className={`text-xs font-medium mt-0.5 truncate ${flagColor}`}>
                      {friend.riskFlag} · {friend.statusNote}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onInspectFriend(friend.id, friend.platform)}
                  aria-label={`Scan ${friend.displayName}`}
                  className="p-2 text-xs font-semibold border border-white/45 rounded-lg text-white hover:bg-[var(--kur-accent)] hover:text-black hover:border-white transition-colors shrink-0 cursor-pointer"
                  title={`Inspect ${friend.displayName}`}
                >
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
