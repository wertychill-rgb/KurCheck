import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Gift, Lock, Package, Search } from 'lucide-react';
import { filterAndSortInventory } from '../utils/accountForensics';
import type { AccountDossier, ItemRarity } from '../types/account';

interface InventoryPanelProps {
  dossier: AccountDossier;
}

const INVENTORY_PAGE_SIZE = 36;

function getRarityBorderClass(rarity: ItemRarity): string {
  switch (rarity) {
    case 'Contraband':
    case 'Limited U':
      return 'border-[var(--kur-accent)]';
    case 'Covert':
    case 'Limited':
      return 'border-red-400/80';
    case 'Mythical':
      return 'border-amber-400/70';
    case 'Rare':
      return 'border-sky-400/60';
    default:
      return 'border-white/35';
  }
}

export function InventoryPanel({ dossier }: InventoryPanelProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [sortBy, setSortBy] = useState<'value-desc' | 'value-asc' | 'rarity' | 'name'>('value-desc');
  const [visibleLimit, setVisibleLimit] = useState(INVENTORY_PAGE_SIZE);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setSearch('');
    setCategory('All');
    setVisibleLimit(INVENTORY_PAGE_SIZE);
    setFailedImages({});
  }, [dossier.id]);

  useEffect(() => {
    setVisibleLimit(INVENTORY_PAGE_SIZE);
  }, [search, category, sortBy]);

  const categories = useMemo(() => {
    const games = Array.from(new Set(dossier.inventory.map((i) => i.game)));
    return ['All', ...games];
  }, [dossier.inventory]);

  const filteredItems = useMemo(
    () => filterAndSortInventory(dossier.inventory, search, category, sortBy),
    [dossier.inventory, search, category, sortBy],
  );

  const visibleItems = useMemo(
    () => filteredItems.slice(0, visibleLimit),
    [filteredItems, visibleLimit],
  );

  const remainingCount = Math.max(0, filteredItems.length - visibleItems.length);

  const platformNames: Record<AccountDossier['platform'], string> = {
    steam: 'Steam',
    roblox: 'Roblox',
    telegram: 'Telegram',
    discord: 'Discord',
    instagram: 'Instagram',
    facebook: 'Facebook',
  };
  const platformPretty = platformNames[dossier.platform];

  const giftItems = dossier.giftsProfile?.items ?? [];
  const filteredGifts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return giftItems;
    return giftItems.filter(
      (gift) =>
        gift.name.toLowerCase().includes(q) ||
        gift.type.toLowerCase().includes(q) ||
        gift.valueLabel.toLowerCase().includes(q),
    );
  }, [giftItems, search]);

  const totalDisplayedCount = Math.max(dossier.inventory.length, giftItems.length);

  return (
    <div className="space-y-6">
      {/* Header & Valuation Summary */}
      <div className="p-5 bg-[#0D0D11] border border-white/50 rounded-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            Full Inventory, Gifts &amp; Collectibles
          </h2>
          <p className="mt-1 text-xs text-neutral-400 font-mono-tabular">
            {totalDisplayedCount} {totalDisplayedCount === 1 ? 'item' : 'items'} indexed · Est. $
            {dossier.rarity.estimatedTotalUsd.toLocaleString()} USD
            {dossier.platform === 'roblox'
              ? ` · ${dossier.rarity.estimatedRobuxRap.toLocaleString()} RAP`
              : dossier.platform === 'telegram' && dossier.fragmentTonPrice
                ? ` · ${dossier.fragmentTonPrice.toLocaleString()} TON`
                : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <label htmlFor="inventory-search" className="sr-only">
              Search inventory items
            </label>
            <Search
              className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="inventory-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search skins, handles, badges..."
              className="pl-8 pr-3 py-1.5 text-xs bg-[#070709] text-white border border-white/45 rounded-lg focus:outline-none focus:border-[var(--kur-accent)]"
            />
          </div>

          <select
            aria-label="Sort inventory"
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as 'value-desc' | 'value-asc' | 'rarity' | 'name')
            }
            className="px-3 py-1.5 text-xs bg-[#070709] text-white border border-white/45 rounded-lg focus:outline-none focus:border-[var(--kur-accent)] cursor-pointer"
          >
            <option value="value-desc">Value: High to Low</option>
            <option value="value-asc">Value: Low to High</option>
            <option value="rarity">Rarity Tier</option>
            <option value="name">Name (A-Z)</option>
          </select>
        </div>
      </div>

      {/* Category Filter Tabs */}
      {categories.length > 1 && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Inventory game filter">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                category === cat
                  ? 'bg-white text-black border-white'
                  : 'bg-[#0D0D11] text-neutral-300 border-white/35 hover:border-white hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {/* Gifts & Profile Collectibles Section */}
      {filteredGifts.length > 0 && (
        <section className="p-5 bg-[#0D0D11] border border-white/45 rounded-xl space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/20">
            <div className="flex items-center gap-2">
              <Gift className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold text-white">
                Gifts &amp; Profile Collectibles ({filteredGifts.length})
              </h3>
            </div>
            <span className="text-xs text-neutral-400">{platformPretty}</span>
          </div>
          {dossier.giftsProfile?.summary && (
            <p className="text-xs text-neutral-300 leading-relaxed">{dossier.giftsProfile.summary}</p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {filteredGifts.map((gift) => (
              <div
                key={gift.id}
                className="p-3.5 bg-[#070709] border border-[var(--kur-accent)]/60 rounded-lg flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {gift.iconUrl && !failedImages[`gift_${gift.id}`] ? (
                    <img
                      src={gift.iconUrl}
                      alt={gift.name}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [`gift_${gift.id}`]: true }))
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
                    aria-label={`Open collectible ${gift.name}`}
                    className="p-1 text-neutral-400 hover:text-[var(--kur-accent)] transition-colors shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Privacy Notice, Rate-Limit Notice, or Item Grid */}
      {dossier.privacy.inventoryPrivate && dossier.inventory.length > 0 && (
        <div className="p-4 bg-[#0D0D11] border border-amber-400/50 rounded-xl flex items-start gap-3">
          <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-xs text-neutral-300">
            Full {platformPretty} inventory is set to private — showing publicly visible{' '}
            {dossier.platform === 'roblox' ? 'equipped avatar skins & items' : 'profile showcase items'}.
          </p>
        </div>
      )}

      {dossier.privacy.inventoryPrivate && dossier.inventory.length === 0 ? (
        <div className="p-6 bg-[#0D0D11] border border-white/45 rounded-xl flex items-start gap-3.5">
          <Lock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <div className="text-sm font-semibold text-white">
              {dossier.platform === 'discord'
                ? 'Discord Cosmetics Require Snowflake User ID'
                : 'Inventory Privacy Enabled'}
            </div>
            <p className="mt-1 text-xs text-neutral-400">
              {dossier.platform === 'discord'
                ? 'Username-only lookups check live handle registration. Provide a 17–20 digit Discord User ID to inspect avatar decorations and profile nameplates.'
                : `This user has restricted public inventory viewing on ${platformPretty}. Limiteds, skins, and tradable assets cannot be enumerated publicly.`}
            </p>
          </div>
        </div>
      ) : dossier.privacy.inventoryRateLimited && dossier.inventory.length === 0 && filteredGifts.length === 0 ? (
        <div className="p-6 bg-[#0D0D11] border border-amber-400/55 rounded-xl flex items-start gap-3.5">
          <Lock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <div className="text-sm font-semibold text-white">
              {platformPretty} Inventory Upstream Rate-Limited (HTTP 429)
            </div>
            <p className="mt-1 text-xs text-neutral-300 leading-relaxed">
              {platformPretty} temporarily throttled public inventory requests from the lookup server. Wait a few seconds and click Re-scan, or open the profile directly on {platformPretty}.
            </p>
          </div>
        </div>
      ) : filteredItems.length === 0 && filteredGifts.length === 0 ? (
        <div className="p-6 bg-[#0D0D11] border border-white/40 rounded-xl text-sm text-neutral-400">
          {search.trim()
            ? 'No inventory items or collectibles match your search.'
            : 'No inventory items or collectibles found on this public profile.'}
        </div>
      ) : filteredItems.length === 0 ? null : (
        <>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-4">
            {visibleItems.map((item) => {
              const showImg = Boolean(item.iconUrl) && !failedImages[item.id];
              return (
                <div
                  key={item.id}
                  className={`p-4 bg-[#0D0D11] border rounded-xl flex flex-col justify-between gap-3 transition-colors hover:bg-[#13131A] min-w-0 ${getRarityBorderClass(
                    item.rarity,
                  )}`}
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-14 h-14 rounded-lg border border-white/30 bg-[#070709] overflow-hidden shrink-0 flex items-center justify-center">
                      {showImg ? (
                        <img
                          src={item.iconUrl}
                          alt={item.name}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImages((prev) => (prev[item.id] ? prev : { ...prev, [item.id]: true }))
                          }
                          className="w-full h-full object-contain p-1"
                        />
                      ) : (
                        <Package className="w-6 h-6 text-neutral-500" aria-hidden="true" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-white leading-snug line-clamp-2">
                        {item.name}
                      </div>
                      <div className="mt-1 text-xs text-neutral-400 truncate">
                        {item.game} · {item.category}
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-white/15 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                    <div className="flex items-center gap-2 text-neutral-300 whitespace-nowrap">
                      <span className="font-semibold text-white">{item.rarity}</span>
                      {item.serialNumber !== null && item.serialNumber !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular text-[var(--kur-accent)]">
                            #{item.serialNumber}
                          </span>
                        </>
                      )}
                      {item.floatValue && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">Float {item.floatValue}</span>
                        </>
                      )}
                    </div>

                    <div className="font-mono-tabular font-semibold text-white whitespace-nowrap">
                      {item.robuxRap
                        ? `${item.robuxRap.toLocaleString()} RAP ($${item.estimatedUsd.toLocaleString()})`
                        : item.estimatedUsd > 0
                          ? `$${item.estimatedUsd.toLocaleString()}`
                          : item.tradable
                            ? 'Tradable'
                            : 'Untradable'}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {remainingCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-[#0D0D11] border border-white/35 rounded-xl">
              <span className="text-xs text-neutral-400 font-mono-tabular">
                Showing {visibleItems.length} of {filteredItems.length} matching items
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((n) => n + INVENTORY_PAGE_SIZE)}
                  className="px-3.5 py-1.5 text-xs font-semibold bg-white text-black rounded-lg hover:bg-[var(--kur-accent)] transition-colors cursor-pointer"
                >
                  Load {Math.min(INVENTORY_PAGE_SIZE, remainingCount)} More
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleLimit(filteredItems.length)}
                  className="px-3.5 py-1.5 text-xs font-semibold border border-white/50 text-white rounded-lg hover:bg-white hover:text-black transition-colors cursor-pointer"
                >
                  Show All ({filteredItems.length})
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
