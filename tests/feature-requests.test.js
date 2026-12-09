// Feature requests (scripts/core/feature-requests.js): what a request can say, what an admin can tag it, and the
// notification each tag leaves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REQUEST, STATUS_KEYS, ADMIN_STATUSES, canTag, cleanRequest, cleanPayout, statusLine } from '../scripts/core/feature-requests.js';
import { cleanNote } from '../scripts/core/notifications.js';

test('a request needs a title and keeps its details short', () => {
  assert.deepEqual(cleanRequest({ title: '  A   bowling game ', text: 'Pins.\n\n\n\nHay.' }), { title: 'A bowling game', text: 'Pins.\n\nHay.' });
  assert.ok(cleanRequest({ title: 'ab' }).error);
  assert.ok(cleanRequest({ title: 'x'.repeat(REQUEST.titleMax + 1) }).error);
  assert.ok(cleanRequest({ title: 'Fine', text: 'x'.repeat(REQUEST.textMax + 1) }).error);
  assert.ok(cleanRequest({ title: { $ne: null } }).error);
  assert.deepEqual(cleanRequest({ title: 'No details' }), { title: 'No details', text: '' });
});

test('only an approved or planned request can be built, and a built one never changes', () => {
  assert.ok(!ADMIN_STATUSES.includes('new'));
  assert.ok(canTag('new', 'review'));
  assert.ok(canTag('review', 'approved'));
  assert.ok(canTag('review', 'not-planned'));
  assert.ok(canTag('not-planned', 'planned'));
  assert.ok(!canTag('review', 'review'));
  assert.ok(!canTag('new', 'done'));
  assert.ok(!canTag('review', 'done'));
  assert.ok(canTag('approved', 'done'));
  assert.ok(canTag('planned', 'done'));
  for (const to of STATUS_KEYS) assert.ok(!canTag('done', to));
  assert.ok(!canTag('new', 'new'));
  assert.ok(!canTag('nope', 'review'));
});

test('a payout is a whole number of clicks up to the most', () => {
  assert.equal(cleanPayout(undefined), REQUEST.payout);
  assert.equal(cleanPayout(0), 0);
  assert.equal(cleanPayout('2500'), 2500);
  assert.equal(cleanPayout(REQUEST.maxPayout + 1), null);
  assert.equal(cleanPayout(-1), null);
  assert.equal(cleanPayout(1.5), null);
});

test('an approved request says a click payout comes once it is built', () => {
  assert.match(statusLine('approved'), /click payout once it’s built/);
  assert.match(statusLine('done', 1000), /1,000 clicks/);
  for (const status of ADMIN_STATUSES) {
    const note = cleanNote({ kind: 'request', id: 'x', at: new Date().toISOString(), title: 'Bowling', status, payout: 1000 });
    assert.equal(note.status, status);
  }
  assert.equal(cleanNote({ kind: 'request', title: 'Bowling', status: 'new' }), null);
});
