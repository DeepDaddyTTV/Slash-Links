import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client as Mcp } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { prepareInstall } from '../mcp/install.mjs';
import { loadConfig } from '../src/config.mjs';
import { link, start, temporary } from './helpers.mjs';

const key = 'a1'.repeat(32);
const bearer = value => ({ cookie: '', headers: { authorization: `Bearer ${value}` } });
const freePort = () => new Promise(resolve => {
  const server = net.createServer().listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)); });
});

// Runs the real program over stdio, the way an app does.
async function connect(t, env = {}) {
  const client = new Mcp({ name: 'test', version: '1' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('../mcp/main.mjs', import.meta.url))], env: { PATH: process.env.PATH, ...env } }));
  t.after(() => client.close());
  const run = async (name, input = {}) => {
    const { content, isError } = await client.callTool({ name, arguments: input });
    return isError ? { error: content[0].text } : JSON.parse(content[0].text);
  };
  return { client, run };
}
async function pair(t, { env = {}, secret = key, ...options } = {}) {
  const port = await freePort();
  const address = `http://127.0.0.1:${port}`;
  const app = await start(t, { port, env: { BASE_URL: address, SHORT_HOST: 'short.invalid', ...env }, ...options });
  return { app, address, ...await connect(t, { SLASH_LINKS_URL: address, ...(secret ? { SLASH_LINKS_API_KEY: secret } : {}) }) };
}

test('the API key must be long, and its access must be known', () => {
  assert.throws(() => loadConfig({ BASE_URL: 'http://a.test', API_KEY: 'short' }), /API_KEY must be/);
  assert.throws(() => loadConfig({ BASE_URL: 'http://a.test', API_KEY: key, API_KEY_ACCESS: 'all' }), /API_KEY_ACCESS/);
  assert.equal(loadConfig({ BASE_URL: 'http://a.test', API_KEY: key }).apiKeyAccess, 'links');
});

test('without API_KEY no key is accepted', async t => {
  const app = await start(t);
  for (const value of [key, 'null', 'undefined']) assert.equal((await app.send('GET', '/api/links', bearer(value))).status, 401);
});

test('a links key manages links and nothing else', async t => {
  const app = await start(t, { env: { API_KEY: key } });
  const send = (method, url, body) => app.send(method, url, { ...bearer(key), body });
  assert.equal((await send('POST', '/api/links', link('photos'))).status, 201);
  assert.equal((await send('GET', '/api/links')).body.links.length, 2);
  assert.equal((await send('GET', '/api/app')).body.access, 'links');
  for (const [method, url, body] of [['GET', '/api/export'], ['POST', '/api/import', {}], ['GET', '/api/settings'], ['PUT', '/api/settings', { appName: 'X' }], ['GET', '/api/custom'], ['PUT', '/api/custom', { css: '', js: '' }], ['POST', '/api/discovery', {}], ['GET', '/api/discovery'], ['PUT', '/api/logo', '<svg/>'], ['DELETE', '/api/logo'], ['PUT', '/api/account', {}]]) {
    assert.equal((await send(method, url, body)).status, 403, `${method} ${url}`);
  }
  assert.equal((await app.send('GET', '/api/links', bearer(`${key}x`))).status, 401);
  assert.equal((await app.send('GET', '/api/app', bearer(`${key}x`))).body.access, undefined);
  assert.equal((await app.send('POST', '/api/links', { ...bearer(key), body: link('two'), headers: { ...bearer(key).headers, origin: 'https://evil.example' } })).status, 403);
  assert.equal((await app.get('/', bearer(key))).status, 302, 'the pages still need a sign-in');
  assert.equal((await app.get('/settings/general', bearer(key))).status, 302);
});

test('an admin key cannot touch the sign-in or the account', async t => {
  const app = await start(t, { env: { API_KEY: key, API_KEY_ACCESS: 'admin' } });
  await app.send('PUT', '/api/custom', { body: { css: 'a{}', js: 'let a' } });
  const send = (method, url, body) => app.send(method, url, { ...bearer(key), body });
  for (const changes of [{ authMethod: 'external' }, { authRequired: 'disabled_for_local' }, { listRequiresLogin: false }, { redirectsRequireLogin: false }, { oidcAdminGroup: 'x' }, { appName: 'X', authMethod: 'external' }]) {
    assert.equal((await send('PUT', '/api/settings', changes)).status, 403, JSON.stringify(changes));
  }
  assert.equal(app.settings.values.appName, 'Slash-Links');
  for (const [method, url, body] of [['PUT', '/api/account', {}], ['POST', '/api/discovery/test', {}]]) {
    assert.equal((await send(method, url, body)).status, 403, `${method} ${url}`);
  }
  assert.equal((await send('PUT', '/api/custom', { css: 'b{}', js: 'let b' })).status, 200);
  assert.deepEqual((await send('GET', '/api/custom')).body, { css: 'b{}', js: 'let b' });
  assert.equal((await send('PUT', '/api/settings', { appName: 'Home' })).status, 200);
});

test('the MCP server manages links', async t => {
  const { app, run } = await pair(t, { env: { API_KEY: key } });
  assert.deepEqual(await run('add_link', link('photos')), link('photos'));
  assert.match((await run('add_link', link('photos'))).error, /already exists/);
  assert.equal((await run('list_links', { search: 'pho' })).links.length, 1);
  const changed = await run('update_link', { alias: 'Photos', newAlias: 'pics' });
  assert.deepEqual(changed, { before: link('photos'), after: link('pics') });
  assert.deepEqual(await run('delete_link', { alias: 'pics' }), { deleted: link('pics') });
  assert.equal(app.links.export().links.length, 0);
  assert.match((await run('delete_link', { alias: 'pics' })).error, /no shortcut/);
  assert.match((await run('delete_link', { alias: 'go' })).error, /dashboard/);
  assert.match((await run('get_settings')).error, /only manage links/);
  const check = await run('check_connection');
  assert.equal(check.access, 'links');
  assert.equal(check.needsAccount, false);
  assert.equal(check.shortAddressWorks, false);
});

test('the MCP server changes settings, CSS and many links with an admin key', async t => {
  const { app, run } = await pair(t, { env: { API_KEY: key, API_KEY_ACCESS: 'admin', TAGLINE: 'Fixed' } });
  assert.deepEqual(await run('update_settings', { appName: 'Home', darkAccent: '#ff0000' }), { changed: ['appName', 'darkAccent'], before: { appName: 'Slash-Links', darkAccent: '' } });
  assert.match((await run('update_settings', { tagline: 'New' })).error, /TAGLINE/);
  assert.match((await run('update_settings', { authMethod: 'external' })).error, /authMethod/);
  assert.equal(app.settings.values.authMethod, 'forms');
  assert.equal((await run('get_settings')).appName.value, 'Home');
  await app.send('PUT', '/api/custom', { body: { css: 'a{}', js: 'let a' } });
  assert.deepEqual(await run('set_custom_css', { css: 'b{}' }), { saved: true, before: 'a{}' });
  assert.equal(fs.readFileSync(path.join(app.dataDir, 'custom.js'), 'utf8'), 'let a');
  assert.deepEqual(await run('set_custom_javascript', { js: 'let b' }), { saved: true, before: 'let a' });
  assert.deepEqual(await run('get_custom_code'), { css: 'b{}', js: 'let b' });
  assert.equal((await run('import_links', { links: [link('one'), link('two')], mode: 'preview' })).added, 2);
  assert.equal(app.links.export().links.length, 0);
  await run('import_links', { links: [link('one'), link('two')], mode: 'skip' });
  assert.equal((await run('export_links')).links.length, 2);
});

test('the MCP server changes the logo from text or a file, and restores it', async t => {
  const { app, run } = await pair(t, { env: { API_KEY: key, API_KEY_ACCESS: 'admin' } });
  const folder = temporary(t);
  const file = (name, content) => { fs.writeFileSync(path.join(folder, name), content); return path.join(folder, name); };
  const png = fs.readFileSync(new URL('../web/icon-192.png', import.meta.url));
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"/>';
  assert.deepEqual(await run('set_logo', { svg }), { saved: true });
  assert.equal((await app.get('/logo')).text, svg);
  assert.deepEqual(await run('set_logo', { file: file('logo.png', png) }), { saved: true });
  assert.deepEqual(fs.readFileSync(path.join(app.dataDir, 'logo.png')), png);
  assert.match((await run('set_logo', { file: file('fake.png', 'secret') })).error, /not a valid/);
  assert.match((await run('set_logo', { file: file('notes.txt', 'secret') })).error, /\.svg or \.png/);
  assert.match((await run('set_logo', { file: path.join(folder, 'gone.png') })).error, /ENOENT/);
  assert.match((await run('set_logo', { file: 'logo.png' })).error, /full path/);
  assert.match((await run('set_logo', { svg, file: '/a.svg' })).error, /either/);
  assert.match((await run('set_logo', { file: file('big.png', Buffer.alloc(600 * 1024)) })).error, /512 KB/);
  assert.deepEqual(await run('reset_logo'), { saved: true });
  assert.ok(!fs.existsSync(path.join(app.dataDir, 'logo.png')));
});

test('the custom code of version 1.0.0 can be read and changed', async t => {
  const code = { css: 'a{}', js: 'let a' };
  const server = http.createServer(async (request, response) => {
    const kind = request.url.match(/^\/custom\.(css|js)$/)?.[1];
    if (kind) return response.end(code[kind]);
    if (request.method !== 'PUT') { response.writeHead(404); return response.end('{"error":"Not found."}'); }
    let body = '';
    for await (const part of request) body += part;
    Object.assign(code, JSON.parse(body));
    return response.end('{"ok":true}');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { run } = await connect(t, { SLASH_LINKS_URL: `http://127.0.0.1:${server.address().port}` });
  assert.deepEqual(await run('set_custom_css', { css: 'b{}' }), { saved: true, before: 'a{}' });
  assert.deepEqual(code, { css: 'b{}', js: 'let a' });
});

test('the MCP server searches one device at a time, and only a few times', async t => {
  const tried = new Set();
  const network = { reach: host => { tried.add(host); return null; }, interfaces: () => ({}) };
  const { run } = await pair(t, { network, env: { API_KEY: key, API_KEY_ACCESS: 'admin' } });
  assert.match((await run('find_apps')).error, /turned off/);
  assert.deepEqual((await run('update_settings', { discovery: true, discoveryHost: '10.9.0.1' })).changed, ['discovery', 'discoveryHost']);
  const own = await run('find_apps');
  assert.equal(own.device, '10.9.0.1');
  assert.equal(own.running, false);
  assert.equal((await run('find_apps', { address: '10.9.0.7' })).device, '10.9.0.7');
  assert.deepEqual([...tried].sort(), ['10.9.0.1', '10.9.0.7']);
  assert.match((await run('find_apps', { address: '10.9.0.0/24' })).error, /validation/);
  assert.match((await run('find_apps', { address: '10.8.0.7' })).error, /same network/);
  assert.equal((await run('get_found_apps')).device, '10.9.0.7');
  await run('find_apps');
  await run('find_apps');
  assert.match((await run('find_apps')).error, /5 searches/);
});

test('the MCP server refuses to search with a version that searches whole networks', async t => {
  const asked = [];
  const server = http.createServer((request, response) => { asked.push(`${request.method} ${request.url}`); response.end('{"discovery":{"value":true},"discoveryRanges":{"value":"10.0.0.0/24"}}'); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { run } = await connect(t, { SLASH_LINKS_URL: `http://127.0.0.1:${server.address().port}` });
  assert.match((await run('find_apps')).error, /whole networks/);
  assert.deepEqual(asked, ['GET /api/settings']);
});

test('on a copy without a sign-in, only the container sets up Find apps', async t => {
  const { run } = await pair(t, { secret: null, setup: false, env: { AUTH_METHOD: 'external' } });
  assert.match((await run('update_settings', { discovery: true, discoveryHost: '10.9.0.1' })).error, /container variables/);
});

test('the MCP server explains what is missing', async t => {
  const closed = await pair(t, { secret: null });
  assert.match((await closed.run('list_links')).error, /API_KEY/);
  assert.equal((await closed.run('check_connection')).access, 'none');
  const wrong = await connect(t, { SLASH_LINKS_URL: closed.address, SLASH_LINKS_API_KEY: 'b'.repeat(64) });
  assert.match((await wrong.run('list_links')).error, /did not accept/);
  const fresh = await pair(t, { secret: null, setup: false });
  assert.match((await fresh.run('check_connection')).nextStep, /create the account/);
  const open = await pair(t, { secret: null, setup: false, env: { AUTH_METHOD: 'external' } });
  const check = await open.run('check_connection');
  assert.equal(check.access, 'admin');
  assert.match(check.warning, /without a sign-in/);
  const none = await connect(t);
  assert.match((await none.run('list_links')).error, /SLASH_LINKS_URL/);
  const away = await connect(t, { SLASH_LINKS_URL: `http://127.0.0.1:${await freePort()}` });
  assert.match((await away.run('check_connection')).error, /Could not reach/);
});

test('the MCP server reads its address and key from an env file', async t => {
  const { address } = await pair(t, { env: { API_KEY: key } });
  const file = path.join(temporary(t), 'slash-links.env');
  for (const name of ['SLASH_LINKS_API_KEY', 'API_KEY']) {
    fs.writeFileSync(file, `# Slash-Links\nSLASH_LINKS_URL=${address}\n${name}="${key}"\n`);
    const { run } = await connect(t, { SLASH_LINKS_ENV_FILE: file });
    assert.equal((await run('check_connection')).access, 'links', name);
  }
  const { run } = await connect(t, { SLASH_LINKS_URL: address, API_KEY: key });
  assert.match((await run('list_links')).error, /needs a sign-in/, 'a key for something else is not sent');
});

test('env files with keys stay out of Git and out of the image', () => {
  const read = name => fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8').split('\n');
  for (const line of ['.env', '.env.*', '*.env']) assert.ok(read('.gitignore').includes(line), line);
  assert.equal(read('.dockerignore')[0], '*');
});

test('the API key is never sent on to another address', async t => {
  const seen = [];
  const listen = handler => new Promise(resolve => { const server = http.createServer(handler).listen(0, '127.0.0.1', () => { t.after(() => server.close()); resolve(`http://127.0.0.1:${server.address().port}`); }); });
  const other = await listen((request, response) => { seen.push(request.headers); response.end('{}'); });
  const proxy = await listen((request, response) => { response.writeHead(302, { location: `${other}/login?secret=1` }); response.end(); });
  const { run } = await connect(t, { SLASH_LINKS_URL: proxy, SLASH_LINKS_API_KEY: key });
  const { error } = await run('list_links');
  assert.match(error, /its own sign-in/);
  assert.ok(!error.includes('secret'));
  assert.equal(seen.length, 0);
});

test('tools say whether they can overwrite something', async t => {
  const { client } = await connect(t);
  const { tools } = await client.listTools();
  const names = check => tools.filter(check).map(tool => tool.name).sort();
  assert.deepEqual(names(tool => tool.annotations.destructiveHint), ['delete_link', 'import_links', 'reset_logo', 'set_custom_css', 'set_custom_javascript', 'set_logo', 'update_link', 'update_settings']);
  assert.deepEqual(names(tool => !tool.annotations.readOnlyHint && !tool.annotations.destructiveHint), ['add_link', 'find_apps']);
  assert.ok(!Object.keys(tools.find(tool => tool.name === 'update_settings').inputSchema.properties).some(key => /auth|oidc|login|password/i.test(key)));
});

test('a prepared installation never lets Docker pick a network range, and holds no secrets', () => {
  const basic = prepareInstall({ address: 'https://links.example.net/', variables: { APP_NAME: 'A "$b"' } });
  assert.match(basic.compose, /network_mode: bridge/);
  assert.match(basic.compose, /BASE_URL: "https:\/\/links\.example\.net"/);
  assert.match(basic.compose, /APP_NAME: "A \\"\$\$b\\""/);
  assert.ok(!basic.compose.includes('API_KEY'));
  const proxied = prepareInstall({ address: 'https://links.example.net', proxyNetwork: 'proxy_net', apiKey: 'links', variables: { AUTH_METHOD: 'oidc', OIDC_ISSUER: 'https://id.example.net', OIDC_CLIENT_ID: 'x' } });
  assert.match(proxied.compose, /external: true\n {4}name: "proxy_net"/);
  assert.ok(!/ports:|network_mode/.test(proxied.compose));
  assert.match(proxied.compose, /env_file: \.env/);
  assert.ok(!/OIDC_CLIENT_SECRET|API_KEY:/.test(proxied.compose));
  assert.ok(!basic.compose.includes('env_file'));
  assert.match(proxied.steps.join(), /\.gitignore/);
  assert.match(proxied.warnings.join(), /OIDC_ALLOWED_GROUPS/);
  const open = prepareInstall({ address: 'https://links.example.net', variables: { AUTH_METHOD: 'external' } });
  assert.match(open.compose, /"127\.0\.0\.1:8787:8787"/);
  assert.equal(open.warnings.length, 1);
});

test('a prepared installation refuses values that the container would refuse', () => {
  const prepare = (variables, address = 'https://links.example.net') => () => prepareInstall({ address, variables });
  assert.throws(prepare({}, 'links.example.net'), /BASE_URL/);
  assert.throws(prepare({ THEME: 'blue' }), /THEME/);
  assert.throws(prepare({ SHORT_HOST: 'links.example.net' }), /different names/);
  assert.throws(prepare({ AUTH_METHOD: 'oidc' }), /issuer/);
  assert.throws(prepare({ OIDC_CLIENT_SECRET: 'x' }), /secret/);
  assert.throws(prepare({ ADMIN_PASSWORD: 'x' }), /secret/);
  assert.throws(prepare({ DISCOVERY: 'true' }), /Find apps/);
  assert.throws(prepare({ DISCOVERY_HOST: '10.0.0.0/24' }), /one address/);
  assert.match(prepare({ DISCOVERY: 'true', DISCOVERY_HOST: '10.0.0.2' })().compose, /DISCOVERY_HOST: "10\.0\.0\.2"/);
  assert.throws(prepare({ 'X\n  privileged': 'true' }), /not a setting/);
});

test('a key from the settings page works, is stored as a hash, and stops when replaced or removed', async t => {
  const dataDir = temporary(t);
  const app = await start(t, { dataDir });
  assert.equal((await app.send('POST', '/api/key', { cookie: '', body: { access: 'links' } })).status, 401);
  assert.equal((await app.send('POST', '/api/key', { body: { access: 'all' } })).status, 400);
  const make = async access => (await app.send('POST', '/api/key', { body: { access } })).body;
  const access = async value => (await app.send('GET', '/api/app', bearer(value))).body.access;
  const first = await make('links');
  assert.match(first.key, /^[\da-f]{64}$/);
  assert.equal(await access(first.key), 'links');
  assert.equal((await app.send('GET', '/api/settings', bearer(first.key))).status, 403);
  const second = await make('admin');
  assert.equal(await access(first.key), undefined);
  assert.equal(await access(second.key), 'admin');
  for (const method of ['POST', 'DELETE']) assert.equal((await app.send(method, '/api/key', { ...bearer(second.key), body: { access: 'admin' } })).status, 403, 'a key cannot manage keys');
  assert.ok(!fs.readFileSync(path.join(dataDir, 'api-key.json'), 'utf8').includes(second.key));
  const page = (await app.get('/settings/login')).text;
  assert.ok(page.includes(second.key.slice(-4)) && !page.includes(second.key) && page.includes('Links and settings'));

  const again = await start(t, { dataDir, setup: false });
  assert.equal((await again.send('GET', '/api/app', bearer(second.key))).body.access, 'admin', 'it survives a restart');
  assert.equal((await app.send('DELETE', '/api/key')).status, 200);
  assert.equal(await access(second.key), undefined);
  assert.ok(!fs.existsSync(path.join(dataDir, 'api-key.json')));
});

test('API_KEY on the container wins over a key from the settings page and locks the card', async t => {
  const dataDir = temporary(t);
  const made = (await (await start(t, { dataDir })).send('POST', '/api/key', { body: { access: 'admin' } })).body.key;
  const app = await start(t, { dataDir, setup: false, env: { API_KEY: key } });
  app.state.cookie = (await app.send('POST', '/api/login', { body: { username: 'owner', password: 'correct horse battery' } })).cookies[0];
  assert.equal((await app.send('GET', '/api/links', bearer(made))).status, 401);
  assert.equal((await app.send('GET', '/api/links', bearer(key))).status, 200);
  for (const method of ['POST', 'DELETE']) assert.equal((await app.send(method, '/api/key', { body: { access: 'links' } })).status, 409);
  const { text } = await app.get('/settings/login');
  assert.match(text, /API_KEY<\/span>\. This key may manage links\./);
  assert.ok(!text.includes('id="key-create"'));
});

test('nobody can create a key on a copy without a sign-in, but an old one can be removed', async t => {
  const dataDir = temporary(t);
  await (await start(t, { dataDir })).send('POST', '/api/key', { body: { access: 'admin' } });
  for (const env of [{ AUTH_METHOD: 'external' }, { AUTH_REQUIRED: 'disabled_for_local' }]) {
    const app = await start(t, { dataDir, setup: false, env });
    assert.equal((await app.send('POST', '/api/key', { body: { access: 'links' } })).status, 409);
    const { text } = await app.get('/settings/login');
    assert.ok(!text.includes('id="key-create"') && !text.includes('id="key-replace"') && text.includes('id="key-remove"'));
  }
  const app = await start(t, { dataDir, setup: false, env: { AUTH_METHOD: 'external' } });
  assert.equal((await app.send('DELETE', '/api/key')).status, 200);
  assert.ok(!(await app.get('/settings/login')).text.includes('id="key-saved"'));
});
