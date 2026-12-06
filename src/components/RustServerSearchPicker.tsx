import { useEffect, useState } from 'react';
import { Check, Plus, RefreshCw, Search, Server, X } from 'lucide-react';
import type { RustServerCategory, RustServerSummary } from '../types/rust';
import { fetchRustServers } from '../utils/lookupClient';
import { CLAN_LIMITS, parseServerListText, toggleServerInList } from '../utils/rustClans';
import { Dynamic200HzLoader } from './Dynamic200HzLoader';

interface RustServerSearchPickerProps {
  valueText: string;
  onChangeText: (nextText: string) => void;
}

const CATEGORIES: Array<{ id: RustServerCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'official', label: 'Official' },
  { id: 'community', label: 'Community' },
  { id: 'modded', label: 'Modded' },
];

export function RustServerSearchPicker({
  valueText,
  onChangeText,
}: RustServerSearchPickerProps) {
  const [serverMode, setServerMode] = useState<'search' | 'manual'>('search');
  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState<RustServerCategory>('all');
  const [servers, setServers] = useState<RustServerSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedList = parseServerListText(valueText);
  const selectedSet = new Set(selectedList.map((s) => s.toLowerCase()));

  useEffect(() => {
    if (serverMode !== 'search') return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setIsLoading(true);
      setError(null);
      void fetchRustServers({ category, query: searchQuery, page: 1 }).then((res) => {
        if (cancelled) return;
        setIsLoading(false);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setServers(res.data.servers.slice(0, 18));
      });
    }, searchQuery.trim() ? 240 : 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [category, searchQuery, serverMode]);

  const handleToggleServer = (name: string) => {
    onChangeText(toggleServerInList(valueText, name, CLAN_LIMITS.SERVERS_MAX));
  };

  return (
    <div className="p-4 rounded-xl bg-[#070709] border border-white/20 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-white">
          <Server className="w-3.5 h-3.5 text-[var(--kur-accent)]" aria-hidden="true" />
          <span>
            Primary Servers ({selectedList.length}/{CLAN_LIMITS.SERVERS_MAX})
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Primary server input mode"
          className="flex items-center gap-1 p-0.5 rounded-lg bg-[#0D0D11] border border-white/25"
        >
          <button
            type="button"
            role="tab"
            aria-selected={serverMode === 'search'}
            onClick={() => setServerMode('search')}
            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
              serverMode === 'search'
                ? 'bg-[var(--kur-accent)] text-black'
                : 'text-neutral-300 hover:text-white'
            }`}
          >
            Search Site Servers
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={serverMode === 'manual'}
            onClick={() => setServerMode('manual')}
            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
              serverMode === 'manual'
                ? 'bg-white text-black'
                : 'text-neutral-300 hover:text-white'
            }`}
          >
            Manual Entry
          </button>
        </div>
      </div>

      {/* Selected Servers Chips */}
      {selectedList.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedList.map((srv) => (
            <span
              key={srv}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border border-[var(--kur-accent)]/50 bg-[#140D09] text-white"
            >
              <span className="truncate max-w-[220px]">{srv}</span>
              <button
                type="button"
                onClick={() => handleToggleServer(srv)}
                aria-label={`Remove server ${srv}`}
                className="text-neutral-400 hover:text-red-300 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {serverMode === 'search' ? (
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search live Rust servers (e.g. Rustoria, Rustafied, Moose, Vital, 2x)..."
                aria-label="Search KurCheck Rust servers"
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-[#0D0D11] border border-white/25 text-white placeholder:text-neutral-500 focus:border-[var(--kur-accent)] outline-none"
              />
            </div>

            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#0D0D11] border border-white/25 shrink-0">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                    category === cat.id
                      ? 'bg-[var(--kur-accent)] text-black'
                      : 'text-neutral-300 hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded-lg bg-amber-950/50 border border-amber-400/40 text-[11px] text-amber-200 flex items-center justify-between gap-2">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setCategory((c) => c)}
                className="inline-flex items-center gap-1 font-semibold underline cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Retry
              </button>
            </div>
          )}

          {isLoading && servers.length === 0 ? (
            <Dynamic200HzLoader compact label="Searching live Rust servers on KurCheck..." />
          ) : servers.length === 0 ? (
            <div className="p-3 rounded-lg border border-dashed border-white/20 text-xs text-neutral-400">
              No live servers matched &ldquo;{searchQuery}&rdquo;. Try another query or switch to Manual Entry.
            </div>
          ) : (
            <div className="max-h-52 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
              {servers.map((srv) => {
                const isSelected = selectedSet.has(srv.name.toLowerCase());
                const disabledAdd = !isSelected && selectedList.length >= CLAN_LIMITS.SERVERS_MAX;
                return (
                  <button
                    key={srv.id}
                    type="button"
                    disabled={disabledAdd}
                    onClick={() => handleToggleServer(srv.name)}
                    className={`p-2 rounded-lg border text-left transition-colors flex items-center justify-between gap-2 cursor-pointer disabled:opacity-45 ${
                      isSelected
                        ? 'bg-[#160F0A] border-[var(--kur-accent)] text-white'
                        : 'bg-[#0D0D11] border-white/15 text-neutral-200 hover:border-white/45'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{srv.name}</div>
                      <div className="text-[10px] font-mono-tabular text-neutral-400 truncate">
                        {srv.category} · {srv.players}/{srv.maxPlayers} online
                        {srv.countryCode || srv.regionLabel ? ` · ${srv.countryCode || srv.regionLabel}` : ''}
                      </div>
                    </div>
                    <span
                      className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-[var(--kur-accent)] text-black'
                          : 'bg-white/10 text-neutral-300'
                      }`}
                    >
                      {isSelected ? (
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <label className="block space-y-1 text-xs">
          <span className="text-neutral-400">
            Enter server names separated by commas (up to {CLAN_LIMITS.SERVERS_MAX})
          </span>
          <input
            type="text"
            value={valueText}
            onChange={(e) => onChangeText(e.target.value)}
            placeholder="Rustoria US Main, Vital Monthly, Moose Biweekly"
            className="w-full px-3 py-2 rounded-lg bg-[#0D0D11] border border-white/30 text-white focus:border-[var(--kur-accent)] outline-none"
          />
        </label>
      )}
    </div>
  );
}
