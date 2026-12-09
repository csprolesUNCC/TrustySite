// The header clicker's batches and click clock (scripts/clicker.js), which api/clicks.js and the page share.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PER_SECOND, MAX_BATCH, BURST_MS, PAGE, cleanCount, clickClock } from '../scripts/clicker.js';

test('a request asks for a whole number of clicks from 1 to MAX_BATCH', () => {
  assert.equal(cleanCount(undefined), 1);
  assert.equal(cleanCount({}), 1);
  assert.equal(cleanCount({ count: 1 }), 1);
  assert.equal(cleanCount({ count: MAX_BATCH }), MAX_BATCH);
  for (const count of [0, -1, 1.5, MAX_BATCH + 1, '5', null, { $gt: 0 }, NaN, Infinity]) {
    assert.equal(cleanCount({ count }), null, `count ${JSON.stringify(count)}`);
  }
});

test('the page sends its batch before it could be too big', () => {
  assert.ok(PAGE.max <= MAX_BATCH);
  // Clicking flat out, the most that can wait is what PER_SECOND a second adds up to before `wait` sends it.
  assert.ok(Math.ceil(PAGE.wait / 1000 * PER_SECOND) + PER_SECOND <= MAX_BATCH);
  assert.ok(PAGE.idle < PAGE.wait);
});

test('after a while idle, a full batch fits at once', () => {
  assert.ok(clickClock(null, 1e6, MAX_BATCH) !== null);
  assert.ok(clickClock(0, 1e6, MAX_BATCH) !== null);
});

test('nobody gets more than PER_SECOND clicks a second over a longer stretch', () => {
  // Sending a full batch every second: only about PER_SECOND a second get through, plus the one burst.
  let clock = null;
  let counted = 0;
  const seconds = 120;
  for (let t = 0; t < seconds; t++) {
    const next = clickClock(clock, t * 1000, MAX_BATCH);
    if (next !== null) { clock = next; counted += MAX_BATCH; }
  }
  assert.ok(counted <= seconds * PER_SECOND + MAX_BATCH + BURST_MS / 1000 * PER_SECOND, `${counted} counted`);
});

test('the page clicking flat out, batch by batch, is never refused', () => {
  // Clicks at exactly PER_SECOND a second for ten minutes, sent the way the page sends them, each arriving
  // up to 1.5 seconds late.
  let clock = null;
  let sentAt = 0;
  let waiting = 0;
  let firstAt = null;
  let seed = 7;
  const late = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 1500; };
  for (let t = 0; t <= 600000; t += 1000 / PER_SECOND) {
    if (firstAt === null) firstAt = t;
    waiting += 1;
    if (waiting >= PAGE.max || t - firstAt >= PAGE.wait) {
      const arrives = Math.max(sentAt, t + late());
      const next = clickClock(clock, arrives, waiting);
      assert.ok(next !== null, `a batch of ${waiting} at ${Math.round(t)} ms was refused`);
      clock = next;
      sentAt = arrives;
      waiting = 0;
      firstAt = null;
    }
  }
});
