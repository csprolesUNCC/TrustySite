import { connectToDatabase } from './db.js';
import connectToUsersDatabase from './connect.js';
import { cachePublic } from './cache.js';
import { HOUSE_NAME, houseWinnings } from './house.js';

// Trusty's balance for the Casino page (pages/casino.html), served from api/leaderboard.js as ?action=house so it
// doesn't take up another Vercel function. GET (public, the same for everyone, so the CDN keeps it a minute):
// `{ total, games, own, balance }`: the house's net at the casino (utils/house.js), any clicks of Trusty's own
// account, and the two together, the same number his profile shows as his click total. Never spendable.
const CASE_INSENSITIVE = { locale: 'en', strength: 2 };

export default async function house(req, res) {
    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return res.status(405).json({ error: 'Method not allowed' });
    }
    try {
        const db = await connectToDatabase();
        const clicksCol = db.collection('click_game');
        const { db: usersDb } = await connectToUsersDatabase();
        const [winnings, account] = await Promise.all([
            houseWinnings(clicksCol),
            usersDb.collection('users').findOne(
                { username: HOUSE_NAME, deletedAt: { $exists: false } },
                { collation: CASE_INSENSITIVE, projection: { _id: 1 } }
            ),
        ]);
        const doc = account
            ? await clicksCol.findOne({ userId: String(account._id) }, { projection: { clicks: 1 } })
            : null;
        const own = doc && Number.isFinite(doc.clicks) ? doc.clicks : 0;
        cachePublic(req, res, 60);
        return res.status(200).json({ total: winnings.total, games: winnings.games, own, balance: winnings.total + own });
    } catch (error) {
        console.error('House balance error:', error);
        return res.status(500).json({ error: 'Couldn’t count Trusty’s clicks' });
    }
}
