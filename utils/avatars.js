import { ObjectId, Binary } from 'mongodb';
import { connectToDatabase } from './db.js';
import connectToUsersDatabase from './connect.js';
import { authenticateUser, tokenRevoked } from './auth.js';
import { countHit } from './rate-limit.js';
import { logAdmin } from './admin-log.js';
import { notifyAdmins } from './notifications.js';
import { processImage } from './avatar-image.js';
import { AVATAR, cleanAvatarId, cleanUpload, canUpload, uploadableAt } from '../scripts/core/avatars.js';

// Profile pictures (rules in scripts/core/avatars.js), served from api/leaderboard.js as ?action=avatar so they
// don't take up another Vercel function.
//   GET &id=<id>[&s=small]: the picture, as a JPEG. A picture never changes under its id (a new one gets a new id),
//     so browsers keep it for a year; Vercel's CDN keeps it for CDN_SECONDS, which is how long one an admin takes
//     down can still be fetched by someone who kept its address (pages stop showing it straight away).
//   POST { do: 'upload', image } (logged in): puts up a picture, a AVATAR.size-pixel square JPEG as a data URL. It's
//     decoded and encoded again (processImage() in utils/avatar-image.js), so nothing in the file but its pixels is
//     ever kept. The
//     account has to be AVATAR.minAgeDays old, can't be blocked by an admin, and can put up AVATAR.perDay a day.
//   POST { do: 'remove' } (logged in): takes yours down.
//   POST { do: 'report', id } (logged in): reports someone else's, once. AVATAR.hideAt reports take it down until an
//     admin looks, unless an admin already said it's fine.
// Pictures are kept in `avatars`: { _id, userId, username, big, small, at, reports, reportedBy, hidden, cleared }.
// The one showing is `avatar` (its id) on the account's `click_game` document, so the batch of name styles every
// page asks for (styles() in utils/shop.js) can say who has one without another query; `avatarBan` there stops an
// account putting any up (the admin panel's Profile pictures panel, below). A replaced or removed picture is
// deleted; one taken down by reports stays (`hidden`) until an admin removes it or says it's fine.

const DAY_MS = 24 * 60 * 60 * 1000;
const CDN_SECONDS = 60 * 60;
const MAX_LISTED = 200;
const unwrap = (result) => (result && 'value' in result ? result.value : result);

/* ---------- Players ---------- */

// The account in the users db: when it was made and whether this login still counts.
async function accountOf(user) {
    if (!ObjectId.isValid(String(user.userId))) return null;
    const { db } = await connectToUsersDatabase();
    const account = await db.collection('users').findOne(
        { _id: new ObjectId(String(user.userId)) },
        { projection: { username: 1, createdAt: 1, passwordChangedAt: 1, deletedAt: 1 } }
    );
    if (!account || account.deletedAt || tokenRevoked(user, account)) return null;
    return { username: typeof account.username === 'string' ? account.username : user.username, joined: account.createdAt || account._id.getTimestamp() };
}

/**
 * What the profile page needs to show its owner about their picture: when they can put one up, whether an admin
 * stopped them, and whether their last one was taken down by reports.
 * @param {import('mongodb').Db} db
 * @param {string} userId
 * @param {Date} joined
 * @param {object|null} clickDoc - Their click_game document, with `avatarBan`.
 */
export async function pictureStatus(db, userId, joined, clickDoc, now = new Date()) {
    const hidden = await db.collection('avatars').findOne({ userId, hidden: true }, { projection: { _id: 1 } }).catch(() => null);
    return {
        canUpload: canUpload(joined, now),
        uploadableAt: uploadableAt(joined),
        blocked: Boolean(clickDoc && clickDoc.avatarBan),
        hidden: Boolean(hidden),
    };
}

async function upload(req, res, user, db) {
    const data = cleanUpload(req.body);
    if (!data) return res.status(400).json({ error: 'Send a square JPEG picture of at most 200 KB.' });
    const account = await accountOf(user);
    if (!account) return res.status(401).json({ error: 'Log in again to change your picture.' });
    if (!canUpload(account.joined)) {
        return res.status(403).json({ error: `Accounts can put up a profile picture once they’re ${AVATAR.minAgeDays} days old.`, uploadableAt: uploadableAt(account.joined) });
    }
    const userId = String(user.userId);
    const games = db.collection('click_game');
    const mine = await games.findOne({ userId }, { projection: { avatarBan: 1 } });
    if (mine && mine.avatarBan) return res.status(403).json({ error: 'An admin has stopped this account from putting up profile pictures.' });
    if (await countHit(`avatar:${userId}`, DAY_MS) > AVATAR.perDay) {
        return res.status(429).json({ error: `That’s ${AVATAR.perDay} pictures today. Try again tomorrow.` });
    }
    const images = processImage(Buffer.from(data, 'base64'));
    if (!images) return res.status(400).json({ error: 'That picture couldn’t be read. Try a different one?' });

    const pictures = db.collection('avatars');
    const id = new ObjectId();
    await pictures.insertOne({
        _id: id, userId, username: account.username, big: new Binary(images.big), small: new Binary(images.small),
        at: new Date(), reports: 0, reportedBy: [],
    });
    const before = unwrap(await games.findOneAndUpdate(
        { userId },
        { $set: { avatar: String(id) }, $setOnInsert: { username: account.username, clicks: 0 } },
        { upsert: true, returnDocument: 'before', projection: { avatar: 1 } }
    ));
    // The one it replaced is gone for good (each upload deletes exactly the one it took the place of, so two at
    // once still leave the last one showing).
    const old = before && cleanAvatarId(before.avatar);
    if (old && old !== String(id)) await pictures.deleteOne({ _id: new ObjectId(old), userId });
    return res.status(200).json({ avatar: String(id) });
}

async function remove(res, user, db) {
    const userId = String(user.userId);
    const before = unwrap(await db.collection('click_game').findOneAndUpdate(
        { userId, avatar: { $exists: true } },
        { $unset: { avatar: '' } },
        { returnDocument: 'before', projection: { avatar: 1 } }
    ));
    const old = before && cleanAvatarId(before.avatar);
    if (old) await db.collection('avatars').deleteOne({ _id: new ObjectId(old), userId });
    return res.status(200).json({ avatar: null });
}

async function report(req, res, user, db) {
    const id = cleanAvatarId(req.body && req.body.id);
    if (!id) return res.status(400).json({ error: 'Invalid picture' });
    const me = String(user.userId);
    const pictures = db.collection('avatars');
    const _id = new ObjectId(id);
    const reported = unwrap(await pictures.findOneAndUpdate(
        { _id, userId: { $ne: me }, reportedBy: { $ne: me }, hidden: { $ne: true } },
        { $push: { reportedBy: me }, $inc: { reports: 1 } },
        { returnDocument: 'after', projection: { userId: 1, username: 1, reports: 1, cleared: 1 } }
    ));
    if (reported) {
        // Enough reports take it down until an admin looks, unless an admin already said it's fine.
        const takenDown = !reported.cleared && reported.reports >= AVATAR.hideAt;
        if (takenDown) {
            await pictures.updateOne({ _id }, { $set: { hidden: true } });
            await db.collection('click_game').updateOne({ userId: reported.userId, avatar: id }, { $unset: { avatar: '' } });
        }
        // The admins hear about a picture's first open report and about it being taken down (utils/notifications.js).
        if (reported.reports === 1 || (takenDown && reported.reports === AVATAR.hideAt)) {
            await notifyAdmins({ what: 'picture', name: reported.username, hidden: takenDown }, { db, except: me });
        }
        return res.status(201).json({ message: 'Reported' });
    }
    // Nothing changed: it's gone or already down, it's yours, or you already reported it.
    const picture = await pictures.findOne({ _id }, { projection: { userId: 1, hidden: 1 } });
    if (!picture) return res.status(404).json({ error: 'That picture was changed or taken down.' });
    if (picture.userId === me) return res.status(400).json({ error: 'You can’t report your own picture.' });
    return res.status(200).json({ message: 'Already reported' });
}

async function serve(req, res) {
    const id = cleanAvatarId(req.query.id);
    const field = req.query.s === 'small' ? 'small' : 'big';
    const picture = id && await (await connectToDatabase()).collection('avatars').findOne(
        { _id: new ObjectId(id), hidden: { $ne: true } },
        { projection: { [field]: 1 } }
    );
    if (!picture || !picture[field]) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(404).json({ error: 'No such picture' });
    }
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Vercel-CDN-Cache-Control', `max-age=${CDN_SECONDS}`);
    return res.status(200).send(Buffer.from(picture[field].value()));
}

export default async function avatars(req, res) {
    try {
        // Everything that can be checked without the database is, first.
        if (req.method === 'GET') return await serve(req, res);
        if (req.method !== 'POST') return res.status(405).json({ message: 'Method Not Allowed' });
        res.setHeader('Cache-Control', 'no-store');
        const user = authenticateUser(req);
        if (!user || user.userId == null) return res.status(401).json({ error: 'Log in to do that.' });
        const action = req.body && req.body.do;
        if (action === 'upload' && !cleanUpload(req.body)) return res.status(400).json({ error: 'Send a square JPEG picture of at most 200 KB.' });
        if (action === 'report' && !cleanAvatarId(req.body.id)) return res.status(400).json({ error: 'Invalid picture' });
        if (action !== 'upload' && action !== 'remove' && action !== 'report') return res.status(400).json({ error: 'Invalid request' });
        const db = await connectToDatabase();
        if (action === 'upload') return await upload(req, res, user, db);
        if (action === 'remove') return await remove(res, user, db);
        return await report(req, res, user, db);
    } catch (error) {
        console.error('Avatar API Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
}

/* ---------- The admin panel's Profile pictures panel (utils/moderation.js) ---------- */

/** Every picture, most reported first and then newest, without the images, and the accounts that are blocked. */
export async function listAvatars(res) {
    const db = await connectToDatabase();
    const pictures = db.collection('avatars');
    const games = db.collection('click_game');
    const [list, total, blocked] = await Promise.all([
        pictures.find({}, { projection: { userId: 1, username: 1, at: 1, reports: 1, hidden: 1, cleared: 1 } })
            .sort({ reports: -1, at: -1 }).limit(MAX_LISTED).toArray(),
        pictures.countDocuments({}),
        games.find({ avatarBan: { $exists: true } }, { projection: { userId: 1, username: 1, avatarBan: 1 } }).limit(MAX_LISTED).toArray(),
    ]);
    // Which of them are showing: the one each account's click_game document points at.
    const showing = new Set((await games.find(
        { userId: { $in: [...new Set(list.map((p) => p.userId))] }, avatar: { $exists: true } },
        { projection: { avatar: 1 } }
    ).toArray()).map((doc) => doc.avatar));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
        total,
        pictures: list.map((p) => ({
            id: String(p._id), name: p.username, at: p.at, reports: p.reports || 0,
            hidden: Boolean(p.hidden), cleared: Boolean(p.cleared), showing: showing.has(String(p._id)),
        })),
        blocked: blocked.map((doc) => ({ userId: doc.userId, name: doc.username, at: doc.avatarBan.at, by: doc.avatarBan.by })),
    });
}

/** GET &view=avatar&id= for admins: any picture, taken down or not. */
export async function sendAvatarToAdmin(req, res) {
    const id = cleanAvatarId(req.query.id);
    const db = await connectToDatabase();
    const picture = id && await db.collection('avatars').findOne({ _id: new ObjectId(id) }, { projection: { big: 1 } });
    if (!picture || !picture.big) return res.status(404).json({ error: 'No such picture' });
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=86400, immutable');
    return res.status(200).send(Buffer.from(picture.big.value()));
}

/**
 * POST { kind: 'avatar', do, id | userId } for admins:
 *   remove: deletes a picture (it comes off their profile). block: the same, and stops the account putting up more.
 *   dismiss: clears its reports and puts it back up if it was taken down (unless they've put up another since,
 *     when it's just deleted); later reports never take it down by themselves again.
 *   unblock { userId }: lets the account put up pictures again.
 */
export async function moderateAvatar(req, res, admin) {
    const body = req.body || {};
    const db = await connectToDatabase();
    const pictures = db.collection('avatars');
    const games = db.collection('click_game');

    if (body.do === 'unblock') {
        if (typeof body.userId !== 'string' || !body.userId || body.userId.length > 64) return res.status(400).json({ error: 'Invalid request' });
        const done = unwrap(await games.findOneAndUpdate(
            { userId: body.userId, avatarBan: { $exists: true } },
            { $unset: { avatarBan: '' } },
            { projection: { username: 1 } }
        ));
        if (!done) return res.status(409).json({ error: 'That account isn’t blocked any more.' });
        await logAdmin(admin, 'avatar.unblock', done.username || body.userId);
        return res.status(200).json({ ok: true });
    }

    const id = cleanAvatarId(body.id);
    if (!id || !['remove', 'block', 'dismiss'].includes(body.do)) return res.status(400).json({ error: 'Invalid request' });
    const _id = new ObjectId(id);

    if (body.do === 'dismiss') {
        const picture = unwrap(await pictures.findOneAndUpdate(
            { _id },
            { $set: { reports: 0, cleared: true }, $unset: { hidden: '' } },
            { returnDocument: 'before', projection: { userId: 1, username: 1, hidden: 1 } }
        ));
        if (!picture) return res.status(409).json({ error: 'That picture was replaced or taken down since the page loaded.' });
        if (picture.hidden) {
            // Back up, unless they've put up another one since: then this one just goes.
            const back = await games.updateOne({ userId: picture.userId, avatar: { $exists: false } }, { $set: { avatar: id } });
            if (!back.matchedCount) await pictures.deleteOne({ _id, userId: picture.userId });
        }
        await logAdmin(admin, 'avatar.dismiss', `${picture.username}’s picture`);
        return res.status(200).json({ ok: true });
    }

    const picture = unwrap(await pictures.findOneAndDelete({ _id }, { projection: { userId: 1, username: 1 } }));
    if (!picture) return res.status(409).json({ error: 'That picture was replaced or taken down since the page loaded.' });
    await games.updateOne({ userId: picture.userId, avatar: id }, { $unset: { avatar: '' } });
    if (body.do === 'block') {
        await games.updateOne({ userId: picture.userId }, { $set: { avatarBan: { at: new Date(), by: admin.username } } });
    }
    await logAdmin(admin, body.do === 'block' ? 'avatar.block' : 'avatar.remove', `${picture.username}’s picture`);
    return res.status(200).json({ ok: true });
}
