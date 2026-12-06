import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyCs2ServerModeAndCategory,
  filterAndSortCs2Servers,
  mergeUniqueCs2Servers,
  parseCs2VarqServerDetailHtml,
  parseCs2VarqServerListHtml,
} from './cs2Servers.ts';

test('classifyCs2ServerModeAndCategory detects competitive, modded, surf, dm, retakes, and community modes', () => {
  assert.deepEqual(
    classifyCs2ServerModeAndCategory('[EU] CYBERSHOKE Retakes #4 | 128 Tick', 'de_mirage'),
    {
      category: 'Competitive',
      modeLabel: 'Retakes',
      tickRate: '128 Tick',
      hasPrime: false,
      hasSkinsPlugin: false,
    },
  );

  const surf = classifyCs2ServerModeAndCategory('SurfHeaven Beginner Tier 1-2 [!ws]', 'surf_utopia_njv');
  assert.equal(surf.category, 'Modded');
  assert.equal(surf.modeLabel, 'Surf');
  assert.equal(surf.hasSkinsPlugin, true);

  const pub = classifyCs2ServerModeAndCategory('HEYE Gaming Pro Public | Prime Only', 'de_dust2');
  assert.equal(pub.category, 'Community');
  assert.equal(pub.modeLabel, 'Classic Public');
  assert.equal(pub.hasPrime, true);
});

test('parseCs2VarqServerListHtml extracts CS2 servers, filters out legacy CS:GO rows, and builds connect commands', () => {
  const html = `
    <li class="srvLs-i" data-serverId="516088" data-gameId="2">
      <a class="srvLs-iCov" href="/en/servers/counter-strike-go/62.122.213.50:27067" data-deferImage="https://static2.varq.net/map/csgo/12/344/de_mirage_509cf9.jpg"></a>
      <a class="srvLs-iMap">de_mirage</a>
      <a class="srvLs-iVer" href="/en/servers/counter-strike-2/version:csgo">CS GO</a>
      <span class="srvLs-iName"><a href="/en/servers/counter-strike-go/62.122.213.50:27067">Legacy CSGO Mirage</a></span>
      <span class="srvLs-iPlCur">27</span><span class="srvLs-iPlMax">32</span>
      <span class="srvLs-iAdrTbCTxt">62.122.213.50:27067</span>
    </li>
    <li class="srvLs-i" data-serverId="610001" data-gameId="2">
      <a class="srvLs-iCov" href="/en/servers/counter-strike-2/185.193.165.9:27015" data-deferImage="https://static2.varq.net/map/csgo/12/344/de_mirage_4e789d.jpg"></a>
      <span class="srvLs-iMapOne">24/7</span>
      <a class="srvLs-iMap">de_mirage</a>
      <a class="srvLs-iVer" href="/en/servers/counter-strike-2/version:cs2">CS2</a>
      <span class="srvLs-iName"><a href="/en/servers/counter-strike-2/185.193.165.9:27015">CYBERSHOKE #1 Retakes | !ws</a></span>
      <span class="srvLs-iPlCur">18</span><span class="srvLs-iPlBot">+ 1 bot</span><span class="srvLs-iPlMax">20</span>
      <a class="srvLs-iGeo" title="View CS2/CSGO Germany servers"> DE </a>
      <span class="srvLs-iAdrTbCTxt">185.193.165.9:27015</span>
    </li>
    <li class="srvLs-i" data-serverId="610002" data-gameId="2">
      <a class="srvLs-iMap">de_inferno</a>
      <a class="srvLs-iVer" href="/en/servers/counter-strike-2/version:cs2">CS2</a>
      <span class="srvLs-iName"><a href="/en/servers/counter-strike-2/194.147.90.10:27015">EU Public Classic</a></span>
      <span class="srvLs-iPlCur">24</span><span class="srvLs-iPlMax">32</span>
      <span class="srvLs-iAdrTbCTxt">194.147.90.10:27015</span>
    </li>
  `;

  const parsed = parseCs2VarqServerListHtml(html);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].id, 'varq-cs2-610001');
  assert.equal(parsed[0].category, 'Competitive');
  assert.equal(parsed[0].modeLabel, 'Retakes');
  assert.equal(parsed[0].players, 18);
  assert.equal(parsed[0].maxPlayers, 20);
  assert.equal(parsed[0].bots, 1);
  assert.equal(parsed[0].is247, true);
  assert.equal(parsed[0].hasSkinsPlugin, true);
  assert.equal(parsed[0].connectCommand, 'connect 185.193.165.9:27015');
  assert.equal(parsed[0].steamConnectUrl, 'steam://run/730//+connect%20185.193.165.9:27015');
  assert.ok(parsed[0].mapImageUrl?.includes('/api/image-proxy?url='));
  assert.equal(parsed[0].countryCode, 'DE');
  assert.equal(parsed[0].regionLabel, 'Germany');

  const compFiltered = filterAndSortCs2Servers(parsed, 'competitive', 'mirage');
  assert.equal(compFiltered.length, 1);
  assert.equal(compFiltered[0].id, 'varq-cs2-610001');

  const merged = mergeUniqueCs2Servers(parsed, [
    { ...parsed[1], players: 29 },
  ]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].players, 29);
});

test('parseCs2VarqServerDetailHtml extracts ranks without &#039; bug, hourly heat data, bio, and links', () => {
  const detailHtml = `
    <span class="sPg-ttlNm">CYBERSHOKE #1 Retakes | !ws</span>
    <span class="sPg-adrText">185.193.165.9:27015</span>
    <div class="sPg-st sPg-st-1">Online</div>
    <div class="srvPage-sectI"><h3>Players amount</h3><div class="sPg-vrVal"><b>18</b> / 20</div></div>
    <div class="srvPage-sectI"><h3>Current map</h3><span class="candypxText-txt">de_mirage</span></div>
    <div class="srvPage-sectI"><h3>Version</h3><span class="candypxText-txt">CS2</span></div>
    <div class="srvPage-sectI"><h3>Game rank</h3>Don&#039;t miss stats <span class="sPg-vrRnk"> #<b>42</b> </span></div>
    <div class="srvPage-sectI"><h3>Rank by version</h3><span class="sPg-vrRnk"> #<b>15</b> </span></div>
    <div class="srvPage-sectI"><h3>Rank by country</h3><span class="sPg-vrRnk"> #<b>7</b> </span></div>
    <div class="sPg-aaChI" data-utime="1763683200" data-count="12"></div>
    <div class="sPg-aaChI" data-utime="1763686800" data-count="20"></div>
    <h4 class="sPg-mnInfITtl">Discord</h4>
    <a class="sPg-mnInfILk" href="/en/external?u=https%3A%2F%2Fdiscord.gg%2Fcs2demo">https://discord.gg/cs2demo</a>
    <div class="sPg-mnInfITxtMorContent">128 Tick CS2 Retakes<br />Use !ws for skins</div>
  `;

  const detail = parseCs2VarqServerDetailHtml(detailHtml);
  assert.equal(detail.server.online, true);
  assert.equal(detail.server.players, 18);
  assert.equal(detail.server.maxPlayers, 20);
  assert.equal(detail.server.mapName, 'de_mirage');
  assert.equal(detail.versionLabel, 'CS2');
  assert.equal(detail.globalRank, '#42');
  assert.equal(detail.versionRank, '#15');
  assert.equal(detail.countryRank, '#7');
  assert.equal(detail.server.peak24h, 20);
  assert.equal(detail.server.hourlyPop24h?.length, 2);
  assert.ok(detail.bio.includes('128 Tick CS2 Retakes'));
  assert.equal(detail.links[0].url, 'https://discord.gg/cs2demo');
});
