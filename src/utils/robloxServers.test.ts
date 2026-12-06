import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRobloxGameUrl,
  buildRobloxLaunchUrl,
  computeApprovalPct,
  computeServerInstancesStats,
  filterAndSortRobloxExperiences,
  filterAndSortRobloxServerInstances,
  formatCompactRobloxCount,
  mergeUniqueRobloxExperiences,
  parseExploreGamesToSummaries,
  toProxiedRbxImageUrl,
  toShardHeatPoints,
} from './robloxServers.ts';

test('Roblox URL, approval, compact count, and image proxy helpers format cleanly', () => {
  assert.equal(computeApprovalPct(90, 10), 90);
  assert.equal(computeApprovalPct(0, 0), undefined);
  assert.equal(formatCompactRobloxCount(65_733_055_656), '65.7B');
  assert.equal(formatCompactRobloxCount(288_729), '288.7K');
  assert.equal(
    buildRobloxGameUrl(2753915549, 'Blox Fruits!'),
    'https://www.roblox.com/games/2753915549/Blox-Fruits',
  );
  assert.equal(
    buildRobloxLaunchUrl(2753915549, 'abc-123'),
    'roblox://experiences/start?placeId=2753915549&gameInstanceId=abc-123',
  );
  assert.ok(
    toProxiedRbxImageUrl('https://tr.rbxcdn.com/180DAY-demo/512/512/Image/Png/noFilter')?.startsWith(
      '/api/image-proxy?url=',
    ),
  );
});

test('parseExploreGamesToSummaries, mergeUniqueRobloxExperiences, and filterAndSortRobloxExperiences work accurately', () => {
  const trending = parseExploreGamesToSummaries(
    [
      {
        universeId: 994732206,
        rootPlaceId: 2753915549,
        name: 'Blox Fruits',
        playerCount: 280000,
        totalUpVotes: 12000000,
        totalDownVotes: 1000000,
        genreL1: 'RPG',
        ageRecommendationDisplayName: 'Maturity: Mild',
      },
      {
        universeId: 1002,
        rootPlaceId: 2002,
        name: 'Dress To Impress',
        playerCount: 150000,
        totalUpVotes: 5000000,
        totalDownVotes: 500000,
        genreL1: 'Simulation',
      },
    ],
    'top-trending',
  );

  assert.equal(trending.length, 2);
  assert.equal(trending[0].category, 'Trending');
  assert.equal(trending[0].ageRating, 'Mild');
  assert.equal(trending[0].approvalPct, 92);

  const topPlaying = parseExploreGamesToSummaries(
    [
      {
        universeId: 994732206,
        rootPlaceId: 2753915549,
        name: 'Blox Fruits',
        playerCount: 295000,
        totalUpVotes: 12000000,
        totalDownVotes: 1000000,
      },
    ],
    'top-playing-now',
  );

  const merged = mergeUniqueRobloxExperiences(trending, topPlaying);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].category, 'Top Playing');
  assert.equal(merged[0].playing, 295000);

  const filtered = filterAndSortRobloxExperiences(merged, 'trending', 'dress');
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].name, 'Dress To Impress');
});

test('Roblox live public server shard stats, heatmap points, and shard filtering/sorting work accurately', () => {
  const shards = [
    { id: 'shard-a-111', playing: 12, maxPlayers: 12, fps: 59.8, ping: 120, joinUrl: 'roblox://1' },
    { id: 'shard-b-222', playing: 7, maxPlayers: 12, fps: 55.2, ping: 48, joinUrl: 'roblox://2' },
    { id: 'shard-c-333', playing: 10, maxPlayers: 12, fps: 60.0, ping: 85, joinUrl: 'roblox://3' },
  ];

  const stats = computeServerInstancesStats(shards);
  assert.equal(stats.sampleCount, 3);
  assert.equal(stats.openShards, 2);
  assert.equal(stats.avgPingMs, 84);
  assert.equal(stats.avgFps, 58.3);

  const heat = toShardHeatPoints(shards, 10);
  assert.equal(heat.length, 3);
  assert.equal(heat[1].players, 7);

  const byPing = filterAndSortRobloxServerInstances(shards, '', 'ping');
  assert.equal(byPing[0].id, 'shard-b-222');

  const openOnly = filterAndSortRobloxServerInstances(shards, 'open', 'open-slots');
  assert.equal(openOnly.length, 2);
  assert.equal(openOnly[0].id, 'shard-b-222');
});
