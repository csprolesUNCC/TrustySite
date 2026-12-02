// Horseshoe Plinko: the rules and the risk levels' tables (scripts/casino/plinko.js) and the game for clicks
// (utils/solo-plinko-game.js), with games kept in memory and the in-memory bank from tools/mock-bank.mjs.
import './setup-env.js'; // first, before anything that reads process.env
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import jwt from 'jsonwebtoken';
import {
  BETS, CHIPS, RTP, ROWS, RISKS, RISK_KEYS, MAX_RETURN, isBet, isRisk, drop, isPath, slotOf, timesFor, payoutFor, ways, tierOf, rtp,
} from '../scripts/casino/plinko.js';
import { play, cleanMove, memoryGames } from '../utils/solo-plinko-game.js';
import plinkoApi from '../utils/solo-plinko.js';
import { MAX_RETURN as BANK_MAX, GAMES } from '../utils/bank-rules.js';
import { GAMES as FEED_GAMES, areaOf } from '../scripts/casino/casino-feed.js';
import { mockBank } from '../tools/mock-bank.mjs';

const ME = 'u1';
// A random() that bounces the horseshoe along `path` (1: right, 0: left).
function along(path) {
  const queue = path.map((b) => (b ? 0.75 : 0.25));
  return () => {
    assert.ok(queue.length, 'the drop asked for more random numbers than the test gave it');
    return queue.shift();
  };
}
const toSlot = (slot) => Array.from({ length: ROWS }, (_, i) => (i < slot ? 1 : 0));
const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };

test('the house always wins: every risk level pays back between RTP.min and RTP.max', () => {
  assert.ok(RTP.min >= 0.9 && RTP.max <= 0.96, 'kept between 90% and 96%');
  const all = rtp();
  assert.deepEqual(Object.keys(all), RISK_KEYS);
  for (const key of RISK_KEYS) {
    const { rtp: back, hit, top } = all[key];
    assert.ok(back >= RTP.min && back <= RTP.max, `${key} pays back ${back}`);
    assert.ok(hit > 0 && hit < 1, `${key} hits ${hit}`);
    assert.equal(top, Math.max(...RISKS[key].slots));
  }
});

test('the tables: a slot for every way down, the same both ways round, whole clicks on every bet', () => {
  for (const key of RISK_KEYS) {
    const { slots } = RISKS[key];
    assert.equal(slots.length, ROWS + 1, key);
    assert.deepEqual([...slots].reverse(), slots, `${key} is symmetric`);
    for (const times of slots) {
      assert.ok(times >= 0);
      assert.ok(Math.abs(times * 10 - Math.round(times * 10)) < 1e-9, `${times} is in tenths`);
      for (let amount = BETS.min; amount <= BETS.max; amount += BETS.step) assert.ok(Number.isSafeInteger(payoutFor(amount, times)), `${amount} × ${times}`);
    }
  }
  assert.equal(payoutFor(10, 0.3), 3);
  assert.equal(payoutFor(100, 0.2), 20);
  assert.equal(payoutFor(30, 1.1), 33);
  // Riskier pays more on the edges and less in the middle.
  const edge = (key) => RISKS[key].slots[0];
  const middle = (key) => RISKS[key].slots[ROWS / 2];
  assert.ok(edge('low') < edge('medium') && edge('medium') < edge('high'));
  assert.ok(middle('low') > middle('medium') && middle('medium') > middle('high'));
  assert.ok(isRisk('low') && isRisk('high') && !isRisk('extreme') && !isRisk('__proto__') && !isRisk({}));
  assert.deepEqual(CHIPS, [10, 20, 50, 100]);
});

test('the bank pays a drop up to the riskiest edge', () => {
  assert.ok(GAMES.includes('plinko'));
  assert.equal(MAX_RETURN, Math.max(...RISK_KEYS.flatMap((key) => RISKS[key].slots)));
  assert.equal(BANK_MAX.plinko, MAX_RETURN, 'utils/bank-rules.js caps a drop at the most it can win');
  assert.equal(FEED_GAMES.plinko.href, '/pages/games/plinko.html');
  assert.equal(areaOf('/pages/games/plinko.html'), 'casino');
});

test('ways down: Pascal’s triangle', () => {
  const w = ways();
  assert.deepEqual(w, [1, 12, 66, 220, 495, 792, 924, 792, 495, 220, 66, 12, 1]);
  assert.equal(w.reduce((a, b) => a + b, 0), 2 ** ROWS);
});

test('a drop: ROWS bounces, and the slot is how many went right', () => {
  assert.deepEqual(drop(() => 0.7), Array(ROWS).fill(1));
  assert.equal(slotOf(drop(() => 0.7)), ROWS);
  assert.equal(slotOf(drop(() => 0.2)), 0);
  assert.ok(isPath(toSlot(5)));
  assert.equal(slotOf(toSlot(5)), 5);
  for (const bad of [null, [], Array(ROWS - 1).fill(0), Array(ROWS).fill(2), [...Array(ROWS - 1).fill(0), '1']]) assert.equal(isPath(bad), false);
  assert.equal(timesFor('high', 0), 150);
  assert.equal(tierOf(150), 'big');
  assert.equal(tierOf(2), 'win');
  assert.equal(tierOf(1), 'push');
  assert.equal(tierOf(0.2), 'push');
  assert.equal(tierOf(0), null);
  // Where seeded drops land: about the middle, on average.
  const random = seeded(99);
  let sum = 0;
  for (let i = 0; i < 20000; i++) sum += slotOf(drop(random));
  assert.ok(Math.abs(sum / 20000 - ROWS / 2) < 0.1, String(sum / 20000));
});

test('over many drops, every risk level loses', () => {
  for (const key of RISK_KEYS) {
    const random = seeded(20261202);
    let back = 0;
    const n = 200000;
    for (let i = 0; i < n; i++) back += timesFor(key, slotOf(drop(random)));
    assert.ok(back / n < 1, `${key}: ${back / n}`);
    assert.ok(Math.abs(back / n - rtp()[key].rtp) < 0.06, `${key}: ${back / n}`);
  }
});

test('moves: a bet and a risk level', () => {
  assert.deepEqual(cleanMove({ do: 'drop', amount: 10, risk: 'low', path: Array(ROWS).fill(1) }), { do: 'drop', amount: 10, risk: 'low' });
  for (const bad of [
    null, {}, { do: 'drop', amount: 10 }, { do: 'drop', risk: 'low' }, { do: 'spin', amount: 10, risk: 'low' }, { do: 'drop', amount: 110, risk: 'low' },
    { do: 'drop', amount: 15, risk: 'low' }, { do: 'drop', amount: '10', risk: 'low' }, { do: 'drop', amount: { $gt: 0 }, risk: 'low' },
    { do: 'drop', amount: 10, risk: 'extreme' }, { do: 'drop', amount: 10, risk: { $ne: null } }, { do: 'drop', amount: 10, risk: 'constructor' },
  ]) assert.equal(cleanMove(bad), null, JSON.stringify(bad));
  assert.ok(isBet(10) && isBet(100) && !isBet(110) && !isBet(5));
});

function game({ clicks = 1000 } = {}) {
  const bank = mockBank({ startingClicks: clicks, delay: 0 });
  const store = memoryGames();
  let ids = 0;
  const deps = { ...store, bank, now: () => 1000, random: Math.random, newId: () => String(++ids).padStart(16, '0') };
  return {
    bank, store, deps,
    drop(amount, risk, slot) {
      if (slot != null) deps.random = along(toSlot(slot));
      return play(deps, ME, { do: 'drop', amount, risk });
    },
    look: () => play(deps, ME, null),
    clicks: () => bank.account(ME).clicks,
    open: () => bank.account(ME).open.size,
  };
}

test('a drop: the bet comes off, the slot pays its multiple', async () => {
  const g = game();
  assert.deepEqual(await g.look(), { last: null, history: [], drops: 0, bets: BETS, bank: null });
  let shown = await g.drop(50, 'low', ROWS / 2);
  assert.equal(shown.last.slot, ROWS / 2);
  assert.equal(shown.last.times, 0.5);
  assert.equal(shown.last.payout, 25);
  assert.deepEqual(shown.bank, { clicks: 975, net: -25 });
  assert.ok(isPath(shown.last.path));
  shown = await g.drop(100, 'high', ROWS);
  assert.equal(shown.last.times, MAX_RETURN);
  assert.equal(shown.last.payout, 100 * MAX_RETURN);
  assert.equal(g.clicks(), 975 - 100 + 100 * MAX_RETURN, 'the top prize is paid, not refused');
  assert.equal(shown.drops, 2);
  assert.deepEqual(shown.history, [{ risk: 'low', slot: 6, times: 0.5 }, { risk: 'high', slot: 12, times: 150 }]);
  assert.equal(g.open(), 0);
  assert.equal(g.bank.status(ME).month.plinko, -25 + 100 * MAX_RETURN - 100);
});

test('a drop the bank turns down doesn’t drop', async () => {
  const g = game({ clicks: 5 });
  const shown = await g.drop(10, 'medium', 0);
  assert.match(shown.error, /only have 5 clicks/);
  assert.equal(shown.drops, 0);
  assert.equal(g.clicks(), 5);
});

test('a payout that didn’t get through is paid on the next visit, once', async () => {
  const g = game();
  const real = g.bank.settle;
  g.deps.bank = { ...g.bank, settle: async () => { throw new Error('the bank is down'); } };
  await assert.rejects(g.drop(100, 'medium', 0));
  assert.equal(g.clicks(), 900);
  assert.equal(g.bank.account(ME).open.values().next().value.solo, true, 'never given back by the bank by itself');
  g.deps.bank = { ...g.bank, settle: real };
  const shown = await g.look();
  assert.deepEqual(shown.bank, { clicks: 900 + 3300, net: 3200 });
  await g.look();
  assert.equal(g.clicks(), 4200, 'paid once');
});

test('two tabs: the drop that lost the race gets its bet back', async () => {
  const g = game();
  await g.drop(10, 'low', 6);
  const stale = await g.store.load(ME);
  await g.drop(10, 'low', 6); // another tab drops
  const load = g.deps.load;
  g.deps.load = async () => { g.deps.load = load; return structuredClone(stale); };
  const shown = await g.drop(100, 'high', 0);
  assert.match(shown.error, /another tab/);
  assert.equal(g.clicks(), 990, 'the bet came back');
  assert.equal(g.open(), 0);
  assert.equal(shown.drops, 2);
});

test('the pages say the same numbers as the rules', () => {
  const page = fs.readFileSync(new URL('../pages/games/plinko.html', import.meta.url), 'utf8');
  assert.match(page, new RegExp(`${BETS.min} to ${BETS.max} a drop`));
  const casino = fs.readFileSync(new URL('../pages/casino.html', import.meta.url), 'utf8');
  assert.match(casino, new RegExp(`edges pay ${MAX_RETURN} times`));
});

function call({ method = 'GET', body, user } = {}) {
  const res = {
    statusCode: 0, headers: {}, body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(code) { this.statusCode = code; return this; },
    json(b) { this.body = b; return this; },
  };
  const cookie = user ? `authToken=${jwt.sign(user, process.env.JWT_SECRET)}` : undefined;
  return Promise.resolve(plinkoApi({ method, query: { action: 'plinko' }, headers: { cookie }, body }, res)).then(() => res);
}

test('the endpoint turns away strangers and junk before touching the database', async () => {
  assert.equal((await call()).statusCode, 401);
  assert.equal((await call({ method: 'POST', body: { do: 'drop', amount: 10, risk: 'low' } })).statusCode, 401);
  const user = { userId: 'u1', username: 'carson' };
  assert.equal((await call({ method: 'POST', user, body: { do: 'drop', amount: 10, risk: { $ne: null } } })).statusCode, 400);
  assert.equal((await call({ method: 'DELETE', user })).statusCode, 405);
});
