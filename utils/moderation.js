import { ObjectId } from 'mongodb';
import { connectToDatabase } from './db.js';
import connectToUsersDatabase from './connect.js';
import { authenticateUser, isAdmin } from './auth.js';
import { badWordsIn } from './bad-words.js';
import { currentAccount } from './rename.js';
import { GRADER_VERSION } from '../scripts/games/draw-grader.js';
import { listFlagged, moderateScore } from './daily.js';
import { listPayments } from './transfer.js';
import { emailOverview, adminEmail } from './admin-email.js';
import { announceOverview, announce } from './announce.js';
import { logAdmin, listLog } from './admin-log.js';
import { siteStats, siteHealth, shopOverview } from './admin-site.js';
import { analyticsOverview } from './analytics.js';
import { listRequests, tagRequest } from './feature-requests.js';
import { listDeletions, accountAction } from './account-deletion.js';
import { listAvatars, sendAvatarToAdmin, moderateAvatar } from './avatars.js';
import { listDmReports, moderateDm } from './dms.js';
import { listBios, moderateBio } from './bios.js';
import { listInfoRequests, infoAction } from './info-requests.js';
import { listRenames, renameAction } from './name-orders.js';

// Reporting Draw Trusty drawings, and the admin panel (pages/admin.html). Both are served from existing
// functions so they don't take up more Vercel functions:
//   POST /api/draw-api?action=report { id, at }: a logged-in player reports someone else's drawing, once.
//   /api/leaderboard?action=admin, for admins only (ADMINS in utils/auth.js):
//     GET &view=drawings: the drawings on the site, most reported first, without the images.
//     GET &view=drawing&id=&at=: one drawing as a PNG, so the list doesn't have to carry every image.
//     GET &view=users: every username and its email, newest first, with any bad words in the name (utils/bad-words.js).
//     POST { do: 'remove' | 'dismiss', id, at }: delete a drawing along with its score, or clear its reports.
//     GET &view=avatars: profile pictures, most reported first, and the accounts blocked from putting them up.
//     GET &view=avatar&id=: one picture, even one reports took down (utils/avatars.js).
//     POST { kind: 'avatar', do: 'remove' | 'block' | 'dismiss', id } or { kind: 'avatar', do: 'unblock', userId }.
//     GET &view=dms: reported conversations (as they were when reported) and accounts stopped from sending messages
//       (utils/dms.js). The only messages the admin panel ever shows are the ones someone reported.
//     POST { kind: 'dm', do: 'dismiss' | 'ban', id } or { kind: 'dm', do: 'unban', userId }.
//     GET &view=bios: every bio that isn't empty, newest first, with any bad words in it (utils/bios.js).
//     POST { kind: 'bio', do: 'remove', userId | username, bio }: empty a player's bio.
//     GET &view=daily: Daily Games results that were flagged or reported (utils/daily.js).
//     POST { kind: 'daily', do: 'remove' | 'dismiss', id }: take one down, or clear its flags and reports.
//     GET &view=transfers: HayPay payments of TRANSFER.review clicks or more, newest first (utils/transfer.js).
//     GET &view=email: how many accounts an email to everyone reaches, and the last ones sent (utils/admin-email.js).
//     POST { kind: 'email', do: 'test' | 'send', subject, message }: email yourself a test, or every account.
//     GET &view=announce: the last notifications sent from the panel (utils/announce.js).
//     POST { kind: 'announce', to: 'everyone' | <username>, text }: a notification under the mail button.
//     GET &view=info: requests to players for their real name, with their answers (utils/info-requests.js).
//     POST { kind: 'info', do: 'ask', to, message } or { kind: 'info', do: 'close', id }: ask a player, or close one.
//     GET &view=renames: username changes the admins asked for (utils/name-orders.js); applies any that ran out.
//     POST { kind: 'rename', do: 'order', to, reason, days, name } or { kind: 'rename', do: 'now' | 'cancel', id }.
//     GET &view=requests: every feature request, newest first (utils/feature-requests.js).
//     POST { kind: 'request', id, status, payout }: tag one, which notifies its player (and pays them once it's built).
//     GET &view=deletions: account deletions waiting for an OK, and recently deleted accounts (utils/account-deletion.js).
//     POST { kind: 'account', do: 'request' | 'approve' | 'cancel' | 'restore', ... }: deleting an account takes both admins.
//     GET &view=log: the audit log, every admin action newest first (utils/admin-log.js).
//     GET &view=stats | health | shop: the overviews (utils/admin-site.js), read-only.
//     GET &view=analytics&range=&path=...: web analytics, visitors and page views (utils/analytics.js), read-only.
// Every change an admin makes here (and in events, the weekly boards and the Latest Update) goes in the audit log.
// Reports live on the drawing's document in `draw_scores`: `reportedBy` lists everyone who reported it (so
// nobody can report it twice) and `reports` counts the ones an admin hasn't cleared yet. A new high score
// replaces the drawing and starts both over (api/draw-api.js).

const PNG_PREFIX = 'data:image/png;base64,';
const PNG_DATA_URL = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
const OBJECT_ID = /^[0-9a-f]{24}$/i;
const MAX_DRAWINGS = 500;
const MAX_USERS = 5000;

// Only drawings from the current grader are shown anywhere on the site, so those are the ones to check.
const CURRENT = { grader: GRADER_VERSION };

// The drawing a page showed: its id plus when it was saved (`at`). A new high score keeps the id but
// swaps the drawing, so checking both means a report or removal never lands on a drawing nobody saw.
function drawingRef(source) {
    const { id, at } = source || {};
    if (typeof id !== 'string' || !OBJECT_ID.test(id) || typeof at !== 'string') return null;
    const timestamp = new Date(at);
    if (Number.isNaN(timestamp.getTime())) return null;
    return { _id: new ObjectId(id), timestamp, ...CURRENT };
}

export async function reportDrawing(req, res) {
    if (req.method !== 'POST') return res.status(405).json({ message: 'Method Not Allowed' });
    const user = authenticateUser(req);
    if (!user) return res.status(401).json({ error: 'Log in to report drawings.' });
    const ref = drawingRef(req.body);
    if (!ref) return res.status(400).json({ error: 'Invalid drawing' });

    try {
        const db = await connectToDatabase();
        const drawings = db.collection('draw_scores');
        const me = String(user.userId);
        const reported = await drawings.updateOne(
            { ...ref, userId: { $ne: me }, reportedBy: { $ne: me } },
            { $push: { reportedBy: me }, $inc: { reports: 1 } }
        );
        if (reported.matchedCount) return res.status(201).json({ message: 'Reported' });

        // Nothing changed: the drawing is gone or was replaced, it's yours, or you already reported it.
        const drawing = await drawings.findOne(ref, { projection: { userId: 1 } });
        if (!drawing) return res.status(404).json({ error: 'That drawing has been replaced or taken down.' });
        if (String(drawing.userId) === me) return res.status(400).json({ error: 'You can’t report your own drawing.' });
        return res.status(200).json({ message: 'Already reported' });
    } catch (error) {
        console.error('Report API Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
}

async function listDrawings(res) {
    const db = await connectToDatabase();
    const drawings = db.collection('draw_scores');
    const [list, total] = await Promise.all([
        drawings.aggregate([
            { $match: CURRENT },
            { $project: { name: 1, score: 1, timestamp: 1, reports: { $ifNull: ['$reports', 0] } } },
            { $sort: { reports: -1, timestamp: -1 } },
            { $limit: MAX_DRAWINGS },
        ]).toArray(),
        drawings.countDocuments(CURRENT),
    ]);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
        total,
        drawings: list.map((d) => ({ id: String(d._id), name: d.name, score: d.score, at: d.timestamp, reports: d.reports })),
    });
}

async function sendDrawing(req, res) {
    const ref = drawingRef(req.query);
    if (!ref) return res.status(400).json({ error: 'Invalid drawing' });
    const db = await connectToDatabase();
    const drawing = await db.collection('draw_scores').findOne(ref, { projection: { drawing: 1 } });
    if (!drawing || typeof drawing.drawing !== 'string' || !PNG_DATA_URL.test(drawing.drawing)) {
        return res.status(404).json({ error: 'No such drawing' });
    }
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // An id and `at` always mean the same picture, so the browser can keep it.
    res.setHeader('Cache-Control', 'private, max-age=86400, immutable');
    return res.status(200).send(Buffer.from(drawing.drawing.slice(PNG_PREFIX.length), 'base64'));
}

async function listUsers(res) {
    const { db } = await connectToUsersDatabase();
    const accounts = db.collection('users');
    const [list, total] = await Promise.all([
        // Deleted accounts (utils/account-deletion.js) are listed in the Account deletions panel instead.
        accounts.find({ deletedAt: { $exists: false } }, { projection: { username: 1, email: 1, createdAt: 1 } }).sort({ _id: -1 }).limit(MAX_USERS).toArray(),
        accounts.countDocuments({ deletedAt: { $exists: false } }),
    ]);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
        total,
        users: list.map((account) => {
            const name = typeof account.username === 'string' ? account.username : '';
            const email = typeof account.email === 'string' ? account.email : '';
            return { id: String(account._id), name, email, joined: account.createdAt || account._id.getTimestamp(), flags: badWordsIn(name) };
        }),
    });
}

async function moderateDaily(body, res, admin) {
    const done = await moderateScore(body);
    if (done === null) return res.status(400).json({ error: 'Invalid request' });
    if (!done) return res.status(409).json({ error: 'That result was already taken down.' });
    console.log(`Admin ${admin.username}: ${body.do} daily result ${body.id}`);
    const result = await (await connectToDatabase()).collection('daily_scores')
        .findOne({ _id: new ObjectId(body.id) }, { projection: { name: 1, game: 1, n: 1 } }).catch(() => null);
    await logAdmin(admin, body.do === 'remove' ? 'daily.remove' : 'daily.dismiss',
        result ? `${result.name}’s ${result.game}${result.n != null ? ` #${result.n}` : ''}` : body.id);
    return res.status(200).json({ ok: true });
}

async function moderate(req, res, admin) {
    const body = req.body || {};
    if (body.kind === 'daily') return moderateDaily(body, res, admin);
    const ref = drawingRef(body);
    if (!ref || (body.do !== 'remove' && body.do !== 'dismiss')) return res.status(400).json({ error: 'Invalid request' });

    const db = await connectToDatabase();
    const drawings = db.collection('draw_scores');
    let done;
    let detail = body.id;
    if (body.do === 'remove') {
        const result = await drawings.findOneAndDelete(ref, { projection: { userId: 1, name: 1, score: 1 } });
        const removed = result && 'value' in result ? result.value : result;
        done = Boolean(removed);
        if (removed) detail = `${removed.name}’s ${removed.score}% drawing`;
        // The same drawing on this week's board (utils/weekly.js saves it with the drawing's timestamp) comes
        // down too, so it can't win a prize.
        if (removed) {
            await db.collection('weekly_scores').updateMany(
                { game: 'draw', userId: removed.userId, timestamp: ref.timestamp },
                { $set: { removed: true, removedBy: admin.username } }
            );
        }
    } else {
        const result = await drawings.findOneAndUpdate(ref, { $set: { reports: 0 } }, { projection: { name: 1, score: 1 } });
        const drawing = result && 'value' in result ? result.value : result;
        done = Boolean(drawing);
        if (drawing) detail = `${drawing.name}’s ${drawing.score}% drawing`;
    }
    if (!done) {
        return res.status(409).json({ error: 'That drawing was replaced or taken down since the page loaded.' });
    }
    console.log(`Admin ${admin.username}: ${body.do} drawing ${body.id}`);
    await logAdmin(admin, body.do === 'remove' ? 'drawing.remove' : 'drawing.dismiss', detail);
    return res.status(200).json({ ok: true });
}

export default async function adminApi(req, res) {
    const user = authenticateUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required' });
    if (!isAdmin(user)) return res.status(403).json({ error: 'Admins only' });

    try {
        // An admin's login from before their password was reset doesn't count here either.
        if ((await currentAccount(user)).revoked) return res.status(401).json({ error: 'Authentication required' });
        const { view } = req.query;
        if (req.method === 'GET' && view === 'drawings') return await listDrawings(res);
        if (req.method === 'GET' && view === 'drawing') return await sendDrawing(req, res);
        if (req.method === 'GET' && view === 'users') return await listUsers(res);
        if (req.method === 'GET' && view === 'avatars') return await listAvatars(res);
        if (req.method === 'GET' && view === 'avatar') return await sendAvatarToAdmin(req, res);
        if (req.method === 'POST' && req.body?.kind === 'avatar') return await moderateAvatar(req, res, user);
        if (req.method === 'GET' && view === 'dms') return await listDmReports(res);
        if (req.method === 'POST' && req.body?.kind === 'dm') return await moderateDm(req, res, user);
        if (req.method === 'GET' && view === 'bios') return await listBios(res);
        if (req.method === 'POST' && req.body?.kind === 'bio') return await moderateBio(req, res, user);
        if (req.method === 'GET' && view === 'daily') {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(200).json({ results: await listFlagged() });
        }
        if (req.method === 'GET' && view === 'transfers') {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(200).json({ payments: await listPayments() });
        }
        if (req.method === 'GET' && view === 'email') return await emailOverview(res);
        if (req.method === 'GET' && view === 'announce') return await announceOverview(res);
        if (req.method === 'GET' && view === 'info') return await listInfoRequests(await connectToDatabase(), res);
        if (req.method === 'POST' && req.body?.kind === 'info') return await infoAction(await connectToDatabase(), req, res, user);
        if (req.method === 'GET' && view === 'renames') return await listRenames(req, res);
        if (req.method === 'POST' && req.body?.kind === 'rename') return await renameAction(req, res, user);
        if (req.method === 'GET' && view === 'requests') {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(200).json({ requests: await listRequests() });
        }
        if (req.method === 'GET' && view === 'log') {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(200).json({ log: await listLog() });
        }
        if (req.method === 'GET' && view === 'deletions') return await listDeletions(res, user);
        if (req.method === 'POST' && req.body?.kind === 'account') return await accountAction(req, res, user);
        if (req.method === 'GET' && view === 'stats') return await siteStats(res);
        if (req.method === 'GET' && view === 'health') return await siteHealth(res);
        if (req.method === 'GET' && view === 'shop') return await shopOverview(res);
        if (req.method === 'GET' && view === 'analytics') return await analyticsOverview(req, res);
        if (req.method === 'POST' && req.body?.kind === 'request') return await tagRequest(req, res, user);
        if (req.method === 'POST' && req.body?.kind === 'announce') return await announce(req, res, user);
        if (req.method === 'POST' && req.body?.kind === 'email') return await adminEmail(req, res, user);
        if (req.method === 'POST') return await moderate(req, res, user);
        return res.status(400).json({ error: 'Invalid request' });
    } catch (error) {
        console.error('Admin API Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
}
