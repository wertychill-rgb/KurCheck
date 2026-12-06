import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clapperboard,
  Clock,
  ExternalLink,
  Flame,
  Image as ImageIcon,
  LogIn,
  LogOut,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Server,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  auth,
  checkIsAdminUser,
  isBootstrapAdminUser,
  signInWithGoogleForClans,
  signOutFromClans,
} from '../firebase';
import type {
  ClanScreenshotItem,
  ClanVideoItem,
  RustClanEditProposal,
  RustClansWikiResponse,
  RustClanSubmission,
  RustClanWikiEntry,
} from '../types/rustClans';
import { formatNumberCodedError } from '../utils/errorCodes';
import { fetchRustClansWiki } from '../utils/lookupClient';
import { resolveClanCrestUrl, RUST_CLANS_HERO_BANNER } from '../utils/rustClanAssets';
import {
  CLAN_LIMITS,
  extractYouTubeVideoId,
  filterRustClans,
  getVideoPlatformLabel,
  normalizeHttpsUrl,
  sanitizeScreenshots,
  sanitizeStringList,
  sanitizeVideos,
} from '../utils/rustClans';
import {
  deleteClanEdit,
  deleteClanSubmission,
  grantAdminAccess,
  loadAdminModerationQueues,
  loadApprovedCommunityClans,
  loadMyClanEdits,
  loadMyClanSubmissions,
  moderateClanEdit,
  moderateClanSubmission,
  proposeClanEdit,
  revokeAdminAccess,
  toggleFeatureClanSubmission,
  type AdminUserRecord,
} from '../utils/rustClanFirestore';
import { Dynamic200HzLoader } from './Dynamic200HzLoader';
import { RustClanSubmitForm } from './RustClanSubmitForm';
import { RustRaidCalculator } from './RustRaidCalculator';

interface RustClansPanelProps {
  onInspectPlayer?: (nicknameOrSteamId: string) => void;
}

type ClansSubTab = 'directory' | 'raid-calc' | 'submit' | 'admin';

interface UnifiedClanItem {
  id: string;
  source: 'wiki' | 'community';
  name: string;
  tag: string;
  region: string;
  rosterSize: string;
  playstyle: string;
  eraOrStatus: string;
  primaryServers: string[];
  summary: string;
  tactics: string[];
  notableMembers: string[];
  crestUrl?: string;
  wikiSources: Array<{ label: string; url: string }>;
  screenshots: ClanScreenshotItem[];
  videos: ClanVideoItem[];
  featured: boolean;
  authorName?: string;
  discordUrl?: string;
  websiteUrl?: string;
  communitySubmission?: RustClanSubmission;
}

function StatusPill({ status }: { status: 'pending' | 'approved' | 'rejected' }) {
  const tone =
    status === 'approved'
      ? 'border-emerald-400/50 bg-emerald-950/50 text-emerald-300'
      : status === 'rejected'
        ? 'border-red-400/50 bg-red-950/50 text-red-300'
        : 'border-amber-400/50 bg-amber-950/50 text-amber-300';
  const label =
    status === 'approved' ? 'Approved' : status === 'rejected' ? 'Rejected' : 'Pending Review';
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md border ${tone}`}>
      {status === 'approved' ? (
        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
      ) : status === 'rejected' ? (
        <XCircle className="w-3 h-3" aria-hidden="true" />
      ) : (
        <Clock className="w-3 h-3" aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
}

function SafeScreenshotThumb({
  item,
  onOpen,
}: {
  item: ClanScreenshotItem;
  onOpen: () => void;
}) {
  const [broken, setBroken] = useState(false);

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group relative aspect-video w-full rounded-xl overflow-hidden border border-white/25 bg-[#070709] hover:border-[var(--kur-accent)] transition-all text-left cursor-pointer"
    >
      {broken ? (
        <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 p-3 text-center text-neutral-400">
          <ImageIcon className="w-5 h-5 text-neutral-500" aria-hidden="true" />
          <span className="text-[11px] truncate max-w-full">Screenshot link preview unavailable</span>
        </div>
      ) : (
        <img
          src={item.url}
          alt={item.caption || 'Clan screenshot'}
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
        />
      )}
      <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/90 via-black/60 to-transparent">
        <div className="text-[11px] font-medium text-white truncate">
          {item.caption || 'View Screenshot'}
        </div>
      </div>
    </button>
  );
}

export function RustClansPanel({ onInspectPlayer }: RustClansPanelProps) {
  const [subTab, setSubTab] = useState<ClansSubTab>('directory');
  const [wikiData, setWikiData] = useState<RustClansWikiResponse | null>(null);
  const [wikiLoading, setWikiLoading] = useState(true);
  const [wikiError, setWikiError] = useState<string | null>(null);

  const [approvedClans, setApprovedClans] = useState<RustClanSubmission[]>([]);
  const [mySubmissions, setMySubmissions] = useState<RustClanSubmission[]>([]);
  const [myEdits, setMyEdits] = useState<RustClanEditProposal[]>([]);
  const [adminSubmissions, setAdminSubmissions] = useState<RustClanSubmission[]>([]);
  const [adminEdits, setAdminEdits] = useState<RustClanEditProposal[]>([]);
  const [adminRecords, setAdminRecords] = useState<AdminUserRecord[]>([]);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(() => auth.currentUser);
  const [isAdmin, setIsAdmin] = useState<boolean>(() => isBootstrapAdminUser(auth.currentUser));
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Filters & active detail
  const [searchQuery, setSearchQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState<string>('All');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'wiki' | 'community'>('all');
  const [selectedClanId, setSelectedClanId] = useState<string | null>(null);

  // Lightbox / Video Modal
  const [lightboxImage, setLightboxImage] = useState<ClanScreenshotItem | null>(null);
  const [activeVideoModal, setActiveVideoModal] = useState<{
    title: string;
    youtubeId: string;
    url: string;
  } | null>(null);

  // Clan Submission / Resubmit Form State
  const [editingSubmission, setEditingSubmission] = useState<RustClanSubmission | null>(null);

  // Propose Edit Form State (inside Clan Detail)
  const [showEditProposalForm, setShowEditProposalForm] = useState(false);
  const [editSummary, setEditSummary] = useState('');
  const [editServers, setEditServers] = useState('');
  const [editScreenshots, setEditScreenshots] = useState<ClanScreenshotItem[]>([]);
  const [editVideos, setEditVideos] = useState<ClanVideoItem[]>([]);
  const [editShotUrl, setEditShotUrl] = useState('');
  const [editShotCaption, setEditShotCaption] = useState('');
  const [editVideoUrl, setEditVideoUrl] = useState('');
  const [editVideoTitle, setEditVideoTitle] = useState('');
  const [editVideoType, setEditVideoType] = useState<'video' | 'edit'>('edit');
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Admin Queue Controls
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [adminBusyId, setAdminBusyId] = useState<string | null>(null);
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [adminGrantBusy, setAdminGrantBusy] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 4800);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  const loadWiki = useCallback(async (refresh = false) => {
    setWikiLoading(true);
    setWikiError(null);
    const res = await fetchRustClansWiki({ refresh });
    if (!res.ok) {
      setWikiError(formatNumberCodedError(res.error, 502));
    } else {
      setWikiData(res.data);
    }
    setWikiLoading(false);
  }, []);

  const refreshFirestoreData = useCallback(
    async (user: User | null, adminFlag: boolean) => {
      setFirestoreError(null);
      try {
        const publicList = await loadApprovedCommunityClans();
        setApprovedClans(publicList);

        if (user) {
          const [mineSubs, mineEdits] = await Promise.all([
            loadMyClanSubmissions(user.uid),
            loadMyClanEdits(user.uid),
          ]);
          setMySubmissions(mineSubs);
          setMyEdits(mineEdits);
        } else {
          setMySubmissions([]);
          setMyEdits([]);
        }

        if (user && adminFlag) {
          const queues = await loadAdminModerationQueues();
          setAdminSubmissions(queues.submissions);
          setAdminEdits(queues.edits);
          setAdminRecords(queues.admins);
        } else {
          setAdminSubmissions([]);
          setAdminEdits([]);
          setAdminRecords([]);
        }
      } catch (err) {
        setFirestoreError(formatNumberCodedError(err, 503));
      }
    },
    [],
  );

  useEffect(() => {
    void loadWiki(false);
  }, [loadWiki]);

  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, (user) => {
      if (!active) return;
      setFirebaseUser(user);
      void checkIsAdminUser(user).then((adminStatus) => {
        if (!active) return;
        setIsAdmin(adminStatus);
        void refreshFirestoreData(user, adminStatus);
      });
    });
    return () => {
      active = false;
      unsub();
    };
  }, [refreshFirestoreData]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signInWithGoogleForClans();
      showToast('Signed in with Google for Rust Clans.');
    } catch (err) {
      setAuthError(formatNumberCodedError(err, 401));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setAuthError(null);
    await signOutFromClans();
    if (subTab === 'admin') setSubTab('directory');
    showToast('Signed out of Rust Clans registry.');
  };

  // Merge Wiki Clans + Approved Community Clans seamlessly (avoiding duplicates when a Wiki clan has merged community media)
  const unifiedClans = useMemo<UnifiedClanItem[]>(() => {
    const approvedById = new Map<string, RustClanSubmission>();
    for (const sub of approvedClans) {
      approvedById.set(sub.id, sub);
    }

    const wikiEntries: RustClanWikiEntry[] = wikiData?.clans ?? [];
    const consumedCommunityIds = new Set<string>();

    const fromWiki: UnifiedClanItem[] = wikiEntries.map((entry) => {
      const mergedCommunity = approvedById.get(entry.id);
      if (mergedCommunity) consumedCommunityIds.add(mergedCommunity.id);

      return {
        id: entry.id,
        source: 'wiki',
        name: entry.name,
        tag: entry.tag,
        region: entry.region,
        rosterSize: entry.rosterSize,
        playstyle: entry.playstyle,
        eraOrStatus: `${entry.era} · ${entry.statusLabel}`,
        primaryServers: mergedCommunity?.primaryServers?.length
          ? mergedCommunity.primaryServers
          : entry.primaryServers,
        summary: entry.summary,
        tactics: entry.tactics,
        notableMembers: entry.notableMembers,
        crestUrl: resolveClanCrestUrl(entry.crestPath),
        wikiSources: entry.wikiSources,
        screenshots: mergedCommunity
          ? [...entry.screenshots, ...mergedCommunity.screenshots]
          : entry.screenshots,
        videos: mergedCommunity ? [...entry.videos, ...mergedCommunity.videos] : entry.videos,
        featured: mergedCommunity?.featured ?? false,
        discordUrl: mergedCommunity?.discordUrl || undefined,
        websiteUrl: mergedCommunity?.websiteUrl || entry.wikiSources[0]?.url,
        communitySubmission: mergedCommunity,
      };
    });

    const fromCommunity: UnifiedClanItem[] = approvedClans
      .filter((sub) => !consumedCommunityIds.has(sub.id))
      .map((sub) => ({
        id: sub.id,
        source: 'community',
        name: sub.name,
        tag: `[${sub.tag.replace(/^\[+|\]+$/g, '')}]`,
        region: sub.region,
        rosterSize: sub.rosterSize,
        playstyle: sub.playstyle,
        eraOrStatus: sub.featured ? 'Featured Community Clan' : 'Verified Community Clan',
        primaryServers: sub.primaryServers,
        summary: sub.summary,
        tactics: [],
        notableMembers: sub.notableMembers,
        wikiSources: sub.websiteUrl ? [{ label: 'Clan Link', url: sub.websiteUrl }] : [],
        screenshots: sub.screenshots,
        videos: sub.videos,
        featured: sub.featured,
        authorName: sub.authorName,
        discordUrl: sub.discordUrl || undefined,
        websiteUrl: sub.websiteUrl || undefined,
        communitySubmission: sub,
      }));

    return [...fromCommunity.filter((c) => c.featured), ...fromWiki, ...fromCommunity.filter((c) => !c.featured)];
  }, [wikiData, approvedClans]);

  const filteredClans = useMemo(() => {
    const bySource = unifiedClans.filter((c) =>
      sourceFilter === 'all' ? true : c.source === sourceFilter,
    );
    return filterRustClans(bySource, searchQuery, regionFilter);
  }, [unifiedClans, sourceFilter, searchQuery, regionFilter]);

  const selectedClan = useMemo(
    () => unifiedClans.find((c) => c.id === selectedClanId) ?? null,
    [unifiedClans, selectedClanId],
  );

  const pendingSubmissionsCount = useMemo(
    () => adminSubmissions.filter((s) => s.status === 'pending').length,
    [adminSubmissions],
  );
  const pendingEditsCount = useMemo(
    () => adminEdits.filter((e) => e.status === 'pending').length,
    [adminEdits],
  );
  const totalPendingAdmin = pendingSubmissionsCount + pendingEditsCount;

  const handleStartEditMySubmission = (sub: RustClanSubmission) => {
    setEditingSubmission(sub);
    setSubTab('submit');
  };

  const handleSubmitEditProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !selectedClan) return;
    setEditError(null);

    const cleanSummary = editSummary.trim();
    if (cleanSummary.length < CLAN_LIMITS.EDIT_SUMMARY_MIN) {
      setEditError('Error 400');
      return;
    }

    setEditBusy(true);
    try {
      await proposeClanEdit(firebaseUser, {
        targetClanId: selectedClan.id,
        targetClanName: selectedClan.name,
        editSummary: cleanSummary,
        proposedServers: sanitizeStringList(editServers.split(/[,;\n]/), CLAN_LIMITS.SERVERS_MAX),
        screenshots: editScreenshots,
        videos: editVideos,
      });
      setEditSummary('');
      setEditServers('');
      setEditScreenshots([]);
      setEditVideos([]);
      setShowEditProposalForm(false);
      showToast('Edit proposal & media queued for admin approval!');
      await refreshFirestoreData(firebaseUser, isAdmin);
    } catch (err) {
      setEditError(formatNumberCodedError(err, 403));
    } finally {
      setEditBusy(false);
    }
  };

  const handleModerateSubmission = async (
    sub: RustClanSubmission,
    decision: 'approved' | 'rejected',
    featured?: boolean,
  ) => {
    if (!firebaseUser || !isAdmin) return;
    setAdminBusyId(sub.id);
    try {
      await moderateClanSubmission(firebaseUser, sub.id, decision, {
        reviewNote: reviewNotes[sub.id] || '',
        featured,
      });
      showToast(`${sub.name} marked ${decision}.`);
      await refreshFirestoreData(firebaseUser, isAdmin);
    } catch (err) {
      setFirestoreError(formatNumberCodedError(err, 403));
    } finally {
      setAdminBusyId(null);
    }
  };

  const handleModerateEdit = async (
    edit: RustClanEditProposal,
    decision: 'approved' | 'rejected',
  ) => {
    if (!firebaseUser || !isAdmin) return;
    setAdminBusyId(edit.id);
    try {
      const targetSub = adminSubmissions.find((s) => s.id === edit.targetClanId);
      const wikiFallback = wikiData?.clans.find((w) => w.id === edit.targetClanId);
      await moderateClanEdit(
        firebaseUser,
        edit,
        targetSub,
        wikiFallback,
        decision,
        reviewNotes[edit.id] || '',
      );
      showToast(`Edit for ${edit.targetClanName} ${decision}.`);
      await refreshFirestoreData(firebaseUser, isAdmin);
    } catch (err) {
      setFirestoreError(formatNumberCodedError(err, 403));
    } finally {
      setAdminBusyId(null);
    }
  };

  const handleGrantAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isAdmin) return;
    setAdminGrantBusy(true);
    setFirestoreError(null);
    try {
      await grantAdminAccess(firebaseUser, newAdminUid, newAdminEmail, newAdminName);
      setNewAdminUid('');
      setNewAdminEmail('');
      setNewAdminName('');
      showToast('Admin access granted.');
      await refreshFirestoreData(firebaseUser, isAdmin);
    } catch (err) {
      setFirestoreError(formatNumberCodedError(err, 403));
    } finally {
      setAdminGrantBusy(false);
    }
  };

  const openVideoLink = (item: ClanVideoItem) => {
    const ytId = extractYouTubeVideoId(item.url);
    if (ytId) {
      setActiveVideoModal({
        title: item.title || 'Clan Video',
        youtubeId: ytId,
        url: item.url,
      });
    } else {
      window.open(item.url, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          className="px-4 py-2.5 rounded-xl border border-emerald-400/50 bg-emerald-950/75 text-emerald-100 text-xs font-medium flex items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>{toastMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            className="text-emerald-200 hover:text-white cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-white/25 bg-[#0A0A0E]">
        <img
          src={RUST_CLANS_HERO_BANNER}
          alt="Fortified Rust clan compound overlooking desert wasteland"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#070709]/95 via-[#070709]/80 to-[#070709]/45"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#070709] via-transparent to-transparent"
          aria-hidden="true"
        />

        <div className="relative z-10 p-5 sm:p-7 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--kur-accent)]">
              <Shield className="w-4 h-4" aria-hidden="true" />
              <span>Rust Wiki &amp; Admin-Verified Clan Registry</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Popular Rust Clans &amp; Community Hub
            </h1>
            <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
              Explore iconic Rust zergs and competitive teams sourced from Rust Fandom Wiki, calculate raid sulfur totals, or submit your own clan with screenshots, wipe videos, and montage edits for admin approval.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-mono-tabular text-neutral-300">
              <span className="px-2.5 py-1 rounded-md border border-white/25 bg-[#070709]/80">
                {wikiData?.clans.length ?? 8} Popular Wiki Clans
              </span>
              <span className="px-2.5 py-1 rounded-md border border-white/25 bg-[#070709]/80">
                {approvedClans.length} Approved Community Clans
              </span>
            </div>
          </div>

          {/* Auth & Quick Submit Actions */}
          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2.5 shrink-0">
            {firebaseUser ? (
              <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl border border-white/25 bg-[#070709]/90 backdrop-blur-md">
                <div className="min-w-0 text-left">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    <span className="truncate max-w-[160px]">
                      {firebaseUser.displayName || firebaseUser.email}
                    </span>
                    {isAdmin && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold rounded bg-[var(--kur-accent)] text-black">
                        <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                        ADMIN
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-neutral-400 truncate max-w-[200px]">
                    {firebaseUser.email}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleGoogleSignOut()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-white/30 bg-[#0D0D11] text-neutral-200 hover:border-red-400 hover:text-red-300 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={authLoading}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl border border-white/50 bg-[#070709]/90 text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{authLoading ? 'Signing In...' : 'Sign In with Google'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setEditingSubmission(null);
                setSelectedClanId(null);
                setSubTab('submit');
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl border border-white bg-[var(--kur-accent)] text-black hover:brightness-110 transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Submit Your Clan</span>
            </button>
          </div>
        </div>
      </section>

      {(authError || firestoreError) && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border border-red-400/50 bg-red-950/50 text-red-200 text-xs flex items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{formatNumberCodedError(authError || firestoreError, 500)}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setAuthError(null);
              setFirestoreError(null);
            }}
            className="text-red-200 hover:text-white cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Sub-Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Rust Clans Sections"
          className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl border border-white/25 bg-[#0A0A0E]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'directory'}
            onClick={() => setSubTab('directory')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'directory'
                ? 'bg-[var(--kur-accent)] text-black'
                : 'text-neutral-300 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clans &amp; Wiki</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'raid-calc'}
            onClick={() => setSubTab('raid-calc')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'raid-calc'
                ? 'bg-[var(--kur-accent)] text-black'
                : 'text-neutral-300 hover:text-white'
            }`}
          >
            <Flame className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Raid Calculator</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'submit'}
            onClick={() => setSubTab('submit')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'submit'
                ? 'bg-[var(--kur-accent)] text-black'
                : 'text-neutral-300 hover:text-white'
            }`}
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Submit / My Clans</span>
            {mySubmissions.length > 0 && (
              <span className="font-mono-tabular text-[11px] opacity-80">
                ({mySubmissions.length})
              </span>
            )}
          </button>

          {isAdmin && (
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'admin'}
              onClick={() => setSubTab('admin')}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === 'admin'
                  ? 'bg-[var(--kur-accent)] text-black'
                  : 'text-neutral-200 hover:text-white'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Admin Queue</span>
              {totalPendingAdmin > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-white text-black font-mono-tabular">
                  {totalPendingAdmin}
                </span>
              )}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            void loadWiki(true);
            void refreshFirestoreData(firebaseUser, isAdmin);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/25 bg-[#0A0A0E] text-neutral-300 hover:text-white hover:border-white/50 transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${wikiLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Sync Wiki &amp; Registry</span>
        </button>
      </div>

      {/* TAB 1: DIRECTORY & WIKI (OR SELECTED CLAN DOSSIER) */}
      {subTab === 'directory' && (
        <>
          {selectedClan ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedClanId(null);
                    setShowEditProposalForm(false);
                  }}
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-white/30 bg-[#0D0D11] text-white hover:border-[var(--kur-accent)] transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Back to All Clans</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowEditProposalForm((v) => !v)}
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-white/40 bg-[#0D0D11] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] transition-colors cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Propose Info / Screenshots / Video Edit</span>
                </button>
              </div>

              {/* Clan Dossier Header */}
              <div className="p-5 sm:p-6 rounded-2xl border border-white/25 kur-surface-panel space-y-5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-white/15">
                  <div className="flex items-center gap-4 min-w-0">
                    {selectedClan.crestUrl ? (
                      <img
                        src={selectedClan.crestUrl}
                        alt={`${selectedClan.name} emblem`}
                        className="w-16 h-16 rounded-xl object-cover border border-white/50 shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-xl border border-white/40 bg-[#14100D] flex items-center justify-center font-display text-lg font-bold text-[var(--kur-accent)] shrink-0">
                        {selectedClan.tag.replace(/^\[+|\]+$/g, '').slice(0, 4)}
                      </div>
                    )}
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 text-xs font-mono-tabular font-bold rounded bg-[var(--kur-accent)] text-black">
                          {selectedClan.tag}
                        </span>
                        <span className="text-xs font-semibold text-neutral-400">
                          {selectedClan.eraOrStatus}
                        </span>
                        {selectedClan.featured && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300">
                            <Star className="w-3.5 h-3.5 fill-amber-300" aria-hidden="true" />
                            <span>Featured</span>
                          </span>
                        )}
                      </div>
                      <h2 className="font-display text-2xl font-bold text-white truncate">
                        {selectedClan.name}
                      </h2>
                      <div className="text-xs text-neutral-300">
                        {selectedClan.region} · {selectedClan.rosterSize} · {selectedClan.playstyle}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {selectedClan.discordUrl && (
                      <a
                        href={selectedClan.discordUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/30 bg-[#070709] text-white hover:border-[var(--kur-accent)]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Discord</span>
                      </a>
                    )}
                    {selectedClan.wikiSources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/30 bg-[#070709] text-white hover:border-[var(--kur-accent)]"
                      >
                        <BookOpen className="w-3.5 h-3.5 text-[var(--kur-accent)]" aria-hidden="true" />
                        <span>{src.label}</span>
                      </a>
                    ))}
                  </div>
                </div>

                <p className="text-sm text-neutral-200 leading-relaxed">{selectedClan.summary}</p>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Primary Servers & Tactics */}
                  <div className="p-4 rounded-xl bg-[#070709] border border-white/20 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <Server className="w-3.5 h-3.5 text-[var(--kur-accent)]" aria-hidden="true" />
                      <span>Primary Wipe Servers</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {selectedClan.primaryServers.length > 0 ? (
                        selectedClan.primaryServers.map((srv) => (
                          <span
                            key={srv}
                            className="px-2.5 py-1 text-xs rounded-lg border border-white/20 bg-[#0D0D11] text-neutral-200"
                          >
                            {srv}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-neutral-400">No servers listed yet.</span>
                      )}
                    </div>

                    {selectedClan.tactics.length > 0 && (
                      <div className="pt-2 border-t border-white/10 space-y-1.5">
                        <div className="text-xs font-semibold text-neutral-300">Signature Tactics</div>
                        <ul className="space-y-1 text-xs text-neutral-300 list-disc list-inside">
                          {selectedClan.tactics.map((tac) => (
                            <li key={tac}>{tac}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Notable Roster + Steam Forensics Trigger */}
                  <div className="p-4 rounded-xl bg-[#070709] border border-white/20 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-white">
                        <Users className="w-3.5 h-3.5 text-[var(--kur-accent)]" aria-hidden="true" />
                        <span>Notable Roster &amp; Steam Quick-Scan</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {selectedClan.notableMembers.length > 0 ? (
                        selectedClan.notableMembers.map((member) => (
                          <div
                            key={member}
                            className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border border-white/20 bg-[#0D0D11] text-xs text-white"
                          >
                            <span>{member}</span>
                            {onInspectPlayer && (
                              <button
                                type="button"
                                onClick={() => onInspectPlayer(member)}
                                title={`Scan ${member} via Steam Forensics`}
                                className="text-[11px] font-semibold text-[var(--kur-accent)] hover:underline cursor-pointer"
                              >
                                Scan
                              </button>
                            )}
                          </div>
                        ))
                      ) : (
                        <span className="text-xs text-neutral-400">No members listed yet.</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Propose Media / Info Edit Drawer */}
                {showEditProposalForm && (
                  <div className="p-4 sm:p-5 rounded-xl border border-[var(--kur-accent)]/60 bg-[#100B08] space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-white">
                          Propose Update for {selectedClan.name}
                        </h3>
                        <p className="text-xs text-neutral-400">
                          Submit wipe screenshots, montage edits, video links, or updated servers. Admins verify and merge before publishing.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowEditProposalForm(false)}
                        className="text-neutral-400 hover:text-white cursor-pointer"
                        aria-label="Close edit proposal form"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {!firebaseUser ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border border-white/20 bg-[#070709]">
                        <span className="text-xs text-neutral-300">
                          Sign in with Google to propose clan edits, screenshots, or montage videos.
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleGoogleSignIn()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[var(--kur-accent)] text-black cursor-pointer"
                        >
                          <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Sign In with Google</span>
                        </button>
                      </div>
                    ) : (
                      <form onSubmit={(e) => void handleSubmitEditProposal(e)} className="space-y-3">
                        {editError && (
                          <div
                            role="alert"
                            className="p-2.5 rounded-lg bg-red-950/60 border border-red-400/50 text-xs text-red-200"
                          >
                            {formatNumberCodedError(editError, 400)}
                          </div>
                        )}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <label className="block space-y-1 text-xs">
                            <span className="text-neutral-300 font-medium">
                              What changed or what are you adding? *
                            </span>
                            <textarea
                              rows={2}
                              value={editSummary}
                              onChange={(e) => setEditSummary(e.target.value)}
                              placeholder="Added recent Rustoria Main raid defense montage and compound screenshot..."
                              className="w-full px-3 py-2 rounded-lg bg-[#070709] border border-white/30 text-white focus:border-[var(--kur-accent)] outline-none"
                            />
                          </label>
                          <label className="block space-y-1 text-xs">
                            <span className="text-neutral-300 font-medium">
                              Additional Primary Servers (comma separated)
                            </span>
                            <input
                              type="text"
                              value={editServers}
                              onChange={(e) => setEditServers(e.target.value)}
                              placeholder="Rustoria EU Main, Atlas 2x"
                              className="w-full px-3 py-2 rounded-lg bg-[#070709] border border-white/30 text-white focus:border-[var(--kur-accent)] outline-none"
                            />
                          </label>
                        </div>

                        {/* Add Screenshot */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="p-3 rounded-lg bg-[#070709] border border-white/20 space-y-2">
                            <div className="text-xs font-semibold text-white">Attach Screenshots</div>
                            <div className="flex gap-2">
                              <input
                                type="url"
                                value={editShotUrl}
                                onChange={(e) => setEditShotUrl(e.target.value)}
                                placeholder="https://i.imgur.com/..."
                                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded bg-[#0D0D11] border border-white/25 text-white"
                              />
                              <input
                                type="text"
                                value={editShotCaption}
                                onChange={(e) => setEditShotCaption(e.target.value)}
                                placeholder="Caption"
                                className="w-28 px-2.5 py-1.5 text-xs rounded bg-[#0D0D11] border border-white/25 text-white"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const clean = normalizeHttpsUrl(editShotUrl, CLAN_LIMITS.MEDIA_URL_MAX);
                                  if (!clean) {
                                    setEditError('Screenshot URL must be https://...');
                                    return;
                                  }
                                  setEditScreenshots((p) =>
                                    sanitizeScreenshots([...p, { url: clean, caption: editShotCaption.trim() }]),
                                  );
                                  setEditShotUrl('');
                                  setEditShotCaption('');
                                }}
                                className="px-2.5 py-1.5 text-xs font-semibold rounded bg-white/15 text-white hover:bg-[var(--kur-accent)] hover:text-black cursor-pointer"
                              >
                                Add
                              </button>
                            </div>
                            {editScreenshots.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {editScreenshots.map((s) => (
                                  <span
                                    key={s.url}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded bg-white/10 text-neutral-200"
                                  >
                                    <span className="truncate max-w-[140px]">{s.caption || s.url}</span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditScreenshots((p) => p.filter((x) => x.url !== s.url))
                                      }
                                      className="cursor-pointer hover:text-red-300"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Add Video / Edit */}
                          <div className="p-3 rounded-lg bg-[#070709] border border-white/20 space-y-2">
                            <div className="text-xs font-semibold text-white">Attach Video / Montage Edit</div>
                            <div className="flex flex-wrap gap-2">
                              <input
                                type="url"
                                value={editVideoUrl}
                                onChange={(e) => setEditVideoUrl(e.target.value)}
                                placeholder="https://youtube.com/watch?v=..."
                                className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs rounded bg-[#0D0D11] border border-white/25 text-white"
                              />
                              <input
                                type="text"
                                value={editVideoTitle}
                                onChange={(e) => setEditVideoTitle(e.target.value)}
                                placeholder="Title"
                                className="w-28 px-2.5 py-1.5 text-xs rounded bg-[#0D0D11] border border-white/25 text-white"
                              />
                              <select
                                value={editVideoType}
                                onChange={(e) =>
                                  setEditVideoType(e.target.value === 'video' ? 'video' : 'edit')
                                }
                                className="px-2 py-1.5 text-xs rounded bg-[#0D0D11] border border-white/25 text-white"
                              >
                                <option value="edit">Edit</option>
                                <option value="video">Video</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => {
                                  const clean = normalizeHttpsUrl(editVideoUrl, CLAN_LIMITS.MEDIA_URL_MAX);
                                  if (!clean) {
                                    setEditError('Video URL must be https://...');
                                    return;
                                  }
                                  setEditVideos((p) =>
                                    sanitizeVideos([
                                      ...p,
                                      {
                                        url: clean,
                                        title: editVideoTitle.trim() || 'Clan Edit',
                                        mediaType: editVideoType,
                                      },
                                    ]),
                                  );
                                  setEditVideoUrl('');
                                  setEditVideoTitle('');
                                }}
                                className="px-2.5 py-1.5 text-xs font-semibold rounded bg-white/15 text-white hover:bg-[var(--kur-accent)] hover:text-black cursor-pointer"
                              >
                                Add
                              </button>
                            </div>
                            {editVideos.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {editVideos.map((v) => (
                                  <span
                                    key={v.url}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded bg-white/10 text-neutral-200"
                                  >
                                    <span className="truncate max-w-[140px]">
                                      [{v.mediaType.toUpperCase()}] {v.title}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditVideos((p) => p.filter((x) => x.url !== v.url))
                                      }
                                      className="cursor-pointer hover:text-red-300"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={editBusy}
                            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--kur-accent)] text-black hover:brightness-110 disabled:opacity-60 cursor-pointer"
                          >
                            {editBusy ? 'Sending for Admin Approval...' : 'Submit Proposal for Admin Approval'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {/* Screenshots Gallery & Videos/Edits */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2 border-t border-white/15">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-white flex items-center gap-2">
                        <ImageIcon className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
                        <span>Screenshots Gallery ({selectedClan.screenshots.length})</span>
                      </h3>
                    </div>
                    {selectedClan.screenshots.length > 0 ? (
                      <div className="grid grid-cols-2 gap-3">
                        {selectedClan.screenshots.map((shot) => (
                          <SafeScreenshotThumb
                            key={shot.url}
                            item={shot}
                            onOpen={() => setLightboxImage(shot)}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="p-4 rounded-xl border border-dashed border-white/20 bg-[#070709] text-xs text-neutral-400">
                        No approved base or wipe screenshots attached yet. Use &ldquo;Propose Info / Screenshots / Video Edit&rdquo; above to submit one!
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Clapperboard className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
                      <span>Videos &amp; Montage Edits ({selectedClan.videos.length})</span>
                    </h3>
                    {selectedClan.videos.length > 0 ? (
                      <div className="space-y-2.5">
                        {selectedClan.videos.map((vid) => {
                          const platform = getVideoPlatformLabel(vid.url);
                          const isYt = Boolean(extractYouTubeVideoId(vid.url));
                          return (
                            <div
                              key={vid.url}
                              className="p-3 rounded-xl border border-white/20 bg-[#070709] flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase rounded bg-[var(--kur-accent)]/20 text-[var(--kur-accent)] border border-[var(--kur-accent)]/40">
                                    {vid.mediaType === 'edit' ? 'Montage Edit' : 'Video'}
                                  </span>
                                  <span className="text-[11px] text-neutral-400">{platform}</span>
                                </div>
                                <div className="text-xs font-semibold text-white truncate mt-1">
                                  {vid.title || vid.url}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => openVideoLink(vid)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/30 bg-[#0D0D11] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] shrink-0 cursor-pointer"
                              >
                                <Play className="w-3 h-3" aria-hidden="true" />
                                <span>{isYt ? 'Watch' : 'Open'}</span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="p-4 rounded-xl border border-dashed border-white/20 bg-[#070709] text-xs text-neutral-400">
                        No approved videos or montage edits yet. Click &ldquo;Propose Edit&rdquo; to attach a wipe movie or highlight reel.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Filter & Search Bar */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-4 rounded-2xl border border-white/25 bg-[#0A0A0E]">
                <div className="relative flex-1 min-w-0">
                  <Search
                    className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search clans by tag, name, playstyle, or server (e.g. OT, CML, NOR, Rustoria)..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-[#070709] border border-white/30 text-white placeholder:text-neutral-500 focus:border-[var(--kur-accent)] outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-[#070709] border border-white/25">
                    {(['All', 'Global', 'NA', 'EU'] as const).map((reg) => (
                      <button
                        key={reg}
                        type="button"
                        onClick={() => setRegionFilter(reg)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                          regionFilter === reg
                            ? 'bg-[var(--kur-accent)] text-black'
                            : 'text-neutral-300 hover:text-white'
                        }`}
                      >
                        {reg}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1 p-1 rounded-lg bg-[#070709] border border-white/25">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'wiki', label: 'Rust Wiki' },
                        { id: 'community', label: 'Community' },
                      ] as const
                    ).map((src) => (
                      <button
                        key={src.id}
                        type="button"
                        onClick={() => setSourceFilter(src.id)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                          sourceFilter === src.id
                            ? 'bg-white text-black'
                            : 'text-neutral-300 hover:text-white'
                        }`}
                      >
                        {src.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {wikiLoading && !wikiData ? (
                <Dynamic200HzLoader label="Loading Rust Wiki clan encyclopedia & live extracts..." />
              ) : (
                <>
                  {wikiError && (
                    <div
                      role="alert"
                      className="p-3.5 rounded-xl border border-amber-400/50 bg-amber-950/50 text-amber-200 text-xs"
                    >
                      {formatNumberCodedError(wikiError, 502)}
                    </div>
                  )}

                  {filteredClans.length === 0 ? (
                    <div className="p-8 rounded-2xl border border-white/25 bg-[#0A0A0E] text-center space-y-2">
                      <div className="text-sm font-semibold text-white">No matching Rust clans found</div>
                      <p className="text-xs text-neutral-400">
                        Try clearing your search filter or submit your own clan to the verified community registry.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                      {filteredClans.map((clan) => (
                        <button
                          key={clan.id}
                          type="button"
                          onClick={() => setSelectedClanId(clan.id)}
                          className="text-left p-4 rounded-2xl border border-white/25 kur-surface-panel kur-interactive-card flex flex-col justify-between gap-4 cursor-pointer"
                        >
                          <div className="space-y-3">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                {clan.crestUrl ? (
                                  <img
                                    src={clan.crestUrl}
                                    alt={`${clan.name} crest`}
                                    className="w-12 h-12 rounded-xl object-cover border border-white/40 shrink-0"
                                  />
                                ) : (
                                  <div className="w-12 h-12 rounded-xl border border-white/35 bg-[#14100D] flex items-center justify-center font-display text-sm font-bold text-[var(--kur-accent)] shrink-0">
                                    {clan.tag.replace(/^\[+|\]+$/g, '').slice(0, 4)}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="px-1.5 py-0.5 text-[10px] font-mono-tabular font-bold rounded bg-[var(--kur-accent)] text-black">
                                      {clan.tag}
                                    </span>
                                    <span className="text-[11px] font-semibold text-neutral-400">
                                      {clan.region}
                                    </span>
                                  </div>
                                  <h3 className="font-display text-base font-bold text-white truncate mt-0.5">
                                    {clan.name}
                                  </h3>
                                </div>
                              </div>

                              {clan.featured && (
                                <Star className="w-4 h-4 text-amber-300 fill-amber-300 shrink-0" aria-label="Featured clan" />
                              )}
                            </div>

                            <p className="text-xs text-neutral-300 line-clamp-3 leading-relaxed">
                              {clan.summary}
                            </p>

                            <div className="flex flex-wrap gap-1.5">
                              {clan.primaryServers.slice(0, 3).map((srv) => (
                                <span
                                  key={srv}
                                  className="px-2 py-0.5 text-[11px] rounded border border-white/15 bg-[#070709] text-neutral-300 truncate max-w-[160px]"
                                >
                                  {srv}
                                </span>
                              ))}
                            </div>
                          </div>

                          <div className="pt-3 border-t border-white/15 flex items-center justify-between gap-2 text-[11px] text-neutral-400">
                            <span className="font-mono-tabular truncate">
                              {clan.rosterSize} · {clan.screenshots.length} imgs · {clan.videos.length} vids
                            </span>
                            <span className="font-semibold text-[var(--kur-accent)] shrink-0">
                              Open Dossier →
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Live Rust Fandom Wiki Reference Articles */}
                  {wikiData && wikiData.articles.length > 0 && (
                    <section className="p-5 rounded-2xl border border-white/25 kur-surface-panel space-y-4">
                      <div className="flex items-center justify-between gap-3 flex-wrap">
                        <div className="flex items-center gap-2">
                          <BookOpen className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
                          <h2 className="font-display text-base font-bold text-white">
                            Live Rust Wiki Clan &amp; Competition Extracts
                          </h2>
                        </div>
                        <span className="text-[11px] font-mono-tabular text-neutral-400">
                          Source: rust.fandom.com
                        </span>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                        {wikiData.articles.map((art) => (
                          <div
                            key={art.url}
                            className="p-4 rounded-xl border border-white/20 bg-[#070709] flex flex-col justify-between gap-3"
                          >
                            <div className="space-y-1.5">
                              <h3 className="text-sm font-bold text-white">{art.title}</h3>
                              <p className="text-xs text-neutral-300 leading-relaxed line-clamp-5">
                                {art.extract}
                              </p>
                            </div>
                            <a
                              href={art.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--kur-accent)] hover:underline"
                            >
                              <span>Read on Rust Wiki</span>
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </div>
          )}
        </>
      )}

      {/* TAB 2: RAID & SULFUR CALCULATOR */}
      {subTab === 'raid-calc' && (
        <div className="space-y-5">
          <RustRaidCalculator />
        </div>
      )}

      {/* TAB 3: SUBMIT YOUR CLAN & MY SUBMISSIONS */}
      {subTab === 'submit' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <RustClanSubmitForm
            firebaseUser={firebaseUser}
            isAdmin={isAdmin}
            authLoading={authLoading}
            onSignIn={() => void handleGoogleSignIn()}
            editingSubmission={editingSubmission}
            onCancelEdit={() => setEditingSubmission(null)}
            onSaved={async (msg) => {
              showToast(msg);
              await refreshFirestoreData(firebaseUser, isAdmin);
            }}
          />

          {/* Right Column: User's Submitted Clans & Proposed Edits */}
          <div className="p-5 rounded-2xl border border-white/25 kur-surface-panel space-y-4">
            <h3 className="font-display text-base font-bold text-white">
              My Submissions &amp; Edits
            </h3>

            {!firebaseUser ? (
              <p className="text-xs text-neutral-400">
                Sign in with Google to view your pending, approved, or rejected clan submissions.
              </p>
            ) : mySubmissions.length === 0 && myEdits.length === 0 ? (
              <p className="text-xs text-neutral-400">
                You haven&apos;t submitted a clan or media edit yet. Use the form to share your squad!
              </p>
            ) : (
              <div className="space-y-3">
                {mySubmissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="p-3.5 rounded-xl border border-white/20 bg-[#070709] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          [{sub.tag}] {sub.name}
                        </div>
                        <div className="text-[11px] text-neutral-400">
                          {sub.screenshots.length} screenshots · {sub.videos.length} videos/edits
                        </div>
                      </div>
                      <StatusPill status={sub.status} />
                    </div>
                    {sub.reviewNote && (
                      <div className="p-2 rounded bg-white/5 text-[11px] text-neutral-300">
                        Admin note: {sub.reviewNote}
                      </div>
                    )}
                    {sub.status !== 'approved' && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleStartEditMySubmission(sub)}
                          className="px-2.5 py-1 text-[11px] font-semibold rounded border border-white/30 text-white hover:border-[var(--kur-accent)] cursor-pointer"
                        >
                          Edit &amp; Resubmit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void deleteClanSubmission(sub.id).then(() =>
                              refreshFirestoreData(firebaseUser, isAdmin),
                            );
                          }}
                          className="px-2.5 py-1 text-[11px] font-semibold rounded border border-red-400/40 text-red-300 hover:bg-red-950/50 cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                ))}

                {myEdits.map((ed) => (
                  <div
                    key={ed.id}
                    className="p-3.5 rounded-xl border border-white/20 bg-[#070709] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          Edit for {ed.targetClanName}
                        </div>
                        <div className="text-[11px] text-neutral-400 line-clamp-2">
                          {ed.editSummary}
                        </div>
                      </div>
                      <StatusPill status={ed.status} />
                    </div>
                    {ed.reviewNote && (
                      <div className="p-2 rounded bg-white/5 text-[11px] text-neutral-300">
                        Admin note: {ed.reviewNote}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: ADMIN MODERATION QUEUE */}
      {subTab === 'admin' && isAdmin && (
        <div className="space-y-6">
          {/* Pending & Moderated Clan Submissions */}
          <section className="p-5 sm:p-6 rounded-2xl border border-white/25 kur-surface-panel space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[var(--kur-accent)]" aria-hidden="true" />
                  <span>Clan Submissions Queue ({pendingSubmissionsCount} Pending)</span>
                </h2>
                <p className="text-xs text-neutral-400">
                  Review submitted general info, screenshots, videos, and montage edits before publishing to the live directory.
                </p>
              </div>
            </div>

            {adminSubmissions.length === 0 ? (
              <div className="p-5 rounded-xl border border-dashed border-white/20 bg-[#070709] text-xs text-neutral-400">
                No community clan submissions yet.
              </div>
            ) : (
              <div className="space-y-4">
                {adminSubmissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="p-4 rounded-xl border border-white/25 bg-[#070709] space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 text-xs font-mono-tabular font-bold rounded bg-[var(--kur-accent)] text-black">
                            [{sub.tag}]
                          </span>
                          <span className="font-bold text-sm text-white">{sub.name}</span>
                          <StatusPill status={sub.status} />
                          {sub.featured && (
                            <span className="text-xs font-semibold text-amber-300">★ Featured</span>
                          )}
                        </div>
                        <div className="text-[11px] text-neutral-400">
                          By {sub.authorName} ({sub.authorUid.slice(0, 8)}...) · {sub.region} · {sub.rosterSize} · {sub.playstyle}
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-neutral-200 leading-relaxed">{sub.summary}</p>

                    {(sub.primaryServers.length > 0 || sub.notableMembers.length > 0) && (
                      <div className="text-[11px] text-neutral-400 flex flex-wrap gap-4">
                        {sub.primaryServers.length > 0 && (
                          <span>Servers: {sub.primaryServers.join(', ')}</span>
                        )}
                        {sub.notableMembers.length > 0 && (
                          <span>Roster: {sub.notableMembers.join(', ')}</span>
                        )}
                      </div>
                    )}

                    {/* Attached Screenshots & Videos Review */}
                    {(sub.screenshots.length > 0 || sub.videos.length > 0) && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-white/10">
                        {sub.screenshots.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="text-[11px] font-semibold text-neutral-300">
                              Submitted Screenshots ({sub.screenshots.length})
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              {sub.screenshots.map((shot) => (
                                <SafeScreenshotThumb
                                  key={shot.url}
                                  item={shot}
                                  onOpen={() => setLightboxImage(shot)}
                                />
                              ))}
                            </div>
                          </div>
                        )}
                        {sub.videos.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="text-[11px] font-semibold text-neutral-300">
                              Submitted Videos &amp; Edits ({sub.videos.length})
                            </div>
                            <div className="space-y-1.5">
                              {sub.videos.map((vid) => (
                                <button
                                  key={vid.url}
                                  type="button"
                                  onClick={() => openVideoLink(vid)}
                                  className="w-full px-3 py-2 rounded-lg border border-white/20 bg-[#0D0D11] text-left text-xs text-white hover:border-[var(--kur-accent)] flex items-center justify-between gap-2 cursor-pointer"
                                >
                                  <span className="truncate">
                                    [{vid.mediaType === 'edit' ? 'Edit' : 'Video'}] {vid.title}
                                  </span>
                                  <Play className="w-3.5 h-3.5 text-[var(--kur-accent)] shrink-0" />
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Admin Review Controls */}
                    <div className="flex flex-col lg:flex-row lg:items-center gap-2.5 pt-2 border-t border-white/10">
                      <input
                        type="text"
                        value={reviewNotes[sub.id] ?? sub.reviewNote ?? ''}
                        onChange={(e) =>
                          setReviewNotes((prev) => ({ ...prev, [sub.id]: e.target.value }))
                        }
                        placeholder="Optional review note shown to submitter..."
                        className="flex-1 min-w-0 px-3 py-1.5 text-xs rounded-lg bg-[#0D0D11] border border-white/25 text-white"
                      />
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={adminBusyId === sub.id}
                          onClick={() => void handleModerateSubmission(sub, 'approved', sub.featured)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-500 text-black hover:brightness-110 disabled:opacity-50 cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={adminBusyId === sub.id}
                          onClick={() => void handleModerateSubmission(sub, 'approved', true)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[var(--kur-accent)] text-black hover:brightness-110 disabled:opacity-50 cursor-pointer"
                        >
                          Approve &amp; Feature
                        </button>
                        {sub.status === 'approved' && (
                          <button
                            type="button"
                            disabled={adminBusyId === sub.id}
                            onClick={() => {
                              setAdminBusyId(sub.id);
                              void toggleFeatureClanSubmission(
                                firebaseUser!,
                                sub.id,
                                !sub.featured,
                              )
                                .then(() => refreshFirestoreData(firebaseUser, isAdmin))
                                .finally(() => setAdminBusyId(null));
                            }}
                            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-400/50 text-amber-200 hover:bg-amber-950/40 cursor-pointer"
                          >
                            {sub.featured ? 'Unfeature' : 'Feature'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={adminBusyId === sub.id}
                          onClick={() => void handleModerateSubmission(sub, 'rejected', false)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-red-400/50 text-red-200 hover:bg-red-950/50 disabled:opacity-50 cursor-pointer"
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          disabled={adminBusyId === sub.id}
                          onClick={() => {
                            setAdminBusyId(sub.id);
                            void deleteClanSubmission(sub.id)
                              .then(() => {
                                showToast(`Deleted ${sub.name}.`);
                                return refreshFirestoreData(firebaseUser, isAdmin);
                              })
                              .finally(() => setAdminBusyId(null));
                          }}
                          aria-label={`Delete ${sub.name}`}
                          className="p-1.5 rounded-lg border border-white/20 text-neutral-400 hover:text-red-300 hover:border-red-400/50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Proposed Clan Edits Queue */}
          <section className="p-5 sm:p-6 rounded-2xl border border-white/25 kur-surface-panel space-y-4">
            <h2 className="font-display text-lg font-bold text-white">
              Community Media &amp; Info Edits ({pendingEditsCount} Pending)
            </h2>

            {adminEdits.length === 0 ? (
              <div className="p-5 rounded-xl border border-dashed border-white/20 bg-[#070709] text-xs text-neutral-400">
                No clan edit proposals in the queue.
              </div>
            ) : (
              <div className="space-y-3">
                {adminEdits.map((ed) => (
                  <div
                    key={ed.id}
                    className="p-4 rounded-xl border border-white/25 bg-[#070709] space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-white">
                          Target Clan: {ed.targetClanName}
                        </div>
                        <div className="text-[11px] text-neutral-400">
                          Proposed by {ed.authorName} · {ed.screenshots.length} screenshots · {ed.videos.length} videos/edits
                        </div>
                      </div>
                      <StatusPill status={ed.status} />
                    </div>
                    <p className="text-xs text-neutral-200">{ed.editSummary}</p>

                    {(ed.screenshots.length > 0 || ed.videos.length > 0) && (
                      <div className="flex flex-wrap gap-2">
                        {ed.screenshots.map((s) => (
                          <button
                            key={s.url}
                            type="button"
                            onClick={() => setLightboxImage(s)}
                            className="px-2.5 py-1 text-xs rounded border border-white/25 bg-[#0D0D11] text-white hover:border-[var(--kur-accent)] cursor-pointer"
                          >
                            Preview Screenshot: {s.caption || 'Image'}
                          </button>
                        ))}
                        {ed.videos.map((v) => (
                          <button
                            key={v.url}
                            type="button"
                            onClick={() => openVideoLink(v)}
                            className="px-2.5 py-1 text-xs rounded border border-white/25 bg-[#0D0D11] text-white hover:border-[var(--kur-accent)] cursor-pointer"
                          >
                            Play {v.mediaType === 'edit' ? 'Edit' : 'Video'}: {v.title}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-white/10">
                      <input
                        type="text"
                        value={reviewNotes[ed.id] ?? ed.reviewNote ?? ''}
                        onChange={(e) =>
                          setReviewNotes((prev) => ({ ...prev, [ed.id]: e.target.value }))
                        }
                        placeholder="Optional review note..."
                        className="flex-1 min-w-0 px-3 py-1.5 text-xs rounded-lg bg-[#0D0D11] border border-white/25 text-white"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={adminBusyId === ed.id}
                          onClick={() => void handleModerateEdit(ed, 'approved')}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-500 text-black hover:brightness-110 cursor-pointer"
                        >
                          Approve &amp; Merge
                        </button>
                        <button
                          type="button"
                          disabled={adminBusyId === ed.id}
                          onClick={() => void handleModerateEdit(ed, 'rejected')}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-red-400/50 text-red-200 hover:bg-red-950/50 cursor-pointer"
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          disabled={adminBusyId === ed.id}
                          onClick={() => {
                            setAdminBusyId(ed.id);
                            void deleteClanEdit(ed.id)
                              .then(() => refreshFirestoreData(firebaseUser, isAdmin))
                              .finally(() => setAdminBusyId(null));
                          }}
                          className="p-1.5 rounded-lg border border-white/20 text-neutral-400 hover:text-red-300 cursor-pointer"
                          aria-label="Delete edit proposal"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Admin Role Delegation */}
          <section className="p-5 sm:p-6 rounded-2xl border border-white/25 kur-surface-panel space-y-4">
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[var(--kur-accent)]" aria-hidden="true" />
              <span>Admin Moderators</span>
            </h2>
            <p className="text-xs text-neutral-400">
              Primary owner: <span className="text-white font-semibold">{ADMIN_BOOTSTRAP_EMAIL}</span>. Add additional trusted moderator UIDs below if needed.
            </p>

            <form onSubmit={(e) => void handleGrantAdmin(e)} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <input
                type="text"
                required
                value={newAdminUid}
                onChange={(e) => setNewAdminUid(e.target.value)}
                placeholder="Firebase User UID"
                className="px-3 py-1.5 text-xs rounded-lg bg-[#070709] border border-white/25 text-white"
              />
              <input
                type="email"
                required
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                placeholder="Email"
                className="px-3 py-1.5 text-xs rounded-lg bg-[#070709] border border-white/25 text-white"
              />
              <input
                type="text"
                value={newAdminName}
                onChange={(e) => setNewAdminName(e.target.value)}
                placeholder="Display Name"
                className="px-3 py-1.5 text-xs rounded-lg bg-[#070709] border border-white/25 text-white"
              />
              <button
                type="submit"
                disabled={adminGrantBusy}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[var(--kur-accent)] text-black hover:brightness-110 cursor-pointer"
              >
                {adminGrantBusy ? 'Granting...' : 'Grant Admin'}
              </button>
            </form>

            {adminRecords.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {adminRecords.map((rec) => (
                  <div
                    key={rec.uid}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/20 bg-[#070709] text-xs"
                  >
                    <span className="text-white font-semibold">{rec.displayName}</span>
                    <span className="text-neutral-400">({rec.email})</span>
                    <button
                      type="button"
                      onClick={() => {
                        void revokeAdminAccess(rec.uid).then(() =>
                          refreshFirestoreData(firebaseUser, isAdmin),
                        );
                      }}
                      className="text-red-300 hover:text-red-200 cursor-pointer"
                      aria-label={`Revoke admin ${rec.displayName}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Screenshot Lightbox Modal */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Screenshot preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="max-w-4xl w-full rounded-2xl border border-white/30 bg-[#0A0A0E] overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/15">
              <span className="text-xs font-semibold text-white truncate">
                {lightboxImage.caption || 'Clan Screenshot'}
              </span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="text-neutral-400 hover:text-white cursor-pointer"
                aria-label="Close screenshot preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.caption || 'Clan screenshot'}
              referrerPolicy="no-referrer"
              className="w-full max-h-[75vh] object-contain bg-black"
            />
          </div>
        </div>
      )}

      {/* YouTube Inline Video / Montage Player Modal */}
      {activeVideoModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeVideoModal.title}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
          onClick={() => setActiveVideoModal(null)}
        >
          <div
            className="max-w-3xl w-full rounded-2xl border border-white/30 bg-[#0A0A0E] overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/15">
              <span className="text-xs font-semibold text-white truncate">
                {activeVideoModal.title}
              </span>
              <div className="flex items-center gap-3">
                <a
                  href={activeVideoModal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-[var(--kur-accent)] hover:underline"
                >
                  Open Source
                </a>
                <button
                  type="button"
                  onClick={() => setActiveVideoModal(null)}
                  className="text-neutral-400 hover:text-white cursor-pointer"
                  aria-label="Close video player"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="aspect-video w-full bg-black">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${activeVideoModal.youtubeId}?autoplay=1`}
                title={activeVideoModal.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="w-full h-full border-0"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
