import { connectToDatabase } from './db.js';

// The admin audit log: every change an admin makes (taking things down (drawings, pictures, bios), clearing reports, events and banners,
// weekly prizes, the Latest Update, emails, announcements, feature requests, reported messages, username changes and account deletions) is written to `admin_log` with who did it and when,
// so two admins never have to ask "who removed that?". The admin panel's Audit log (?action=admin&view=log in
// utils/moderation.js) lists the newest LOG.shown. Entries are { by, action, detail, at }: `action` is one of
// ACTIONS' keys (sent with its wording as `label`), `detail` a short line of plain text about what it was done to.

export const LOG = { shown: 150, detailMax: 300 };

// What each action is called in the panel. A new admin action gets a key here and a logAdmin() call.
export const ACTIONS = {
    'drawing.remove': 'Removed a drawing',
    'drawing.dismiss': 'Cleared a drawing’s reports',
    'avatar.remove': 'Removed a profile picture',
    'avatar.block': 'Removed a profile picture and blocked new ones',
    'avatar.dismiss': 'Cleared a profile picture’s reports',
    'avatar.unblock': 'Let an account put up profile pictures again',
    'dm.dismiss': 'Closed a report about messages',
    'dm.ban': 'Stopped an account sending messages',
    'dm.unban': 'Let an account send messages again',
    'bio.remove': 'Removed a bio',
    'daily.remove': 'Took down a Daily Games result',
    'daily.dismiss': 'Cleared a Daily Games result',
    'event.start': 'Started an event',
    'banner.start': 'Put up a banner',
    'sale.start': 'Started an Item Shop sale',
    'event.end': 'Ended the event or banner',
    'weekly.settings': 'Changed the weekly prizes',
    'weekly.remove': 'Took down a weekly score',
    'update.post': 'Posted the Latest Update',
    'email.send': 'Emailed everyone',
    'announce.everyone': 'Sent a notification to everyone',
    'announce.player': 'Sent a notification to a player',
    'info.ask': 'Asked a player for their real name',
    'info.close': 'Closed a request for a player’s real name',
    'rename.order': 'Asked a player to change their username',
    'rename.now': 'Changed a player’s username',
    'rename.cancel': 'Called off a username change',
    'request.tag': 'Tagged a feature request',
    'account.request': 'Asked to delete an account',
    'account.approve': 'Said yes to deleting an account',
    'account.delete': 'Deleted an account',
    'account.cancel': 'Turned down deleting an account',
    'account.restore': 'Restored a deleted account',
};

/**
 * Writes down what `admin` did. Never throws: a log entry that didn't go in never stops the action itself.
 * @param {{ username: string }} admin
 * @param {keyof ACTIONS} action
 * @param {string} [detail]
 */
export async function logAdmin(admin, action, detail = '') {
    try {
        const db = await connectToDatabase();
        await db.collection('admin_log').insertOne({
            by: String(admin && admin.username || ''),
            action,
            detail: String(detail).slice(0, LOG.detailMax),
            at: new Date(),
        });
    } catch (error) {
        console.error('Admin log error:', error);
    }
}

/**
 * The newest entries, for the panel; `action` narrows it to the actions starting with that (e.g. 'announce.').
 * @param {string} [prefix]
 * @param {number} [limit]
 */
export async function listLog(prefix = '', limit = LOG.shown) {
    const db = await connectToDatabase();
    const filter = prefix ? { action: { $in: Object.keys(ACTIONS).filter((key) => key.startsWith(prefix)) } } : {};
    const list = await db.collection('admin_log').find(filter).sort({ at: -1, _id: -1 }).limit(limit).toArray();
    return list.map((e) => ({ by: e.by, action: e.action, label: ACTIONS[e.action] || e.action, detail: e.detail, at: e.at }));
}
