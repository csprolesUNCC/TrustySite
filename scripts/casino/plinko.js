// Horseshoe Plinko rules: pure functions, no DOM, shared by the page (pages/games/plinko.html, to draw the board
// and play a drop out), the game (utils/solo-plinko-game.js, which drops) and the tests. All plain data, so the
// tests can pick the bounces.
//
// A horseshoe drops through ROWS rows of pegs. At every row it bounces left or right, half and half, so where it
// lands at the bottom is how many times it went right: one of ROWS + 1 slots, the middle ones far likelier than
// the edges (a binomial spread: 924 ways in 4,096 to land in the middle, 1 to land on either edge). Each slot pays
// its multiple of the bet, from the risk level's table (RISKS): Low pays a little often, High pays nothing much
// in the middle and a lot on the edges.
//
// The house always wins: rtp() adds up every way a drop can land, and tests/plinko.test.js keeps each risk level
// paying back between RTP.min and RTP.max of what's bet in the long run (all three are about 95.4%: Low 95.5%, Medium 95.4%, High 95.4%). Change a table
// and run the tests.

// Bets in tens like the Slots', and as small: one drop can pay up to MAX_RETURN times its bet.
export const BETS = { min: 10, max: 100, step: 10 };
export const CHIPS = [10, 20, 50, 100];
export const isBet = (n) => Number.isSafeInteger(n) && n >= BETS.min && n <= BETS.max && n % BETS.step === 0;
export const RTP = { min: 0.9, max: 0.96 };
export const ROWS = 12;

// What each slot pays, as a multiple of the bet, left edge to right edge (the same both ways round). Multiples are
// in tenths, so on a bet in tens every payout is whole clicks.
export const RISKS = {
  low: { name: 'Low', slots: [8, 2, 1.4, 1.2, 1.1, 1, 0.5, 1, 1.1, 1.2, 1.4, 2, 8] },
  medium: { name: 'Medium', slots: [33, 8, 3, 1.9, 1.2, 0.6, 0.3, 0.6, 1.2, 1.9, 3, 8, 33] },
  high: { name: 'High', slots: [150, 24, 8, 2, 0.6, 0.2, 0.2, 0.2, 0.6, 2, 8, 24, 150] },
};
export const RISK_KEYS = Object.keys(RISKS);
export const isRisk = (risk) => typeof risk === 'string' && Object.hasOwn(RISKS, risk);

// The most one drop can pay back, as a multiple of what was bet: the top of the riskiest table. utils/bank-rules.js
// caps payouts at it.
export const MAX_RETURN = Math.max(...RISK_KEYS.flatMap((key) => RISKS[key].slots));

// A drop: ROWS bounces, 0 (left) or 1 (right). random() is 0 <= n < 1.
export const drop = (random) => Array.from({ length: ROWS }, () => (random() < 0.5 ? 0 : 1));
export const isPath = (path) => Array.isArray(path) && path.length === ROWS && path.every((b) => b === 0 || b === 1);
// The slot a path lands in: 0 (left edge) to ROWS (right edge).
export const slotOf = (path) => path.reduce((sum, b) => sum + b, 0);
export const timesFor = (risk, slot) => RISKS[risk].slots[slot];
// The clicks a bet gets back from a slot, worked out in tenths so 0.3 times 10 is exactly 3.
export const payoutFor = (amount, times) => (amount / 10) * Math.round(times * 10);

// How many of the 2^ROWS paths land in each slot.
export function ways() {
  const row = [1];
  for (let r = 0; r < ROWS; r++) {
    for (let k = row.length; k > 0; k--) row[k] = (row[k] || 0) + row[k - 1];
  }
  return row;
}

// How big a win is, for the show: 'big' (10 times or more), 'win' (more than the bet back), 'push' (some of it or
// all of it back), or null.
export function tierOf(times) {
  if (times >= 10) return 'big';
  if (times > 1) return 'win';
  return times > 0 ? 'push' : null;
}

// Every way a drop can land, added up, for each risk level: { [risk]: { rtp (what comes back per click bet in the
// long run), hit (how often a drop pays back more than it cost), top (the edges' multiple) } }.
export function rtp() {
  const counts = ways();
  const all = 2 ** ROWS;
  return Object.fromEntries(RISK_KEYS.map((key) => {
    const { slots } = RISKS[key];
    const back = slots.reduce((sum, times, k) => sum + counts[k] * times, 0) / all;
    const hit = slots.reduce((sum, times, k) => sum + (times > 1 ? counts[k] : 0), 0) / all;
    return [key, { rtp: back, hit, top: Math.max(...slots) }];
  }));
}
