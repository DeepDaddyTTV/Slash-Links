import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { loadConfig } from '../src/config.mjs';
import { ConfigError } from '../src/errors.mjs';
import { Settings, SETTINGS } from '../src/settings.mjs';
import { temporary } from './helpers.mjs';

const BASE_URL = 'https://links.example.net';
const load = (t, env = {}, dataDir = temporary(t)) => {
  const all = { BASE_URL, DATA_DIR: dataDir, ...env };
  return new Settings(loadConfig(all), all);
};

test('uses the documented defaults', t => {
  const config = loadConfig({ BASE_URL });
  assert.equal(config.port, 8787);
  assert.equal(config.dataDir, '/data');
  const { values } = load(t);
  assert.equal(values.shortHost, 'go');
  assert.equal(values.authMethod, 'forms');
  assert.equal(values.authRequired, 'enabled');
  assert.equal(values.listRequiresLogin, true);
  assert.equal(values.redirectsRequireLogin, false);
  assert.equal(values.appName, 'Slash-Links');
  assert.equal(values.theme, 'dark');
});

test('rejects bad container values', t => {
  for (const env of [{ BASE_URL: '' }, { BASE_URL: 'links' }, { BASE_URL: 'https://a.test/path' }, { BASE_URL: 'ftp://a.test' },
    { PORT: '70000' }, { PORT: 'x' }, { TRUSTED_PROXIES: 'proxy' }, { TRUSTED_PROXIES: '10.0.0.0/99' }, { ADMIN_USERNAME: 'a' },
    { OIDC_ALLOW_HTTP: 'yes' }, { SHORT_HOST: 'go/' }, { SHORT_HOST: 'links.example.net' }, { REDIRECTS_REQUIRE_LOGIN: 'maybe' },
    { DASHBOARD_ALIAS: '-' }, { ACCENT_COLOR: 'green' }, { ACCENT_COLOR: '#12345g' }, { THEME: 'blue' }, { AUTH_METHOD: 'none' },
    { AUTH_METHOD: 'oidc' }, { AUTH_METHOD: 'oidc', OIDC_ISSUER: 'http://auth.test', OIDC_CLIENT_ID: 'a', OIDC_CLIENT_SECRET: 'b' }]) {
    assert.throws(() => load(t, env), ConfigError, JSON.stringify(env));
  }
});

test('reads a value from a file', t => {
  const file = path.join(temporary(t), 'value');
  fs.writeFileSync(file, 'home\n');
  assert.equal(load(t, { SHORT_HOST_FILE: file }).values.shortHost, 'home');
  assert.throws(() => load(t, { SHORT_HOST: 'go', SHORT_HOST_FILE: file }), ConfigError);
  assert.throws(() => load(t, { SHORT_HOST_FILE: `${file}-missing` }), ConfigError);
});

test('every setting has its own container variable', () => {
  const names = Object.values(SETTINGS).map(setting => setting.env);
  assert.equal(new Set(names).size, names.length);
});

test('saved settings survive a restart, and variables win and lock', t => {
  const dataDir = temporary(t);
  assert.deepEqual(load(t, {}, dataDir).update({ appName: 'Saved', lightAccent: '#abcdef' }), ['appName', 'lightAccent']);
  assert.equal(load(t, {}, dataDir).values.lightAccent, '#ABCDEF');
  const locked = load(t, { APP_NAME: 'From variable' }, dataDir);
  assert.equal(locked.values.appName, 'From variable');
  assert.throws(() => locked.update({ appName: 'x' }), { status: 409 });
  assert.equal(load(t, {}, dataDir).values.appName, 'Saved');
});

test('a damaged settings file stops the start', t => {
  const dataDir = temporary(t);
  for (const text of ['{', '{"theme":"blue"}']) {
    fs.writeFileSync(path.join(dataDir, 'settings.json'), text);
    assert.throws(() => load(t, {}, dataDir), ConfigError);
  }
});
