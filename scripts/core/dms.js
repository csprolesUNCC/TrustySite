// Direct messages: the rules, shared by the Messages page (pages/messages.html), the API (utils/dms.js), the pretend
// API (tools/dev-server.mjs) and the tests. Pure, no DOM.
//
// Two players talk in one conversation (a "thread", one per pair: threadId()). The first message from someone you
// haven't talked to is a message request: they can't send another until you accept it (or reply, which accepts it),
// and you can decline it, which they aren't told (to them it stays waiting; they can ask again after
// DM.declineDays). Anyone can block anyone (neither can then message the other) and report a conversation, which
// sends its last DM.reportShown messages to the admins. Starting a conversation takes an account DM.minAgeDays old
// (so nobody can make throwaway accounts to message people); replying to one doesn't. Trusty's account (the house)
// can't send or get messages.
//
// A thread is { _id, users: [a, b] (sorted), from (who asked), status: 'request' | 'open' | 'declined', at, lastAt,
// last: { id, by, text, at }, unread: { [userId]: n }, declinedAt }. What a player sees of its status is
// shownStatus(): 'open', 'request' (someone asked you), 'sent' (you asked, still waiting, or declined: they're never
// told) or 'declined' (you declined it).

export const DM = Object.freeze({
  textMax: 500, // characters in one message
  minAgeDays: 7, // how old an account has to be to start a conversation (like HayPay and profile pictures)
  newPerDay: 10, // conversations one account can start a day
  perMinute: 20, // messages one account can send a minute
  perHour: 200, // and an hour
  keepDays: 90, // every message is deleted this long after it was sent (a TTL index in utils/db.js)
  declineDays: 30, // a declined request can be sent again this long after
  page: 40, // messages in one page of a conversation
  listed: 60, // conversations in the list
  reportShown: 50, // the newest this many messages of a conversation go to the admins with a report
  reportKeepDays: 180, // and a report is deleted this long after it was made
  reasonMax: 200, // what a report can say about why
  blockMax: 500, // accounts one player can block
  // How often an open conversation asks for new messages: every `fast` while someone wrote in the last `fastFor`,
  // then every `slow`, and every `idle` once it's been quiet for `slowFor`. The list asks every `inbox`.
  poll: Object.freeze({ fast: 4000, slow: 12000, idle: 30000, fastFor: 60 * 1000, slowFor: 5 * 60 * 1000, inbox: 30000 }),
});

const DAY_MS = 24 * 60 * 60 * 1000;
const USER_ID = /^[\w-]{1,64}$/; // an account id: 24 hex digits on the site, `mock-<name>` on the dev server

/** The conversation between two accounts: their ids in order, so both get the same one. Null for anything else. */
export function threadId(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !USER_ID.test(a) || !USER_ID.test(b) || a === b) return null;
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

/** A thread id as a page sent it, checked (and `me` in it, when given), or null. */
export function cleanThreadId(id, me) {
  if (typeof id !== 'string' || id.length > 130) return null;
  const [a, b, extra] = id.split(':');
  if (extra !== undefined || threadId(a, b) !== id) return null;
  if (me !== undefined && a !== me && b !== me) return null;
  return id;
}

/** The other person in a thread. */
export function otherOf(id, me) {
  const [a, b] = String(id).split(':');
  return a === me ? b : a;
}

/** A message id as a page sent it (24 hex digits, a MongoDB id), or null. */
export const cleanMessageId = (id) => (typeof id === 'string' && /^[0-9a-f]{24}$/i.test(id) ? id.toLowerCase() : null);

// Like cleanText in utils/text.js: no control characters or text-direction tricks, Unix line breaks, no spaces at
// the ends of lines and at most one blank line in a row.
const clean = (s) => s
  .replace(/\r\n?/g, '\n')
  .replace(/\t/g, ' ')
  .replace(/(?!\n)[\p{Cc}\p{Bidi_Control}]/gu, '')
  .replace(/[​-‍⁠﻿]/g, '')
  .replace(/[^\S\n]+$/gm, '')
  .replace(/\n{3,}/g, '\n\n')
  .trim();

/** A message as typed, cleaned, or null when it's empty or longer than DM.textMax. */
export function cleanMessage(text) {
  if (typeof text !== 'string' || text.length > DM.textMax * 4) return null;
  const out = clean(text);
  return out && out.length <= DM.textMax ? out : null;
}

/** Why a conversation was reported, cleaned to one line (optional). */
export function cleanReason(text) {
  if (typeof text !== 'string') return '';
  return clean(text).replace(/\s+/g, ' ').slice(0, DM.reasonMax);
}

/** The start of a message, on one line, for the list of conversations. */
export const preview = (text) => {
  const line = String(text).replace(/\s+/g, ' ').trim();
  return line.length > 80 ? `${line.slice(0, 79)}…` : line;
};

/** When an account made at `joined` can start conversations. */
export function startableAt(joined) {
  const start = new Date(joined).getTime();
  return new Date((Number.isFinite(start) ? start : Date.now()) + DM.minAgeDays * DAY_MS);
}

/** Whether an account made at `joined` can start conversations at `now`. */
export const canStart = (joined, now = new Date()) => startableAt(joined) <= now;

/** What the thread looks like to `me`: 'open', 'request', 'sent' or 'declined' (see the top of this file). */
export function shownStatus(thread, me) {
  if (!thread) return null;
  if (thread.status === 'open') return 'open';
  if (thread.from === me) return 'sent';
  return thread.status === 'request' ? 'request' : 'declined';
}

// What a player's DM settings say: { off, ban, blocked }.
const settingsOf = (s) => ({
  off: Boolean(s && s.off),
  ban: Boolean(s && s.ban),
  blocked: Array.isArray(s && s.blocked) ? s.blocked : [],
});

/**
 * What happens if `me` sends `them` a message now, given their conversation (`thread`, or null), both players' DM
 * settings (`mine`, `theirs`: { off, ban, blocked }) and when `me`'s account was made (`joined`). Either
 * { ok: 'start' | 'restart' | 'accept' | 'reopen' | 'send' } or { code, why, error } saying why not, worded with
 * their `name`:
 *   start: a new message request. restart: asking again, a while after they declined. accept: replying to their
 *   request, which accepts it. reopen: writing to someone whose request you declined, which opens it. send: the
 *   conversation is open.
 * @param {{ thread: object|null, me: string, them: string, name: string, mine?: object, theirs?: object, joined?: Date|string, now?: Date }} args
 */
export function decide({ thread, me, them, name, mine, theirs, joined, now = new Date() }) {
  const my = settingsOf(mine);
  const their = settingsOf(theirs);
  const no = (code, why, error) => ({ code, why, error });
  if (my.ban) return no(403, 'banned', 'An admin has stopped this account from sending messages.');
  if (my.blocked.includes(them)) return no(403, 'you-blocked', `You blocked ${name}. Unblock them to send a message.`);
  if (their.blocked.includes(me)) return no(403, 'blocked', `You can’t message ${name}.`);
  const waiting = no(409, 'waiting', `${name} hasn’t accepted your message request yet. You can send more once they do.`);
  if (thread) {
    if (thread.status === 'open') return { ok: 'send' };
    if (thread.from !== me) return { ok: thread.status === 'request' ? 'accept' : 'reopen' };
    if (thread.status === 'request') return waiting;
    // They declined: to them it's still waiting, until enough time has passed to ask again.
    const declined = new Date(thread.declinedAt).getTime();
    if (!(now.getTime() - declined >= DM.declineDays * DAY_MS)) return waiting;
  }
  if (their.off) return no(403, 'closed', `${name} isn’t taking message requests right now.`);
  if (!canStart(joined, now)) {
    return { ...no(403, 'too-new', `Accounts can start conversations once they’re ${DM.minAgeDays} days old. You can still reply to anyone who messages you.`), startableAt: startableAt(joined) };
  }
  return { ok: thread ? 'restart' : 'start' };
}

/** How long an open conversation waits before asking for new messages again, `quiet` ms after its last message. */
export function pollDelay(quiet) {
  if (!(quiet < DM.poll.fastFor)) return quiet < DM.poll.slowFor ? DM.poll.slow : DM.poll.idle;
  return DM.poll.fast;
}

/** One message as the API sent it, checked: { id, me, text, at }, or null. */
export function cleanShownMessage(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || typeof raw.text !== 'string' || !raw.text) return null;
  const at = typeof raw.at === 'string' && !Number.isNaN(Date.parse(raw.at)) ? raw.at : null;
  return { id: raw.id, me: raw.me === true, text: raw.text.slice(0, DM.textMax), at };
}
