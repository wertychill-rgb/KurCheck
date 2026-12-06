import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSteamOpenIdUrl,
  buildSteamVerificationFormBody,
  extractBearerToken,
  extractSteamIdFromClaimedId,
  isValidAppOrigin,
  resolvePublicAppOrigin,
  signSteamSessionToken,
  verifySteamOpenIdCallback,
  verifySteamSessionToken,
} from './steamAuth.ts';

test('extractSteamIdFromClaimedId validates Steam OpenID claimed URLs strictly', () => {
  assert.equal(
    extractSteamIdFromClaimedId('https://steamcommunity.com/openid/id/76561198028121353'),
    '76561198028121353',
  );
  assert.equal(
    extractSteamIdFromClaimedId('https://steamcommunity.com/openid/id/76561198028121353/'),
    '76561198028121353',
  );
  assert.equal(extractSteamIdFromClaimedId('https://evil.example/id/76561198028121353'), null);
  assert.equal(extractSteamIdFromClaimedId('76561198028121353'), null);
});

test('resolvePublicAppOrigin prefers valid APP_URL or trusted request origin and skips placeholders', () => {
  assert.equal(isValidAppOrigin('MY_APP_URL'), null);
  assert.equal(isValidAppOrigin('javascript:alert(1)'), null);
  assert.equal(isValidAppOrigin('https://demo.run.app/'), 'https://demo.run.app');

  assert.equal(
    resolvePublicAppOrigin({
      envAppUrl: 'MY_APP_URL',
      requestOriginHint: 'https://kurcheck-preview.run.app',
      hostHeader: 'localhost:3000',
    }),
    'https://kurcheck-preview.run.app',
  );
  assert.equal(
    resolvePublicAppOrigin({
      hostHeader: 'localhost:3000',
    }),
    'http://localhost:3000',
  );
});

test('buildSteamOpenIdUrl and buildSteamVerificationFormBody construct valid OpenID 2.0 payloads', () => {
  const { url, callbackUrl, realm } = buildSteamOpenIdUrl('https://kurcheck.run.app/');
  assert.equal(callbackUrl, 'https://kurcheck.run.app/auth/steam/callback');
  assert.equal(realm, 'https://kurcheck.run.app');

  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://steamcommunity.com');
  assert.equal(parsed.searchParams.get('openid.mode'), 'checkid_setup');
  assert.equal(parsed.searchParams.get('openid.return_to'), callbackUrl);
  assert.equal(parsed.searchParams.get('openid.realm'), realm);

  const formBody = buildSteamVerificationFormBody({
    'openid.mode': 'id_res',
    'openid.claimed_id': 'https://steamcommunity.com/openid/id/76561198028121353',
    ignored: 'not-openid',
  });
  assert.equal(formBody.get('openid.mode'), 'check_authentication');
  assert.equal(
    formBody.get('openid.claimed_id'),
    'https://steamcommunity.com/openid/id/76561198028121353',
  );
  assert.equal(formBody.get('ignored'), null);
});

test('signSteamSessionToken and verifySteamSessionToken sign, verify, and reject tampered/expired tokens', () => {
  const token = signSteamSessionToken('76561198028121353');
  const verified = verifySteamSessionToken(token);
  assert.ok(verified);
  assert.equal(verified.steamId64, '76561198028121353');

  // Tamper payload character
  const tampered = `X${token.slice(1)}`;
  assert.equal(verifySteamSessionToken(tampered), null);

  // Expired token
  const expired = signSteamSessionToken('76561198028121353', -1000);
  assert.equal(verifySteamSessionToken(expired), null);

  assert.equal(extractBearerToken(`Bearer ${token}`), token);
  assert.equal(extractBearerToken('Basic abc123'), null);
});

test('verifySteamOpenIdCallback validates Steam check_authentication responses', async () => {
  const cancelled = await verifySteamOpenIdCallback({ 'openid.mode': 'cancel' });
  assert.equal(cancelled.ok, false);

  const verified = await verifySteamOpenIdCallback(
    {
      'openid.mode': 'id_res',
      'openid.claimed_id': 'https://steamcommunity.com/openid/id/76561198028121353',
      'openid.identity': 'https://steamcommunity.com/openid/id/76561198028121353',
      'openid.sig': 'demo',
    },
    (async () => new Response('ns:http://specs.openid.net/auth/2.0\nis_valid:true\n', { status: 200 })) as typeof fetch,
  );
  assert.deepEqual(verified, { ok: true, steamId64: '76561198028121353' });

  const rejected = await verifySteamOpenIdCallback(
    {
      'openid.mode': 'id_res',
      'openid.claimed_id': 'https://steamcommunity.com/openid/id/76561198028121353',
    },
    (async () => new Response('is_valid:false\n', { status: 200 })) as typeof fetch,
  );
  assert.equal(rejected.ok, false);
});
