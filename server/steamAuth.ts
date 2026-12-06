import crypto from 'node:crypto';
import type { SteamAuthUser } from '../src/types/account.ts';

const STEAM_OPENID_ENDPOINT = 'https://steamcommunity.com/openid/login';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

let fallbackSecret: string | null = null;

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) return configured;
  if (!fallbackSecret) {
    fallbackSecret = crypto.randomBytes(32).toString('hex');
  }
  return fallbackSecret;
}

export function extractSteamIdFromClaimedId(claimedId?: string | null): string | null {
  if (!claimedId || typeof claimedId !== 'string') return null;
  const match = claimedId
    .trim()
    .match(/^https?:\/\/steamcommunity\.com\/openid\/id\/(7656119\d{10})\/?$/i);
  return match ? match[1] : null;
}

export function isValidAppOrigin(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed === 'MY_APP_URL') return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    const isAllowed =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.run.app') ||
      host.endsWith('.aistudio.google.com') ||
      parsed.protocol === 'https:';
    if (!isAllowed) return null;
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}

export function resolvePublicAppOrigin(opts: {
  envAppUrl?: string;
  requestOriginHint?: string;
  hostHeader?: string;
  forwardedProto?: string;
  forwardedHost?: string;
  port?: number;
}): string {
  const fromEnv = isValidAppOrigin(opts.envAppUrl);
  if (fromEnv) return fromEnv;

  const fromHint = isValidAppOrigin(opts.requestOriginHint);
  if (fromHint) return fromHint;

  const rawHost = (opts.forwardedHost || opts.hostHeader || '').split(',')[0].trim();
  if (rawHost && !/[\s/@\\]/.test(rawHost)) {
    const rawProto = (opts.forwardedProto || '').split(',')[0].trim().toLowerCase();
    const proto =
      rawProto === 'https' || rawProto === 'http'
        ? rawProto
        : rawHost.startsWith('localhost') || rawHost.startsWith('127.0.0.1')
          ? 'http'
          : 'https';
    const reconstructed = isValidAppOrigin(`${proto}://${rawHost}`);
    if (reconstructed) return reconstructed;
  }

  return `http://localhost:${opts.port || 3000}`;
}

export function buildSteamOpenIdUrl(appOrigin: string): {
  url: string;
  callbackUrl: string;
  realm: string;
} {
  const cleanOrigin = appOrigin.replace(/\/+$/, '');
  const callbackUrl = `${cleanOrigin}/auth/steam/callback`;
  const realm = cleanOrigin;

  const params = new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'checkid_setup',
    'openid.return_to': callbackUrl,
    'openid.realm': realm,
    'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
    'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
  });

  return {
    url: `${STEAM_OPENID_ENDPOINT}?${params.toString()}`,
    callbackUrl,
    realm,
  };
}

export function buildSteamVerificationFormBody(
  query: Record<string, unknown>,
): URLSearchParams {
  const body = new URLSearchParams();
  for (const [key, val] of Object.entries(query)) {
    if (!key.startsWith('openid.')) continue;
    const strVal = Array.isArray(val) ? String(val[0] ?? '') : typeof val === 'string' ? val : '';
    if (!strVal) continue;
    body.set(key, strVal);
  }
  body.set('openid.mode', 'check_authentication');
  return body;
}

interface SteamTokenPayload {
  steamId64: string;
  iat: number;
  exp: number;
}

export function signSteamSessionToken(
  steamId64: string,
  ttlMs = SESSION_TTL_MS,
): string {
  const now = Date.now();
  const payload: SteamTokenPayload = {
    steamId64,
    iat: now,
    exp: now + ttlMs,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifySteamSessionToken(token?: string | null): SteamTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as Partial<SteamTokenPayload>;
    if (
      !parsed.steamId64 ||
      !/^7656119\d{10}$/.test(parsed.steamId64) ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return {
      steamId64: parsed.steamId64,
      iat: typeof parsed.iat === 'number' ? parsed.iat : 0,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(authHeader?: string | null): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+([^\s]+)$/i);
  return match ? match[1].trim() : null;
}

export async function verifySteamOpenIdCallback(
  query: Record<string, unknown>,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: true; steamId64: string } | { ok: false; error: string }> {
  const mode = typeof query['openid.mode'] === 'string' ? query['openid.mode'] : '';
  if (mode === 'cancel') {
    return { ok: false, error: 'Steam sign-in was cancelled.' };
  }
  if (mode !== 'id_res') {
    return { ok: false, error: 'Invalid Steam OpenID response mode.' };
  }

  const claimedId =
    typeof query['openid.claimed_id'] === 'string' ? query['openid.claimed_id'] : '';
  const identity =
    typeof query['openid.identity'] === 'string' ? query['openid.identity'] : '';
  const steamId64 = extractSteamIdFromClaimedId(claimedId);
  const identitySteamId = extractSteamIdFromClaimedId(identity);

  if (!steamId64 || (identitySteamId && identitySteamId !== steamId64)) {
    return { ok: false, error: 'Steam OpenID claimed identity is invalid.' };
  }

  const verifyBody = buildSteamVerificationFormBody(query);
  try {
    const res = await fetchFn(STEAM_OPENID_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'text/plain',
      },
      body: verifyBody.toString(),
      signal: AbortSignal.timeout(7500),
    });
    if (!res.ok) {
      return { ok: false, error: `Steam OpenID verification returned HTTP ${res.status}.` };
    }
    const text = await res.text();
    if (!/is_valid\s*:\s*true/i.test(text)) {
      return { ok: false, error: 'Steam OpenID signature verification failed.' };
    }
    return { ok: true, steamId64 };
  } catch {
    return { ok: false, error: 'Failed to contact Steam OpenID verification service.' };
  }
}

export async function fetchBasicSteamUser(steamId64: string): Promise<SteamAuthUser> {
  let displayName = `Steam ${steamId64}`;
  let avatarUrl = '';
  const profileUrl = `https://steamcommunity.com/profiles/${steamId64}`;

  try {
    const id32 = (BigInt(steamId64) - 76561197960265728n).toString();
    const [xmlRes, mpRes, dbRes] = await Promise.all([
      fetch(`${profileUrl}/?xml=1`, { signal: AbortSignal.timeout(4500) })
        .then((r) => (r.ok ? r.text() : ''))
        .catch(() => ''),
      fetch(`https://steamcommunity.com/miniprofile/${id32}/json`, {
        signal: AbortSignal.timeout(3500),
      })
        .then((r) => (r.ok ? (r.json() as Promise<{ persona_name?: string; avatar_url?: string }>) : null))
        .catch(() => null),
      fetch(`https://playerdb.co/api/player/steam/${steamId64}`, {
        signal: AbortSignal.timeout(3500),
      })
        .then((r) =>
          r.ok
            ? (r.json() as Promise<{
                data?: { player?: { username?: string; avatar?: string; meta?: { personaname?: string; avatarfull?: string } } };
              }>)
            : null,
        )
        .catch(() => null),
    ]);

    const xmlNameMatch = xmlRes.match(/<steamID>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/steamID>/i);
    const xmlAvatarMatch = xmlRes.match(/<avatarFull>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/avatarFull>/i);

    const candidateName =
      xmlNameMatch?.[1]?.trim() ||
      mpRes?.persona_name?.trim() ||
      dbRes?.data?.player?.meta?.personaname?.trim() ||
      dbRes?.data?.player?.username?.trim();
    if (candidateName) displayName = candidateName;

    const candidateAvatar =
      xmlAvatarMatch?.[1]?.trim() ||
      mpRes?.avatar_url?.trim() ||
      dbRes?.data?.player?.meta?.avatarfull?.trim() ||
      dbRes?.data?.player?.avatar?.trim();
    if (candidateAvatar && /^https:\/\//i.test(candidateAvatar)) {
      avatarUrl = candidateAvatar;
    }
  } catch {
    // Fallback to clean SteamID64 label
  }

  return {
    steamId64,
    displayName,
    avatarUrl,
    profileUrl,
    signedInAt: new Date().toISOString(),
  };
}

export function renderSteamCallbackHtml(
  payload:
    | { ok: true; token: string; user: SteamAuthUser }
    | { ok: false; error: string },
): string {
  const safeJson = JSON.stringify(
    payload.ok
      ? { type: 'STEAM_AUTH_SUCCESS', token: payload.token, user: payload.user }
      : { type: 'STEAM_AUTH_ERROR', error: payload.error },
  ).replace(/</g, '\\u003c');

  const statusHeading = payload.ok
    ? 'Steam Account Verified'
    : 'Steam Sign-In Could Not Complete';
  const statusDetail = payload.ok
    ? 'Returning your verified Steam session to KurCheck...'
    : 'You can close this window and retry from KurCheck.';

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>KurCheck · Steam Authentication</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #070709;
        color: #f5f5f5;
        font-family: system-ui, -apple-system, sans-serif;
      }
      .card {
        max-width: 380px;
        padding: 24px;
        border: 1px solid rgba(255,255,255,0.28);
        border-radius: 12px;
        background: #0d0d11;
        text-align: center;
      }
      h1 { font-size: 16px; margin: 0 0 8px; }
      p { font-size: 13px; color: #a3a3a3; margin: 0 0 16px; }
      a { color: #ff6b00; font-size: 13px; text-decoration: none; font-weight: 600; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${statusHeading}</h1>
      <p>${statusDetail}</p>
      <a href="/">Return to KurCheck</a>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, '*');
          window.close();
        }
      })();
    </script>
  </body>
</html>`;
}
