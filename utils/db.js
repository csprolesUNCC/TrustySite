import { MongoClient } from 'mongodb';
import { NOTES } from '../scripts/core/notifications.js';
import { INFO } from '../scripts/core/info-requests.js';
import { KEEP_DAYS as ANALYTICS_KEEP_DAYS } from '../scripts/core/analytics.js';
import { DM } from '../scripts/core/dms.js';

const DAY_SECONDS = 24 * 60 * 60;

const uri = process.env.MONGODB_URI; 
const client = new MongoClient(uri);

// The indexes the site's queries need: every game collection is looked up by `userId`, and the boards sort (and
// profiles count ranks) by score. Made once per server start; a collection that already has one is left alone, so
// this costs a few quick commands, and it never holds up a request. An entry is a key, or [key, options].
const INDEXES = {
    // `username`: the Item Shop looks up how names on a page look (utils/shop.js).
    click_game: [{ userId: 1 }, { clicks: -1 }, { username: 1 }],
    scores: [{ userId: 1 }, { score: -1, timestamp: 1 }], // Flappy Trusty
    draw_scores: [{ userId: 1 }, { grader: 1, score: -1, timestamp: 1 }],
    trustis_scores: [{ userId: 1 }, { score: -1, timestamp: 1 }],
    snake_scores: [{ userId: 1 }, { score: -1, timestamp: 1 }],
    run_scores: [{ userId: 1 }, { score: -1, timestamp: 1 }], // Trusty Run
    trustle: [{ userId: 1 }],
    profiles: [{ userId: 1 }],
    // Profile pictures (utils/avatars.js): each player's, and the admin panel's list, most reported first.
    avatars: [{ userId: 1 }, { reports: -1, at: -1 }],
    // The Daily Games board (utils/daily.js): one result per player per game per day.
    daily_scores: [[{ userId: 1, game: 1, day: 1 }, { unique: true }], { day: 1, rank: 1, savedAt: 1 }, { savedAt: -1 }],
    updates: [{ savedAt: -1 }],
    events: [{ savedAt: -1 }], // utils/events.js
    // The weekly boards (utils/weekly.js): each player's best per board per week.
    weekly_scores: [[{ game: 1, week: 1, userId: 1 }, { unique: true }], { game: 1, week: 1, score: -1, timestamp: 1 }, { userId: 1 }],
    weekly_settings: [{ savedAt: -1 }],
    // HayPay (utils/transfer.js): each player's payments both ways, and the admin panel's list of big ones.
    transfers: [{ from: 1, at: -1 }, { to: 1, at: -1 }, { at: -1 }],
    // The header's notifications (utils/notifications.js): each player's newest, and deleted after NOTES.keepDays.
    admin_emails: [{ at: -1 }], // the admin panel's emails to everyone (utils/admin-email.js)
    admin_log: [{ at: -1 }, { action: 1, at: -1 }], // the admin panel's audit log (utils/admin-log.js)
    feature_requests: [{ userId: 1, at: -1 }, { at: -1 }], // feature requests (utils/feature-requests.js)
    // The admins' requests for a player's real name (utils/info-requests.js): deleted INFO.keepDays after being closed.
    info_requests: [{ userId: 1, status: 1, at: -1 }, { at: -1 }, [{ closedAt: 1 }, { expireAfterSeconds: INFO.keepDays * 24 * 60 * 60 }]],
    // The admins' username changes (utils/name-orders.js): each player's open one, the ones that ran out, the admin
    // panel's list, and the names they took away (looked up ignoring capitals).
    name_orders: [{ userId: 1, status: 1 }, { status: 1, due: 1 }, { at: -1 }, [{ from: 1, status: 1 }, { collation: { locale: 'en', strength: 2 } }]],
    // Deleting accounts (utils/account-deletion.js): one open request per account, and the moved-out data.
    account_deletions: [[{ open: 1 }, { unique: true, partialFilterExpression: { open: { $exists: true } } }], { status: 1, at: -1 }],
    deleted_data: [{ deletion: 1, coll: 1 }, [{ purgeAt: 1 }, { expireAfterSeconds: 0 }]],
    // The admins' web analytics (utils/analytics.js): page views, deleted KEEP_DAYS after they were counted.
    analytics_views: [[{ at: 1 }, { expireAfterSeconds: ANALYTICS_KEEP_DAYS * 24 * 60 * 60 }]],
    notifications: [{ userId: 1, at: -1 }, { userId: 1, read: 1 }, [{ at: 1 }, { expireAfterSeconds: NOTES.keepDays * 24 * 60 * 60 }]],
    // Direct messages (utils/dms.js): each player's conversations, newest first, and each conversation's messages,
    // all deleted DM.keepDays after the last one; the admin panel's reports, deleted DM.reportKeepDays after.
    dm_threads: [{ users: 1, lastAt: -1 }, [{ lastAt: 1 }, { expireAfterSeconds: DM.keepDays * DAY_SECONDS }]],
    dm_messages: [{ thread: 1, _id: -1 }, [{ at: 1 }, { expireAfterSeconds: DM.keepDays * DAY_SECONDS }]],
    dm_settings: [{ userId: 1 }],
    dm_reports: [{ status: 1, at: -1 }, { status: 1, handledAt: -1 }, { thread: 1, reporter: 1, status: 1 }, { reported: 1, status: 1 },
        [{ at: 1 }, { expireAfterSeconds: DM.reportKeepDays * DAY_SECONDS }]],
};

let indexed = false;
function ensureIndexes(db) {
    if (indexed) return;
    indexed = true;
    for (const [name, keys] of Object.entries(INDEXES)) {
        for (const entry of keys) {
            const [key, options] = Array.isArray(entry) ? entry : [entry, {}];
            // 85/86: the same index is already there under another name or with other options, which is fine.
            db.collection(name).createIndex(key, options).catch((error) => {
                if (error && (error.code === 85 || error.code === 86)) return;
                console.error(`Index ${name} ${JSON.stringify(key)} failed:`, error);
            });
        }
    }
}

async function connectToDatabase() {
    if (!client.topology || !client.topology.isConnected()) {
        await client.connect();
    }
    const db = client.db("flappy_scores");
    ensureIndexes(db);
    return db;
}

export { connectToDatabase };
