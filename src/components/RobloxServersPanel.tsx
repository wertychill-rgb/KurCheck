import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Check,
  Copy,
  ExternalLink,
  Gamepad2,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  fetchRobloxServerDetail,
  fetchRobloxServerInstances,
  fetchRobloxServers,
} from '../utils/lookupClient';
import {
  filterAndSortRobloxExperiences,
  filterAndSortRobloxServerInstances,
  formatCompactRobloxCount,
  mergeUniqueRobloxExperiences,
} from '../utils/robloxServers';
import {
  RobloxDetailShardsHeatmap,
  RobloxMatrixHeatmap,
  RobloxRowHeatmap,
} from './RobloxShardsHeatmap';
import type {
  RobloxCategory,
  RobloxExperienceDetail,
  RobloxExperienceSummary,
  RobloxPublicServerInstance,
  RobloxServerSort,
} from '../types/roblox';

interface RobloxServersPanelProps {
  onInspectUser?: (usernameOrId: string) => Promise<void>;
}

const CATEGORY_TABS: Array<{ id: RobloxCategory; label: string }> = [
  { id: 'all', label: 'All Experiences' },
  { id: 'top-playing', label: 'Top Playing' },
  { id: 'trending', label: 'Trending' },
  { id: 'rising', label: 'Rising' },
];

const SHARD_SORT_OPTIONS: Array<{ id: RobloxServerSort; label: string }> = [
  { id: 'players', label: 'Most Players' },
  { id: 'open-slots', label: 'Open Slots' },
  { id: 'ping', label: 'Lowest Ping' },
  { id: 'fps', label: 'Highest FPS' },
];

export function RobloxServersPanel({ onInspectUser }: RobloxServersPanelProps) {
  const [category, setCategory] = useState<RobloxCategory>('all');
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [page, setPage] = useState(1);

  const [experiences, setExperiences] = useState<RobloxExperienceSummary[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [showShardMatrix, setShowShardMatrix] = useState(true);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const prevRefreshNonceRef = useRef(0);
  const requestSeqRef = useRef(0);
  const detailSeqRef = useRef(0);

  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Selected Experience Detail State
  const [selectedSummary, setSelectedSummary] = useState<RobloxExperienceSummary | null>(null);
  const [detail, setDetail] = useState<RobloxExperienceDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [coverFailed, setCoverFailed] = useState(false);

  // Live Public Server Shards State
  const [instances, setInstances] = useState<RobloxPublicServerInstance[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoadingMoreShards, setIsLoadingMoreShards] = useState(false);
  const [shardQuery, setShardQuery] = useState('');
  const [shardSort, setShardSort] = useState<RobloxServerSort>('players');

  const loadExperiences = useCallback(
    async (opts: {
      category: RobloxCategory;
      query: string;
      page: number;
      refresh?: boolean;
    }) => {
      const reqId = ++requestSeqRef.current;
      const appending = opts.page > 1;
      if (appending) {
        setIsLoadingMore(true);
      } else {
        setIsLoadingList(true);
      }
      setListError(null);

      const res = await fetchRobloxServers({
        category: opts.category,
        query: opts.query,
        page: opts.page,
        refresh: opts.refresh,
      });

      if (reqId !== requestSeqRef.current) return;

      if (!res.ok) {
        setListError(res.error);
        setIsLoadingList(false);
        setIsLoadingMore(false);
        return;
      }

      if (appending) {
        setExperiences((prev) =>
          mergeUniqueRobloxExperiences(prev, res.data.experiences, opts.query),
        );
      } else {
        setExperiences(res.data.experiences);
      }
      setHasMore(res.data.hasMore);
      setIsLoadingList(false);
      setIsLoadingMore(false);
    },
    [],
  );

  useEffect(() => {
    const forceRefresh = refreshNonce !== prevRefreshNonceRef.current;
    prevRefreshNonceRef.current = refreshNonce;
    void loadExperiences({ category, query: appliedQuery, page, refresh: forceRefresh });
  }, [category, appliedQuery, page, refreshNonce, loadExperiences]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === appliedQuery) return;
    if (trimmed.length === 1) return;

    const timer = window.setTimeout(() => {
      setPage(1);
      setAppliedQuery(trimmed);
    }, 450);

    return () => window.clearTimeout(timer);
  }, [searchInput, appliedQuery]);

  const displayedExperiences = useMemo(() => {
    const liveQuery =
      appliedQuery && searchInput.trim() === appliedQuery ? '' : searchInput;
    return filterAndSortRobloxExperiences(experiences, category, liveQuery);
  }, [experiences, category, searchInput, appliedQuery]);

  const filteredInstances = useMemo(
    () => filterAndSortRobloxServerInstances(instances, shardQuery, shardSort),
    [instances, shardQuery, shardSort],
  );

  const handleCopyText = (id: string, value: string) => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(value).catch(() => {});
    }
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 1800);
  };

  const openExperienceDetail = async (exp: RobloxExperienceSummary, refresh = false) => {
    const reqId = ++detailSeqRef.current;
    setSelectedSummary(exp);
    if (!refresh) {
      setDetail(null);
      setInstances([]);
      setNextCursor(null);
      setShardQuery('');
      setShardSort('players');
    }
    setDetailError(null);
    setCoverFailed(false);
    setIsLoadingDetail(true);

    const res = await fetchRobloxServerDetail({
      universeId: exp.universeId,
      placeId: exp.rootPlaceId,
      refresh,
    });

    if (reqId !== detailSeqRef.current) return;

    if (!res.ok) {
      setDetailError(res.error);
      setIsLoadingDetail(false);
      return;
    }

    setDetail(res.detail);
    setSelectedSummary((prev) => ({
      ...res.detail.experience,
      category: prev?.category && prev.category !== 'Experience' ? prev.category : res.detail.experience.category,
    }));
    setInstances(res.detail.instances);
    setNextCursor(res.detail.nextPageCursor ?? null);
    setIsLoadingDetail(false);

    setExperiences((prev) =>
      prev.map((item) =>
        item.universeId === res.detail.experience.universeId
          ? {
              ...item,
              ...res.detail.experience,
              category: item.category !== 'Experience' ? item.category : res.detail.experience.category,
            }
          : item,
      ),
    );
  };

  const handleLoadMoreShards = async () => {
    if (!selectedSummary || !nextCursor || isLoadingMoreShards) return;
    setIsLoadingMoreShards(true);
    const res = await fetchRobloxServerInstances({
      placeId: selectedSummary.rootPlaceId,
      cursor: nextCursor,
    });
    if (res.ok) {
      setInstances((prev) => {
        const seen = new Set(prev.map((s) => s.id));
        const extra = res.data.instances.filter((s) => !seen.has(s.id));
        return [...prev, ...extra];
      });
      setNextCursor(res.data.nextPageCursor ?? null);
    }
    setIsLoadingMoreShards(false);
  };

  const handleCategoryChange = (nextCategory: RobloxCategory) => {
    if (nextCategory === category) return;
    setCategory(nextCategory);
    setPage(1);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchInput.trim();
    if (trimmed === appliedQuery) {
      setPage(1);
      setRefreshNonce((n) => n + 1);
      return;
    }
    setPage(1);
    setAppliedQuery(trimmed);
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setAppliedQuery('');
    setPage(1);
  };

  const handleRefreshList = () => {
    setPage(1);
    setRefreshNonce((n) => n + 1);
  };

  // ========================
  // EXPERIENCE DETAIL + LIVE SHARDS VIEW
  // ========================
  if (selectedSummary) {
    const exp = detail?.experience ?? selectedSummary;
    const stats = detail?.instanceStats;

    return (
      <div className="space-y-6">
        {/* Top Bar & Launch Actions */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-white/20">
          <div className="flex items-start gap-3.5 min-w-0">
            {exp.iconUrl && (
              <img
                src={exp.iconUrl}
                alt={`${exp.name} icon`}
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-xl border border-white/30 object-cover bg-[#0D0D11] shrink-0"
              />
            )}
            <div className="space-y-1 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setSelectedSummary(null);
                  setDetail(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-300 hover:text-[var(--kur-accent)] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Back to Roblox Experiences</span>
              </button>

              <h1 className="font-display text-xl sm:text-2xl font-bold text-white leading-snug break-words">
                {exp.name}
              </h1>

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-neutral-400">
                <span className="font-semibold text-[var(--kur-accent)]">{exp.genre}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-neutral-200">
                  <span>{exp.creatorName}</span>
                  {exp.creatorVerified && (
                    <ShieldCheck className="w-3.5 h-3.5 text-sky-400" aria-label="Verified creator" />
                  )}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular text-neutral-300">
                  Place {exp.rootPlaceId}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular text-neutral-400">
                  Universe {exp.universeId}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void openExperienceDetail(exp, true)}
              disabled={isLoadingDetail}
              aria-label="Refresh live Roblox telemetry"
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-white/45 bg-[#0D0D11] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoadingDetail ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh Live</span>
            </button>

            <button
              type="button"
              onClick={() => handleCopyText(`join-${exp.id}`, exp.gameUrl)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-white/45 bg-[#0D0D11] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedId === `join-${exp.id}` ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Copied Link</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy Join</span>
                </>
              )}
            </button>

            <a
              href={exp.gameUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-white/45 bg-[#0D0D11] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] transition-colors whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Roblox Page</span>
            </a>

            <a
              href={exp.launchUrl}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-white bg-[var(--kur-accent)] text-black hover:brightness-110 transition-all whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>Launch in Roblox</span>
            </a>
          </div>
        </div>

        {detailError && (
          <div
            role="alert"
            className="p-4 bg-red-950/40 border border-red-400/50 rounded-xl text-xs text-red-200 flex items-center justify-between gap-4"
          >
            <span>{detailError}</span>
            <button
              type="button"
              onClick={() => void openExperienceDetail(selectedSummary)}
              className="px-3 py-1.5 rounded-lg border border-red-300/60 text-white font-semibold hover:bg-red-900/40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* 4-Column KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="p-4 bg-[#0D0D11] border border-white/30 rounded-xl space-y-1.5">
            <div className="text-xs text-neutral-400">Active Players &amp; Shard Cap</div>
            <div className="font-mono-tabular text-2xl font-bold text-white">
              {exp.playing.toLocaleString()}
            </div>
            <div className="font-mono-tabular text-xs text-neutral-400">
              {exp.maxPlayers > 0
                ? `${exp.maxPlayers.toLocaleString()} players per public shard`
                : 'Public experience'}
            </div>
          </div>

          <div className="p-4 bg-[#0D0D11] border border-white/30 rounded-xl space-y-1.5">
            <div className="text-xs text-neutral-400">Approval Rating &amp; Favorites</div>
            <div className="font-mono-tabular text-2xl font-bold text-emerald-400">
              {exp.approvalPct !== undefined ? `${exp.approvalPct}%` : '—'}
            </div>
            <div className="font-mono-tabular text-xs text-neutral-400">
              {formatCompactRobloxCount(exp.upVotes)} likes ·{' '}
              {exp.favoritedCount !== undefined
                ? `${formatCompactRobloxCount(exp.favoritedCount)} favorites`
                : `${formatCompactRobloxCount(exp.downVotes)} dislikes`}
            </div>
          </div>

          <div className="p-4 bg-[#0D0D11] border border-white/30 rounded-xl space-y-1.5">
            <div className="text-xs text-neutral-400">Total Visits &amp; Updated</div>
            <div className="font-mono-tabular text-2xl font-bold text-[var(--kur-accent)]">
              {formatCompactRobloxCount(exp.visits)}
            </div>
            <div className="font-mono-tabular text-xs text-neutral-400">
              {detail?.updatedAt
                ? `Updated ${new Date(detail.updatedAt).toLocaleDateString()}`
                : detail?.createdAt
                  ? `Created ${new Date(detail.createdAt).toLocaleDateString()}`
                  : `Place ${exp.rootPlaceId}`}
            </div>
          </div>

          <div className="p-4 bg-[#0D0D11] border border-white/30 rounded-xl space-y-1.5">
            <div className="text-xs text-neutral-400">Live Public Shards Health</div>
            <div className="font-mono-tabular text-2xl font-bold text-white">
              {stats ? `${stats.openShards} Open` : `${instances.length} Shards`}
            </div>
            <div className="font-mono-tabular text-xs text-neutral-400">
              {stats && stats.sampleCount > 0
                ? `${stats.avgFillPct}% fill · ${stats.avgPingMs ? `${stats.avgPingMs}ms` : '—'} · ${stats.avgFps || '—'} FPS`
                : 'Sampling running shards'}
            </div>
          </div>
        </div>

        {/* Live Public Server Shards D3 Heatmap */}
        {instances.length > 0 && (
          <RobloxDetailShardsHeatmap experienceName={exp.name} instances={instances} />
        )}

        {/* Experience Bio & Cover Artwork */}
        {isLoadingDetail ? (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 animate-pulse">
            <div className="h-64 bg-[#0D0D11] border border-white/25 rounded-xl" />
            <div className="h-64 bg-[#0D0D11] border border-white/25 rounded-xl" />
          </div>
        ) : detail ? (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
            <div className="xl:col-span-7 flex flex-col gap-6">
              <section className="p-5 bg-[#0D0D11] border border-white/30 rounded-xl space-y-4 flex-1">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/15">
                  <h2 className="font-display text-base font-bold text-white">
                    Experience Description &amp; Configuration
                  </h2>
                  <span className="font-mono-tabular text-xs text-neutral-400">
                    {[
                      detail.avatarRigType,
                      detail.vipServersAllowed ? 'Private Servers Enabled' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Public Experience'}
                  </span>
                </div>

                <div className="text-sm text-neutral-200 leading-relaxed whitespace-pre-line break-words max-h-64 overflow-y-auto pr-1">
                  {detail.description}
                </div>
              </section>
            </div>

            <div className="xl:col-span-5 flex flex-col gap-6">
              <section className="p-5 bg-[#0D0D11] border border-white/30 rounded-xl space-y-3 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                    <Gamepad2 className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
                    <span>Experience Showcase</span>
                  </h2>
                  <span className="font-mono-tabular text-xs text-neutral-400">
                    {exp.genre}
                  </span>
                </div>

                {detail.coverImageUrl && !coverFailed ? (
                  <div className="relative aspect-video w-full rounded-lg overflow-hidden border border-white/20 bg-[#070709]">
                    <img
                      src={detail.coverImageUrl}
                      alt={`${exp.name} cover artwork`}
                      referrerPolicy="no-referrer"
                      onError={() => setCoverFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="aspect-video w-full rounded-lg border border-white/20 bg-[#070709] flex flex-col items-center justify-center gap-2 text-neutral-400 text-xs">
                    <Gamepad2 className="w-7 h-7 text-neutral-600" aria-hidden="true" />
                    <span className="font-semibold text-neutral-200">{exp.name}</span>
                    <span>{exp.genre}</span>
                  </div>
                )}
              </section>
            </div>
          </div>
        ) : null}

        {/* Badges Telemetry Grid */}
        {detail && detail.badges.length > 0 && (
          <section
            aria-label="Roblox experience badges"
            className="p-5 bg-[#0D0D11] border border-white/30 rounded-xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/15">
              <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Award className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
                <span>Experience Badges &amp; Daily Awards</span>
              </h2>
              <span className="font-mono-tabular text-xs text-neutral-400">
                Top {detail.badges.length} tracked badges
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              {detail.badges.map((badge) => (
                <div
                  key={badge.id}
                  className="p-3 bg-[#070709] border border-white/20 rounded-lg space-y-1"
                >
                  <div className="text-xs font-semibold text-white truncate">{badge.name}</div>
                  {badge.description && (
                    <p className="text-[11px] text-neutral-400 line-clamp-2">{badge.description}</p>
                  )}
                  <div className="pt-1 flex items-center justify-between font-mono-tabular text-[11px] text-neutral-300">
                    <span>{formatCompactRobloxCount(badge.awardedCount)} won</span>
                    <span className="text-[var(--kur-accent)]">
                      +{formatCompactRobloxCount(badge.pastDayAwardedCount)}/day
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Live Public Server Instances Table */}
        <section
          aria-label="Live public Roblox server shards"
          className="p-5 bg-[#0D0D11] border border-white/40 rounded-xl space-y-4"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-white/15">
            <div className="space-y-0.5">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Server className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
                <span>Live Public Server Shards</span>
              </h2>
              <p className="text-xs text-neutral-400">
                Showing {filteredInstances.length} of {instances.length} sampled running server
                instances · Real Roblox JobId, player occupancy, FPS &amp; ping telemetry.
              </p>
            </div>
          </div>

          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1 min-w-0">
              <label htmlFor="roblox-shard-search-input" className="sr-only">
                Filter public server shards
              </label>
              <Search
                className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="roblox-shard-search-input"
                type="text"
                value={shardQuery}
                onChange={(e) => setShardQuery(e.target.value)}
                placeholder='Filter shards by "open", "full", JobId, ping, or FPS...'
                className="w-full pl-10 pr-4 py-2 text-sm bg-[#070709] text-white placeholder:text-neutral-500 border border-white/40 rounded-lg focus:outline-none focus:border-[var(--kur-accent)] focus:ring-1 focus:ring-[var(--kur-accent)]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <label htmlFor="roblox-shard-sort" className="sr-only">
                Sort public shards by
              </label>
              <select
                id="roblox-shard-sort"
                value={shardSort}
                onChange={(e) => setShardSort(e.target.value as RobloxServerSort)}
                className="px-3 py-2 text-xs font-medium bg-[#070709] text-white border border-white/40 rounded-lg focus:outline-none focus:border-[var(--kur-accent)] cursor-pointer"
              >
                {SHARD_SORT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    Sort: {opt.label}
                  </option>
                ))}
              </select>

              {shardQuery && (
                <button
                  type="button"
                  onClick={() => setShardQuery('')}
                  className="px-3 py-2 text-xs font-medium bg-[#070709] text-neutral-300 border border-white/30 rounded-lg hover:text-white cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {isLoadingDetail ? (
            <div className="space-y-2 animate-pulse" aria-label="Loading server shards">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-10 bg-[#070709] border border-white/15 rounded-lg" />
              ))}
            </div>
          ) : filteredInstances.length === 0 ? (
            <div className="p-6 text-center bg-[#070709] border border-white/15 rounded-lg text-sm text-neutral-300">
              No live public server shards matched this filter.
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-white/20 text-neutral-400">
                      <th className="py-2.5 pr-3 font-medium w-12">#</th>
                      <th className="py-2.5 px-3 font-medium">Server JobId</th>
                      <th className="py-2.5 px-3 font-medium">Players</th>
                      <th className="py-2.5 px-3 font-medium text-right">Ping</th>
                      <th className="py-2.5 px-3 font-medium text-right">Server FPS</th>
                      <th className="py-2.5 pl-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {filteredInstances.map((inst, idx) => {
                      const isOpen = inst.playing < inst.maxPlayers;
                      return (
                        <tr key={inst.id} className="hover:bg-white/[0.03] transition-colors">
                          <td className="py-2.5 pr-3 font-mono-tabular text-neutral-400">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-mono-tabular text-neutral-200">
                            <button
                              type="button"
                              onClick={() => handleCopyText(inst.id, inst.id)}
                              title={`Copy JobId ${inst.id}`}
                              className="inline-flex items-center gap-1.5 hover:text-[var(--kur-accent)] transition-colors cursor-pointer"
                            >
                              <span>{inst.id.slice(0, 14)}…</span>
                              {copiedId === inst.id ? (
                                <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                              ) : (
                                <Copy className="w-3 h-3 opacity-50" aria-hidden="true" />
                              )}
                            </button>
                          </td>
                          <td className="py-2.5 px-3 font-mono-tabular">
                            <span
                              className={`font-semibold ${
                                isOpen ? 'text-emerald-400' : 'text-neutral-300'
                              }`}
                            >
                              {inst.playing} / {inst.maxPlayers}
                            </span>
                            {isOpen && (
                              <span className="ml-2 text-[11px] text-emerald-400/90">
                                ({inst.maxPlayers - inst.playing} open)
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular text-neutral-200">
                            {inst.ping !== undefined ? `${inst.ping} ms` : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular text-neutral-300">
                            {inst.fps !== undefined ? `${inst.fps.toFixed(1)}` : '—'}
                          </td>
                          <td className="py-2.5 pl-3 text-right">
                            <a
                              href={inst.joinUrl}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded border border-white/35 bg-[#070709] text-neutral-100 hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] transition-colors whitespace-nowrap"
                            >
                              <Play className="w-3 h-3" aria-hidden="true" />
                              <span>Join Shard</span>
                            </a>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {nextCursor && (
                <div className="flex justify-center pt-2 border-t border-white/15">
                  <button
                    type="button"
                    onClick={() => void handleLoadMoreShards()}
                    disabled={isLoadingMoreShards}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-white/40 bg-[#070709] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {isLoadingMoreShards ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        <span>Loading Shards...</span>
                      </>
                    ) : (
                      <span>Load Next 50 Public Shards</span>
                    )}
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        {/* Community Members / Creator Group Roster */}
        {detail && detail.communityMembers.length > 0 && (
          <section
            aria-label="Roblox community and creator members"
            className="p-5 bg-[#0D0D11] border border-white/35 rounded-xl space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-white/15">
              <div className="space-y-0.5">
                <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
                  <span>Creator &amp; Community Members</span>
                </h2>
                <p className="text-xs text-neutral-400">
                  Real Roblox accounts from {exp.creatorName} — click Scan Roblox to open a full
                  KurCheck account dossier.
                </p>
              </div>
              <span className="font-mono-tabular text-xs text-neutral-400">
                {detail.communityMembers.length} accounts loaded
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-white/20 text-neutral-400">
                    <th className="py-2.5 pr-3 font-medium">Username</th>
                    <th className="py-2.5 px-3 font-medium">Display Name</th>
                    <th className="py-2.5 px-3 font-medium">Role</th>
                    <th className="py-2.5 pl-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {detail.communityMembers.map((member) => (
                    <tr key={member.userId} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-2.5 pr-3 font-semibold text-white">
                        <a
                          href={member.profileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 hover:text-[var(--kur-accent)] transition-colors"
                        >
                          <span>@{member.username}</span>
                          <ExternalLink className="w-3 h-3 opacity-50" aria-hidden="true" />
                        </a>
                      </td>
                      <td className="py-2.5 px-3 text-neutral-300">{member.displayName}</td>
                      <td className="py-2.5 px-3 text-neutral-400">{member.roleName || 'Member'}</td>
                      <td className="py-2.5 pl-3 text-right">
                        {onInspectUser && (
                          <button
                            type="button"
                            onClick={() => void onInspectUser(member.username)}
                            className="px-2.5 py-1 text-[11px] font-semibold rounded border border-white/35 bg-[#070709] text-neutral-200 hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] transition-colors whitespace-nowrap cursor-pointer"
                          >
                            Scan Roblox
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    );
  }

  // ========================
  // EXPERIENCE BROWSER LIST VIEW
  // ========================
  return (
    <div className="space-y-6">
      {/* Header & Category Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-white/20">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-white">Roblox Server Browser</h1>
          <p className="text-xs text-neutral-400">
            Live Roblox experiences &amp; public server shards — click any experience for real-time
            shard heatmaps, FPS/ping telemetry, badges, and community accounts.
          </p>
        </div>

        <div
          className="flex flex-wrap items-center border border-white/45 rounded-lg p-1 bg-[#070709] shrink-0 self-start lg:self-auto"
          role="group"
          aria-label="Roblox experience categories"
        >
          {CATEGORY_TABS.map((tab) => {
            const isActive = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleCategoryChange(tab.id)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive ? 'bg-[var(--kur-accent)] text-black' : 'text-neutral-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Search Form */}
      <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 min-w-0">
          <label htmlFor="roblox-server-search-input" className="sr-only">
            Search Roblox experiences by name, genre, creator, PlaceId, or UniverseId
          </label>
          <Search
            className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="roblox-server-search-input"
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search Roblox experiences by name, creator, genre, or PlaceId..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#070709] text-white placeholder:text-neutral-500 border border-white/50 rounded-lg focus:outline-none focus:border-[var(--kur-accent)] focus:ring-1 focus:ring-[var(--kur-accent)]"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="submit"
            disabled={isLoadingList}
            className="px-5 py-2.5 text-xs font-semibold bg-[var(--kur-accent)] text-black border border-white rounded-lg hover:brightness-110 disabled:opacity-60 transition-all whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer"
          >
            {isLoadingList ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                <span>Searching...</span>
              </>
            ) : (
              <span>Search Experiences</span>
            )}
          </button>

          {(appliedQuery || searchInput) && (
            <button
              type="button"
              onClick={handleClearSearch}
              className="px-3.5 py-2.5 text-xs font-medium bg-[#0D0D11] text-neutral-300 border border-white/35 rounded-lg hover:text-white hover:border-white/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Clear
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowShardMatrix((v) => !v)}
            aria-pressed={showShardMatrix}
            className={`px-3.5 py-2.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showShardMatrix
                ? 'bg-white text-black border-white'
                : 'bg-[#0D0D11] text-neutral-300 border-white/35 hover:text-white hover:border-white/60'
            }`}
          >
            Shards Matrix
          </button>

          <button
            type="button"
            onClick={handleRefreshList}
            disabled={isLoadingList || isLoadingMore}
            aria-label="Refresh Roblox experience list"
            className="p-2.5 bg-[#0D0D11] text-neutral-300 border border-white/35 rounded-lg hover:text-white hover:border-white/60 transition-colors cursor-pointer"
          >
            <RefreshCw
              className={`w-4 h-4 ${isLoadingList || isLoadingMore ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </form>

      {listError && (
        <div
          role="alert"
          className="p-4 bg-red-950/40 border border-red-400/50 rounded-xl text-xs text-red-200 flex items-center justify-between gap-4"
        >
          <span>{listError}</span>
          <button
            type="button"
            onClick={() =>
              void loadExperiences({ category, query: appliedQuery, page, refresh: true })
            }
            className="px-3 py-1.5 rounded-lg border border-red-300/60 text-white font-semibold hover:bg-red-900/40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Results Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-400">
        <span className="font-mono-tabular">
          Showing {displayedExperiences.length.toLocaleString()} live Roblox experiences
          {searchInput.trim() && !appliedQuery
            ? ` (filtered from ${experiences.length.toLocaleString()} loaded)`
            : ''}
          {appliedQuery
            ? ` · Roblox Search "${appliedQuery}"`
            : hasMore
              ? ` · Batch ${page} loaded`
              : experiences.length > 0
                ? ' · Explore catalog loaded'
                : ''}
        </span>
        <span>Sorted by active players</span>
      </div>

      {/* Collapsible Multi-Experience Live Public Server Shards D3 Heatmap Matrix */}
      {!isLoadingList && showShardMatrix && displayedExperiences.length > 0 && (
        <RobloxMatrixHeatmap
          experiences={displayedExperiences}
          onSelectExperience={(exp) => void openExperienceDetail(exp)}
        />
      )}

      {/* Experience List */}
      {isLoadingList ? (
        <div className="space-y-3 animate-pulse" aria-label="Loading Roblox experiences">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-24 bg-[#0D0D11] border border-white/25 rounded-xl" />
          ))}
        </div>
      ) : displayedExperiences.length === 0 ? (
        <div className="p-8 text-center bg-[#0D0D11] border border-white/30 rounded-xl space-y-3">
          <p className="text-sm text-neutral-200">
            No {category === 'all' ? '' : `${category} `}Roblox experiences matched your filter
            {searchInput.trim() ? ` ("${searchInput.trim()}")` : ''}.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCategory('all');
                setSearchInput('');
                setAppliedQuery('');
                setPage(1);
              }}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-white/40 text-white hover:border-[var(--kur-accent)] cursor-pointer"
            >
              Show All Experiences
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {displayedExperiences.map((exp) => (
            <div
              key={exp.id}
              className="w-full p-4 bg-[#0D0D11] border border-white/25 hover:border-[var(--kur-accent)] rounded-xl transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              {/* Primary Select Experience Trigger */}
              <button
                type="button"
                onClick={() => void openExperienceDetail(exp)}
                aria-label={`Inspect ${exp.name}`}
                className="min-w-0 flex-1 flex items-center gap-3.5 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kur-accent)] rounded-lg"
              >
                {exp.iconUrl ? (
                  <img
                    src={exp.iconUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-lg border border-white/20 object-cover bg-[#070709] shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg border border-white/20 bg-[#070709] flex items-center justify-center shrink-0">
                    <Gamepad2 className="w-5 h-5 text-neutral-500" aria-hidden="true" />
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-400">
                    <span className="font-semibold text-[var(--kur-accent)]">{exp.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-neutral-200">{exp.genre}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-neutral-300 truncate max-w-[160px]">
                      {exp.creatorName}
                    </span>
                    {exp.approvalPct !== undefined && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular text-emerald-400">
                          {exp.approvalPct}% liked
                        </span>
                      </>
                    )}
                    {exp.visits > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">
                          {formatCompactRobloxCount(exp.visits)} visits
                        </span>
                      </>
                    )}
                  </div>

                  <div className="font-display text-base font-bold text-white truncate">
                    {exp.name}
                  </div>
                </div>
              </button>

              {/* Right: D3 Shard Occupancy Strip & Direct Launch Actions */}
              <div className="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-4 shrink-0">
                <RobloxRowHeatmap experience={exp} />

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void openExperienceDetail(exp)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/35 bg-[#070709] text-neutral-100 hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Shards
                  </button>

                  <a
                    href={exp.launchUrl}
                    aria-label={`Launch ${exp.name} in Roblox`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-white bg-[var(--kur-accent)] text-black hover:brightness-110 transition-all whitespace-nowrap"
                  >
                    <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                    <span>Play</span>
                  </a>
                </div>
              </div>
            </div>
          ))}

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setPage((p) => p + 1)}
                disabled={isLoadingMore}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg border border-white/45 bg-[#0D0D11] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {isLoadingMore ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Loading More Experiences...</span>
                  </>
                ) : (
                  <span>Load More Roblox Experiences</span>
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
