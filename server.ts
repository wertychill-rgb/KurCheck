import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import path from 'node:path';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { performLiveLookup } from './server/lookupService.ts';
import {
  fetchCs2ServerDetail,
  fetchCs2ServerList,
  fetchCs2ServerPlayers,
} from './server/cs2ServerService.ts';
import {
  fetchCs2TournamentDetail,
  fetchCs2TournamentList,
} from './server/cs2TournamentService.ts';
import {
  fetchRobloxServerDetail,
  fetchRobloxServerInstances,
  fetchRobloxServerList,
} from './server/robloxServerService.ts';
import {
  fetchRustServerDetail,
  fetchRustServerList,
  fetchRustServerPlayers,
} from './server/rustServerService.ts';
import { fetchRustClansWiki } from './server/rustClanService.ts';
import {
  runClanAiPolish,
  runClanAiResearch,
  type ClanAiAssistRequest,
} from './server/rustClanAiService.ts';
import {
  buildSteamOpenIdUrl,
  extractBearerToken,
  fetchBasicSteamUser,
  renderSteamCallbackHtml,
  resolvePublicAppOrigin,
  signSteamSessionToken,
  verifySteamOpenIdCallback,
  verifySteamSessionToken,
} from './server/steamAuth.ts';
import type { Platform } from './src/types/account.ts';
import type { Cs2PlayerSort, Cs2ServerCategory } from './src/types/cs2.ts';
import type { Cs2TournamentFilter } from './src/types/cs2Tournaments.ts';
import type { RobloxCategory } from './src/types/roblox.ts';
import type { RustPlayerSort, RustServerCategory } from './src/types/rust.ts';
import { extractNumericErrorCode } from './src/utils/errorCodes.ts';

const PORT = Number(process.env.PORT) || 3000;

function sendNumberCodedError(
  res: express.Response,
  errOrCode: unknown,
  fallbackStatus = 500,
) {
  const code = extractNumericErrorCode(errOrCode, fallbackStatus);
  return res.status(code).json({ error: `Error ${code}`, code });
}

class LookupTimeoutError extends Error {
  constructor(message = 'Lookup timed out while querying upstream platform sources. Please retry.') {
    super(message);
    this.name = 'LookupTimeoutError';
  }
}

async function withDeadline<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new LookupTimeoutError()), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, service: 'KurCheck' });
  });

  app.get('/api/auth/steam/url', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const originHint = typeof req.query.origin === 'string' ? req.query.origin : undefined;
    const appOrigin = resolvePublicAppOrigin({
      envAppUrl: process.env.APP_URL,
      requestOriginHint: originHint,
      hostHeader: req.headers.host,
      forwardedHost: typeof req.headers['x-forwarded-host'] === 'string' ? req.headers['x-forwarded-host'] : undefined,
      forwardedProto: typeof req.headers['x-forwarded-proto'] === 'string' ? req.headers['x-forwarded-proto'] : undefined,
      port: PORT,
    });
    const payload = buildSteamOpenIdUrl(appOrigin);
    return res.json(payload);
  });

  app.get(['/auth/steam/callback', '/auth/steam/callback/'], async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const verification = await verifySteamOpenIdCallback(req.query as Record<string, unknown>);
    if (!verification.ok) {
      return res
        .status(400)
        .type('html')
        .send(renderSteamCallbackHtml({ ok: false, error: verification.error }));
    }

    const token = signSteamSessionToken(verification.steamId64);
    const user = await fetchBasicSteamUser(verification.steamId64);
    return res
      .status(200)
      .type('html')
      .send(renderSteamCallbackHtml({ ok: true, token, user }));
  });

  app.get('/api/auth/steam/me', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = extractBearerToken(req.headers.authorization);
    const verified = verifySteamSessionToken(token);
    if (!verified) {
      return sendNumberCodedError(res, 401, 401);
    }
    const user = await fetchBasicSteamUser(verified.steamId64);
    return res.json({ user, steamId64: verified.steamId64 });
  });

  const ALLOWED_IMAGE_HOST_SUFFIXES = [
    'telesco.pe',
    'telesco.me',
    'telegram.org',
    'discordapp.com',
    'discordapp.net',
    'fbcdn.net',
    'fbsbx.com',
    'facebook.com',
    'cdninstagram.com',
    'dumpor.io',
    'greatfon.io',
    'iqsaved.com',
    'storynavigation.com',
    'steamstatic.com',
    'akamaihd.net',
    'rbxcdn.com',
    'just-wiped.net',
    'varq.net',
    'bo3.gg',
    'blast.tv',
    'jtvnw.net',
    'kick.com',
    'ggpht.com',
    'googleusercontent.com',
  ];

  app.get('/api/image-proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    if (!rawUrl) return res.status(400).send('Missing url');
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return res.status(400).send('Invalid url');
    }
    if (parsed.protocol !== 'https:') {
      return res.status(403).send('HTTPS required');
    }
    const host = parsed.hostname.toLowerCase();
    const allowed = ALLOWED_IMAGE_HOST_SUFFIXES.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`),
    );
    if (!allowed) {
      return res.status(403).send('Host not allowlisted');
    }

    try {
      const upstream = await fetch(parsed.toString(), {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(7000),
      });
      if (!upstream.ok) {
        return res.status(upstream.status).send('Upstream image error');
      }
      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      if (!contentType.startsWith('image/')) {
        return res.status(415).send('Unsupported content type');
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      return res.send(buf);
    } catch {
      return res.status(502).send('Failed to fetch image');
    }
  });

  app.get('/api/lookup', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const query = typeof req.query.query === 'string' ? req.query.query : '';
    const platformParam = typeof req.query.platform === 'string' ? req.query.platform : 'auto';
    const refresh = req.query.refresh === '1';
    const bearer = extractBearerToken(req.headers.authorization);
    const verifiedSteam = verifySteamSessionToken(bearer);
    const platform: Platform | 'auto' =
      platformParam === 'steam' ||
      platformParam === 'roblox' ||
      platformParam === 'telegram' ||
      platformParam === 'discord' ||
      platformParam === 'instagram' ||
      platformParam === 'facebook'
        ? platformParam
        : 'auto';

    if (!query.trim()) {
      return sendNumberCodedError(res, 400, 400);
    }

    try {
      const dossier = await withDeadline(
        performLiveLookup(query, platform, {
          bypassCache: refresh,
          authenticatedSelfSteamId: verifiedSteam?.steamId64,
        }),
        16_500,
      );
      return res.json({ dossier });
    } catch (err) {
      if (err instanceof LookupTimeoutError) {
        return sendNumberCodedError(res, 504, 504);
      }
      return sendNumberCodedError(res, err, 404);
    }
  });

  app.get('/api/rust/servers', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawCat = typeof req.query.category === 'string' ? req.query.category : 'all';
    const category: RustServerCategory =
      rawCat === 'official' || rawCat === 'community' || rawCat === 'modded' ? rawCat : 'all';
    const query = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : '';
    const pageRaw = typeof req.query.page === 'string' ? Number.parseInt(req.query.page, 10) : 1;
    const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.min(pageRaw, 25) : 1;
    const refresh = req.query.refresh === '1';

    try {
      const payload = await withDeadline(
        fetchRustServerList({ category, query, page, refresh }),
        16_500,
      );
      return res.json(payload);
    } catch (err) {
      if (err instanceof LookupTimeoutError) {
        return sendNumberCodedError(res, 504, 504);
      }
      return sendNumberCodedError(res, err, 502);
    }
  });

  app.get('/api/rust/servers/:id/players', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const id = req.params.id;
    if (!/^(?:\d+|varq-\d+)$/.test(id)) {
      return sendNumberCodedError(res, 400, 400);
    }
    const ip = typeof req.query.ip === 'string' ? req.query.ip.slice(0, 64) : undefined;
    const portRaw = typeof req.query.port === 'string' ? Number.parseInt(req.query.port, 10) : undefined;
    const port = portRaw && Number.isFinite(portRaw) ? portRaw : undefined;
    const name = typeof req.query.name === 'string' ? req.query.name.slice(0, 120) : undefined;
    const playerQuery = typeof req.query.q === 'string' ? req.query.q.slice(0, 60) : '';
    const rawSort = typeof req.query.sort === 'string' ? req.query.sort : 'visit';
    const playerSort: RustPlayerSort =
      rawSort === 'duration' || rawSort === 'score' || rawSort === 'name' ? rawSort : 'visit';
    const pageRaw = typeof req.query.page === 'string' ? Number.parseInt(req.query.page, 10) : 1;
    const playerPage = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.min(pageRaw, 100) : 1;
    const refresh = req.query.refresh === '1';

    try {
      const payload = await withDeadline(
        fetchRustServerPlayers({ id, ip, port, name, playerQuery, playerSort, playerPage, refresh }),
        15_000,
      );
      return res.json(payload);
    } catch (err) {
      if (err instanceof LookupTimeoutError) {
        return sendNumberCodedError(res, 504, 504);
      }
      return sendNumberCodedError(res, err, 502);
    }
  });

  app.get('/api/rust/servers/:id', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const id = req.params.id;
    if (!/^(?:\d+|varq-\d+)$/.test(id)) {
      return sendNumberCodedError(res, 400, 400);
    }
    const ip = typeof req.query.ip === 'string' ? req.query.ip.slice(0, 64) : undefined;
    const portRaw = typeof req.query.port === 'string' ? Number.parseInt(req.query.port, 10) : undefined;
    const port = portRaw && Number.isFinite(portRaw) ? portRaw : undefined;
    const name = typeof req.query.name === 'string' ? req.query.name.slice(0, 120) : undefined;
    const rawCat = typeof req.query.category === 'string' ? req.query.category : '';
    const category =
      rawCat === 'Official' || rawCat === 'Community' || rawCat === 'Modded' ? rawCat : undefined;
    const playerQuery = typeof req.query.playerQuery === 'string' ? req.query.playerQuery.slice(0, 60) : '';
    const rawSort = typeof req.query.playerSort === 'string' ? req.query.playerSort : 'visit';
    const playerSort: RustPlayerSort =
      rawSort === 'duration' || rawSort === 'score' || rawSort === 'name' ? rawSort : 'visit';
    const pageRaw = typeof req.query.playerPage === 'string' ? Number.parseInt(req.query.playerPage, 10) : 1;
    const playerPage = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.min(pageRaw, 100) : 1;
    const refresh = req.query.refresh === '1';

    try {
      const detail = await withDeadline(
        fetchRustServerDetail({ id, ip, port, name, category, playerQuery, playerSort, playerPage, refresh }),
        16_500,
      );
      return res.json({ detail });
    } catch (err) {
      if (err instanceof LookupTimeoutError) {
        return sendNumberCodedError(res, 504, 504);
      }
      return sendNumberCodedError(res, err, 404);
    }
  });

  app.get('/api/rust/clans/wiki', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const refresh = req.query.refresh === '1';
    try {
      const data = await withDeadline(fetchRustClansWiki(refresh), 10_000);
      return res.json(data);
    } catch (err) {
      if (err instanceof LookupTimeoutError) {
        return sendNumberCodedError(res, 504, 504);
      }
      return sendNumberCodedError(res, err, 502);
    }
  });

  app.post('/api/rust/clans/ai-assist', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!process.env.GEMINI_API_KEY) {
      return sendNumberCodedError(res, 503, 503);
    }

    const body = req.body as ClanAiAssistRequest | undefined;
    if (!body || (body.mode !== 'polish' && body.mode !== 'research')) {
      return sendNumberCodedError(res, 400, 400);
    }

    try {
      if (body.mode === 'polish') {
        if (!body.draft || typeof body.draft !== 'object') {
          return sendNumberCodedError(res, 400, 400);
        }
        const result = await withDeadline(runClanAiPolish(body), 40_000);
        return res.json({ result });
      }

      const hasInput =
        Boolean(body.nameHint?.trim()) ||
        Boolean(body.tagHint?.trim()) ||
        (Array.isArray(body.links) && body.links.length > 0) ||
        (Array.isArray(body.screenshotHints) && body.screenshotHints.length > 0) ||
        (Array.isArray(body.uploadedPhotos) && body.uploadedPhotos.length > 0);
      if (!hasInput) {
        return sendNumberCodedError(res, 400, 400);
      }

      const result = await withDeadline(runClanAiResearch(body), 50_000);
      return res.json({ result });
    } catch (err) {
      if (err instanceof LookupTimeoutError) {
        return sendNumberCodedError(res, 504, 504);
      }
      return sendNumberCodedError(res, err, 500);
    }
  });

  app.get('/api/cs2/servers', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawCat = typeof req.query.category === 'string' ? req.query.category : 'all';
    const category: Cs2ServerCategory =
      rawCat === 'competitive' || rawCat === 'community' || rawCat === 'modded' ? rawCat : 'all';
    const query = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : '';
    const pageRaw = typeof req.query.page === 'string' ? Number.parseInt(req.query.page, 10) : 1;
    const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.min(pageRaw, 25) : 1;
    const refresh = req.query.refresh === '1';

    try {
      const payload = await withDeadline(
        fetchCs2ServerList({ category, query, page, refresh }),
        16_500,
      );
      return res.json(payload);
    } catch (err) {
      if (err instanceof LookupTimeoutError) {
        return sendNumberCodedError(res, 504, 504);
      }
      return sendNumberCodedError(res, err, 502);
    }
  });

  app.get('/api/cs2/servers/:id/players', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const id = req.params.id;
    if (!/^varq-cs2-\d+$/.test(id)) {
      return sendNumberCodedError(res, 400, 400);
    }
    const ip = typeof req.query.ip === 'string' ? req.query.ip.slice(0, 64) : undefined;
    const portRaw = typeof req.query.port === 'string' ? Number.parseInt(req.query.port, 10) : undefined;
    const port = portRaw && Number.isFinite(portRaw) ? portRaw : undefined;
    const name = typeof req.query.name === 'string' ? req.query.name.slice(0, 120) : undefined;
    const playerQuery = typeof req.query.q === 'string' ? req.query.q.slice(0, 60) : '';
    const rawSort = typeof req.query.sort === 'string' ? req.query.sort : 'visit';
    const playerSort: Cs2PlayerSort =
      rawSort === 'duration' || rawSort === 'score' || rawSort === 'name' ? rawSort : 'visit';
    const pageRaw = typeof req.query.page === 'string' ? Number.parseInt(req.query.page, 10) : 1;
    const playerPage = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.min(pageRaw, 100) : 1;
    const refresh = req.query.refresh === '1';

    try {
      const payload = await withDeadline(
        fetchCs2ServerPlayers({ id, ip, port, name, playerQuery, playerSort, playerPage, refresh }),
        15_000,
      );
      return res.json(payload);
    } catch (err) {
      if (err instanceof LookupTimeoutError) {
        return sendNumberCodedError(res, 504, 504);
      }
      return sendNumberCodedError(res, err, 502);
    }
  });

  app.get('/api/cs2/servers/:id', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const id = req.params.id;
    if (!/^varq-cs2-\d+$/.test(id)) {
      return sendNumberCodedError(res, 400, 400);
    }
    const ip = typeof req.query.ip === 'string' ? req.query.ip.slice(0, 64) : undefined;
    const portRaw = typeof req.query.port === 'string' ? Number.parseInt(req.query.port, 10) : undefined;
    const port = portRaw && Number.isFinite(portRaw) ? portRaw : undefined;
    const name = typeof req.query.name === 'string' ? req.query.name.slice(0, 120) : undefined;
    const rawCat = typeof req.query.category === 'string' ? req.query.category : '';
    const category =
      rawCat === 'Competitive' || rawCat === 'Community' || rawCat === 'Modded' ? rawCat : undefined;
    const playerQuery = typeof req.query.playerQuery === 'string' ? req.query.playerQuery.slice(0, 60) : '';
    const rawSort = typeof req.query.playerSort === 'string' ? req.query.playerSort : 'visit';
    const playerSort: Cs2PlayerSort =
      rawSort === 'duration' || rawSort === 'score' || rawSort === 'name' ? rawSort : 'visit';
    const pageRaw = typeof req.query.playerPage === 'string' ? Number.parseInt(req.query.playerPage, 10) : 1;
    const playerPage = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.min(pageRaw, 100) : 1;
    const refresh = req.query.refresh === '1';

    try {
      const detail = await withDeadline(
        fetchCs2ServerDetail({ id, ip, port, name, category, playerQuery, playerSort, playerPage, refresh }),
        16_500,
      );
      return res.json({ detail });
    } catch (err) {
      if (err instanceof LookupTimeoutError) {
        return sendNumberCodedError(res, 504, 504);
      }
      return sendNumberCodedError(res, err, 404);
    }
  });

  app.get('/api/cs2/tournaments', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawFilter = typeof req.query.filter === 'string' ? req.query.filter : 'all';
    const filter: Cs2TournamentFilter =
      rawFilter === 'majors' ||
      rawFilter === 'live' ||
      rawFilter === 'upcoming' ||
      rawFilter === 'finished'
        ? rawFilter
        : 'all';
    const query = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : '';
    const pageRaw = typeof req.query.page === 'string' ? Number.parseInt(req.query.page, 10) : 1;
    const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.min(pageRaw, 20) : 1;
    const refresh = req.query.refresh === '1';

    try {
      const payload = await withDeadline(
        fetchCs2TournamentList({ filter, query, page, refresh }),
        16_500,
      );
      return res.json(payload);
    } catch (err) {
      if (err instanceof LookupTimeoutError) {
        return sendNumberCodedError(res, 504, 504);
      }
      return sendNumberCodedError(res, err, 502);
    }
  });

  app.get('/api/cs2/tournaments/:slugOrId', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const slugOrId = req.params.slugOrId;
    if (!/^[a-z0-9-]+$/i.test(slugOrId)) {
      return sendNumberCodedError(res, 400, 400);
    }
    const refresh = req.query.refresh === '1';

    try {
      const detail = await withDeadline(
        fetchCs2TournamentDetail({ slugOrId, refresh }),
        16_500,
      );
      return res.json({ detail });
    } catch (err) {
      if (err instanceof LookupTimeoutError) {
        return sendNumberCodedError(res, 504, 504);
      }
      return sendNumberCodedError(res, err, 404);
    }
  });

  app.get('/api/roblox/servers', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawCat = typeof req.query.category === 'string' ? req.query.category : 'all';
    const category: RobloxCategory =
      rawCat === 'top-playing' || rawCat === 'trending' || rawCat === 'rising' ? rawCat : 'all';
    const query = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : '';
    const pageRaw = typeof req.query.page === 'string' ? Number.parseInt(req.query.page, 10) : 1;
    const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.min(pageRaw, 20) : 1;
    const refresh = req.query.refresh === '1';

    try {
      const payload = await withDeadline(
        fetchRobloxServerList({ category, query, page, refresh }),
        16_500,
      );
      return res.json(payload);
    } catch (err) {
      if (err instanceof LookupTimeoutError) {
        return sendNumberCodedError(res, 504, 504);
      }
      return sendNumberCodedError(res, err, 502);
    }
  });

  app.get('/api/roblox/servers/:placeId/instances', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const placeIdRaw = req.params.placeId;
    if (!/^\d+$/.test(placeIdRaw)) {
      return sendNumberCodedError(res, 400, 400);
    }
    const placeId = Number.parseInt(placeIdRaw, 10);
    const cursor = typeof req.query.cursor === 'string' ? req.query.cursor.slice(0, 200) : undefined;
    const refresh = req.query.refresh === '1';

    try {
      const payload = await withDeadline(
        fetchRobloxServerInstances({ placeId, cursor, refresh }),
        15_000,
      );
      return res.json(payload);
    } catch (err) {
      if (err instanceof LookupTimeoutError) {
        return sendNumberCodedError(res, 504, 504);
      }
      return sendNumberCodedError(res, err, 502);
    }
  });

  app.get('/api/roblox/servers/:id', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const idRaw = req.params.id;
    if (!/^\d+$/.test(idRaw)) {
      return sendNumberCodedError(res, 400, 400);
    }
    const universeId = Number.parseInt(idRaw, 10);
    const placeIdRaw =
      typeof req.query.placeId === 'string' ? Number.parseInt(req.query.placeId, 10) : undefined;
    const placeId = placeIdRaw && Number.isFinite(placeIdRaw) ? placeIdRaw : undefined;
    const refresh = req.query.refresh === '1';

    try {
      const detail = await withDeadline(
        fetchRobloxServerDetail({ universeId, placeId, refresh }),
        16_500,
      );
      return res.json({ detail });
    } catch (err) {
      if (err instanceof LookupTimeoutError) {
        return sendNumberCodedError(res, 504, 504);
      }
      return sendNumberCodedError(res, err, 404);
    }
  });

  app.post('/api/ai/analyze', async (req, res) => {
    const { dossierSummary, messages, prompt } = req.body as {
      dossierSummary?: string;
      messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
      prompt?: string;
    };

    if (!prompt || !prompt.trim()) {
      return sendNumberCodedError(res, 400, 400);
    }

    if (!process.env.GEMINI_API_KEY) {
      return sendNumberCodedError(res, 503, 503);
    }

    try {
      const systemInstruction = [
        'You are KurCheck AI Analyst ("Trust Only Them"), a precise account forensics and OSINT specialist for Steam, Roblox, Telegram, Discord, Instagram, and Facebook profiles.',
        'Base every claim strictly on the provided account dossier JSON. Never invent bans, items, hours, Fragment sales, posts, country of origin, contacts, or group memberships that are not in the dossier.',
        'If a field (like hours, inventory, country of origin, or Discord account age when searched by username alone) is marked private, Unverified, or ID Required, explicitly note that telemetry is restricted rather than guessing.',
        'Be concise, structured with clear bullet points, and highlight concrete cheater/alt indicators, verification/rarity signals, origin/contacts/posts, gifts/collectibles, and group/network observations.',
        dossierSummary ? `\nActive Account Dossier:\n${dossierSummary}` : '',
      ].join('\n');

      const historyText = (messages ?? [])
        .slice(-6)
        .map((m) => `${m.role === 'user' ? 'User' : 'Analyst'}: ${m.content}`)
        .join('\n\n');

      const fullPrompt = historyText ? `${historyText}\n\nUser: ${prompt}` : prompt;

      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: fullPrompt,
        config: {
          systemInstruction,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      });

      const reply = response.text?.trim() || 'Unable to generate analysis for this profile.';
      return res.json({ reply });
    } catch (err) {
      return sendNumberCodedError(res, err, 500);
    }
  });

  app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    return sendNumberCodedError(res, err, 500);
  });

  const httpServer = createHttpServer(app);
  const distDir = path.resolve(process.cwd(), 'dist');
  const isProdMode =
    process.env.NODE_ENV === 'production' ||
    (process.env.npm_lifecycle_event === 'start' && fs.existsSync(path.join(distDir, 'index.html')));

  if (isProdMode) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`KurCheck server listening on http://0.0.0.0:${PORT}`);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection in KurCheck server:', reason);
});

startServer().catch((err) => {
  console.error('Failed to start KurCheck server:', err);
  process.exit(1);
});
