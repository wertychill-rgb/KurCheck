import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Map as MapIcon,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  fetchRustServerDetail,
  fetchRustServerPlayers,
  fetchRustServers,
} from '../utils/lookupClient';
import {
  filterAndSortRustServers,
  mergeUniqueRustServers,
} from '../utils/rustServers';
import {
  RustServerDetailHeatmap,
  RustServerMatrixHeatmap,
  RustServerRowHeatmap,
} from './RustPopulationHeatmap';
import type {
  RustPlayerSort,
  RustServerCategory,
  RustServerDetail,
  RustServerPlayer,
  RustServerSummary,
} from '../types/rust';

interface RustServersPanelProps {
  onInspectPlayer?: (nickname: string) => Promise<void>;
}

const CATEGORY_TABS: Array<{ id: RustServerCategory; label: string }> = [
  { id: 'all', label: 'All Servers' },
  { id: 'official', label: 'Official' },
  { id: 'community', label: 'Community' },
  { id: 'modded', label: 'Modded' },
];

const PLAYER_SORT_OPTIONS: Array<{ id: RustPlayerSort; label: string }> = [
  { id: 'visit', label: 'Last Online' },
  { id: 'duration', label: 'Total Hours' },
  { id: 'name', label: 'Nickname' },
  { id: 'score', label: 'Score' },
];

export function RustServersPanel({ onInspectPlayer }: RustServersPanelProps) {
  const [category, setCategory] = useState<RustServerCategory>('all');
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [page, setPage] = useState(1);

  const [servers, setServers] = useState<RustServerSummary[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [showHeatmapMatrix, setShowHeatmapMatrix] = useState(true);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const prevRefreshNonceRef = useRef(0);
  const requestSeqRef = useRef(0);
  const detailSeqRef = useRef(0);
  const playerSeqRef = useRef(0);

  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Selected Server Detail State
  const [selectedSummary, setSelectedSummary] = useState<RustServerSummary | null>(null);
  const [detail, setDetail] = useState<RustServerDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [mapImgFailed, setMapImgFailed] = useState(false);

  // Player Search State inside Server Detail
  const [playerQueryInput, setPlayerQueryInput] = useState('');
  const [appliedPlayerQuery, setAppliedPlayerQuery] = useState('');
  const [playerSort, setPlayerSort] = useState<RustPlayerSort>('visit');
  const [playerPage, setPlayerPage] = useState(1);
  const [players, setPlayers] = useState<RustServerPlayer[]>([]);
  const [playersMeta, setPlayersMeta] = useState<RustServerDetail['playersMeta'] | null>(null);
  const [isLoadingPlayers, setIsLoadingPlayers] = useState(false);
  const [playersError, setPlayersError] = useState<string | null>(null);

  const loadServers = useCallback(
    async (opts: {
      category: RustServerCategory;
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

      const res = await fetchRustServers({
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
        setServers((prev) => mergeUniqueRustServers(prev, res.data.servers, opts.query));
      } else {
        setServers(res.data.servers);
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
    void loadServers({ category, query: appliedQuery, page, refresh: forceRefresh });
  }, [category, appliedQuery, page, refreshNonce, loadServers]);

  // Automatically trigger backend global search (Just-Wiped + Varq) 450ms after typing 2+ chars or clearing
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

  const displayedServers = useMemo(() => {
    const liveQuery =
      appliedQuery && searchInput.trim() === appliedQuery ? '' : searchInput;
    return filterAndSortRustServers(servers, category, liveQuery);
  }, [servers, category, searchInput, appliedQuery]);

  const handleCopyCommand = (e: React.MouseEvent, server: RustServerSummary) => {
    e.stopPropagation();
    const cmd = server.connectCommand || `client.connect ${server.address}`;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(cmd).catch(() => {});
    }
    setCopiedId(server.id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === server.id ? null : prev));
    }, 1800);
  };

  const openServerDetail = async (srv: RustServerSummary, refresh = false) => {
    const reqId = ++detailSeqRef.current;
    ++playerSeqRef.current;

    setSelectedSummary(srv);
    if (!refresh) {
      setDetail(null);
      setPlayerQueryInput('');
      setAppliedPlayerQuery('');
      setPlayerSort('visit');
      setPlayerPage(1);
      setPlayers([]);
      setPlayersMeta(null);
    }
    setDetailError(null);
    setMapImgFailed(false);
    setIsLoadingDetail(true);
    setPlayersError(null);

    const res = await fetchRustServerDetail({
      id: srv.id,
      ip: srv.ip,
      port: srv.port,
      name: srv.name,
      category: srv.category,
      playerQuery: refresh ? appliedPlayerQuery : '',
      playerSort: refresh ? playerSort : 'visit',
      playerPage: refresh ? playerPage : 1,
      refresh,
    });

    if (reqId !== detailSeqRef.current) return;

    if (!res.ok) {
      setDetailError(res.error);
      setIsLoadingDetail(false);
      return;
    }

    setDetail(res.detail);
    setSelectedSummary(res.detail.server);
    setPlayers(res.detail.players);
    setPlayersMeta(res.detail.playersMeta);
    setIsLoadingDetail(false);

    // Sync live detail population & wipe metadata back into the browser list
    setServers((prev) =>
      prev.map((item) =>
        item.id === res.detail.server.id || item.address === res.detail.server.address
          ? {
              ...item,
              ...res.detail.server,
              hourlyPop24h:
                res.detail.server.hourlyPop24h && res.detail.server.hourlyPop24h.length > 0
                  ? res.detail.server.hourlyPop24h
                  : item.hourlyPop24h,
            }
          : item,
      ),
    );
  };

  const runPlayerSearch = useCallback(
    async (opts: { query: string; sort: RustPlayerSort; page: number; refresh?: boolean }) => {
      if (!selectedSummary) return;
      const reqId = ++playerSeqRef.current;
      const srv = detail?.server ?? selectedSummary;
      setIsLoadingPlayers(true);
      setPlayersError(null);

      const res = await fetchRustServerPlayers({
        id: srv.id,
        ip: srv.ip,
        port: srv.port,
        name: srv.name,
        q: opts.query,
        sort: opts.sort,
        page: opts.page,
        refresh: opts.refresh,
      });

      if (reqId !== playerSeqRef.current) return;

      if (!res.ok) {
        setPlayersError(res.error);
        setIsLoadingPlayers(false);
        return;
      }

      setPlayers(res.data.players);
      setPlayersMeta(res.data.playersMeta);
      setIsLoadingPlayers(false);
    },
    [selectedSummary, detail],
  );

  const handleCategoryChange = (nextCategory: RustServerCategory) => {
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

  const handlePlayerSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextQ = playerQueryInput.trim();
    setAppliedPlayerQuery(nextQ);
    setPlayerPage(1);
    void runPlayerSearch({ query: nextQ, sort: playerSort, page: 1 });
  };

  const handlePlayerSortChange = (nextSort: RustPlayerSort) => {
    setPlayerSort(nextSort);
    setPlayerPage(1);
    void runPlayerSearch({ query: appliedPlayerQuery, sort: nextSort, page: 1 });
  };

  const handlePlayerPageChange = (nextPage: number) => {
    const safePage = Math.max(1, nextPage);
    setPlayerPage(safePage);
    void runPlayerSearch({ query: appliedPlayerQuery, sort: playerSort, page: safePage });
  };

  // ========================
  // SERVER DETAIL + PLAYER SEARCH VIEW
  // ========================
  if (selectedSummary) {
    const srv = detail?.server ?? selectedSummary;
    const popPct =
      srv.maxPlayers > 0 ? Math.min(100, Math.round((srv.players / srv.maxPlayers) * 100)) : 0;

    return (
      <div className="space-y-6">
        {/* Top Navigation & Connect Actions */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-white/20">
          <div className="space-y-1.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                setSelectedSummary(null);
                setDetail(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-300 hover:text-[var(--kur-accent)] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Rust Servers</span>
            </button>

            <h1 className="font-display text-xl sm:text-2xl font-bold text-white leading-snug break-words">
              {srv.name}
            </h1>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-neutral-400">
              <span className="font-semibold text-[var(--kur-accent)]">{srv.category}</span>
              <span aria-hidden="true">·</span>
              <span className={srv.online ? 'text-emerald-400 font-medium' : 'text-red-400 font-medium'}>
                {srv.online ? 'Online' : 'Offline'}
              </span>
              {srv.regionLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{srv.regionLabel}</span>
                </>
              )}
              {srv.communityName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Network: {srv.communityName}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular text-neutral-300">{srv.address}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void openServerDetail(detail?.server ?? selectedSummary, true)}
              disabled={isLoadingDetail}
              aria-label="Refresh live server telemetry"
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
              onClick={(e) => handleCopyCommand(e, srv)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-white/45 bg-[#0D0D11] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedId === srv.id ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Copied client.connect</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy Connect</span>
                </>
              )}
            </button>

            {srv.steamConnectUrl && (
              <a
                href={srv.steamConnectUrl}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-white bg-[var(--kur-accent)] text-black hover:brightness-110 transition-all whitespace-nowrap shrink-0"
              >
                <Server className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Launch in Steam</span>
              </a>
            )}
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
              onClick={() => void openServerDetail(selectedSummary)}
              className="px-3 py-1.5 rounded-lg border border-red-300/60 text-white font-semibold hover:bg-red-900/40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* 4-Column Server KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="p-4 bg-[#0D0D11] border border-white/30 rounded-xl space-y-2">
            <div className="text-xs text-neutral-400">Population &amp; Queue</div>
            <div className="font-mono-tabular text-2xl font-bold text-white">
              {srv.players.toLocaleString()}
              <span className="text-sm font-normal text-neutral-400">
                {' '}
                / {srv.maxPlayers.toLocaleString()}
              </span>
            </div>
            <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden" aria-hidden="true">
              <div
                className="h-full bg-[var(--kur-accent)] transition-all"
                style={{ width: `${popPct}%` }}
              />
            </div>
            <div className="font-mono-tabular text-xs text-neutral-400">
              Queue {srv.queue ?? 0}
              {srv.peak24h !== undefined ? ` · 24h Peak ${srv.peak24h.toLocaleString()}` : ''}
            </div>
          </div>

          <div className="p-4 bg-[#0D0D11] border border-white/30 rounded-xl space-y-1.5">
            <div className="text-xs text-neutral-400">Wipe Day &amp; Last Wipe</div>
            <div className="font-display text-xl font-bold text-white">
              {srv.wipeDay || srv.wipeCycle || 'Scheduled'}
            </div>
            <div className="text-xs text-neutral-300">
              {srv.wipeCycle || 'Standard cycle'}
              {detail?.lastWipeLabel ? ` · ${detail.lastWipeLabel}` : ''}
            </div>
            <div className="font-mono-tabular text-xs text-neutral-400">
              {detail?.lastWipeAt || srv.wipeTimeUtc || 'Time tracked live'}
            </div>
          </div>

          <div className="p-4 bg-[#0D0D11] border border-white/30 rounded-xl space-y-1.5">
            <div className="text-xs text-neutral-400">Next Scheduled Wipe</div>
            <div className="font-mono-tabular text-xl font-bold text-[var(--kur-accent)]">
              {srv.nextWipeLabel || 'Check Bio'}
            </div>
            <div className="text-xs text-neutral-300">
              {detail?.nextWipeWindow || 'Estimated from server wipe cadence'}
            </div>
            <div className="font-mono-tabular text-xs text-neutral-400">
              {srv.rate ? `Gather ${srv.rate}` : 'Vanilla 1x'}
              {srv.groupLimit ? ` · ${srv.groupLimit}` : ''}
            </div>
          </div>

          <div className="p-4 bg-[#0D0D11] border border-white/30 rounded-xl space-y-1.5">
            <div className="text-xs text-neutral-400">Map &amp; Server Standing</div>
            <div className="font-display text-lg font-bold text-white truncate">
              {srv.mapName}
              {detail?.mapSize ? ` · ${detail.mapSize}` : ''}
            </div>
            <div className="font-mono-tabular text-xs text-neutral-300">
              {detail?.globalRank ? `Global ${detail.globalRank}` : 'Tracked server'}
              {srv.scorePct !== undefined ? ` · Score ${srv.scorePct}%` : ''}
            </div>
            <div className="font-mono-tabular text-xs text-neutral-400">
              {[
                detail?.regionRank ? `Region ${detail.regionRank}` : null,
                detail?.countryRank ? `Country ${detail.countryRank}` : null,
                !detail?.regionRank && !detail?.countryRank && srv.fps !== undefined
                  ? `Tick ${srv.fps} FPS`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ') || 'Tracked live telemetry'}
            </div>
          </div>
        </div>

        {/* 24-Hour Population Cycle D3 Heatmap */}
        <RustServerDetailHeatmap server={srv} />

        {/* Bio, Links, Wipe History & Map Split */}
        {isLoadingDetail ? (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 animate-pulse">
            <div className="h-72 bg-[#0D0D11] border border-white/25 rounded-xl" />
            <div className="h-72 bg-[#0D0D11] border border-white/25 rounded-xl" />
          </div>
        ) : detail ? (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
            {/* Left 7 cols: Bio, Links & Wipe History */}
            <div className="xl:col-span-7 flex flex-col gap-6">
              <section className="p-5 bg-[#0D0D11] border border-white/30 rounded-xl space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/15">
                  <h2 className="font-display text-base font-bold text-white">
                    Server Bio &amp; Wipe Rules
                  </h2>
                  <a
                    href={detail.server.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-neutral-400 hover:text-white transition-colors"
                  >
                    <span>Source</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </div>

                <div className="text-sm text-neutral-200 leading-relaxed whitespace-pre-line break-words max-h-64 overflow-y-auto pr-1">
                  {detail.bio}
                </div>

                {(detail.links.length > 0 || detail.firstSeen || detail.lastSeen) && (
                  <div className="pt-3 border-t border-white/15 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-3">
                      {detail.links.map((lnk) => (
                        <a
                          key={lnk.url}
                          href={lnk.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/35 bg-[#070709] text-neutral-100 hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] transition-colors"
                        >
                          <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{lnk.label}</span>
                          <ExternalLink className="w-3 h-3 opacity-70" aria-hidden="true" />
                        </a>
                      ))}
                    </div>
                    {(detail.firstSeen || detail.lastSeen) && (
                      <div className="text-neutral-400">
                        {detail.firstSeen ? `Tracked ${detail.firstSeen}` : ''}
                        {detail.firstSeen && detail.lastSeen ? ' · ' : ''}
                        {detail.lastSeen ? `Updated ${detail.lastSeen}` : ''}
                      </div>
                    )}
                  </div>
                )}
              </section>

              {detail.wipeHistory.length > 0 && (
                <section className="p-5 bg-[#0D0D11] border border-white/30 rounded-xl space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/15">
                    <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                      <CalendarClock className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
                      <span>Recent Wipe History</span>
                    </h2>
                    <span className="text-xs text-neutral-400">
                      {detail.wipeHistory.length} recent cycles
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-white/15 text-neutral-400">
                          <th className="py-2 pr-3 font-medium">Wipe Date</th>
                          <th className="py-2 px-3 font-medium">Type</th>
                          <th className="py-2 pl-3 font-medium text-right">Duration</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10 font-mono-tabular">
                        {detail.wipeHistory.map((wipe, idx) => (
                          <tr key={`${wipe.startedLabel}-${idx}`} className="text-neutral-200">
                            <td className="py-2.5 pr-3">
                              {wipe.startedLabel}
                              {wipe.isRunning ? (
                                <span className="ml-2 text-[var(--kur-accent)] font-sans font-semibold">
                                  Active
                                </span>
                              ) : null}
                            </td>
                            <td className="py-2.5 px-3 font-sans">{wipe.typeLabel}</td>
                            <td className="py-2.5 pl-3 text-right text-neutral-300">
                              {wipe.lengthLabel}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </div>

            {/* Right 5 cols: Current Map + Score Breakdown */}
            <div className="xl:col-span-5 flex flex-col gap-6">
              <section className="p-5 bg-[#0D0D11] border border-white/30 rounded-xl space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                    <MapIcon className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
                    <span>Current Map</span>
                  </h2>
                  <span className="font-mono-tabular text-xs text-neutral-400">
                    {detail.server.mapName}
                    {detail.mapSize ? ` · ${detail.mapSize}` : ''}
                  </span>
                </div>

                {detail.mapImageUrl && !mapImgFailed ? (
                  <div className="relative aspect-[16/10] w-full rounded-lg overflow-hidden border border-white/20 bg-[#070709]">
                    <img
                      src={detail.mapImageUrl}
                      alt={`Rust map raster for ${detail.server.name}`}
                      referrerPolicy="no-referrer"
                      onError={() => setMapImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="aspect-[16/10] w-full rounded-lg border border-white/20 bg-[#070709] flex flex-col items-center justify-center gap-2 text-neutral-400 text-xs">
                    <MapIcon className="w-7 h-7 text-neutral-600" aria-hidden="true" />
                    <span>{detail.server.mapName}</span>
                    {detail.mapSize && <span className="font-mono-tabular">World Size {detail.mapSize}</span>}
                  </div>
                )}
              </section>

              {detail.scoreBreakdown.length > 0 && (
                <section className="p-5 bg-[#0D0D11] border border-white/30 rounded-xl space-y-3 flex-1">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/15">
                    <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
                      <span>Server Reliability</span>
                    </h2>
                    {detail.server.scorePct !== undefined && (
                      <span className="font-mono-tabular text-sm font-bold text-[var(--kur-accent)]">
                        {detail.server.scorePct}%
                      </span>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    {detail.scoreBreakdown.slice(0, 6).map((item) => (
                      <div key={item.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-neutral-300">{item.label}</span>
                          <span className="font-mono-tabular text-neutral-200">
                            {item.pct !== null ? `${item.pct}%` : '—'}
                          </span>
                        </div>
                        <div className="h-1.5 bg-white/10 rounded-full overflow-hidden" aria-hidden="true">
                          <div
                            className="h-full bg-white/80"
                            style={{ width: `${item.pct ?? 0}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>
        ) : null}

        {/* Searchable Players Roster Section */}
        <section
          aria-label="Players on this Rust server"
          className="p-5 bg-[#0D0D11] border border-white/40 rounded-xl space-y-4"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-white/15">
            <div className="space-y-0.5">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
                <span>Players on This Server</span>
              </h2>
              <p className="text-xs text-neutral-400">
                {playersMeta?.available
                  ? `${playersMeta.totalTracked.toLocaleString()} indexed players${
                      playersMeta.trackedSince ? ` · tracked since ${playersMeta.trackedSince}` : ''
                    }${appliedPlayerQuery ? ` · filtered by "${appliedPlayerQuery}"` : ''}`
                  : playersMeta?.note || 'Loading live and tracked player roster...'}
              </p>
            </div>

            {playersMeta?.varqServerUrl && (
              <a
                href={playersMeta.varqServerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-neutral-400 hover:text-white transition-colors shrink-0"
              >
                <span>Open Monitor Tracker</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            )}
          </div>

          {/* Player Search & Sort Controls */}
          <form onSubmit={handlePlayerSearchSubmit} className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1 min-w-0">
              <label htmlFor="rust-player-search-input" className="sr-only">
                Search players by nickname on this server
              </label>
              <Search
                className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="rust-player-search-input"
                type="text"
                value={playerQueryInput}
                onChange={(e) => setPlayerQueryInput(e.target.value)}
                placeholder="Search player nickname on this server..."
                className="w-full pl-10 pr-4 py-2 text-sm bg-[#070709] text-white placeholder:text-neutral-500 border border-white/40 rounded-lg focus:outline-none focus:border-[var(--kur-accent)] focus:ring-1 focus:ring-[var(--kur-accent)]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <label htmlFor="rust-player-sort" className="sr-only">
                Sort players by
              </label>
              <select
                id="rust-player-sort"
                value={playerSort}
                onChange={(e) => handlePlayerSortChange(e.target.value as RustPlayerSort)}
                className="px-3 py-2 text-xs font-medium bg-[#070709] text-white border border-white/40 rounded-lg focus:outline-none focus:border-[var(--kur-accent)] cursor-pointer"
              >
                {PLAYER_SORT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    Sort: {opt.label}
                  </option>
                ))}
              </select>

              <button
                type="submit"
                disabled={isLoadingPlayers}
                className="px-4 py-2 text-xs font-semibold bg-[var(--kur-accent)] text-black border border-white rounded-lg hover:brightness-110 disabled:opacity-60 transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                Search Players
              </button>

              {appliedPlayerQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setPlayerQueryInput('');
                    setAppliedPlayerQuery('');
                    setPlayerPage(1);
                    void runPlayerSearch({ query: '', sort: playerSort, page: 1 });
                  }}
                  className="px-3 py-2 text-xs font-medium bg-[#070709] text-neutral-300 border border-white/30 rounded-lg hover:text-white hover:border-white/60 transition-colors cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </form>

          {playersError && (
            <p role="alert" className="text-xs text-red-400">
              {playersError}
            </p>
          )}

          {!isLoadingPlayers && !isLoadingDetail && playersMeta?.streamerMasked && (
            <div className="p-3.5 bg-[#070709] border border-amber-400/40 rounded-lg text-xs text-neutral-300 leading-relaxed">
              <span className="font-semibold text-amber-300">
                Server Censors Nicknames (Facepunch Streamer-Mode):
              </span>{' '}
              This server has <code className="font-mono-tabular text-white">server.censorplayerlist</code>{' '}
              enabled to block offline-raiding and stream-sniping. Live online/offline status and
              session hours are real, while names shown below are Facepunch&apos;s randomized
              Streamer-Mode aliases rather than Steam usernames (servers with censorship disabled
              show real Steam names).
            </div>
          )}

          {isLoadingPlayers || isLoadingDetail ? (
            <div className="space-y-2 animate-pulse" aria-label="Loading players">
              <div className="h-10 bg-[#070709] border border-white/15 rounded-lg" />
              <div className="h-10 bg-[#070709] border border-white/15 rounded-lg" />
              <div className="h-10 bg-[#070709] border border-white/15 rounded-lg" />
              <div className="h-10 bg-[#070709] border border-white/15 rounded-lg" />
            </div>
          ) : players.length === 0 ? (
            <div className="p-6 text-center bg-[#070709] border border-white/15 rounded-lg space-y-2">
              <p className="text-sm text-neutral-300">
                {appliedPlayerQuery
                  ? `No tracked players matched "${appliedPlayerQuery}" on this server.`
                  : playersMeta?.note || 'No tracked players were returned for this server.'}
              </p>
              {appliedPlayerQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setPlayerQueryInput('');
                    setAppliedPlayerQuery('');
                    setPlayerPage(1);
                    void runPlayerSearch({ query: '', sort: playerSort, page: 1 });
                  }}
                  className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-white/40 text-white hover:border-[var(--kur-accent)] cursor-pointer"
                >
                  Reset Player Filter
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-white/20 text-neutral-400">
                      <th className="py-2.5 pr-3 font-medium w-12">#</th>
                      <th className="py-2.5 px-3 font-medium">
                        {playersMeta?.streamerMasked ? 'Streamer Alias (Masked)' : 'Player Nickname'}
                      </th>
                      <th className="py-2.5 px-3 font-medium">Status</th>
                      <th className="py-2.5 px-3 font-medium text-right">Total Hours</th>
                      <th className="py-2.5 px-3 font-medium text-right">Recent (Mo / Wk)</th>
                      <th className="py-2.5 pl-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {players.map((pl, idx) => (
                      <tr
                        key={`${pl.rank}-${pl.name}-${idx}`}
                        className="hover:bg-white/[0.03] transition-colors"
                      >
                        <td className="py-2.5 pr-3 font-mono-tabular text-neutral-400">
                          {pl.rank}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-white">
                          {pl.profileUrl ? (
                            <a
                              href={pl.profileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="hover:text-[var(--kur-accent)] transition-colors inline-flex items-center gap-1.5"
                            >
                              <span>{pl.name}</span>
                              <ExternalLink className="w-3 h-3 opacity-50" aria-hidden="true" />
                            </a>
                          ) : (
                            pl.name
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`font-medium ${
                              pl.online ? 'text-emerald-400' : 'text-neutral-400'
                            }`}
                          >
                            {pl.online ? 'Online' : 'Offline'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular text-neutral-200">
                          {pl.totalHours || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular text-neutral-400">
                          {pl.recentHours || '—'}
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          {playersMeta?.streamerMasked ? (
                            <span className="text-[11px] text-neutral-500 whitespace-nowrap">
                              Masked Alias
                            </span>
                          ) : (
                            onInspectPlayer && (
                              <button
                                type="button"
                                onClick={() => void onInspectPlayer(pl.name)}
                                className="px-2.5 py-1 text-[11px] font-semibold rounded border border-white/35 bg-[#070709] text-neutral-200 hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] transition-colors whitespace-nowrap cursor-pointer"
                              >
                                Scan Steam
                              </button>
                            )
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/15 text-xs">
                <span className="font-mono-tabular text-neutral-400">
                  Page {playerPage} · Showing {players.length} players
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={playerPage <= 1 || isLoadingPlayers}
                    onClick={() => handlePlayerPageChange(playerPage - 1)}
                    className="px-3 py-1.5 rounded-lg border border-white/30 bg-[#070709] text-neutral-200 disabled:opacity-40 hover:border-white/60 transition-colors cursor-pointer"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={players.length < 20 || isLoadingPlayers}
                    onClick={() => handlePlayerPageChange(playerPage + 1)}
                    className="px-3 py-1.5 rounded-lg border border-white/30 bg-[#070709] text-neutral-200 disabled:opacity-40 hover:border-white/60 transition-colors cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    );
  }

  // ========================
  // SERVER BROWSER LIST VIEW
  // ========================
  return (
    <div className="space-y-6">
      {/* Header & Category Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-white/20">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-white">Rust Server Browser</h1>
          <p className="text-xs text-neutral-400">
            Live Official, Community, and Modded Rust servers — click any server to view full bio,
            wipe schedule, pop, and searchable players.
          </p>
        </div>

        <div
          className="flex flex-wrap items-center border border-white/45 rounded-lg p-1 bg-[#070709] shrink-0 self-start lg:self-auto"
          role="group"
          aria-label="Rust server categories"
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

      {/* Server Search Form */}
      <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 min-w-0">
          <label htmlFor="rust-server-search-input" className="sr-only">
            Search Rust servers by name, map, wipe schedule, or IP
          </label>
          <Search
            className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="rust-server-search-input"
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search Rust servers by name, 2x/5x, Solo/Duo/Trio, wipe, or IP..."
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
              <span>Search Servers</span>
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
            onClick={() => setShowHeatmapMatrix((v) => !v)}
            aria-pressed={showHeatmapMatrix}
            className={`px-3.5 py-2.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showHeatmapMatrix
                ? 'bg-white text-black border-white'
                : 'bg-[#0D0D11] text-neutral-300 border-white/35 hover:text-white hover:border-white/60'
            }`}
          >
            24h Matrix
          </button>

          <button
            type="button"
            onClick={handleRefreshList}
            disabled={isLoadingList || isLoadingMore}
            aria-label="Refresh server list"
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
            onClick={() => void loadServers({ category, query: appliedQuery, page, refresh: true })}
            className="px-3 py-1.5 rounded-lg border border-red-300/60 text-white font-semibold hover:bg-red-900/40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Results Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-400">
        <span className="font-mono-tabular">
          Showing {displayedServers.length.toLocaleString()} live servers
          {searchInput.trim() && !appliedQuery
            ? ` (filtered from ${servers.length.toLocaleString()} loaded)`
            : ''}
          {appliedQuery
            ? ` · Global search "${appliedQuery}"`
            : hasMore
              ? ` · Batch ${page} loaded`
              : servers.length > 0
                ? ' · Full catalog loaded'
                : ''}
        </span>
        <span>Sorted by active population</span>
      </div>

      {/* Collapsible Multi-Server 24h Population Cycle D3 Heatmap Matrix */}
      {!isLoadingList && showHeatmapMatrix && displayedServers.length > 0 && (
        <RustServerMatrixHeatmap
          servers={displayedServers}
          onSelectServer={(srv) => void openServerDetail(srv)}
        />
      )}

      {/* Server List */}
      {isLoadingList ? (
        <div className="space-y-3 animate-pulse" aria-label="Loading Rust servers">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-24 bg-[#0D0D11] border border-white/25 rounded-xl" />
          ))}
        </div>
      ) : displayedServers.length === 0 ? (
        <div className="p-8 text-center bg-[#0D0D11] border border-white/30 rounded-xl space-y-3">
          <p className="text-sm text-neutral-200">
            No {category === 'all' ? '' : `${category} `}Rust servers matched your filter
            {searchInput.trim() ? ` ("${searchInput.trim()}")` : ''}
            {!appliedQuery && searchInput.trim()
              ? ' — click Search Servers to query the entire global Rust index.'
              : '.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {searchInput.trim() && searchInput.trim() !== appliedQuery && (
              <button
                type="button"
                onClick={() => {
                  setPage(1);
                  setAppliedQuery(searchInput.trim());
                }}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--kur-accent)] text-black border border-white hover:brightness-110 cursor-pointer"
              >
                Search Global Rust Index
              </button>
            )}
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
              Show All Rust Servers
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {displayedServers.map((srv) => {
            return (
              <div
                key={srv.id}
                role="button"
                tabIndex={0}
                onClick={() => void openServerDetail(srv)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void openServerDetail(srv);
                  }
                }}
                className="w-full text-left p-4 bg-[#0D0D11] border border-white/25 hover:border-[var(--kur-accent)] rounded-xl transition-colors cursor-pointer flex flex-col lg:flex-row lg:items-center justify-between gap-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kur-accent)]"
              >
                {/* Left: Title & Unboxed Typographic Metadata */}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 text-xs text-neutral-400">
                    <span className="font-semibold text-[var(--kur-accent)]">{srv.category}</span>
                    {srv.countryCode && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular text-neutral-300">{srv.countryCode}</span>
                      </>
                    )}
                    {srv.rate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{srv.rate}</span>
                      </>
                    )}
                    {srv.groupLimit && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{srv.groupLimit}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{srv.mapName}</span>
                  </div>

                  <div className="font-display text-base font-bold text-white truncate">
                    {srv.name}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-neutral-400">
                    <span className="font-mono-tabular text-neutral-300">{srv.address}</span>
                    {srv.regionLabel && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{srv.regionLabel}</span>
                      </>
                    )}
                    {srv.fps !== undefined && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{srv.fps} FPS</span>
                      </>
                    )}
                  </div>
                </div>

                {/* Middle: Wipe Schedule & 24h D3 Heatmap */}
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-6 shrink-0">
                  <div className="min-w-[140px] lg:w-44 shrink-0 space-y-0.5">
                    <div className="text-[11px] text-neutral-400">Wipe Schedule</div>
                    <div className="text-xs font-semibold text-white truncate">
                      {srv.wipeDay || srv.wipeCycle || 'Variable / Unlisted'}
                      {srv.wipeCycle && srv.wipeDay ? ` · ${srv.wipeCycle}` : ''}
                    </div>
                    <div className="font-mono-tabular text-[11px] text-neutral-400 truncate">
                      {srv.nextWipeLabel ? `Next ${srv.nextWipeLabel}` : srv.wipeTimeUtc || 'Open server'}
                    </div>
                  </div>

                  <RustServerRowHeatmap server={srv} />

                  {/* Right Actions */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => handleCopyCommand(e, srv)}
                      aria-label={`Copy connect command for ${srv.name}`}
                      className="px-3 py-2 text-xs font-semibold rounded-lg border border-white/35 bg-[#070709] text-neutral-200 hover:border-white hover:text-white transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedId === srv.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copy IP</span>
                        </>
                      )}
                    </button>

                    <span className="px-3 py-2 text-xs font-semibold rounded-lg border border-white/45 bg-white/5 text-white whitespace-nowrap">
                      View Details
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Catalog Batch Load Controls */}
      {!isLoadingList && servers.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/15 text-xs">
          <span className="font-mono-tabular text-neutral-400">
            Loaded {servers.length.toLocaleString()} live servers
            {hasMore ? '' : ' (end of available live batches)'}
          </span>
          <div className="flex items-center gap-2">
            {hasMore && (
              <button
                type="button"
                disabled={isLoadingMore || isLoadingList}
                onClick={() => setPage((p) => p + 1)}
                className="px-4 py-2 rounded-lg border border-white bg-[var(--kur-accent)] text-black font-semibold hover:brightness-110 disabled:opacity-60 transition-all whitespace-nowrap shrink-0 inline-flex items-center gap-2 cursor-pointer"
              >
                {isLoadingMore ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Loading More Servers...</span>
                  </>
                ) : (
                  <span>
                    {appliedQuery ? 'Load Next Search Batch' : 'Load More Live Servers'}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
