import { ObjectId } from 'mongodb';
import connectToUsersDatabase from './connect.js';
import { cleanText } from './text.js';
import { isHouse } from './house.js';
import { logAdmin } from './admin-log.js';
import { INFO, cleanAnswer } from '../scripts/core/info-requests.js';

// Asking a player for their real name (issue #166; rules in scripts/core/info-requests.js).
// The admins' side is served from utils/moderation.js (?action=admin, admins only):
//   GET &view=info: the newest INFO.shown requests, open ones first, with any answers.
//   POST { kind: 'info', do: 'ask', to: <username>, message }: asks that player (one open request per player).
//   POST { kind: 'info', do: 'close', id }: closes one, answered or not (the player stops seeing an open one).
// The player's side is the header's notifications (utils/notifications.js, ?action=notifications):
//   GET also says `asks`, their open requests (openAsks()), which show as a banner and at the top of the mail panel.
//   POST { do: 'answer', id, answer } answers one (answerAsk()).
// Requests are kept in `info_requests` ({ userId, name, by, message, status: 'open' | 'answered' | 'closed', at,
// answer, answeredAt, closedAt, closedBy }); a TTL index in utils/db.js deletes each one INFO.keepDays after it was
// closed, so a player's real name isn't kept longer than it's needed. The answer is never written to the audit log.

const COLLECTION = 'info_requests';
const CASE_INSENSITIVE = { locale: 'en', strength: 2 };
const OBJECT_ID = /^[0-9a-f]{24}$/i;
const valueOf = (result) => (result && 'value' in result ? result.value : result);
const iso = (d) => (d instanceof Date ? d.toISOString() : d || null);

/**
 * A player's open requests, for the header (newest first).
 * @param {import('mongodb').Db} db the game db
 * @param {string} userId
 */
export async function openAsks(db, userId) {
    try {
        const list = await db.collection(COLLECTION)
            .find({ userId, status: 'open' }, { projection: { message: 1, at: 1 } })
            .sort({ at: -1 }).limit(INFO.open).toArray();
        return list.map((r) => ({ id: String(r._id), message: r.message, at: iso(r.at) }));
    } catch (error) {
        console.error('Info request error:', error);
        return [];
    }
}

/**
 * POST { do: 'answer', id, answer } on ?action=notifications: the player answers one of their open requests.
 */
export async function answerAsk(db, userId, body, res) {
    if (typeof body.id !== 'string' || !OBJECT_ID.test(body.id)) return res.status(400).json({ error: 'Invalid request' });
    const answer = cleanAnswer(body.answer);
    if (!answer) return res.status(400).json({ error: `Write your name (${INFO.answerMin} to ${INFO.answerMax} characters).` });
    const result = await db.collection(COLLECTION).updateOne(
        { _id: new ObjectId(body.id), userId, status: 'open' },
        { $set: { status: 'answered', answer, answeredAt: new Date() } }
    );
    if (!result.matchedCount) return res.status(409).json({ error: 'That question was already answered or closed.' });
    return res.status(200).json({ ok: true, asks: await openAsks(db, userId) });
}

export async function listInfoRequests(db, res) {
    const list = await db.collection(COLLECTION).find({}).sort({ at: -1 }).limit(INFO.shown).toArray();
    const order = { open: 0, answered: 1, closed: 2 };
    list.sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
        max: INFO.messageMax,
        requests: list.map((r) => ({
            id: String(r._id),
            userId: r.userId,
            name: r.name || '',
            by: r.by || '',
            message: r.message,
            status: r.status,
            at: iso(r.at),
            answer: typeof r.answer === 'string' ? r.answer : null,
            answeredAt: iso(r.answeredAt),
            closedAt: iso(r.closedAt),
            closedBy: r.closedBy || null,
        })),
    });
}

export async function infoAction(db, req, res, admin) {
    const body = req.body || {};
    const col = db.collection(COLLECTION);

    if (body.do === 'ask') {
        const message = typeof body.message === 'string' ? cleanText(body.message) : '';
        if (!message || message.length > INFO.messageMax) return res.status(400).json({ error: `Write a message of up to ${INFO.messageMax} characters.` });
        const to = typeof body.to === 'string' ? body.to.trim() : '';
        if (!to || to.length > 100) return res.status(400).json({ error: 'Say who it’s for.' });
        if (isHouse(to)) return res.status(400).json({ error: 'That’s Trusty’s account (the house).' });
        const { db: usersDb } = await connectToUsersDatabase();
        const account = await usersDb.collection('users').findOne(
            { username: to, deletedAt: { $exists: false } },
            { collation: CASE_INSENSITIVE, projection: { username: 1 } }
        );
        if (!account) return res.status(404).json({ error: `Nobody is called ${to}.` });
        const userId = String(account._id);
        if (await col.findOne({ userId, status: 'open' }, { projection: { _id: 1 } })) {
            return res.status(409).json({ error: `${account.username} hasn’t answered the last one yet.` });
        }
        await col.insertOne({ userId, name: account.username, by: admin.username, message, status: 'open', at: new Date() });
        await logAdmin(admin, 'info.ask', `Asked ${account.username}: “${message}”`);
        console.log(`Admin ${admin.username}: asked ${account.username} for their name`);
        return res.status(200).json({ ok: true, to: account.username });
    }

    if (body.do === 'close') {
        if (typeof body.id !== 'string' || !OBJECT_ID.test(body.id)) return res.status(400).json({ error: 'Invalid request' });
        const result = await col.findOneAndUpdate(
            { _id: new ObjectId(body.id), status: { $ne: 'closed' } },
            { $set: { status: 'closed', closedAt: new Date(), closedBy: admin.username } },
            { projection: { name: 1, status: 1 } }
        );
        const closed = valueOf(result);
        if (!closed) return res.status(409).json({ error: 'That one was already closed.' });
        await logAdmin(admin, 'info.close', `${closed.name || 'A player'}’s (${closed.status === 'open' ? 'not answered' : 'answered'})`);
        return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: 'Invalid request' });
}
