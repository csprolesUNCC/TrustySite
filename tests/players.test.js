// The Players page (scripts/core/players.js, utils/players.js): what a search and a page can be, the endpoint's
// checks before the database, and that names around the site lead to profiles.
import './setup-env.js'; // first, before anything that reads process.env
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PLAYERS, cleanPage, cleanQuery, escapeRegex, matches } from '../scripts/core/players.js';
import { USERNAME_MAX } from '../scripts/core/username.js';
import playersApi from '../utils/players.js';

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('a search is the start of a name, trimmed', () => {
  assert.equal(PLAYERS.queryMax, USERNAME_MAX);
  assert.equal(cleanQuery('  hay '), 'hay');
  assert.equal(cleanQuery(''), null);
  assert.equal(cleanQuery('   '), null);
  assert.equal(cleanQuery('x'.repeat(USERNAME_MAX)), 'x'.repeat(USERNAME_MAX));
  assert.equal(cleanQuery('x'.repeat(USERNAME_MAX + 1)), null);
  for (const bad of [null, undefined, 7, ['hay'], { $ne: null }]) assert.equal(cleanQuery(bad), null);
});

test('a page of everyone is a small whole number', () => {
  assert.equal(cleanPage(undefined), 0);
  assert.equal(cleanPage(''), 0);
  assert.equal(cleanPage('0'), 0);
  assert.equal(cleanPage('3'), 3);
  assert.equal(cleanPage(String(PLAYERS.maxPage)), PLAYERS.maxPage);
  for (const bad of [String(PLAYERS.maxPage + 1), '-1', '1.5', '1e3', 'two', ['1'], { $gt: 0 }, 2]) assert.equal(cleanPage(bad), null, JSON.stringify(bad));
});

test('a search finds names by their start, whatever the capitals, and never runs as a pattern', () => {
  assert.ok(matches('HayHound', 'hay'));
  assert.ok(!matches('hayhound', 'hound'));
  assert.ok(!matches(null, 'a'));
  const pattern = new RegExp(`^${escapeRegex('a.b*(c)')}`, 'i');
  assert.ok(pattern.test('A.B*(C)d'));
  assert.ok(!pattern.test('axbbbc'));
});

function call({ method = 'GET', query = {} } = {}) {
  const res = {
    statusCode: 0, headers: {}, body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(code) { this.statusCode = code; return this; },
    json(b) { this.body = b; return this; },
  };
  return Promise.resolve(playersApi({ method, query: { action: 'players', ...query }, headers: {} }, res)).then(() => res);
}

test('the endpoint turns away junk before touching the database', async () => {
  assert.equal((await call({ method: 'POST' })).statusCode, 405);
  assert.equal((await call({ query: { page: '-1' } })).statusCode, 400);
  assert.equal((await call({ query: { page: { $gt: 0 } } })).statusCode, 400);
  assert.equal((await call({ query: { q: { $ne: null } } })).statusCode, 400);
  assert.equal((await call({ query: { q: ['a', 'b'] } })).statusCode, 400);
  const empty = await call({ query: { q: '   ' } });
  assert.equal(empty.statusCode, 200);
  assert.deepEqual(empty.body, { names: [] });
});

test('the API never sends an email or an account id', () => {
  const source = read('utils/players.js');
  assert.ok(!/email/.test(source.replace(/^\s*\/\/.*$/gm, '')), 'utils/players.js mentions email');
  assert.match(source, /deletedAt: \{ \$exists: false \}/);
  assert.match(source, /isHouse/);
});

test('the Players page is in the nav, the footer and the sitemap, and is reached from boards and profiles', () => {
  const site = read('scripts/core/site.js');
  assert.match(site, /href: '\/pages\/players\.html', label: 'Players'/);
  assert.match(site, /\['Players', '\/pages\/players\.html'\]/);
  assert.match(read('sitemap.xml'), /https:\/\/trustydahorse\.com\/pages\/players\.html/);
  assert.match(read('pages/leaderboard.html'), /href="\/pages\/players\.html"/);
  assert.match(read('pages/profile.html'), /href="\/pages\/players\.html"/);
});

test('people at the tables and in Fever rooms link to their profiles, in a new tab', () => {
  for (const page of ['casino', 'poker', 'craps', 'fever']) {
    assert.match(read(`pages/games/${page}.html`), /nameLink\(p\.name, \{ newTab: true/, page);
  }
});
