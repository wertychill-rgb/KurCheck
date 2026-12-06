import {
  Clock,
  Crosshair,
  Gamepad2,
  GitCompare,
  LogIn,
  LogOut,
  Package,
  Server,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trophy,
  Users,
} from 'lucide-react';
import type { AccountDossier, SteamAuthUser, WorkspaceTab } from '../types/account';
import {
  BACKDROP_PRESETS,
  getBackdropPreset,
  type AppearanceSettings,
  type BackdropPresetId,
} from '../utils/appearance';
import { THEME_STOCK_IMAGES } from '../utils/themeAssets';
import { SplitsPromoBanner } from './SplitsPromoBanner';

interface SidebarNavProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  dossier: AccountDossier | null;
  historyCount: number;
  appearance: AppearanceSettings;
  onSelectBackdrop: (id: BackdropPresetId) => void;
  isCustomizing: boolean;
  onToggleCustomize: () => void;
  steamUser: SteamAuthUser | null;
  isSteamAuthLoading: boolean;
  steamAuthError: string | null;
  steamManualUrl: string | null;
  onLoginSteam: () => void;
  onInspectMySteam: () => void;
  onLogoutSteam: () => void;
}

const BASE_NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  socialLabel?: string;
  icon: typeof ShieldAlert;
}> = [
  { id: 'overview', label: 'Overview & Risk', icon: ShieldAlert },
  { id: 'hours', label: 'Hours & Games', socialLabel: 'Posts & Activity', icon: Clock },
  { id: 'inventory', label: 'Full Inventory', socialLabel: 'Gifts & Items', icon: Package },
  { id: 'friends', label: 'Friends Network', socialLabel: 'Contacts & Groups', icon: Users },
  { id: 'compare', label: 'Compare & History', icon: GitCompare },
  { id: 'rust-clans', label: 'Rust Clans', icon: Shield },
  { id: 'rust-servers', label: 'Rust Servers', icon: Server },
  { id: 'cs2-servers', label: 'CS2 Servers', icon: Crosshair },
  { id: 'cs2-tournaments', label: 'CS2 Tournaments', icon: Trophy },
  { id: 'roblox-servers', label: 'Roblox Servers', icon: Gamepad2 },
];

const TARGET_ID_PREFIX: Record<AccountDossier['platform'], string> = {
  steam: 'SteamID64',
  roblox: 'Roblox ID',
  telegram: 'Telegram',
  discord: 'Discord',
  instagram: 'Instagram',
  facebook: 'Facebook',
};

export function SidebarNav({
  activeTab,
  onSelectTab,
  dossier,
  historyCount,
  appearance,
  onSelectBackdrop,
  isCustomizing,
  onToggleCustomize,
  steamUser,
  isSteamAuthLoading,
  steamAuthError,
  steamManualUrl,
  onLoginSteam,
  onInspectMySteam,
  onLogoutSteam,
}: SidebarNavProps) {
  const isSocial =
    dossier?.platform === 'telegram' ||
    dossier?.platform === 'discord' ||
    dossier?.platform === 'instagram' ||
    dossier?.platform === 'facebook';

  const getCountLabel = (tabId: WorkspaceTab): string | null => {
    if (tabId === 'compare') return `${historyCount}`;
    if (!dossier) return null;
    if (tabId === 'hours') {
      if (isSocial) return `${dossier.posts?.length ?? 0}`;
      return dossier.platform === 'steam'
        ? `${dossier.games.length}`
        : `${dossier.favoritedGames.length}`;
    }
    if (tabId === 'inventory') {
      return `${Math.max(dossier.inventory.length, dossier.giftsProfile?.items.length ?? 0)}`;
    }
    if (tabId === 'friends') {
      if (isSocial) {
        return `${(dossier.contacts?.length ?? 0) + (dossier.groups?.length ?? 0)}`;
      }
      return `${dossier.friendsCount}`;
    }
    return null;
  };

  const targetIdPrefix = dossier ? TARGET_ID_PREFIX[dossier.platform] : 'ID';

  const activePresetLabel =
    appearance.backdropId === 'custom-image'
      ? 'Custom Wallpaper'
      : getBackdropPreset(appearance.backdropId).label;

  return (
    <>
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden md:flex flex-col justify-between w-60 shrink-0 border-r border-white/25 bg-[#070709]/85 p-3 gap-3 overflow-y-auto">
        <nav aria-label="Profile analysis tools" className="space-y-1">
          {BASE_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const count = getCountLabel(item.id);
            const displayLabel = isSocial && item.socialLabel ? item.socialLabel : item.label;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-[var(--kur-accent)] text-black border-white font-semibold'
                    : 'bg-transparent text-neutral-200 border-transparent hover:border-white/40 hover:bg-[#0D0D11] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{displayLabel}</span>
                </span>
                {count !== null && (
                  <span
                    className={`font-mono-tabular text-xs shrink-0 ${
                      isActive ? 'text-black/80' : 'text-neutral-400'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom-Left Footer: SPLITS.GG Promo + Steam OpenID + Active Target + Customization */}
        <div className="space-y-2.5">
          <SplitsPromoBanner variant="compact" />
          <div className="pt-2.5 border-t border-white/20 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-white">Steam Session</span>
              {steamUser && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                  <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                  <span>OpenID</span>
                </span>
              )}
            </div>

            {steamUser ? (
              <div className="space-y-2">
                <div className="p-2.5 bg-[#0D0D11] border border-white/30 rounded-lg space-y-1.5">
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">{steamUser.displayName}</div>
                    <div className="font-mono-tabular text-[11px] text-neutral-400 truncate">
                      {steamUser.steamId64}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onInspectMySteam}
                    className="w-full px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[var(--kur-accent)] text-black border border-white hover:brightness-110 transition-all cursor-pointer truncate"
                  >
                    Check My Steam
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onLogoutSteam}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg border border-white/60 bg-[#0D0D11] text-white hover:border-red-400 hover:text-red-300 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Log Out</span>
                </button>
              </div>
            ) : (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={onLoginSteam}
                  disabled={isSteamAuthLoading}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg border border-white/60 bg-[#0D0D11] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{isSteamAuthLoading ? 'Connecting Steam...' : 'Login with Steam'}</span>
                </button>
                <p className="text-[11px] text-neutral-400 leading-snug">
                  Verify your SteamID via OpenID &amp; run a full self-audit.
                </p>
              </div>
            )}

            {steamAuthError && (
              <div className="p-2 rounded-md bg-red-950/40 border border-red-400/40 text-[11px] text-red-200 space-y-1">
                <div>{steamAuthError}</div>
                {steamManualUrl && (
                  <a
                    href={steamManualUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block underline text-[var(--kur-accent)] font-semibold"
                  >
                    Open Steam Login in New Tab
                  </a>
                )}
              </div>
            )}
          </div>

          <div className="pt-2.5 border-t border-white/20 space-y-1 text-xs">
            <div className="text-neutral-400">Active Target</div>
            {dossier ? (
              <>
                <div className="font-semibold text-white truncate">{dossier.displayName}</div>
                <div className="font-mono-tabular text-neutral-400 truncate">
                  {targetIdPrefix} · {dossier.id}
                </div>
                <div className="text-neutral-400">Source · Live Public Telemetry</div>
              </>
            ) : (
              <div className="text-neutral-400 leading-snug">
                No account loaded. Search Steam, Roblox, Telegram, Discord, Instagram, or Facebook above.
              </div>
            )}
          </div>

          {/* Bottom-Left Customization Controls */}
          <div className="pt-2.5 border-t border-white/20 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-white">Customization</span>
              <span className="text-neutral-400 truncate max-w-[105px]">{activePresetLabel}</span>
            </div>

            <div className="flex items-center gap-1.5" role="group" aria-label="Quick background presets">
              {BACKDROP_PRESETS.map((preset) => {
                const isSelected = appearance.backdropId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectBackdrop(preset.id)}
                    aria-label={`Use ${preset.label} background`}
                    title={preset.label}
                    className={`flex-1 h-6 rounded-md border transition-transform cursor-pointer bg-cover bg-center ${
                      isSelected
                        ? 'border-white scale-105 ring-1 ring-white/70'
                        : 'border-white/35 hover:border-white/80'
                    }`}
                    style={{
                      backgroundImage: `url(${THEME_STOCK_IMAGES[preset.id]}), ${preset.previewGradient}`,
                    }}
                  />
                );
              })}
            </div>

            <button
              type="button"
              onClick={onToggleCustomize}
              aria-expanded={isCustomizing}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                isCustomizing
                  ? 'bg-white text-black border-white'
                  : 'bg-[#0D0D11] text-white border-white/45 hover:border-white hover:bg-[#14141A]'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Wallpaper &amp; Theme</span>
              </span>
              <span className="text-[11px] opacity-75 shrink-0">Edit</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Horizontal Tool Selector + Customize Button */}
      <nav
        aria-label="Mobile profile analysis tools"
        className="flex md:hidden items-center gap-2 overflow-x-auto px-4 py-2.5 border-b border-white/25 bg-[#070709]"
      >
        {BASE_NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          const displayLabel = isSocial && item.socialLabel ? item.socialLabel : item.label;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-[var(--kur-accent)] text-black border-white'
                  : 'bg-[#0D0D11] text-neutral-200 border-white/35'
              }`}
            >
              {displayLabel}
            </button>
          );
        })}
        <button
          type="button"
          onClick={steamUser ? onLogoutSteam : onLoginSteam}
          disabled={isSteamAuthLoading}
          className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/50 bg-[#0D0D11] text-white hover:border-[var(--kur-accent)] whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
        >
          {steamUser ? (
            <>
              <LogOut className="w-3.5 h-3.5 text-red-400" aria-hidden="true" />
              <span>Log Out</span>
            </>
          ) : (
            <>
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Login with Steam</span>
            </>
          )}
        </button>
        <button
          type="button"
          onClick={onToggleCustomize}
          aria-expanded={isCustomizing}
          className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
            isCustomizing
              ? 'bg-white text-black border-white'
              : 'bg-[#0D0D11] text-white border-white/60'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Customize</span>
        </button>
      </nav>
    </>
  );
}
