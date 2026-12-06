import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { OperationType, db, handleFirestoreError } from '../firebase';
import type {
  ClanScreenshotItem,
  ClanVideoItem,
  RustClanEditProposal,
  RustClanSubmission,
  RustClanWikiEntry,
} from '../types/rustClans';
import {
  CLAN_LIMITS,
  type SanitizedClanDraft,
  sanitizeFirestoreId,
  sanitizeScreenshots,
  sanitizeStringList,
  sanitizeVideos,
} from './rustClans';

export interface AdminUserRecord {
  uid: string;
  email: string;
  displayName: string;
  grantedBy: string;
  createdAtMs: number;
}

function timestampToMs(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (value && typeof value === 'object' && 'toMillis' in value && typeof (value as { toMillis: unknown }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return 0;
}

function mapSubmissionDoc(id: string, raw: Record<string, unknown>): RustClanSubmission {
  const screenshots = Array.isArray(raw.screenshots)
    ? (raw.screenshots as ClanScreenshotItem[]).map((s) => ({
        url: typeof s?.url === 'string' ? s.url : '',
        caption: typeof s?.caption === 'string' ? s.caption : '',
      }))
    : [];
  const videos = Array.isArray(raw.videos)
    ? (raw.videos as ClanVideoItem[]).map((v) => ({
        url: typeof v?.url === 'string' ? v.url : '',
        title: typeof v?.title === 'string' ? v.title : '',
        mediaType: v?.mediaType === 'edit' ? ('edit' as const) : ('video' as const),
      }))
    : [];

  return {
    id,
    name: typeof raw.name === 'string' ? raw.name : 'Unnamed Clan',
    tag: typeof raw.tag === 'string' ? raw.tag : 'CLAN',
    region: typeof raw.region === 'string' ? raw.region : 'Global',
    rosterSize: typeof raw.rosterSize === 'string' ? raw.rosterSize : '8-20',
    primaryServers: Array.isArray(raw.primaryServers)
      ? raw.primaryServers.filter((s): s is string => typeof s === 'string')
      : [],
    playstyle: typeof raw.playstyle === 'string' ? raw.playstyle : 'Clan PvP',
    summary: typeof raw.summary === 'string' ? raw.summary : '',
    notableMembers: Array.isArray(raw.notableMembers)
      ? raw.notableMembers.filter((s): s is string => typeof s === 'string')
      : [],
    screenshots,
    videos,
    discordUrl: typeof raw.discordUrl === 'string' ? raw.discordUrl : '',
    websiteUrl: typeof raw.websiteUrl === 'string' ? raw.websiteUrl : '',
    status:
      raw.status === 'approved' || raw.status === 'rejected' ? raw.status : 'pending',
    featured: raw.featured === true,
    authorUid: typeof raw.authorUid === 'string' ? raw.authorUid : '',
    authorName: typeof raw.authorName === 'string' ? raw.authorName : 'Survivor',
    reviewNote: typeof raw.reviewNote === 'string' ? raw.reviewNote : '',
    reviewedBy: typeof raw.reviewedBy === 'string' ? raw.reviewedBy : '',
    createdAtMs: timestampToMs(raw.createdAt),
    updatedAtMs: timestampToMs(raw.updatedAt),
  };
}

function mapEditDoc(id: string, raw: Record<string, unknown>): RustClanEditProposal {
  const screenshots = Array.isArray(raw.screenshots)
    ? (raw.screenshots as ClanScreenshotItem[]).map((s) => ({
        url: typeof s?.url === 'string' ? s.url : '',
        caption: typeof s?.caption === 'string' ? s.caption : '',
      }))
    : [];
  const videos = Array.isArray(raw.videos)
    ? (raw.videos as ClanVideoItem[]).map((v) => ({
        url: typeof v?.url === 'string' ? v.url : '',
        title: typeof v?.title === 'string' ? v.title : '',
        mediaType: v?.mediaType === 'edit' ? ('edit' as const) : ('video' as const),
      }))
    : [];

  return {
    id,
    targetClanId: typeof raw.targetClanId === 'string' ? raw.targetClanId : '',
    targetClanName: typeof raw.targetClanName === 'string' ? raw.targetClanName : '',
    editSummary: typeof raw.editSummary === 'string' ? raw.editSummary : '',
    proposedServers: Array.isArray(raw.proposedServers)
      ? raw.proposedServers.filter((s): s is string => typeof s === 'string')
      : [],
    screenshots,
    videos,
    status:
      raw.status === 'approved' || raw.status === 'rejected' ? raw.status : 'pending',
    authorUid: typeof raw.authorUid === 'string' ? raw.authorUid : '',
    authorName: typeof raw.authorName === 'string' ? raw.authorName : 'Survivor',
    reviewNote: typeof raw.reviewNote === 'string' ? raw.reviewNote : '',
    reviewedBy: typeof raw.reviewedBy === 'string' ? raw.reviewedBy : '',
    createdAtMs: timestampToMs(raw.createdAt),
    updatedAtMs: timestampToMs(raw.updatedAt),
  };
}

export async function loadApprovedCommunityClans(): Promise<RustClanSubmission[]> {
  try {
    const q = query(
      collection(db, 'clanSubmissions'),
      where('status', '==', 'approved'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapSubmissionDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => {
        if (a.featured !== b.featured) return a.featured ? -1 : 1;
        return b.updatedAtMs - a.updatedAtMs;
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'clanSubmissions');
  }
}

export async function loadMyClanSubmissions(uid: string): Promise<RustClanSubmission[]> {
  try {
    const q = query(
      collection(db, 'clanSubmissions'),
      where('authorUid', '==', uid),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapSubmissionDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'clanSubmissions');
  }
}

export async function loadMyClanEdits(uid: string): Promise<RustClanEditProposal[]> {
  try {
    const q = query(
      collection(db, 'clanEdits'),
      where('authorUid', '==', uid),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapEditDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'clanEdits');
  }
}

export async function loadAdminModerationQueues(): Promise<{
  submissions: RustClanSubmission[];
  edits: RustClanEditProposal[];
  admins: AdminUserRecord[];
}> {
  try {
    const [subSnap, editSnap, adminSnap] = await Promise.all([
      getDocs(query(collection(db, 'clanSubmissions'), limit(60))),
      getDocs(query(collection(db, 'clanEdits'), limit(60))),
      getDocs(query(collection(db, 'admins'), limit(30))),
    ]);

    const statusWeight = (status: string) => (status === 'pending' ? 0 : status === 'approved' ? 1 : 2);

    const submissions = subSnap.docs
      .map((d) => mapSubmissionDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => {
        const diff = statusWeight(a.status) - statusWeight(b.status);
        return diff !== 0 ? diff : b.updatedAtMs - a.updatedAtMs;
      });

    const edits = editSnap.docs
      .map((d) => mapEditDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => {
        const diff = statusWeight(a.status) - statusWeight(b.status);
        return diff !== 0 ? diff : b.updatedAtMs - a.updatedAtMs;
      });

    const admins: AdminUserRecord[] = adminSnap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        uid: d.id,
        email: typeof data.email === 'string' ? data.email : '',
        displayName: typeof data.displayName === 'string' ? data.displayName : 'Admin',
        grantedBy: typeof data.grantedBy === 'string' ? data.grantedBy : '',
        createdAtMs: timestampToMs(data.createdAt),
      };
    });

    return { submissions, edits, admins };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'clanSubmissions');
  }
}

export async function createClanSubmission(
  user: User,
  draft: SanitizedClanDraft,
  autoApproveIfAdmin: boolean,
): Promise<string> {
  const docId = sanitizeFirestoreId(draft.name || draft.tag);
  const authorName = (user.displayName || user.email?.split('@')[0] || 'Survivor')
    .trim()
    .slice(0, 80);
  const reviewer = autoApproveIfAdmin
    ? (user.email || user.uid).trim().slice(0, 128)
    : '';

  try {
    await setDoc(doc(db, 'clanSubmissions', docId), {
      name: draft.name,
      tag: draft.tag,
      region: draft.region,
      rosterSize: draft.rosterSize,
      primaryServers: draft.primaryServers,
      playstyle: draft.playstyle,
      summary: draft.summary,
      notableMembers: draft.notableMembers,
      screenshots: draft.screenshots,
      videos: draft.videos,
      discordUrl: draft.discordUrl,
      websiteUrl: draft.websiteUrl,
      status: autoApproveIfAdmin ? 'approved' : 'pending',
      featured: false,
      authorUid: user.uid,
      authorName,
      reviewNote: autoApproveIfAdmin ? 'Published directly by admin.' : '',
      reviewedBy: reviewer,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `clanSubmissions/${docId}`);
  }
}

export async function updateMyPendingClanSubmission(
  docId: string,
  draft: SanitizedClanDraft,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'clanSubmissions', docId), {
      name: draft.name,
      tag: draft.tag,
      region: draft.region,
      rosterSize: draft.rosterSize,
      primaryServers: draft.primaryServers,
      playstyle: draft.playstyle,
      summary: draft.summary,
      notableMembers: draft.notableMembers,
      screenshots: draft.screenshots,
      videos: draft.videos,
      discordUrl: draft.discordUrl,
      websiteUrl: draft.websiteUrl,
      status: 'pending',
      reviewNote: '',
      reviewedBy: '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `clanSubmissions/${docId}`);
  }
}

export async function moderateClanSubmission(
  adminUser: User,
  docId: string,
  decision: 'approved' | 'rejected',
  opts?: { reviewNote?: string; featured?: boolean },
): Promise<void> {
  const reviewedBy = (adminUser.email || adminUser.uid).trim().slice(0, 128);
  const reviewNote = (opts?.reviewNote || '').trim().slice(0, 400);

  try {
    await updateDoc(doc(db, 'clanSubmissions', docId), {
      status: decision,
      ...(typeof opts?.featured === 'boolean' ? { featured: opts.featured } : {}),
      reviewNote,
      reviewedBy,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `clanSubmissions/${docId}`);
  }
}

export async function toggleFeatureClanSubmission(
  adminUser: User,
  docId: string,
  featured: boolean,
): Promise<void> {
  const reviewedBy = (adminUser.email || adminUser.uid).trim().slice(0, 128);
  try {
    await updateDoc(doc(db, 'clanSubmissions', docId), {
      featured,
      reviewedBy,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `clanSubmissions/${docId}`);
  }
}

export async function deleteClanSubmission(docId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'clanSubmissions', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `clanSubmissions/${docId}`);
  }
}

export async function proposeClanEdit(
  user: User,
  payload: {
    targetClanId: string;
    targetClanName: string;
    editSummary: string;
    proposedServers: string[];
    screenshots: ClanScreenshotItem[];
    videos: ClanVideoItem[];
  },
): Promise<string> {
  const docId = sanitizeFirestoreId(`edit-${payload.targetClanId}`);
  const authorName = (user.displayName || user.email?.split('@')[0] || 'Survivor')
    .trim()
    .slice(0, 80);

  try {
    await setDoc(doc(db, 'clanEdits', docId), {
      targetClanId: payload.targetClanId.trim().slice(0, 128),
      targetClanName: payload.targetClanName.trim().slice(0, 64),
      editSummary: payload.editSummary.trim().slice(0, CLAN_LIMITS.EDIT_SUMMARY_MAX),
      proposedServers: sanitizeStringList(payload.proposedServers, CLAN_LIMITS.SERVERS_MAX),
      screenshots: sanitizeScreenshots(payload.screenshots),
      videos: sanitizeVideos(payload.videos),
      status: 'pending',
      authorUid: user.uid,
      authorName,
      reviewNote: '',
      reviewedBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `clanEdits/${docId}`);
  }
}

export async function moderateClanEdit(
  adminUser: User,
  edit: RustClanEditProposal,
  targetSubmission: RustClanSubmission | undefined,
  wikiClanFallback: RustClanWikiEntry | undefined,
  decision: 'approved' | 'rejected',
  reviewNote: string,
): Promise<void> {
  const reviewedBy = (adminUser.email || adminUser.uid).trim().slice(0, 128);
  const cleanNote = reviewNote.trim().slice(0, 400);

  try {
    await updateDoc(doc(db, 'clanEdits', edit.id), {
      status: decision,
      reviewNote: cleanNote,
      reviewedBy,
      updatedAt: serverTimestamp(),
    });

    if (decision === 'approved') {
      if (targetSubmission) {
        const mergedServers = sanitizeStringList(
          [...targetSubmission.primaryServers, ...edit.proposedServers],
          CLAN_LIMITS.SERVERS_MAX,
        );
        const mergedScreenshots = sanitizeScreenshots([
          ...targetSubmission.screenshots,
          ...edit.screenshots,
        ]);
        const mergedVideos = sanitizeVideos([...targetSubmission.videos, ...edit.videos]);

        await updateDoc(doc(db, 'clanSubmissions', targetSubmission.id), {
          primaryServers: mergedServers,
          screenshots: mergedScreenshots,
          videos: mergedVideos,
          reviewedBy,
          updatedAt: serverTimestamp(),
        });
      } else if (wikiClanFallback && /^[a-zA-Z0-9_-]{1,128}$/.test(wikiClanFallback.id)) {
        const targetRef = doc(db, 'clanSubmissions', wikiClanFallback.id);
        const existingSnap = await getDoc(targetRef);
        const existingData = existingSnap.exists()
          ? mapSubmissionDoc(existingSnap.id, existingSnap.data() as Record<string, unknown>)
          : null;

        const mergedServers = sanitizeStringList(
          [
            ...(existingData ? existingData.primaryServers : wikiClanFallback.primaryServers),
            ...edit.proposedServers,
          ],
          CLAN_LIMITS.SERVERS_MAX,
        );
        const mergedScreenshots = sanitizeScreenshots([
          ...(existingData ? existingData.screenshots : []),
          ...edit.screenshots,
        ]);
        const mergedVideos = sanitizeVideos([
          ...(existingData ? existingData.videos : []),
          ...edit.videos,
        ]);

        if (existingSnap.exists()) {
          await updateDoc(targetRef, {
            primaryServers: mergedServers,
            screenshots: mergedScreenshots,
            videos: mergedVideos,
            status: 'approved',
            reviewedBy,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(targetRef, {
            name: wikiClanFallback.name.slice(0, CLAN_LIMITS.NAME_MAX),
            tag: wikiClanFallback.tag.replace(/^\[+|\]+$/g, '').slice(0, CLAN_LIMITS.TAG_MAX),
            region: wikiClanFallback.region.slice(0, CLAN_LIMITS.REGION_MAX),
            rosterSize: wikiClanFallback.rosterSize.slice(0, CLAN_LIMITS.ROSTER_MAX),
            primaryServers: mergedServers,
            playstyle: wikiClanFallback.playstyle.slice(0, CLAN_LIMITS.PLAYSTYLE_MAX),
            summary: wikiClanFallback.summary.slice(0, CLAN_LIMITS.SUMMARY_MAX),
            notableMembers: sanitizeStringList(
              wikiClanFallback.notableMembers,
              CLAN_LIMITS.MEMBERS_MAX,
            ),
            screenshots: mergedScreenshots,
            videos: mergedVideos,
            discordUrl: '',
            websiteUrl: wikiClanFallback.wikiSources[0]?.url?.startsWith('https://')
              ? wikiClanFallback.wikiSources[0].url.slice(0, CLAN_LIMITS.URL_MAX)
              : '',
            status: 'approved',
            featured: true,
            authorUid: adminUser.uid,
            authorName: (adminUser.displayName || 'KurCheck Admin').slice(0, 80),
            reviewNote: `Community edit merged (${edit.id}).`,
            reviewedBy,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `clanEdits/${edit.id}`);
  }
}

export async function deleteClanEdit(editId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'clanEdits', editId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `clanEdits/${editId}`);
  }
}

export async function grantAdminAccess(
  adminUser: User,
  targetUid: string,
  email: string,
  displayName: string,
): Promise<void> {
  const cleanUid = targetUid.trim();
  if (!/^[a-zA-Z0-9_-]{4,128}$/.test(cleanUid)) {
    throw new Error('Admin UID must be 4–128 alphanumeric, dash, or underscore characters.');
  }
  const cleanEmail = email.trim().slice(0, 200);
  if (cleanEmail.length < 3 || !cleanEmail.includes('@')) {
    throw new Error('Enter a valid email address for the admin user.');
  }
  const cleanName = (displayName.trim() || cleanEmail.split('@')[0] || 'Admin').slice(0, 80);

  try {
    await setDoc(doc(db, 'admins', cleanUid), {
      email: cleanEmail,
      displayName: cleanName,
      grantedBy: adminUser.uid,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `admins/${cleanUid}`);
  }
}

export async function revokeAdminAccess(targetUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'admins', targetUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `admins/${targetUid}`);
  }
}
