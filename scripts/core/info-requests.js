// Asking a player who they are (issue #166): when the admins can't tell who an account belongs to from its
// username, they send that player a priority request for their real name. Pure, shared by the header
// (scripts/core/site.js), the admin panel (pages/admin.html), the API (utils/info-requests.js) and the pretend API
// (tools/dev-server.mjs).
//
// An open request shows as a banner at the top of every page and pinned to the top of the mail panel until the
// player answers it there. Their answer only ever goes to the admins (the admin panel's Name requests panel).
//   { id, message, at }   what the header gets for each open request (the admins' message, plain text)

export const INFO = Object.freeze({
  messageMax: 300, // the admins' message
  answerMax: 80, // the player's answer (their real name)
  answerMin: 2,
  open: 3, // at most this many open at once are shown to a player
  shown: 200, // the admin panel lists the newest this many
  keepDays: 30, // a closed request (and the name in it) is deleted this long after it was closed
});

// What the admin panel's message box starts with.
export const DEFAULT_QUESTION = 'We couldn’t tell who you are from your username. What’s your real name (first and last)? Only the Trusty team will see it.';

export const INFO_STATUSES = Object.freeze({
  open: 'Waiting for an answer',
  answered: 'Answered',
  closed: 'Closed',
});

const isId = (id) => typeof id === 'string' && /^[0-9a-f]{24}$/i.test(id);

// No control characters or text-direction tricks, on one line, single spaces.
const oneLine = (s) => s
  .replace(/[\p{Cc}\p{Bidi_Control}]/gu, ' ')
  .replace(/[​-‍⁠﻿]/g, '')
  .replace(/\s+/g, ' ')
  .trim();

/** A player's answer as typed, cleaned, or null when it's too short or too long. */
export function cleanAnswer(text) {
  if (typeof text !== 'string' || text.length > INFO.answerMax * 4) return null;
  const out = oneLine(text);
  return out.length >= INFO.answerMin && out.length <= INFO.answerMax ? out : null;
}

/** The open requests as the API sent them, checked (for the header). */
export function cleanAsks(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((a) => a && isId(a.id) && typeof a.message === 'string' && a.message.trim())
    .slice(0, INFO.open)
    .map((a) => ({
      id: a.id,
      message: a.message.slice(0, INFO.messageMax),
      at: typeof a.at === 'string' && !Number.isNaN(Date.parse(a.at)) ? a.at : null,
    }));
}
