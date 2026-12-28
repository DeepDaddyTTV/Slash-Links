import * as client from 'openid-client';
import { readCookie } from './auth.mjs';
import { UserError } from './errors.mjs';

const COOKIE = 'slash_links_oauth';
const LIFETIME = 10 * 60_000;
const items = text => text.split(',').map(item => item.trim()).filter(Boolean);

export class Oidc {
  #pending = new Map();
  #cached = null;

  constructor(config, settings, auth, log = console.error) { Object.assign(this, { config, settings, auth, log }); }

  get redirectUri() { return `${this.config.origin}/auth/callback`; }
  get enabled() { return this.settings.values.authMethod === 'oidc'; }

  async #provider() {
    const { oidcIssuer, oidcClientId, oidcClientSecret } = this.settings.values;
    const key = JSON.stringify([oidcIssuer, oidcClientId, oidcClientSecret]);
    if (this.#cached?.key === key && this.#cached.until > Date.now()) return this.#cached.provider;
    const execute = this.config.oidcAllowHttp ? [client.allowInsecureRequests] : [];
    const found = await client.discovery(new URL(oidcIssuer), oidcClientId, undefined, client.None(), { execute, timeout: 10 });
    const metadata = found.serverMetadata();
    const methods = metadata.token_endpoint_auth_methods_supported ?? ['client_secret_basic'];
    const authenticate = methods.includes('client_secret_basic') ? client.ClientSecretBasic : client.ClientSecretPost;
    const provider = new client.Configuration(metadata, oidcClientId, undefined, authenticate(oidcClientSecret));
    provider.timeout = 10;
    // Without this the library trusts the connection and skips the signature on the ID token.
    client.enableNonRepudiationChecks(provider);
    for (const apply of execute) apply(provider);
    this.#cached = { key, provider, until: Date.now() + 3_600_000 };
    return provider;
  }

  async begin(next) {
    let provider;
    try { provider = await this.#provider(); }
    catch (error) { this.log(error); throw new UserError(502, 'The sign-in provider could not be reached.'); }
    const now = Date.now();
    for (const [key, entry] of this.#pending) if (entry.until <= now) this.#pending.delete(key);
    if (this.#pending.size >= 1000) this.#pending.delete(this.#pending.keys().next().value);
    const state = client.randomState();
    const nonce = client.randomNonce();
    const verifier = client.randomPKCECodeVerifier();
    this.#pending.set(state, { nonce, verifier, next, until: now + LIFETIME });
    const location = client.buildAuthorizationUrl(provider, {
      redirect_uri: this.redirectUri,
      scope: this.settings.values.oidcScopes,
      code_challenge: await client.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256',
      state, nonce
    }).href;
    return { location, cookie: this.auth.cookie(COOKIE, state, LIFETIME / 1000) };
  }

  async finish(request, url) {
    const state = url.searchParams.get('state') || '';
    const entry = this.#pending.get(state);
    // The cookie ties the answer to the browser that started the sign-in.
    if (!entry || entry.until <= Date.now() || readCookie(request, COOKIE) !== state) throw new UserError(400, 'That sign-in expired. Try again.');
    this.#pending.delete(state);
    let claims;
    try {
      const provider = await this.#provider();
      const current = new URL(this.redirectUri);
      current.search = url.search;
      const tokens = await client.authorizationCodeGrant(provider, current, {
        pkceCodeVerifier: entry.verifier, expectedState: state, expectedNonce: entry.nonce, idTokenExpected: true
      });
      claims = tokens.claims();
      if (provider.serverMetadata().userinfo_endpoint) {
        claims = { ...await client.fetchUserInfo(provider, tokens.access_token, claims.sub), ...claims };
      }
    } catch (error) { this.log(error); throw new UserError(502, 'The provider did not complete the sign-in.'); }
    return { user: this.#authorize(claims), next: entry.next, cookie: this.auth.cookie(COOKIE, '', 0) };
  }

  #authorize(claims) {
    const { oidcAllowedGroups, oidcAllowedEmails, oidcAdminGroup, oidcGroupsClaim } = this.settings.values;
    const groups = [claims[oidcGroupsClaim]].flat().filter(group => typeof group === 'string');
    const allowedGroups = items(oidcAllowedGroups);
    const allowedEmails = items(oidcAllowedEmails).map(email => email.toLowerCase());
    const admin = Boolean(oidcAdminGroup) && groups.includes(oidcAdminGroup);
    const email = typeof claims.email === 'string' && claims.email_verified === true ? claims.email.toLowerCase() : '';
    const allowed = admin || (!allowedGroups.length && !allowedEmails.length)
      || allowedGroups.some(group => groups.includes(group)) || (email && allowedEmails.includes(email));
    if (!allowed) throw new UserError(403, 'Your account is not allowed to use this Slash-Links.');
    const name = [claims.preferred_username, claims.name, claims.email, claims.sub].find(value => typeof value === 'string' && value);
    return { name: name.slice(0, 100), admin, via: 'oauth' };
  }
}
