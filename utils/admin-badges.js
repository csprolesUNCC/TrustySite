import { ObjectId } from 'mongodb';
import { connectToDatabase } from './db.js';
import connectToUsersDatabase from './connect.js';

// The admin panel's bubbles (issue #157): how many accounts and feature requests are new since this admin last
// opened the Usernames and Feature requests panels. Served from ?action=admin (utils/moderation.js, admins only):
//   GET &view=badges: { users, requests } (a count, or null if it couldn't be read).
// Opening a panel (its GET, view=users or view=requests) marks it seen with markSeen(). Each admin's is their own,
// kept in `admin_seen`: { _id: <admin's account id>, users: Date, requests: Date }. An admin who has never opened
// one starts counting from the first time the panel asks, so nobody starts with every account ever made.
// Reports aren't counted here: they go to the admins' mail instead (notifyAdmins() in utils/notifications.js).

const COLLECTION = 'admin_seen';
export const BADGE_TABS = Object.freeze(['users', 'requests']);

/**
 * Marks `tab` as seen just now for `admin`. Never throws: a bubble that didn't clear never stops the panel.
 * @param {{ userId: string }} admin
 * @param {'users' | 'requests'} tab
 */
export async function markSeen(admin, tab) {
    if (!BADGE_TABS.includes(tab)) return;
    try {
        const db = await connectToDatabase();
        await db.collection(COLLECTION).updateOne({ _id: String(admin.userId) }, { $set: { [tab]: new Date() } }, { upsert: true });
    } catch (error) {
        console.error('Admin badges error:', error);
    }
}

const quietly = (promise) => promise.catch((error) => {
    console.error('Admin badges error:', error);
    return null;
});

export async function adminBadges(res, admin) {
    res.setHeader('Cache-Control', 'no-store');
    const id = String(admin.userId);
    const now = new Date();
    const db = await connectToDatabase();
    const seenCol = db.collection(COLLECTION);
    const seen = (await seenCol.findOne({ _id: id })) || {};
    const missing = BADGE_TABS.filter((tab) => !(seen[tab] instanceof Date));
    if (missing.length) {
        // Start counting now, without moving one another request just set.
        await seenCol.updateOne({ _id: id },
            [{ $set: Object.fromEntries(missing.map((tab) => [tab, { $ifNull: [`$${tab}`, now] }])) }],
            { upsert: true });
    }
    const since = (tab) => (seen[tab] instanceof Date ? seen[tab] : now);

    const [users, requests] = await Promise.all([
        // Accounts by when they were made (their _id's time, which every account has), not counting deleted ones.
        quietly(connectToUsersDatabase().then(({ db: usersDb }) => usersDb.collection('users').countDocuments({
            _id: { $gt: ObjectId.createFromTime(Math.floor(since('users').getTime() / 1000)) },
            deletedAt: { $exists: false },
        }))),
        quietly(db.collection('feature_requests').countDocuments({ at: { $gt: since('requests') } })),
    ]);
    return res.status(200).json({ users, requests });
}
