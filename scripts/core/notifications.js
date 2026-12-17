// Notifications: the mail button in the header (scripts/core/site.js) and what it says. Pure, shared by the header, the
// API (utils/notifications.js) and the pretend API (tools/dev-server.mjs).
//
// A notification is plain data, never text written on the server, so the header words it:
//   { kind: 'payment', from, amount, note }   someone sent you clicks on HayPay (utils/transfer.js)
//   { kind: 'weekly', game, week, place, prize } you won a place on a weekly board (utils/weekly.js)
//   { kind: 'passed', game, by, rank }         someone passed you on a board's top 10: `rank` is where you are now,
//                                              past BOARD_TOP when it knocked you off the board
//   { kind: 'announce', text }                 a message from the admins, to everyone or just you (the admin
//                                              panel's Notifications, utils/announce.js): plain text they wrote
//   { kind: 'request', title, status, payout } an admin tagged your feature request (utils/feature-requests.js,
//                                              STATUSES in scripts/core/feature-requests.js); `payout` once built
//   { kind: 'report', what, name, hidden }     admins only: a player reported something (REPORTS below says what),
//                                              `name` is whose it is; `hidden` when enough reports took a picture down
// plus `id`, `at` (ISO time) and `read`.

import { ADMIN_STATUSES } from './feature-requests.js';

export const NOTES = Object.freeze({
  shown: 30, // the newest this many are listed
  keepDays: 60, // and every one is deleted this long after it was sent (a TTL index in utils/db.js)
  pollMs: 3 * 60 * 1000, // the header asks again this often while the tab is looked at
});

// Who counts as passed: the players on the top BOARD_TOP of a board (the boards show 10).
export const BOARD_TOP = 10;

export const BOARD_LABELS = Object.freeze({
  flappy: 'Flappy Trusty',
  draw: 'Draw Trusty',
  trustis: 'Trustis',
  snake: 'Trusty Snake',
  run: 'Trusty Run',
});

// The longest message an admin can send as a notification (utils/announce.js and the admin panel).
export const ANNOUNCE_MAX = 300;

// What a feature request can be tagged.
const REQUEST_STATUSES = new Set(ADMIN_STATUSES);

const KINDS = new Set(['payment', 'weekly', 'passed', 'announce', 'request', 'report']);

// What admins are told was reported (utils/notifications.js notifyAdmins()), and the admin panel's tab for it. Only
// the first open report on a drawing, result or picture sends one (and a picture being taken down), so a pile of
// reports on one thing doesn't fill every admin's mail; every reported conversation is its own.
export const REPORTS = Object.freeze({
  drawing: { label: 'drawing', tab: 'drawings' },
  daily: { label: 'Daily Games result', tab: 'daily' },
  picture: { label: 'profile picture', tab: 'pictures' },
  messages: { label: 'conversation', tab: 'dms' },
});

/**
 * The players a new best of `score` by `userId` passes on a board, from that board's top BOARD_TOP as it was just
 * before the score saved (sorted best first, ties to the earlier score). Everyone above the player's old place
 * with a lower score is passed, and moves down one: `rank` is their place now.
 * @param {{ userId: string, name: string, score: number }[]} top
 * @param {string} userId
 * @param {number} score
 */
export function passedOn(top, userId, score) {
  if (!Array.isArray(top)) return [];
  const mine = top.findIndex((e) => e && e.userId === userId);
  const above = mine === -1 ? top : top.slice(0, mine);
  const passed = [];
  above.forEach((e, i) => {
    // A tie stays ahead: the earlier score ranks first.
    if (e && typeof e.userId === 'string' && e.userId !== userId && e.score < score) {
      passed.push({ userId: e.userId, name: e.name, rank: i + 2 });
    }
  });
  return passed;
}

const isName = (s) => typeof s === 'string' && s.length > 0 && s.length <= 64;
const isCount = (n) => Number.isSafeInteger(n) && n > 0;

/**
 * One notification as the API sent it, checked, or null.
 */
export function cleanNote(raw) {
  if (!raw || typeof raw !== 'object' || !KINDS.has(raw.kind)) return null;
  const base = {
    id: typeof raw.id === 'string' ? raw.id : '',
    kind: raw.kind,
    at: typeof raw.at === 'string' && !Number.isNaN(Date.parse(raw.at)) ? raw.at : null,
    read: raw.read === true,
  };
  if (raw.kind === 'announce') {
    if (typeof raw.text !== 'string' || !raw.text.trim()) return null;
    return { ...base, text: raw.text.slice(0, ANNOUNCE_MAX) };
  }
  if (raw.kind === 'report') {
    if (!Object.hasOwn(REPORTS, raw.what)) return null;
    return { ...base, what: raw.what, name: isName(raw.name) ? raw.name : '', hidden: raw.hidden === true };
  }
  if (raw.kind === 'request') {
    if (typeof raw.title !== 'string' || !raw.title.trim() || !REQUEST_STATUSES.has(raw.status)) return null;
    const payout = Number.isSafeInteger(raw.payout) && raw.payout > 0 ? raw.payout : 0;
    return { ...base, title: raw.title.slice(0, 80), status: raw.status, payout };
  }
  if (raw.kind === 'payment') {
    if (!isName(raw.from) || !isCount(raw.amount)) return null;
    return { ...base, from: raw.from, amount: raw.amount, note: typeof raw.note === 'string' ? raw.note.slice(0, 200) : '' };
  }
  if (!Object.hasOwn(BOARD_LABELS, raw.game)) return null;
  if (raw.kind === 'weekly') {
    if (!isCount(raw.place) || !isCount(raw.prize)) return null;
    return { ...base, game: raw.game, week: typeof raw.week === 'string' ? raw.week : '', place: raw.place, prize: raw.prize };
  }
  if (!isName(raw.by) || !isCount(raw.rank)) return null;
  return { ...base, game: raw.game, by: raw.by, rank: raw.rank };
}

export const ordinal = (n) => {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th'}`;
};

/**
 * Where a notification's link goes (null for one that's just a message: an announcement, a feature request).
 */
export function noteHref(note) {
  if (note.kind === 'announce' || note.kind === 'request') return null;
  if (note.kind === 'report') return `/pages/admin.html#${REPORTS[note.what].tab}`;
  if (note.kind === 'payment') return '/pages/profile.html#haypay';
  if (note.kind === 'weekly') return '/pages/leaderboard.html#weekly';
  return `/pages/leaderboard.html#${note.game}`;
}

/**
 * "5m ago" and so on, for the list.
 */
export function agoLine(at, now = Date.now()) {
  const ms = now - Date.parse(at);
  if (!(ms >= 0)) return 'just now';
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days < 7 ? `${days}d ago` : `${Math.floor(days / 7)}w ago`;
}
