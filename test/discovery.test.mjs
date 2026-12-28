import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import test from 'node:test';
import { pageName, suggestAlias, traefikApps } from '../src/discovery.mjs';
import { ConfigError } from '../src/errors.mjs';
import { SETTINGS } from '../src/settings.mjs';
import { build } from '../src/main.mjs';
import { link, origin, start, temporary } from './helpers.mjs';

// A made-up network: each address and port leads to a small server on this computer, and nothing else exists.
async function network(t, apps) {
  const ports = new Map();
  const seen = [];
  for (const [place, answer] of Object.entries(apps)) {
    const server = http.createServer((request, response) => {
      seen.push({ place, method: request.method, url: request.url, headers: request.headers });
      answer(request, response);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => { server.close(); server.closeAllConnections(); });
    ports.set(place, server.address().port);
  }
  const tried = new Set();
  return { seen, tried, ports, options: {
    reach: (host, port) => { tried.add(`${host}:${port}`); const to = ports.get(`${host}:${port}`); return to ? { host: '127.0.0.1', port: to } : null; },
    interfaces: () => ({ eth0: [{ family: 'IPv4', internal: false, address: '172.17.0.2', cidr: '172.17.0.2/16' }] })
  } };
}
const titled = title => (request, response) => { response.setHeader('content-type', 'text/html'); response.end(`<html><title>${title}</title></html>`); };
const RANGE = { DISCOVERY: 'true', DISCOVERY_HOST: '10.9.0.1', DISCOVERY_PORTS: '80, 81, 82, 83, 84, 8080' };

async function search(app, address) {
  assert.equal((await app.send('POST', '/api/discovery', { body: { address } })).status, 202);
  await app.discovery.finished();
  return (await app.send('GET', '/api/discovery')).body;
}

test('finds the apps on one device and reads their names', async t => {
  const net = await network(t, {
    '10.9.0.1:80': titled('Music &amp; more'),
    '10.9.0.1:81': (request, response) => request.url === '/' ? response.writeHead(302, { location: '/login' }).end() : titled('Sign in | Books')(request, response),
    '10.9.0.1:82': (request, response) => response.writeHead(401).end(),
    '10.9.0.1:83': (request, response) => response.writeHead(404, { 'content-type': 'text/html' }).end('<title>404 Not Found</title>'),
    '10.9.0.1:84': (request, response) => response.writeHead(301, { location: 'http://10.9.0.1:8080/' }).end(),
    '10.9.0.1:8080': titled('Files'),
    '10.9.0.2:80': titled('Neighbor'),
    '10.9.0.7:80': (request, response) => response.writeHead(302, { location: 'http://203.0.113.9/' }).end()
  });
  const app = await start(t, { env: RANGE, network: net.options });
  await app.send('POST', '/api/links', { body: link('files', 'http://10.9.0.1:8080/web/', 'Files') });
  await app.send('POST', '/api/links', { body: link('books', 'https://other.example.net', 'Other') });
  const state = await search(app);
  assert.deepEqual([state.device, state.running, state.checked, state.total, state.problems], ['10.9.0.1', false, 6, 6, []]);
  const found = Object.fromEntries(state.apps.map(item => [item.address, item]));
  assert.deepEqual(Object.keys(found).sort(), ['http://10.9.0.1', 'http://10.9.0.1:8080', 'http://10.9.0.1:81', 'http://10.9.0.1:82']);
  assert.deepEqual([found['http://10.9.0.1'].name, found['http://10.9.0.1'].alias], ['Music & more', 'music-more']);
  assert.deepEqual([found['http://10.9.0.1:81'].name, found['http://10.9.0.1:81'].alias], ['Books', 'books-2']);
  assert.deepEqual([found['http://10.9.0.1:82'].name, found['http://10.9.0.1:82'].alias], ['', '']);
  assert.equal(found['http://10.9.0.1:8080'].existing, 'files');
  assert.ok([...net.tried].every(place => place.startsWith('10.9.0.1:')), 'left the chosen device');
  assert.deepEqual((await search(app, '10.9.0.7')).apps.map(item => item.address), ['http://10.9.0.7']);
  assert.ok([...net.tried].every(place => /^10\.9\.0\.[17]:/.test(place)), 'followed a redirect elsewhere');
  for (const request of net.seen) {
    assert.equal(request.method, 'GET');
    assert.ok(!request.headers.cookie && !request.headers.authorization);
  }
});

test('only one device on the same network can be searched', async t => {
  const net = await network(t, {});
  for (const env of [RANGE, { ...RANGE, AUTH_METHOD: 'external' }]) {
    const app = await start(t, { env, setup: !env.AUTH_METHOD, network: net.options });
    for (const address of ['10.9.1.1', '192.168.1.1', '8.8.8.8', '127.0.0.1', '169.254.169.254', '172.17.0.1', '10.9.0.0/24', '10.9.0.1, 10.9.0.2', '10.9.0.1:22', 'router', '::1', '010.9.0.1', 7, null, ['10.9.0.2']]) {
      assert.equal((await app.send('POST', '/api/discovery', { body: { address } })).status, 400, String(address));
    }
  }
  assert.equal(net.tried.size, 0);
});

test('starts with the address people use when there is no setting', async t => {
  const net = await network(t, { '10.9.0.4:80': titled('Music') });
  const app = await start(t, { env: { DISCOVERY: 'true', DISCOVERY_PORTS: '80', BASE_URL: 'http://10.9.0.4:8787' }, network: net.options });
  assert.deepEqual([(await search(app)).device, app.discovery.state().apps[0].name], ['10.9.0.4', 'Music']);
});

test('finds apps with a self-signed certificate', async t => {
  const dir = temporary(t);
  const [key, cert] = ['key.pem', 'cert.pem'].map(name => path.join(dir, name));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1', '-subj', '/CN=test'], { stdio: 'ignore' });
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, titled('Router'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); server.closeAllConnections(); });
  const reach = (host, port) => host === '10.9.0.1' ? { host: '127.0.0.1', port: server.address().port } : null;
  // Port 8080 is tried without https first, so this covers switching over too.
  const app = await start(t, { env: { ...RANGE, DISCOVERY_PORTS: '443, 8080' }, network: { reach } });
  assert.deepEqual((await search(app)).apps.map(item => [item.address, item.name]).sort(), [['https://10.9.0.1', 'Router'], ['https://10.9.0.1:8080', 'Router']]);
});

test('a slow or endless page does not hold up the search', async t => {
  const net = await network(t, {
    '10.9.0.1:80': (request, response) => { response.writeHead(200, { 'content-type': 'text/html' }); response.write('<title>Endless</title>'); const timer = setInterval(() => response.write('x'.repeat(20_000)), 1); response.on('close', () => clearInterval(timer)); },
    '10.9.0.1:81': () => {}
  });
  const app = await start(t, { env: RANGE, network: net.options });
  assert.deepEqual((await search(app)).apps.map(item => item.name), ['Endless']);
});

test('never opens many connections at once', async t => {
  let open = 0;
  let most = 0;
  const slow = http.createServer((request, response) => setTimeout(() => response.writeHead(404).end(), 20));
  slow.on('connection', socket => { most = Math.max(most, ++open); socket.on('close', () => open--); });
  await new Promise(resolve => slow.listen(0, '127.0.0.1', resolve));
  t.after(() => { slow.close(); slow.closeAllConnections(); });
  const app = await start(t, { env: { DISCOVERY: 'true', DISCOVERY_HOST: '10.9.0.1' }, network: { reach: () => ({ host: '127.0.0.1', port: slow.address().port }) } });
  assert.equal((await search(app)).checked, 20);
  assert.ok(most > 1 && most <= 5, `${most} connections were open at once`);
});

test('a search can be stopped, and only one runs at a time', async t => {
  const net = await network(t, { '10.9.0.1:80': () => {} });
  const app = await start(t, { env: RANGE, network: net.options });
  assert.equal((await app.send('POST', '/api/discovery', { body: {} })).body.running, true);
  const first = app.discovery.finished();
  assert.equal((await app.send('POST', '/api/discovery', { body: {} })).body.running, true);
  assert.equal(app.discovery.finished(), first);
  assert.equal((await app.send('POST', '/api/discovery', { body: { address: '10.9.0.2' } })).status, 409);
  assert.equal((await app.send('DELETE', '/api/discovery')).status, 200);
  // A new search right after stopping waits for the old one instead of joining it.
  assert.equal((await search(app, '10.9.0.2')).device, '10.9.0.2');
  await first;
  assert.equal((await app.send('GET', '/api/discovery')).body.running, false);
});

test('explains when the container network covers the home network', async t => {
  const net = await network(t, {});
  const interfaces = () => ({ eth0: [{ family: 'IPv4', internal: false, address: '10.9.0.3', cidr: '10.9.0.3/16' }] });
  const app = await start(t, { env: RANGE, network: { ...net.options, interfaces } });
  const state = await search(app);
  assert.match(state.problems[0], /own network covers that address/);
  const other = await start(t, { env: RANGE, network: net.options });
  assert.deepEqual((await search(other)).problems, ['Nothing answered at 10.9.0.1. Check the address, and that the device is on.']);
});

const routers = [
  { rule: 'Host(`books.example.net`)', service: 'books', provider: 'docker', status: 'enabled', tls: {} },
  { rule: 'Host(`books.example.net`)', service: 'books', provider: 'docker', status: 'enabled' },
  { rule: 'Host(`a.example.net`) || Host(`B.example.net`)', service: 'ab@file', provider: 'file', status: 'enabled' },
  { rule: 'Host(`traefik.example.net`) && (PathPrefix(`/api`) || PathPrefix(`/dashboard`))', service: 'api@internal', provider: 'file', status: 'enabled', tls: {} },
  { rule: 'HostRegexp(`.+`)', service: 'x', provider: 'file', status: 'enabled' },
  { rule: 'PathPrefix(`/`) && !Host(`not.example.net`)', service: 'x', provider: 'file', status: 'enabled' },
  { rule: 'Host(`off.example.net`)', service: 'x', provider: 'file', status: 'disabled' },
  { rule: 'Host(`bad name"><script>`)', service: 'x', provider: 'file', status: 'enabled' },
  { rule: 'Host(`links.example.net`)', service: 'x', provider: 'file', status: 'enabled' }, { rule: 'Host(`go`)', service: 'x', provider: 'file' }, null
];
const services = [{ name: 'books@docker', loadBalancer: { servers: [{ url: 'http://10.9.0.2:8080' }] } }, { name: 'api@internal' }];

test('reads names from Traefik rules', () => {
  const found = Object.fromEntries(traefikApps(routers, services).map(item => [item.host, item]));
  assert.deepEqual(Object.keys(found).sort(), ['a.example.net', 'b.example.net', 'books.example.net', 'go', 'links.example.net', 'traefik.example.net']);
  assert.equal(found['books.example.net'].address, 'https://books.example.net');
  assert.deepEqual(found['books.example.net'].behind, ['http://10.9.0.2:8080']);
  assert.equal(found['a.example.net'].address, 'http://a.example.net');
  assert.equal(found['traefik.example.net'].address, 'https://traefik.example.net/dashboard/');
});

const traefik = async (t, password = 'secret') => {
  const requests = [];
  const server = http.createServer((request, response) => {
    requests.push(request.headers.authorization);
    const url = new URL(request.url, 'http://x');
    if (request.headers.authorization !== `Basic ${Buffer.from(`reader:${password}`).toString('base64')}`) return response.writeHead(401).end();
    const list = url.pathname === '/api/http/routers' ? routers : url.pathname === '/api/http/services' ? services : null;
    if (!list) return response.writeHead(404).end();
    // Two pages, so the reader has to follow the header.
    const page = Number(url.searchParams.get('page'));
    const half = Math.ceil(list.length / 2);
    response.setHeader('x-next-page', page === 1 ? '2' : '1');
    response.end(JSON.stringify(page === 1 ? list.slice(0, half) : list.slice(half)));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); server.closeAllConnections(); });
  return { requests, url: `http://127.0.0.1:${server.address().port}` };
};

test('joins Traefik names with the addresses behind them', async t => {
  const proxy = await traefik(t);
  const net = await network(t, { '10.9.0.2:8080': titled('My Books') });
  const app = await start(t, { network: net.options });
  const body = { discovery: true, discoveryHost: '10.9.0.2', discoveryPorts: '8080', discoveryProxy: 'traefik', discoveryProxyUrl: `${proxy.url}/dashboard/`, discoveryProxyUsername: 'reader', discoveryProxyPassword: 'secret' };
  assert.equal((await app.send('PUT', '/api/settings', { body })).status, 200);
  const state = await search(app);
  assert.deepEqual(state.problems, []);
  assert.deepEqual(state.apps.map(item => item.address).sort(), ['http://a.example.net', 'http://b.example.net', 'https://books.example.net', 'https://traefik.example.net/dashboard/']);
  assert.deepEqual(state.apps.find(item => item.address === 'https://books.example.net'), { address: 'https://books.example.net', name: 'My Books', alias: 'books', source: 'proxy' });
  // A link to the address behind the name counts as the same app.
  await app.send('POST', '/api/links', { body: link('reading', 'http://10.9.0.2:8080/', 'Reading') });
  assert.equal((await app.send('GET', '/api/discovery')).body.apps.find(item => item.address === 'https://books.example.net').existing, 'reading');
});

test('a proxy problem is explained and the address search still runs', async t => {
  const proxy = await traefik(t, 'different');
  const net = await network(t, { '10.9.0.1:80': titled('Music') });
  const app = await start(t, { env: { ...RANGE, DISCOVERY_PROXY: 'traefik', DISCOVERY_PROXY_URL: proxy.url, DISCOVERY_PROXY_USERNAME: 'reader', DISCOVERY_PROXY_PASSWORD: 'wrong' }, network: net.options });
  const state = await search(app);
  assert.deepEqual(state.problems, ['Traefik refused the username or password.']);
  assert.deepEqual(state.apps.map(item => item.name), ['Music']);
});

test('a saved proxy password never goes to a different server', async t => {
  const [proxy, other] = [await traefik(t), await traefik(t)];
  const app = await start(t);
  const save = body => app.send('PUT', '/api/settings', { body });
  await save({ discoveryProxy: 'traefik', discoveryProxyUrl: proxy.url, discoveryProxyUsername: 'reader', discoveryProxyPassword: 'secret' });
  const check = url => app.send('POST', '/api/discovery/test', { body: { url, username: 'reader', password: '' } });
  assert.equal((await check(proxy.url)).body.names, 6);
  assert.equal((await check(other.url)).status, 502);
  assert.ok(!(await app.get('/settings/discovery')).text.includes('secret'));
  await save({ discoveryProxyUrl: other.url });
  assert.equal(app.settings.values.discoveryProxyPassword, '');
  await check(other.url);
  assert.ok(!other.requests.includes(proxy.requests[0]), 'the password was sent to the other server');
});

test('a proxy password from the container is not sent to an address someone types', async t => {
  const other = await traefik(t);
  const app = await start(t, { env: { DISCOVERY_PROXY_PASSWORD: 'secret' } });
  await app.send('POST', '/api/discovery/test', { body: { url: other.url, username: 'reader', password: 'x' } });
  assert.equal(other.requests.length, 1);
  assert.equal(other.requests[0], `Basic ${Buffer.from('reader:').toString('base64')}`);
});

test('is off by default and only for admins', async t => {
  const app = await start(t);
  for (const method of ['GET', 'POST', 'DELETE']) assert.equal((await app.send(method, '/api/discovery', method === 'POST' ? { body: {} } : {})).status, 404);
  assert.ok(!(await app.get('/')).text.includes('id="finder"'));
  assert.equal((await app.send('PUT', '/api/settings', { body: { discovery: true } })).status, 400);
  assert.equal((await app.send('PUT', '/api/settings', { body: { discovery: true, discoveryHost: '10.9.0.1', listRequiresLogin: false } })).status, 200);
  assert.ok((await app.get('/')).text.includes('id="finder"'));
  assert.ok(!(await app.get('/', { cookie: '' })).text.includes('id="finder"'));
  const member = app.auth.openSession({ name: 'guest', admin: false, via: 'password' }, null).split(';')[0];
  assert.ok(!(await app.get('/', { cookie: member })).text.includes('id="finder"'));
  for (const [cookie, status] of [['', 401], [member, 403]]) {
    for (const method of ['GET', 'POST', 'DELETE']) assert.equal((await app.send(method, '/api/discovery', { cookie, ...(method === 'POST' ? { body: {} } : {}) })).status, status);
    assert.equal((await app.send('POST', '/api/discovery/test', { cookie, body: {} })).status, status);
  }
  assert.equal((await app.send('POST', '/api/discovery', { body: {}, headers: { origin: 'https://evil.example' } })).status, 403);
});

test('the search window starts with the server, and has no field when there is only a proxy', async t => {
  const app = await start(t, { env: { DISCOVERY: 'true', DISCOVERY_HOST: '10.9.0.1' } });
  assert.match((await app.get('/')).text, /<input id="finder-device" class="code" value="10\.9\.0\.1"/);
  const proxy = await start(t, { env: { DISCOVERY: 'true', DISCOVERY_PROXY: 'traefik', DISCOVERY_PROXY_URL: 'http://10.9.0.1:8080' } });
  const page = (await proxy.get('/')).text;
  assert.ok(page.includes('id="finder-search"') && !page.includes('<input id="finder-device"'));
});

test('without a sign-in, only the container can set it up', async t => {
  const dataDir = temporary(t);
  const first = await start(t, { dataDir });
  await first.send('PUT', '/api/settings', { body: { discovery: true, discoveryHost: '10.9.0.1' } });
  for (const [env, notice] of [[{ AUTH_METHOD: 'external' }, /no sign-in of its own, so everyone who can open it can search any single device/], [{ AUTH_REQUIRED: 'disabled_for_local' }, /local network skip the sign-in, so everyone using one can search any single device/]]) {
    const app = await start(t, { dataDir, env, setup: false });
    assert.equal(app.settings.values.discovery, false, 'a saved setting still counts');
    for (const [key, value] of [['discovery', true], ['discoveryHost', '10.0.0.1'], ['discoveryPorts', '22'], ['discoveryProxyUrl', 'http://10.0.0.1']]) {
      assert.equal((await app.send('PUT', '/api/settings', { body: { [key]: value } })).status, 409, key);
    }
    assert.equal((await app.send('POST', '/api/discovery/test', { body: { url: 'http://10.0.0.1' } })).status, 409);
    assert.match((await app.get('/settings/discovery')).text, notice);
  }
  const net = await network(t, { '10.9.0.1:80': titled('Music') });
  const open = await start(t, { env: { ...RANGE, AUTH_METHOD: 'external' }, setup: false, network: net.options });
  assert.deepEqual((await search(open)).apps.map(item => item.name), ['Music']);
});

test('turning the sign-in off and setting up a search in one step is refused', async t => {
  const app = await start(t, { env: { AUTH_REQUIRED: 'disabled_for_local' } });
  assert.equal((await app.send('PUT', '/api/settings', { body: { authRequired: 'enabled', discovery: true, discoveryHost: '10.9.0.1' } })).status, 409);
});

test('the server address must be one private address', async t => {
  const { check } = SETTINGS.discoveryHost;
  for (const good of ['', '192.168.1.5', '10.0.0.1', '100.101.102.103', '172.31.255.1']) assert.equal(check(good), good);
  for (const bad of ['8.8.8.8', '127.0.0.1', '169.254.169.254', '0.0.0.0', '10.0.0.0/24', '172.32.0.1', '100.128.0.1', '224.0.0.1', '::1', 'router', '010.0.0.1', '10.1']) assert.throws(() => check(bad), reason => typeof reason === 'string', bad);
  assert.equal(SETTINGS.discoveryPorts.check('80,80, 443'), '80, 443');
  for (const bad of ['0', '65536', 'http', '1-100', Array.from({ length: 51 }, (_, i) => i + 1).join()]) assert.throws(() => SETTINGS.discoveryPorts.check(bad), reason => typeof reason === 'string', bad);
  await assert.rejects(build({ BASE_URL: origin, DATA_DIR: temporary(t), DISCOVERY: 'true' }), ConfigError);
});

test('page titles become safe names', () => {
  assert.equal(pageName('<TITLE lang="en">\n Login - Grafana </TITLE>'), 'Grafana');
  assert.equal(pageName('<title>Home</title>'), '');
  assert.equal(pageName('<title>A&#x202e;B&#0;&#99999999;&bogus;</title>').includes('\u202e'), false);
  assert.equal(pageName(`<title>${'x'.repeat(500)}</title>`).length, 120);
  assert.equal(suggestAlias('Café Menü!'), 'cafe-menu');
  assert.equal(suggestAlias('日本'), '');
});
