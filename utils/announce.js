import { connectToDatabase } from './db.js';
import connectToUsersDatabase from './connect.js';
import { countHit } from './rate-limit.js';
import { cleanText } from './text.js';
import { notify } from './notifications.js';
import { logAdmin, listLog } from './admin-log.js';
import { ANNOUNCE_MAX } from '../scripts/core/notifications.js';

// Notifications from the admins (the admin panel's Notifications, pages/admin.html): a message that shows up under
// the header's mail button, for everyone or for one player (thanking a winner, a warning). Served from
// utils/moderation.js (?action=admin, admins only):
//   GET &view=announce: the last few sent (from the audit log, utils/admin-log.js).
//   POST { kind: 'announce', to: 'everyone' | <username>, text }: sends it.
// It's stored like every other notification (`notifications`, { kind: 'announce', text }, scripts/core/notifications.js),
// so it's deleted NOTES.keepDays after it was sent like the rest.

const CASE_INSENSITIVE = { locale: 'en', strength: 2 }; // the same collation register.js checks names with
const BATCH = 1000;
const EVERY_MINUTES = 10; // at most one to everyone in that time, so a double click can't send two
const RECENT = 15;

export async function announceOverview(res) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ max: ANNOUNCE_MAX, recent: await listLog('announce.', RECENT) });
}

export async function announce(req, res, admin) {
    const body = req.body || {};
    const { to } = body;
    const text = typeof body.text === 'string' ? cleanText(body.text) : '';
    if (!text || text.length > ANNOUNCE_MAX) return res.status(400).json({ error: `Write a message of up to ${ANNOUNCE_MAX} characters.` });
    if (typeof to !== 'string' || !to.trim() || to.length > 100) return res.status(400).json({ error: 'Say who it’s for.' });

    const { db: usersDb } = await connectToUsersDatabase();
    const users = usersDb.collection('users');
    const note = { kind: 'announce', text, by: admin.username };

    if (to === 'everyone') {
        if (await countHit('admin-announce:all', EVERY_MINUTES * 60 * 1000) > 1) {
            return res.status(429).json({ error: `A notification to everyone already went out in the last ${EVERY_MINUTES} minutes. Wait a bit before sending another.` });
        }
        const accounts = await users.find({ deletedAt: { $exists: false } }, { projection: { _id: 1 } }).toArray();
        const notes = (await connectToDatabase()).collection('notifications');
        const at = new Date();
        let sent = 0;
        for (let i = 0; i < accounts.length; i += BATCH) {
            const docs = accounts.slice(i, i + BATCH).map((a) => ({ ...note, userId: String(a._id), at, read: false }));
            await notes.insertMany(docs, { ordered: false });
            sent += docs.length;
        }
        await logAdmin(admin, 'announce.everyone', `To ${sent} accounts: “${text}”`);
        console.log(`Admin ${admin.username}: sent a notification to ${sent} accounts`);
        return res.status(200).json({ ok: true, sent });
    }

    const account = await users.findOne({ username: to.trim(), deletedAt: { $exists: false } }, { collation: CASE_INSENSITIVE, projection: { username: 1 } });
    if (!account) return res.status(404).json({ error: `Nobody is called ${to.trim()}.` });
    await notify(String(account._id), note);
    await logAdmin(admin, 'announce.player', `To ${account.username}: “${text}”`);
    console.log(`Admin ${admin.username}: sent a notification to ${account.username}`);
    return res.status(200).json({ ok: true, sent: 1, to: account.username });
}
