import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { build } from '../src/main.mjs';

export const origin = 'https://links.example.net';
export const account = { username: 'owner', password: 'correct horse battery' };

export const temporary = t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slash-links-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

export async function start(t, { env = {}, setup = true, dataDir = temporary(t), network, port = 0 } = {}) {
  const logged = [];
  const app = await build({ BASE_URL: origin, DATA_DIR: dataDir, ...env }, error => logged.push(error), network);
  await new Promise(resolve => app.server.listen(port, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { app.server.close(resolve); app.server.closeAllConnections(); }));
  const state = { cookie: '' };
  const send = (method, url, { host = new URL(app.config.origin).host, body, cookie = state.cookie, headers = {} } = {}) => new Promise((resolve, reject) => {
    const content = body === undefined || typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
    const request = http.request({
      port: app.server.address().port, host: '127.0.0.1', method, path: url,
      headers: { host, ...(cookie ? { cookie } : {}), ...(content === undefined ? {} : { 'content-length': Buffer.byteLength(content) }), ...(method === 'GET' ? {} : { origin: app.config.origin, 'content-type': 'application/json' }), ...headers }
    }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk)).on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let data = null;
        try { data = JSON.parse(text); } catch { /* A page. */ }
        resolve({ status: response.statusCode, headers: response.headers, text, body: data, cookies: (response.headers['set-cookie'] ?? []).map(value => value.split(';')[0]) });
      });
    });
    request.on('error', reject);
    request.end(content);
  });
  if (setup) state.cookie = (await send('POST', '/api/setup', { body: account })).cookies[0];
  const page = { accept: 'text/html' };
  return {
    ...app, dataDir, logged, state, send,
    get: (url, options = {}) => send('GET', url, { ...options, headers: { ...page, ...options.headers } }),
    open: (url, options = {}) => send('GET', url, { host: app.settings.values.shortHost, cookie: '', ...options })
  };
}
export const link = (alias, target = 'https://photos.example.net/a?b=C#d', name = 'Photos') => ({ name, alias, target });
