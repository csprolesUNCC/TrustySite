import { ObjectId } from 'mongodb';
import { connectToDatabase } from './db.js';
import { authenticateUser } from './auth.js';
import { countHit } from './rate-limit.js';
import { notify } from './notifications.js';
import { logAdmin } from './admin-log.js';
import { REQUEST, STATUSES, cleanRequest, cleanPayout, canTag } from '../scripts/core/feature-requests.js';

// Feature requests (rules in scripts/core/feature-requests.js). Players send them from the header's 💡 button;
// served from api/leaderboard.js as ?action=requests so they don't take up another Vercel function:
//   GET (logged in): { requests }: your newest REQUEST.shown, with where each one is.
//   POST { title, text } (logged in): sends one (at most REQUEST.perDay a day).
// The admin panel's Feature requests panel uses ?action=admin (utils/moderation.js, admins only):
//   GET &view=requests: every request, newest first (listRequests()).
//   POST { kind: 'request', id, status, payout }: tags one (tagRequest()). Each change leaves the player a
//   notification; tagging an approved or planned one `done` (built) pays them `payout` clicks, once.
// `feature_requests` keeps { userId, name, title, text, status, at, updatedAt, history: [{ status, by, at }], payout }.

const COLLECTION = 'feature_requests';
const OBJECT_ID = /^[0-9a-f]{24}$/i;
const MAX_LISTED = 500;
const DAY_MS = 24 * 60 * 60 * 1000;

const shown = (r) => ({
    id: String(r._id),
    title: r.title,
    text: r.text || '',
    status: r.status,
    at: r.at,
    updatedAt: r.updatedAt || r.at,
    payout: r.status === 'done' ? r.payout || 0 : undefined,
});

export default async function featureRequests(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    const user = authenticateUser(req);
    if (!user || user.userId == null) return res.status(401).json({ error: 'Log in to request a feature.' });
    const userId = String(user.userId);

    try {
        const col = (await connectToDatabase()).collection(COLLECTION);

        if (req.method === 'GET') {
            const list = await col.find({ userId }).sort({ at: -1 }).limit(REQUEST.shown).toArray();
            return res.status(200).json({ requests: list.map(shown) });
        }

        if (req.method === 'POST') {
            const request = cleanRequest(req.body);
            if (request.error) return res.status(400).json({ error: request.error });
            if (await countHit(`feature-request:${userId}`, DAY_MS) > REQUEST.perDay) {
                return res.status(429).json({ error: `That’s ${REQUEST.perDay} requests today already. Send another tomorrow!` });
            }
            const at = new Date();
            const doc = { userId, name: String(user.username || ''), ...request, status: 'new', at, updatedAt: at, history: [] };
            const { insertedId } = await col.insertOne(doc);
            return res.status(201).json({ request: shown({ ...doc, _id: insertedId }) });
        }

        return res.status(405).json({ message: 'Method Not Allowed' });
    } catch (error) {
        console.error('Feature requests API Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
}

/**
 * Every request for the admin panel, newest first, with who sent it.
 */
export async function listRequests() {
    const col = (await connectToDatabase()).collection(COLLECTION);
    const list = await col.find({}).sort({ at: -1 }).limit(MAX_LISTED).toArray();
    return list.map((r) => ({
        ...shown(r),
        name: r.name,
        history: (Array.isArray(r.history) ? r.history : []).map(({ status, by, at }) => ({ status, by, at })),
    }));
}

// Pays a built request's player: the same upsert the weekly prizes use for someone who's never clicked Trusty.
async function pay(db, request, payout) {
    await db.collection('click_game').updateOne(
        { userId: request.userId },
        { $inc: { clicks: payout }, $setOnInsert: { username: request.name, recent: [] } },
        { upsert: true }
    );
}

/**
 * An admin tags a request. Only goes in if the request is still what was read (so two admins can't both pay it).
 */
export async function tagRequest(req, res, admin) {
    const body = req.body || {};
    if (typeof body.id !== 'string' || !OBJECT_ID.test(body.id) || typeof body.status !== 'string' || !Object.hasOwn(STATUSES, body.status)) {
        return res.status(400).json({ error: 'Invalid request' });
    }
    const payout = body.status === 'done' ? cleanPayout(body.payout) : 0;
    if (payout === null) return res.status(400).json({ error: `Pick a payout of 0 to ${REQUEST.maxPayout.toLocaleString('en-US')} clicks.` });

    const db = await connectToDatabase();
    const col = db.collection(COLLECTION);
    const _id = new ObjectId(body.id);
    const request = await col.findOne({ _id });
    if (!request) return res.status(404).json({ error: 'That request isn’t there any more.' });
    if (!canTag(request.status, body.status)) {
        const why = request.status === 'done' ? 'It’s already built and paid.'
            : request.status === body.status ? `It’s already ${STATUSES[body.status].toLowerCase()}.`
            : 'Only an approved or planned request can be marked built.';
        return res.status(409).json({ error: why });
    }

    const at = new Date();
    const updated = await col.updateOne(
        { _id, status: request.status },
        {
            $set: { status: body.status, updatedAt: at, ...(body.status === 'done' ? { payout } : {}) },
            $push: { history: { status: body.status, by: admin.username, at } },
        }
    );
    if (!updated.modifiedCount) return res.status(409).json({ error: 'Someone else changed it since the page loaded. Reload to see it.' });

    if (body.status === 'done' && payout > 0) await pay(db, request, payout);
    await notify(request.userId, { kind: 'request', title: request.title, status: body.status, ...(body.status === 'done' ? { payout } : {}) }, db);
    await logAdmin(admin, 'request.tag', `${request.name}’s “${request.title}”: ${STATUSES[body.status]}${body.status === 'done' ? ` (paid ${payout})` : ''}`);
    console.log(`Admin ${admin.username}: feature request ${body.id} → ${body.status}`);
    return res.status(200).json({ ok: true, status: body.status, payout: body.status === 'done' ? payout : undefined });
}
