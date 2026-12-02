// Trusty Roulette rules: pure functions, no DOM, shared by the page (pages/games/roulette.html, to draw the wheel
// and the layout and check bets), the game (utils/solo-roulette-game.js, which spins) and the tests. All plain
// data, so the tests can pick the number.
//
// A European wheel: 37 pockets, 0 to 36, with one green zero. Bets go on spots of the layout (SPOTS): any one
// number (straight up, 35 to 1), red or black, odd or even, 1–18 or 19–36 (1 to 1), a dozen or a column (2 to 1).
// Every spot pays 36 times what it covers back (pays()), so on every one of them the zero is the house's whole
// edge: 1 in 37, 2.7% (rtp() adds it up, and tests/roulette.test.js keeps it there).
//
// A spin's bets together are one bet at the click bank (game `roulette`), 10 to 500 in tens, like the tables'.
// Since nothing on the layout pays more than 36 times what's on it, a spin can never pay back more than 36 times
// everything bet on it (MAX_RETURN, which utils/bank-rules.js caps payouts at).

export const BETS = { min: 10, max: 500, step: 10 }; // the whole spin, every spot together
export const CHIPS = [10, 50, 100, 500];
export const isBet = (n) => Number.isSafeInteger(n) && n >= BETS.min && n <= BETS.max && n % BETS.step === 0;
export const POCKETS = 37;
export const MAX_RETURN = 36;

// The wheel, clockwise from the zero, as on every European wheel.
export const WHEEL = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29,
  7, 28, 12, 35, 3, 26,
];
export const REDS = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
export const colorOf = (n) => (n === 0 ? 'green' : REDS.includes(n) ? 'red' : 'black');
const NUMBERS = Array.from({ length: POCKETS }, (_, n) => n);

// The outside bets: what each covers.
const OUTSIDE = {
  red: { name: 'Red', covers: (n) => colorOf(n) === 'red' },
  black: { name: 'Black', covers: (n) => colorOf(n) === 'black' },
  odd: { name: 'Odd', covers: (n) => n > 0 && n % 2 === 1 },
  even: { name: 'Even', covers: (n) => n > 0 && n % 2 === 0 },
  low: { name: '1 to 18', covers: (n) => n >= 1 && n <= 18 },
  high: { name: '19 to 36', covers: (n) => n >= 19 },
  dozen1: { name: '1st 12', covers: (n) => n >= 1 && n <= 12 },
  dozen2: { name: '2nd 12', covers: (n) => n >= 13 && n <= 24 },
  dozen3: { name: '3rd 12', covers: (n) => n >= 25 },
  col1: { name: 'Column 1 (1, 4, 7…)', covers: (n) => n > 0 && n % 3 === 1 },
  col2: { name: 'Column 2 (2, 5, 8…)', covers: (n) => n > 0 && n % 3 === 2 },
  col3: { name: 'Column 3 (3, 6, 9…)', covers: (n) => n > 0 && n % 3 === 0 },
};
// Every spot on the layout: n0 to n36 (one number each), then the outside bets.
export const SPOTS = [...NUMBERS.map((n) => `n${n}`), ...Object.keys(OUTSIDE)];
const STRAIGHT = /^n(\d{1,2})$/;
const numberOf = (spot) => {
  const m = STRAIGHT.exec(spot);
  return m && Number(m[1]) < POCKETS ? Number(m[1]) : null;
};
export const isSpot = (spot) => typeof spot === 'string' && SPOTS.includes(spot);

export function nameOf(spot) {
  const n = numberOf(spot);
  return n != null ? String(n) : OUTSIDE[spot].name;
}

// The numbers a spot wins on.
export function covers(spot) {
  const n = numberOf(spot);
  if (n != null) return [n];
  return NUMBERS.filter(OUTSIDE[spot].covers);
}
const COVERS = Object.fromEntries(SPOTS.map((spot) => [spot, covers(spot)]));
export const wins = (spot, number) => COVERS[spot].includes(number);
// What a spot pays back in total, stake included, as a multiple of what's on it: 36 for a number (35 to 1), 3 for
// a dozen or a column (2 to 1), 2 for the even-money bets.
export const pays = (spot) => 36 / COVERS[spot].length;
// The odds as the layout says them ("35 to 1").
export const oddsText = (spot) => `${pays(spot) - 1} to 1`;

// A request's bets, { [spot]: amount }, or null if anything in it isn't one: every spot on the layout at most once,
// each at least BETS.min in tens, and BETS.min to BETS.max together.
export function cleanBets(sent) {
  if (!sent || typeof sent !== 'object' || Array.isArray(sent)) return null;
  const bets = {};
  let total = 0;
  for (const [spot, amount] of Object.entries(sent)) {
    if (!isSpot(spot) || !Number.isSafeInteger(amount) || amount < BETS.min || amount % BETS.step !== 0) return null;
    bets[spot] = amount;
    total += amount;
  }
  return isBet(total) ? bets : null;
}

export const totalOf = (bets) => Object.values(bets).reduce((sum, n) => sum + n, 0);

// Where the ball lands: 0 to 36. random() is 0 <= n < 1.
export const spin = (random) => Math.floor(random() * POCKETS);

// What `bets` get on `number`: { payout (the clicks paid back, every spot together), results: [{ spot, amount,
// won (bool), payout }] }.
export function settle(bets, number) {
  const results = Object.entries(bets).map(([spot, amount]) => {
    const won = wins(spot, number);
    return { spot, amount, won, payout: won ? amount * pays(spot) : 0 };
  });
  return { payout: results.reduce((sum, r) => sum + r.payout, 0), results };
}

// What a number sounds like at the table.
export function callOut(number) {
  if (number === 0) return 'Zero, green!';
  const parts = [colorOf(number) === 'red' ? 'red' : 'black', number % 2 ? 'odd' : 'even', number <= 18 ? 'low' : 'high'];
  return `${number}, ${parts.join(', ')}.`;
}

// Every spot's long-run payback, added up over the whole wheel: { rtp (the worst spot's, what comes back per
// click bet), best (the best spot's: every spot pays the same, so they're equal), edge (the house's share) }.
export function rtp() {
  const back = SPOTS.map((spot) => NUMBERS.reduce((sum, n) => sum + (wins(spot, n) ? pays(spot) : 0), 0) / POCKETS);
  const worst = Math.min(...back);
  return { rtp: worst, best: Math.max(...back), edge: 1 - worst };
}
