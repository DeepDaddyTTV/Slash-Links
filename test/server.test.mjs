import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { link, origin, start, temporary } from './helpers.mjs';

test('creates, opens, edits and deletes a link', async t => {
  const { send, open } = await start(t);
  assert.equal((await send('POST', '/api/links', { body: link('Go/Photos') })).status, 201);
  const opened = await open('/PHOTOS/');
  assert.equal(opened.status, 302);
  assert.equal(opened.headers.location, 'https://photos.example.net/a?b=C#d');
  assert.equal((await send('POST', '/api/links', { body: link('photos') })).status, 409);
  assert.equal((await send('PUT', '/api/links/photos', { body: link('pics') })).status, 200);
  assert.equal((await open('/photos')).status, 404);
  assert.equal((await open('/pics')).status, 302);
  assert.equal((await send('DELETE', '/api/links/pics')).status, 200);
  assert.equal((await open('/pics')).status, 404);
  assert.equal((await send('DELETE', '/api/links/pics')).status, 404);
});

test('renaming onto another link is refused', async t => {
  const { send } = await start(t);
  await send('POST', '/api/links', { body: link('a') });
  await send('POST', '/api/links', { body: link('b') });
  assert.equal((await send('PUT', '/api/links/a', { body: link('b') })).status, 409);
});

test('the dashboard shortcut always works and is protected', async t => {
  const { send, open } = await start(t);
  for (const url of ['/', '/go']) assert.equal((await open(url)).headers.location, `${origin}/`);
  assert.equal((await send('DELETE', '/api/links/go')).status, 409);
  assert.equal((await send('PUT', '/api/links/go', { body: link('x') })).status, 409);
  assert.equal((await send('POST', '/api/links', { body: link('go') })).status, 409);
});

test('addresses with non-English characters open', async t => {
  const { send, open } = await start(t);
  assert.equal((await send('POST', '/api/links', { body: link('ja', 'https://example.net/日本語?q=é') })).status, 201);
  const opened = await open('/ja');
  assert.equal(opened.status, 302);
  assert.equal(opened.headers.location, 'https://example.net/%E6%97%A5%E6%9C%AC%E8%AA%9E?q=%C3%A9');
});

test('mistyped and unsafe addresses are refused', async t => {
  const { send } = await start(t);
  for (const target of ['http:example.com/page', 'http:/example.com', 'https:\\\\example.com', 'http:///example.com', 'example.com', 'javascript:alert(1)', 'https://user:pass@example.com', 'https://example.com/\r\nx: y', '']) {
    assert.equal((await send('POST', '/api/links', { body: link('bad', target) })).status, 400, target);
  }
  for (const body of ['{', '[]', 'null', { name: 1, alias: 'a', target: 'https://a.test' }, link('no spaces')]) {
    assert.equal((await send('POST', '/api/links', { body })).status, 400, JSON.stringify(body));
  }
});

test('a shortcut cannot point to another shortcut', async t => {
  const { send } = await start(t);
  for (const target of ['http://go/loop', 'http://GO:80/loop', 'https://go./loop']) {
    assert.equal((await send('POST', '/api/links', { body: link('loop', target) })).status, 400, target);
  }
});

test('search accepts the full shortcut', async t => {
  const { send } = await start(t);
  await send('POST', '/api/links', { body: link('alpha', 'https://one.example.net/', 'First') });
  await send('POST', '/api/links', { body: link('beta', 'https://two.example.net/', 'Second') });
  for (const query of ['go/alpha', 'GO/Alpha', 'first', 'one.example']) {
    const { body } = await send('GET', `/api/links?q=${encodeURIComponent(query)}`);
    assert.deepEqual(body.links.map(item => item.alias), ['alpha'], query);
  }
});

test('damaged data fails the health check and leaks nothing', async t => {
  const { send, open, dataDir, logged } = await start(t);
  assert.equal((await send('GET', '/healthz', { host: 'localhost' })).status, 200);
  for (const damaged of ['{', '{}', '[{"name":"x"}]']) {
    fs.writeFileSync(path.join(dataDir, 'links.json'), damaged);
    assert.equal((await send('GET', '/healthz', { host: 'localhost' })).status, 503);
    for (const result of [await open('/photos'), await send('GET', '/api/links'), await send('POST', '/api/links', { body: link('a') })]) {
      assert.equal(result.status, 500);
      assert.ok(!result.text.includes(dataDir) && !result.text.includes('links.json'));
    }
    assert.equal(fs.readFileSync(path.join(dataDir, 'links.json'), 'utf8'), damaged);
  }
  fs.rmSync(path.join(dataDir, 'links.json'));
  const missing = await open('/photos');
  assert.equal(missing.status, 500);
  assert.ok(!missing.text.includes(dataDir));
  assert.ok(logged.length > 0);
});

test('changes from other sites, hosts and content types are refused', async t => {
  const { send } = await start(t);
  assert.equal((await send('POST', '/api/links', { body: link('a'), headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await send('POST', '/api/links', { body: link('a'), headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await send('POST', '/api/links', { body: link('a', `https://a.test/${'x'.repeat(11000)}`) })).status, 413);
  assert.equal((await send('GET', '/api/links', { host: 'other.example' })).status, 404);
  assert.equal((await send('GET', '/api/links', { host: 'go' })).status, 404);
  assert.equal((await send('DELETE', '/api/links', { host: 'go' })).status, 405);
});

test('a custom short address works end to end', async t => {
  const { send, open } = await start(t, { env: { SHORT_HOST: 'home', DASHBOARD_ALIAS: 'links' } });
  await send('POST', '/api/links', { body: link('home/go') });
  assert.equal((await open('/go')).headers.location, 'https://photos.example.net/a?b=C#d');
  assert.equal((await open('/links')).headers.location, `${origin}/`);
  assert.equal((await open('/go', { host: 'go' })).status, 404);
});

test('links survive a restart and a file from the older format loads', async t => {
  const dataDir = temporary(t);
  fs.writeFileSync(path.join(dataDir, 'links.json'), JSON.stringify([{ name: 'Old dashboard', alias: 'go', target: 'https://old.example/' }, link('photos')]));
  const first = await start(t, { dataDir });
  await first.send('POST', '/api/links', { body: link('new') });
  const second = await start(t, { dataDir, setup: false });
  assert.deepEqual(second.links.list().map(item => item.alias).sort(), ['go', 'new', 'photos']);
  assert.equal(second.links.find('go').target, `${origin}/`);
});

test('changing the short address or dashboard shortcut never loses links', async t => {
  const { send, open, links } = await start(t);
  await send('POST', '/api/links', { body: link('media', 'http://media/') });
  assert.equal((await send('PUT', '/api/settings', { body: { dashboardAlias: 'media' } })).status, 409);
  assert.equal((await send('PUT', '/api/settings', { body: { shortHost: 'media', dashboardAlias: 'home' } })).status, 200);
  assert.equal((await open('/home')).headers.location, `${origin}/`);
  links.check();
  assert.equal(links.export().links.length, 1);
});

test('a missing shortcut offers to create it, or shows a page', async t => {
  const { send, open } = await start(t);
  const html = { headers: { accept: 'text/html' } };
  assert.equal((await open('/new-one', html)).headers.location, `${origin}/?create=new-one`);
  assert.equal((await open('/new-one')).status, 404);
  await send('PUT', '/api/settings', { body: { notFound: 'page' } });
  const shown = await open('/%3Cscript%3Ealert(1)', html);
  assert.equal(shown.status, 404);
  assert.ok(shown.text.includes('&lt;script&gt;') && !shown.text.includes('<script'));
  // The logo and fonts are on the other address, so both the policy and the font files have to allow it.
  const policy = shown.headers['content-security-policy'];
  assert.ok(policy.includes(`img-src ${origin};`) && policy.includes(`font-src ${origin};`));
  assert.ok(shown.text.includes(`<img src="${origin}/logo"`));
  const fonts = [...shown.text.matchAll(/url\(([^)]+)\)/g)].map(([, url]) => url);
  assert.equal(fonts.length, 3);
  for (const url of fonts) {
    assert.ok(url.startsWith(`${origin}/`));
    const font = await send('GET', url.slice(origin.length), { cookie: '' });
    assert.equal(font.status, 200);
    assert.equal(font.headers['access-control-allow-origin'], '*');
  }
});

test('exports links and imports them with a preview', async t => {
  const { send, links } = await start(t);
  await send('POST', '/api/links', { body: link('a') });
  await send('POST', '/api/links', { body: link('b') });
  const file = [{ name: 'Old dashboard', alias: 'go', target: 'https://old.example/' }, link('a'), link('b', 'https://other.example/'), link('c'), link('c'), link('d', 'http:bad'), 'x'];
  const run = (mode, data = file) => send('POST', '/api/import', { body: { data, mode } });
  const { body } = await run('preview');
  assert.equal(body.added, 1);
  assert.equal(body.unchanged, 1);
  assert.deepEqual(body.existing, ['b']);
  assert.equal(body.invalid.length, 3);
  assert.equal(links.export().links.length, 2);
  await run('skip');
  assert.equal(links.find('b').target, 'https://photos.example.net/a?b=C#d');
  await run('replace');
  assert.equal(links.find('b').target, 'https://other.example/');
  const exported = await send('GET', '/api/export');
  assert.deepEqual(exported.body.links.map(item => item.alias).sort(), ['a', 'b', 'c']);
  assert.equal((await run('preview', exported.body)).body.unchanged, 3);
  assert.equal((await run('skip', { nothing: true })).status, 400);
});

test('an app can read the short address without signing in, and open shortcuts through the manager address', async t => {
  const app = await start(t, { env: { SHORT_HOST: 'at', APP_NAME: 'Home' } });
  await app.send('POST', '/api/links', { body: link('photos') });
  const { version } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const answer = await app.send('GET', '/api/app', { cookie: '' });
  assert.equal(answer.status, 200);
  assert.deepEqual(answer.body, { app: 'slash-links', version, name: 'Home', shortHost: 'at', listRequiresLogin: true });
  assert.equal((await app.send('GET', '/api/links', { cookie: '' })).status, 401);
  assert.equal((await app.send('GET', '/open/photos', { cookie: '' })).headers.location, 'https://photos.example.net/a?b=C#d');
});
