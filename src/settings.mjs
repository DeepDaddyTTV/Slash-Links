import path from 'node:path';
import { readVariable } from './config.mjs';
import { ConfigError, UserError } from './errors.mjs';
import { readJson, writeJson } from './files.mjs';

export const ALIAS = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

const text = (max, required = false) => value => {
  if (typeof value !== 'string') throw 'must be text';
  const clean = value.trim();
  if (required && !clean) throw 'cannot be empty';
  if (clean.length > max || /[\x00-\x1f\x7f]/.test(clean)) throw `must be plain text of up to ${max} characters`;
  return clean;
};
const choice = (...options) => value => {
  if (!options.includes(value)) throw `must be one of: ${options.join(', ')}`;
  return value;
};
const boolean = value => {
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  throw 'must be true or false';
};
const color = value => {
  if (value === '') return '';
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value.trim())) throw 'must be a color such as #0A6E52';
  return value.trim().toUpperCase();
};
const hostName = value => {
  const clean = text(253, true)(value).toLowerCase();
  if (!clean.split('.').every(label => LABEL.test(label))) throw 'must be a name such as go';
  return clean;
};
const alias = value => {
  const clean = text(50, true)(value).toLowerCase();
  if (!ALIAS.test(clean)) throw 'must be 1 to 50 letters, numbers or hyphens';
  return clean;
};
const issuer = value => {
  const clean = text(500)(value);
  if (!clean) return '';
  let url;
  try { url = new URL(clean); } catch { throw 'must be a full address'; }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw 'must be a full address';
  return clean;
};
const list = value => text(1000)(value).split(',').map(item => item.trim()).filter(Boolean).join(', ');

// One entry per setting: page, container variable, label, default value and check.
const define = (page, env, label, initial, check, extra) => ({ page, env, label, initial, check, ...extra });
export const SETTINGS = {
  shortHost: define('general', 'SHORT_HOST', 'Short address', 'go', hostName),
  dashboardAlias: define('general', 'DASHBOARD_ALIAS', 'Dashboard shortcut', 'go', alias),
  notFound: define('general', 'NOT_FOUND', 'When a shortcut is not found', 'offer', choice('offer', 'page')),

  authMethod: define('login', 'AUTH_METHOD', 'How people sign in', 'forms', choice('forms', 'oidc', 'external')),
  authRequired: define('login', 'AUTH_REQUIRED', 'Sign-in required', 'enabled', choice('enabled', 'disabled_for_local')),
  listRequiresLogin: define('login', 'LIST_REQUIRES_LOGIN', 'Seeing the list needs a sign-in', true, boolean),
  redirectsRequireLogin: define('login', 'REDIRECTS_REQUIRE_LOGIN', 'Following a shortcut needs a sign-in', false, boolean),
  oidcName: define('login', 'OIDC_NAME', 'Button label', 'OAuth', text(60, true)),
  oidcIssuer: define('login', 'OIDC_ISSUER', 'Issuer address', '', issuer),
  oidcClientId: define('login', 'OIDC_CLIENT_ID', 'Client ID', '', text(300)),
  oidcClientSecret: define('login', 'OIDC_CLIENT_SECRET', 'Client secret', '', text(1000), { secret: true }),
  oidcScopes: define('login', 'OIDC_SCOPES', 'Scopes', 'openid profile email', text(300, true)),
  oidcGroupsClaim: define('login', 'OIDC_GROUPS_CLAIM', 'Groups claim', 'groups', text(100, true)),
  oidcAllowedGroups: define('login', 'OIDC_ALLOWED_GROUPS', 'Allowed groups', '', list),
  oidcAllowedEmails: define('login', 'OIDC_ALLOWED_EMAILS', 'Allowed email addresses', '', list),
  oidcAdminGroup: define('login', 'OIDC_ADMIN_GROUP', 'Admin group', '', text(200)),

  appName: define('appearance', 'APP_NAME', 'Name', 'Slash-Links', text(60, true)),
  tagline: define('appearance', 'TAGLINE', 'Tagline', '', text(140)),
  theme: define('appearance', 'THEME', 'Starting theme', 'dark', choice('auto', 'light', 'dark')),
  lightAccent: define('appearance', 'ACCENT_COLOR', 'Accent', '', color),
  lightBackground: define('appearance', 'BACKGROUND_COLOR', 'Background', '', color),
  lightPanel: define('appearance', 'PANEL_COLOR', 'Panel', '', color),
  lightText: define('appearance', 'TEXT_COLOR', 'Text', '', color),
  lightBorder: define('appearance', 'BORDER_COLOR', 'Border', '', color),
  darkAccent: define('appearance', 'DARK_ACCENT_COLOR', 'Accent', '', color),
  darkBackground: define('appearance', 'DARK_BACKGROUND_COLOR', 'Background', '', color),
  darkPanel: define('appearance', 'DARK_PANEL_COLOR', 'Panel', '', color),
  darkText: define('appearance', 'DARK_TEXT_COLOR', 'Text', '', color),
  darkBorder: define('appearance', 'DARK_BORDER_COLOR', 'Border', '', color)
};

export class Settings {
  #saved; #env = {}; #values;

  constructor(config, env = {}) {
    this.config = config;
    this.file = path.join(config.dataDir, 'settings.json');
    for (const [key, setting] of Object.entries(SETTINGS)) {
      const value = readVariable(env, setting.env);
      if (value === undefined) continue;
      try { this.#env[key] = setting.check(value); }
      catch (reason) { if (typeof reason !== 'string') throw reason; throw new ConfigError(`${setting.env} ${reason}.`); }
    }
    let saved;
    try { saved = readJson(this.file, {}); } catch { throw new ConfigError(`${this.file} could not be read. Fix it, or remove it to go back to the defaults.`); }
    this.#saved = {};
    for (const [key, value] of Object.entries(saved ?? {})) {
      if (!SETTINGS[key]) continue;
      try { this.#saved[key] = SETTINGS[key].check(value); }
      catch { throw new ConfigError(`${this.file} has a bad value for ${key}.`); }
    }
    this.#values = this.#merge(this.#saved);
    const problem = this.#problem(this.#values);
    if (problem) throw new ConfigError(problem);
  }

  #merge(saved) {
    const defaults = Object.fromEntries(Object.entries(SETTINGS).map(([key, setting]) => [key, setting.initial]));
    return Object.freeze({ ...defaults, ...saved, ...this.#env });
  }

  #problem(values) {
    if (values.shortHost === this.config.managerHost) return 'The short address and the manager address need different names.';
    if (values.authMethod === 'oidc' && !(values.oidcIssuer && values.oidcClientId && values.oidcClientSecret)) {
      return 'OAuth needs an issuer address, a client ID and a client secret.';
    }
    if (values.oidcIssuer.startsWith('http:') && !this.config.oidcAllowHttp) {
      return 'The OAuth issuer address must start with https://. Set OIDC_ALLOW_HTTP=true to allow http on a private network.';
    }
    return null;
  }

  get values() { return this.#values; }
  isLocked(key) { return key in this.#env; }

  // What the settings pages may see. Secrets are only reported as set or not set.
  describe() {
    return Object.fromEntries(Object.entries(SETTINGS).map(([key, setting]) => [key, {
      value: setting.secret ? '' : this.#values[key],
      ...(setting.secret ? { isSet: Boolean(this.#values[key]) } : {}),
      variable: setting.env,
      locked: this.isLocked(key)
    }]));
  }

  // Returns the keys whose value changed. `review` can refuse the new values before they are saved.
  update(changes, review = () => {}) {
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new UserError(400, 'Send the settings as an object.');
    const saved = { ...this.#saved };
    for (const [key, value] of Object.entries(changes)) {
      const setting = Object.hasOwn(SETTINGS, key) ? SETTINGS[key] : null;
      if (!setting) throw new UserError(400, 'That setting does not exist.');
      if (this.isLocked(key)) throw new UserError(409, `${setting.label} is set by the container with ${setting.env}.`);
      if (setting.secret && value === '') continue; // Left blank: keep the current secret.
      try { saved[key] = setting.check(value); }
      catch (reason) { if (typeof reason !== 'string') throw reason; throw new UserError(400, `${setting.label} ${reason}.`); }
    }
    const next = this.#merge(saved);
    const problem = this.#problem(next);
    if (problem) throw new UserError(400, problem);
    review(next);
    const changed = Object.keys(SETTINGS).filter(key => next[key] !== this.#values[key]);
    writeJson(this.file, saved);
    this.#saved = saved;
    this.#values = next;
    return changed;
  }
}
