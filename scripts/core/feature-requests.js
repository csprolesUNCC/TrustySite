// Feature requests: players ask for something new on the site from the header's 💡 button
// (scripts/core/feature-request-dialog.js), and the admins tag each one in the admin panel's Feature requests panel.
// Pure, shared by the dialog, the admin panel, the API (utils/feature-requests.js) and the pretend API
// (tools/dev-server.mjs).
//
// A request goes new → under review → approved, planned or not planned, and an approved or planned one → built,
// which pays its player REQUEST.payout clicks (or what the admin picks, up to REQUEST.maxPayout). Every change
// leaves the player a notification ({ kind: 'request', title, status, payout }, scripts/core/notifications.js);
// an approved one tells them a click payout comes once it's built.

export const REQUEST = Object.freeze({
  titleMin: 3,
  titleMax: 80,
  textMax: 1000,
  perDay: 3, // requests one player can send a day
  shown: 20, // the newest this many of your own are listed in the dialog
  payout: 1000, // what a built request pays its player, unless the admin picks another amount
  maxPayout: 10000,
});

// Every status, in the order a request goes through them, with how it's shown.
export const STATUSES = Object.freeze({
  new: 'Sent',
  review: 'Under review',
  approved: 'Approved',
  planned: 'Planned',
  'not-planned': 'Not planned',
  done: 'Built',
});
export const STATUS_KEYS = Object.freeze(Object.keys(STATUSES));

// What an admin can tag a request as (everything but `new`), and what each one needs it to be first. A built one
// has been paid, so it can't change again.
export const ADMIN_STATUSES = Object.freeze(STATUS_KEYS.filter((s) => s !== 'new'));
export function canTag(from, to) {
  if (!STATUS_KEYS.includes(from) || !ADMIN_STATUSES.includes(to) || from === to || from === 'done') return false;
  if (to === 'done') return from === 'approved' || from === 'planned';
  return true;
}

const clean = (s) => s
  .replace(/\r\n?/g, '\n')
  .replace(/\t/g, ' ')
  .replace(/(?!\n)[\p{Cc}\p{Bidi_Control}]/gu, '')
  .replace(/[^\S\n]+$/gm, '')
  .replace(/\n{3,}/g, '\n\n')
  .trim();

/**
 * A request as a player sent it ({ title, text }), cleaned, or { error } saying what's wrong with it.
 */
export function cleanRequest(body) {
  const title = typeof body?.title === 'string' ? clean(body.title).replace(/\s+/g, ' ') : '';
  const text = typeof body?.text === 'string' ? clean(body.text) : '';
  if (title.length < REQUEST.titleMin || title.length > REQUEST.titleMax) {
    return { error: `Give it a title of ${REQUEST.titleMin} to ${REQUEST.titleMax} characters.` };
  }
  if (text.length > REQUEST.textMax) return { error: `Keep the details to ${REQUEST.textMax} characters.` };
  return { title, text };
}

/**
 * The payout an admin picked for a built request: a whole number of clicks from 0 to REQUEST.maxPayout, or null.
 */
export function cleanPayout(n) {
  if (n === undefined || n === null || n === '') return REQUEST.payout;
  const payout = Number(n);
  return Number.isSafeInteger(payout) && payout >= 0 && payout <= REQUEST.maxPayout ? payout : null;
}

/**
 * What a request's notification says once it's tagged `status` (the header puts the title in front).
 * @param {string} status
 * @param {number} [payout]
 */
export function statusLine(status, payout = 0) {
  if (status === 'review') return 'is under review. The Trusty team is taking a look.';
  if (status === 'approved') return 'was approved! You’ll get a click payout once it’s built.';
  if (status === 'planned') return 'is planned. It’s on the list of things to build.';
  if (status === 'not-planned') return 'isn’t planned for now. Thanks for the idea, though!';
  if (status === 'done') {
    return payout > 0
      ? `is built and live on the site! You got ${payout.toLocaleString('en-US')} clicks for it.`
      : 'is built and live on the site! Thanks for the idea.';
  }
  return 'was sent.';
}
