import fs from 'node:fs';
import net from 'node:net';
import { ConfigError } from './errors.mjs';

// NAME_FILE lets Docker secrets supply a value without it appearing in the environment.
export function readVariable(env, name) {
  const file = env[`${name}_FILE`];
  if (env[name] && file) throw new ConfigError(`Set ${name} or ${name}_FILE, not both.`);
  if (file) {
    try { return fs.readFileSync(file, 'utf8').trim(); }
    catch { throw new ConfigError(`${name}_FILE could not be read.`); }
  }
  return env[name]?.trim() || undefined;
}

function addressList(text = '') {
  const list = new net.BlockList();
  for (const item of text.split(',').map(value => value.trim()).filter(Boolean)) {
    const [address, prefix] = item.split('/');
    const family = net.isIP(address);
    const bits = family === 6 ? 128 : 32;
    if (!family || (prefix !== undefined && (!/^\d+$/.test(prefix) || Number(prefix) > bits))) {
      throw new ConfigError('TRUSTED_PROXIES must be a list of addresses such as 172.18.0.2 or 172.18.0.0/16');
    }
    list.addSubnet(address, prefix === undefined ? bits : Number(prefix), `ipv${family}`);
  }
  return list;
}

// Values that only make sense for the container itself. Everything else is in settings.mjs.
export function loadConfig(env = process.env) {
  const base = readVariable(env, 'BASE_URL');
  if (!base) throw new ConfigError('Set BASE_URL to the address of the link manager, such as https://links.example.net');
  let url;
  try { url = new URL(base); } catch { throw new ConfigError('BASE_URL must be a full address, such as https://links.example.net'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    throw new ConfigError('BASE_URL must be an http or https address with no path, such as https://links.example.net');
  }

  const portText = readVariable(env, 'PORT') ?? '8787';
  const port = Number(portText);
  if (!/^\d+$/.test(portText) || port > 65535) throw new ConfigError('PORT must be a number from 0 to 65535.');

  const username = readVariable(env, 'ADMIN_USERNAME');
  const password = readVariable(env, 'ADMIN_PASSWORD');
  if (Boolean(username) !== Boolean(password)) throw new ConfigError('Set ADMIN_USERNAME and ADMIN_PASSWORD together.');

  const apiToken = readVariable(env, 'API_TOKEN');
  if (apiToken && !/^[\x21-\x7e]{32,200}$/.test(apiToken)) throw new ConfigError('API_TOKEN must be 32 to 200 letters, numbers or symbols. Make one with: openssl rand -hex 32');
  const apiTokenAccess = readVariable(env, 'API_TOKEN_ACCESS') ?? 'links';
  if (!['links', 'admin'].includes(apiTokenAccess)) throw new ConfigError('API_TOKEN_ACCESS must be links or admin.');

  const allowHttp = readVariable(env, 'OIDC_ALLOW_HTTP') ?? 'false';
  if (!['true', 'false'].includes(allowHttp)) throw new ConfigError('OIDC_ALLOW_HTTP must be true or false.');

  return Object.freeze({
    origin: url.origin,
    managerHost: url.hostname,
    secure: url.protocol === 'https:',
    port,
    dataDir: readVariable(env, 'DATA_DIR') ?? '/data',
    trustedProxies: addressList(readVariable(env, 'TRUSTED_PROXIES')),
    oidcAllowHttp: allowHttp === 'true',
    admin: username ? { username, password } : null,
    apiToken: apiToken ?? null,
    apiTokenAccess
  });
}
