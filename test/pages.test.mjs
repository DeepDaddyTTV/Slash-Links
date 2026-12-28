import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { origin, start } from './helpers.mjs';

test('every page and file loads with a strict policy', async t => {
  const { get } = await start(t, { env: { DISCOVERY: 'true', DISCOVERY_RANGES: '10.9.0.0/29' } });
  for (const url of ['/', '/settings/general', '/settings/login', '/settings/discovery', '/settings/appearance']) {
    const result = await get(url);
    assert.equal(result.status, 200, url);
    assert.match(result.headers['content-security-policy'], /script-src 'self'/);
    assert.ok(!/<script(?![^>]*src=)|\son\w+=|style="/.test(result.text), `${url} has inline code`);
    for (const [, file] of result.text.matchAll(/(?:href|src)="(\/[^"?]*\.(?:css|js|png|webmanifest))"/g)) assert.equal((await get(file)).status, 200, file);
  }
  for (const [, file] of (await get('/assets/app.css')).text.matchAll(/url\("([^"]+)"\)/g)) assert.equal((await get(file)).status, 200, file);
  for (const url of ['/assets/../package.json', '/assets/%2e%2e/package.json', '/links.json', '/settings/nothing']) assert.equal((await get(url)).status, 404, url);
});

test('names from settings are escaped', async t => {
  const { send, get } = await start(t);
  await send('PUT', '/api/settings', { body: { appName: '"><script>x</script>' } });
  for (const url of ['/', '/settings/appearance']) assert.ok(!(await get(url)).text.includes('<script>x'));
});

test('starts dark, remembers the visitor choice, and offers the switch everywhere', async t => {
  const { get, state } = await start(t);
  const css = async () => (await get('/theme.css')).text;
  assert.match(await css(), /^:root\{color-scheme:dark;/);
  assert.match(await css(), /:root\[data-theme=light\]\{color-scheme:light;/);
  const plain = await get('/');
  assert.ok(plain.text.includes('id="theme-switch"') && !plain.text.includes('data-theme'));
  assert.match((await get('/', { cookie: `${state.cookie}; slash_links_theme=light` })).text, /<html lang="en" data-theme="light">/);
  assert.ok(!(await get('/', { cookie: `${state.cookie}; slash_links_theme="><b>` })).text.includes('<b>'));
  assert.ok((await get('/login', { cookie: '' })).text.includes('id="theme-switch"'));
});

test('colors and themes change the style sheet', async t => {
  const { send, get } = await start(t);
  const css = async () => (await get('/theme.css')).text;
  await send('PUT', '/api/settings', { body: { lightAccent: '#ffee00', theme: 'light' } });
  assert.match(await css(), /^:root\{color-scheme:light;--accent:#FFEE00;--on-accent:#000000;/);
  await send('PUT', '/api/settings', { body: { theme: 'auto' } });
  assert.match(await css(), /prefers-color-scheme:dark/);
  assert.equal((await send('PUT', '/api/settings', { body: { lightAccent: 'red;}' } })).status, 400);
});

test('custom code loads on the links page only', async t => {
  const { send, get, dataDir } = await start(t);
  assert.ok(!(await get('/')).text.includes('/custom.'));
  assert.equal((await send('PUT', '/api/custom', { body: { css: 'body{color:red}', js: 'window.x=1' } })).status, 200);
  assert.equal(fs.readFileSync(path.join(dataDir, 'custom.css'), 'utf8'), 'body{color:red}');
  const { text } = await get('/');
  assert.ok(text.includes('/custom.css') && text.includes('/custom.js'));
  assert.equal((await get('/custom.js')).text, 'window.x=1');
  for (const url of ['/settings/general', '/settings/login', '/settings/appearance']) assert.ok(!(await get(url)).text.includes('/custom.'), url);
  assert.ok(!(await get('/login', { cookie: '' })).text.includes('/custom.'));
  assert.equal((await get('/custom.js', { cookie: '' })).status, 401);
});

test('a logo can be uploaded and removed', async t => {
  const { send, get } = await start(t);
  const put = (type, body) => send('PUT', '/api/logo', { body, headers: { 'content-type': type } });
  const png = fs.readFileSync(new URL('../web/icon-192.png', import.meta.url));
  assert.equal((await put('image/png', png)).status, 200);
  assert.equal((await get('/logo')).headers['content-type'], 'image/png');
  assert.equal((await put('image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')).status, 200);
  const logo = await get('/logo');
  assert.equal(logo.headers['content-type'], 'image/svg+xml');
  assert.match(logo.headers['content-security-policy'], /sandbox/);
  assert.equal((await put('image/png', 'not a picture')).status, 400);
  assert.equal((await put('text/html', '<svg>')).status, 415);
  assert.equal((await put('image/png', Buffer.concat([png, Buffer.alloc(600_000)]))).status, 413);
  assert.equal((await send('DELETE', '/api/logo')).status, 200);
  assert.match((await get('/logo')).text, /#0A6E52/);
});

test('the client secret is never sent back', async t => {
  const { send, get } = await start(t);
  await send('PUT', '/api/settings', { body: { authMethod: 'oidc', oidcIssuer: `${origin}/o/`, oidcClientId: 'id', oidcClientSecret: 'hidden-value' } });
  assert.ok(!(await get('/settings/login')).text.includes('hidden-value'));
  const { body, text } = await send('GET', '/api/settings');
  assert.ok(!text.includes('hidden-value'));
  assert.equal(body.oidcClientSecret.isSet, true);
  assert.equal((await send('PUT', '/api/settings', { body: { oidcClientSecret: '', oidcName: 'Home' } })).status, 200);
});
