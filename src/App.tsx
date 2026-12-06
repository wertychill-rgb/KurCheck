import type { CSSProperties } from 'react';
import { useCallback, useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { AtSign, Crosshair, Gamepad2, Hash, LogIn, LogOut, Server, Shield, ShieldCheck, Sparkles, Trophy } from 'lucide-react';
import { AiAnalystDrawer } from './components/AiAnalystDrawer';
import { AppearancePopover } from './components/AppearancePopover';
import { BootSplashOverlay } from './components/BootSplashOverlay';
import { CompareHistoryPanel } from './components/CompareHistoryPanel';
import { Cs2ServersPanel } from './components/Cs2ServersPanel';
import { Cs2TournamentsPanel } from './components/Cs2TournamentsPanel';
import { Dynamic200HzLoader } from './components/Dynamic200HzLoader';
import { FirebaseErrorBoundary } from './components/FirebaseErrorBoundary';
import { FriendsPanel } from './components/FriendsPanel';
import { HoursGamesPanel } from './components/HoursGamesPanel';
import { InventoryPanel } from './components/InventoryPanel';
import { OverviewPanel } from './components/OverviewPanel';
import { RobloxServersPanel } from './components/RobloxServersPanel';
import { RustClansPanel } from './components/RustClansPanel';
import { RustServersPanel } from './components/RustServersPanel';
import { SearchToolbar } from './components/SearchToolbar';
import { SidebarNav } from './components/SidebarNav';
import { SplitsPromoBanner } from './components/SplitsPromoBanner';
import { TutorialCornerWidget } from './components/TutorialCornerWidget';
import { WindowTitleBar } from './components/WindowTitleBar';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { buildAiContextSummary } from './utils/accountForensics';
import { formatNumberCodedError } from './utils/errorCodes';
import { fetchAiAnalysis, fetchLookupDossier, fetchSteamAuthUrl } from './utils/lookupClient';
import {
  APPEARANCE_STORAGE_KEY,
  APP_LOGO_PATH,
  DEFAULT_APPEARANCE,
  getAccentPreset,
  getBackdropPreset,
  sanitizeAppearanceSettings,
  type AppearanceSettings,
  type BackdropPresetId,
} from './utils/appearance';
import { resolvePresetStockImage } from './utils/themeAssets';
import type {
  AccountDossier,
  AiChatMessage,
  Platform,
  SteamAuthUser,
  WorkspaceTab,
} from './types/account';

const HISTORY_STORAGE_KEY = 'kurcheck_scan_history_v1';

function loadInitialAppearance(): AppearanceSettings {
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APPEARANCE };
    return sanitizeAppearanceSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
}

function loadInitialHistory(): AccountDossier[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AccountDossier[];
    if (Array.isArray(parsed)) {
      return parsed.filter((entry) => entry.dataSource === 'live');
    }
  } catch {
    // Ignore storage read issues
  }
  return [];
}

export default function App() {
  const [history, setHistory] = useState<AccountDossier[]>(() => loadInitialHistory());
  const [activeDossier, setActiveDossier] = useState<AccountDossier | null>(
    () => history[0] ?? null,
  );
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [selectedPlatform, setSelectedPlatform] = useState<Platform | 'auto'>('auto');
  const [showBootSplash, setShowBootSplash] = useState<boolean>(() =>
    typeof window === 'undefined'
      ? false
      : !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [isMaximized, setIsMaximized] = useState(false);
  const [appearance, setAppearance] = useState<AppearanceSettings>(() => loadInitialAppearance());
  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);
  const [customWallpaperBroken, setCustomWallpaperBroken] = useState(false);

  const [isLookupLoading, setIsLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [isAiOpen, setIsAiOpen] = useState(false);
  const [aiMessagesById, setAiMessagesById] = useState<Record<string, AiChatMessage[]>>({});
  const [isAiThinking, setIsAiThinking] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  // Steam OpenID session token held strictly in React memory (never localStorage)
  const [steamAuthToken, setSteamAuthToken] = useState<string | null>(null);
  const [steamUser, setSteamUser] = useState<SteamAuthUser | null>(null);
  const [steamOpenIdUrl, setSteamOpenIdUrl] = useState<string | null>(null);
  const [isSteamAuthLoading, setIsSteamAuthLoading] = useState(false);
  const [steamAuthError, setSteamAuthError] = useState<string | null>(null);
  const isOnline = useOnlineStatus();

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, 20)));
    } catch {
      // Ignore quota errors
    }
  }, [history]);

  useEffect(() => {
    setCustomWallpaperBroken(false);
    try {
      localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(appearance));
    } catch {
      // Ignore storage quota errors on very large wallpapers
    }
  }, [appearance]);

  const handleSelectBackdrop = useCallback((id: BackdropPresetId) => {
    setAppearance((prev) => ({ ...prev, backdropId: id }));
  }, []);

  const upsertHistory = useCallback((dossier: AccountDossier) => {
    setHistory((prev) => {
      const filtered = prev.filter((item) => item.id !== dossier.id);
      return [dossier, ...filtered].slice(0, 20);
    });
  }, []);

  const handleLiveLookup = useCallback(
    async (
      query: string,
      platform: Platform | 'auto',
      opts?: { authToken?: string | null; refresh?: boolean },
    ) => {
      setIsLookupLoading(true);
      setLookupError(null);

      try {
        const result = await fetchLookupDossier(query, platform, {
          authToken: opts?.authToken !== undefined ? opts.authToken : steamAuthToken,
          refresh: opts?.refresh,
        });
        if (!result.ok) {
          setLookupError(formatNumberCodedError(result.error, 500));
          return;
        }

        setActiveDossier(result.dossier);
        upsertHistory(result.dossier);
        setActiveTab('overview');
      } finally {
        setIsLookupLoading(false);
      }
    },
    [upsertHistory, steamAuthToken],
  );

  // Pre-fetch Steam OpenID URL for synchronous popup opening (avoids popup blockers)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;
    void fetchSteamAuthUrl(window.location.origin).then((res) => {
      if (!cancelled && res.ok) {
        setSteamOpenIdUrl(res.url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Listen for Steam OpenID popup postMessage completion
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin || '';
      const isTrustedOrigin =
        origin === window.location.origin ||
        /^https:\/\/[a-z0-9.-]+\.run\.app$/i.test(origin) ||
        /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
      if (!isTrustedOrigin) return;

      const payload = event.data as
        | { type?: string; token?: string; user?: SteamAuthUser; error?: string }
        | null;
      if (!payload || typeof payload !== 'object') return;

      if (payload.type === 'STEAM_AUTH_SUCCESS' && payload.token && payload.user) {
        setSteamAuthToken(payload.token);
        setSteamUser(payload.user);
        setSteamAuthError(null);
        setIsSteamAuthLoading(false);
        void handleLiveLookup(payload.user.steamId64, 'steam', {
          authToken: payload.token,
          refresh: true,
        });
      } else if (payload.type === 'STEAM_AUTH_ERROR') {
        setSteamAuthError(formatNumberCodedError(payload.error, 401));
        setIsSteamAuthLoading(false);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [handleLiveLookup]);

  const handleLoginSteam = useCallback(async () => {
    setSteamAuthError(null);
    setIsSteamAuthLoading(true);

    let targetUrl = steamOpenIdUrl;
    if (!targetUrl) {
      const res = await fetchSteamAuthUrl(window.location.origin);
      if (!res.ok) {
        setSteamAuthError(formatNumberCodedError(res.error, 502));
        setIsSteamAuthLoading(false);
        return;
      }
      targetUrl = res.url;
      setSteamOpenIdUrl(targetUrl);
    }

    const popup = window.open(
      targetUrl,
      'kurcheck_steam_openid',
      'width=880,height=720,resizable=yes,scrollbars=yes',
    );
    if (!popup || popup.closed) {
      setSteamAuthError('Error 403');
      setIsSteamAuthLoading(false);
      return;
    }

    // Clear spinner automatically if user closes popup without finishing
    const watchTimer = window.setInterval(() => {
      if (popup.closed) {
        window.clearInterval(watchTimer);
        setIsSteamAuthLoading(false);
      }
    }, 600);
  }, [steamOpenIdUrl]);

  const handleInspectMySteam = useCallback(() => {
    if (!steamUser) return;
    void handleLiveLookup(steamUser.steamId64, 'steam', {
      authToken: steamAuthToken,
      refresh: true,
    });
  }, [steamUser, steamAuthToken, handleLiveLookup]);

  const handleLogoutSteam = useCallback(() => {
    setSteamAuthToken(null);
    setSteamUser(null);
    setSteamAuthError(null);
    setActiveDossier((prev) =>
      prev?.selfVerified
        ? { ...prev, selfVerified: undefined, lookupResolutionNote: undefined }
        : prev,
    );
  }, []);

  const handleSelectDossier = useCallback(
    (dossier: AccountDossier) => {
      setLookupError(null);
      setActiveDossier(dossier);
      upsertHistory(dossier);
      setActiveTab('overview');
    },
    [upsertHistory],
  );

  const handleClearHistory = useCallback(() => {
    setHistory([]);
    setActiveDossier(null);
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }, []);

  const handleAskAi = useCallback(
    async (prompt: string) => {
      if (!activeDossier) return;
      setIsAiOpen(true);
      setAiError(null);

      const targetId = activeDossier.id;
      const existingMessages = aiMessagesById[targetId] ?? [];
      const userMsg: AiChatMessage = {
        id: `u_${Date.now()}`,
        role: 'user',
        content: prompt,
        timestamp: new Date().toISOString(),
      };

      const updatedThread = [...existingMessages, userMsg];
      setAiMessagesById((prev) => ({ ...prev, [targetId]: updatedThread }));
      setIsAiThinking(true);

      try {
        const result = await fetchAiAnalysis({
          dossierSummary: buildAiContextSummary(activeDossier),
          messages: existingMessages.map((m) => ({ role: m.role, content: m.content })),
          prompt,
        });
        if (!result.ok) {
          setAiError(formatNumberCodedError(result.error, 500));
          return;
        }

        const assistantMsg: AiChatMessage = {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: result.reply,
          timestamp: new Date().toISOString(),
        };

        setAiMessagesById((prev) => ({
          ...prev,
          [targetId]: [...(prev[targetId] ?? updatedThread), assistantMsg],
        }));
      } finally {
        setIsAiThinking(false);
      }
    },
    [activeDossier, aiMessagesById],
  );

  const currentMessages = activeDossier ? (aiMessagesById[activeDossier.id] ?? []) : [];
  const activePreset = getBackdropPreset(appearance.backdropId);
  const activeAccent = getAccentPreset(appearance.accentId);
  const useCustomImage =
    appearance.backdropId === 'custom-image' &&
    Boolean(appearance.customWallpaperUrl) &&
    !customWallpaperBroken;
  const presetStockImage = !useCustomImage
    ? resolvePresetStockImage(appearance.backdropId)
    : null;

  const patternClass =
    activePreset.pattern === 'grid'
      ? 'kur-pattern-grid'
      : activePreset.pattern === 'dots'
        ? 'kur-pattern-dots'
        : activePreset.pattern === 'scan'
          ? 'kur-pattern-scan'
          : '';

  const outlineClass =
    appearance.outlineWeight === 'subtle'
      ? 'border border-white/50'
      : appearance.outlineWeight === 'bold'
        ? 'border-2 border-white'
        : 'border-[1.5px] border-white/90';

  const surfaceClass =
    appearance.windowSurface === 'glass'
      ? 'bg-[#070709]/80 backdrop-blur-xl'
      : 'bg-[#070709]';

  return (
    <MotionConfig reducedMotion="user">
      <div
        style={{ '--kur-accent': activeAccent.hex } as CSSProperties}
        className={`relative min-h-screen w-full overflow-x-hidden flex items-stretch justify-center bg-[#090504] ${
          isMaximized ? 'p-0' : 'p-2 sm:p-4 lg:p-6'
        }`}
      >
        {/* Dynamic Ambient Backdrop or Custom Wallpaper */}
        <div className="fixed inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <div
            className="absolute inset-0 transition-all duration-300"
            style={{
              background: activePreset.baseBg,
              filter:
                !useCustomImage && appearance.wallpaperBlur > 0
                  ? `blur(${appearance.wallpaperBlur}px)`
                  : undefined,
            }}
          />

          {!useCustomImage && (
            <>
              {presetStockImage && (
                <img
                  src={presetStockImage}
                  alt=""
                  className="absolute inset-0 w-full h-full object-cover scale-105 opacity-75 transition-opacity duration-500"
                  style={{
                    filter:
                      appearance.wallpaperBlur > 0
                        ? `blur(${appearance.wallpaperBlur}px)`
                        : undefined,
                  }}
                />
              )}
              <div
                className={`${appearance.motionEnabled ? 'kur-orange-orb-a ' : ''}absolute -top-32 -left-24 w-[62vw] h-[62vw] rounded-full opacity-70`}
                style={{ background: activePreset.orbA }}
              />
              <div
                className={`${appearance.motionEnabled ? 'kur-orange-orb-b ' : ''}absolute -bottom-36 -right-24 w-[58vw] h-[58vw] rounded-full opacity-70`}
                style={{ background: activePreset.orbB }}
              />
              <div
                className={`${appearance.motionEnabled ? 'kur-orange-sweep ' : ''}absolute top-1/4 left-1/4 w-[50vw] h-[30vh] rounded-full opacity-65`}
                style={{ background: activePreset.sweep }}
              />
              {patternClass && <div className={`absolute inset-0 opacity-65 ${patternClass}`} />}
            </>
          )}

          {useCustomImage && (
            <img
              src={appearance.customWallpaperUrl}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setCustomWallpaperBroken(true)}
              className="absolute inset-0 w-full h-full object-cover scale-105"
              style={{
                filter:
                  appearance.wallpaperBlur > 0
                    ? `blur(${appearance.wallpaperBlur}px)`
                    : undefined,
              }}
            />
          )}

          {/* Contrast / Dim Overlay */}
          <div
            className="absolute inset-0 transition-opacity duration-200"
            style={{
              backgroundColor: '#000000',
              opacity: (useCustomImage ? appearance.wallpaperDim : Math.max(18, appearance.wallpaperDim)) / 100,
            }}
          />
        </div>

        {/* KurCheck Desktop Application Window (Black Interface + White Outline) */}
        <div
          className={`relative z-10 w-full flex flex-col text-white shadow-[0_28px_90px_rgba(0,0,0,0.85)] overflow-hidden ${surfaceClass} ${outlineClass} ${
            isMaximized
              ? 'rounded-none min-h-screen lg:h-screen'
              : 'max-w-[1440px] rounded-2xl min-h-[calc(100vh-3rem)] lg:h-[calc(100vh-3rem)]'
          }`}
        >
          <WindowTitleBar
            isMaximized={isMaximized}
            onToggleMaximize={() => setIsMaximized((v) => !v)}
            isAiOpen={isAiOpen}
            onToggleAi={() => setIsAiOpen((v) => !v)}
          />

          <SearchToolbar
            selectedPlatform={selectedPlatform}
            onChangePlatform={setSelectedPlatform}
            onSearch={handleLiveLookup}
            isLoading={isLookupLoading}
            errorMessage={lookupError}
            onClearError={() => setLookupError(null)}
          />

          {!isOnline && (
            <div
              role="status"
              className="px-4 py-1.5 bg-amber-950/90 border-b border-amber-400/40 text-amber-200 text-xs font-medium text-center"
            >
              You are offline — cached history remains browsable; live lookups resume when reconnected.
            </div>
          )}

          {/* Main Workspace Area: Left Rail + Active Viewport + Collapsible Right AI Drawer */}
          <div className="flex-1 flex flex-col md:flex-row min-h-0">
            <SidebarNav
              activeTab={activeTab}
              onSelectTab={setActiveTab}
              dossier={activeDossier}
              historyCount={history.length}
              appearance={appearance}
              onSelectBackdrop={handleSelectBackdrop}
              isCustomizing={isCustomizeOpen}
              onToggleCustomize={() => setIsCustomizeOpen((v) => !v)}
              steamUser={steamUser}
              isSteamAuthLoading={isSteamAuthLoading}
              steamAuthError={steamAuthError}
              steamManualUrl={steamOpenIdUrl}
              onLoginSteam={() => void handleLoginSteam()}
              onInspectMySteam={handleInspectMySteam}
              onLogoutSteam={handleLogoutSteam}
            />

            <main className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-6 bg-transparent">
              {isLookupLoading ? (
                <div className="space-y-6" aria-label="Loading profile telemetry">
                  <Dynamic200HzLoader label="Scanning live public telemetry..." />
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 opacity-70">
                    <div className="h-24 bg-[#0D0D11] border border-white/20 rounded-xl" />
                    <div className="h-24 bg-[#0D0D11] border border-white/20 rounded-xl" />
                    <div className="h-24 bg-[#0D0D11] border border-white/20 rounded-xl" />
                    <div className="h-24 bg-[#0D0D11] border border-white/20 rounded-xl" />
                  </div>
                </div>
              ) : activeTab === 'rust-clans' ? (
                <FirebaseErrorBoundary>
                  <RustClansPanel
                    onInspectPlayer={(nickname) => handleLiveLookup(nickname, 'steam')}
                  />
                </FirebaseErrorBoundary>
              ) : activeTab === 'rust-servers' ? (
                <RustServersPanel
                  onInspectPlayer={(nickname) => handleLiveLookup(nickname, 'steam')}
                />
              ) : activeTab === 'cs2-servers' ? (
                <Cs2ServersPanel
                  onInspectPlayer={(nickname) => handleLiveLookup(nickname, 'steam')}
                />
              ) : activeTab === 'cs2-tournaments' ? (
                <Cs2TournamentsPanel
                  onInspectPlayer={(nickname) => handleLiveLookup(nickname, 'steam')}
                />
              ) : activeTab === 'roblox-servers' ? (
                <RobloxServersPanel
                  onInspectUser={(usernameOrId) => handleLiveLookup(usernameOrId, 'roblox')}
                />
              ) : activeTab === 'compare' ? (
                <CompareHistoryPanel
                  history={history}
                  activeDossier={activeDossier}
                  onLoadDossier={handleSelectDossier}
                  onClearHistory={handleClearHistory}
                />
              ) : !activeDossier ? (
                <div className="h-full flex items-center justify-center py-8">
                  <div className="max-w-2xl w-full p-6 sm:p-8 kur-surface-panel border border-white/60 rounded-2xl space-y-5">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-3">
                        <img
                          src={APP_LOGO_PATH}
                          alt="KurCheck logo"
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-lg border border-white/80 bg-white object-cover shrink-0"
                        />
                        <div>
                          <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--kur-accent)]">
                            Trust Only Them
                          </div>
                          <h1 className="font-display text-xl sm:text-2xl font-bold text-white">
                            Ready to Inspect Any Account
                          </h1>
                          <p className="text-xs text-neutral-400 mt-0.5">
                            Live Steam, Roblox, Telegram, Discord, Instagram &amp; Facebook Forensics
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={steamUser ? handleLogoutSteam : () => void handleLoginSteam()}
                          disabled={isSteamAuthLoading}
                          className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-white/60 bg-[#070709] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] disabled:opacity-60 transition-colors cursor-pointer shrink-0"
                        >
                          {steamUser ? (
                            <>
                              <LogOut className="w-3.5 h-3.5 text-red-400" aria-hidden="true" />
                              <span>Log Out</span>
                            </>
                          ) : (
                            <>
                              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{isSteamAuthLoading ? 'Connecting...' : 'Login with Steam'}</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('rust-servers')}
                          className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-white bg-[var(--kur-accent)] text-black hover:brightness-110 transition-all cursor-pointer shrink-0"
                        >
                          <Server className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Rust Servers</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('cs2-servers')}
                          className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-white/60 bg-[#070709] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] transition-all cursor-pointer shrink-0"
                        >
                          <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>CS2 Servers</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('cs2-tournaments')}
                          className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-white/60 bg-[#070709] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] transition-all cursor-pointer shrink-0"
                        >
                          <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>CS2 Majors</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('rust-clans')}
                          className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-white/60 bg-[#070709] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] transition-all cursor-pointer shrink-0"
                        >
                          <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Rust Clans</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('roblox-servers')}
                          className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-white/60 bg-[#070709] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] transition-all cursor-pointer shrink-0"
                        >
                          <Gamepad2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Roblox Servers</span>
                        </button>
                      </div>
                    </div>

                    <p className="text-sm text-neutral-300 leading-relaxed">
                      Enter a SteamID64, Steam vanity URL, Roblox username/ID, Telegram username
                      (@user or t.me/...), Discord username / User ID, Instagram handle, or Facebook
                      profile URL above to inspect PFPs, origin, contacts, gifts, posts, groups,
                      and risk signals.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-white/15 text-xs">
                      <div className="p-3 bg-[#070709] border border-white/25 rounded-lg space-y-1">
                        <div className="font-semibold text-white flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 text-[var(--kur-accent)]" aria-hidden="true" />
                          <span>Steam Telemetry</span>
                        </div>
                        <p className="text-neutral-400">
                          VAC &amp; game bans, live playing status, hours, bio, and CS2/Rust/TF2/Dota
                          inventories.
                        </p>
                      </div>
                      <div className="p-3 bg-[#070709] border border-white/25 rounded-lg space-y-1">
                        <div className="font-semibold text-white flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-[var(--kur-accent)]" aria-hidden="true" />
                          <span>Roblox Telemetry</span>
                        </div>
                        <p className="text-neutral-400">
                          Avatar, bio, official badges, favorited games, Limiteds/RAP, equipped items,
                          and groups.
                        </p>
                      </div>
                      <div className="p-3 bg-[#070709] border border-white/25 rounded-lg space-y-1">
                        <div className="font-semibold text-white flex items-center gap-1.5">
                          <AtSign className="w-3.5 h-3.5 text-[var(--kur-accent)]" aria-hidden="true" />
                          <span>Telegram Forensics</span>
                        </div>
                        <p className="text-neutral-400">
                          Proxied PFP, public posts, Fragment TON gifts, origin, contacts, and
                          forwarded groups.
                        </p>
                      </div>
                      <div className="p-3 bg-[#070709] border border-white/25 rounded-lg space-y-1">
                        <div className="font-semibold text-white flex items-center gap-1.5">
                          <Hash className="w-3.5 h-3.5 text-[var(--kur-accent)]" aria-hidden="true" />
                          <span>Discord Forensics</span>
                        </div>
                        <p className="text-neutral-400">
                          Handle checks plus Snowflake ID PFPs, banners, Shop gifts, Clan tags, and
                          live activities.
                        </p>
                      </div>
                      <div className="p-3 bg-[#070709] border border-white/25 rounded-lg space-y-1">
                        <div className="font-semibold text-white flex items-center gap-1.5">
                          <AtSign className="w-3.5 h-3.5 text-[var(--kur-accent)]" aria-hidden="true" />
                          <span>Instagram Forensics</span>
                        </div>
                        <p className="text-neutral-400">
                          Profile photo, bio, verification, followers, public posts, contacts, and
                          origin signals.
                        </p>
                      </div>
                      <div className="p-3 bg-[#070709] border border-white/25 rounded-lg space-y-1">
                        <div className="font-semibold text-white flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 text-[var(--kur-accent)]" aria-hidden="true" />
                          <span>Facebook Forensics</span>
                        </div>
                        <p className="text-neutral-400">
                          PFP &amp; cover banner, verification, origin/city, workplaces/groups,
                          contacts, and posts.
                        </p>
                      </div>
                    </div>

                    <SplitsPromoBanner variant="wide" />
                  </div>
                </div>
              ) : (
                <>
                  {activeTab === 'overview' && (
                    <OverviewPanel
                      dossier={activeDossier}
                      onAskAiPrompt={handleAskAi}
                      onInspectQuery={handleLiveLookup}
                    />
                  )}
                  {activeTab === 'hours' && <HoursGamesPanel dossier={activeDossier} />}
                  {activeTab === 'inventory' && <InventoryPanel dossier={activeDossier} />}
                  {activeTab === 'friends' && (
                    <FriendsPanel
                      dossier={activeDossier}
                      onInspectFriend={(friendId, platform) => handleLiveLookup(friendId, platform)}
                    />
                  )}
                </>
              )}
            </main>

            <AiAnalystDrawer
              isOpen={isAiOpen}
              onClose={() => setIsAiOpen(false)}
              dossier={activeDossier}
              messages={currentMessages}
              isThinking={isAiThinking}
              error={aiError}
              onSendPrompt={handleAskAi}
            />
          </div>
        </div>

        <AppearancePopover
          isOpen={isCustomizeOpen}
          onClose={() => setIsCustomizeOpen(false)}
          settings={appearance}
          onChangeSettings={setAppearance}
        />

        <TutorialCornerWidget />
        <BootSplashOverlay
          visible={showBootSplash}
          onFinish={() => setShowBootSplash(false)}
        />
      </div>
    </MotionConfig>
  );
}
