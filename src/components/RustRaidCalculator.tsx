import { useMemo, useState } from 'react';
import { Flame, RotateCcw } from 'lucide-react';
import {
  EXPLOSIVE_CRAFT_COSTS,
  RUST_RAID_TARGETS,
  computeRaidCosts,
  type RaidExplosiveMethod,
} from '../utils/rustClans';

const METHODS: RaidExplosiveMethod[] = ['rockets', 'c4', 'satchels', 'explosive556'];

export function RustRaidCalculator() {
  const [method, setMethod] = useState<RaidExplosiveMethod>('rockets');
  const [quantities, setQuantities] = useState<Record<string, number>>({
    stone_wall: 2,
    garage_door: 2,
    metal_door: 0,
    armored_wall: 0,
    metal_wall: 0,
    armored_door: 0,
    high_stone_wall: 0,
    auto_turret: 0,
  });

  const totals = useMemo(() => computeRaidCosts(quantities, method), [quantities, method]);

  const adjustQty = (id: string, delta: number) => {
    setQuantities((prev) => ({
      ...prev,
      [id]: Math.max(0, Math.min(999, (prev[id] || 0) + delta)),
    }));
  };

  const handleReset = () => {
    setQuantities({
      stone_wall: 0,
      metal_wall: 0,
      armored_wall: 0,
      garage_door: 0,
      metal_door: 0,
      armored_door: 0,
      high_stone_wall: 0,
      auto_turret: 0,
    });
  };

  return (
    <section className="p-5 sm:p-6 rounded-2xl border border-white/25 kur-surface-panel space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-white/15">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--kur-accent)]">
            <Flame className="w-4 h-4" aria-hidden="true" />
            <span>Tactical Clan Planning</span>
          </div>
          <h2 className="font-display text-lg font-bold text-white mt-0.5">
            Rust Raid &amp; Sulfur Cost Calculator
          </h2>
          <p className="text-xs text-neutral-400">
            Compute exact Rust Wiki explosive requirements, sulfur ore nodes, charcoal, and gunpowder for clan raids.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Explosive raid method"
            className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#070709] border border-white/30"
          >
            {METHODS.map((m) => {
              const active = method === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMethod(m)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[var(--kur-accent)] text-black'
                      : 'text-neutral-300 hover:text-white'
                  }`}
                >
                  {EXPLOSIVE_CRAFT_COSTS[m].label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-white/30 bg-[#070709] text-neutral-300 hover:text-white hover:border-white/60 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {/* 4-Column KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-[#070709] border border-white/20">
          <div className="text-[11px] text-neutral-400">
            Required {EXPLOSIVE_CRAFT_COSTS[method].label}
          </div>
          <div className="font-mono-tabular text-xl font-bold text-[var(--kur-accent)] mt-0.5">
            {totals.explosiveCount.toLocaleString('en-US')}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-[#070709] border border-white/20">
          <div className="text-[11px] text-neutral-400">Total Sulfur Required</div>
          <div className="font-mono-tabular text-xl font-bold text-white mt-0.5">
            {totals.sulfur.toLocaleString('en-US')}
          </div>
          <div className="font-mono-tabular text-[11px] text-neutral-400">
            ~{totals.sulfurNodes.toLocaleString('en-US')} sulfur nodes
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-[#070709] border border-white/20">
          <div className="text-[11px] text-neutral-400">Gunpowder</div>
          <div className="font-mono-tabular text-xl font-bold text-white mt-0.5">
            {totals.gunpowder.toLocaleString('en-US')}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-[#070709] border border-white/20">
          <div className="text-[11px] text-neutral-400">Charcoal / LGF</div>
          <div className="font-mono-tabular text-xl font-bold text-white mt-0.5">
            {totals.charcoal.toLocaleString('en-US')}
          </div>
          <div className="font-mono-tabular text-[11px] text-neutral-400">
            {totals.lowGrade > 0 ? `${totals.lowGrade.toLocaleString('en-US')} Low Grade` : 'No LGF needed'}
          </div>
        </div>
      </div>

      {/* Structure Target Stepper Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {RUST_RAID_TARGETS.map((target) => {
          const qty = quantities[target.id] || 0;
          return (
            <div
              key={target.id}
              className={`p-3.5 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                qty > 0
                  ? 'bg-[#120D09] border-[var(--kur-accent)]/60'
                  : 'bg-[#070709] border-white/20'
              }`}
            >
              <div>
                <div className="text-xs font-semibold text-white">{target.label}</div>
                <div className="font-mono-tabular text-[11px] text-neutral-400 mt-0.5">
                  {target.hp.toLocaleString('en-US')} HP · {target.costs[method]} / unit
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => adjustQty(target.id, -1)}
                  disabled={qty <= 0}
                  aria-label={`Decrease ${target.label}`}
                  className="w-8 h-8 rounded-lg border border-white/30 bg-[#0D0D11] text-white font-bold hover:border-white disabled:opacity-35 cursor-pointer"
                >
                  −
                </button>
                <span className="font-mono-tabular text-sm font-bold text-white min-w-[2.5rem] text-center">
                  {qty}
                </span>
                <button
                  type="button"
                  onClick={() => adjustQty(target.id, 1)}
                  aria-label={`Increase ${target.label}`}
                  className="w-8 h-8 rounded-lg border border-white/30 bg-[#0D0D11] text-white font-bold hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
