import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCookie } from './auth.mjs';
import { UserError } from './errors.mjs';
import { writeFile } from './files.mjs';
import * as pages from './pages.mjs';
import { ALIAS, SETTINGS } from './settings.mjs';
import { baseScheme, markSvg, palette, themeCss } from './theme.mjs';

const { version: VERSION } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
const TYPES = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2' };
const ASSETS = new Map(['app.css', 'common.js', 'links.js', 'menu.js', 'settings.js', 'sign.js', 'icon-192.png', 'icon-512.png',
  'fonts/plex-sans-400.woff2', 'fonts/plex-sans-600.woff2', 'fonts/plex-sans-700.woff2', 'fonts/plex-mono-500.woff2']
  .map(name => [`/assets/${name}`, path.join(WEB, name)]));
const POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' blob:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
// Custom CSS may load pictures and fonts from elsewhere. Scripts and requests stay on this container.
const CUSTOM_POLICY = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https:; font-src 'self' https: data:; img-src 'self' https: data: blob:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
const COMMON = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin' };
const LOGOS = { 'image/png': 'logo.png', 'image/svg+xml': 'logo.svg' };
const KB = 1024;
// Everything an API key may do besides links, and only with admin access. The account and the sign-in stay with people.
const KEY_ROUTES = new Set(['GET /api/export', 'POST /api/import', 'GET /api/settings', 'PUT /api/settings', 'GET /api/custom', 'PUT /api/custom', 'PUT /api/logo', 'DELETE /api/logo',
  'GET /api/discovery', 'POST /api/discovery', 'DELETE /api/discovery']);
export const KEY_PAGES = ['general', 'discovery', 'appearance'];

function send(response, status, type, content, headers = {}) {
  response.writeHead(status, { ...COMMON, 'content-type': type, 'cache-control': 'no-store', 'content-length': Buffer.byteLength(content), ...headers });
  response.end(content);
}
const json = (response, status, value, headers) => send(response, status, 'application/json; charset=utf-8', JSON.stringify(value), headers);
const page = (response, status, content, headers) => send(response, status, 'text/html; charset=utf-8', content, { 'content-security-policy': POLICY, ...headers });
function redirect(response, location, headers = {}) {
  response.writeHead(302, { location, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'content-length': 0, ...headers });
  response.end();
}

async function readBody(request, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new UserError(413, 'That is too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function readJson(request, limit = 10 * KB) {
  if (!/^application\/json\s*(?:;|$)/i.test(request.headers['content-type'] || '')) throw new UserError(415, 'Send this as application/json.');
  const body = await readBody(request, limit);
  try { return JSON.parse(body.toString('utf8')) ?? {}; } catch { throw new UserError(400, 'That is not valid JSON.'); }
}

// Only paths on this site, so a sign-in link can never send people somewhere else.
function safeNext(value) {
  if (!value || !/^\/(?![/\\])[\x21-\x7e]*$/.test(value) || value.includes('\\')) return '/';
  return value;
}

export function createServer({ config, settings, links, auth, oidc, discovery, log = console.error }) {
  const data = name => path.join(config.dataDir, name);
  const readText = name => { try { return fs.readFileSync(data(name), 'utf8'); } catch (error) { if (error.code === 'ENOENT') return ''; throw error; } };
  const customLogo = () => Object.entries(LOGOS).find(([, name]) => fs.existsSync(data(name)));
  const save = (name, content) => {
    try { writeFile(data(name), content); }
    catch (error) {
      if (!['EROFS', 'EACCES', 'EPERM'].includes(error.code)) throw error;
      throw new UserError(409, `${name} is read-only, so it has to be changed where the container is set up.`);
    }
  };
  const chosenScheme = request => ['light', 'dark'].find(name => name === readCookie(request, 'slash_links_theme'));
  const loginPath = next => `/login?next=${encodeURIComponent(next)}`;

  function missing(request, response, alias, { onManager = false } = {}) {
    if (!(request.headers.accept || '').includes('text/html')) throw new UserError(404, 'Shortcut not found.');
    if (settings.values.notFound === 'offer' && ALIAS.test(alias)) return redirect(response, `${onManager ? '' : config.origin}/?create=${alias}`);
    let shown = alias;
    try { shown = decodeURIComponent(alias); } catch { /* Show it as typed. */ }
    return page(response, 404, pages.notFoundPage({ values: settings.values, alias: shown.slice(0, 80), origin: config.origin }), { 'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; img-src ${config.origin}; font-src ${config.origin}; base-uri 'none'; frame-ancestors 'none'` });
  }

  function shortcut(request, response, url) {
    if (!['GET', 'HEAD'].includes(request.method)) throw new UserError(405, 'Shortcuts can only be opened.');
    const alias = url.pathname === '/' ? links.dashboardAlias : url.pathname.slice(1).replace(/\/$/, '').toLowerCase();
    // The sign-in cookie belongs to the manager address, so the check has to happen there.
    if (settings.values.redirectsRequireLogin && alias !== links.dashboardAlias && !auth.identify(request)) {
      return redirect(response, `${config.origin}/open/${ALIAS.test(alias) ? alias : ''}`);
    }
    const link = links.find(alias);
    return link ? redirect(response, link.target) : missing(request, response, alias);
  }

  function publicFile(response, pathname) {
    const values = settings.values;
    if (ASSETS.has(pathname)) {
      const file = ASSETS.get(pathname);
      return send(response, 200, TYPES[path.extname(file)], fs.readFileSync(file), {
        'cache-control': 'no-cache',
        // The page for a missing shortcut is on the short address and uses these fonts too.
        ...(file.endsWith('.woff2') ? { 'access-control-allow-origin': '*' } : {})
      });
    }
    if (pathname === '/theme.css') return send(response, 200, TYPES['.css'], themeCss(values), { 'cache-control': 'no-cache' });
    if (pathname === '/logo') {
      const custom = customLogo();
      return send(response, 200, custom?.[0] ?? 'image/svg+xml', custom ? fs.readFileSync(data(custom[1])) : markSvg(values), {
        'cache-control': 'no-cache', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox"
      });
    }
    if (pathname === '/apple-touch-icon.png') {
      const custom = customLogo();
      return send(response, 200, 'image/png', fs.readFileSync(custom?.[0] === 'image/png' ? data(custom[1]) : path.join(WEB, 'icon-192.png')), { 'cache-control': 'no-cache' });
    }
    if (pathname === '/manifest.webmanifest') {
      const background = palette(values, baseScheme(values)).Background;
      const icons = customLogo() ? [{ src: '/logo', sizes: 'any', type: customLogo()[0] }]
        : [192, 512].map(size => ({ src: `/assets/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png' }));
      return send(response, 200, 'application/manifest+json; charset=utf-8', JSON.stringify({ id: '/', name: values.appName, short_name: values.appName, start_url: '/', scope: '/', display: 'standalone', background_color: background, theme_color: background, icons }), { 'cache-control': 'no-cache' });
    }
    return false;
  }

  async function managerPage(request, response, url) {
    const { pathname } = url;
    const values = settings.values;
    const scheme = chosenScheme(request);
    const user = auth.identify(request);
    const next = safeNext(url.searchParams.get('next'));

    if (auth.needsSetup && !user) return pathname === '/setup' ? page(response, 200, pages.setupPage({ values, scheme })) : redirect(response, '/setup');
    if (pathname === '/setup') return redirect(response, '/');
    if (pathname === '/login') {
      if (user) return redirect(response, next);
      return page(response, 200, pages.loginPage({ values, scheme, next, hasAccount: Boolean(auth.account), problem: '' }));
    }
    if (pathname === '/auth/start' && oidc.enabled) {
      const { location, cookie } = await oidc.begin(next);
      return redirect(response, location, { 'set-cookie': cookie });
    }
    if (pathname === '/auth/callback' && oidc.enabled) {
      const result = await oidc.finish(request, url);
      return redirect(response, result.next, { 'set-cookie': [auth.openSession(result.user, 7 * 24), result.cookie] });
    }
    if (pathname.startsWith('/open/')) {
      const alias = pathname.slice(6).toLowerCase();
      if (values.redirectsRequireLogin && !user) return redirect(response, loginPath(`/open/${ALIAS.test(alias) ? alias : ''}`));
      const link = links.find(alias);
      return link ? redirect(response, link.target) : missing(request, response, alias, { onManager: true });
    }
    if (pathname === '/') {
      const create = url.searchParams.get('create') || '';
      if (!user && (values.listRequiresLogin || create)) return redirect(response, loginPath(ALIAS.test(create) ? `/?create=${create}` : '/'));
      const custom = { css: Boolean(readText('custom.css').trim()), js: Boolean(readText('custom.js').trim()) };
      return page(response, 200, pages.linksPage({ values, scheme, user, custom, serverAddress: settings.serverAddress }), custom.css || custom.js ? { 'content-security-policy': CUSTOM_POLICY } : {});
    }
    if (['/custom.css', '/custom.js'].includes(pathname)) {
      if (!user && values.listRequiresLogin) throw new UserError(401, 'Sign in first.');
      return send(response, 200, TYPES[path.extname(pathname)], readText(pathname.slice(1)));
    }
    if (pathname === '/settings') return redirect(response, '/settings/general');
    const section = pathname.match(/^\/settings\/([a-z]+)$/)?.[1];
    if (pages.settingsSections.includes(section)) {
      if (!user) return redirect(response, loginPath(pathname));
      if (!user.admin) return redirect(response, '/');
      return page(response, 200, pages.settingsPage({
        isOpen: settings.isOpen, values, scheme, user, section, settings: settings.describe(), account: auth.account, apiKey: auth.key, origin: config.origin, redirectUri: oidc.redirectUri,
        code: { css: readText('custom.css'), js: readText('custom.js') }
      }));
    }
    throw new UserError(404, 'Page not found.');
  }

  async function api(request, response, url) {
    const { method } = request;
    const route = `${method} ${url.pathname}`;
    const reading = ['GET', 'HEAD'].includes(method);
    // Stops another website from acting through a signed-in browser.
    if (!reading && request.headers.origin !== config.origin) throw new UserError(403, `Open this page at ${config.origin} to make changes.`);

    if (route === 'POST /api/setup') return json(response, 201, { ok: true }, { 'set-cookie': await auth.setUp(await readJson(request)) });
    if (route === 'POST /api/login') return json(response, 200, { ok: true }, { 'set-cookie': await auth.signIn(request, await readJson(request)) });
    if (route === 'POST /api/logout') return json(response, 200, { ok: true }, { 'set-cookie': auth.signOut(request) });

    // Lets the iPhone and iPad app connect before anyone signs in.
    if (reading && url.pathname === '/api/app') {
      const { appName, shortHost, listRequiresLogin } = settings.values;
      const access = auth.identifyKey(request) ? { access: auth.key.access } : {};
      return json(response, 200, { app: 'slash-links', version: VERSION, name: appName, shortHost, listRequiresLogin, ...access });
    }

    const user = auth.identifyKey(request) ?? auth.identify(request);
    const byKey = user?.via === 'key';
    const openList = reading && url.pathname === '/api/links' && !settings.values.listRequiresLogin && !auth.needsSetup;
    if (!user && !openList) throw new UserError(401, 'Sign in first.');

    if (url.pathname === '/api/links') {
      if (reading) return json(response, 200, { links: links.list(url.searchParams.get('q') || '') });
      if (method === 'POST') return json(response, 201, links.create(await readJson(request)));
    }
    const alias = url.pathname.match(/^\/api\/links\/([a-z0-9-]+)$/)?.[1];
    if (alias && method === 'PUT') return json(response, 200, links.update(alias, await readJson(request)));
    if (alias && method === 'DELETE') { links.remove(alias); return json(response, 200, { deleted: alias }); }

    if (!user.admin) throw new UserError(403, byKey ? 'This API key can only manage links. A person can change that where the key was made.' : 'Only an admin can do that.');
    if (byKey && !KEY_ROUTES.has(route)) throw new UserError(403, 'An API key cannot do that. Use the settings pages.');
    if (route === 'GET /api/export') return json(response, 200, links.export(), { 'content-disposition': 'attachment; filename="slash-links.json"' });
    if (route === 'POST /api/import') {
      const { data: file, mode } = await readJson(request, 5 * KB * KB);
      return json(response, 200, links.import(file, mode));
    }
    if (route === 'GET /api/settings') return json(response, 200, settings.describe());
    if (route === 'PUT /api/settings') {
      const changes = await readJson(request, 100 * KB);
      if (byKey && Object.keys(changes).some(key => Object.hasOwn(SETTINGS, key) && !KEY_PAGES.includes(SETTINGS[key].page))) {
        throw new UserError(403, 'An API key cannot change the sign-in. Use the settings pages.');
      }
      const changed = settings.update(changes, next => {
        if (next.dashboardAlias !== settings.values.dashboardAlias && links.has(next.dashboardAlias)) throw new UserError(409, 'A link already uses that dashboard shortcut.');
      });
      // New rules about who may sign in apply to people who are signed in already.
      if (changed.some(key => key.startsWith('oidc') && key !== 'oidcName') || changed.includes('authMethod')) auth.closeSessions('oauth');
      if (changed.some(key => key.startsWith('discovery') || key.startsWith('auth'))) discovery.reset();
      return json(response, 200, { changed });
    }
    if (route === 'GET /api/discovery') return json(response, 200, discovery.state());
    if (route === 'POST /api/discovery') return json(response, 202, await discovery.start(await readJson(request)));
    if (route === 'DELETE /api/discovery') return json(response, 200, discovery.stop());
    if (route === 'POST /api/discovery/test') return json(response, 200, await discovery.test(await readJson(request)));
    if (route === 'GET /api/custom') return json(response, 200, { css: readText('custom.css'), js: readText('custom.js') });
    if (route === 'PUT /api/custom') {
      const { css, js } = await readJson(request, 1024 * KB);
      if (typeof css !== 'string' || typeof js !== 'string') throw new UserError(400, 'Send css and js as text.');
      for (const [name, content] of [['custom.css', css], ['custom.js', js]]) if (content !== readText(name)) save(name, content);
      return json(response, 200, { ok: true });
    }
    if (route === 'PUT /api/logo') {
      const type = (request.headers['content-type'] || '').split(';')[0].trim();
      if (!LOGOS[type]) throw new UserError(415, 'Use an SVG or PNG file.');
      const content = await readBody(request, 512 * KB);
      const valid = type === 'image/png' ? content.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) : /<svg[\s>]/i.test(content.toString('utf8'));
      if (!valid) throw new UserError(400, 'That file is not a valid SVG or PNG.');
      save(LOGOS[type], content);
      for (const name of Object.values(LOGOS)) if (name !== LOGOS[type]) fs.rmSync(data(name), { force: true });
      return json(response, 200, { ok: true });
    }
    if (route === 'DELETE /api/logo') {
      for (const name of Object.values(LOGOS)) fs.rmSync(data(name), { force: true });
      return json(response, 200, { ok: true });
    }
    if (route === 'POST /api/key') return json(response, 201, auth.createKey(await readJson(request)));
    if (route === 'DELETE /api/key') { auth.removeKey(); return json(response, 200, { ok: true }); }
    if (route === 'PUT /api/account') return json(response, 200, { ok: true }, { 'set-cookie': await auth.changeAccount(request, await readJson(request)) });
    throw new UserError(404, 'Not found.');
  }

  async function handle(request, response) {
    let url;
    try { url = new URL(request.url, 'http://internal'); } catch { throw new UserError(400, 'That address is not valid.'); }
    const host = (request.headers.host || '').toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
    const reading = ['GET', 'HEAD'].includes(request.method);

    if (host === settings.values.shortHost) return shortcut(request, response, url);
    // Container health checks use whatever host name they like, so this comes before the host check.
    if (reading && url.pathname === '/healthz') {
      try { links.check(); return json(response, 200, { ok: true }); }
      catch (error) { log(error); return json(response, 503, { ok: false }); }
    }
    if (host !== config.managerHost) throw new UserError(404, `Slash-Links does not answer to this address. Check BASE_URL and SHORT_HOST.`);
    if (url.pathname.startsWith('/api/')) return api(request, response, url);
    if (!reading) throw new UserError(405, 'Not allowed.');
    if (publicFile(response, url.pathname) !== false) return undefined;
    return managerPage(request, response, url);
  }

  function fail(request, response, error) {
    if (!(error instanceof UserError)) log(error);
    if (response.headersSent) return response.destroy();
    const status = error instanceof UserError ? error.status : 500;
    const message = error instanceof UserError ? error.message : 'Something went wrong on the server. Check the container log.';
    const pathname = (request.url || '').split('?')[0];
    const headers = status === 413 ? { connection: 'close' } : {};
    if (pathname.startsWith('/auth/')) {
      return page(response, status, pages.loginPage({ values: settings.values, scheme: chosenScheme(request), next: '/', hasAccount: Boolean(auth.account), problem: message }), headers);
    }
    if (!pathname.startsWith('/api/') && (request.headers.accept || '').includes('text/html')) return page(response, status, pages.errorPage({ values: settings.values, scheme: chosenScheme(request), message, origin: config.origin }), headers);
    return json(response, status, { error: message }, headers);
  }

  const server = http.createServer((request, response) => {
    handle(request, response).catch(error => fail(request, response, error));
  });
  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;
  return server;
}
