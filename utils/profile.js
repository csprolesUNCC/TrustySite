import { connectToDatabase } from './db.js';
import connectToUsersDatabase from './connect.js';
import { authenticateUser } from './auth.js';
import { cleanText } from './text.js';
import { nextRename } from './rename.js';
import { openOrderFor } from './name-orders.js';
import { GRADER_VERSION } from '../scripts/games/draw-grader.js';
import { puzzleNumber, cleanGame, statsFrom } from '../scripts/games/trustle.js';
import { CHANNELS } from '../scripts/media/tv-lineup.js';
import { dayOf, dailyStatus } from '../scripts/rewards/milestones.js';
import { monthOf } from './bank.js';
import { isHouse, houseWinnings } from './house.js';
import { dailyStats } from './daily.js';
import { earnedOf } from '../scripts/rewards/shop.js';
import { cleanAvatarId } from '../scripts/core/avatars.js';
import { pictureStatus } from './avatars.js';

// Profile pages (pages/profile.html), served from api/leaderboard.js as ?action=profile so they don't
// take up another Vercel function.
//   GET ?u=<username>: anyone can see a profile. The stats come from the game data the site already
//     keeps; only the bio is written by the user. Never returns an email. Trusty's own account (utils/house.js)
//     also gets `house: { total, games }`, what he's won from everyone at the casino. Your own profile also says
//     whether you can change your username yet (`rename`, see utils/rename.js). `avatar` is their profile picture's
//     id (utils/avatars.js), and your own profile says whether you can put one up (`picture`).
//   POST { bio }: saves the logged-in user's own bio (in the `profiles` collection of the game db).

const BIO_MAX = 300; // pages/profile.html allows the same

const PNG_DATA_URL = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
const CASE_INSENSITIVE = { locale: 'en', strength: 2 }; // the same collation register.js checks names with

// Your place on a board sorted by `field` (high first). Boards that break ties put earlier scores first
// (`ties: true`, needs a timestamp); the clicker board doesn't break them.
async function rankOf(collection, field, doc, { filter = {}, ties = false } = {}) {
    const ahead = [{ [field]: { $gt: doc[field] } }];
    if (ties && doc.timestamp) ahead.push({ [field]: doc[field], timestamp: { $lt: doc.timestamp } });
    return 1 + await collection.countDocuments({ ...filter, $or: ahead });
}

async function getProfile(req, res) {
    const name = typeof req.query.u === 'string' ? req.query.u.trim() : '';
    if (!name || name.length > 100) return res.status(404).json({ error: 'No one by that name' });

    const { db: usersDb } = await connectToUsersDatabase();
    const account = await usersDb.collection('users').findOne(
        // A deleted account (utils/account-deletion.js) has no profile.
        { username: name, deletedAt: { $exists: false } },
        { collation: CASE_INSENSITIVE, projection: { username: 1, createdAt: 1, usernameChangedAt: 1 } }
    );
    if (!account) return res.status(404).json({ error: 'No one by that name' });

    const userId = String(account._id);
    const db = await connectToDatabase();
    const clicksCol = db.collection('click_game');
    const flappyCol = db.collection('scores');
    const drawCol = db.collection('draw_scores');
    const trustisCol = db.collection('trustis_scores');
    const snakeCol = db.collection('snake_scores');
    const runCol = db.collection('run_scores');
    const best = { sort: { score: -1, timestamp: 1 } };
    const [clickDoc, flappyDoc, drawDoc, trustisDoc, snakeDoc, runDoc, trustleDoc, profileDoc, daily] = await Promise.all([
        clicksCol.findOne({ userId }, { projection: { clicks: 1, tvSeconds: 1, 'bank.stats': 1, daily: 1, 'shop.owned': 1, avatar: 1, avatarBan: 1 } }),
        flappyCol.findOne({ userId }, { ...best, projection: { score: 1, timestamp: 1 } }),
        drawCol.findOne({ userId, grader: GRADER_VERSION }, { ...best, projection: { score: 1, timestamp: 1, drawing: 1 } }),
        trustisCol.findOne({ userId }, { ...best, projection: { score: 1, lines: 1, level: 1, timestamp: 1 } }),
        snakeCol.findOne({ userId }, { ...best, projection: { score: 1, timestamp: 1 } }),
        runCol.findOne({ userId }, { ...best, projection: { score: 1, timestamp: 1 } }),
        db.collection('trustle').findOne({ userId }, { projection: { games: 1 } }),
        db.collection('profiles').findOne({ userId }, { projection: { bio: 1 } }),
        dailyStats(db, userId), // the other sites' games on the Daily Games board (utils/daily.js)
    ]);

    const hasClicks = clickDoc && clickDoc.clicks > 0;
    const hasFlappy = flappyDoc && typeof flappyDoc.score === 'number';
    const hasDraw = drawDoc && typeof drawDoc.score === 'number';
    const hasTrustis = trustisDoc && typeof trustisDoc.score === 'number';
    const hasSnake = snakeDoc && typeof snakeDoc.score === 'number';
    const hasRun = runDoc && typeof runDoc.score === 'number';
    const [clickRank, flappyRank, drawRank, trustisRank, snakeRank, runRank] = await Promise.all([
        hasClicks ? rankOf(clicksCol, 'clicks', clickDoc) : null,
        hasFlappy ? rankOf(flappyCol, 'score', flappyDoc, { ties: true }) : null,
        hasDraw ? rankOf(drawCol, 'score', drawDoc, { filter: { grader: GRADER_VERSION }, ties: true }) : null,
        hasTrustis ? rankOf(trustisCol, 'score', trustisDoc, { ties: true }) : null,
        hasSnake ? rankOf(snakeCol, 'score', snakeDoc, { ties: true }) : null,
        hasRun ? rankOf(runCol, 'score', runDoc, { ties: true }) : null,
    ]);

    // Trustle stats are worked out from the synced history, the same way the game page does it.
    const history = {};
    for (const [key, game] of Object.entries((trustleDoc && trustleDoc.games) || {})) {
        const n = Number(key);
        const clean = cleanGame(n, game);
        if (clean) history[n] = clean;
    }
    const trustle = statsFrom(history, puzzleNumber());

    // Seconds of Trusty TV watched on each channel (api/clicks.js adds them up).
    const tv = {};
    const watched = (clickDoc && clickDoc.tvSeconds) || {};
    for (const { key } of CHANNELS) {
        if (Number(watched[key]) > 0) tv[key] = Number(watched[key]);
    }

    // How betting clicks went this month (utils/bank.js keeps a running total per game), for games played.
    const month = monthOf(new Date());
    const stats = (clickDoc && clickDoc.bank && clickDoc.bank.stats) || {};
    const bets = {};
    for (const game of ['blackjack', 'craps', 'slots', 'poker', 'roulette', 'plinko', 'fever']) {
        if (stats[game] && Number.isFinite(stats[game][month])) bets[game] = stats[game][month];
    }

    // Trusty's own account also has the house's casino winnings (utils/house.js).
    const house = isHouse(account.username) ? await houseWinnings(clicksCol) : null;

    const me = authenticateUser(req);
    const isMe = Boolean(me && String(me.userId) === userId);
    const memberSince = account.createdAt || account._id.getTimestamp();
    return res.status(200).json({
        username: account.username,
        memberSince,
        isMe,
        // Their profile picture's id (utils/avatars.js), and on your own profile whether you can put one up.
        avatar: cleanAvatarId(clickDoc && clickDoc.avatar),
        picture: isMe ? await pictureStatus(db, userId, memberSince, clickDoc) : null,
        // Trusty's account can't change its username; `next` is when everyone else can again (null: now). While the
        // admins have asked them to change it (`ordered`, utils/name-orders.js), they can now.
        rename: isMe ? await renameStatus(account, userId) : null,
        bio: profileDoc && typeof profileDoc.bio === 'string' ? profileDoc.bio : '',
        // `streak`: days in a row they've collected the header clicker's daily bonus (api/clicks.js), 0 once one's missed.
        clicks: hasClicks ? { total: clickDoc.clicks, rank: clickRank, streak: dailyStatus(clickDoc.daily, dayOf(new Date())).streak } : null,
        bets,
        house,
        flappy: hasFlappy ? { score: flappyDoc.score, rank: flappyRank } : null,
        draw: hasDraw ? {
            score: drawDoc.score,
            rank: drawRank,
            drawing: typeof drawDoc.drawing === 'string' && PNG_DATA_URL.test(drawDoc.drawing) ? drawDoc.drawing : null,
            // For the Report button (utils/moderation.js)
            id: String(drawDoc._id),
            at: drawDoc.timestamp,
        } : null,
        trustis: hasTrustis ? { score: trustisDoc.score, rank: trustisRank, lines: trustisDoc.lines, level: trustisDoc.level } : null,
        snake: hasSnake ? { score: snakeDoc.score, rank: snakeRank } : null,
        run: hasRun ? { score: runDoc.score, rank: runRank } : null,
        trustle: trustle.played ? trustle : null,
        daily,
        tv,
        // The Item Shop's earned items they've claimed (scripts/rewards/shop.js), for the trophy shelf.
        earned: earnedOf(clickDoc && clickDoc.shop && clickDoc.shop.owned),
    });
}

async function saveBio(req, res) {
    const user = authenticateUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required' });

    const sent = req.body && req.body.bio;
    if (typeof sent !== 'string' || sent.length > BIO_MAX * 10) return res.status(400).json({ error: 'Invalid bio' });
    const bio = cleanText(sent);
    if (bio.length > BIO_MAX) return res.status(400).json({ error: `Keep your bio to ${BIO_MAX} characters.` });

    const db = await connectToDatabase();
    await db.collection('profiles').updateOne(
        { userId: user.userId },
        { $set: { userId: user.userId, username: user.username, bio, updatedAt: new Date() } },
        { upsert: true }
    );
    return res.status(200).json({ bio });
}

async function renameStatus(account, userId) {
    const ordered = Boolean(await openOrderFor(userId));
    return { house: isHouse(account.username), next: ordered ? null : nextRename(account), ordered };
}

export default async function profile(req, res) {
    try {
        if (req.method === 'GET') return await getProfile(req, res);
        if (req.method === 'POST') return await saveBio(req, res);
        return res.status(405).json({ message: 'Method Not Allowed' });
    } catch (error) {
        console.error('Profile API Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
}
