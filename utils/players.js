import { connectToDatabase } from './db.js';
import connectToUsersDatabase from './connect.js';
import { cachePublic } from './cache.js';
import { HOUSE_NAME, isHouse } from './house.js';
import { PLAYERS, cleanPage, cleanQuery, escapeRegex } from '../scripts/core/players.js';

// The Players page (pages/players.html, rules in scripts/core/players.js), served as ?action=players on
// api/leaderboard.js so it doesn't take up another Vercel function. Public and the same for everyone, so Vercel's
// CDN keeps every answer for CACHE_SECONDS.
//   GET [&page=N]: { newest, everyone, total, page, more }. `newest` is the PLAYERS.newest newest accounts
//     ({ name, joined }), `everyone` a page of everyone who has a click_game document, A to Z ({ name, clicks }).
//   GET &q=<start of a name>: { names } — up to PLAYERS.search accounts whose name starts with it ({ name, clicks }).
// Pictures and name styles come the way they do everywhere else (styleName() and avatarFor() in site.js). Deleted
// accounts and Trusty's (the house) are never listed; no email or id ever leaves here.

const CACHE_SECONDS = 60;
const CASE_INSENSITIVE = { locale: 'en', strength: 2 }; // the same collation usernames are checked with
const NOT_DELETED = { deletedAt: { $exists: false } };

const joinedOf = (account) => account.createdAt || account._id.getTimestamp();

async function newest(usersDb) {
    const accounts = await usersDb.collection('users').find(NOT_DELETED, { projection: { username: 1, createdAt: 1 } })
        .sort({ _id: -1 }).limit(PLAYERS.newest + 1).toArray();
    return accounts.filter((a) => typeof a.username === 'string' && !isHouse(a.username))
        .slice(0, PLAYERS.newest).map((a) => ({ name: a.username, joined: joinedOf(a) }));
}

async function everyone(db, page) {
    const games = db.collection('click_game');
    // With the collation, $ne leaves out the house's name whatever its capitals.
    const filter = { username: { $type: 'string', $ne: HOUSE_NAME } };
    const [list, total] = await Promise.all([
        games.find(filter, { projection: { _id: 0, username: 1, clicks: 1 } }).collation(CASE_INSENSITIVE)
            .sort({ username: 1 }).skip(page * PLAYERS.perPage).limit(PLAYERS.perPage).toArray(),
        games.countDocuments(filter, { collation: CASE_INSENSITIVE }),
    ]);
    return { list: list.map((d) => ({ name: d.username, clicks: Math.max(0, Number(d.clicks) || 0) })), total };
}

async function search(db, usersDb, q) {
    const accounts = await usersDb.collection('users').find(
        { username: { $regex: `^${escapeRegex(q)}`, $options: 'i' }, ...NOT_DELETED },
        { projection: { username: 1 } }
    ).sort({ username: 1 }).limit(PLAYERS.search + 1).toArray();
    const found = accounts.filter((a) => typeof a.username === 'string' && !isHouse(a.username)).slice(0, PLAYERS.search);
    const clicks = new Map((await db.collection('click_game').find(
        { userId: { $in: found.map((a) => String(a._id)) } },
        { projection: { _id: 0, userId: 1, clicks: 1 } }
    ).toArray()).map((d) => [d.userId, Math.max(0, Number(d.clicks) || 0)]));
    return found.map((a) => ({ name: a.username, clicks: clicks.get(String(a._id)) || 0 }));
}

export default async function players(req, res) {
    if (req.method !== 'GET') return res.status(405).json({ message: 'Method Not Allowed' });
    const page = cleanPage(req.query.page);
    if (page === null) return res.status(400).json({ error: 'Invalid page' });
    const asked = req.query.q;
    if (asked != null && typeof asked !== 'string') return res.status(400).json({ error: 'Invalid search' });
    const q = cleanQuery(asked);
    if (asked != null && !q) {
        cachePublic(req, res, CACHE_SECONDS);
        return res.status(200).json({ names: [] });
    }
    try {
        const [db, { db: usersDb }] = await Promise.all([connectToDatabase(), connectToUsersDatabase()]);
        if (q) {
            const names = await search(db, usersDb, q);
            cachePublic(req, res, CACHE_SECONDS);
            return res.status(200).json({ names });
        }
        const [fresh, all] = await Promise.all([page === 0 ? newest(usersDb) : [], everyone(db, page)]);
        cachePublic(req, res, CACHE_SECONDS);
        return res.status(200).json({
            newest: fresh, everyone: all.list, total: all.total, page,
            more: (page + 1) * PLAYERS.perPage < all.total,
        });
    } catch (error) {
        console.error('Players API Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
}
