import { ObjectId } from 'mongodb';
import { connectToDatabase } from './db.js';
import connectToUsersDatabase from './connect.js';
import { ADMINS, ADMIN_IDS, isAdmin, adminLabel } from './auth.js';
import { isHouse } from './house.js';
import { logAdmin } from './admin-log.js';
import { DELETION, restoreUntil, daysLeft, cleanReason, waitingFor } from '../scripts/core/account-deletion.js';

// Deleting accounts, from the admin panel's Account deletions panel (served from utils/moderation.js, on
// ?action=admin, so admins only):
//   GET &view=deletions: { pending, deleted }, the requests waiting for an OK and the accounts deleted in the last
//     DELETION.restoreDays days (anything older is deleted for good first, purge()).
//   POST { kind: 'account', do: 'request', username, reason }: ask for an account to be deleted. Your yes counts.
//   POST { kind: 'account', do: 'approve', id }: say yes to someone else's request. Once every admin (ADMINS in
//     utils/auth.js, all three) has, the account is deleted. `approvals` holds the admins' account ids (requests
//     from before issue #142 hold their names, which approvalIds() turns into ids).
//   POST { kind: 'account', do: 'cancel', id }: any admin turns a request down (it's never deleted).
//   POST { kind: 'account', do: 'restore', id }: put a recently deleted account back as it was.
// Requests are kept in `account_deletions` ({ userId, username, email, reason, requestedBy, at, approvals,
// status, deletedAt, restoreUntil, open }). `status` goes pending → deleted → restored or purged, or pending →
// cancelled; `open` is the account's id while it's pending or deleted, with a unique index (INDEXES in
// utils/db.js), so one account never has two requests at once.
//
// Deleting sets `deletedAt` on the account in the users db, which stops it logging in (api/auth/login.js) and
// logs out its tokens (currentAccount() in utils/rename.js), and makes it nobody to every lookup by name (profiles,
// HayPay, notifications, emails to everyone, password resets). Its name and email stay taken meanwhile, so it can
// be restored. Its documents in the game collections (ARCHIVED) are moved to `deleted_data` ({ deletion, coll,
// doc }), so the boards, weekly boards, Daily Games, Trustle's counts and everything else just don't see them.
// HayPay payments stay (they're the other player's too), and so do direct messages (the same; utils/dms.js looks
// every name up, so a deleted account just stops showing up in them until they expire) and the solo casino games (only their owner sees
// those, and they expire by themselves). Restoring puts the documents back and takes `deletedAt` off; once
// DELETION.restoreDays have passed the account and its archive are deleted for good.

// Every game collection with a player's documents in it, by `userId` (a string).
export const ARCHIVED = [
    'click_game',
    'scores', // Flappy Trusty
    'draw_scores',
    'trustis_scores',
    'snake_scores',
    'run_scores', // Trusty Run
    'trustle',
    'profiles',
    'avatars', // profile pictures (utils/avatars.js)
    'daily_scores',
    'weekly_scores',
    'feature_requests',
    'info_requests', // the admins' requests for their real name (utils/info-requests.js)
    'notifications',
    'dm_settings', // direct messages: who they blocked, whether they take requests (utils/dms.js)
];

const CASE_INSENSITIVE = { locale: 'en', strength: 2 };
const OBJECT_ID = /^[0-9a-f]{24}$/i;
// The archive also deletes itself a week after the account can't be restored any more, in case purge() never runs.
const ARCHIVE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

const valueOf = (result) => (result && 'value' in result ? result.value : result);
const lower = (name) => String(name || '').toLowerCase();

// The admins who said yes, by account id. Requests from before ADMINS went by id stored names: those are
// turned into the id ADMINS labels with that name.
function approvalIds(approvals) {
    return (approvals || []).map((a) => {
        const value = lower(a);
        if (ADMINS.has(value)) return value;
        const byName = ADMIN_IDS.find((id) => ADMINS.get(id) === value);
        return byName || value;
    });
}

const waitingOn = (approvals) => waitingFor(approvalIds(approvals), ADMIN_IDS);

function shown(d, me, now) {
    const base = {
        id: String(d._id),
        name: d.username,
        email: d.email || '',
        reason: d.reason || '',
        requestedBy: d.requestedBy,
        at: d.at,
        approvals: approvalIds(d.approvals).map(adminLabel),
    };
    if (d.status === 'pending') {
        const waiting = waitingOn(d.approvals);
        return { ...base, waitingFor: waiting.map(adminLabel), canApprove: waiting.includes(lower(me)) };
    }
    return { ...base, deletedAt: d.deletedAt, restoreUntil: d.restoreUntil, daysLeft: daysLeft(d.restoreUntil, now), archived: d.archived || null };
}

/* ---------- Moving the data ---------- */

async function archive(db, deletion, userId, purgeAt) {
    const store = db.collection('deleted_data');
    const counts = {};
    for (const coll of ARCHIVED) {
        const docs = await db.collection(coll).find({ userId }).toArray();
        counts[coll] = docs.length;
        if (!docs.length) continue;
        // Copied before it's removed, so a delete cut off halfway never loses anything (restore() puts back the copy).
        await store.insertMany(docs.map((doc) => ({ deletion, coll, userId, doc, purgeAt })), { ordered: false });
        await db.collection(coll).deleteMany({ _id: { $in: docs.map((doc) => doc._id) } });
    }
    return counts;
}

async function unarchive(db, deletion, userId) {
    const store = db.collection('deleted_data');
    for (const coll of ARCHIVED) {
        const saved = await store.find({ deletion, coll }).toArray();
        if (!saved.length) continue;
        // Anything made for the account since (an old tab's click, a notification) gives way to what it had.
        await db.collection(coll).deleteMany({ userId });
        await db.collection(coll).insertMany(saved.map((s) => s.doc), { ordered: false }).catch((error) => {
            if (error && error.code === 11000) return; // already back from a restore that was cut off
            throw error;
        });
    }
    await store.deleteMany({ deletion });
}

async function deleteNow(db, usersDb, d, admin) {
    const now = new Date();
    const until = restoreUntil(now);
    // Only one request gets past this, so an account is never deleted twice.
    const claimed = valueOf(await db.collection('account_deletions').findOneAndUpdate(
        { _id: d._id, status: 'pending' },
        { $set: { status: 'deleted', deletedAt: now, restoreUntil: until, deletedBy: admin.username } },
        { returnDocument: 'after' }
    ));
    if (!claimed) return false;
    const _id = new ObjectId(d.userId);
    await usersDb.collection('users').updateOne({ _id }, { $set: { deletedAt: now, deletion: d._id } });
    const archived = await archive(db, d._id, d.userId, new Date(until.getTime() + ARCHIVE_GRACE_MS));
    await db.collection('account_deletions').updateOne({ _id: d._id }, { $set: { archived } });
    await logAdmin(admin, 'account.delete', `${d.username}${d.reason ? `: ${d.reason}` : ''}`);
    console.log(`Admin ${admin.username}: deleted the account ${d.username}`);
    return true;
}

/** Deletes for good every account that can't be restored any more. Never throws. */
export async function purge(now = new Date()) {
    try {
        const [db, { db: usersDb }] = await Promise.all([connectToDatabase(), connectToUsersDatabase()]);
        const col = db.collection('account_deletions');
        const old = await col.find({ status: 'deleted', restoreUntil: { $lte: now } }).limit(50).toArray();
        for (const d of old) {
            const claimed = await col.updateOne({ _id: d._id, status: 'deleted' }, { $set: { status: 'purged', purgedAt: now }, $unset: { open: '' } });
            if (!claimed.modifiedCount) continue;
            await usersDb.collection('users').deleteOne({ _id: new ObjectId(d.userId), deletedAt: { $exists: true } });
            await db.collection('deleted_data').deleteMany({ deletion: d._id });
            console.log(`Account deletion: ${d.username} is deleted for good`);
        }
    } catch (error) {
        console.error('Account purge failed:', error);
    }
}

/* ---------- The API ---------- */

export async function listDeletions(res, admin) {
    const now = new Date();
    await purge(now);
    const db = await connectToDatabase();
    const col = db.collection('account_deletions');
    const [pending, deleted] = await Promise.all([
        col.find({ status: 'pending' }).sort({ at: -1 }).limit(DELETION.shown).toArray(),
        col.find({ status: { $in: ['deleted', 'restoring'] }, restoreUntil: { $gt: now } }).sort({ deletedAt: -1 }).limit(DELETION.shown).toArray(),
    ]);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
        restoreDays: DELETION.restoreDays,
        pending: pending.map((d) => shown(d, admin.userId, now)),
        deleted: deleted.map((d) => shown(d, admin.userId, now)),
    });
}

async function requestDeletion(body, res, admin, db, usersDb) {
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    if (!username || username.length > 100) return res.status(400).json({ error: 'Say whose account it is.' });
    const reason = cleanReason(body.reason);

    const account = await usersDb.collection('users').findOne(
        { username, deletedAt: { $exists: false } },
        { collation: CASE_INSENSITIVE, projection: { username: 1, email: 1 } }
    );
    if (!account) return res.status(404).json({ error: `Nobody is called ${username}.` });
    if (isAdmin(account)) return res.status(403).json({ error: 'Admin accounts can’t be deleted from here.' });
    if (isHouse(account.username)) return res.status(403).json({ error: 'Trusty’s account is the house: it can’t be deleted.' });

    const userId = String(account._id);
    const d = {
        _id: new ObjectId(),
        userId,
        username: account.username,
        email: typeof account.email === 'string' ? account.email : '',
        reason,
        requestedBy: admin.username,
        at: new Date(),
        approvals: [lower(admin.userId)],
        status: 'pending',
        open: userId,
    };
    try {
        await db.collection('account_deletions').insertOne(d);
    } catch (error) {
        if (error && error.code === 11000) return res.status(409).json({ error: `${account.username}’s account already has a deletion request, or was just deleted.` });
        throw error;
    }
    await logAdmin(admin, 'account.request', `${account.username}${reason ? `: ${reason}` : ''}`);
    console.log(`Admin ${admin.username}: asked to delete the account ${account.username}`);

    // With only one admin there's nobody else to ask.
    if (!waitingOn(d.approvals).length) await deleteNow(db, usersDb, d, admin);
    return res.status(201).json({ ok: true, deleted: !waitingOn(d.approvals).length });
}

async function approveDeletion(d, res, admin, db, usersDb) {
    const me = lower(admin.userId);
    if (d.status !== 'pending') return res.status(409).json({ error: 'That request was already decided.' });
    if (approvalIds(d.approvals).includes(me)) return res.status(409).json({ error: 'You already said yes. The other admin has to OK it too.' });
    const updated = valueOf(await db.collection('account_deletions').findOneAndUpdate(
        { _id: d._id, status: 'pending', approvals: { $nin: [me, ADMINS.get(me)] } },
        { $addToSet: { approvals: me } },
        { returnDocument: 'after' }
    ));
    if (!updated) return res.status(409).json({ error: 'That request changed. Reload the panel.' });
    await logAdmin(admin, 'account.approve', d.username);
    if (waitingOn(updated.approvals).length) return res.status(200).json({ ok: true, deleted: false });
    const deleted = await deleteNow(db, usersDb, updated, admin);
    return res.status(200).json({ ok: true, deleted });
}

async function cancelDeletion(d, res, admin, db) {
    const done = await db.collection('account_deletions').updateOne(
        { _id: d._id, status: 'pending' },
        { $set: { status: 'cancelled', cancelledBy: admin.username, cancelledAt: new Date() }, $unset: { open: '' } }
    );
    if (!done.modifiedCount) return res.status(409).json({ error: 'That request was already decided.' });
    await logAdmin(admin, 'account.cancel', d.username);
    console.log(`Admin ${admin.username}: turned down deleting the account ${d.username}`);
    return res.status(200).json({ ok: true });
}

async function restoreAccount(d, res, admin, db, usersDb) {
    const now = new Date();
    // `restoring` too, so a restore that was cut off halfway can be tried again.
    const claimed = await db.collection('account_deletions').updateOne(
        { _id: d._id, status: { $in: ['deleted', 'restoring'] }, restoreUntil: { $gt: now } },
        { $set: { status: 'restoring' } }
    );
    if (!claimed.matchedCount) return res.status(409).json({ error: 'That account can’t be restored any more.' });
    await unarchive(db, d._id, d.userId);
    await usersDb.collection('users').updateOne({ _id: new ObjectId(d.userId) }, { $unset: { deletedAt: '', deletion: '' } });
    await db.collection('account_deletions').updateOne(
        { _id: d._id },
        { $set: { status: 'restored', restoredBy: admin.username, restoredAt: now }, $unset: { open: '' } }
    );
    await logAdmin(admin, 'account.restore', d.username);
    console.log(`Admin ${admin.username}: restored the account ${d.username}`);
    return res.status(200).json({ ok: true });
}

export async function accountAction(req, res, admin) {
    const body = req.body || {};
    const [db, { db: usersDb }] = await Promise.all([connectToDatabase(), connectToUsersDatabase()]);
    if (body.do === 'request') return requestDeletion(body, res, admin, db, usersDb);
    if (!['approve', 'cancel', 'restore'].includes(body.do) || typeof body.id !== 'string' || !OBJECT_ID.test(body.id)) {
        return res.status(400).json({ error: 'Invalid request' });
    }
    const d = await db.collection('account_deletions').findOne({ _id: new ObjectId(body.id) });
    if (!d) return res.status(404).json({ error: 'No such request' });
    if (body.do === 'approve') return approveDeletion(d, res, admin, db, usersDb);
    if (body.do === 'cancel') return cancelDeletion(d, res, admin, db);
    return restoreAccount(d, res, admin, db, usersDb);
}
