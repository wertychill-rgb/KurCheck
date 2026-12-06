import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  ExternalLink,
  GitBranch,
  Globe,
  Loader2,
  MapPin,
  Radio,
  RefreshCw,
  Search,
  Table as TableIcon,
  Trophy,
  Tv,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  fetchCs2TournamentDetail,
  fetchCs2Tournaments,
} from '../utils/lookupClient';
import {
  computeStageStandings,
  formatPrizePool,
  formatTournamentDateRange,
} from '../utils/cs2Tournaments';
import { formatNumberCodedError } from '../utils/errorCodes';
import { Cs2TournamentBracket } from './Cs2TournamentBracket';
import type {
  Cs2TournamentDetail,
  Cs2TournamentFilter,
  Cs2TournamentStream,
  Cs2TournamentSummary,
} from '../types/cs2Tournaments';

interface Cs2TournamentsPanelProps {
  onInspectPlayer?: (nickname: string) => Promise<void>;
}

type TournamentDetailSection = 'brackets' | 'watch' | 'table' | 'teams';

const FILTER_TABS: Array<{ id: Cs2TournamentFilter; label: string }> = [
  { id: 'all', label: 'All Events' },
  { id: 'majors', label: 'Majors & S-Tier' },
  { id: 'live', label: 'Live Now' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'finished', label: 'Completed' },
];

const DETAIL_SECTIONS: Array<{
  id: TournamentDetailSection;
  label: string;
  icon: typeof Tv;
}> = [
  { id: 'brackets', label: 'Brackets & Matches', icon: GitBranch },
  { id: 'watch', label: 'Where to Watch', icon: Tv },
  { id: 'table', label: 'Standings Table', icon: TableIcon },
  { id: 'teams', label: 'Teams & Players', icon: Users },
];

function StatusBadge({ status }: { status: Cs2TournamentSummary['status'] }) {
  if (status === 'current') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-bold rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
        LIVE NOW
      </span>
    );
  }
  if (status === 'upcoming') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded-md bg-amber-500/15 text-amber-300 border border-amber-400/35">
        UPCOMING
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded-md bg-white/10 text-neutral-300 border border-white/20">
      COMPLETED
    </span>
  );
}

function LogoImage({
  src,
  alt = '',
  className,
  fallback,
  lazy = false,
}: {
  src?: string;
  alt?: string;
  className: string;
  fallback: React.ReactNode;
  lazy?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <>{fallback}</>;
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      loading={lazy ? 'lazy' : undefined}
      onError={() => setFailed(true)}
    />
  );
}

function StreamCard({ stream }: { stream: Cs2TournamentStream }) {
  const [imgFailed, setImgFailed] = useState(false);

  const platformColor =
    stream.platform === 'Twitch'
      ? 'text-purple-300 border-purple-400/40 bg-purple-500/15'
      : stream.platform === 'Kick'
        ? 'text-emerald-300 border-emerald-400/40 bg-emerald-500/15'
        : stream.platform === 'YouTube'
          ? 'text-red-300 border-red-400/40 bg-red-500/15'
          : 'text-neutral-300 border-white/25 bg-white/10';

  return (
    <a
      href={stream.rawUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex flex-col justify-between gap-3 p-4 rounded-xl bg-[#0D0D11] border border-white/25 hover:border-[var(--kur-accent)] transition-colors"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {stream.channelImageUrl && !imgFailed ? (
            <img
              src={stream.channelImageUrl}
              alt=""
              onError={() => setImgFailed(true)}
              className="w-10 h-10 rounded-lg object-cover border border-white/20 bg-white/5 shrink-0"
              loading="lazy"
            />
          ) : (
            <div className="w-10 h-10 rounded-lg border border-white/20 bg-white/5 flex items-center justify-center shrink-0">
              <Tv className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0">
            <div className="font-semibold text-sm text-white group-hover:text-[var(--kur-accent)] truncate transition-colors">
              {stream.name}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 mt-1">
              <span className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${platformColor}`}>
                {stream.platform}
              </span>
              <span className="px-1.5 py-0.5 text-[10px] font-semibold uppercase rounded bg-white/10 text-neutral-300 border border-white/15">
                {stream.language}
              </span>
              {stream.official && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-[var(--kur-accent)]/20 text-[var(--kur-accent)] border border-[var(--kur-accent)]/50">
                  OFFICIAL
                </span>
              )}
            </div>
          </div>
        </div>
        <ExternalLink
          className="w-4 h-4 text-neutral-400 group-hover:text-[var(--kur-accent)] shrink-0"
          aria-hidden="true"
        />
      </div>

      <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 text-xs">
        <span className="flex items-center gap-1.5 text-neutral-300 font-mono-tabular">
          <Radio
            className={`w-3.5 h-3.5 ${stream.viewers > 0 ? 'text-emerald-400' : 'text-neutral-500'}`}
            aria-hidden="true"
          />
          {stream.viewers > 0
            ? `${stream.viewers.toLocaleString('en-US')} viewers`
            : 'Broadcast Channel'}
        </span>
        <span className="text-[11px] font-semibold text-[var(--kur-accent)]">
          Watch Stream →
        </span>
      </div>
    </a>
  );
}

export function Cs2TournamentsPanel({ onInspectPlayer }: Cs2TournamentsPanelProps) {
  const [filter, setFilter] = useState<Cs2TournamentFilter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [page, setPage] = useState(1);

  const [tournaments, setTournaments] = useState<Cs2TournamentSummary[]>([]);
  const [counts, setCounts] = useState<Record<Cs2TournamentFilter, number>>({
    all: 0,
    majors: 0,
    live: 0,
    upcoming: 0,
    finished: 0,
  });
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const prevRefreshRef = useRef(0);
  const listSeqRef = useRef(0);
  const detailSeqRef = useRef(0);

  // Selected Tournament Detail State
  const [selectedSummary, setSelectedSummary] = useState<Cs2TournamentSummary | null>(null);
  const [detail, setDetail] = useState<Cs2TournamentDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<TournamentDetailSection>('brackets');
  const [selectedStageId, setSelectedStageId] = useState<number | null>(null);
  const [streamFilter, setStreamFilter] = useState<'all' | 'official'>('all');
  const [teamQuery, setTeamQuery] = useState('');

  const loadDirectory = useCallback(
    async (opts: {
      filter: Cs2TournamentFilter;
      query: string;
      page: number;
      refresh?: boolean;
    }) => {
      const reqId = ++listSeqRef.current;
      if (opts.page > 1) {
        setIsLoadingMore(true);
      } else {
        setIsLoadingList(true);
      }
      setListError(null);

      const res = await fetchCs2Tournaments({
        filter: opts.filter,
        query: opts.query,
        page: opts.page,
        refresh: opts.refresh,
      });

      if (reqId !== listSeqRef.current) return;

      if (!res.ok) {
        setListError(res.error);
        setIsLoadingList(false);
        setIsLoadingMore(false);
        return;
      }

      setCounts(res.data.counts);
      setHasMore(res.data.hasMore);
      setTournaments((prev) => {
        if (opts.page === 1) return res.data.tournaments;
        const map = new Map<number, Cs2TournamentSummary>();
        for (const t of prev) map.set(t.id, t);
        for (const t of res.data.tournaments) map.set(t.id, t);
        return Array.from(map.values());
      });
      setIsLoadingList(false);
      setIsLoadingMore(false);
    },
    [],
  );

  useEffect(() => {
    const isRefresh = refreshNonce !== prevRefreshRef.current;
    prevRefreshRef.current = refreshNonce;
    void loadDirectory({
      filter,
      query: appliedQuery,
      page,
      refresh: isRefresh,
    });
  }, [filter, appliedQuery, page, refreshNonce, loadDirectory]);

  const openTournament = useCallback(
    async (summary: Cs2TournamentSummary, refresh = false) => {
      const reqId = ++detailSeqRef.current;
      setSelectedSummary(summary);
      setDetail(null);
      setDetailError(null);
      setIsLoadingDetail(true);
      setActiveSection('brackets');
      setSelectedStageId(null);
      setStreamFilter('all');
      setTeamQuery('');

      const res = await fetchCs2TournamentDetail({
        slugOrId: summary.slug || String(summary.id),
        refresh,
      });

      if (reqId !== detailSeqRef.current) return;

      if (!res.ok) {
        setDetailError(res.error);
        setIsLoadingDetail(false);
        return;
      }

      setDetail(res.detail);
      const preferredStage =
        res.detail.stages.find((s) => s.status === 'current') ||
        res.detail.stages[res.detail.stages.length - 1] ||
        res.detail.stages[0] ||
        null;
      setSelectedStageId(preferredStage ? preferredStage.id : null);
      // If event has no stages yet but has streams or teams, open the most informative tab
      if (res.detail.stages.length === 0) {
        if (res.detail.streams.length > 0) {
          setActiveSection('watch');
        } else if (res.detail.teams.length > 0) {
          setActiveSection('teams');
        }
      }
      setIsLoadingDetail(false);
    },
    [],
  );

  const activeStage = useMemo(() => {
    if (!detail || detail.stages.length === 0) return null;
    return detail.stages.find((s) => s.id === selectedStageId) || detail.stages[0];
  }, [detail, selectedStageId]);

  const allStageMatches = useMemo(() => {
    if (!detail) return [];
    return detail.stages.flatMap((s) => s.rounds.flatMap((r) => r.matches));
  }, [detail]);

  const standingsRows = useMemo(() => {
    if (!detail) return [];
    return computeStageStandings(activeStage, allStageMatches, detail.teams);
  }, [detail, activeStage, allStageMatches]);

  const filteredStreams = useMemo(() => {
    if (!detail) return [];
    if (streamFilter === 'official') {
      const official = detail.streams.filter((s) => s.official);
      return official.length > 0 ? official : detail.streams;
    }
    return detail.streams;
  }, [detail, streamFilter]);

  const filteredTeams = useMemo(() => {
    if (!detail) return [];
    const q = teamQuery.trim().toLowerCase();
    if (!q) return detail.teams;
    return detail.teams.filter((t) => {
      if (t.name.toLowerCase().includes(q) || (t.acronym || '').toLowerCase().includes(q)) {
        return true;
      }
      return [...t.players, ...t.coaches].some(
        (p) => p.nickname.toLowerCase().includes(q) || p.fullName.toLowerCase().includes(q),
      );
    });
  }, [detail, teamQuery]);

  // ==========================
  // DETAIL HUB VIEW
  // ==========================
  if (selectedSummary) {
    const tour = detail?.tournament ?? selectedSummary;
    const totalPlayersCount = detail
      ? detail.teams.reduce((sum, t) => sum + t.players.length, 0)
      : 0;

    return (
      <div className="space-y-5">
        {/* Top Breadcrumb + Refresh */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedSummary(null);
              setDetail(null);
              setDetailError(null);
            }}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/45 bg-[#0D0D11] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to CS2 Tournaments</span>
          </button>

          <button
            type="button"
            onClick={() => void openTournament(selectedSummary, true)}
            disabled={isLoadingDetail}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/45 bg-[#0D0D11] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoadingDetail ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh Live Data</span>
          </button>
        </div>

        {/* Hero Tournament Header */}
        <div className="relative overflow-hidden rounded-2xl border border-white/50 bg-[#0D0D11] p-5 sm:p-6">
          {tour.bannerUrl && (
            <img
              src={tour.bannerUrl}
              alt=""
              className="absolute inset-0 w-full h-full object-cover opacity-15 pointer-events-none"
            />
          )}
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="flex items-start gap-4 min-w-0">
              <LogoImage
                src={tour.imageUrl}
                alt={`${tour.name} crest`}
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-contain bg-[#070709] border border-white/30 p-1.5 shrink-0"
                fallback={
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-[#070709] border border-white/30 flex items-center justify-center shrink-0">
                    <Trophy className="w-8 h-8 text-[var(--kur-accent)]" aria-hidden="true" />
                  </div>
                }
              />

              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={tour.status} />
                  <span
                    className={`px-2 py-0.5 text-[11px] font-bold rounded-md border ${
                      tour.isMajor
                        ? 'bg-[var(--kur-accent)] text-black border-white'
                        : 'bg-white/10 text-white border-white/25'
                    }`}
                  >
                    {tour.tierLabel}
                  </span>
                  <span className="px-2 py-0.5 text-[11px] font-semibold uppercase rounded-md bg-[#070709] text-neutral-300 border border-white/20">
                    {tour.eventType === 'lan' ? 'LAN Event' : tour.eventType === 'online' ? 'Online' : 'CS2'}
                  </span>
                </div>

                <h1 className="font-display text-xl sm:text-2xl font-bold text-white leading-tight">
                  {tour.name}
                </h1>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[var(--kur-accent)]" aria-hidden="true" />
                    <span>{formatTournamentDateRange(tour.startDate, tour.endDate)}</span>
                  </span>
                  {(detail?.tournament.venueName || tour.locationLabel) && (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[var(--kur-accent)]" aria-hidden="true" />
                      <span>
                        {[detail?.tournament.venueName, tour.locationLabel]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* KPI Strip */}
            <div className="grid grid-cols-3 gap-2.5 shrink-0">
              <div className="px-3.5 py-2.5 rounded-xl bg-[#070709]/90 border border-white/25">
                <div className="text-[10px] uppercase tracking-wider text-neutral-400">
                  Prize Pool
                </div>
                <div className="font-mono-tabular text-sm sm:text-base font-bold text-[var(--kur-accent)] mt-0.5">
                  {formatPrizePool(tour.prizeUsd)}
                </div>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl bg-[#070709]/90 border border-white/25">
                <div className="text-[10px] uppercase tracking-wider text-neutral-400">
                  Teams
                </div>
                <div className="font-mono-tabular text-sm sm:text-base font-bold text-white mt-0.5">
                  {detail ? detail.teams.length : tour.teamsCount || 'TBD'}
                </div>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl bg-[#070709]/90 border border-white/25">
                <div className="text-[10px] uppercase tracking-wider text-neutral-400">
                  Matches
                </div>
                <div className="font-mono-tabular text-sm sm:text-base font-bold text-white mt-0.5">
                  {detail ? detail.totalMatches : '—'}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Loading / Error State */}
        {isLoadingDetail ? (
          <div className="p-10 rounded-2xl border border-white/25 bg-[#0D0D11] flex flex-col items-center justify-center gap-3 text-neutral-300">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--kur-accent)]" aria-hidden="true" />
            <span className="text-sm font-medium">
              Loading live brackets, standings table, team rosters, and broadcast streams...
            </span>
          </div>
        ) : detailError ? (
          <div
            role="alert"
            className="p-6 rounded-2xl border border-red-400/40 bg-red-950/30 text-red-200 text-sm flex flex-wrap items-center justify-between gap-3"
          >
            <span>{formatNumberCodedError(detailError, 502)}</span>
            <button
              type="button"
              onClick={() => void openTournament(selectedSummary, true)}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-red-300/50 hover:bg-red-900/40 cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : detail ? (
          <>
            {/* Quick Where-to-Watch Highlight Bar if streams exist */}
            {detail.streams.length > 0 && activeSection !== 'watch' && (
              <div className="p-3.5 rounded-xl bg-[#0D0D11] border border-white/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-2 rounded-lg bg-[var(--kur-accent)]/15 border border-[var(--kur-accent)]/40 text-[var(--kur-accent)] shrink-0">
                    <Tv className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white">
                      Where to Watch ({detail.streams.length} Channels)
                    </div>
                    <div className="text-[11px] text-neutral-400 truncate">
                      Top streams:{' '}
                      {detail.streams
                        .slice(0, 3)
                        .map((s) => `${s.name} (${s.platform})`)
                        .join(' · ')}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {detail.streams.slice(0, 2).map((s) => (
                    <a
                      key={s.id}
                      href={s.rawUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#070709] border border-white/35 text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] transition-colors"
                    >
                      <span>{s.name}</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  ))}
                  <button
                    type="button"
                    onClick={() => setActiveSection('watch')}
                    className="px-3 py-1 text-xs font-semibold rounded-lg bg-[var(--kur-accent)] text-black border border-white hover:brightness-110 transition-all cursor-pointer"
                  >
                    All Broadcasts
                  </button>
                </div>
              </div>
            )}

            {/* Section Tabs */}
            <div
              role="tablist"
              aria-label="Tournament views"
              className="flex flex-wrap items-center gap-2 border-b border-white/20 pb-3"
            >
              {DETAIL_SECTIONS.map((sec) => {
                const Icon = sec.icon;
                const isSelected = activeSection === sec.id;
                const badgeCount =
                  sec.id === 'watch'
                    ? detail.streams.length
                    : sec.id === 'brackets'
                      ? detail.stages.length
                      : sec.id === 'table'
                        ? standingsRows.length
                        : detail.teams.length;

                return (
                  <button
                    key={sec.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setActiveSection(sec.id)}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--kur-accent)] text-black border-white'
                        : 'bg-[#0D0D11] text-neutral-200 border-white/30 hover:border-white/70 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{sec.label}</span>
                    <span
                      className={`font-mono-tabular text-[11px] px-1.5 py-0.2 rounded ${
                        isSelected ? 'bg-black/15 text-black' : 'bg-white/10 text-neutral-300'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 1. BRACKETS & MATCHES TAB */}
            {activeSection === 'brackets' && (
              <div className="space-y-4">
                {detail.stages.length > 1 && (
                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Tournament stages">
                    {detail.stages.map((st) => {
                      const active = activeStage?.id === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setSelectedStageId(st.id)}
                          className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? 'bg-white text-black border-white'
                              : 'bg-[#0D0D11] text-neutral-200 border-white/30 hover:border-white/70'
                          }`}
                        >
                          <span>{st.title}</span>
                          <span
                            className={`text-[10px] uppercase px-1.5 py-0.5 rounded ${
                              active ? 'bg-black/10 text-black' : 'bg-white/10 text-neutral-400'
                            }`}
                          >
                            {st.formatType}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {activeStage ? (
                  <Cs2TournamentBracket stage={activeStage} />
                ) : (
                  <div className="p-6 rounded-xl bg-[#0D0D11] border border-white/25 text-sm text-neutral-400 text-center">
                    Brackets and match schedules have not been published for this tournament yet.
                  </div>
                )}
              </div>
            )}

            {/* 2. WHERE TO WATCH TAB */}
            {activeSection === 'watch' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      Official Broadcasts &amp; Co-Streams
                    </h2>
                    <p className="text-xs text-neutral-400">
                      Live and official Twitch, Kick, and YouTube channels carrying {tour.name}.
                    </p>
                  </div>
                  {detail.streams.some((s) => s.official) && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setStreamFilter('all')}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                          streamFilter === 'all'
                            ? 'bg-white text-black border-white'
                            : 'bg-[#0D0D11] text-neutral-300 border-white/30'
                        }`}
                      >
                        All ({detail.streams.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setStreamFilter('official')}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                          streamFilter === 'official'
                            ? 'bg-white text-black border-white'
                            : 'bg-[#0D0D11] text-neutral-300 border-white/30'
                        }`}
                      >
                        Official Only ({detail.streams.filter((s) => s.official).length})
                      </button>
                    </div>
                  )}
                </div>

                {filteredStreams.length === 0 ? (
                  <div className="p-8 rounded-xl bg-[#0D0D11] border border-white/25 text-center space-y-2">
                    <Tv className="w-7 h-7 text-neutral-500 mx-auto" aria-hidden="true" />
                    <div className="text-sm font-semibold text-white">
                      No Broadcast Links Published Yet
                    </div>
                    <p className="text-xs text-neutral-400 max-w-md mx-auto">
                      Stream channels appear automatically as soon as match broadcasts go live or organizer feeds are linked.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                    {filteredStreams.map((stream) => (
                      <StreamCard key={stream.id} stream={stream} />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 3. STANDINGS TABLE TAB */}
            {activeSection === 'table' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      {activeStage ? `${activeStage.title} Table` : 'Tournament Standings Table'}
                    </h2>
                    <p className="text-xs text-neutral-400">
                      Computed directly from completed match results, map differentials, and prize placements.
                    </p>
                  </div>
                  {detail.stages.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {detail.stages.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setSelectedStageId(st.id)}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-lg border cursor-pointer ${
                            activeStage?.id === st.id
                              ? 'bg-white text-black border-white'
                              : 'bg-[#0D0D11] text-neutral-300 border-white/30'
                          }`}
                        >
                          {st.title}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {standingsRows.length === 0 ? (
                  <div className="p-8 rounded-xl bg-[#0D0D11] border border-white/25 text-center text-sm text-neutral-400">
                    Participating teams and standings will appear once invites or qualifiers are locked.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-white/25 bg-[#0D0D11]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-white/20 bg-[#070709] text-neutral-400 uppercase tracking-wider text-[11px]">
                          <th className="py-3 px-3.5 font-semibold w-12">#</th>
                          <th className="py-3 px-3.5 font-semibold">Team</th>
                          <th className="py-3 px-3 font-semibold text-center">Played</th>
                          <th className="py-3 px-3 font-semibold text-center">Match W-L</th>
                          <th className="py-3 px-3 font-semibold text-center">Maps W-L</th>
                          <th className="py-3 px-3 font-semibold text-center">Map Diff</th>
                          <th className="py-3 px-3.5 font-semibold text-right">Place / Prize</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {standingsRows.map((row) => (
                          <tr
                            key={row.team.id}
                            className="hover:bg-white/[0.03] transition-colors"
                          >
                            <td className="py-2.5 px-3.5 font-mono-tabular font-bold text-neutral-300">
                              {row.rank}
                            </td>
                            <td className="py-2.5 px-3.5">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <LogoImage
                                  src={row.team.imageUrl}
                                  className="w-6 h-6 rounded object-contain bg-white/5 shrink-0"
                                  lazy
                                  fallback={
                                    <div className="w-6 h-6 rounded bg-white/10 flex items-center justify-center text-[10px] font-bold text-neutral-300 shrink-0">
                                      {(row.team.acronym || row.team.name).slice(0, 2).toUpperCase()}
                                    </div>
                                  }
                                />
                                <div className="min-w-0">
                                  <div className="font-semibold text-white truncate">
                                    {row.team.name}
                                  </div>
                                  <div className="text-[10px] text-neutral-400">
                                    {row.team.rank ? `World #${row.team.rank}` : row.team.acronym || 'CS2'}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-mono-tabular text-center text-neutral-300">
                              {row.played}
                            </td>
                            <td className="py-2.5 px-3 font-mono-tabular text-center font-semibold text-white">
                              {row.recordLabel}
                            </td>
                            <td className="py-2.5 px-3 font-mono-tabular text-center text-neutral-300">
                              {row.mapWins}-{row.mapLosses}
                            </td>
                            <td
                              className={`py-2.5 px-3 font-mono-tabular text-center font-semibold ${
                                row.mapDiff > 0
                                  ? 'text-emerald-400'
                                  : row.mapDiff < 0
                                    ? 'text-red-400'
                                    : 'text-neutral-400'
                              }`}
                            >
                              {row.mapDiff > 0 ? `+${row.mapDiff}` : row.mapDiff}
                            </td>
                            <td className="py-2.5 px-3.5 text-right font-mono-tabular">
                              {row.placeLabel || (row.prizeUsd && row.prizeUsd > 0) ? (
                                <span className="inline-flex items-center gap-1.5">
                                  {row.placeLabel && (
                                    <span className="px-1.5 py-0.5 rounded bg-white/10 text-white font-semibold">
                                      {row.placeLabel}
                                    </span>
                                  )}
                                  {row.prizeUsd && row.prizeUsd > 0 && (
                                    <span className="text-[var(--kur-accent)] font-semibold">
                                      {formatPrizePool(row.prizeUsd)}
                                    </span>
                                  )}
                                </span>
                              ) : (
                                <span className="text-neutral-500">Active</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* 4. TEAMS & PLAYERS TAB */}
            {activeSection === 'teams' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      Participating Teams &amp; Active Rosters ({detail.teams.length} Teams · {totalPlayersCount} Players)
                    </h2>
                    <p className="text-xs text-neutral-400">
                      Click Scan Steam on any pro player to open their Steam profile telemetry.
                    </p>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <label htmlFor="cs2-team-roster-search" className="sr-only">
                      Filter teams or players
                    </label>
                    <Search
                      className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="cs2-team-roster-search"
                      type="text"
                      value={teamQuery}
                      onChange={(e) => setTeamQuery(e.target.value)}
                      placeholder="Filter team or player..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-[#0D0D11] border border-white/30 text-white placeholder:text-neutral-500 focus:outline-none focus:border-[var(--kur-accent)]"
                    />
                  </div>
                </div>

                {filteredTeams.length === 0 ? (
                  <div className="p-8 rounded-xl bg-[#0D0D11] border border-white/25 text-center text-sm text-neutral-400">
                    {detail.teams.length === 0
                      ? 'Teams have not been announced for this upcoming tournament yet.'
                      : 'No teams or players match your filter.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {filteredTeams.map((team) => (
                      <div
                        key={team.id}
                        className="p-4 rounded-xl bg-[#0D0D11] border border-white/25 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/15">
                          <div className="flex items-center gap-3 min-w-0">
                            <LogoImage
                              src={team.imageUrl}
                              className="w-10 h-10 rounded-lg object-contain bg-[#070709] border border-white/20 p-1 shrink-0"
                              lazy
                              fallback={
                                <div className="w-10 h-10 rounded-lg bg-[#070709] border border-white/20 flex items-center justify-center text-xs font-bold text-neutral-300 shrink-0">
                                  {(team.acronym || team.name).slice(0, 3).toUpperCase()}
                                </div>
                              }
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <h3 className="font-bold text-sm text-white truncate">
                                  {team.name}
                                </h3>
                                {team.acronym && (
                                  <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded bg-white/10 text-neutral-300">
                                    {team.acronym}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-neutral-400 flex flex-wrap items-center gap-2 mt-0.5">
                                {team.rank && <span>World Rank #{team.rank}</span>}
                                {team.countryName && <span>· {team.countryName}</span>}
                                {team.coaches.length > 0 && (
                                  <span>· Coach: {team.coaches[0].nickname}</span>
                                )}
                              </div>
                            </div>
                          </div>

                          {(team.place || (team.prizeMoneyUsd && team.prizeMoneyUsd > 0)) && (
                            <div className="text-right shrink-0">
                              {team.place && (
                                <div className="text-xs font-bold text-white">{team.place}</div>
                              )}
                              {team.prizeMoneyUsd && team.prizeMoneyUsd > 0 && (
                                <div className="font-mono-tabular text-[11px] text-[var(--kur-accent)]">
                                  {formatPrizePool(team.prizeMoneyUsd)}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {team.players.length === 0 ? (
                          <div className="text-xs text-neutral-500 py-2">
                            Roster details unavailable for this lineup.
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {team.players.map((player) => (
                              <div
                                key={player.id}
                                className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#070709] border border-white/10"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <LogoImage
                                    src={player.imageUrl}
                                    className="w-7 h-7 rounded-md object-cover bg-white/5 shrink-0"
                                    lazy
                                    fallback={
                                      <div className="w-7 h-7 rounded-md bg-white/10 flex items-center justify-center text-[10px] font-bold text-neutral-300 shrink-0">
                                        {player.nickname.slice(0, 2).toUpperCase()}
                                      </div>
                                    }
                                  />
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-white truncate">
                                      {player.nickname}
                                    </div>
                                    <div className="text-[10px] text-neutral-400 truncate">
                                      {player.fullName}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2.5 shrink-0">
                                  {player.rating6Mo !== null && (
                                    <span
                                      title="6-month average rating"
                                      className="font-mono-tabular text-[11px] px-1.5 py-0.5 rounded bg-white/10 text-neutral-200"
                                    >
                                      {player.rating6Mo.toFixed(2)}
                                    </span>
                                  )}
                                  {onInspectPlayer && (
                                    <button
                                      type="button"
                                      onClick={() => void onInspectPlayer(player.nickname)}
                                      aria-label={`Scan Steam for ${player.nickname}`}
                                      className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold rounded bg-[#0D0D11] border border-white/30 text-neutral-200 hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] transition-colors cursor-pointer"
                                    >
                                      <UserCheck className="w-3 h-3" aria-hidden="true" />
                                      <span>Scan</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        ) : null}
      </div>
    );
  }

  // ==========================
  // DIRECTORY BROWSER VIEW
  // ==========================
  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--kur-accent)]">
            Live Esports Telemetry
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
            <Trophy className="w-5 h-5 text-[var(--kur-accent)]" aria-hidden="true" />
            <span>CS2 Tournaments &amp; Majors</span>
          </h1>
          <p className="text-xs text-neutral-400 mt-0.5">
            Track live Majors, S-Tier events, official broadcast streams, standings tables, brackets, and pro rosters.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setPage(1);
            setRefreshNonce((n) => n + 1);
          }}
          disabled={isLoadingList}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-white/45 bg-[#0D0D11] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] disabled:opacity-50 transition-colors cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${isLoadingList ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Refresh Events</span>
        </button>
      </div>

      {/* Filter Tabs & Search Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Tournament status and tier filters"
          className="flex flex-wrap items-center gap-1.5"
        >
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setFilter(tab.id);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--kur-accent)] text-black border-white'
                    : 'bg-[#0D0D11] text-neutral-200 border-white/30 hover:border-white/70'
                }`}
              >
                <span>{tab.label}</span>
                {counts[tab.id] > 0 && (
                  <span
                    className={`font-mono-tabular text-[11px] ${
                      active ? 'text-black/80' : 'text-neutral-400'
                    }`}
                  >
                    {counts[tab.id]}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setAppliedQuery(searchInput.trim());
          }}
          className="flex items-center gap-2 w-full lg:w-auto"
        >
          <div className="relative flex-1 lg:w-64">
            <label htmlFor="cs2-tournament-search" className="sr-only">
              Search CS2 tournaments
            </label>
            <Search
              className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="cs2-tournament-search"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search Major, IEM, BLAST, city..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-[#0D0D11] border border-white/35 text-white placeholder:text-neutral-500 focus:outline-none focus:border-[var(--kur-accent)]"
            />
          </div>
          <button
            type="submit"
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/45 bg-[#0D0D11] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] transition-colors cursor-pointer"
          >
            Search
          </button>
          {appliedQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setAppliedQuery('');
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-white/25 text-neutral-300 hover:text-white cursor-pointer"
            >
              Clear
            </button>
          )}
        </form>
      </div>

      {/* Directory Content */}
      {isLoadingList ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 animate-pulse">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-44 rounded-xl bg-[#0D0D11] border border-white/20"
            />
          ))}
        </div>
      ) : listError ? (
        <div
          role="alert"
          className="p-6 rounded-xl border border-red-400/40 bg-red-950/30 text-red-200 text-sm flex flex-wrap items-center justify-between gap-3"
        >
          <span>{formatNumberCodedError(listError, 502)}</span>
          <button
            type="button"
            onClick={() => setRefreshNonce((n) => n + 1)}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-red-300/50 hover:bg-red-900/40 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : tournaments.length === 0 ? (
        <div className="p-8 rounded-xl bg-[#0D0D11] border border-white/25 text-center space-y-2">
          <Trophy className="w-7 h-7 text-neutral-500 mx-auto" aria-hidden="true" />
          <div className="text-sm font-semibold text-white">No Tournaments Found</div>
          <p className="text-xs text-neutral-400">
            Try switching filter tabs or clearing your search query.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {tournaments.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => void openTournament(t)}
                className={`group text-left p-4 rounded-xl border transition-all flex flex-col justify-between gap-4 cursor-pointer bg-[#0D0D11] ${
                  t.isMajor && t.status === 'current'
                    ? 'border-[var(--kur-accent)]/80 hover:border-white shadow-[0_0_24px_rgba(0,0,0,0.45)]'
                    : 'border-white/25 hover:border-[var(--kur-accent)]'
                }`}
              >
                <div className="space-y-3 w-full">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <LogoImage
                        src={t.imageUrl}
                        className="w-12 h-12 rounded-xl object-contain bg-[#070709] border border-white/20 p-1 shrink-0"
                        fallback={
                          <div className="w-12 h-12 rounded-xl bg-[#070709] border border-white/20 flex items-center justify-center shrink-0">
                            <Trophy className="w-5 h-5 text-[var(--kur-accent)]" aria-hidden="true" />
                          </div>
                        }
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <StatusBadge status={t.status} />
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-bold rounded border ${
                              t.isMajor
                                ? 'bg-[var(--kur-accent)] text-black border-white'
                                : 'bg-white/10 text-neutral-200 border-white/20'
                            }`}
                          >
                            {t.tierLabel}
                          </span>
                        </div>
                        <h2 className="font-bold text-sm text-white group-hover:text-[var(--kur-accent)] line-clamp-2 transition-colors">
                          {t.name}
                        </h2>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-400">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-neutral-500" aria-hidden="true" />
                      <span>{formatTournamentDateRange(t.startDate, t.endDate)}</span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Globe className="w-3 h-3 text-neutral-500" aria-hidden="true" />
                      <span>
                        {t.locationLabel || (t.eventType === 'lan' ? 'LAN' : 'Online')}
                      </span>
                    </span>
                  </div>
                </div>

                <div className="w-full pt-3 border-t border-white/15 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="text-neutral-400 mr-1.5">Prize:</span>
                    <span className="font-mono-tabular font-bold text-[var(--kur-accent)]">
                      {formatPrizePool(t.prizeUsd)}
                    </span>
                  </div>
                  <div className="font-mono-tabular text-neutral-300">
                    {t.teamsCount > 0 ? `${t.teamsCount} Teams` : `${t.stagesCount || 1} Stages`}
                  </div>
                </div>
              </button>
            ))}
          </div>

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setPage((p) => p + 1)}
                disabled={isLoadingMore}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold rounded-lg border border-white/45 bg-[#0D0D11] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {isLoadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                <span>{isLoadingMore ? 'Loading More...' : 'Load More Tournaments'}</span>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
