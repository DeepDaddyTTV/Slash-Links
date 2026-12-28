import { setMaxListeners } from 'node:events';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import { UserError } from './errors.mjs';
import { ALIAS, DEFAULT_PORTS, addressRanges, portList, toNumber } from './settings.mjs';

// Docker Desktop passes every connection through one process. Many at once slow down all other containers.
const AT_ONCE = 16;
const CONNECT_WAIT = 1500;
// A range is first checked on these ports, and only addresses that react get the full list.
const FIRST_PORTS = [80, 443, 8080];
const ANSWER_WAIT = 4000;
const PAGE_LIMIT = 64 * 1024;
const API_LIMIT = 5 * 1024 * 1024;
const HTTPS_FIRST = new Set([443, 8443, 9443]);
const GENERIC = /^(?:sign[ -]?in|log[ -]?in|login page|home|homepage|dashboard|welcome|index|web ?ui|loading\W*)$/i;

const toAddress = number => [24, 16, 8, 0].map(shift => (number >>> shift) & 255).join('.');

function addressesIn(ranges) {
  const found = new Set();
  for (const { first, size } of ranges) {
    // The first and last address of a network belong to the network itself.
    const edge = size > 2 ? 1 : 0;
    for (let at = edge; at < size - edge; at++) found.add(toAddress(first + at));
  }
  return [...found];
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', middot: '·' };
export function pageName(text) {
  const raw = text.match(/<title[^>]*>([^<]*)<\/title/i)?.[1] ?? '';
  const title = raw.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w+));/gi, (whole, decimal, hex, name) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? whole;
    const code = decimal ? Number(decimal) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  }).replace(/[\p{C}\s]+/gu, ' ').trim();
  const parts = title.split(/\s+[|–—·:-]\s+/).filter(part => part && !GENERIC.test(part));
  return parts.join(' - ').slice(0, 120).trim();
}

export function suggestAlias(text) {
  const alias = text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').slice(0, 47).replace(/^-+|-+$/g, '');
  return ALIAS.test(alias) ? alias : '';
}

const originOf = text => { try { return new URL(text).origin; } catch { return ''; } };

// Reads the names and the servers behind them from the lists Traefik reports.
export function traefikApps(routers, services) {
  const servers = new Map(services.map(service => [service?.name, (service?.loadBalancer?.servers ?? []).map(server => originOf(server?.url)).filter(Boolean)]));
  const hosts = new Map();
  for (const router of routers) {
    if (typeof router?.rule !== 'string' || router.status === 'disabled' || router.provider === 'internal') continue;
    const values = pattern => [...router.rule.matchAll(pattern)].flatMap(([, list]) => [...list.matchAll(/[`"]([^`"]+)[`"]/g)].map(([, value]) => value));
    const paths = values(/(?<![\w!])Path(?:Prefix)?\(([^)]*)\)/g).filter(path => /^\/[\w./~-]*$/.test(path));
    const path = paths.length ? paths.find(item => !/^\/api\/?$/.test(item)) ?? paths[0] : '/';
    const service = String(router.service ?? '');
    const behind = servers.get(service) ?? servers.get(`${service}@${router.provider}`) ?? [];
    for (const value of values(/(?<![\w!])Host\(([^)]*)\)/g)) {
      const host = value.toLowerCase().replace(/\.$/, '');
      if (host.length > 253 || !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(host)) continue;
      const entry = hosts.get(host) ?? { secure: false, root: false, path: '', behind: new Set() };
      entry.secure ||= Boolean(router.tls);
      entry.root ||= path === '/';
      entry.path ||= path;
      for (const origin of behind) entry.behind.add(origin);
      hosts.set(host, entry);
    }
  }
  return [...hosts].map(([host, { secure, root, path, behind }]) => ({
    host, behind: [...behind], address: `${secure ? 'https' : 'http'}://${host}${root || path === '/' ? '' : path.replace(/\/?$/, '/')}`
  }));
}

export class Discovery {
  #job = null;

  // `reach` says where to connect for an address, so tests can stand in for a network.
  constructor(config, settings, links, { reach = (host, port) => ({ host, port }), interfaces = os.networkInterfaces, log = console.error } = {}) {
    Object.assign(this, { config, settings, links, reach, interfaces, log });
  }

  #assertOn() { if (!this.settings.values.discovery) throw new UserError(404, 'Find apps is turned off.'); }

  reset() { this.#job?.stop.abort(); this.#job = null; }
  stop() { this.#assertOn(); this.#job?.stop.abort(); return this.state(); }

  // A search that is already running is shared, so two people can never start two.
  start() {
    this.#assertOn();
    if (this.#job?.running) return this.state();
    const values = this.settings.values;
    const own = this.#ownNetworks();
    const mine = new Set(own.map(item => item.address));
    const ranges = addressRanges(values.discoveryRanges);
    const addresses = addressesIn(ranges).filter(address => !mine.has(address));
    const job = this.#job = { running: true, checked: 0, total: addresses.length, answered: 0, apps: new Map(), behind: new Map(), problems: [], stop: new AbortController() };
    setMaxListeners(0, job.stop.signal);
    job.done = this.#run(job, values, addresses)
      .catch(error => { this.log(error); job.problems.push('The search stopped because of a problem on the server. Check the container log.'); })
      .finally(() => {
        job.running = false;
        const covered = ranges.find(range => own.some(item => range.first < item.first + item.size && item.first < range.first + range.size));
        if (!job.answered && covered && !job.stop.signal.aborted) {
          job.problems.push(`This container's own network covers ${covered.text}. If that is a Docker network, your devices there cannot be reached. Give the container's network a different range, then search again.`);
        }
      });
    return this.state();
  }

  finished() { return this.#job?.done; }

  #ownNetworks() {
    return Object.values(this.interfaces()).flat().filter(item => item.family === 'IPv4' && !item.internal && item.cidr).map(item => {
      const size = 2 ** (32 - Number(item.cidr.split('/')[1]));
      const number = toNumber(item.address);
      return { address: item.address, first: number - number % size, size };
    });
  }

  async #run(job, values, addresses) {
    const { signal } = job.stop;
    if (values.discoveryProxy === 'traefik') {
      try {
        for (const app of await this.#traefik({ url: values.discoveryProxyUrl, username: values.discoveryProxyUsername, password: values.discoveryProxyPassword }, signal)) {
          if ([this.config.managerHost, values.shortHost].includes(app.host)) continue;
          const label = app.host.split('.')[0];
          const entry = { address: app.address, name: label.split('-').map(word => word && word[0].toUpperCase() + word.slice(1)).join(' '), alias: label, source: 'proxy', origins: [originOf(app.address), ...app.behind] };
          job.apps.set(app.address, entry);
          for (const origin of app.behind) job.behind.set(origin, [...(job.behind.get(origin) ?? []), entry]);
        }
      } catch (error) {
        if (signal.aborted) return;
        if (!(error instanceof UserError)) throw error;
        job.problems.push(error.message);
      }
    }
    const ports = portList(values.discoveryPorts);
    const list = ports.length ? ports : DEFAULT_PORTS;
    const chosen = list.filter(port => FIRST_PORTS.includes(port));
    const first = chosen.length ? chosen : list.slice(0, FIRST_PORTS.length);
    const rest = list.filter(port => !first.includes(port));
    // Addresses that were entered one by one always get the full list.
    const single = new Set(addressRanges(values.discoveryRanges).filter(range => range.size === 1).map(range => toAddress(range.first)));
    const work = [];
    for (const address of addresses) {
      const state = { left: first.length, alive: single.has(address), full: false };
      for (const port of first) work.push({ address, port, state });
    }
    let next = 0;
    const worker = async () => {
      while (next < work.length && !signal.aborted) {
        const { address, port, state } = work[next++];
        const { alive, found } = await this.#probe(address, port, list, signal);
        state.alive ||= alive;
        if (found) this.#add(job, found);
        if (--state.left) continue;
        if (state.alive && !state.full && rest.length) {
          state.full = true;
          state.left = rest.length;
          for (const other of rest) work.push({ address, port: other, state });
        } else job.checked++;
      }
    };
    // The last worker to finish an address may add more work, so idle workers start again until none is left.
    while (next < work.length && !signal.aborted) await Promise.all(Array.from({ length: Math.min(AT_ONCE, work.length - next) }, worker));
  }

  #add(job, { address, name }) {
    job.answered++;
    const named = job.behind.get(originOf(address));
    // The name people use is better than an address that can change.
    if (named) { for (const entry of named) if (name) entry.name = name; return; }
    job.apps.set(address, { address, name, alias: '', source: 'address', origins: [originOf(address)] });
  }

  async #probe(host, port, ports, signal) {
    for (const scheme of HTTPS_FIRST.has(port) ? ['https', 'http'] : ['http', 'https']) {
      if (signal.aborted) return { alive: false };
      const base = new URL(`${scheme}://${host}:${port}/`);
      const { connected, refused, answer } = await this.#visit(base, ports, signal);
      if (!connected) return { alive: refused };
      if (answer === 'moved') return { alive: true };
      // Some servers answer 400 when they expect https, so that one is worth another try.
      if (answer && (answer.status < 400 || [401, 403].includes(answer.status))) return { alive: true, found: { address: base.origin, name: answer.name } };
      if (answer && answer.status !== 400) return { alive: true };
    }
    // Docker Desktop can accept a connection to an address where nothing exists, so silence proves nothing.
    return { alive: false };
  }

  async #visit(base, ports, signal) {
    let url = base;
    for (let step = 0; step < 4; step++) {
      const { connected, status, headers, text, error } = await this.#get(url, { limit: PAGE_LIMIT, signal, cut: true, probe: true });
      if (!status) return { connected: connected || step > 0, refused: error?.code === 'ECONNREFUSED', answer: null };
      const location = status >= 300 && status < 400 && headers.location;
      if (!location) return { connected, answer: { status, name: /html/i.test(headers['content-type'] ?? '') ? pageName(text) : '' } };
      let next;
      try { next = new URL(location, url); } catch { return { connected, answer: { status: 200, name: '' } }; }
      if (next.origin !== base.origin) {
        // This door only leads to another one that is checked anyway.
        const port = Number(next.port) || (next.protocol === 'https:' ? 443 : 80);
        return { connected, answer: next.hostname === base.hostname && ports.includes(port) ? 'moved' : { status: 200, name: '' } };
      }
      url = next;
    }
    return { connected: true, answer: { status: 200, name: '' } };
  }

  // Never rejects. Without a status, nothing useful answered.
  #get(url, { limit, signal, headers = {}, cut = false, probe = false, wait = ANSWER_WAIT }) {
    return new Promise(resolve => {
      const secure = url.protocol === 'https:';
      const port = Number(url.port) || (secure ? 443 : 80);
      const host = url.hostname.replace(/^\[|\]$/g, '');
      const target = probe ? this.reach(host, port) : { host, port };
      const result = { connected: false, status: 0, headers: {}, text: '', error: null };
      if (!target) return resolve(result);
      let timer;
      const chunks = [];
      let size = 0;
      const finish = error => {
        clearTimeout(timer);
        result.error ??= error ?? null;
        result.text = Buffer.concat(chunks).toString('utf8');
        request.destroy();
        resolve(result);
      };
      // Only a search accepts any certificate: it sends nothing private and only reads the page title.
      const request = (secure ? https : http).request({
        ...target, path: url.pathname + url.search, method: 'GET', agent: false, signal,
        ...(secure ? { servername: net.isIP(host) ? '' : host, rejectUnauthorized: !probe } : {}),
        headers: { host: url.host, 'user-agent': 'Slash-Links', accept: probe ? 'text/html,*/*;q=0.5' : 'application/json', 'accept-encoding': 'identity', connection: 'close', ...headers }
      }, response => {
        result.status = response.statusCode;
        result.headers = response.headers;
        response.on('data', chunk => {
          chunks.push(chunk);
          size += chunk.length;
          if (size > limit) finish(cut ? null : new Error('too large'));
        }).on('end', () => finish()).on('error', finish);
      });
      request.on('error', finish);
      request.on('socket', socket => socket.once('connect', () => {
        result.connected = true;
        clearTimeout(timer);
        timer = setTimeout(() => finish(new Error('timeout')), wait);
      }));
      timer = setTimeout(() => finish(new Error('timeout')), probe ? CONNECT_WAIT : wait);
      request.end();
    });
  }

  async #traefik({ url, username, password }, signal) {
    const base = url.replace(/\/+$/, '').replace(/\/(?:api|dashboard)$/, '');
    const headers = username || password ? { authorization: `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}` } : {};
    const read = async kind => {
      const items = [];
      for (let page = 1, count = 0; count < 50; count++) {
        const { status, headers: answer, text, error } = await this.#get(new URL(`${base}/api/http/${kind}?per_page=100&page=${page}`), { limit: API_LIMIT, signal, headers, wait: 10_000 });
        if (/CERT|SELF_SIGNED|ISSUER|ALTNAME/.test(error?.code ?? '')) throw new UserError(502, 'Traefik uses a certificate that this container does not trust.');
        if (!status || error) throw new UserError(502, 'Traefik could not be reached at the API address.');
        if ([401, 403].includes(status)) throw new UserError(502, 'Traefik refused the username or password.');
        if (status >= 300 && status < 400) throw new UserError(502, 'Traefik answered with a redirect. Use the address it leads to.');
        let list;
        try { list = JSON.parse(text); } catch { list = null; }
        if (status !== 200 || !Array.isArray(list)) throw new UserError(502, 'That address did not answer like the Traefik API.');
        items.push(...list);
        const next = Number(answer['x-next-page']);
        if (!(next > page)) break;
        page = next;
      }
      return items;
    };
    return traefikApps(await read('routers'), await read('services'));
  }

  // Tries what is on the settings page. A saved password only ever goes to the address it was saved for.
  async test({ url, username, password } = {}) {
    if (this.settings.isOpen) throw new UserError(409, 'Without a sign-in, Find apps can only be set up with container variables.');
    const values = this.settings.values;
    const pick = (key, value) => {
      if (this.settings.isLocked(key) || value === undefined) return values[key];
      return this.settings.check(key, value);
    };
    const address = pick('discoveryProxyUrl', url);
    if (!address) throw new UserError(400, 'Enter the API address first.');
    const same = originOf(address) === originOf(values.discoveryProxyUrl);
    const locked = this.settings.isLocked('discoveryProxyPassword');
    const chosen = password && !locked ? this.settings.check('discoveryProxyPassword', password) : same ? values.discoveryProxyPassword : '';
    const apps = await this.#traefik({ url: address, username: pick('discoveryProxyUsername', username), password: chosen });
    return { names: apps.length };
  }

  state() {
    this.#assertOn();
    const job = this.#job;
    if (!job) return { running: false, checked: 0, total: 0, apps: [], problems: [] };
    const links = this.links.list();
    const taken = new Set(links.map(link => link.alias));
    const saved = new Map(links.map(link => [originOf(link.target), link.alias]));
    const apps = [...job.apps.values()].map(({ address, name, alias, source, origins }) => {
      const existing = origins.map(origin => saved.get(origin)).find(Boolean);
      if (existing) return { address, name, source, existing };
      const wanted = suggestAlias(alias) || suggestAlias(name);
      let free = wanted;
      for (let count = 2; free && taken.has(free); count++) free = `${wanted}-${count}`;
      if (free) taken.add(free);
      return { address, name, alias: free, source };
    });
    return { running: job.running, checked: job.checked, total: job.total, apps, problems: job.problems };
  }
}
