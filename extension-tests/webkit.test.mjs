// Runs the extension in WebKit, the engine Safari uses. Needs macOS with Xcode.
// Every site is answered by a local proxy, which also records what each search engine would have received.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startProxy } from './webkit/proxy.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const extension = path.join(here, '../Extension');
const options = { skip: process.platform !== 'darwin' && 'needs macOS', concurrency: true };
const open = 'https://links.example.net/open/';
const config = { word: 'go', open, engines: ['google', 'bing', 'duckduckgo', 'yahoo', 'ecosia', 'brave'] };
const searches = ['https://www.google.com/search?client=safari&q=', 'https://www.bing.com/search?q=', 'https://duckduckgo.com/?q=',
  'https://search.yahoo.com/search?p=', 'https://www.ecosia.org/search?method=index&q=', 'https://search.brave.com/search?q='];
let folder, tool, count = 0;

before(() => {
  if (options.skip) return;
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'webkit-check-'));
  tool = path.join(folder, 'webkit-check');
  const link = ['-sectcreate', '__TEXT', '__info_plist', path.join(here, 'webkit/Info.plist')].flatMap(item => ['-Xlinker', item]);
  execFileSync('xcrun', ['swiftc', '-swift-version', '5', '-parse-as-library', path.join(here, 'webkit/main.swift'), ...link, '-o', tool]);
});
after(() => { if (folder) fs.rmSync(folder, { recursive: true }); });

const file = value => {
  const name = path.join(folder, `config-${++count}.json`);
  fs.writeFileSync(name, JSON.stringify(value));
  return name;
};
async function browse(urls, { settings = config, from = extension } = {}) {
  const proxy = await startProxy();
  try {
    const child = spawn(tool, [from, String(proxy.port), file(settings), ...urls], { stdio: ['ignore', 'pipe', 'inherit'] });
    let output = '';
    child.stdout.on('data', data => { output += data; });
    assert.equal(await new Promise(resolve => child.on('close', resolve)), 0);
    const { errors, results } = JSON.parse(output);
    assert.deepEqual(errors, []);
    return { final: results.map(result => result.final), requests: proxy.requests };
  } finally { proxy.close(); }
}
const without = names => {
  const copy = fs.mkdtempSync(path.join(folder, 'copy-'));
  fs.cpSync(extension, copy, { recursive: true });
  for (const [name, change] of Object.entries(names)) fs.writeFileSync(path.join(copy, name), change(fs.readFileSync(path.join(copy, name), 'utf8')));
  return copy;
};

test('in Safari\'s engine', options, async t => {
  await Promise.all([
    t.test('a shortcut opens and never reaches the search engine', async () => {
      const { final, requests } = await browse(searches.flatMap(url => [`${url}go%2Fphotos`, `${url}go%2fphotos&x=1`, `${url}go/photos`, `${url}Go%2FPhotos`]));
      assert.deepEqual([...new Set(final.map(url => url.toLowerCase()))], [`${open}photos`]);
      assert.deepEqual(requests.filter(url => !url.startsWith(open)), []);
    }),
    t.test('ordinary searches are left alone', async () => {
      const urls = [`${searches[0]}cats`, `${searches[0]}go%2Fphotos+album`, `${searches[2]}lego%2Fcity`, `${searches[1]}photos`];
      assert.deepEqual((await browse(urls)).final, urls);
    }),
    t.test('the fallback opens a shortcut when the rules are missing', async () => {
      const from = without({ 'background.js': text => text.replace('addRules: wanted', 'addRules: []') });
      assert.deepEqual((await browse([`${searches[0]}go%2Fphotos`], { from })).final, [`${open}photos`]);
    }),
    t.test('nothing happens before the app is connected', async () => {
      const urls = [`${searches[0]}go%2Fphotos`];
      assert.deepEqual((await browse(urls, { settings: null })).final, urls);
    }),
    t.test('a changed server and short word are picked up while Safari is in use', async () => {
      const next = file({ ...config, word: 'at', open: 'http://192.0.2.10:8787/open/' });
      const { final } = await browse([`wait:${next}`, `${searches[0]}at%2Fphotos`, `${searches[0]}go%2Fphotos`]);
      assert.deepEqual(final, ['http://192.0.2.10:8787/open/photos', `${searches[0]}go%2Fphotos`]);
    })
  ]);
});
