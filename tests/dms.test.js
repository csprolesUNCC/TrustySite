// Direct messages (scripts/core/dms.js, utils/dms.js): what a message can be, who can message whom (requests,
// declines, blocks, bans, new accounts), how often a conversation asks for news, and the endpoint's checks before
// the database.
import './setup-env.js'; // first, before anything that reads process.env
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import jwt from 'jsonwebtoken';
import {
  DM, threadId, cleanThreadId, otherOf, cleanMessageId, cleanMessage, cleanReason, preview,
  startableAt, canStart, shownStatus, decide, pollDelay, cleanShownMessage,
} from '../scripts/core/dms.js';
import dmsApi from '../utils/dms.js';
import { ARCHIVED } from '../utils/account-deletion.js';
import { ACTIONS } from '../utils/admin-log.js';

const DAY = 24 * 60 * 60 * 1000;
const A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const C = 'cccccccccccccccccccccccc';
const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('a conversation is one per pair, whoever asks', () => {
  assert.equal(threadId(A, B), `${A}:${B}`);
  assert.equal(threadId(B, A), `${A}:${B}`);
  assert.equal(threadId(A, A), null);
  for (const bad of [null, undefined, 7, '', 'a:b', 'x'.repeat(65), { $ne: null }]) assert.equal(threadId(A, bad), null);
  assert.equal(otherOf(`${A}:${B}`, A), B);
  assert.equal(otherOf(`${A}:${B}`, B), A);
});

test('a thread id from a page has to be a real pair, with the asker in it', () => {
  assert.equal(cleanThreadId(`${A}:${B}`, A), `${A}:${B}`);
  assert.equal(cleanThreadId(`${A}:${B}`), `${A}:${B}`);
  assert.equal(cleanThreadId(`${A}:${B}`, C), null, 'someone else’s conversation');
  assert.equal(cleanThreadId(`${B}:${A}`, A), null, 'out of order');
  assert.equal(cleanThreadId(`${A}:${B}:${C}`, A), null);
  assert.equal(cleanThreadId(`${A}:${A}`, A), null);
  for (const bad of [null, 7, [`${A}:${B}`], { $ne: null }, 'x'.repeat(200)]) assert.equal(cleanThreadId(bad, A), null);
  assert.equal(cleanMessageId('0123456789ABCDEF01234567'), '0123456789abcdef01234567');
  for (const bad of ['123', 'g'.repeat(24), 7, null, { $gt: '' }]) assert.equal(cleanMessageId(bad), null);
});

test('a message is cleaned: no control characters or direction tricks, at most one blank line, a length limit', () => {
  assert.equal(cleanMessage('  hi there  '), 'hi there');
  assert.equal(cleanMessage('a\r\nb'), 'a\nb');
  assert.equal(cleanMessage('a\n\n\n\nb'), 'a\n\nb');
  assert.equal(cleanMessage('evil‮txt.exe'), 'eviltxt.exe');
  assert.equal(cleanMessage('zero​width'), 'zerowidth');
  assert.equal(cleanMessage('bell\u0007'), 'bell');
  assert.equal(cleanMessage('x'.repeat(DM.textMax)), 'x'.repeat(DM.textMax));
  assert.equal(cleanMessage('x'.repeat(DM.textMax + 1)), null);
  for (const bad of ['', '   ', '​', null, 7, ['hi'], { $ne: null }]) assert.equal(cleanMessage(bad), null, JSON.stringify(bad));
  assert.equal(cleanReason('  spam\n\nspam  '), 'spam spam');
  assert.equal(cleanReason('x'.repeat(500)).length, DM.reasonMax);
  assert.equal(cleanReason({ $ne: null }), '');
  assert.equal(preview('one\ntwo'), 'one two');
  assert.equal(preview('x'.repeat(200)).length, 80);
});

test('starting a conversation takes an account a week old', () => {
  const joined = new Date('2026-12-01T12:00:00Z');
  assert.equal(startableAt(joined).getTime(), joined.getTime() + DM.minAgeDays * DAY);
  assert.ok(!canStart(joined, new Date(joined.getTime() + DM.minAgeDays * DAY - 1)));
  assert.ok(canStart(joined, new Date(joined.getTime() + DM.minAgeDays * DAY)));
});

test('what a conversation looks like to each side: a declined request still looks like it’s waiting to the asker', () => {
  assert.equal(shownStatus(null, A), null);
  assert.equal(shownStatus({ status: 'open', from: A }, B), 'open');
  assert.equal(shownStatus({ status: 'request', from: A }, A), 'sent');
  assert.equal(shownStatus({ status: 'request', from: A }, B), 'request');
  assert.equal(shownStatus({ status: 'declined', from: A }, A), 'sent');
  assert.equal(shownStatus({ status: 'declined', from: A }, B), 'declined');
});

const now = new Date('2026-12-16T12:00:00Z');
const old = new Date('2026-01-01T00:00:00Z');
const ask = (over = {}) => decide({ thread: null, me: A, them: B, name: 'hayhound', joined: old, now, ...over });

test('who can message whom', () => {
  assert.deepEqual(ask(), { ok: 'start' });
  assert.deepEqual(ask({ thread: { status: 'open', from: B } }), { ok: 'send' });
  assert.deepEqual(ask({ thread: { status: 'open', from: A } }), { ok: 'send' });
  assert.deepEqual(ask({ thread: { status: 'request', from: B } }), { ok: 'accept' }, 'replying accepts their request');
  assert.deepEqual(ask({ thread: { status: 'declined', from: B } }), { ok: 'reopen' }, 'writing to someone you declined opens it');
  // Only one request until they answer, and a decline isn't shown: it waits until it can be asked again.
  assert.equal(ask({ thread: { status: 'request', from: A } }).why, 'waiting');
  const declinedAt = new Date(now.getTime() - DM.declineDays * DAY + 1000);
  assert.equal(ask({ thread: { status: 'declined', from: A, declinedAt } }).why, 'waiting');
  assert.deepEqual(ask({ thread: { status: 'declined', from: A, declinedAt: new Date(now.getTime() - DM.declineDays * DAY) } }), { ok: 'restart' });
  assert.equal(ask({ thread: { status: 'declined', from: A } }).why, 'waiting', 'no date: never');
});

test('blocks, bans, closed requests and new accounts', () => {
  assert.equal(ask({ mine: { ban: { at: now } } }).why, 'banned');
  assert.equal(ask({ mine: { ban: { at: now } }, thread: { status: 'open', from: B } }).why, 'banned', 'a ban stops replies too');
  assert.equal(ask({ mine: { blocked: [B] } }).why, 'you-blocked');
  const blocked = ask({ theirs: { blocked: [A] }, thread: { status: 'open', from: B } });
  assert.equal(blocked.why, 'blocked');
  assert.equal(blocked.code, 403);
  assert.ok(!/block/i.test(blocked.error), 'being blocked isn’t spelled out');
  assert.equal(ask({ theirs: { off: true } }).why, 'closed');
  assert.deepEqual(ask({ theirs: { off: true }, thread: { status: 'open', from: A } }), { ok: 'send' }, 'turning requests off keeps conversations');
  const young = new Date(now.getTime() - DAY);
  const tooNew = ask({ joined: young });
  assert.equal(tooNew.why, 'too-new');
  assert.equal(tooNew.startableAt.getTime(), startableAt(young).getTime());
  assert.deepEqual(ask({ joined: young, thread: { status: 'request', from: B } }), { ok: 'accept' }, 'a new account can still reply');
  assert.deepEqual(ask({ mine: { blocked: 'nope' }, theirs: { blocked: { [A]: 1 } } }), { ok: 'start' }, 'junk settings are ignored');
});

test('a quiet conversation asks for news less often', () => {
  assert.equal(pollDelay(0), DM.poll.fast);
  assert.equal(pollDelay(DM.poll.fastFor - 1), DM.poll.fast);
  assert.equal(pollDelay(DM.poll.fastFor), DM.poll.slow);
  assert.equal(pollDelay(DM.poll.slowFor), DM.poll.idle);
  assert.equal(pollDelay(Infinity), DM.poll.idle);
  assert.equal(pollDelay(NaN), DM.poll.idle);
  assert.ok(DM.poll.fast < DM.poll.slow && DM.poll.slow < DM.poll.idle);
});

test('the page only draws messages that are what they should be', () => {
  assert.deepEqual(cleanShownMessage({ id: 'x', me: true, text: 'hi', at: '2026-12-16T12:00:00.000Z' }), { id: 'x', me: true, text: 'hi', at: '2026-12-16T12:00:00.000Z' });
  assert.equal(cleanShownMessage({ id: 'x', me: 'yes', text: 'hi', at: 'never' }).me, false);
  assert.equal(cleanShownMessage({ id: 'x', text: 'hi', at: 'never' }).at, null);
  assert.equal(cleanShownMessage({ id: 'x', text: 'x'.repeat(9000) }).text.length, DM.textMax);
  for (const bad of [null, 'hi', { id: 1, text: 'hi' }, { id: 'x', text: '' }, { id: 'x', text: { a: 1 } }]) assert.equal(cleanShownMessage(bad), null);
});

test('messages and reports delete themselves, and a deleted account’s settings are archived', () => {
  const db = read('utils/db.js');
  assert.match(db, /dm_threads: \[.*\[\{ lastAt: 1 \}, \{ expireAfterSeconds: DM\.keepDays \* DAY_SECONDS \}\]/);
  assert.match(db, /dm_messages: \[.*\[\{ at: 1 \}, \{ expireAfterSeconds: DM\.keepDays \* DAY_SECONDS \}\]/);
  assert.match(db, /dm_reports: \[[^\n]*\n?[^\n]*\[\{ at: 1 \}, \{ expireAfterSeconds: DM\.reportKeepDays \* DAY_SECONDS \}\]/);
  assert.ok(ARCHIVED.includes('dm_settings'));
  for (const key of ['dm.dismiss', 'dm.ban', 'dm.unban']) assert.ok(ACTIONS[key], key);
});

test('the pages say the same numbers as the rules', () => {
  const page = read('pages/messages.html');
  assert.ok(page.includes('noindex'), 'messages are private: not in search');
  assert.ok(!page.includes('rel="canonical"'));
  assert.ok(!read('sitemap.xml').includes('messages.html'));
  assert.ok(!/innerHTML/.test(page), 'messages are drawn with h(), never innerHTML');
});

function call({ method = 'GET', query = {}, body, user = { userId: A, username: 'carson' } } = {}) {
  const res = {
    statusCode: 0, headers: {}, body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(code) { this.statusCode = code; return this; },
    json(b) { this.body = b; return this; },
  };
  const headers = user ? { cookie: `authToken=${jwt.sign(user, process.env.JWT_SECRET, { algorithm: 'HS256' })}` } : {};
  return Promise.resolve(dmsApi({ method, query: { action: 'dms', ...query }, headers, body }, res)).then(() => res);
}

test('the endpoint needs a login and turns away junk before touching the database', async () => {
  assert.equal((await call({ user: null })).statusCode, 401);
  const out = await call({ user: null });
  assert.equal(out.headers['cache-control'], 'no-store');
  assert.equal((await call({ method: 'DELETE' })).statusCode, 405);
  const bad = [
    { method: 'POST', body: {} },
    { method: 'POST', body: { do: 'delete-everything' } },
    { method: 'POST', body: { do: { $ne: null } } },
    { method: 'POST', body: ['send'] },
    { method: 'POST', body: { do: 'send', to: 'hayhound', text: '' } },
    { method: 'POST', body: { do: 'send', to: 'hayhound', text: 'x'.repeat(DM.textMax + 1) } },
    { method: 'POST', body: { do: 'send', to: { $ne: null }, text: 'hi' } },
    { method: 'POST', body: { do: 'send', text: 'hi' } },
    { method: 'POST', body: { do: 'accept', with: ['a'] } },
    { method: 'POST', body: { do: 'decline', with: '   ' } },
    { method: 'POST', body: { do: 'block', name: { $gt: '' } } },
    { method: 'POST', body: { do: 'report', with: 'x'.repeat(65) } },
    { method: 'POST', body: { do: 'settings', requests: 'yes' } },
    { query: { with: { $ne: null } } },
    { query: { with: 'hayhound', before: 'not-an-id' } },
    { query: { thread: `${B}:${C}` } }, // someone else's conversation
    { query: { thread: { $ne: null } } },
    { query: { thread: `${A}:${B}`, after: { $gt: '' } } },
  ];
  for (const req of bad) assert.equal((await call(req)).statusCode, 400, JSON.stringify(req));
});
