// Golden Trusties: once in a while a small gold Trusty pops up somewhere on the page for GOLDEN.show seconds, and
// catching him (clicking) pays a bonus. The server decides when one is due and hands the page a one-time token, so a
// script can't make one appear. He's meant to be rare: the first one of the day is an hour or more after the day's
// first look (so logging on doesn't bring one), and at most GOLDEN.perDay show up a day (from midnight Eastern),
// caught or missed, hours apart.
// Pure, shared by the API (utils/golden.js), the page's side (scripts/rewards/golden-trusty.js) and the pretend API.

export const GOLDEN = {
  perDay: 2, // the most that show up in a day, caught or missed
  min: 100, // what one pays, in steps of `step` (before any event's boost, scripts/rewards/events.js)
  max: 300,
  step: 25,
  show: 15, // seconds he stays on the page
  firstWait: [60, 180], // minutes from the day's first look until the first one
  gap: [120, 300], // minutes from one to the next
};

// A catch still counts this long after he's gone from the page, for a slow connection.
export const SLACK_MS = 3000;
export const TOKEN = /^[0-9a-f]{32}$/;

const minutes = ([lo, hi], random) => Math.round((lo + random() * (hi - lo)) * 60000);

// How many were shown on a saved day (older saves only counted catches), and how many more can show up.
export const shownOf = (g) => Math.max(Number.isSafeInteger(g && g.shown) ? g.shown : 0, Number.isSafeInteger(g && g.n) ? g.n : 0);
export const leftOf = (g) => Math.max(0, GOLDEN.perDay - shownOf(g));

// What catching one pays, from a random number in [0, 1).
export const prize = (random) => GOLDEN.min + Math.floor(random() * ((GOLDEN.max - GOLDEN.min) / GOLDEN.step + 1)) * GOLDEN.step;

// The day's Golden Trusties for an account, `golden` on its `click_game` document: { day, n (caught today), shown
// (shown today, caught or not), next (when the next one is due, ms) } plus { token, until (ms) } while one is out.
// A day saved before `shown` was kept counts its catches as what was shown.
// Given what's saved, what the page should do now: { state, show, wait, left }. `state` is what to save, or null
// to leave it; `show` is { token, ms } when one is out (ms: how long it stays); `wait` is how long until the next
// one is due (null when the day's are used up); `left` how many more can still show up today. `token()` makes a new
// token (crypto on the server).
export function decide(saved, today, now, random, token) {
  const fresh = !(saved && saved.day === today && Number.isSafeInteger(saved.n) && Number.isFinite(saved.next));
  const g = fresh ? { day: today, n: 0, shown: 0, next: now + minutes(GOLDEN.firstWait, random) } : saved;
  const shown = shownOf(g);
  const keep = fresh ? g : null;
  if (typeof g.token === 'string' && Number(g.until) - SLACK_MS > now) {
    return { state: keep, show: { token: g.token, ms: Number(g.until) - SLACK_MS - now }, wait: null, left: leftOf(g) };
  }
  if (shown >= GOLDEN.perDay) return { state: keep, show: null, wait: null, left: 0 };
  if (now >= g.next) {
    const ms = GOLDEN.show * 1000;
    const state = { day: today, n: g.n, shown: shown + 1, next: now + ms + minutes(GOLDEN.gap, random), token: token(), until: now + ms + SLACK_MS };
    return { state, show: { token: state.token, ms }, wait: null, left: leftOf(state) };
  }
  return { state: keep, show: null, wait: g.next - now, left: leftOf(g) };
}
