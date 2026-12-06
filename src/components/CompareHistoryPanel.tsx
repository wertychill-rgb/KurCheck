import { useEffect, useState } from 'react';
import { GitCompare, History, Trash2 } from 'lucide-react';
import { getRiskMetricLabel, isSocialPlatform } from '../utils/accountForensics';
import type { AccountDossier } from '../types/account';

interface CompareHistoryPanelProps {
  history: AccountDossier[];
  activeDossier: AccountDossier | null;
  onLoadDossier: (dossier: AccountDossier) => void;
  onClearHistory: () => void;
}

export function CompareHistoryPanel({
  history,
  activeDossier,
  onLoadDossier,
  onClearHistory,
}: CompareHistoryPanelProps) {
  const [leftId, setLeftId] = useState<string>(activeDossier?.id ?? history[0]?.id ?? '');
  const [rightId, setRightId] = useState<string>(
    history.find((h) => h.id !== (activeDossier?.id ?? history[0]?.id))?.id ||
      activeDossier?.id ||
      history[0]?.id ||
      '',
  );

  useEffect(() => {
    if (activeDossier && !history.some((h) => h.id === leftId)) {
      setLeftId(activeDossier.id);
    }
    if (!history.some((h) => h.id === rightId)) {
      const other = history.find((h) => h.id !== (activeDossier?.id ?? leftId));
      setRightId(other?.id ?? activeDossier?.id ?? history[0]?.id ?? '');
    }
  }, [activeDossier, history, leftId, rightId]);

  if (history.length === 0 || !activeDossier) {
    return (
      <div className="p-6 bg-[#0D0D11] border border-white/45 rounded-xl space-y-2">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
          <h2 className="font-display text-lg font-semibold text-white">
            Compare &amp; Scan History
          </h2>
        </div>
        <p className="text-sm text-neutral-400">
          No scanned accounts in history yet. Look up a Steam, Roblox, Telegram, Discord,
          Instagram, or Facebook account above to save and compare profiles side by side.
        </p>
      </div>
    );
  }

  const leftAccount = history.find((h) => h.id === leftId) || activeDossier;
  const rightAccount = history.find((h) => h.id === rightId) || history[0] || activeDossier;

  const platformNames: Record<AccountDossier['platform'], string> = {
    steam: 'Steam',
    roblox: 'Roblox',
    telegram: 'Telegram',
    discord: 'Discord',
    instagram: 'Instagram',
    facebook: 'Facebook',
  };
  const formatComparePlatform = (p: AccountDossier['platform']) => platformNames[p];

  const leftSocial = isSocialPlatform(leftAccount.platform);
  const rightSocial = isSocialPlatform(rightAccount.platform);
  const compareRiskRowLabel =
    leftSocial && rightSocial
      ? 'Scam Rate'
      : !leftSocial && !rightSocial
        ? 'Cheater Risk'
        : 'Cheater / Scam Rate';

  const formatCompareHours = (acc: AccountDossier) =>
    acc.platform === 'steam'
      ? `${acc.totalHours.toLocaleString()}h`
      : acc.postsCount !== undefined
        ? `${acc.postsCount.toLocaleString()} public posts`
        : `N/A (${formatComparePlatform(acc.platform)})`;

  return (
    <div className="space-y-6">
      {/* Side-by-Side Comparison Matrix */}
      <section className="p-5 bg-[#0D0D11] border border-white/50 rounded-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/20">
          <div className="flex items-center gap-2">
            <GitCompare className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-white">
              Side-by-Side Account Compare
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Compare account A"
              value={leftAccount.id}
              onChange={(e) => setLeftId(e.target.value)}
              className="px-3 py-1.5 text-xs bg-[#070709] text-white border border-white/45 rounded-lg focus:outline-none focus:border-[var(--kur-accent)] cursor-pointer"
            >
              {history.map((item) => (
                <option key={`l_${item.id}`} value={item.id}>
                  {item.username} ({item.platform})
                </option>
              ))}
            </select>
            <span className="text-xs text-neutral-400">vs</span>
            <select
              aria-label="Compare account B"
              value={rightAccount.id}
              onChange={(e) => setRightId(e.target.value)}
              className="px-3 py-1.5 text-xs bg-[#070709] text-white border border-white/45 rounded-lg focus:outline-none focus:border-[var(--kur-accent)] cursor-pointer"
            >
              {history.map((item) => (
                <option key={`r_${item.id}`} value={item.id}>
                  {item.username} ({item.platform})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/25 text-xs text-neutral-400">
                <th className="py-2.5 pr-4 font-medium">Metric</th>
                <th className="py-2.5 px-4 font-medium text-white">{leftAccount.displayName}</th>
                <th className="py-2.5 pl-4 font-medium text-white">{rightAccount.displayName}</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              <tr className="border-b border-white/10 h-10">
                <td className="text-neutral-400 pr-4">Platform</td>
                <td className="px-4 text-white">{formatComparePlatform(leftAccount.platform)}</td>
                <td className="pl-4 text-white">{formatComparePlatform(rightAccount.platform)}</td>
              </tr>
              <tr className="border-b border-white/10 h-10">
                <td className="text-neutral-400 pr-4">{compareRiskRowLabel}</td>
                <td className="px-4 font-mono-tabular text-white">
                  {leftAccount.forensics.level} ({leftAccount.forensics.score}/100{' '}
                  {getRiskMetricLabel(leftAccount.platform)})
                </td>
                <td className="pl-4 font-mono-tabular text-white">
                  {rightAccount.forensics.level} ({rightAccount.forensics.score}/100{' '}
                  {getRiskMetricLabel(rightAccount.platform)})
                </td>
              </tr>
              <tr className="border-b border-white/10 h-10">
                <td className="text-neutral-400 pr-4">Rarity Tier</td>
                <td className="px-4 font-semibold text-[var(--kur-accent)]">{leftAccount.rarity.tier}</td>
                <td className="pl-4 font-semibold text-[var(--kur-accent)]">{rightAccount.rarity.tier}</td>
              </tr>
              <tr className="border-b border-white/10 h-10">
                <td className="text-neutral-400 pr-4">Account Age</td>
                <td className="px-4 font-mono-tabular text-white">
                  {leftAccount.accountAgeYears > 0
                    ? `${leftAccount.accountAgeYears.toFixed(1)} yrs (${leftAccount.createdAt})`
                    : leftAccount.createdAt}
                </td>
                <td className="pl-4 font-mono-tabular text-white">
                  {rightAccount.accountAgeYears > 0
                    ? `${rightAccount.accountAgeYears.toFixed(1)} yrs (${rightAccount.createdAt})`
                    : rightAccount.createdAt}
                </td>
              </tr>
              <tr className="border-b border-white/10 h-10">
                <td className="text-neutral-400 pr-4">Playtime / Public Posts</td>
                <td className="px-4 font-mono-tabular text-white">
                  {formatCompareHours(leftAccount)}
                </td>
                <td className="pl-4 font-mono-tabular text-white">
                  {formatCompareHours(rightAccount)}
                </td>
              </tr>
              <tr className="border-b border-white/10 h-10">
                <td className="text-neutral-400 pr-4">Inventory Value</td>
                <td className="px-4 font-mono-tabular text-white">
                  ${leftAccount.rarity.estimatedTotalUsd.toLocaleString()} USD
                </td>
                <td className="pl-4 font-mono-tabular text-white">
                  ${rightAccount.rarity.estimatedTotalUsd.toLocaleString()} USD
                </td>
              </tr>
              <tr className="h-10">
                <td className="text-neutral-400 pr-4">Friends / Reach</td>
                <td className="px-4 font-mono-tabular text-white">
                  {leftAccount.friendsCount.toLocaleString()}
                </td>
                <td className="pl-4 font-mono-tabular text-white">
                  {rightAccount.friendsCount.toLocaleString()}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Scan History */}
      <section className="p-5 bg-[#0D0D11] border border-white/50 rounded-xl space-y-4">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/20">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-white" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-white">Recent Scan History</h2>
          </div>
          {history.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-neutral-300 hover:text-red-400 border border-white/30 hover:border-red-400/60 rounded-lg transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset History</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {history.map((item) => {
            const isCurrent = item.id === activeDossier.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onLoadDossier(item)}
                className={`p-3.5 text-left rounded-xl border transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                  isCurrent
                    ? 'bg-[#15151C] border-white'
                    : 'bg-[#070709] border-white/30 hover:border-white'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white truncate">
                    {item.displayName} (@{item.username})
                  </div>
                  <div className="text-xs text-neutral-400 font-mono-tabular mt-0.5 truncate">
                    {formatComparePlatform(item.platform)} · {item.forensics.level} ({item.forensics.score}/100{' '}
                    {getRiskMetricLabel(item.platform)}) · {item.rarity.tier}
                  </div>
                </div>
                <span className="text-xs font-semibold text-[var(--kur-accent)] shrink-0">
                  {isCurrent ? 'Active' : 'Open'}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
