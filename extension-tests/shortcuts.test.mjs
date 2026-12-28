import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const folder = new URL('../Extension/', import.meta.url);
const context = vm.createContext({ URL });
vm.runInContext(fs.readFileSync(new URL('shortcuts.js', folder), 'utf8'), context);
const { engines, rules, resolve } = context.SlashLinks;
const config = { word: 'go', open: 'https://links.example.net/open/', engines: engines.map(engine => engine.id) };
const search = (engine, query) => `https://${engine.host}${engine.path}?client=safari&${engine.parameter}=${query}&hl=en`;

// What a rule would do, worked out in JavaScript. webkit.test.mjs checks the same in Safari's engine.
const redirect = (address, list) => {
  const found = list.map(rule => [rule, address.match(new RegExp(rule.condition.regexFilter))]).filter(([, match]) => match);
  assert.ok(found.length <= 1, `${address} matches more than one rule`);
  return found.length ? found[0][0].action.redirect.regexSubstitution.replace('\\1', found[0][1][1]) : null;
};

test('every search engine opens a shortcut, in the rules and in the fallback', () => {
  for (const engine of engines) for (const query of ['go%2Fphotos', 'go%2fphotos', 'go/photos', 'GO%2FPhotos']) {
    const address = search(engine, query);
    assert.equal(redirect(address, rules(config)).toLowerCase(), 'https://links.example.net/open/photos', address);
    assert.equal(resolve(address, config), 'https://links.example.net/open/photos', address);
  }
});

test('ordinary searches are left alone', () => {
  const queries = ['go', 'go%2F', 'cats', 'go%2Fphotos+album', 'lego%2Fcity', 'go%2F..', 'go%2Fa%2Fb', 'photos'];
  for (const engine of engines) for (const query of queries) {
    assert.equal(redirect(search(engine, query), rules(config)), null, query);
    assert.equal(resolve(search(engine, query), config), null, query);
  }
  for (const address of ['http://www.google.com/search?q=go%2Fphotos', 'https://example.com/search?q=go%2Fphotos', 'https://www.google.com/maps?q=go%2Fphotos']) {
    assert.equal(redirect(address, rules(config)), null, address);
    assert.equal(resolve(address, config), null, address);
  }
});

test('any short word works, and a dot in it is only a dot', () => {
  const custom = { ...config, word: 'go.home' };
  assert.equal(redirect('https://www.google.com/search?q=go.home%2Fphotos', rules(custom)), 'https://links.example.net/open/photos');
  assert.equal(redirect('https://www.google.com/search?q=goxhome%2Fphotos', rules(custom)), null);
  assert.equal(resolve('https://www.google.com/search?q=Go.Home%2Fphotos', custom), 'https://links.example.net/open/photos');
});

test('search engines that are turned off are ignored', () => {
  const only = { ...config, engines: ['bing'] };
  assert.equal(rules(only).length, 2);
  assert.equal(resolve('https://www.google.com/search?q=go%2Fphotos', only), null);
});

test('nothing happens before the app is connected', () => {
  for (const empty of [null, undefined, {}, { word: 'go' }]) {
    assert.equal(rules(empty).length, 0);
    assert.equal(resolve('https://www.google.com/search?q=go%2Fphotos', empty), null);
  }
});

test('rules only use patterns Safari supports', () => {
  for (const { condition } of rules({ ...config, word: 'my-word.home' })) {
    assert.equal(condition.isUrlFilterCaseSensitive, true);
    assert.doesNotMatch(condition.regexFilter, /\||\{\d|\\[bBdDwWsS]|\(\?[=!<]/, condition.regexFilter);
  }
});

test('the extension only asks for the search engines, and every file it names exists', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', folder), 'utf8'));
  const sites = Array.from(engines, engine => `https://${engine.host}/*`).sort();
  assert.deepEqual([...manifest.host_permissions].sort(), sites);
  assert.deepEqual([...manifest.content_scripts[0].matches].sort(), sites);
  assert.deepEqual(manifest.permissions, ['alarms', 'declarativeNetRequestWithHostAccess', 'nativeMessaging', 'storage']);
  const files = [...manifest.background.scripts, ...manifest.content_scripts[0].js, manifest.action.default_popup, ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon)];
  for (const file of files) assert.ok(fs.existsSync(new URL(file, folder)), file);
});
