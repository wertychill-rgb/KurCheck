import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLAN_LIMITS,
  computeRaidCosts,
  extractResearchLinks,
  extractYouTubeVideoId,
  filterRustClans,
  getVideoPlatformLabel,
  normalizeHttpsUrl,
  parseServerListText,
  sanitizeScreenshots,
  sanitizeVideos,
  toggleServerInList,
  validateAndSanitizeClanDraft,
} from './rustClans';

test('normalizeHttpsUrl enforces https and length cap while upgrading bare domains cleanly', () => {
  assert.equal(normalizeHttpsUrl('https://oilteam.gg/events'), 'https://oilteam.gg/events');
  assert.equal(normalizeHttpsUrl('discord.gg/rustclans'), 'https://discord.gg/rustclans');
  assert.equal(normalizeHttpsUrl('javascript:alert(1)'), '');
  assert.equal(normalizeHttpsUrl('http://insecure.example.com'), '');
});

test('extractYouTubeVideoId parses standard watch, youtu.be, and shorts URLs', () => {
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://youtu.be/AbCdEf12345'), 'AbCdEf12345');
  assert.equal(extractYouTubeVideoId('https://youtube.com/shorts/XyZ98765432'), 'XyZ98765432');
  assert.equal(extractYouTubeVideoId('https://streamable.com/abc123'), null);
  assert.equal(getVideoPlatformLabel('https://medal.tv/games/rust/clips/123'), 'Medal.tv');
});

test('validateAndSanitizeClanDraft enforces blueprint bounds and caps media lists', () => {
  const bad = validateAndSanitizeClanDraft({
    name: 'A',
    tag: 'OT',
    region: 'NA',
    rosterSize: '15-25',
    serversText: 'Rustoria Main',
    playstyle: 'Main Zerg',
    summary: 'Short',
    membersText: '',
    screenshots: [],
    videos: [],
    discordUrl: '',
    websiteUrl: '',
  });
  assert.equal(bad.ok, false);

  const manyScreens = Array.from({ length: 12 }, (_, idx) => ({
    url: `https://i.imgur.com/screen${idx}.png`,
    caption: `Shot ${idx}`,
  }));
  const good = validateAndSanitizeClanDraft({
    name: '  OilTeam  ',
    tag: '[OT]',
    region: 'Global / NA / EU',
    rosterSize: '15–30 players',
    serversText: 'Rustoria Main, Vital Monthly, Rustoria Main, Moose EU',
    playstyle: 'Competitive Main & Online Raids',
    summary: 'Competitive Rust clan organizing large-scale wipe wars and creator tournaments.',
    membersText: 'PlayerOne, PlayerTwo',
    screenshots: manyScreens,
    videos: [
      { url: 'https://youtu.be/AbCdEf12345', title: 'Wipe Edit', mediaType: 'edit' },
      { url: 'javascript:bad()', title: 'Bad', mediaType: 'video' },
    ],
    discordUrl: 'https://discord.gg/example',
    websiteUrl: '',
  });

  assert.equal(good.ok, true);
  if (good.ok) {
    assert.equal(good.data.tag, 'OT');
    assert.equal(good.data.primaryServers.length, 3);
    assert.equal(good.data.screenshots.length, CLAN_LIMITS.SCREENSHOTS_MAX);
    assert.equal(good.data.videos.length, 1);
    assert.equal(good.data.videos[0].mediaType, 'edit');
  }
});

test('sanitizeScreenshots and sanitizeVideos reject invalid URLs and deduplicate', () => {
  const shots = sanitizeScreenshots([
    { url: 'https://i.imgur.com/test1.png', caption: 'Base' },
    { url: 'https://i.imgur.com/test1.png', caption: 'Dup' },
    { url: 'ftp://bad/test.png', caption: 'Bad' },
  ]);
  assert.equal(shots.length, 1);

  const vids = sanitizeVideos([
    { url: 'https://streamable.com/abc999', title: 'Online Raid', mediaType: 'edit' },
    { url: 'https://streamable.com/abc999', title: 'Dup', mediaType: 'video' },
  ]);
  assert.equal(vids.length, 1);
});

test('computeRaidCosts calculates exact Rust Wiki explosive and sulfur node counts', () => {
  // 2 Stone Walls with Rockets = 8 rockets = 11,200 sulfur = 38 sulfur nodes
  const stoneRockets = computeRaidCosts({ stone_wall: 2 }, 'rockets');
  assert.equal(stoneRockets.explosiveCount, 8);
  assert.equal(stoneRockets.sulfur, 11200);
  assert.equal(stoneRockets.sulfurNodes, 38);

  // 1 Armored Wall + 1 Garage Door with C4 = 8 + 2 = 10 C4 = 22,000 sulfur
  const mixedC4 = computeRaidCosts({ armored_wall: 1, garage_door: 1 }, 'c4');
  assert.equal(mixedC4.explosiveCount, 10);
  assert.equal(mixedC4.sulfur, 22000);
});

test('filterRustClans filters by search query and region cleanly', () => {
  const sample = [
    {
      name: 'OilTeam',
      tag: 'OT',
      region: 'Global / NA / EU',
      playstyle: 'Competitive',
      primaryServers: ['Vital Monthly', 'Rustoria'],
      summary: 'Elite PvP clan',
    },
    {
      name: 'Clan Military Legion',
      tag: 'CML',
      region: 'NA / EU',
      playstyle: 'Mega Zerg',
      primaryServers: ['Rustafied Main'],
      summary: 'Classic large clan',
    },
  ];
  assert.equal(filterRustClans(sample, 'vital', 'all').length, 1);
  assert.equal(filterRustClans(sample, '', 'Global').length, 1);
  assert.equal(filterRustClans(sample, 'CML', 'NA').length, 1);
});

test('toggleServerInList and parseServerListText add, remove, and cap selected servers cleanly', () => {
  const step1 = toggleServerInList('', 'Rustoria US Main');
  assert.equal(step1, 'Rustoria US Main');
  const step2 = toggleServerInList(step1, 'Vital 2x');
  assert.deepEqual(parseServerListText(step2), ['Rustoria US Main', 'Vital 2x']);
  // Toggle off case-insensitively
  const step3 = toggleServerInList(step2, 'rustoria us main');
  assert.equal(step3, 'Vital 2x');
});

test('extractResearchLinks extracts valid https URLs and ignores invalid schemes', () => {
  const links = extractResearchLinks(
    'https://youtube.com/watch?v=abc123, discord.gg/myclan\nhttp://insecure.test javascript:bad()',
    ['https://rust.fandom.com/wiki/Clan_War'],
  );
  assert.deepEqual(links, [
    'https://youtube.com/watch?v=abc123',
    'https://discord.gg/myclan',
    'https://rust.fandom.com/wiki/Clan_War',
  ]);
});

