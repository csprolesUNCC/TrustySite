import { ObjectId } from 'mongodb';
import { connectToDatabase } from './db.js';
import connectToUsersDatabase from './connect.js';
import { cleanText } from './text.js';
import { isHouse } from './house.js';
import { logAdmin } from './admin-log.js';
import { notify } from './notifications.js';
import { resend, siteOrigin } from './email.js';
import { askEmail, changedEmail } from './name-order-email.js';
import { renameAccount } from './rename.js';
import { usernameProblem } from '../scripts/core/username.js';
import { NAME_ORDER, cleanDays, dueFrom } from '../scripts/core/name-orders.js';

// Making a player change their username (issue #168; rules in scripts/core/name-orders.js).
// The admins' side is served from utils/moderation.js (?action=admin, admins only):
//   GET &view=renames: the newest NAME_ORDER.shown orders, open ones first. Applies any that have run out first.
//   POST { kind: 'rename', do: 'order', to: <username>, reason, days, name }: `days` 0 renames them to `name` right
//     away; 1 to NAME_ORDER.maxDays gives them that long to pick a new name themselves, and then they get `name`.
//     One open order per player.
//   POST { kind: 'rename', do: 'now', id }: changes an open one to its name right away.
//   POST { kind: 'rename', do: 'cancel', id }: calls an open one off (the player stops seeing it).
// The player's side: the header's notifications GET (utils/notifications.js) says `renames`, their open order
// (openRenames()), shown as a banner and pinned to the top of the mail panel with a box for a new name, which is a
// normal POST ?action=rename (utils/rename.js): the RENAME_DAYS limit doesn't apply while an order is open, and the
// rename closes it (finishOrder()).
// There's no clock on the server, so an order that ran out is applied the next time anything looks: the player's next
// page load (GET /api/auth/login sees `renameDue` on the account, applyDue()) or the admin panel's list.
// Orders are kept in `name_orders` ({ userId, name, from, fallback, reason, by, at, due, status: 'open' | 'done' |
// 'cancelled', how: 'player' | 'deadline' | 'now', to, doneAt, cancelledAt, cancelledBy, error }), and never deleted:
// a done order's `from` is a name nobody can take again (nameBlocked()). The account has `renameDue` while one is open.
// Emails go out whether or not the account unsubscribed from the admins' emails, like password resets.

const COLLECTION = 'name_orders';
const CASE_INSENSITIVE = { locale: 'en', strength: 2 };
const OBJECT_ID = /^[0-9a-f]{24}$/i;
const FROM = 'Trusty da Horse <support@trustydahorse.com>';
const iso = (d) => (d instanceof Date ? d.toISOString() : d || null);
const valueOf = (result) => (result && 'value' in result ? result.value : result);

async function orders() {
    return (await connectToDatabase()).collection(COLLECTION);
}

/**
 * The player's open order, or null (also when it can't be read, so a rename still works).
 * @param {string} userId
 */
export async function openOrderFor(userId) {
    try {
        return await (await orders()).findOne({ userId: String(userId), status: 'open' });
    } catch (error) {
        console.error('Name order lookup failed:', error);
        return null;
    }
}

/**
 * Whether `name` is one the admins made an account give up, so nobody can take it again. False when it can't be read.
 * @param {string} name
 */
export async function nameBlocked(name) {
    try {
        return Boolean(await (await orders()).findOne(
            { from: name, status: 'done' },
            { collation: CASE_INSENSITIVE, projection: { _id: 1 } }
        ));
    } catch (error) {
        console.error('Name order lookup failed:', error);
        return false;
    }
}

/**
 * The player's open orders as the header shows them.
 * @param {import('mongodb').Db} db the game db
 * @param {string} userId
 */
export async function openRenames(db, userId) {
    try {
        const list = await db.collection(COLLECTION)
            .find({ userId, status: 'open' }, { projection: { reason: 1, due: 1 } })
            .sort({ at: -1 }).limit(1).toArray();
        return list.map((o) => ({ id: String(o._id), reason: o.reason, due: iso(o.due) }));
    } catch (error) {
        console.error('Name order error:', error);
        return [];
    }
}

async function sendEmail(to, { subject, html, text }) {
    if (typeof to !== 'string' || !to.includes('@')) return false;
    try {
        const { error } = await resend().emails.send({ from: FROM, to, subject, html, text });
        if (error) throw new Error(error.message || String(error));
        return true;
    } catch (error) {
        console.error('Name order email failed:', error);
        return false;
    }
}

async function clearDue(userId) {
    try {
        const { db } = await connectToUsersDatabase();
        await db.collection('users').updateOne({ _id: new ObjectId(String(userId)) }, { $unset: { renameDue: '' } });
    } catch (error) {
        console.error('Name order: clearing renameDue failed:', error);
    }
}

/**
 * After the account was renamed (`result` from renameAccount()): closes the order, tells the player (a notification
 * when it wasn't them) and emails them the reason and their new name. Never throws.
 * @param {object} order
 * @param {{ username: string, from: string, email: string }} result
 * @param {'player' | 'deadline' | 'now'} how
 * @param {string} origin
 */
export async function finishOrder(order, result, how, origin) {
    try {
        await (await orders()).updateOne(
            { _id: order._id, status: { $ne: 'done' } },
            { $set: { status: 'done', how, to: result.username, name: result.username, doneAt: new Date() }, $unset: { error: '' } }
        );
    } catch (error) {
        console.error('Name order: closing it failed:', error);
    }
    await clearDue(order.userId);
    if (how !== 'player') await notify(order.userId, { kind: 'rename', from: result.from, to: result.username, reason: order.reason });
    await sendEmail(result.email, changedEmail({ origin, from: result.from, to: result.username, reason: order.reason, how }));
}

/**
 * Renames an open order's player to the admins' name (`how`: 'deadline' when it ran out, 'now' when an admin said
 * so). If the player already changed it themselves, that closes it instead.
 * @returns {Promise<{ ok: boolean, error?: string, username?: string }>}
 */
async function applyOrder(order, how, origin) {
    const result = await renameAccount(order.userId, order.fallback, { limit: false, stamp: false, expect: order.from, blocked: nameBlocked });
    if (result.status === 200) {
        await finishOrder(order, result, how, origin);
        return { ok: true, username: result.username };
    }
    if (result.changed) {
        // They renamed themselves (perhaps on a page that didn't know about the order): that counts.
        await finishOrder(order, { username: result.username, from: order.from, email: '' }, 'player', origin);
        return { ok: true, username: result.username };
    }
    if (result.status === 404) {
        // The account was deleted (utils/account-deletion.js): nothing left to rename.
        await (await orders()).updateOne({ _id: order._id, status: 'open' }, { $set: { status: 'cancelled', cancelledAt: new Date(), cancelledBy: 'nobody (the account was deleted)' } }).catch(() => {});
        await clearDue(order.userId);
        return { ok: false, error: result.error };
    }
    // Their name stays as it is and the order stays open, with what went wrong, for an admin to see.
    await (await orders()).updateOne({ _id: order._id, status: 'open' }, { $set: { error: result.error || 'Couldn’t rename them.' } }).catch(() => {});
    return { ok: false, error: result.error };
}

/**
 * GET /api/auth/login, when the account's `renameDue` has passed: applies the player's order. Never throws.
 * @returns {Promise<string|null>} their new name, or null if nothing changed
 */
export async function applyDue(userId, origin) {
    try {
        const order = await (await orders()).findOne({ userId: String(userId), status: 'open', due: { $lte: new Date() } });
        if (!order) {
            // Nothing open any more: the account shouldn't still be waiting.
            if (!await openOrderFor(userId)) await clearDue(userId);
            return null;
        }
        const done = await applyOrder(order, 'deadline', origin);
        return done.ok ? done.username : null;
    } catch (error) {
        console.error('Name order: applying it failed:', error);
        return null;
    }
}

async function applyAllDue(origin) {
    const col = await orders();
    const due = await col.find({ status: 'open', due: { $lte: new Date() } }).sort({ due: 1 }).limit(20).toArray();
    for (const order of due) await applyOrder(order, 'deadline', origin);
}

export async function listRenames(req, res) {
    const origin = siteOrigin(req);
    await applyAllDue(origin).catch((error) => console.error('Name order: applying due ones failed:', error));
    const list = await (await orders()).find({}).sort({ at: -1 }).limit(NAME_ORDER.shown).toArray();
    const order = { open: 0, done: 1, cancelled: 2 };
    list.sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
        max: NAME_ORDER.reasonMax,
        orders: list.map((o) => ({
            id: String(o._id),
            userId: o.userId,
            name: o.name || '',
            from: o.from || '',
            fallback: o.fallback || '',
            reason: o.reason,
            by: o.by || '',
            status: o.status,
            how: o.how || null,
            to: o.to || null,
            at: iso(o.at),
            due: iso(o.due),
            doneAt: iso(o.doneAt),
            cancelledAt: iso(o.cancelledAt),
            cancelledBy: o.cancelledBy || null,
            error: o.error || null,
        })),
    });
}

export async function renameAction(req, res, admin) {
    const body = req.body || {};
    const col = await orders();
    const origin = siteOrigin(req);

    if (body.do === 'order') {
        const reason = typeof body.reason === 'string' ? cleanText(body.reason) : '';
        if (!reason || reason.length > NAME_ORDER.reasonMax) return res.status(400).json({ error: `Write a reason of up to ${NAME_ORDER.reasonMax} characters.` });
        const days = cleanDays(body.days);
        if (days === null) return res.status(400).json({ error: `Give them 0 to ${NAME_ORDER.maxDays} days.` });
        const fallback = typeof body.name === 'string' ? body.name.trim() : '';
        const problem = usernameProblem(fallback);
        if (problem) return res.status(400).json({ error: `The new name: ${problem}` });
        const to = typeof body.to === 'string' ? body.to.trim() : '';
        if (!to || to.length > 100) return res.status(400).json({ error: 'Say whose username it is.' });
        if (isHouse(to)) return res.status(400).json({ error: 'That’s Trusty’s account (the house): it keeps its name.' });

        const { db: usersDb } = await connectToUsersDatabase();
        const accounts = usersDb.collection('users');
        const account = await accounts.findOne(
            { username: to, deletedAt: { $exists: false } },
            { collation: CASE_INSENSITIVE, projection: { username: 1, email: 1 } }
        );
        if (!account) return res.status(404).json({ error: `Nobody is called ${to}.` });
        const userId = String(account._id);
        if (account.username === fallback) return res.status(400).json({ error: 'That’s already their username.' });
        if (await col.findOne({ userId, status: 'open' }, { projection: { _id: 1 } })) {
            return res.status(409).json({ error: `${account.username} already has to change their username. Cancel that one first.` });
        }
        // Checked now so the admin hears about it; checked again when it's applied.
        const taken = isHouse(fallback) || await accounts.findOne(
            { username: fallback, _id: { $ne: account._id } },
            { collation: CASE_INSENSITIVE, projection: { _id: 1 } }
        ) || await nameBlocked(fallback);
        if (taken) return res.status(409).json({ error: `${fallback} is taken. Pick another name for them.` });

        const now = new Date();
        const order = { userId, name: account.username, from: account.username, fallback, reason, by: admin.username, at: now, due: dueFrom(days, now), status: 'open' };
        const { insertedId } = await col.insertOne(order);
        order._id = insertedId;

        if (days === 0) {
            const done = await applyOrder(order, 'now', origin);
            if (!done.ok) {
                await col.deleteOne({ _id: insertedId, status: 'open' });
                return res.status(409).json({ error: done.error || 'Couldn’t rename them.' });
            }
            await logAdmin(admin, 'rename.now', `${account.username} → ${done.username}: “${reason}”`);
            return res.status(200).json({ ok: true, to: account.username, renamed: done.username });
        }

        await accounts.updateOne({ _id: account._id }, { $set: { renameDue: order.due } });
        const emailed = await sendEmail(account.email, askEmail({ origin, name: account.username, reason, due: order.due }));
        await logAdmin(admin, 'rename.order', `${account.username}, ${days} day${days === 1 ? '' : 's'} (or ${fallback}): “${reason}”`);
        console.log(`Admin ${admin.username}: ${account.username} has ${days} days to change their username`);
        return res.status(200).json({ ok: true, to: account.username, due: order.due, emailed });
    }

    if (body.do === 'now' || body.do === 'cancel') {
        if (typeof body.id !== 'string' || !OBJECT_ID.test(body.id)) return res.status(400).json({ error: 'Invalid request' });
        const _id = new ObjectId(body.id);
        if (body.do === 'cancel') {
            const result = await col.findOneAndUpdate(
                { _id, status: 'open' },
                { $set: { status: 'cancelled', cancelledAt: new Date(), cancelledBy: admin.username } },
                { projection: { userId: 1, name: 1 } }
            );
            const cancelled = valueOf(result);
            if (!cancelled) return res.status(409).json({ error: 'That one isn’t open any more.' });
            await clearDue(cancelled.userId);
            await logAdmin(admin, 'rename.cancel', `${cancelled.name || 'A player'}’s`);
            return res.status(200).json({ ok: true });
        }
        const order = await col.findOne({ _id, status: 'open' });
        if (!order) return res.status(409).json({ error: 'That one isn’t open any more.' });
        const done = await applyOrder(order, 'now', origin);
        if (!done.ok) return res.status(409).json({ error: done.error || 'Couldn’t rename them.' });
        await logAdmin(admin, 'rename.now', `${order.from} → ${done.username}: “${order.reason}”`);
        return res.status(200).json({ ok: true, renamed: done.username });
    }

    return res.status(400).json({ error: 'Invalid request' });
}
