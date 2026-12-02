import { BETS, cleanBets, totalOf, spin, settle, colorOf } from '../scripts/casino/roulette.js';
import { memoryGames, defaults } from './solo-store.js';

// The Trusty Roulette game itself (utils/solo-roulette.js serves it), with no database here, so tools/dev-server.mjs
// and the tests play exactly the same game with games kept in memory (memoryGames() from utils/solo-store.js).
//
// One move: put the spin's bets down and spin. Everything on the layout is one bet at the click bank (staked first:
// nothing spins if the bank says no), then the ball lands where the server's dice put it. What the spin pays is
// written down (`pending`) in the same save as the spin, then settled at the bank; a payout that didn't get through
// is retried on the next request (the bank only pays a bet once). The page never decides anything: it gets the
// number and spins the wheel to it.

const HISTORY = 20; // the last numbers, shown along the table's edge

const fresh = () => ({ v: 0, spins: 0, last: null, history: [], pending: [] });

// What a request's body asks for, or null: { do: 'spin', bets: { [spot]: amount } }.
export function cleanMove(body) {
  if (!body || typeof body !== 'object' || body.do !== 'spin') return null;
  const bets = cleanBets(body.bets);
  return bets && { do: 'spin', bets };
}

const reply = (doc, extra = {}) => ({ last: doc.last, history: doc.history, spins: doc.spins, bets: BETS, ...extra });

async function save(deps, userId, doc) {
  const ok = await deps.save(userId, { ...doc, v: doc.v + 1 }, doc.v);
  if (ok) doc.v += 1;
  return ok;
}

// Pays out the last spin (again, if its payout didn't get through: the bank only pays each bet once).
async function settlePending(deps, userId, doc) {
  if (!doc.pending || !doc.pending.length) return null;
  const answer = await deps.bank.settle(doc.pending.map(({ betId, payout }) => ({ userId, betId, payout })));
  doc.pending = [];
  await save(deps, userId, doc); // if another tab beat us to it, the next visit settles again, harmlessly
  return (answer && answer.balances && answer.balances[userId]) || null;
}

// deps: { load(userId), save(userId, doc, v) (false if the stored version isn't v any more), bank: { stake,
// settle } as in utils/bank.js or tools/mock-bank.mjs, now(), random(), newId() }. move: from cleanMove(), or null
// to just look. Returns what the page gets: { last: { number, color, bets, results: [{ spot, amount, won, payout }],
// amount, payout, at } | null, history (the last numbers, oldest first), spins, bets (limits), bank: { clicks, net }
// | null, error? }.
export async function play(deps, userId, move) {
  const doc = (await deps.load(userId)) || fresh();
  let bank = await settlePending(deps, userId, doc);
  if (!move) return reply(doc, { bank });

  const amount = totalOf(move.bets);
  const id = deps.newId();
  const staked = await deps.bank.stake({ userId, betId: id, amount, game: 'roulette', solo: true });
  if (!staked.ok) return reply(doc, { bank, error: staked.error });
  bank = { clicks: staked.clicks, net: staked.net };

  const number = spin(deps.random);
  const { payout, results } = settle(move.bets, number);
  doc.spins += 1;
  doc.history = [...doc.history, number].slice(-HISTORY);
  doc.last = { number, color: colorOf(number), bets: move.bets, results, amount, payout, at: deps.now() };
  doc.pending = [{ betId: id, payout }];

  if (!(await save(deps, userId, doc))) {
    // Another tab spun first: this spin never happened, so its bets go back.
    const back = await deps.bank.settle([{ userId, betId: id, payout: amount }]);
    bank = (back && back.balances && back.balances[userId]) || bank;
    return reply((await deps.load(userId)) || fresh(), { bank, error: 'The wheel was spun in another tab.' });
  }
  bank = (await settlePending(deps, userId, doc)) || bank;
  return reply(doc, { bank });
}

export { memoryGames, defaults };
