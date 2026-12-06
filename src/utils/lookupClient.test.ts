import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchLookupDossier, parseApiJsonResponse } from './lookupClient.ts';
import type { AccountDossier } from '../types/account.ts';

function makeStubDossier(username = 'ohnepixel'): AccountDossier {
  return {
    id: '76561198034202275',
    platform: 'steam',
    dataSource: 'live',
    username,
    displayName: username,
    profileUrl: 'https://steamcommunity.com/id/ohnepixel',
    avatarUrl: '',
    bio: '',
    createdAt: '2011-01-01',
    accountAgeYears: 15,
    onlineStatus: 'Offline',
    levelOrBadgesCount: 1,
    badges: [],
    bans: {
      vacBanned: false,
      vacBanCount: 0,
      gameBanCount: 0,
      daysSinceLastBan: null,
      tradeBanned: false,
      communityBanned: false,
      robloxBanned: false,
    },
    totalHours: 0,
    recentHours2Wk: 0,
    games: [],
    favoritedGames: [],
    inventory: [],
    friendsCount: 0,
    friends: [],
    privacy: {
      profilePrivate: false,
      hoursPrivate: false,
      inventoryPrivate: false,
      friendsPrivate: false,
    },
    forensics: {
      score: 0,
      level: 'Clean',
      summary: 'Clean',
      signals: [],
    },
    rarity: {
      tier: 'Standard',
      estimatedTotalUsd: 0,
      estimatedRobuxRap: 0,
      rareItemCount: 0,
      ogMilestones: [],
      summary: 'Standard',
    },
    scannedAt: new Date().toISOString(),
  };
}

test('parseApiJsonResponse handles HTML gateway errors without throwing SyntaxError', () => {
  const res502 = parseApiJsonResponse('<html><body>502 Bad Gateway</body></html>', 502);
  assert.equal(res502.ok, false);
  if (!res502.ok) {
    assert.equal(res502.transient, true);
    assert.equal(res502.error, 'Error 502');
  }

  const res404Html = parseApiJsonResponse('<!DOCTYPE html><html>Not Found</html>', 404);
  assert.equal(res404Html.ok, false);
  if (!res404Html.ok) {
    assert.equal(res404Html.transient, false);
    assert.equal(res404Html.error, 'Error 404');
  }
});

test('fetchLookupDossier returns dossier cleanly on 200 JSON without retrying', async () => {
  let calls = 0;
  const stub = makeStubDossier('durov');
  const result = await fetchLookupDossier('durov', 'telegram', {
    retryDelayMs: 1,
    fetchFn: async () => {
      calls += 1;
      return new Response(JSON.stringify({ dossier: stub }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  assert.equal(calls, 1);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.dossier.username, 'durov');
  }
});

test('fetchLookupDossier does not retry deterministic 404 JSON error', async () => {
  let calls = 0;
  const result = await fetchLookupDossier('nonexistent_user_xyz', 'steam', {
    maxRetries: 1,
    retryDelayMs: 1,
    fetchFn: async () => {
      calls += 1;
      return new Response(JSON.stringify({ error: 'Steam profile not found.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  assert.equal(calls, 1);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.error, 'Error 404');
  }
});

test('fetchLookupDossier retries once on transient HTML 502 and recovers on 200 JSON', async () => {
  let calls = 0;
  const stub = makeStubDossier('wertychill');
  const result = await fetchLookupDossier('wertychill', 'roblox', {
    maxRetries: 1,
    retryDelayMs: 1,
    fetchFn: async () => {
      calls += 1;
      if (calls === 1) {
        return new Response('<html>502 Bad Gateway</html>', { status: 502 });
      }
      return new Response(JSON.stringify({ dossier: stub }), { status: 200 });
    },
  });

  assert.equal(calls, 2);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.dossier.username, 'wertychill');
  }
});

test('fetchLookupDossier retries on network drop and surfaces clear error if persistent', async () => {
  let calls = 0;
  const result = await fetchLookupDossier('ohnepixel', 'steam', {
    maxRetries: 1,
    retryDelayMs: 1,
    fetchFn: async () => {
      calls += 1;
      throw new TypeError('Failed to fetch');
    },
  });

  assert.equal(calls, 2);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.error, 'Error 503');
  }
});
