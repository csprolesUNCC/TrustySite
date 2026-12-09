// The header clicker's rules, shared by scripts/site.js, api/clicks.js, the pretend API and the tests.
//
// Clicks are sent in batches, not one request each: the page adds them up and sends { count } once the player
// stops for a moment (or a few seconds after the first one), so a fast clicker costs one request every few
// seconds instead of three a second. The limit is still PER_SECOND clicks a second on average, checked with a
// "click clock" on the account (`clickClock` on its click_game document): every click moves it on by
// 1/PER_SECOND of a second from whichever is later, the clock or now, and a batch only counts if the clock
// doesn't end up more than BURST_MS ahead of now. So a player who has been idle can send one full batch at once,
// and nobody gets more than PER_SECOND a second over any longer stretch.

export const PER_SECOND = 3;
// The most clicks one request can carry. The page sends its batch well before this (PAGE.max).
export const MAX_BATCH = 30;
export const CLICK_MS = 1000 / PER_SECOND;
// How far ahead of now the clock may get: a full batch, plus slack for timers and the network.
export const BURST_MS = MAX_BATCH * CLICK_MS + 1000;

// When the page sends: `idle` ms after the last click, at the latest `wait` ms after the first one waiting,
// or right away once `max` are waiting.
export const PAGE = { idle: 1500, wait: 5000, max: 20 };

// The click count a request asked for: 1 for a request with no count (a page from before batching), null for
// anything that isn't a whole number from 1 to MAX_BATCH.
export function cleanCount(body) {
  if (!body || typeof body !== 'object' || body.count === undefined) return 1;
  const n = body.count;
  return Number.isSafeInteger(n) && n >= 1 && n <= MAX_BATCH ? n : null;
}

// Whether `count` clicks fit at time `now` (ms) with the account's clock at `clock` (ms, or null for none yet),
// and where the clock goes if they do. api/clicks.js does the same sum inside one MongoDB update.
export function clickClock(clock, now, count) {
  const cost = count * CLICK_MS;
  const from = Math.max(Number.isFinite(clock) ? clock : 0, now);
  const next = from + cost;
  return next - now <= BURST_MS ? next : null;
}
