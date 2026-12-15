// The Players page (pages/players.html): the rules shared by the page, the API (utils/players.js), the pretend API
// (tools/dev-server.mjs) and the tests. Pure, no DOM.
//
// The page is how players find each other's profiles: a search by the start of a name, the newest accounts and
// everyone who has played, A to Z (the clicks board already ranks them by clicks). It only shows what profiles
// already show anyone: names, pictures, clicks and when an account was made.
//   perPage: players in each page of everyone. newest: accounts in New here. search: names a search shows.

export const PLAYERS = {
  perPage: 60,
  newest: 8,
  search: 12,
  queryMax: 32, // the longest username (USERNAME_MAX in scripts/core/username.js)
  maxPage: 500,
};

/** A search as typed: the start of a name, trimmed, or null when there's nothing to look for. */
export function cleanQuery(q) {
  if (typeof q !== 'string' || q.length > PLAYERS.queryMax * 2) return null;
  const start = q.trim();
  return start && start.length <= PLAYERS.queryMax ? start : null;
}

/** Which page of everyone: 0 for the first, null for anything that isn't a page. */
export function cleanPage(page) {
  if (page == null || page === '') return 0;
  if (typeof page !== 'string' || !/^\d{1,4}$/.test(page)) return null;
  const n = Number(page);
  return n <= PLAYERS.maxPage ? n : null;
}

/** `text` with every regex character escaped, for a search by the start of a name. */
export const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whether `name` starts with the search `q`, ignoring capitals (what the API's search finds). */
export const matches = (name, q) => typeof name === 'string' && name.toLowerCase().startsWith(String(q).toLowerCase());
