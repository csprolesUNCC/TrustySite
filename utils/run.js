import { connectToDatabase } from './db.js';
import { authenticateUser } from './auth.js';
import { cachePublic } from './cache.js';
import { rewardGame } from './game-rewards.js';
import { recordWeekly } from './weekly.js';
import { boardBefore, notifyPassed } from './notifications.js';

// The Trusty Run leaderboard (pages/games/run.html), served from api/leaderboard.js as ?action=run so it
// doesn't take up another Vercel function. `run_scores` keeps each player's best game.
//   GET: the top 10, [{ name, score }].
//   GET &personal=1: the logged-in player's best, { highScore } (0 when logged out).
//   POST { score }: a finished game. Saved (201) if it beats the player's best, otherwise 200.
//     Either way it pays the game's clicks: `reward` is { added, clicks, today, cap }, or null if that failed.
// Like Flappy Trusty's, the score comes from the browser, so all this can check is that it could happen.

// Trusty Run's score is the distance he ran, in the game's points (about 10 a second at the start, more as he
// speeds up). The counter stops at 99,999, like the game it's based on, so that's the most a run can be.
const MAX_SCORE = 99999;

function cleanGame(body) {
    const { score } = body || {};
    if (!Number.isSafeInteger(score) || score < 1 || score > MAX_SCORE) return null;
    return { score };
}

async function getScores(req, res) {
    const db = await connectToDatabase();
    const collection = db.collection('run_scores');

    if (req.query.personal) {
        const user = authenticateUser(req);
        if (!user) return res.status(200).json({ highScore: 0 });
        const doc = await collection.findOne({ userId: user.userId }, { projection: { score: 1 } });
        return res.status(200).json({ highScore: doc ? doc.score : 0 });
    }

    const scores = await collection
        .find({}, { projection: { _id: 0, name: 1, score: 1 } })
        .sort({ score: -1, timestamp: 1 })
        .limit(10)
        .toArray();
    cachePublic(req, res);
    return res.status(200).json(scores);
}

async function saveScore(req, res) {
    const user = authenticateUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required' });

    const game = cleanGame(req.body);
    if (!game) return res.status(400).json({ error: 'Invalid score' });

    const db = await connectToDatabase();
    const collection = db.collection('run_scores');
    const saved = { ...game, name: user.username, timestamp: new Date() };
    // Every finished game earns clicks (utils/game-rewards.js), best or not, and goes on this week's board
    // (utils/weekly.js) if it's their best this week.
    // The board as it was, so a new best can tell anyone it passes on the top 10 (utils/notifications.js).
    const [reward, , top] = await Promise.all([rewardGame(user, 'run', game.score), recordWeekly(user, 'run', game.score), boardBefore(collection)]);

    // Only ever raise a player's best: replace a lower one, or save their first game.
    const raised = await collection.updateOne({ userId: user.userId, score: { $lt: game.score } }, { $set: saved });
    const first = raised.matchedCount ? null : await collection.updateOne({ userId: user.userId }, { $setOnInsert: saved }, { upsert: true });
    if (raised.matchedCount || first.upsertedCount) {
        await notifyPassed('run', top, user, game.score);
        return res.status(201).json({ message: 'Score saved!', reward });
    }
    return res.status(200).json({ message: 'Not a new high score', reward });
}

export default async function run(req, res) {
    try {
        if (req.method === 'GET') return await getScores(req, res);
        if (req.method === 'POST') return await saveScore(req, res);
        return res.status(405).json({ message: 'Method Not Allowed' });
    } catch (error) {
        console.error('Trusty Run API Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
}
