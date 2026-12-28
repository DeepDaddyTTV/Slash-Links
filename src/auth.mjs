import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';
import { UserError } from './errors.mjs';
import { readJson, writeJson } from './files.mjs';

const scrypt = promisify(crypto.scrypt);
const HASH = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const COOKIE = 'slash_links_session';
const HOUR = 3_600_000;
const ATTEMPTS = 10;
const WINDOW = HOUR / 4;

const LOCAL = new net.BlockList();
for (const [address, prefix] of [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['127.0.0.0', 8], ['169.254.0.0', 16]]) LOCAL.addSubnet(address, prefix, 'ipv4');
for (const [address, prefix] of [['::1', 128], ['fc00::', 7], ['fe80::', 10]]) LOCAL.addSubnet(address, prefix, 'ipv6');

const plain = address => (address || '').trim().replace(/^::ffff:(?=\d+\.)/i, '');
const inList = (list, address) => {
  const family = net.isIP(address);
  return Boolean(family) && list.check(address, `ipv${family}`);
};
const digest = token => crypto.createHash('sha256').update(token).digest('hex');

export function readCookie(request, name) {
  for (const part of (request.headers.cookie || '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return '';
}

export class Auth {
  #failures = new Map();
  #hashing = Promise.resolve();
  #account; #sessions; #key;

  constructor(config, settings, now = Date.now) {
    Object.assign(this, { config, settings, now });
    this.accountFile = path.join(config.dataDir, 'account.json');
    this.sessionFile = path.join(config.dataDir, 'sessions.json');
    this.keyFile = path.join(config.dataDir, 'api-key.json');
  }

  async start() {
    this.#account = this.config.admin
      ? { username: this.config.admin.username, ...await this.#hash(this.config.admin.password), locked: true }
      : readJson(this.accountFile, null);
    if (this.#account && !(this.#account.username && this.#account.salt && this.#account.hash)) throw new Error('account.json is damaged.');
    // Losing sessions only means signing in again, so a damaged file is not fatal.
    try { this.#sessions = new Map(Object.entries(readJson(this.sessionFile, {}))); } catch { this.#sessions = new Map(); }
    this.#key = readJson(this.keyFile, null);
    if (this.#key && !(/^[\da-f]{64}$/.test(this.#key.hash) && ['links', 'admin'].includes(this.#key.access))) throw new Error('api-key.json is damaged. Remove it, then create a new API key.');
    return this;
  }

  // One password at a time, so a burst of sign-ins cannot use up the memory of a small device.
  #hash(password, salt = crypto.randomBytes(16).toString('hex')) {
    const run = this.#hashing.then(async () => ({ salt, hash: (await scrypt(password.normalize('NFKC'), Buffer.from(salt, 'hex'), 32, HASH)).toString('hex') }));
    this.#hashing = run.catch(() => {});
    return run;
  }

  get account() { return this.#account && { username: this.#account.username, locked: Boolean(this.#account.locked) }; }

  // An OAuth-only setup is complete without a local account once it has an admin group.
  get needsSetup() {
    const { authMethod, oidcAdminGroup } = this.settings.values;
    return !this.#account && authMethod !== 'external' && !(authMethod === 'oidc' && oidcAdminGroup);
  }

  clientAddress(request) {
    let address = plain(request.socket.remoteAddress);
    const hops = [request.headers['x-forwarded-for']].flat().join(',').split(',').map(plain).filter(Boolean);
    while (hops.length && inList(this.config.trustedProxies, address)) address = hops.pop();
    return address;
  }

  #isLocal(request) {
    // A forwarded request from an unlisted proxy could have come from anywhere.
    const forwarded = request.headers['x-forwarded-for'] || request.headers.forwarded || request.headers['cf-connecting-ip'] || request.headers['x-real-ip'];
    if (forwarded && !inList(this.config.trustedProxies, plain(request.socket.remoteAddress))) return false;
    return inList(LOCAL, this.clientAddress(request));
  }

  identify(request) {
    const { authMethod, authRequired } = this.settings.values;
    if (authMethod === 'external') return { name: '', admin: true, via: 'external' };
    const token = readCookie(request, COOKIE);
    const session = token && this.#sessions.get(digest(token));
    if (session && session.expires > this.now() && !(session.via === 'oauth' && authMethod !== 'oidc')) {
      return { name: session.name, admin: session.admin, via: session.via };
    }
    if (authRequired === 'disabled_for_local' && this.#isLocal(request)) return { name: '', admin: true, via: 'local' };
    return null;
  }

  // Only for the API. Browsers never add this header on their own, and it cannot open the pages.
  identifyKey(request) {
    const { apiKey, apiKeyAccess } = this.config;
    const hash = apiKey ? digest(apiKey) : this.#key?.hash;
    const sent = (request.headers.authorization || '').match(/^Bearer ([\x21-\x7e]+)$/i)?.[1];
    if (!hash || !sent || !crypto.timingSafeEqual(Buffer.from(digest(sent)), Buffer.from(hash))) return null;
    return { name: '', admin: (apiKey ? apiKeyAccess : this.#key.access) === 'admin', via: 'key' };
  }

  // What the settings page may show. Never the key or its digest.
  get key() {
    if (this.config.apiKey) return { locked: true, access: this.config.apiKeyAccess };
    return this.#key && { locked: false, access: this.#key.access, ending: this.#key.ending, created: this.#key.created };
  }

  #assertKeyFree() { if (this.config.apiKey) throw new UserError(409, 'The API key is set by the container with API_KEY.'); }

  // Replaces the current key. The key itself is only returned here and never stored.
  createKey({ access } = {}) {
    this.#assertKeyFree();
    // A key from a visitor would still work after the owner turns a sign-in on.
    if (this.settings.isOpen) throw new UserError(409, 'Without a sign-in, an API key can only be set with API_KEY on the container.');
    if (!['links', 'admin'].includes(access)) throw new UserError(400, 'Choose what the key may do.');
    const key = crypto.randomBytes(32).toString('hex');
    const saved = { hash: digest(key), ending: key.slice(-4), access, created: new Date(this.now()).toISOString() };
    writeJson(this.keyFile, saved);
    this.#key = saved;
    return { key, ...this.key };
  }

  removeKey() {
    this.#assertKeyFree();
    fs.rmSync(this.keyFile, { force: true });
    this.#key = null;
  }

  #limit(address) {
    const now = this.now();
    for (const [key, entry] of this.#failures) if (entry.until <= now) this.#failures.delete(key);
    const entry = this.#failures.get(address);
    if (entry?.count >= ATTEMPTS) throw new UserError(429, 'Too many attempts. Wait 15 minutes and try again.');
    // Counted before the password is checked, so parallel guesses cannot slip past the limit.
    this.#failures.set(address, { count: (entry?.count ?? 0) + 1, until: entry?.until ?? now + WINDOW });
  }

  async #verify(password) {
    const account = this.#account ?? { salt: '00'.repeat(16), hash: '00'.repeat(32) };
    const { hash } = await this.#hash(password, account.salt);
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(account.hash, 'hex')) && Boolean(this.#account);
  }

  async signIn(request, { username, password, remember } = {}) {
    if (typeof username !== 'string' || typeof password !== 'string' || password.length > 1000) throw new UserError(400, 'Enter your username and password.');
    const address = this.clientAddress(request);
    this.#limit(address);
    const correct = await this.#verify(password);
    if (!correct || username.trim().toLowerCase() !== this.#account.username.toLowerCase()) throw new UserError(401, 'That username or password is not right.');
    this.#failures.delete(address);
    return this.openSession({ name: this.#account.username, admin: true, via: 'password' }, remember === true ? 30 * 24 : null);
  }

  #check(username, password) {
    if (typeof username !== 'string' || !username.trim() || username.trim().length > 100 || /[\x00-\x1f\x7f]/.test(username)) throw new UserError(400, 'Enter a username of up to 100 characters.');
    if (typeof password !== 'string' || password.length < 12 || password.length > 1000) throw new UserError(400, 'Use a password of at least 12 characters.');
  }

  async setUp({ username, password } = {}) {
    if (!this.needsSetup) throw new UserError(409, 'This Slash-Links already has an account.');
    this.#check(username, password);
    const hashed = await this.#hash(password);
    if (!this.needsSetup) throw new UserError(409, 'This Slash-Links already has an account.');
    this.#account = { username: username.trim(), ...hashed };
    writeJson(this.accountFile, this.#account);
    return this.openSession({ name: this.#account.username, admin: true, via: 'password' }, null);
  }

  async changeAccount(request, { username, password, currentPassword } = {}) {
    if (this.#account?.locked) throw new UserError(409, 'The account is set by the container with ADMIN_USERNAME and ADMIN_PASSWORD.');
    this.#check(username, password);
    if (this.#account) {
      const address = this.clientAddress(request);
      this.#limit(address);
      if (typeof currentPassword !== 'string' || currentPassword.length > 1000 || !await this.#verify(currentPassword)) throw new UserError(403, 'The current password is not right.');
      this.#failures.delete(address);
    }
    this.#account = { username: username.trim(), ...await this.#hash(password) };
    writeJson(this.accountFile, this.#account);
    this.closeSessions('password');
    return this.openSession({ name: this.#account.username, admin: true, via: 'password' }, null);
  }

  #saveSessions() {
    const now = this.now();
    for (const [key, session] of this.#sessions) if (session.expires <= now) this.#sessions.delete(key);
    writeJson(this.sessionFile, Object.fromEntries(this.#sessions));
  }

  // Only a digest of the cookie is stored, so the file cannot be used to sign in.
  openSession(user, hours) {
    const token = crypto.randomBytes(32).toString('base64url');
    this.#sessions.set(digest(token), { ...user, expires: this.now() + (hours ?? 24) * HOUR });
    this.#saveSessions();
    return this.cookie(COOKIE, token, hours && hours * 3600);
  }

  closeSessions(via) {
    for (const [key, session] of this.#sessions) if (session.via === via) this.#sessions.delete(key);
    this.#saveSessions();
  }

  signOut(request) {
    const token = readCookie(request, COOKIE);
    if (token && this.#sessions.delete(digest(token))) this.#saveSessions();
    return this.cookie(COOKIE, '', 0);
  }

  cookie(name, value, maxAge) {
    return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax${this.config.secure ? '; Secure' : ''}${maxAge === null || maxAge === undefined ? '' : `; Max-Age=${maxAge}`}`;
  }
}
