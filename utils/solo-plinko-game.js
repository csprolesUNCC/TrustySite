import { BETS, isBet, isRisk, drop, slotOf, timesFor, payoutFor } from '../scripts/casino/plinko.js';
import { memoryGames, defaults } from './solo-store.js';

// The Horseshoe Plinko game itself (utils/solo-plinko.js serves it), with no database here, so tools/dev-server.mjs
// and the tests play exactly the same game with games kept in memory (memoryGames() from utils/solo-store.js).
//
// One move: bet and drop. The bet is staked at the click bank first (nothing drops if the bank says no), then the
// server picks every bounce on the way down. What the drop pays is written down (`pending`) in the same save as
// the drop, then settled at the bank; a payout that didn't get through is retried on the next request (the bank
// only pays a bet once). The page never decides anything: it gets the path and plays it out.

const HISTORY = 20; // the last drops, shown under the board

const fresh = () => ({ v: 0, drops: 0, last: null, history: [], pending: [] });

// What a request's body asks for, or null: { do: 'drop', amount, risk }.
export function cleanMove(body) {
  if (!body || typeof body !== 'object' || body.do !== 'drop' || !isBet(body.amount) || !isRisk(body.risk)) return null;
  return { do: 'drop', amount: body.amount, risk: body.risk };
}

const reply = (doc, extra = {}) => ({ last: doc.last, history: doc.history, drops: doc.drops, bets: BETS, ...extra });

async function save(deps, userId, doc) {
  const ok = await deps.save(userId, { ...doc, v: doc.v + 1 }, doc.v);
  if (ok) doc.v += 1;
  return ok;
}

// Pays out the last drop (again, if its payout didn't get through: the bank only pays each bet once).
async function settlePending(deps, userId, doc) {
  if (!doc.pending || !doc.pending.length) return null;
  const answer = await deps.bank.settle(doc.pending.map(({ betId, payout }) => ({ userId, betId, payout })));
  doc.pending = [];
  await save(deps, userId, doc); // if another tab beat us to it, the next visit settles again, harmlessly
  return (answer && answer.balances && answer.balances[userId]) || null;
}

// deps: { load(userId), save(userId, doc, v) (false if the stored version isn't v any more), bank: { stake,
// settle } as in utils/bank.js or tools/mock-bank.mjs, now(), random(), newId() }. move: from cleanMove(), or null
// to just look. Returns what the page gets: { last: { path (ROWS bounces, 0 left, 1 right), slot, risk, times,
// amount, payout, at } | null, history ([{ risk, slot, times }], oldest first), drops, bets (limits), bank: {
// clicks, net } | null, error? }.
export async function play(deps, userId, move) {
  const doc = (await deps.load(userId)) || fresh();
  let bank = await settlePending(deps, userId, doc);
  if (!move) return reply(doc, { bank });

  const id = deps.newId();
  const staked = await deps.bank.stake({ userId, betId: id, amount: move.amount, game: 'plinko', solo: true });
  if (!staked.ok) return reply(doc, { bank, error: staked.error });
  bank = { clicks: staked.clicks, net: staked.net };

  const path = drop(deps.random);
  const slot = slotOf(path);
  const times = timesFor(move.risk, slot);
  const payout = payoutFor(move.amount, times);
  doc.drops += 1;
  doc.history = [...doc.history, { risk: move.risk, slot, times }].slice(-HISTORY);
  doc.last = { path, slot, risk: move.risk, times, amount: move.amount, payout, at: deps.now() };
  doc.pending = [{ betId: id, payout }];

  if (!(await save(deps, userId, doc))) {
    // Another tab dropped first: this drop never happened, so its bet goes back.
    const back = await deps.bank.settle([{ userId, betId: id, payout: move.amount }]);
    bank = (back && back.balances && back.balances[userId]) || bank;
    return reply((await deps.load(userId)) || fresh(), { bank, error: 'A horseshoe was dropped in another tab. Try again.' });
  }
  bank = (await settlePending(deps, userId, doc)) || bank;
  return reply(doc, { bank });
}

export { memoryGames, defaults };
