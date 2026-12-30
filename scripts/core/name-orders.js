// Making a player change their username (issue #168). Pure, shared by the header (scripts/core/site.js), the admin
// panel (pages/admin.html), the API (utils/name-orders.js) and the pretend API (tools/dev-server.mjs).
//
// An admin orders a change with a reason and a name of their own choosing, either right away or with up to
// NAME_ORDER.maxDays days for the player to pick a new one themselves. Meanwhile the player gets an email and a
// priority notification (a banner at the top of every page, pinned to the top of the mail panel) with a box to pick
// a new name in; once the time is up, the account gets the admin's name. Either way, the player is emailed the
// reason and their new name. A name an account was made to give up can't be taken again, by anyone.
//   { id, reason, due }   what the header gets for an open order (`reason` is plain text from the admins)

export const NAME_ORDER = Object.freeze({
  reasonMax: 300, // the admins' reason
  maxDays: 7, // the longest a player can be given to pick a new name (0 changes it right away)
  defaultDays: 7,
  shown: 200, // the admin panel lists the newest this many
});

// What the admin panel's reason box starts with.
export const DEFAULT_REASON = 'Your username breaks the site’s rules.';

export const ORDER_STATUSES = Object.freeze({
  open: 'Waiting for them',
  done: 'Changed',
  cancelled: 'Cancelled',
});

// How a done order's name got changed.
export const ORDER_HOW = Object.freeze({
  player: 'They picked a new name',
  deadline: 'Changed to the admins’ name when time ran out',
  now: 'Changed right away',
});

const isId = (id) => typeof id === 'string' && /^[0-9a-f]{24}$/i.test(id);

/** The days an admin picked, as a whole number from 0 to NAME_ORDER.maxDays, or null. */
export function cleanDays(days) {
  const n = typeof days === 'string' && days.trim() ? Number(days) : days;
  return Number.isInteger(n) && n >= 0 && n <= NAME_ORDER.maxDays ? n : null;
}

/** When an order made at `now` with `days` to go runs out. */
export function dueFrom(days, now = new Date()) {
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
}

/** The open orders as the API sent them, checked (for the header). */
export function cleanOrders(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((o) => o && isId(o.id) && typeof o.reason === 'string' && o.reason.trim() && typeof o.due === 'string' && !Number.isNaN(Date.parse(o.due)))
    .slice(0, 1)
    .map((o) => ({ id: o.id, reason: o.reason.slice(0, NAME_ORDER.reasonMax), due: o.due }));
}

/**
 * "in 3 days", "in 5 hours", "in a few minutes" or "any minute now", for how long a player has left.
 * @param {string} due ISO time
 */
export function leftLine(due, now = Date.now()) {
  const ms = Date.parse(due) - now;
  if (!(ms > 60 * 1000)) return 'any minute now';
  const hours = Math.floor(ms / (60 * 60 * 1000));
  if (hours < 1) return 'in a few minutes';
  if (hours < 48) return `in ${hours} hour${hours === 1 ? '' : 's'}`;
  return `in ${Math.floor(hours / 24)} days`;
}
