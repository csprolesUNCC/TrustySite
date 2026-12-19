import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GOLDEN, decide, leftOf } from '../scripts/rewards/golden.js';

const DAY = '2026-12-19';
const MIN = 60 * 1000;
let n = 0;
const token = () => (n++).toString(16).padStart(32, '0');

test('logging on never brings one straight away: the first is an hour or more after the first look', () => {
  for (const r of [0, 0.5, 0.999]) {
    const first = decide(null, DAY, 0, () => r, token);
    assert.equal(first.show, null);
    assert.ok(first.wait >= 60 * MIN, `waits ${first.wait / MIN} minutes`);
  }
});

test('missed ones count: at most GOLDEN.perDay show up a day, hours apart', () => {
  let saved = null;
  let now = 0;
  let shows = 0;
  let lastShow = -Infinity;
  for (let i = 0; i < 1000 && now < 24 * 60 * MIN; i++) {
    const next = decide(saved, DAY, now, () => 0, token);
    if (next.state) saved = next.state;
    if (next.show && next.show.ms === GOLDEN.show * 1000) {
      shows++;
      if (shows > 1) assert.ok(now - lastShow >= 2 * 60 * MIN, 'two hours or more apart');
      lastShow = now;
      now += GOLDEN.show * 1000 + 5000; // never caught
      continue;
    }
    if (next.wait === null) break;
    now += next.wait;
  }
  assert.equal(shows, GOLDEN.perDay);
  assert.ok(GOLDEN.perDay <= 2);
  assert.equal(decide(saved, DAY, now + 999 * MIN, () => 0, token).show, null);
});

test('a day saved before `shown` was kept counts its catches as shown', () => {
  assert.equal(leftOf({ day: DAY, n: 2, next: 0 }), Math.max(0, GOLDEN.perDay - 2));
  assert.equal(decide({ day: DAY, n: GOLDEN.perDay, next: 0 }, DAY, 10, () => 0, token).show, null);
});
