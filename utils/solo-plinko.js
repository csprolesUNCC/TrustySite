import { connectToDatabase } from './db.js';
import { authenticateUser } from './auth.js';
import { stake, settle, status } from './bank.js';
import { play, cleanMove, defaults } from './solo-plinko-game.js';
import { mongoGames } from './solo-store.js';

// Horseshoe Plinko, for clicks: served from api/leaderboard.js as ?action=plinko so it doesn't take up another
// Vercel function. Every bounce is picked here, never in the browser: a drop decided on the page could be rigged to
// win clicks. Each account's last drop is kept in the database (`plinko_solo`, one document per account) so a payout
// that didn't get through can be paid on the next visit.
//   GET: { last (the last drop: path, slot, risk, times, amount, payout), history, drops, bets (limits), bank: {
//     clicks, net }, limits, refunded }. It also pays out a drop whose payout didn't get through.
//   POST { do: 'drop', amount, risk }: bets and drops. The same answer, with `bank` only when your clicks changed,
//     and `error` when the bank said no.
// The rules and the risk levels' tables are scripts/casino/plinko.js; the game is utils/solo-plinko-game.js.

export default async function soloPlinko(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ message: 'Method Not Allowed' });
    const user = authenticateUser(req);
    if (!user || user.userId == null) return res.status(401).json({ error: 'Authentication required' });
    const move = req.method === 'POST' ? cleanMove(req.body) : null;
    if (req.method === 'POST' && !move) return res.status(400).json({ error: 'That’s not a drop.' });

    const userId = String(user.userId);
    const db = await connectToDatabase();
    const clicks = db.collection('click_game');
    const deps = {
      ...defaults,
      ...mongoGames(db.collection('plinko_solo')),
      bank: { stake: (op) => stake(clicks, op), settle: (bets) => settle(clicks, bets) },
    };
    const game = await play(deps, userId, move);
    if (!move) {
      const mine = await status(clicks, userId);
      Object.assign(game, { bank: { clicks: mine.clicks, net: mine.net }, limits: mine.limits, refunded: mine.refunded });
    }
    return res.status(200).json(game);
  } catch (error) {
    console.error('Plinko API Error:', error);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}
