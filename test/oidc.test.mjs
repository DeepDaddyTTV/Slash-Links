import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test from 'node:test';
import { link, origin, start } from './helpers.mjs';

// A small OpenID Connect provider. `claims` and `tamper` change what it answers.
async function provider(t) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const state = { claims: {}, tamper: {}, key: privateKey, codes: new Map(), auth: [] };
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const server = http.createServer(async (request, response) => {
    const issuer = `http://127.0.0.1:${server.address().port}`;
    const reply = value => { response.writeHead(200, { 'content-type': 'application/json' }); response.end(JSON.stringify(value)); };
    if (request.url === '/.well-known/openid-configuration') {
      return reply({ issuer, authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token`, jwks_uri: `${issuer}/jwks`, response_types_supported: ['code'], subject_types_supported: ['public'], id_token_signing_alg_values_supported: ['RS256'] });
    }
    if (request.url === '/jwks') return reply({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k', alg: 'RS256', use: 'sig' }] });
    let body = '';
    for await (const chunk of request) body += chunk;
    const form = new URLSearchParams(body);
    const { nonce, challenge } = state.codes.get(form.get('code')) ?? {};
    state.auth.push(request.headers.authorization);
    if (crypto.createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url') !== challenge) { response.writeHead(400, { 'content-type': 'application/json' }); return response.end('{"error":"invalid_grant"}'); }
    const now = Math.floor(Date.now() / 1000);
    const payload = `${encode({ alg: 'RS256', kid: 'k' })}.${encode({ iss: issuer, aud: 'slash', sub: 'u1', iat: now, exp: now + 60, nonce, ...state.claims, ...state.tamper })}`;
    return reply({ access_token: 'a', token_type: 'Bearer', id_token: `${payload}.${crypto.sign('sha256', Buffer.from(payload), state.key).toString('base64url')}` });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  return Object.assign(state, { issuer: `http://127.0.0.1:${server.address().port}` });
}

async function prepare(t, env = {}) {
  const idp = await provider(t);
  const app = await start(t, { env: { AUTH_METHOD: 'oidc', OIDC_ALLOW_HTTP: 'true', OIDC_ISSUER: idp.issuer, OIDC_CLIENT_ID: 'slash', OIDC_CLIENT_SECRET: 's:ecret', OIDC_NAME: 'Home ID', ...env }, setup: false });
  const signIn = async (claims, { cookie, next = '/' } = {}) => {
    idp.claims = claims;
    const begun = await app.get(`/auth/start?next=${encodeURIComponent(next)}`, { cookie: '' });
    const asked = new URL(begun.headers.location);
    const code = crypto.randomUUID();
    idp.codes.set(code, { nonce: asked.searchParams.get('nonce'), challenge: asked.searchParams.get('code_challenge') });
    const callback = `/auth/callback?code=${code}&state=${asked.searchParams.get('state')}`;
    return { asked, callback, result: await app.get(callback, { cookie: cookie ?? begun.cookies[0] }), begun };
  };
  return { idp, app, signIn };
}

test('signs in, continues, and separates admins from others', async t => {
  const { app, idp, signIn } = await prepare(t, { OIDC_ADMIN_GROUP: 'admins', OIDC_ALLOWED_GROUPS: 'family' });
  assert.match((await app.get('/login', { cookie: '' })).text, /Continue with Home ID/);
  assert.equal((await app.get('/setup', { cookie: '' })).headers.location, '/');

  const { asked, result, callback, begun } = await signIn({ preferred_username: 'kim', groups: ['family'] }, { next: '/open/photos' });
  assert.equal(asked.searchParams.get('redirect_uri'), `${origin}/auth/callback`);
  assert.equal(asked.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(result.headers.location, '/open/photos');
  assert.match(idp.auth[0], /^Basic /);
  const [cookie] = result.cookies;
  assert.equal((await app.send('POST', '/api/links', { cookie, body: link('photos') })).status, 201);
  assert.equal((await app.send('PUT', '/api/settings', { cookie, body: { appName: 'x' } })).status, 403);
  assert.equal((await app.get('/settings/login', { cookie })).headers.location, '/');
  assert.equal((await app.get(callback, { cookie: begun.cookies[0] })).status, 400);

  const admin = await signIn({ preferred_username: 'sam', groups: ['admins'] });
  assert.equal((await app.send('PUT', '/api/settings', { cookie: admin.result.cookies[0], body: { appName: 'x' } })).status, 200);
});

test('refuses people who are not allowed', async t => {
  const { signIn } = await prepare(t, { OIDC_ADMIN_GROUP: 'admins', OIDC_ALLOWED_GROUPS: 'family', OIDC_ALLOWED_EMAILS: 'Kim@example.net' });
  assert.equal((await signIn({ groups: ['guests'] })).result.status, 403);
  assert.equal((await signIn({})).result.status, 403);
  assert.equal((await signIn({ email: 'kim@example.net' })).result.status, 403);
  assert.equal((await signIn({ email: 'kim@example.net', email_verified: true })).result.status, 302);
});

test('refuses forged answers', async t => {
  const { idp, signIn } = await prepare(t, { OIDC_ADMIN_GROUP: 'admins' });
  assert.equal((await signIn({}, { cookie: 'slash_links_oauth=other' })).result.status, 400);
  for (const tamper of [{ nonce: 'other' }, { aud: 'other' }, { iss: 'https://evil.example' }, { exp: 1 }]) {
    idp.tamper = tamper;
    const { result } = await signIn({});
    assert.equal(result.status, 502, JSON.stringify(tamper));
    assert.equal(result.cookies.length, 0);
  }
  idp.tamper = {};
  idp.key = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  assert.equal((await signIn({})).result.status, 502, 'signed with another key');
});

test('stricter rules sign OAuth users out', async t => {
  const { app, signIn } = await prepare(t, { OIDC_ADMIN_GROUP: 'admins' });
  const [cookie] = (await signIn({ groups: ['admins'] })).result.cookies;
  assert.equal((await app.send('PUT', '/api/settings', { cookie, body: { oidcAllowedGroups: 'family' } })).status, 200);
  assert.equal((await app.send('GET', '/api/links', { cookie })).status, 401);
});

test('an unreachable provider gives a clear message', async t => {
  const { app } = await prepare(t, { OIDC_ADMIN_GROUP: 'admins', OIDC_ISSUER: 'http://127.0.0.1:1' });
  const result = await app.get('/auth/start');
  assert.equal(result.status, 502);
  assert.match(result.text, /could not be reached/);
});
