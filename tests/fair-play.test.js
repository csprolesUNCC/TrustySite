// What keeps results honest: the online tables' luck comes from secure randomness (realtime/common.js), and a Trustis
// score has to be one its lines could make (utils/trustis.js).
import './setup-env.js'; // first, before anything that reads process.env
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { secureRandom } from '../realtime/common.js';
import { Room } from '../realtime/room.js';
import { Table } from '../realtime/table.js';
import { CrapsTable } from '../realtime/craps-table.js';
import { PokerTable } from '../realtime/poker-table.js';
import { mockBank } from '../tools/mock-bank.mjs';
import { cleanGame } from '../utils/trustis.js';

test('secure randomness runs evenly from 0 up to 1', () => {
  const sixths = Array(6).fill(0);
  for (let i = 0; i < 60000; i++) {
    const n = secureRandom();
    assert.ok(n >= 0 && n < 1);
    sixths[Math.floor(n * 6)] += 1;
  }
  for (const n of sixths) assert.ok(Math.abs(n - 10000) < 700, `${n} of 60,000 in one sixth`);
});

test('no online table or room ever uses Math.random', async () => {
  const real = Math.random;
  Math.random = () => { throw new Error('Math.random was used'); };
  try {
    let clock = 1000;
    const open = (Kind) => {
      const got = [];
      const table = new Kind('BDFG', { bank: mockBank({ startingClicks: 5000, delay: 0 }), clock: () => clock });
      const conn = { send: (text) => got.push(JSON.parse(text)), close() {} };
      table.join(conn, { id: 'id-carson', name: 'carson' });
      return { table, got, say: (msg) => table.receive(conn, JSON.stringify(msg)) };
    };
    const run = (table, ms) => { for (const end = clock + ms; clock < end;) { clock += 250; table.tick(); } };

    const craps = open(CrapsTable);
    await craps.say({ t: 'bet', bets: { field: 10 }, roll: true });
    assert.equal(craps.table.rolls, 1);

    const blackjack = open(Table);
    await blackjack.say({ t: 'bet', amount: 10 });
    assert.ok(blackjack.table.round);

    // Long enough for the bots to play around a player who only lets their time run out.
    const poker = open(PokerTable);
    await poker.say({ t: 'sit', buyIn: 100 });
    run(poker.table, 30000);
    assert.ok(poker.table.table.hand.log.length > 2);

    const fever = open(Room);
    await fever.say({ t: 'start' });
    run(fever.table, 5000);
    assert.ok(fever.got.some((m) => m.t === 'steps'));
  } finally {
    Math.random = real;
  }
});

test('Trustis turns away scores its lines could never make', () => {
  for (const game of [
    { score: Number.MAX_SAFE_INTEGER, lines: 0, level: 1 },
    { score: 50000, lines: 0, level: 1 },
    { score: 100_000_000, lines: 100, level: 11 },
    { score: 100, lines: 2001, level: 201 },
    { score: 100, lines: 20, level: 1 },
    { score: -1, lines: 0, level: 1 }, { score: '5', lines: 0, level: 1 }, null,
  ]) assert.equal(cleanGame(game), null, JSON.stringify(game));
});

test('Trustis keeps every real game, even a perfect one', () => {
  for (const start of [1, 15]) {
    // Only drops: a field filled up without clearing anything.
    assert.ok(cleanGame({ score: 50 * 40, lines: 0, level: start }));
    // Nothing but back-to-back Tetrises that each clear the whole field, in one long combo, dropped from the top.
    let score = 0;
    for (let lines = 0, clears = 0; lines < 2000; clears += 1) {
      const level = start + Math.floor(lines / 10);
      score += (1200 + 3200 + 50 * (clears % 67)) * level + 10 * 40;
      lines += 4;
      const game = { score, lines, level: start + Math.floor(lines / 10) };
      assert.deepEqual(cleanGame(game), game);
    }
    // Nothing but back-to-back T-Spin Singles and T-Spins that clear nothing.
    score = 0;
    for (let lines = 0; lines < 2000;) {
      score += (1200 + 50 * (lines % 67)) * (start + Math.floor(lines / 10)) + 100;
      lines += 1;
      assert.ok(cleanGame({ score, lines, level: start + Math.floor(lines / 10) }));
    }
  }
});
