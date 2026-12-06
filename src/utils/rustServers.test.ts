import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyVarqServerCategory,
  compute24hPopulationStats,
  detectStreamerModeRoster,
  extractVarqHeadAndParams,
  extractVarqServerCandidates,
  filterAndSortRustServers,
  mapJustWipedTypeToCategory,
  mergeDetailWithFreshVarq,
  mergeUniqueRustServers,
  normalizeWipeDayLabel,
  parseJustWipedServerDetailHtml,
  parseJustWipedServerListHtml,
  parseJustWipedSparkline24h,
  parseVarqHourlySeries,
  parseVarqPlayerListHtml,
  parseVarqServerDetailHtml,
  parseVarqServerListHtml,
} from './rustServers.ts';

test('mapJustWipedTypeToCategory and normalizeWipeDayLabel normalize categories and wipe days', () => {
  assert.equal(mapJustWipedTypeToCategory('Official'), 'Official');
  assert.equal(mapJustWipedTypeToCategory('Vanilla'), 'Community');
  assert.equal(mapJustWipedTypeToCategory('Community'), 'Community');
  assert.equal(mapJustWipedTypeToCategory('Modded'), 'Modded');
  assert.equal(normalizeWipeDayLabel('Friday (UTC)'), 'Friday');
  assert.equal(normalizeWipeDayLabel('Wednesday, Thursday, and Saturday'), 'Wed, Thu, Sat');
  assert.equal(normalizeWipeDayLabel('No schedule found'), undefined);
});

test('parseJustWipedServerListHtml extracts official, community, and modded servers with pop & wipe info', () => {
  const sampleHtml = `
    <article class='server-tile cut'>
      <div class='server-tile__band'>
        <a class="server-tile__community" href="/rust-server-communities/atlas">Atlas · 9 servers</a>
        <span class='server-tile__geo'><img class="flag" src="https://cdn.just-wiped.net/assets/flags_s/GB-abc.png" />GB</span>
      </div>
      <div class='server-tile__head'>
        <a class="server-tile__name" title="Atlas - EU 2X Medium | Vanilla+" href="/rust_servers/2822284">Atlas - EU 2X Medium | Vanilla+</a>
        <span class='server-tile__sub'>Britain (UK) · Linux · since Feb 2025</span>
      </div>
      <dl class='server-tile__specs'>
        <div><dt>Type</dt><dd title='Modded'>Modded</dd></div>
        <div><dt>Rate</dt><dd title='2x'>2x</dd></div>
        <div><dt>Group</dt><dd title='Max 4'>Max 4</dd></div>
        <div><dt>Map</dt><dd title='Custom map'>Custom map</dd></div>
        <div><dt>Score</dt><dd title='98 %'>98 %</dd></div>
      </dl>
      <div class='server-tile__players'>
        <div class='server-tile__players-head'><span class='server-tile__label server-tile__label--live'></span><b class='server-tile__count'>412<small>/350</small></b></div>
        <div class='server-tile__axis'><span>−24 h</span><span>peak 510</span><span>now</span></div>
      </div>
      <div class='server-tile__cycle'>
        <div class='server-tile__cycle-row'>
          <span aria-label='Wipes on Thursday (UTC)' class='week-strip' data-local-week='["2026-11-26T17:00:00Z"]'></span>
          <span class='server-tile__cycle-text'>Weekly·<span data-local-recurring='["2026-11-26T17:00:00Z"]'>Thu <span>· 17:00 UTC</span></span></span>
        </div>
        <span class='server-tile__next'>Next<b>in 5 d</b>· estimated</span>
      </div>
      <div class='server-tile__foot'>
        <div class='server-tile__copy'><code>195.60.166.217:28015</code></div>
        <span class='server-tile__fps'>FPS35</span>
      </div>
    </article>
    <article class='server-tile cut'>
      <div class='server-tile__head'>
        <a class="server-tile__name" title="Enjoy Solo/Duo" href="/rust_servers/999111">Enjoy Solo/Duo</a>
        <span class='server-tile__sub'>Germany · Linux</span>
      </div>
      <dl class='server-tile__specs'>
        <div><dt>Type</dt><dd title='Vanilla'>Vanilla</dd></div>
        <div><dt>Rate</dt><dd title=''><span class="na">–</span></dd></div>
        <div><dt>Group</dt><dd title='Max 2'>Max 2</dd></div>
        <div><dt>Map</dt><dd title='Procedural Map'>Procedural Map</dd></div>
        <div><dt>Score</dt><dd title='91 %'>91 %</dd></div>
      </dl>
      <div class='server-tile__players'>
        <div class='server-tile__players-head'><span class='server-tile__label server-tile__label--live'></span><b class='server-tile__count'>188<small>/200</small></b></div>
        <div class='server-tile__axis'><span>−24 h</span><span>peak 200</span><span>now</span></div>
      </div>
      <div class='server-tile__foot'>
        <div class='server-tile__copy'><code>176.9.112.88:28026</code></div>
      </div>
    </article>
  `;

  const parsed = parseJustWipedServerListHtml(sampleHtml);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].id, '2822284');
  assert.equal(parsed[0].category, 'Modded');
  assert.equal(parsed[0].players, 412);
  assert.equal(parsed[0].maxPlayers, 350);
  assert.equal(parsed[0].peak24h, 510);
  assert.equal(parsed[0].rate, '2x');
  assert.equal(parsed[0].groupLimit, 'Max 4');
  assert.equal(parsed[0].wipeDay, 'Thursday');
  assert.equal(parsed[0].wipeCycle, 'Weekly');
  assert.equal(parsed[0].connectCommand, 'client.connect 195.60.166.217:28015');
  assert.equal(parsed[0].fps, 35);

  assert.equal(parsed[1].category, 'Community');
  assert.equal(parsed[1].groupLimit, 'Max 2');
  assert.equal(parsed[1].address, '176.9.112.88:28026');

  const commOnly = filterAndSortRustServers(parsed, 'community', 'enjoy');
  assert.equal(commOnly.length, 1);
  assert.equal(commOnly[0].id, '999111');
});

test('parseJustWipedServerDetailHtml extracts bio, wipe details, map image, links, and wipe history', () => {
  const detailHtml = `
    <title>Rustafied.com - EU Friday :: Just Wiped</title>
    <div class='sh-dock' data-live='2245414' data-online='true'>
      <div class='sh-fig sh-fig--key'>
        <span data-live-field='wiped-value'>6h</span>
        <time data-live-field="wiped-at" datetime="2026-11-20T17:00:08Z">Fri 17:00 UTC</time>
      </div>
      <div class='sh-fig sh-fig--up'>
        <b data-live-field='next-value'>~6d</b>
        <span data-live-field='next-window'>Fri 16:00–18:00 UTC</span><span class="trust"></span>
      </div>
      <div class='sh-fig sh-fig--cycle'><b>weekly</b></div>
      <div class='sh-fig sh-fig--players'>
        <span data-live-field='players'>750</span><small data-live-field='max'>/300</small>
      </div>
      <div class='sh-fig sh-fig--queue'><b data-live-field='queue'>42</b></div>
      <span class='sh-ip'>195.60.166.150:28015</span>
    </div>
    <main class='server-page'>
      <section class='server-about'>
        <div id='about-body'><p>Weekly map wipe @ Fridays 17:00 London Time<br>- Discord: https://discord.gg/rustafied</p></div>
        <button>Read more</button>
      </section>
      <section id='contact'>
        <a class="contact-way" href="https://discord.gg/rustafied">
          <span class='contact-way__t'>Join the Discord</span>
          <span class='contact-way__host'>discord.gg</span>
        </a>
      </section>
      <tbody data-live-field='history-rows'>
        <tr class='is-next wipe-history-entry upcoming-wipe'><td>Next</td></tr>
        <tr><td>Nov 20 · running</td><td><time datetime="2026-11-20T17:00:08Z">20 Nov</time></td><td>Full Wipe</td><td>6h</td></tr>
      </tbody>
      <aside class='split__side'>
        <section id='h-map'>
          <img src="https://cdn.just-wiped.net/maps/rasters/320752/map.webp" />
          <span class='map-card__name'>Custom Map</span>
          <span class='map-card__meta'>4,500 · since 20 Nov</span>
        </section>
        <section id='h-rating'>
          <li class='bars__row'><span class='bars__l'><b>Total</b></span><span class='bars__v'>100 %</span></li>
          <li class='bars__row'><span class='bars__l'>Server Runtime</span><span class='bars__v'>99 %</span></li>
        </section>
        <section><table class='kv server-facts'><tbody><tr><th>Type</th><td>Official</td></tr></tbody></table></section>
        <section id='h-details'>
          <table><tbody>
            <tr><td>Global 63</td><td>Region 36</td><td>Country 26</td></tr>
            <tr><th>First seen</th><td>over 3 years ago</td></tr>
            <tr><th>Last seen</th><td>5 minutes ago</td></tr>
          </tbody></table>
        </section>
      </aside>
    </main>
  `;

  const detail = parseJustWipedServerDetailHtml(detailHtml);
  assert.equal(detail.server.id, '2245414');
  assert.equal(detail.server.category, 'Official');
  assert.equal(detail.server.players, 750);
  assert.equal(detail.server.maxPlayers, 300);
  assert.equal(detail.server.queue, 42);
  assert.equal(detail.server.wipeDay, 'Friday');
  assert.ok(detail.bio.includes('Weekly map wipe @ Fridays'));
  assert.equal(detail.links.length, 1);
  assert.equal(detail.links[0].url, 'https://discord.gg/rustafied');
  assert.equal(detail.mapSize, '4,500');
  assert.equal(detail.globalRank, '#63');
  assert.equal(detail.wipeHistory.length, 1);
  assert.equal(detail.wipeHistory[0].isRunning, true);
  assert.equal(detail.scoreBreakdown[0].pct, 99);
});

test('extractVarqHeadAndParams and parseVarqPlayerListHtml parse player roster and server search candidates', () => {
  const pageHtml = `
    <script>window.VarqHead = {"filesVer":12,"apiVer":1,"aut":"token123","monitorApiUrl":"https:\\/\\/monitor2.varq.net\\/en\\/api"};</script>
    <div data-params='{&quot;serverId&quot;:398754,&quot;page&quot;:1,&quot;token&quot;:&quot;abc999&quot;}'></div>
    <aside><a href="/en/servers/rust/9.9.9.9:28015">Sidebar Recommended</a></aside>
    <ul><li class="srvLs-i" data-serverId="398754"><a href="/en/servers/rust/195.60.166.150:28015">Rustafied</a></li></ul>
  `;
  const extracted = extractVarqHeadAndParams(pageHtml);
  assert.ok(extracted);
  assert.equal(extracted.head.aut, 'token123');
  assert.equal(extracted.params.serverId, 398754);
  assert.deepEqual(extractVarqServerCandidates(pageHtml), ['195.60.166.150:28015']);

  const playersHtml = `
    <div class="srvPage-sectInfo">Player data is collected starting from <b>19 May 2025</b></div>
    <span class="srvPage-topBriefIVal">5'175</span>
    <div class="srvPage-topI2">
      <div class="srvPage-topI2Pos">1.</div>
      <a class="srvPage-topI2PropValue" href="/en/player398754-wilbert">wilbert</a>
      <div class="srvPage-topIOnline">online</div>
      <div class="srvPage-topI2Prop srvPage-topI2Prop-Score"><div class="srvPage-topI2PropName">Total score</div><div class="srvPage-topI2PropValue">—</div></div>
      <div class="srvPage-topI2Prop srvPage-topI2Prop-Time"><div class="srvPage-topI2PropName">Total playing time</div><div class="srvPage-topI2PropValue"><b>501 hrs</b></div></div>
      <div class="srvPage-topI2Prop srvPage-topI2Prop-Time"><div class="srvPage-topI2PropName">Playing time for mo/wk</div><div class="srvPage-topI2PropValue"><b>27 hrs</b> / <b>6 hrs 48 min</b></div></div>
    </div>
  `;
  const parsedPlayers = parseVarqPlayerListHtml(playersHtml);
  assert.equal(parsedPlayers.totalTracked, 5175);
  assert.equal(parsedPlayers.trackedSince, '19 May 2025');
  assert.equal(parsedPlayers.players.length, 1);
  assert.equal(parsedPlayers.players[0].name, 'wilbert');
  assert.equal(parsedPlayers.players[0].online, true);
  assert.equal(parsedPlayers.players[0].totalHours, '501 hrs');
  assert.equal(parsedPlayers.players[0].recentHours, '27 hrs / 6 hrs 48 min');
});

test('mergeUniqueRustServers deduplicates by id and sorts descending by live population', () => {
  const base = parseJustWipedServerListHtml(`
    <article class='server-tile'><div class='server-tile__head'><a class="server-tile__name" title="Srv A" href="/rust_servers/1">Srv A</a></div><dl class='server-tile__specs'><div><dt>Type</dt><dd>Official</dd></div></dl><div class='server-tile__players'><b class='server-tile__count'>100<small>/300</small></b></div><div class='server-tile__copy'><code>1.1.1.1:28015</code></div></article>
    <article class='server-tile'><div class='server-tile__head'><a class="server-tile__name" title="Srv B" href="/rust_servers/2">Srv B</a></div><dl class='server-tile__specs'><div><dt>Type</dt><dd>Modded</dd></div></dl><div class='server-tile__players'><b class='server-tile__count'>250<small>/400</small></b></div><div class='server-tile__copy'><code>2.2.2.2:28015</code></div></article>
  `);
  const extra = parseJustWipedServerListHtml(`
    <article class='server-tile'><div class='server-tile__head'><a class="server-tile__name" title="Srv A Updated" href="/rust_servers/1">Srv A Updated</a></div><dl class='server-tile__specs'><div><dt>Type</dt><dd>Official</dd></div></dl><div class='server-tile__players'><b class='server-tile__count'>320<small>/300</small></b></div><div class='server-tile__copy'><code>1.1.1.1:28015</code></div></article>
    <article class='server-tile'><div class='server-tile__head'><a class="server-tile__name" title="Srv C" href="/rust_servers/3">Srv C</a></div><dl class='server-tile__specs'><div><dt>Type</dt><dd>Vanilla</dd></div></dl><div class='server-tile__players'><b class='server-tile__count'>180<small>/200</small></b></div><div class='server-tile__copy'><code>3.3.3.3:28015</code></div></article>
  `);
  const merged = mergeUniqueRustServers(base, extra);
  assert.equal(merged.length, 3);
  assert.deepEqual(
    merged.map((s) => s.id),
    ['1', '2', '3'],
  );
  assert.equal(merged[0].players, 320);
});

test('parseVarqServerListHtml and parseVarqServerDetailHtml parse Magic Rust servers cleanly', () => {
  const varqListHtml = `
    <li class="srvLs-i" data-serverId="521939" data-gameId="13">
      <a class="srvLs-iMap">Procedural Map</a>
      <span class="srvLs-iName"><a href="/en/servers/rust/80.242.59.250:10000">Magic Rust — Long | Kлaccикa x1 | Pyccкий</a></span>
      <span class="srvLs-iPlCur">183</span><span class="srvLs-iPlMax">300</span>
      <a href="/en/servers/rust/country:RU" class="srvLs-iGeo" title="View Rust Russia servers"> RU </a>
      <span class="srvLs-iAdrTbCTxt">80.242.59.250:10000</span>
    </li>
    <li class="srvLs-i" data-serverId="521999" data-gameId="13">
      <a class="srvLs-iMap">Barren</a>
      <span class="srvLs-iName"><a href="/en/servers/rust/80.242.59.227:10000">Magic Rust #30 — Modded 2x (Solo/Duo) | Baйп 18.11</a></span>
      <span class="srvLs-iPlCur">240</span><span class="srvLs-iPlMax">250</span>
      <a href="/en/servers/rust/country:RU" class="srvLs-iGeo" title="View Rust Russia servers"> RU </a>
      <span class="srvLs-iAdrTbCTxt">80.242.59.227:10000</span>
    </li>
  `;

  const parsed = parseVarqServerListHtml(varqListHtml);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].id, 'varq-521939');
  assert.equal(parsed[0].category, 'Community');
  assert.equal(parsed[0].rate, '1x');
  assert.equal(parsed[0].wipeCycle, 'Monthly');
  assert.equal(parsed[0].countryCode, 'RU');
  assert.equal(parsed[0].regionLabel, 'Russia');

  assert.equal(parsed[1].id, 'varq-521999');
  assert.equal(parsed[1].category, 'Modded');
  assert.equal(parsed[1].rate, '2x');
  assert.equal(parsed[1].groupLimit, 'Duo');
  assert.equal(parsed[1].wipeDay, 'Wiped 18.11');

  assert.equal(classifyVarqServerCategory('Facepunch Official EU 1'), 'Official');
  assert.equal(classifyVarqServerCategory('Rustoria.co - EU Main'), 'Official');
  assert.equal(classifyVarqServerCategory('Rustafied.com - EU Monday'), 'Official');
  assert.equal(classifyVarqServerCategory('Rusty Moose |EU Mondays|'), 'Official');
  assert.equal(classifyVarqServerCategory('Rustoria.co - EU 2x'), 'Modded');

  const magicMatches = filterAndSortRustServers(parsed, 'all', 'magic rust');
  assert.equal(magicMatches.length, 2);
  assert.equal(magicMatches[0].id, 'varq-521999');

  const varqDetailHtml = `
    <span class="sPg-ttlNm">Magic Rust — Long | Kлaccикa x1 | Pyccкий</span>
    <span class="sPg-adrText">80.242.59.250:10000</span>
    <div class="sPg-st sPg-st-1">Online</div>
    <div class="srvPage-sectI"><h3>Players amount</h3><div class="sPg-vrVal"><b>183</b> / 300</div></div>
    <div class="srvPage-sectI"><h3>Current map</h3><span class="candypxText-txt">Procedural Map</span></div>
    <div class="sPg-aaChI" data-count="120"></div>
    <div class="sPg-aaChI" data-count="289"></div>
    <h4 class="sPg-mnInfITtl">Discord invite</h4>
    <a class="sPg-mnInfILk" href="/en/external?u=https%3A%2F%2Fdiscord.gg%2Fmagicrust">https://discord.gg/magicrust</a>
    <div class="sPg-mnInfITxtMorContent">Вайп Карты: каждый первый четверг месяца<br />Our Store: https://magicrust.gg</div>
  `;
  const detail = parseVarqServerDetailHtml(varqDetailHtml, parsed[0]);
  assert.equal(detail.server.online, true);
  assert.equal(detail.server.players, 183);
  assert.equal(detail.server.peak24h, 289);
  assert.equal(detail.server.wipeDay, 'Thursday');
  assert.ok(detail.bio.includes('Вайп Карты'));
  assert.equal(detail.links.length, 2);
  assert.equal(detail.links[0].url, 'https://discord.gg/magicrust');
  assert.equal(detail.links[1].url, 'https://magicrust.gg');
});

test('detectStreamerModeRoster distinguishes Facepunch masked aliases from real Steam nicknames', () => {
  const masked = ['paola', 'twana', 'loria', 'lorinda', 'kristal', 'dominque', 'dallas', 'eulah'].map(
    (name, idx) => ({ rank: idx + 1, name, online: true }),
  );
  assert.equal(detectStreamerModeRoster(masked), true);

  const realNames = [
    '#bloodrustkennyriper',
    'galover',
    'MacTRaHEr',
    '100 рублей',
    'big bozo',
    'zxc_ordn1',
    'MistySmeef',
    '100h player',
  ].map((name, idx) => ({ rank: idx + 1, name, online: true }));
  assert.equal(detectStreamerModeRoster(realNames), false);
});

test('parseJustWipedSparkline24h, parseVarqHourlySeries, and compute24hPopulationStats extract 24h curves', () => {
  const sparkTile = `
    <svg viewBox="0 0 120 36">
      <path class="spark__line" d="M0 36 L40 18 L80 9 L120 0" />
    </svg>
  `;
  const jwSeries = parseJustWipedSparkline24h(sparkTile, 400, 400, 400);
  assert.ok(jwSeries);
  assert.equal(jwSeries.length, 4);
  assert.equal(jwSeries[0].players, 0);
  assert.equal(jwSeries[3].players, 400);
  assert.equal(jwSeries[3].label, 'Now');

  const varqSeriesHtml = `
    <div class="sPg-aaChI" data-utime="1763683200" data-count="110"></div>
    <div class="sPg-aaChI" data-utime="1763686800" data-count="240"></div>
    <div class="sPg-aaChI" data-count="315" data-utime="1763690400"></div>
  `;
  const varqSeries = parseVarqHourlySeries(varqSeriesHtml);
  assert.ok(varqSeries);
  assert.equal(varqSeries.length, 3);
  assert.ok(varqSeries[0].label.includes('UTC (-2h)'));
  assert.equal(varqSeries[2].label, 'Now');

  const stats = compute24hPopulationStats(varqSeries, 300, 320);
  assert.equal(stats.min, 110);
  assert.equal(stats.avg, 222);
  assert.equal(stats.peak, 320);
  assert.equal(stats.current, 315);
});

test('mergeUniqueRustServers & mergeDetailWithFreshVarq prefer fresh Varq data over stale 750-capped Just-Wiped cache', () => {
  const jwStale = parseJustWipedServerListHtml(`
    <article class='server-tile'>
      <div class='server-tile__head'><a class="server-tile__name" title="Magic Rust — #12 2x [Wipe 11.11]" href="/rust_servers/555">Magic Rust — #12 2x [Wipe 11.11]</a></div>
      <dl class='server-tile__specs'><div><dt>Type</dt><dd>Modded</dd></div></dl>
      <div class='server-tile__players'><span class='server-tile__label server-tile__label--live'></span><b class='server-tile__count'>750<small>/650</small></b></div>
      <div class='server-tile__copy'><code>185.189.255.10:28015</code></div>
    </article>
  `);
  const varqFresh = parseVarqServerListHtml(`
    <li class="srvLs-i" data-serverId="8888" data-gameId="13">
      <a class="srvLs-iMap">Procedural Map</a>
      <span class="srvLs-iName"><a href="/en/servers/rust/185.189.255.10:28015">Magic Rust — #12 2x | Вайп 18.11</a></span>
      <span class="srvLs-iPlCur">791</span><span class="srvLs-iPlMax">800</span>
      <span class="srvLs-iAdrTbCTxt">185.189.255.10:28015</span>
    </li>
  `);

  const merged = mergeUniqueRustServers(jwStale, varqFresh);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].players, 791);
  assert.equal(merged[0].maxPlayers, 800);
  assert.equal(merged[0].wipeDay, 'Wiped 18.11');

  const jwDetailHtml = `
    <div class='sh-dock' data-live='555' data-online='true'>
      <div class='sh-fig sh-fig--players'><span data-live-field='players'>750</span><small data-live-field='max'>/650</small></div>
      <span class='sh-ip'>185.189.255.10:28015</span>
    </div>
    <tbody data-live-field='history-rows'>
      <tr><td>Nov 18 · running</td><td><time datetime="2026-11-18T12:00:00Z">18 Nov</time></td><td class='col-name'>No BP Wipes Server</td><td class='col-type'>Map Only</td><td>3d</td></tr>
    </tbody>
  `;
  const jwDetail = parseJustWipedServerDetailHtml(jwDetailHtml, jwStale[0]);
  assert.equal(jwDetail.wipeHistory[0].typeLabel, 'Map Only');

  const varqDetail = parseVarqServerDetailHtml(
    `
    <span class="sPg-ttlNm">Magic Rust — #12 2x | Вайп 18.11</span>
    <span class="sPg-adrText">185.189.255.10:28015</span>
    <div class="sPg-st sPg-st-1">Online</div>
    <div class="srvPage-sectI"><h3>Players amount</h3><div class="sPg-vrVal"><b>791</b> / 800</div></div>
    <div class="sPg-aaChI" data-count="791"></div>
    `,
    varqFresh[0],
  );
  const reconciled = mergeDetailWithFreshVarq(jwDetail, varqDetail);
  assert.equal(reconciled.server.players, 791);
  assert.equal(reconciled.server.maxPlayers, 800);
  assert.equal(reconciled.server.wipeDay, 'Wiped 18.11');
  assert.equal(reconciled.lastSeen, 'Live via Varq Monitor');
});

