import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { account, link, origin, start } from './helpers.mjs';

const signIn = (app, body = account, options = {}) => app.send('POST', '/api/login', { body, cookie: '', ...options });

test('the first visit creates the account, once', async t => {
  const app = await start(t, { setup: false });
  assert.equal((await app.get('/')).headers.location, '/setup');
  assert.equal((await app.get('/setup')).status, 200);
  assert.equal((await app.send('GET', '/api/links')).status, 401);
  assert.equal((await app.send('POST', '/api/setup', { body: { username: 'owner', password: 'short' } })).status, 400);
  const both = await Promise.all([app.send('POST', '/api/setup', { body: account }), app.send('POST', '/api/setup', { body: { ...account, username: 'other' } })]);
  assert.deepEqual(both.map(result => result.status).sort(), [201, 409]);
  assert.equal((await app.get('/setup', { cookie: '' })).headers.location, '/');
  const file = path.join(app.dataDir, 'account.json');
  assert.ok(!fs.readFileSync(file, 'utf8').includes(account.password));
  assert.equal(fs.statSync(file).mode & 0o077, 0);
});

test('signing in and out', async t => {
  const app = await start(t);
  assert.equal((await signIn(app, { ...account, password: 'wrong password' })).status, 401);
  assert.equal((await signIn(app, { ...account, username: 'nobody' })).status, 401);
  assert.equal((await signIn(app, { username: 1 })).status, 400);
  const result = await signIn(app, { ...account, username: 'OWNER' });
  assert.equal(result.status, 200);
  const [full] = result.headers['set-cookie'];
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax']) assert.ok(full.includes(flag));
  assert.ok(!full.includes('Max-Age'));
  assert.match((await signIn(app, { ...account, remember: true })).headers['set-cookie'][0], /Max-Age=2592000/);
  const [cookie] = result.cookies;
  assert.ok(!fs.readFileSync(path.join(app.dataDir, 'sessions.json'), 'utf8').includes(cookie.split('=')[1]));
  assert.equal((await app.send('GET', '/api/links', { cookie })).status, 200);
  await app.send('POST', '/api/logout', { cookie });
  assert.equal((await app.send('GET', '/api/links', { cookie })).status, 401);
});

test('sessions last through a restart and then expire', async t => {
  const app = await start(t);
  const again = await start(t, { setup: false, dataDir: app.dataDir });
  assert.equal((await again.send('GET', '/api/links', { cookie: app.state.cookie })).status, 200);
  again.auth.now = () => Date.now() + 25 * 3_600_000;
  assert.equal((await again.send('GET', '/api/links', { cookie: app.state.cookie })).status, 401);
});

test('guessing is stopped, also when done in parallel', async t => {
  const app = await start(t);
  const guesses = await Promise.all(Array.from({ length: 14 }, () => signIn(app, { ...account, password: 'wrong password' })));
  assert.equal(guesses.filter(result => result.status === 401).length, 10);
  assert.equal((await signIn(app)).status, 429);
  const now = Date.now();
  app.auth.now = () => now + 16 * 60_000;
  assert.equal((await signIn(app)).status, 200);
});

test('changing the password needs the old one and signs others out', async t => {
  const app = await start(t);
  const change = currentPassword => app.send('PUT', '/api/account', { body: { username: 'owner', password: 'a brand new password', currentPassword } });
  assert.equal((await change('nope')).status, 403);
  assert.equal((await change()).status, 403);
  const result = await change(account.password);
  assert.equal(result.status, 200);
  assert.equal((await app.send('GET', '/api/links')).status, 401);
  assert.equal((await app.send('GET', '/api/links', { cookie: result.cookies[0] })).status, 200);
  assert.equal((await signIn(app)).status, 401);
});

test('the container can set the account', async t => {
  const app = await start(t, { setup: false, env: { ADMIN_USERNAME: 'boss', ADMIN_PASSWORD: 'pw-from-container' } });
  assert.equal((await app.get('/')).headers.location, '/login?next=%2F');
  assert.equal((await app.send('POST', '/api/setup', { body: account })).status, 409);
  const { cookies } = await signIn(app, { username: 'boss', password: 'pw-from-container' });
  assert.equal((await app.send('PUT', '/api/account', { cookie: cookies[0], body: { ...account, currentPassword: 'pw-from-container' } })).status, 409);
  assert.ok(!fs.existsSync(path.join(app.dataDir, 'account.json')));
});

test('everything is closed without a sign-in, but shortcuts open', async t => {
  const app = await start(t);
  const none = { cookie: '' };
  for (const [method, url] of [['GET', '/api/links'], ['POST', '/api/links'], ['PUT', '/api/links/a'], ['DELETE', '/api/links/a'], ['GET', '/api/settings'], ['PUT', '/api/settings'],
    ['GET', '/api/export'], ['POST', '/api/import'], ['PUT', '/api/custom'], ['PUT', '/api/logo'], ['DELETE', '/api/logo'], ['PUT', '/api/account']]) {
    assert.equal((await app.send(method, url, { ...none, body: method === 'GET' ? undefined : {} })).status, 401, `${method} ${url}`);
  }
  for (const url of ['/', '/settings/general', '/settings/login']) assert.match((await app.get(url, none)).headers.location, /^\/login\?next=/);
  assert.equal((await app.open('/go')).status, 302);
});

test('the list can be public while changes stay closed', async t => {
  const app = await start(t);
  await app.send('PUT', '/api/settings', { body: { listRequiresLogin: false } });
  const page = await app.get('/', { cookie: '' });
  assert.equal(page.status, 200);
  assert.ok(!page.text.includes('id="add"') && page.text.includes('href="/login"'));
  assert.equal((await app.send('GET', '/api/links', { cookie: '' })).status, 200);
  assert.equal((await app.send('POST', '/api/links', { cookie: '', body: link('a') })).status, 401);
});

test('shortcuts can require a sign-in and continue afterwards', async t => {
  const app = await start(t, { env: { REDIRECTS_REQUIRE_LOGIN: 'true' } });
  await app.send('POST', '/api/links', { body: link('photos') });
  assert.equal((await app.open('/photos')).headers.location, `${origin}/open/photos`);
  assert.equal((await app.get('/open/photos', { cookie: '' })).headers.location, '/login?next=%2Fopen%2Fphotos');
  assert.equal((await app.get('/open/photos')).headers.location, 'https://photos.example.net/a?b=C#d');
});

test('a sign-in link cannot lead to another site', async t => {
  const app = await start(t);
  for (const next of ['//evil.example', '/\\evil.example', 'https://evil.example', '/\t/evil.example']) {
    assert.equal((await app.get(`/login?next=${encodeURIComponent(next)}`)).headers.location, '/', next);
  }
  assert.equal((await app.get('/login?next=%2Fsettings%2Flogin')).headers.location, '/settings/login');
});

test('skipping the sign-in for local devices does not trust unknown proxies', async t => {
  const env = { AUTH_REQUIRED: 'disabled_for_local' };
  const app = await start(t, { env });
  const from = (address, target = app) => target.send('GET', '/api/links', { cookie: '', headers: address ? { 'x-forwarded-for': address } : {} });
  assert.equal((await from()).status, 200);
  assert.equal((await from('192.168.1.5')).status, 401);
  assert.equal((await from('203.0.113.9')).status, 401);
  assert.equal((await app.send('GET', '/api/links', { cookie: '', headers: { 'cf-connecting-ip': '203.0.113.9' } })).status, 401);
  const behind = await start(t, { env: { ...env, TRUSTED_PROXIES: '127.0.0.1, 172.18.0.0/16' } });
  assert.equal((await from('192.168.1.5', behind)).status, 200);
  assert.equal((await from('203.0.113.9', behind)).status, 401);
  assert.equal((await from('192.168.1.5, 203.0.113.9', behind)).status, 401);
  assert.equal((await from('192.168.1.5, 172.18.0.3', behind)).status, 200);
});

test('a proxy can handle the sign-in', async t => {
  const app = await start(t, { setup: false, env: { AUTH_METHOD: 'external' } });
  assert.equal((await app.get('/')).status, 200);
  assert.equal((await app.send('POST', '/api/links', { body: link('a') })).status, 201);
  assert.equal((await app.send('POST', '/api/links', { body: link('b'), headers: { origin: 'https://evil.example' } })).status, 403);
});
