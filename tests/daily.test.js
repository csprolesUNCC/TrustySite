// The Daily Games board (scripts/games/daily-games.js, utils/daily.js): reading share text, the checks that turn away
// made-up grids and old puzzles, ranking, flags, stats, and the API's input checks before any database.
import './setup-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import jwt from 'jsonwebtoken';
import {
  GAMES, KRILLION, RNGDLE, MINUTE_CRYPTIC, detail, parseShare, dayOfPuzzle, puzzleOn, postableDays, rankOf, describe, places, flagsFor, statsFor, cleanResult, krillionScore,
} from '../scripts/games/daily-games.js';
import daily from '../utils/daily.js';

const TODAY = '2026-11-23';
const n = (game) => puzzleOn(game, TODAY);

test('puzzle numbers line up with their days', () => {
  assert.equal(dayOfPuzzle('wordle', 1000), '2024-03-15');
  assert.equal(dayOfPuzzle('connections', 1), '2023-06-12');
  assert.equal(dayOfPuzzle('krillion', 1), '2026-07-16');
  assert.equal(dayOfPuzzle('krillion', 94), '2026-10-17');
  for (const game of Object.keys(GAMES).filter((g) => GAMES[g].first)) assert.equal(dayOfPuzzle(game, n(game)), TODAY);
  assert.equal(puzzleOn('rngdle', TODAY), null);
  assert.deepEqual(postableDays(TODAY), ['2026-11-22', '2026-11-23', '2026-11-24']);
});

test('Wordle: reads the score and grid, in every color scheme', () => {
  const read = parseShare(`Wordle ${n('wordle').toLocaleString('en-US')} 3/6*\n\n⬛🟨⬛⬛⬛\n🟩🟩⬛🟨⬛\n🟩🟩🟩🟩🟩\n`, TODAY);
  assert.deepEqual(read, { game: 'wordle', n: n('wordle'), day: TODAY, result: { guesses: 3, hard: true, grid: ['apaaa', 'ccapa', 'ccccc'] } });
  const contrast = parseShare(`Wordle ${n('wordle')} 2/6\n\n⬜🟦⬜⬜🟧\n🟧🟧🟧🟧🟧`, TODAY);
  assert.deepEqual(contrast.result.grid, ['apaac', 'ccccc']);
  const lost = parseShare(`Wordle ${n('wordle')} X/6\n${'⬛🟨⬛⬛⬛\n'.repeat(6)}`, TODAY);
  assert.equal(lost.result.guesses, null);
  assert.equal(describe('wordle', lost.result), 'X/6');
});

test('Wordle: a grid that doesn’t match its score is turned away', () => {
  const bad = [
    `Wordle ${n('wordle')} 2/6\n⬛🟨⬛⬛⬛\n🟩🟩⬛🟨⬛\n🟩🟩🟩🟩🟩`, // 3 rows for 2/6
    `Wordle ${n('wordle')} 3/6\n🟩🟩🟩🟩🟩\n🟩🟩⬛🟨⬛\n🟩🟩🟩🟩🟩`, // solved before the end
    `Wordle ${n('wordle')} 2/6\n⬛🟨⬛⬛⬛\n🟩🟩⬛🟨⬛`, // never solved
    `Wordle ${n('wordle')} X/6\n${'⬛🟨⬛⬛⬛\n'.repeat(5)}🟩🟩🟩🟩🟩`, // solved but X
    `Wordle ${n('wordle')} 3/6`, // no grid at all
  ];
  for (const text of bad) assert.ok(parseShare(text, TODAY).error, text);
});

test('Connections: wins, mistakes and losses', () => {
  const win = parseShare(`Connections\nPuzzle #${n('connections').toLocaleString('en-US')}\n🟨🟨🟨🟨\n🟩🟦🟩🟩\n🟩🟩🟩🟩\n🟦🟦🟦🟦\n🟪🟪🟪🟪`, TODAY);
  assert.deepEqual(win.result, { won: true, mistakes: 1, found: 4, grid: ['yyyy', 'gbgg', 'gggg', 'bbbb', 'pppp'] });
  assert.equal(describe('connections', win.result), '1 mistake');
  const perfect = parseShare(`Connections\nPuzzle #${n('connections')}\n🟪🟪🟪🟪\n🟦🟦🟦🟦\n🟩🟩🟩🟩\n🟨🟨🟨🟨`, TODAY);
  assert.equal(describe('connections', perfect.result), 'Perfect');
  const lost = parseShare(`Connections\nPuzzle #${n('connections')}\n🟨🟨🟨🟨\n🟩🟦🟩🟩\n🟩🟦🟩🟩\n🟪🟦🟩🟩\n🟩🟦🟪🟩`, TODAY);
  assert.deepEqual([lost.result.won, lost.result.found, lost.result.mistakes], [false, 1, 4]);
  assert.ok(rankOf('connections', lost.result) > rankOf('connections', { won: true, mistakes: 3 }));
  // The same group found twice, or a game that went on after the fourth mistake
  assert.ok(parseShare(`Connections\nPuzzle #${n('connections')}\n🟨🟨🟨🟨\n🟨🟨🟨🟨\n🟦🟦🟦🟦\n🟪🟪🟪🟪`, TODAY).error);
  assert.ok(parseShare(`Connections\nPuzzle #${n('connections')}\n${'🟩🟦🟩🟩\n'.repeat(4)}🟨🟨🟨🟨`, TODAY).error);
});

test('Krillion: real share text from krillion.io', () => {
  // Pasted straight from the game (a 28th percentile dive).
  const real = 'Krillion #130 🦐\n245\n\n🐟🐟🐟🐟🐟🏮🫧';
  assert.deepEqual(parseShare(real, '2026-11-22'), { game: 'krillion', n: 130, day: '2026-11-22', result: { score: 245, grid: ['3333351'] } });
  assert.ok(parseShare(real.replace('245', '400'), '2026-11-22').error); // the score edited, the emoji not
});

test('RNGdle: real share text from rngdle.com, counted for the day it’s posted', () => {
  const real = 'RNGdle 🎲 805393\n\n⬜ COMMON • Bottom 7.5%\n\n⬜ 🏞️ Hills\n⬜ 🐫 Dunes\n⬜ 🦘 Hopscotch\n+8 more\n\n2,831 EP\nhttps://rngdle.com';
  const read = parseShare(real, TODAY);
  assert.deepEqual(read, { game: 'rngdle', n: null, day: TODAY, result: { roll: 805393, ep: 2831, tier: 'COMMON', side: 'Bottom', pct: 7.5, badges: 11 } });
  assert.equal(describe('rngdle', read.result), '2,831 EP');
  assert.equal(detail('rngdle', read.result), '🎲 805,393 · Common · Bottom\u00a07.5% · 11 badges');
  assert.deepEqual(cleanResult('rngdle', read.result), read.result);
  assert.ok(rankOf('rngdle', { ep: 5000 }) < rankOf('rngdle', { ep: 2831 }));
  // What a desktop browser copies: no rarity line
  const desktop = 'RNGdle 🎲 805393\n\n⬜ 🏞️ Hills\n⬜ 🐫 Dunes\n⬜ 🦘 Hopscotch\n+8 more\n\n2,831 EP\nhttps://rngdle.com';
  assert.deepEqual(parseShare(desktop, TODAY).result, { roll: 805393, ep: 2831, tier: null, side: null, pct: null, badges: 11 });
  assert.equal(detail('rngdle', parseShare(desktop, TODAY).result), '🎲 805,393 · 11 badges');
  assert.deepEqual(cleanResult('rngdle', parseShare(desktop, TODAY).result), parseShare(desktop, TODAY).result);
  assert.deepEqual(flagsFor('rngdle', parseShare(desktop, TODAY).result), []);
  // The rarity without its percentage
  assert.equal(parseShare(desktop.replace('\n\n⬜ 🏞️', '\n\n⬜ RARE\n\n⬜ 🏞️'), TODAY).result.tier, 'RARE');
  assert.equal(parseShare(desktop.replace('\n\n⬜ 🏞️', '\n\n⬜ RARE\n\n⬜ 🏞️'), TODAY).result.badges, 11);
  // A roll past a million, or no EP
  assert.ok(parseShare(real.replace('805393', '1805393'), TODAY).error);
  assert.match(parseShare(real.replace('2,831 EP', ''), TODAY).error, /EP/);
  // Only a roll the site calls 1 in 1,000 or rarer is flagged
  assert.deepEqual(flagsFor('rngdle', read.result), []);
  assert.deepEqual(flagsFor('rngdle', { ...read.result, side: 'Top', pct: 1 }), []);
  assert.equal(flagsFor('rngdle', { ...read.result, side: 'Top', pct: RNGDLE.rare }).length, 1);
  assert.equal(cleanResult('rngdle', { ...read.result, tier: '<b>' }), null);
});

// Built the way minutecryptic.com's own share code builds it (date as "d MMMM, yyyy", the clue in quotes with its
// letter count, a circle per hint and letter, the score line, the link), for that day's real puzzle.
const CRYPTIC_CLUE = '"Unexpectedly, there\'s only the red, orange, yellow, green, indigo and violet left?" (3,2,3,4)';
const cryptic = (row, line, date = '3 December, 2026') => `Minute Cryptic - ${date}\n${CRYPTIC_CLUE}\n${row}\n${line ? `${line}\n` : ''}https://www.minutecryptic.com/?utm_source=share`;

test('Minute Cryptic: share text as the game builds it', () => {
  const DAY = '2026-12-03';
  const none = parseShare(cryptic('🟣'.repeat(14), '🏆 0 hints – 2 under the community par (63,514 solvers so far). Time: 1m 8s.'), DAY);
  assert.deepEqual(none, { game: 'minutecryptic', n: null, day: DAY, result: { help: 0, hints: 0, letters: 0, vsPar: -2, early: false, seconds: 68, grid: ['u'.repeat(14)] } });
  assert.equal(describe('minutecryptic', none.result), 'No hints');
  assert.equal(detail('minutecryptic', none.result), '2 under par · 1m 8s');
  assert.deepEqual(cleanResult('minutecryptic', none.result), none.result);
  // ⚪️ carries a variation selector; a hint, then two letters
  const helped = parseShare(cryptic(`⚪️🟡🟡${'🟣'.repeat(11)}`, '🏋 3 hints – 1 over the community par (63,514 solvers so far). Time: 3m 12s.'), DAY);
  assert.deepEqual(helped.result, { help: 3, hints: 1, letters: 2, vsPar: 1, early: false, seconds: 192, grid: ['hll' + 'u'.repeat(11)] });
  assert.equal(describe('minutecryptic', helped.result), '3 hints');
  assert.equal(detail('minutecryptic', helped.result), '1 over par · 2 letters shown · 3m 12s');
  assert.ok(rankOf('minutecryptic', none.result) < rankOf('minutecryptic', helped.result));
  // Matched par, the early-solver line, the old "I scored" line, no line at all, no time
  assert.equal(parseShare(cryptic(`⚪️⚪️${'🟣'.repeat(12)}`, '🤝 2 hints – matched the community par (812 solvers so far).'), DAY).result.vsPar, 0);
  const early = parseShare(cryptic(`⚪️${'🟣'.repeat(13)}`, '🏁 Early solver! Just 312 people so far – I solved it with 1 hints.'), DAY).result;
  assert.deepEqual([early.vsPar, early.early, early.seconds], [null, true, null]);
  assert.equal(detail('minutecryptic', early), 'Early solver');
  assert.equal(parseShare(cryptic('🟣'.repeat(14), 'I scored: 2 under par'), DAY).result.vsPar, -2);
  assert.equal(parseShare(cryptic('🟣'.repeat(14), null), DAY).result.help, 0);
  // The date is the puzzle's: only yesterday's, today's or tomorrow's go up
  assert.equal(parseShare(cryptic('🟣'.repeat(14), null, '2 December, 2026'), DAY).day, '2026-12-02');
  assert.match(parseShare(cryptic('🟣'.repeat(14), null, '30 November, 2026'), DAY).error, /today’s Minute Cryptic/);
  assert.ok(parseShare(cryptic('🟣'.repeat(14), null, '31 November, 2026'), DAY).error);
});

test('Minute Cryptic: circles that can’t be a real game are turned away', () => {
  const DAY = '2026-12-03';
  const bad = [
    cryptic('🟣'.repeat(10), null), // fewer circles than letters
    cryptic(`🟣⚪️${'🟣'.repeat(12)}`, null), // a used circle after an unused one
    cryptic(`⚪️⚪️⚪️${'🟣'.repeat(11)}`, null), // 3 hints, but the puzzle only offers 2
    cryptic(`⚪️${'🟣'.repeat(13)}`, '🏆 0 hints – 2 under the community par (63,514 solvers so far).'), // the line says 0
    cryptic('🟣'.repeat(14), '🏆 0 hints – 15 under the community par (63,514 solvers so far).'), // a par of 15, with only 14 circles
    cryptic('🟣'.repeat(14), '🏆 0 hints – 2 under the community par (63,514 solvers so far). Time: 9999d.'),
    'Minute Cryptic - 3 December, 2026\n"Some clue" (5)', // no circles
  ];
  for (const text of bad) assert.ok(parseShare(text, DAY).error, text);
  const ok = parseShare(cryptic('🟣'.repeat(14), null), DAY).result;
  assert.equal(cleanResult('minutecryptic', { ...ok, help: 1 }), null);
  assert.equal(cleanResult('minutecryptic', { ...ok, grid: ['<b>'] }), null);
});

test('Minute Cryptic: flags and stats', () => {
  const clean = { help: 0, hints: 0, letters: 0, vsPar: -2, early: false, seconds: 60, grid: ['uuuuu'] };
  assert.deepEqual(flagsFor('minutecryptic', clean, Array(MINUTE_CRYPTIC.clean - 2).fill(clean)), []);
  assert.equal(flagsFor('minutecryptic', clean, Array(MINUTE_CRYPTIC.clean - 1).fill(clean)).length, 1);
  assert.equal(flagsFor('minutecryptic', { ...clean, seconds: 6 }).length, 1);
  assert.deepEqual(flagsFor('minutecryptic', { ...clean, seconds: null }), []);
  const stats = statsFor('minutecryptic', [
    { day: '2026-11-22', result: clean },
    { day: '2026-11-23', result: { ...clean, help: 3, hints: 2, letters: 1, vsPar: 1 } },
  ], TODAY);
  assert.deepEqual(stats, { played: 2, streak: 2, average: 1.5, clean: 1, par: -0.5 });
});

test('Krillion: the score is worked out from the emoji, and has to match a score line', () => {
  const read = parseShare(`Krillion #${n('krillion')} 🦐\n300/700\n🌟🦑🐟🏮⬛🫧🤡`, TODAY);
  assert.deepEqual(read.result, { score: 300, grid: ['6435m12'] });
  assert.equal(describe('krillion', read.result), '300/700');
  // Spaces between the emoji, the row on the header's line, depth in meters
  assert.equal(parseShare(`Krillion #${n('krillion')} 🦐 🌟 🦑 🐟 🏮 ⬛ 🫧 🤡 Top 5%`, TODAY).result.score, 300);
  assert.equal(parseShare(`Krillion #${n('krillion')}\n3,000m deep\n🌟🦑🐟🏮⬛🫧🤡`, TODAY).result.score, 300);
  assert.ok(parseShare(`Krillion #${n('krillion')} 🦐\n650/700\n🌟🦑🐟🏮⬛🫧🤡`, TODAY).error);
  assert.ok(parseShare(`Krillion #${n('krillion')} 🦐\n🌟🦑🐟🏮⬛🫧`, TODAY).error); // 6 prompts
  assert.equal(KRILLION.max, 700);
  assert.equal(krillionScore('6666666'), 700);
});

test('only today’s puzzles (give or take a day) can be posted', () => {
  assert.ok(parseShare(`Wordle ${n('wordle') - 1} 1/6\n🟩🟩🟩🟩🟩`, TODAY).day);
  assert.ok(parseShare(`Wordle ${n('wordle') + 1} 1/6\n🟩🟩🟩🟩🟩`, TODAY).day);
  assert.ok(parseShare(`Wordle ${n('wordle') - 2} 1/6\n🟩🟩🟩🟩🟩`, TODAY).error);
  assert.ok(parseShare(`Wordle ${n('wordle') + 2} 1/6\n🟩🟩🟩🟩🟩`, TODAY).error);
  assert.ok(parseShare('just some words', TODAY).error);
  assert.ok(parseShare({ $ne: null }, TODAY).error);
  assert.ok(parseShare('x'.repeat(5000), TODAY).error);
});

test('ranking: ties share a place', () => {
  assert.deepEqual(places([{ rank: 2 }, { rank: 3 }, { rank: 3 }, { rank: 5 }]), [1, 2, 2, 4]);
  assert.ok(rankOf('krillion', { score: 500 }) < rankOf('krillion', { score: 300 }));
  assert.ok(rankOf('wordle', { guesses: 6 }) < rankOf('wordle', { guesses: null }));
});

test('flags: results that are hard to believe', () => {
  assert.equal(flagsFor('wordle', { guesses: 1 }).length, 1);
  assert.deepEqual(flagsFor('wordle', { guesses: 4 }), []);
  const lucky = Array.from({ length: 12 }, () => ({ guesses: 2 }));
  assert.equal(flagsFor('wordle', { guesses: 3 }, lucky).length, 1);
  const perfect = { won: true, mistakes: 0 };
  assert.deepEqual(flagsFor('connections', perfect, Array(13).fill(perfect)), []);
  assert.equal(flagsFor('connections', perfect, Array(14).fill(perfect)).length, 1);
  assert.equal(flagsFor('krillion', { score: 700 }).length, 1);
  assert.deepEqual(flagsFor('krillion', { score: 420 }, Array(15).fill({ score: 400 })), []);
});

test('stats: streaks run to today or yesterday', () => {
  const entries = ['2026-11-21', '2026-11-22', '2026-11-23', '2026-11-19'].map((day, i) => ({ day, result: { guesses: i + 2, hard: false, grid: [] } }));
  const stats = statsFor('wordle', entries, TODAY);
  assert.equal(stats.played, 4);
  assert.equal(stats.streak, 3);
  assert.equal(stats.average, 3.5);
  assert.equal(statsFor('wordle', entries.slice(0, 2), TODAY).streak, 2); // today not in yet
});

test('cleanResult() only passes results the parser could have made', () => {
  assert.ok(cleanResult('wordle', { guesses: 3, hard: false, grid: ['apaaa', 'ccapa', 'ccccc'] }));
  assert.equal(cleanResult('wordle', { guesses: 3, grid: ['<img>'] }), null);
  assert.equal(cleanResult('krillion', { score: 700, grid: ['1111111'] }), null);
  assert.equal(cleanResult('nope', {}), null);
});

function call(handler, { method = 'GET', query = {}, body, user } = {}) {
  const headers = user ? { cookie: `authToken=${jwt.sign(user, process.env.JWT_SECRET, { algorithm: 'HS256' })}` } : {};
  return new Promise((resolve) => {
    const res = {
      statusCode: 200, headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      status(code) { this.statusCode = code; return this; },
      json(data) { resolve({ status: this.statusCode, data }); return this; },
    };
    handler({ method, query: { action: 'daily', ...query }, body, headers, cookies: {} }, res);
  });
}

test('the API checks what it’s sent before going near the database', async () => {
  const user = { userId: '0123456789abcdef01234567', username: 'tester' };
  assert.equal((await call(daily, { method: 'POST', body: { text: 'Wordle 1 1/6' } })).status, 401);
  assert.equal((await call(daily, { method: 'POST', user, body: { text: { $ne: null } } })).status, 400);
  assert.equal((await call(daily, { method: 'POST', user, body: { text: 'Wordle 5 3/6\n🟩🟩🟩🟩🟩' } })).status, 400);
  assert.equal((await call(daily, { method: 'POST', user, body: { do: 'report', id: { $gt: '' } } })).status, 400);
  assert.equal((await call(daily, { query: { day: { $gt: '' } } })).status, 400);
  assert.equal((await call(daily, { query: { day: '2099-01-01' } })).status, 400);
  assert.equal((await call(daily, { method: 'PUT' })).status, 405);
});

test('the page links every game it says it covers', () => {
  const page = fs.readFileSync(new URL('../pages/daily.html', import.meta.url), 'utf8');
  for (const game of Object.values(GAMES)) assert.match(page, new RegExp(game.name), `${game.name} isn't named on the page`);
});
