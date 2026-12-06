import { useState } from 'react';
import { ChevronDown, ChevronUp, Radio, Trophy } from 'lucide-react';
import { partitionStageBracket } from '../utils/cs2Tournaments';
import type {
  Cs2TournamentMatch,
  Cs2TournamentRound,
  Cs2TournamentStage,
} from '../types/cs2Tournaments';

interface Cs2TournamentBracketProps {
  stage: Cs2TournamentStage;
}

function BracketTeamLogo({
  src,
  name,
  acronym,
}: {
  src?: string;
  name: string;
  acronym?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="w-5 h-5 rounded bg-white/10 border border-white/15 flex items-center justify-center text-[9px] font-bold text-neutral-400 shrink-0">
        {!name || name === 'TBD' ? '?' : (acronym || name).slice(0, 2).toUpperCase()}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt=""
      className="w-5 h-5 rounded object-contain bg-white/5 shrink-0"
      onError={() => setFailed(true)}
    />
  );
}

function MatchCard({ match }: { match: Cs2TournamentMatch }) {
  const [showMaps, setShowMaps] = useState(false);

  const isLive = match.status === 'current';
  const isFinished = match.status === 'finished';

  const t1Won =
    isFinished &&
    (match.winnerTeamId != null
      ? match.winnerTeamId === match.team1Id
      : (match.team1Score ?? 0) > (match.team2Score ?? 0));
  const t2Won =
    isFinished &&
    (match.winnerTeamId != null
      ? match.winnerTeamId === match.team2Id
      : (match.team2Score ?? 0) > (match.team1Score ?? 0));

  const formatTimeLabel = (iso?: string) => {
    if (!iso) return 'TBD';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'TBD';
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'UTC',
    }) + ' UTC';
  };

  const hasScore = match.team1Score !== null && match.team2Score !== null;
  const hasPlayedMaps = match.games.some((g) => g.mapName || g.team1Score !== null);

  return (
    <div
      className={`rounded-xl border bg-[#070709] transition-colors ${
        isLive
          ? 'border-emerald-400/70 shadow-[0_0_0_1px_rgba(52,211,153,0.2)]'
          : 'border-white/25 hover:border-white/50'
      }`}
    >
      {/* Match Top Meta Bar */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-white/10 text-[10px] text-neutral-400">
        <span className="font-mono-tabular uppercase tracking-wide">
          BO{match.boType || 3}
        </span>
        <span className="flex items-center gap-1.5">
          {match.streamsCount > 0 && (
            <span className="inline-flex items-center gap-1 text-[var(--kur-accent)] font-semibold">
              <Radio className="w-2.5 h-2.5" aria-hidden="true" />
              <span>{match.streamsCount}</span>
            </span>
          )}
          {isLive ? (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              LIVE
            </span>
          ) : isFinished ? (
            <span className="text-neutral-400 font-medium">Final</span>
          ) : (
            <span className="truncate max-w-[115px]">{formatTimeLabel(match.startDate)}</span>
          )}
        </span>
      </div>

      {/* Team Rows */}
      <div className="divide-y divide-white/10">
        {[
          {
            id: match.team1Id,
            name: match.team1Name,
            acronym: match.team1Acronym,
            logo: match.team1ImageUrl,
            score: match.team1Score,
            won: t1Won,
            lost: t2Won,
          },
          {
            id: match.team2Id,
            name: match.team2Name,
            acronym: match.team2Acronym,
            logo: match.team2ImageUrl,
            score: match.team2Score,
            won: t2Won,
            lost: t1Won,
          },
        ].map((side, idx) => (
          <div
            key={`${match.id}-side-${idx}`}
            className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${
              side.won
                ? 'bg-white/[0.04] text-white font-semibold'
                : side.lost
                  ? 'text-neutral-400'
                  : 'text-neutral-200'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <BracketTeamLogo src={side.logo} name={side.name} acronym={side.acronym} />
              <span className="truncate">
                {side.name || 'TBD'}
              </span>
            </div>
            <span
              className={`font-mono-tabular text-xs shrink-0 px-1.5 py-0.5 rounded ${
                side.won
                  ? 'text-[var(--kur-accent)] bg-[var(--kur-accent)]/10 font-bold'
                  : 'text-neutral-300'
              }`}
            >
              {hasScore && side.score !== null ? side.score : '—'}
            </span>
          </div>
        ))}
      </div>

      {/* Expandable Map Breakdown */}
      {hasPlayedMaps && (
        <div className="border-t border-white/10">
          <button
            type="button"
            onClick={() => setShowMaps((v) => !v)}
            aria-expanded={showMaps}
            className="w-full flex items-center justify-between px-3 py-1 text-[10px] text-neutral-400 hover:text-white transition-colors cursor-pointer"
          >
            <span>{match.games.length} Map{match.games.length === 1 ? '' : 's'}</span>
            {showMaps ? (
              <ChevronUp className="w-3 h-3" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3 h-3" aria-hidden="true" />
            )}
          </button>
          {showMaps && (
            <div className="px-3 pb-2 space-y-1">
              {match.games.map((g, i) => (
                <div
                  key={g.id || i}
                  className="flex items-center justify-between gap-2 text-[11px] text-neutral-300 bg-white/[0.03] rounded px-2 py-0.5"
                >
                  <span className="truncate">{g.mapName || `Map ${i + 1}`}</span>
                  <span className="font-mono-tabular text-white shrink-0">
                    {g.team1Score ?? '—'} : {g.team2Score ?? '—'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function BracketColumnGrid({
  rounds,
  title,
  accentLabel,
}: {
  rounds: Cs2TournamentRound[];
  title?: string;
  accentLabel?: string;
}) {
  if (rounds.length === 0) return null;

  return (
    <div className="space-y-3">
      {title && (
        <div className="flex items-center gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-white">{title}</h4>
          {accentLabel && (
            <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-white/10 text-neutral-300 border border-white/15">
              {accentLabel}
            </span>
          )}
        </div>
      )}
      <div className="overflow-x-auto pb-2">
        <div className="inline-flex min-w-full gap-4 items-stretch">
          {rounds.map((round, roundIdx) => (
            <div
              key={round.id}
              className="flex flex-col min-w-[235px] max-w-[265px] flex-1"
            >
              <div className="mb-3 px-3 py-1.5 rounded-lg bg-[#0D0D11] border border-white/20 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                  {round.bracketType === 'grand_final' && (
                    <Trophy className="w-3.5 h-3.5 text-[var(--kur-accent)] shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate">{round.name}</span>
                </span>
                <span className="font-mono-tabular text-[11px] text-neutral-400 shrink-0">
                  {round.matches.length}
                </span>
              </div>
              <div
                className={`flex-1 flex flex-col gap-3 ${
                  roundIdx > 0 ? 'justify-around' : 'justify-start'
                }`}
              >
                {round.matches.length === 0 ? (
                  <div className="p-4 rounded-xl border border-dashed border-white/20 text-xs text-neutral-500 text-center">
                    Matches not seeded yet
                  </div>
                ) : (
                  round.matches.map((match) => (
                    <div key={match.id} className="relative flex items-center">
                      <div className="w-full">
                        <MatchCard match={match} />
                      </div>
                      {roundIdx < rounds.length - 1 && (
                        <div
                          className="hidden md:block w-4 h-px bg-white/25 shrink-0 -mr-4"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Cs2TournamentBracket({ stage }: Cs2TournamentBracketProps) {
  const partitioned = partitionStageBracket(stage);

  if (stage.rounds.length === 0) {
    return (
      <div className="p-6 rounded-xl border border-white/20 bg-[#0D0D11] text-sm text-neutral-400 text-center">
        No bracket rounds have been published for {stage.title} yet.
      </div>
    );
  }

  if (partitioned.mode === 'swiss') {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {partitioned.swissRounds.map((round) => (
            <div
              key={round.id}
              className="p-3.5 rounded-xl bg-[#0D0D11] border border-white/25 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/15">
                <h4 className="text-xs font-bold uppercase tracking-wider text-white">
                  {round.name}
                </h4>
                <span className="font-mono-tabular text-[11px] text-neutral-400">
                  {round.matches.length} matches
                </span>
              </div>
              <div className="space-y-2.5">
                {round.matches.map((match) => (
                  <MatchCard key={match.id} match={match} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const hasDoubleElim = partitioned.lowerRounds.length > 0;

  return (
    <div className="space-y-6">
      <div className="p-4 rounded-xl bg-[#0D0D11] border border-white/25 space-y-6">
        <BracketColumnGrid
          rounds={partitioned.upperRounds}
          title={hasDoubleElim ? 'Upper Bracket' : 'Elimination Bracket'}
          accentLabel={stage.formatType.toUpperCase()}
        />

        {partitioned.grandFinalRounds.length > 0 && (
          <div className="pt-4 border-t border-white/15">
            <BracketColumnGrid
              rounds={partitioned.grandFinalRounds}
              title="Grand Final"
              accentLabel="CHAMPIONSHIP"
            />
          </div>
        )}

        {hasDoubleElim && (
          <div className="pt-4 border-t border-white/15">
            <BracketColumnGrid
              rounds={partitioned.lowerRounds}
              title="Lower Bracket"
              accentLabel="ELIMINATION"
            />
          </div>
        )}
      </div>
    </div>
  );
}
