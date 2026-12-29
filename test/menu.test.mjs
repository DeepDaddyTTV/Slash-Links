import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { opensToTheRight } from '../web/menu.js';
import { start } from './helpers.mjs';

const MENU = 320;
const left = (buttonLeft, buttonRight) => opensToTheRight(buttonRight, MENU) ? buttonLeft : buttonRight - MENU;

test('the Add link menu stays inside the window', () => {
  // Measured button positions: below the title on a phone, beside it in wider windows.
  for (const [width, from, to] of [[390, 16, 111], [520, 409, 504], [700, 589, 684], [760, 649, 744], [1280, 1081, 1176]]) {
    const at = left(from, to);
    assert.ok(at >= 16 && at + MENU <= width - 16, `${width}px: ${at} to ${at + MENU}`);
  }
});

test('every script that a page script loads is served', async t => {
  const app = await start(t);
  for (const name of ['links.js', 'settings.js', 'sign.js']) {
    const source = fs.readFileSync(new URL(`../web/${name}`, import.meta.url), 'utf8');
    for (const [, file] of source.matchAll(/from '\.\/([^']+)'/g)) assert.equal((await app.send('GET', `/assets/${file}`)).status, 200, file);
  }
});
