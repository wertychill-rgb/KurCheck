import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Link2,
  LogIn,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  AlertTriangle,
} from 'lucide-react';
import type {
  ClanAiPolishResponse,
  ClanAiResearchResponse,
  ClanScreenshotItem,
  ClanVideoItem,
  RustClanSubmission,
} from '../types/rustClans';
import { formatNumberCodedError } from '../utils/errorCodes';
import { requestClanAiAssist } from '../utils/lookupClient';
import {
  CLAN_LIMITS,
  extractResearchLinks,
  normalizeHttpsUrl,
  parseServerListText,
  sanitizeScreenshots,
  sanitizeStringList,
  sanitizeVideos,
  validateAndSanitizeClanDraft,
} from '../utils/rustClans';
import {
  createClanSubmission,
  updateMyPendingClanSubmission,
} from '../utils/rustClanFirestore';
import { Dynamic200HzLoader } from './Dynamic200HzLoader';
import { RustServerSearchPicker } from './RustServerSearchPicker';

interface RustClanSubmitFormProps {
  firebaseUser: User | null;
  isAdmin: boolean;
  authLoading: boolean;
  onSignIn: () => void;
  editingSubmission: RustClanSubmission | null;
  onCancelEdit: () => void;
  onSaved: (toastMessage: string) => Promise<void>;
}

interface UploadedPhotoDraft {
  id: string;
  name: string;
  mimeType: string;
  dataBase64: string;
  previewUrl: string;
}

interface PolishSnapshot {
  name: string;
  tag: string;
  region: string;
  rosterSize: string;
  playstyle: string;
  summary: string;
  screenshots: ClanScreenshotItem[];
  videos: ClanVideoItem[];
}

async function resizePhotoForAi(file: File): Promise<UploadedPhotoDraft> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read uploaded photo.'));
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawUrl) {
        reject(new Error('Invalid image file.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted photo.'));
      img.onload = () => {
        const maxDim = 1280;
        const scale = Math.min(maxDim / img.width, maxDim / img.height, 1);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable for photo resizing.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        const base64 = dataUrl.split(',')[1] || '';
        resolve({
          id: `ph_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          mimeType: 'image/jpeg',
          dataBase64: base64,
          previewUrl: dataUrl,
        });
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function RustClanSubmitForm({
  firebaseUser,
  isAdmin,
  authLoading,
  onSignIn,
  editingSubmission,
  onCancelEdit,
  onSaved,
}: RustClanSubmitFormProps) {
  const [formName, setFormName] = useState('');
  const [formTag, setFormTag] = useState('');
  const [formRegion, setFormRegion] = useState('Global');
  const [formRoster, setFormRoster] = useState('12–24 active');
  const [formPlaystyle, setFormPlaystyle] = useState('Main Wipe PvP & Raid');
  const [formServers, setFormServers] = useState('Rustoria US Main');
  const [formMembers, setFormMembers] = useState('');
  const [formSummary, setFormSummary] = useState('');
  const [formDiscord, setFormDiscord] = useState('');
  const [formWebsite, setFormWebsite] = useState('');
  const [formScreenshots, setFormScreenshots] = useState<ClanScreenshotItem[]>([]);
  const [formVideos, setFormVideos] = useState<ClanVideoItem[]>([]);

  // Media add inputs
  const [newShotUrl, setNewShotUrl] = useState('');
  const [newShotCaption, setNewShotCaption] = useState('');
  const [newVideoUrl, setNewVideoUrl] = useState('');
  const [newVideoTitle, setNewVideoTitle] = useState('');
  const [newVideoType, setNewVideoType] = useState<'video' | 'edit'>('edit');

  // History Mode: AI Research from Links & Photos vs Manual
  const [historyMode, setHistoryMode] = useState<'manual' | 'ai-research'>('ai-research');
  const [researchLinksText, setResearchLinksText] = useState('');
  const [researchPhotos, setResearchPhotos] = useState<UploadedPhotoDraft[]>([]);
  const [aiResearchBusy, setAiResearchBusy] = useState(false);
  const [aiResearchResult, setAiResearchResult] = useState<ClanAiResearchResponse | null>(null);

  // "Make Better with AI" Polish State
  const [aiPolishBusy, setAiPolishBusy] = useState(false);
  const [aiPolishReport, setAiPolishReport] = useState<ClanAiPolishResponse | null>(null);
  const [polishSnapshot, setPolishSnapshot] = useState<PolishSnapshot | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const [submitBusy, setSubmitBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editingSubmission) return;
    setFormName(editingSubmission.name);
    setFormTag(editingSubmission.tag);
    setFormRegion(editingSubmission.region);
    setFormRoster(editingSubmission.rosterSize);
    setFormPlaystyle(editingSubmission.playstyle);
    setFormServers(editingSubmission.primaryServers.join(', '));
    setFormMembers(editingSubmission.notableMembers.join(', '));
    setFormSummary(editingSubmission.summary);
    setFormDiscord(editingSubmission.discordUrl);
    setFormWebsite(editingSubmission.websiteUrl);
    setFormScreenshots(editingSubmission.screenshots);
    setFormVideos(editingSubmission.videos);
    setAiPolishReport(null);
    setAiResearchResult(null);
    setPolishSnapshot(null);
    setSubmitError(null);
    setAiError(null);
  }, [editingSubmission]);

  const resetAll = () => {
    setFormName('');
    setFormTag('');
    setFormRegion('Global');
    setFormRoster('12–24 active');
    setFormPlaystyle('Main Wipe PvP & Raid');
    setFormServers('');
    setFormMembers('');
    setFormSummary('');
    setFormDiscord('');
    setFormWebsite('');
    setFormScreenshots([]);
    setFormVideos([]);
    setResearchLinksText('');
    setResearchPhotos([]);
    setAiPolishReport(null);
    setAiResearchResult(null);
    setPolishSnapshot(null);
    setSubmitError(null);
    setAiError(null);
  };

  const handleAddScreenshot = () => {
    setSubmitError(null);
    const cleanUrl = normalizeHttpsUrl(newShotUrl, CLAN_LIMITS.MEDIA_URL_MAX);
    if (!cleanUrl || cleanUrl.length < 8) {
      setSubmitError('Screenshot URL must be a valid https:// image link.');
      return;
    }
    if (formScreenshots.length >= CLAN_LIMITS.SCREENSHOTS_MAX) {
      setSubmitError(`Maximum ${CLAN_LIMITS.SCREENSHOTS_MAX} screenshots per clan.`);
      return;
    }
    setFormScreenshots((prev) =>
      sanitizeScreenshots([...prev, { url: cleanUrl, caption: newShotCaption.trim() }]),
    );
    setNewShotUrl('');
    setNewShotCaption('');
  };

  const handleAddVideo = () => {
    setSubmitError(null);
    const cleanUrl = normalizeHttpsUrl(newVideoUrl, CLAN_LIMITS.MEDIA_URL_MAX);
    if (!cleanUrl || cleanUrl.length < 8) {
      setSubmitError('Video / edit URL must be a valid https:// YouTube, Twitch, Medal, or Streamable link.');
      return;
    }
    if (formVideos.length >= CLAN_LIMITS.VIDEOS_MAX) {
      setSubmitError(`Maximum ${CLAN_LIMITS.VIDEOS_MAX} videos/edits per clan.`);
      return;
    }
    setFormVideos((prev) =>
      sanitizeVideos([
        ...prev,
        {
          url: cleanUrl,
          title: newVideoTitle.trim() || 'Clan Wipe Showcase',
          mediaType: newVideoType,
        },
      ]),
    );
    setNewVideoUrl('');
    setNewVideoTitle('');
  };

  const handleUploadResearchPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    setAiError(null);
    try {
      const remaining = Math.max(0, 3 - researchPhotos.length);
      const selected = files.slice(0, remaining);
      const processed = await Promise.all(selected.map((f) => resizePhotoForAi(f)));
      setResearchPhotos((prev) => [...prev, ...processed].slice(0, 3));
    } catch (err) {
      setAiError(formatNumberCodedError(err, 400));
    }
  };

  const handleResearchHistoryWithAi = async () => {
    setAiError(null);
    const collectedLinks = extractResearchLinks(researchLinksText, [
      formDiscord,
      formWebsite,
      ...formVideos.map((v) => v.url),
    ]);

    if (
      collectedLinks.length === 0 &&
      researchPhotos.length === 0 &&
      formScreenshots.length === 0 &&
      !formName.trim() &&
      !formTag.trim()
    ) {
      setAiError('Error 400');
      return;
    }

    setAiResearchBusy(true);
    try {
      const res = await requestClanAiAssist({
        mode: 'research',
        nameHint: formName.trim() || undefined,
        tagHint: formTag.trim() || undefined,
        links: collectedLinks,
        primaryServers: parseServerListText(formServers),
        screenshotHints: formScreenshots,
        uploadedPhotos: researchPhotos.map((p) => ({
          mimeType: p.mimeType,
          dataBase64: p.dataBase64,
          label: p.name,
        })),
      });

      if (!res.ok) {
        setAiError(formatNumberCodedError(res.error, 500));
        return;
      }

      if (res.result.mode !== 'research') return;
      const r = res.result;
      setAiResearchResult(r);

      if (r.researchedHistory) {
        setFormSummary(r.researchedHistory);
      }
      if (!formName.trim() && r.suggestedName) setFormName(r.suggestedName);
      if (!formTag.trim() && r.suggestedTag) setFormTag(r.suggestedTag);
      if ((!formRegion.trim() || formRegion === 'Global') && r.suggestedRegion) {
        setFormRegion(r.suggestedRegion);
      }
      if (r.suggestedRosterSize && formRoster === '12–24 active') {
        setFormRoster(r.suggestedRosterSize);
      }
      if (r.suggestedPlaystyle && formPlaystyle === 'Main Wipe PvP & Raid') {
        setFormPlaystyle(r.suggestedPlaystyle);
      }
      if (r.suggestedServers.length > 0 && !formServers.trim()) {
        setFormServers(r.suggestedServers.slice(0, CLAN_LIMITS.SERVERS_MAX).join(', '));
      }
      if (r.suggestedMembers.length > 0 && !formMembers.trim()) {
        setFormMembers(r.suggestedMembers.slice(0, CLAN_LIMITS.MEMBERS_MAX).join(', '));
      }
    } finally {
      setAiResearchBusy(false);
    }
  };

  const handleMakeBetterWithAi = async () => {
    setAiError(null);
    if (!formName.trim() && !formSummary.trim() && !formPlaystyle.trim()) {
      setAiError('Error 400');
      return;
    }

    setAiPolishBusy(true);
    try {
      const res = await requestClanAiAssist({
        mode: 'polish',
        draft: {
          name: formName.trim(),
          tag: formTag.trim(),
          region: formRegion.trim(),
          rosterSize: formRoster.trim(),
          playstyle: formPlaystyle.trim(),
          primaryServers: parseServerListText(formServers),
          notableMembers: sanitizeStringList(formMembers.split(/[,;\n]/), CLAN_LIMITS.MEMBERS_MAX),
          summary: formSummary.trim(),
          discordUrl: formDiscord.trim() || undefined,
          websiteUrl: formWebsite.trim() || undefined,
          screenshotCaptions: formScreenshots.map((s) => s.caption),
          videoTitles: formVideos.map((v) => v.title),
        },
      });

      if (!res.ok) {
        setAiError(formatNumberCodedError(res.error, 500));
        return;
      }
      if (res.result.mode !== 'polish') return;
      const p = res.result;

      setPolishSnapshot({
        name: formName,
        tag: formTag,
        region: formRegion,
        rosterSize: formRoster,
        playstyle: formPlaystyle,
        summary: formSummary,
        screenshots: formScreenshots,
        videos: formVideos,
      });

      if (p.name) setFormName(p.name);
      if (p.tag) setFormTag(p.tag);
      if (p.region) setFormRegion(p.region);
      if (p.rosterSize) setFormRoster(p.rosterSize);
      if (p.playstyle) setFormPlaystyle(p.playstyle);
      if (p.summary) setFormSummary(p.summary);

      if (p.screenshotCaptions.length > 0 && formScreenshots.length > 0) {
        setFormScreenshots((prev) =>
          prev.map((shot, idx) => ({
            ...shot,
            caption: p.screenshotCaptions[idx] || shot.caption,
          })),
        );
      }
      if (p.videoTitles.length > 0 && formVideos.length > 0) {
        setFormVideos((prev) =>
          prev.map((vid, idx) => ({
            ...vid,
            title: p.videoTitles[idx] || vid.title,
          })),
        );
      }

      setAiPolishReport(p);
    } finally {
      setAiPolishBusy(false);
    }
  };

  const handleUndoPolish = () => {
    if (!polishSnapshot) return;
    setFormName(polishSnapshot.name);
    setFormTag(polishSnapshot.tag);
    setFormRegion(polishSnapshot.region);
    setFormRoster(polishSnapshot.rosterSize);
    setFormPlaystyle(polishSnapshot.playstyle);
    setFormSummary(polishSnapshot.summary);
    setFormScreenshots(polishSnapshot.screenshots);
    setFormVideos(polishSnapshot.videos);
    setPolishSnapshot(null);
    setAiPolishReport(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) {
      setSubmitError('Error 401');
      return;
    }
    setSubmitError(null);

    const validated = validateAndSanitizeClanDraft({
      name: formName,
      tag: formTag,
      region: formRegion,
      rosterSize: formRoster,
      serversText: formServers,
      playstyle: formPlaystyle,
      summary: formSummary,
      membersText: formMembers,
      screenshots: formScreenshots,
      videos: formVideos,
      discordUrl: formDiscord,
      websiteUrl: formWebsite,
    });

    if (!validated.ok) {
      setSubmitError('Error 400');
      return;
    }

    setSubmitBusy(true);
    try {
      if (editingSubmission) {
        await updateMyPendingClanSubmission(editingSubmission.id, validated.data);
        resetAll();
        onCancelEdit();
        await onSaved('Clan submission updated and queued for admin review.');
      } else {
        await createClanSubmission(firebaseUser, validated.data, isAdmin);
        resetAll();
        await onSaved(
          isAdmin
            ? 'Clan published to the verified community directory!'
            : 'Clan submitted! An admin will review your screenshots, videos & info shortly.',
        );
      }
    } catch (err) {
      setSubmitError(formatNumberCodedError(err, 403));
    } finally {
      setSubmitBusy(false);
    }
  };

  return (
    <div className="xl:col-span-2 p-5 sm:p-6 rounded-2xl border border-white/25 kur-surface-panel space-y-5">
      {/* Form Header + Make Better with AI Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/15">
        <div>
          <h2 className="font-display text-xl font-bold text-white">
            {editingSubmission ? 'Edit & Resubmit Clan Dossier' : 'Submit Your Rust Clan'}
          </h2>
          <p className="text-xs text-neutral-400 mt-1">
            Pick servers from KurCheck, research clan history from links &amp; photos or write manually, and polish with AI before admin review.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {polishSnapshot && (
            <button
              type="button"
              onClick={handleUndoPolish}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/30 bg-[#070709] text-neutral-200 hover:border-white cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Undo AI Edit</span>
            </button>
          )}
          <button
            type="button"
            disabled={aiPolishBusy}
            onClick={() => void handleMakeBetterWithAi()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-[var(--kur-accent)] bg-[#191009] text-[var(--kur-accent)] hover:bg-[var(--kur-accent)] hover:text-black disabled:opacity-60 transition-colors cursor-pointer"
          >
            <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{aiPolishBusy ? 'AI Polishing...' : 'Make Better with AI'}</span>
          </button>
          {editingSubmission && (
            <button
              type="button"
              onClick={() => {
                resetAll();
                onCancelEdit();
              }}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/30 text-neutral-300 hover:text-white cursor-pointer"
            >
              Cancel Edit
            </button>
          )}
        </div>
      </div>

      {/* Google Sign-In Gate Banner (Drafting + AI + Server Picker still usable right away!) */}
      {!firebaseUser ? (
        <div className="p-3.5 rounded-xl border border-[var(--kur-accent)]/45 bg-[#130C08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-neutral-200">
            <span className="font-semibold text-white">Draft &amp; research freely below.</span> Sign in with Google when ready to submit your clan to the admin moderation queue.
          </div>
          <button
            type="button"
            disabled={authLoading}
            onClick={onSignIn}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--kur-accent)] text-black border border-white hover:brightness-110 shrink-0 cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{authLoading ? 'Signing In...' : 'Sign In with Google'}</span>
          </button>
        </div>
      ) : (
        <div className="p-3 rounded-xl border border-[var(--kur-accent)]/35 bg-[#120D09] text-xs text-neutral-200 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[var(--kur-accent)] shrink-0" aria-hidden="true" />
          <span>
            {isAdmin
              ? 'Admin privileges active: submitting publishes your clan directly (or review pending items in Admin Queue).'
              : 'Moderation notice: New clan submissions enter Pending status until approved by a KurCheck administrator.'}
          </span>
        </div>
      )}

      {(submitError || aiError) && (
        <div
          role="alert"
          className="p-3 rounded-xl border border-red-400/50 bg-red-950/60 text-xs text-red-200"
        >
          {formatNumberCodedError(submitError || aiError, 400)}
        </div>
      )}

      {/* AI Polish Feedback Card */}
      {aiPolishReport && (
        <div className="p-4 rounded-xl border border-emerald-400/40 bg-emerald-950/30 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>AI Check &amp; Rewrite Complete</span>
            </span>
          </div>
          {aiPolishReport.improvements.length > 0 && (
            <ul className="space-y-1 text-neutral-200 list-disc list-inside">
              {aiPolishReport.improvements.map((imp) => (
                <li key={imp}>{imp}</li>
              ))}
            </ul>
          )}
          {aiPolishReport.warnings.length > 0 && (
            <div className="pt-2 border-t border-white/10 space-y-1 text-amber-300">
              {aiPolishReport.warnings.map((warn) => (
                <div key={warn} className="flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{warn}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="block space-y-1 text-xs sm:col-span-2">
            <span className="text-neutral-300 font-medium">Clan Name *</span>
            <input
              type="text"
              required
              maxLength={CLAN_LIMITS.NAME_MAX}
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="e.g. Apex Compound"
              className="w-full px-3 py-2 rounded-lg bg-[#070709] border border-white/30 text-white focus:border-[var(--kur-accent)] outline-none"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-neutral-300 font-medium">Clan Tag *</span>
            <input
              type="text"
              required
              maxLength={CLAN_LIMITS.TAG_MAX}
              value={formTag}
              onChange={(e) => setFormTag(e.target.value)}
              placeholder="APEX"
              className="w-full px-3 py-2 rounded-lg bg-[#070709] border border-white/30 text-white focus:border-[var(--kur-accent)] outline-none"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-neutral-300 font-medium">Region *</span>
            <input
              type="text"
              required
              maxLength={CLAN_LIMITS.REGION_MAX}
              value={formRegion}
              onChange={(e) => setFormRegion(e.target.value)}
              placeholder="NA / EU / Global"
              className="w-full px-3 py-2 rounded-lg bg-[#070709] border border-white/30 text-white focus:border-[var(--kur-accent)] outline-none"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1 text-xs">
            <span className="text-neutral-300 font-medium">Roster Size *</span>
            <input
              type="text"
              required
              maxLength={CLAN_LIMITS.ROSTER_MAX}
              value={formRoster}
              onChange={(e) => setFormRoster(e.target.value)}
              placeholder="15–25 players"
              className="w-full px-3 py-2 rounded-lg bg-[#070709] border border-white/30 text-white focus:border-[var(--kur-accent)] outline-none"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-neutral-300 font-medium">Playstyle / Focus *</span>
            <input
              type="text"
              required
              maxLength={CLAN_LIMITS.PLAYSTYLE_MAX}
              value={formPlaystyle}
              onChange={(e) => setFormPlaystyle(e.target.value)}
              placeholder="Main Wipe Raid & Roam"
              className="w-full px-3 py-2 rounded-lg bg-[#070709] border border-white/30 text-white focus:border-[var(--kur-accent)] outline-none"
            />
          </label>
        </div>

        {/* Live KurCheck Rust Server Search Picker */}
        <RustServerSearchPicker valueText={formServers} onChangeText={setFormServers} />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block space-y-1 text-xs">
            <span className="text-neutral-300 font-medium">Notable Members / Steam Names</span>
            <input
              type="text"
              value={formMembers}
              onChange={(e) => setFormMembers(e.target.value)}
              placeholder="PlayerOne, RaidLead, BuilderX"
              className="w-full px-3 py-2 rounded-lg bg-[#070709] border border-white/30 text-white focus:border-[var(--kur-accent)] outline-none"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-neutral-300 font-medium">Discord Invite (https://)</span>
            <input
              type="url"
              value={formDiscord}
              onChange={(e) => setFormDiscord(e.target.value)}
              placeholder="https://discord.gg/..."
              className="w-full px-3 py-2 rounded-lg bg-[#070709] border border-white/30 text-white focus:border-[var(--kur-accent)] outline-none"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-neutral-300 font-medium">Website / Wiki URL (https://)</span>
            <input
              type="url"
              value={formWebsite}
              onChange={(e) => setFormWebsite(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 rounded-lg bg-[#070709] border border-white/30 text-white focus:border-[var(--kur-accent)] outline-none"
            />
          </label>
        </div>

        {/* General Info & History: AI Research from Links & Photos vs Write Manually */}
        <div className="p-4 rounded-xl bg-[#070709] border border-white/20 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <BookOpen className="w-3.5 h-3.5 text-[var(--kur-accent)]" aria-hidden="true" />
              <span>Clan History &amp; Lore *</span>
            </div>

            <div
              role="tablist"
              aria-label="Clan history authoring mode"
              className="flex items-center gap-1 p-0.5 rounded-lg bg-[#0D0D11] border border-white/25"
            >
              <button
                type="button"
                role="tab"
                aria-selected={historyMode === 'ai-research'}
                onClick={() => setHistoryMode('ai-research')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                  historyMode === 'ai-research'
                    ? 'bg-[var(--kur-accent)] text-black'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                AI Research (Links &amp; Photos)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={historyMode === 'manual'}
                onClick={() => setHistoryMode('manual')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                  historyMode === 'manual'
                    ? 'bg-white text-black'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                Write Manually
              </button>
            </div>
          </div>

          {historyMode === 'ai-research' && (
            <div className="p-3.5 rounded-xl border border-[var(--kur-accent)]/35 bg-[#0E0906] space-y-3">
              <div className="text-xs text-neutral-300 leading-relaxed">
                Drop any clan links (YouTube wipe movies, Rust Wiki, BattleMetrics, or Discord/site URLs) and upload clan screenshots/photos. AI inspects the photos, searches the web, and drafts your clan history automatically.
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs">
                  <span className="text-neutral-300 font-medium flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-[var(--kur-accent)]" aria-hidden="true" />
                    <span>Reference Links (one per line or comma separated)</span>
                  </span>
                  <textarea
                    rows={3}
                    value={researchLinksText}
                    onChange={(e) => setResearchLinksText(e.target.value)}
                    placeholder="https://youtube.com/watch?v=...&#10;https://rust.fandom.com/wiki/..."
                    className="w-full px-3 py-2 rounded-lg bg-[#070709] border border-white/25 text-white placeholder:text-neutral-500 focus:border-[var(--kur-accent)] outline-none"
                  />
                </label>

                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-neutral-300 font-medium flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5 text-[var(--kur-accent)]" aria-hidden="true" />
                      <span>Upload Clan Photos for AI ({researchPhotos.length}/3)</span>
                    </span>
                  </div>

                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => void handleUploadResearchPhotos(e)}
                    className="sr-only"
                    aria-label="Upload photos for AI clan research"
                  />
                  <button
                    type="button"
                    disabled={researchPhotos.length >= 3}
                    onClick={() => photoInputRef.current?.click()}
                    className="w-full py-2 px-3 rounded-lg border border-dashed border-white/35 bg-[#070709] text-neutral-200 hover:border-[var(--kur-accent)] hover:text-white disabled:opacity-45 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {researchPhotos.length >= 3
                        ? 'Max 3 Photos Uploaded'
                        : 'Upload Base / Wipe / Roster Photos'}
                    </span>
                  </button>

                  {researchPhotos.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {researchPhotos.map((ph) => (
                        <div
                          key={ph.id}
                          className="relative w-16 h-12 rounded-lg overflow-hidden border border-white/30 group"
                        >
                          <img
                            src={ph.previewUrl}
                            alt={ph.name}
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setResearchPhotos((prev) => prev.filter((x) => x.id !== ph.id))
                            }
                            aria-label={`Remove ${ph.name}`}
                            className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/80 text-white flex items-center justify-center text-[10px] cursor-pointer"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-neutral-400">
                  Tip: Also inspects any Discord, Website, or Video links you attach below.
                </span>
                <button
                  type="button"
                  disabled={aiResearchBusy}
                  onClick={() => void handleResearchHistoryWithAi()}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-[var(--kur-accent)] text-black hover:brightness-110 disabled:opacity-60 cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{aiResearchBusy ? 'Researching Clan...' : 'Research History with AI'}</span>
                </button>
              </div>

              {aiResearchBusy && (
                <Dynamic200HzLoader compact label="Searching web & analyzing uploaded clan photos..." />
              )}

              {aiResearchResult && (
                <div className="p-3 rounded-lg bg-[#070709] border border-white/20 space-y-2 text-xs">
                  {aiResearchResult.visualNotes.length > 0 && (
                    <div className="space-y-1">
                      <div className="font-semibold text-[var(--kur-accent)]">
                        AI Visual &amp; Link Notes
                      </div>
                      <ul className="list-disc list-inside text-neutral-300 space-y-0.5">
                        {aiResearchResult.visualNotes.map((n) => (
                          <li key={n}>{n}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {aiResearchResult.sources.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/10">
                      <span className="text-[11px] text-neutral-400">Sources:</span>
                      {aiResearchResult.sources.map((src) => (
                        <a
                          key={src.url}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-[var(--kur-accent)] hover:underline"
                        >
                          <span className="truncate max-w-[180px]">{src.title}</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <label className="block space-y-1 text-xs">
            <span className="text-neutral-400">
              Dossier Summary / History (editable anytime before submitting)
            </span>
            <textarea
              rows={4}
              required
              maxLength={CLAN_LIMITS.SUMMARY_MAX}
              value={formSummary}
              onChange={(e) => setFormSummary(e.target.value)}
              placeholder="Describe your clan's history, signature wipe strategies, base designs, rivalries, and major server wipes..."
              className="w-full px-3 py-2 rounded-lg bg-[#0D0D11] border border-white/30 text-white focus:border-[var(--kur-accent)] outline-none"
            />
          </label>
        </div>

        {/* Screenshots Builder */}
        <div className="p-4 rounded-xl bg-[#070709] border border-white/20 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-[var(--kur-accent)]" aria-hidden="true" />
              <span>Screenshots ({formScreenshots.length}/{CLAN_LIMITS.SCREENSHOTS_MAX})</span>
            </span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={newShotUrl}
              onChange={(e) => setNewShotUrl(e.target.value)}
              placeholder="https://i.imgur.com/compound.jpg"
              className="flex-1 min-w-0 px-3 py-1.5 text-xs rounded-lg bg-[#0D0D11] border border-white/25 text-white"
            />
            <input
              type="text"
              value={newShotCaption}
              onChange={(e) => setNewShotCaption(e.target.value)}
              placeholder="Caption (e.g. Wipe Day Main Compound)"
              className="sm:w-52 px-3 py-1.5 text-xs rounded-lg bg-[#0D0D11] border border-white/25 text-white"
            />
            <button
              type="button"
              onClick={handleAddScreenshot}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-white/40 bg-[#0D0D11] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] cursor-pointer shrink-0"
            >
              Add Screenshot
            </button>
          </div>
          {formScreenshots.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {formScreenshots.map((shot) => (
                <div
                  key={shot.url}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-white/20 bg-[#0D0D11] text-xs"
                >
                  <span className="truncate text-neutral-200">{shot.caption || shot.url}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setFormScreenshots((prev) => prev.filter((s) => s.url !== shot.url))
                    }
                    aria-label="Remove screenshot"
                    className="text-neutral-400 hover:text-red-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Videos & Edits Builder */}
        <div className="p-4 rounded-xl bg-[#070709] border border-white/20 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <Film className="w-3.5 h-3.5 text-[var(--kur-accent)]" aria-hidden="true" />
              <span>Videos &amp; Montage Edits ({formVideos.length}/{CLAN_LIMITS.VIDEOS_MAX})</span>
            </span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={newVideoUrl}
              onChange={(e) => setNewVideoUrl(e.target.value)}
              placeholder="https://youtube.com/watch?v=... or Medal.tv link"
              className="flex-1 min-w-0 px-3 py-1.5 text-xs rounded-lg bg-[#0D0D11] border border-white/25 text-white"
            />
            <input
              type="text"
              value={newVideoTitle}
              onChange={(e) => setNewVideoTitle(e.target.value)}
              placeholder="Title (e.g. Force Wipe Raid Movie)"
              className="sm:w-48 px-3 py-1.5 text-xs rounded-lg bg-[#0D0D11] border border-white/25 text-white"
            />
            <select
              value={newVideoType}
              onChange={(e) => setNewVideoType(e.target.value === 'video' ? 'video' : 'edit')}
              className="px-2.5 py-1.5 text-xs rounded-lg bg-[#0D0D11] border border-white/25 text-white"
            >
              <option value="edit">Montage Edit</option>
              <option value="video">Full Video</option>
            </select>
            <button
              type="button"
              onClick={handleAddVideo}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-white/40 bg-[#0D0D11] text-white hover:border-[var(--kur-accent)] hover:text-[var(--kur-accent)] cursor-pointer shrink-0"
            >
              Add Video/Edit
            </button>
          </div>
          {formVideos.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {formVideos.map((vid) => (
                <div
                  key={vid.url}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-white/20 bg-[#0D0D11] text-xs"
                >
                  <span className="truncate text-neutral-200">
                    [{vid.mediaType === 'edit' ? 'Edit' : 'Video'}] {vid.title}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setFormVideos((prev) => prev.filter((v) => v.url !== vid.url))
                    }
                    aria-label="Remove video"
                    className="text-neutral-400 hover:text-red-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          <button
            type="submit"
            disabled={submitBusy || !firebaseUser}
            className="px-5 py-2.5 text-xs font-semibold rounded-xl border border-white bg-[var(--kur-accent)] text-black hover:brightness-110 disabled:opacity-50 cursor-pointer"
          >
            {!firebaseUser
              ? 'Sign In with Google to Submit'
              : submitBusy
                ? 'Submitting...'
                : editingSubmission
                  ? 'Save & Resubmit for Approval'
                  : isAdmin
                    ? 'Publish Clan Now'
                    : 'Submit Clan for Admin Approval'}
          </button>
        </div>
      </form>
    </div>
  );
}
