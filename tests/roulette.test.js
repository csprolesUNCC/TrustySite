// Trusty Roulette: the rules (scripts/casino/roulette.js) and the game for clicks (utils/solo-roulette-game.js), with
// games kept in memory and the in-memory bank from tools/mock-bank.mjs.
import './setup-env.js'; // first, before anything that reads process.env
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import jwt from 'jsonwebtoken';
import {
  BETS, CHIPS, POCKETS, WHEEL, REDS, MAX_RETURN, SPOTS, isBet, isSpot, colorOf, covers, pays, wins, cleanBets, totalOf, spin, settle,
  callOut, rtp,
} from '../scripts/casino/roulette.js';
import { play, cleanMove, memoryGames } from '../utils/solo-roulette-game.js';
import rouletteApi from '../utils/solo-roulette.js';
import { MAX_RETURN as BANK_MAX, GAMES, LIMITS } from '../utils/bank-rules.js';
import { GAMES as FEED_GAMES, areaOf } from '../scripts/casino/casino-feed.js';
import { mockBank } from '../tools/mock-bank.mjs';

const ME = 'u1';
const on = (n) => () => (n + 0.5) / POCKETS; // a random() that lands the ball on n
const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };

test('a European wheel: 37 pockets, one zero, 18 red and 18 black taking turns', () => {
  assert.equal(WHEEL.length, POCKETS);
  assert.deepEqual([...WHEEL].sort((a, b) => a - b), Array.from({ length: 37 }, (_, n) => n));
  assert.equal(REDS.length, 18);
  assert.equal(WHEEL.filter((n) => colorOf(n) === 'black').length, 18);
  assert.equal(colorOf(0), 'green');
  for (let i = 1; i < WHEEL.length - 1; i++) assert.notEqual(colorOf(WHEEL[i]), colorOf(WHEEL[i + 1]), `${WHEEL[i]} and ${WHEEL[i + 1]}`);
});

test('every spot pays 36 times over what it covers: the zero is the house’s 2.7%', () => {
  const { rtp: back, best, edge } = rtp();
  assert.ok(Math.abs(back - 36 / 37) < 1e-12, String(back));
  assert.ok(Math.abs(best - 36 / 37) < 1e-12, String(best));
  assert.ok(Math.abs(edge - 1 / 37) < 1e-12);
  assert.equal(edge.toFixed(3), '0.027');
  assert.equal(pays('n17'), 36);
  assert.equal(pays('n0'), 36);
  assert.equal(pays('red'), 2);
  assert.equal(pays('dozen2'), 3);
  assert.equal(pays('col1'), 3);
  assert.deepEqual(covers('col1').slice(0, 3), [1, 4, 7]);
  assert.deepEqual(covers('col3').slice(-1), [36]);
  assert.equal(covers('low').length, 18);
  assert.equal(covers('dozen3')[0], 25);
  for (const spot of SPOTS) {
    assert.ok(Number.isInteger(pays(spot)), spot);
    assert.ok(pays(spot) <= MAX_RETURN, spot);
    if (spot !== 'n0') assert.equal(wins(spot, 0), false, `${spot} loses on the zero`);
  }
  assert.equal(SPOTS.length, 37 + 12);
});

test('the bank pays a spin up to 36 times what was bet on it', () => {
  assert.ok(GAMES.includes('roulette'));
  assert.equal(BANK_MAX.roulette, MAX_RETURN);
  assert.equal(MAX_RETURN, 36);
  assert.ok(BETS.max <= LIMITS.maxStake, 'a spin is one bet at the bank');
  // Whatever's on the layout, nothing pays back more than 36 times all of it.
  const all = Object.fromEntries(SPOTS.map((spot) => [spot, 10]));
  for (let n = 0; n < POCKETS; n++) assert.ok(settle(all, n).payout <= MAX_RETURN * totalOf(all));
  assert.equal(settle({ n7: 500 }, 7).payout, 500 * MAX_RETURN);
});

test('the lobby feed and the casino know about Roulette', () => {
  assert.equal(FEED_GAMES.roulette.href, '/pages/games/roulette.html');
  assert.equal(areaOf('/pages/games/roulette.html'), 'casino');
});

test('bets: spots on the layout, in tens, 10 to 500 a spin together', () => {
  assert.deepEqual(cleanBets({ n17: 10, red: 50 }), { n17: 10, red: 50 });
  assert.deepEqual(cleanBets({ red: 250, black: 250 }), { red: 250, black: 250 });
  for (const bad of [
    null, undefined, 'red', [], {}, { n37: 10 }, { n17: 5 }, { n17: 15 }, { red: 510 }, { red: 300, black: 300 }, { red: '10' },
    { red: { $gt: 0 } }, { toString: 10 }, { constructor: 10 }, { green: 10 }, { red: 0 }, { red: -10 },
  ]) assert.equal(cleanBets(bad), null, JSON.stringify(bad));
  assert.ok(isSpot('n36') && isSpot('col2') && !isSpot('n37') && !isSpot('__proto__'));
  assert.ok(isBet(10) && isBet(500) && !isBet(5) && !isBet(510));
  assert.deepEqual(CHIPS, [10, 50, 100, 500]);
  assert.deepEqual(cleanMove({ do: 'spin', bets: { red: 10 }, payout: 9999 }), { do: 'spin', bets: { red: 10 } });
  for (const bad of [null, {}, { do: 'roll', bets: { red: 10 } }, { do: 'spin' }, { do: 'spin', bets: { red: 1000 } }, { do: { $ne: null }, bets: { red: 10 } }]) {
    assert.equal(cleanMove(bad), null, JSON.stringify(bad));
  }
});

test('settling a spin: each spot on its own, all of it as one payout', () => {
  // 17 is black on a real wheel (REDS).
  const bets = { n17: 10, black: 20, odd: 10, dozen2: 10, col2: 10, red: 10 };
  const on17 = settle(bets, 17);
  assert.equal(on17.payout, 360 + 40 + 20 + 30 + 30);
  assert.deepEqual(on17.results.find((r) => r.spot === 'red'), { spot: 'red', amount: 10, won: false, payout: 0 });
  assert.equal(settle(bets, 0).payout, 0);
  assert.equal(settle(bets, 2).payout, 30 + 40, 'column 2 and black');
  assert.equal(spin(() => 0), 0);
  assert.equal(spin(() => 0.999999), 36);
  assert.equal(callOut(0), 'Zero, green!');
  assert.equal(callOut(17), '17, black, odd, low.');
  assert.equal(callOut(19), '19, red, odd, high.');
  assert.equal(callOut(26), '26, black, even, high.');
});

test('over many spins, the house keeps about 1 in 37', () => {
  const random = seeded(20261202);
  const bets = { red: 10, n7: 10 };
  let bet = 0;
  let back = 0;
  for (let i = 0; i < 200000; i++) {
    bet += 20;
    back += settle(bets, spin(random)).payout;
  }
  assert.ok(back < bet, `${back} back on ${bet} bet`);
  assert.ok(back / bet > 0.93 && back / bet < 1, String(back / bet));
});

function game({ clicks = 1000 } = {}) {
  const bank = mockBank({ startingClicks: clicks, delay: 0 });
  const store = memoryGames();
  let ids = 0;
  const deps = { ...store, bank, now: () => 1000, random: Math.random, newId: () => String(++ids).padStart(16, '0') };
  return {
    bank, store, deps,
    spin(bets, n) {
      if (n != null) deps.random = on(n);
      return play(deps, ME, { do: 'spin', bets });
    },
    look: () => play(deps, ME, null),
    clicks: () => bank.account(ME).clicks,
    open: () => bank.account(ME).open.size,
  };
}

test('a spin: one bet at the bank, paid what the layout won', async () => {
  const g = game();
  assert.deepEqual(await g.look(), { last: null, history: [], spins: 0, bets: BETS, bank: null });
  let shown = await g.spin({ n17: 10, black: 20 }, 17);
  assert.deepEqual(shown.bank, { clicks: 1370, net: 370 });
  assert.equal(shown.last.number, 17);
  assert.equal(shown.last.color, 'black');
  assert.equal(shown.last.amount, 30);
  assert.equal(shown.last.payout, 400);
  assert.equal(shown.last.results.length, 2);
  assert.deepEqual(shown.history, [17]);
  assert.equal(g.open(), 0);
  shown = await g.spin({ black: 100 }, 0);
  assert.equal(shown.last.payout, 0);
  assert.equal(g.clicks(), 1270);
  assert.deepEqual(shown.history, [17, 0]);
  assert.equal(shown.spins, 2);
  assert.equal(g.bank.status(ME).month.roulette, 270);
});

test('a spin the bank turns down doesn’t spin', async () => {
  const g = game({ clicks: 20 });
  const shown = await g.spin({ red: 50 }, 5);
  assert.match(shown.error, /only have 20 clicks/);
  assert.equal(shown.spins, 0);
  assert.equal(shown.last, null);
  assert.equal(g.clicks(), 20);
});

test('a payout that didn’t get through is paid on the next visit, once', async () => {
  const g = game();
  const real = g.bank.settle;
  g.deps.bank = { ...g.bank, settle: async () => { throw new Error('the bank is down'); } };
  await assert.rejects(g.spin({ n7: 100 }, 7));
  assert.equal(g.clicks(), 900);
  assert.equal(g.bank.account(ME).open.values().next().value.solo, true, 'never given back by the bank by itself');
  g.deps.bank = { ...g.bank, settle: real };
  const shown = await g.look();
  assert.deepEqual(shown.bank, { clicks: 4500, net: 3500 });
  await g.look();
  assert.equal(g.clicks(), 4500, 'paid once');
});

test('two tabs: the spin that lost the race gets its bets back', async () => {
  const g = game();
  await g.spin({ red: 10 }, 2);
  const stale = await g.store.load(ME);
  await g.spin({ red: 10 }, 2); // another tab spins
  const load = g.deps.load;
  g.deps.load = async () => { g.deps.load = load; return structuredClone(stale); };
  const shown = await g.spin({ n7: 100 }, 7);
  assert.match(shown.error, /another tab/);
  assert.equal(g.clicks(), 980, 'the bets came back');
  assert.equal(g.open(), 0);
  assert.equal(shown.spins, 2);
});

test('the house’s side of every spin adds up', async () => {
  const g = game({ clicks: 1_000_000 });
  g.deps.random = seeded(7);
  let bet = 0;
  let back = 0;
  for (let i = 0; i < 200; i++) {
    g.bank.account(ME).net = 0; // no daily limits here
    const shown = await play(g.deps, ME, { do: 'spin', bets: { red: 10, dozen1: 20 } });
    bet += 30;
    back += shown.last.payout;
  }
  assert.equal(g.bank.house().games.roulette, bet - back);
  assert.equal(g.clicks(), 1_000_000 - bet + back);
});

test('the page says the same bets as the rules', () => {
  const page = fs.readFileSync(new URL('../pages/games/roulette.html', import.meta.url), 'utf8');
  assert.match(page, new RegExp(`${BETS.min} to ${BETS.max} a spin`));
  assert.match(page, /35 to 1/);
});

function call({ method = 'GET', body, user } = {}) {
  const res = {
    statusCode: 0, headers: {}, body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(code) { this.statusCode = code; return this; },
    json(b) { this.body = b; return this; },
  };
  const cookie = user ? `authToken=${jwt.sign(user, process.env.JWT_SECRET)}` : undefined;
  return Promise.resolve(rouletteApi({ method, query: { action: 'roulette' }, headers: { cookie }, body }, res)).then(() => res);
}

test('the endpoint turns away strangers and junk before touching the database', async () => {
  assert.equal((await call()).statusCode, 401);
  assert.equal((await call({ method: 'POST', body: { do: 'spin', bets: { red: 10 } } })).statusCode, 401);
  const user = { userId: 'u1', username: 'carson' };
  assert.equal((await call({ method: 'POST', user, body: { do: 'spin', bets: { red: { $gt: 0 } } } })).statusCode, 400);
  assert.equal((await call({ method: 'DELETE', user })).statusCode, 405);
});
