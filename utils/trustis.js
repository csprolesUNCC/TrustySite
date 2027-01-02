import { connectToDatabase } from './db.js';
import { authenticateUser } from './auth.js';
import { cachePublic } from './cache.js';
import { rewardGame } from './game-rewards.js';
import { recordWeekly } from './weekly.js';
import { boardBefore, notifyPassed } from './notifications.js';

// The Trustis leaderboard (pages/games/trustis.html), served from api/leaderboard.js as ?action=trustis so it
// doesn't take up another Vercel function. `trustis_scores` keeps each player's best game.
//   GET: the top 10, [{ name, score }].
//   GET &personal=1: the logged-in player's best, { highScore } (0 when logged out).
//   POST { score, lines, level }: a finished game. Saved (201) if it beats the player's best, otherwise 200.
//     Either way it pays the game's clicks: `reward` is { added, clicks, today, cap }, or null if that failed.
// Like Flappy Trusty's, the score comes from the browser, so all this can check is that it adds up.

const MAX_START_LEVEL = 15; // the game's start level picker goes up to the same

const MAX_LINES = 2000; // 5,000 pieces without a break: far past anything a person plays in one game
const FIELD_CELLS = 400; // 10 columns, 20 rows on show and 20 hidden above them

// More than any game with these lines and this level could score, going by the page's own scoring (award() in
// pages/games/trustis.html), so a real game is never turned away. Every line is counted as if it paid the most a
// line can at the final level: 1,200 for a back-to-back T-Spin Single, 800 for a perfect clear, and 50 a step of a
// combo, which can't go past 67 (each clear in a row takes at least 6 cells off the field). Then the pieces it took,
// 4 cells each: up to 100 points for dropping each one, and 400 x level for a T-Spin that clears nothing (T is one
// piece in 7).
export function mostPoints(lines, level) {
    const pieces = Math.ceil((10 * lines + FIELD_CELLS) / 4);
    const spins = Math.ceil(pieces / 7) + 1;
    return level * (lines * (2000 + 50 * Math.min(lines, 67)) + 400 * spins) + 100 * pieces;
}

// Whole numbers, the level has to be a start level plus one for every 10 lines, as in the game, and the score has to
// be one those lines could make.
export function cleanGame(body) {
    const { score, lines, level } = body || {};
    if (![score, lines, level].every((n) => Number.isSafeInteger(n) && n >= 0)) return null;
    const startLevel = level - Math.floor(lines / 10);
    if (startLevel < 1 || startLevel > MAX_START_LEVEL) return null;
    if (lines > MAX_LINES || score > mostPoints(lines, level)) return null;
    return { score, lines, level };
}

async function getScores(req, res) {
    const db = await connectToDatabase();
    const collection = db.collection('trustis_scores');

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
    const collection = db.collection('trustis_scores');
    const saved = { ...game, name: user.username, timestamp: new Date() };
    // Every finished game earns clicks (utils/game-rewards.js), best or not, and goes on this week's board
    // (utils/weekly.js) if it's their best this week.
    // The board as it was, so a new best can tell anyone it passes on the top 10 (utils/notifications.js).
    const [reward, , top] = await Promise.all([rewardGame(user, 'trustis', game.score), recordWeekly(user, 'trustis', game.score), boardBefore(collection)]);

    // Only ever raise a player's best: replace a lower one, or save their first game.
    const raised = await collection.updateOne({ userId: user.userId, score: { $lt: game.score } }, { $set: saved });
    const first = raised.matchedCount ? null : await collection.updateOne({ userId: user.userId }, { $setOnInsert: saved }, { upsert: true });
    if (raised.matchedCount || first.upsertedCount) {
        await notifyPassed('trustis', top, user, game.score);
        return res.status(201).json({ message: 'Score saved!', reward });
    }
    return res.status(200).json({ message: 'Not a new high score', reward });
}

export default async function trustis(req, res) {
    try {
        if (req.method === 'GET') return await getScores(req, res);
        if (req.method === 'POST') return await saveScore(req, res);
        return res.status(405).json({ message: 'Method Not Allowed' });
    } catch (error) {
        console.error('Trustis API Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
}
