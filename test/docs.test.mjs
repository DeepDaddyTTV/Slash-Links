import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { SETTINGS } from '../src/settings.mjs';
import { DEFAULTS } from '../src/theme.mjs';

const docs = new URL('../docs/', import.meta.url);
const wiki = fs.readFileSync(new URL('settings.md', docs), 'utf8');

test('the wiki lists every variable with its real default', () => {
  for (const [key, { env, initial }] of Object.entries(SETTINGS)) {
    const row = wiki.split('\n').find(line => line.startsWith(`| \`${env}\` |`));
    assert.ok(row, `${env} is missing`);
    const color = key.match(/^(light|dark)([A-Z]\w+)$/);
    const value = color ? DEFAULTS[color[1]][color[2]] : String(initial);
    assert.ok(row.endsWith(value ? `| \`${value}\` |` : '| Empty |'), `${env} has the wrong default: ${row}`);
  }
  const source = fs.readFileSync(new URL('../src/config.mjs', import.meta.url), 'utf8');
  for (const [, name] of source.matchAll(/readVariable\(env, '(\w+)'\)/g)) assert.ok(wiki.includes(`| \`${name}\` |`), `${name} is missing`);
});

test('wiki links lead to pages that exist', () => {
  const pages = fs.readdirSync(docs).filter(name => name.endsWith('.md'));
  const nav = fs.readFileSync(new URL('_data/nav.yml', docs), 'utf8');
  for (const page of pages) {
    const text = fs.readFileSync(new URL(page, docs), 'utf8');
    for (const [, target] of text.matchAll(/\]\(([\w-]+)\.html\)/g)) assert.ok(pages.includes(`${target}.md`), `${page} links to ${target}`);
    if (page !== 'index.md') assert.ok(nav.includes(`/${page.replace('.md', '.html')}`), `${page} is not in the menu`);
  }
});

test('the setup we hand out never lets Docker pick a network range', () => {
  const read = name => fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
  for (const name of ['compose.yaml', 'README.md', 'docs/install.md']) {
    const text = read(name);
    assert.equal(text.match(/^ {4}image: /gm).length, text.match(/^ {4}network_mode: bridge/gm)?.length, name);
  }
  assert.match(read('docs/network.md'), /networks:\n {2}proxy:\n {4}external: true/);
});

test('the wiki has the colors and fonts of the app, and starts dark', () => {
  const css = fs.readFileSync(new URL('assets/wiki.css', docs), 'utf8');
  const colors = block => Object.fromEntries(Object.keys(DEFAULTS.dark).map(part => [part, block.match(new RegExp(`--${part.toLowerCase()}:(#\\w{6})`))?.[1]]));
  assert.deepEqual(colors(css.match(/^:root\{color-scheme:dark;[^}]+/m)[0]), DEFAULTS.dark);
  assert.deepEqual(colors(css.match(/^:root\[data-theme=light\]\{color-scheme:light;[^}]+/m)[0]), DEFAULTS.light);
  const fonts = [...css.matchAll(/url\("(fonts\/[^"]+)"\)/g)].map(([, file]) => file);
  assert.equal(fonts.length, 4);
  for (const file of fonts) assert.deepEqual(fs.readFileSync(new URL(`assets/${file}`, docs)), fs.readFileSync(new URL(`../web/${file}`, import.meta.url)), file);
});

test('the readme pictures and files it links to exist', () => {
  const readme = fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const targets = [...readme.matchAll(/src="([^"]+)"|\]\(([^)]+)\)/g)].map(([, picture, link]) => picture ?? link);
  const files = targets.filter(target => !target.startsWith('https://'));
  assert.ok(files.includes('docs/assets/banner.png'));
  for (const file of files) assert.ok(fs.existsSync(new URL(`../${file}`, import.meta.url)), file);
});
