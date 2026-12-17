import { ObjectId } from 'mongodb';
import { connectToDatabase } from './db.js';
import connectToUsersDatabase from './connect.js';
import { currentEvent } from './events.js';
import { dayOf, dayBefore } from '../scripts/rewards/milestones.js';
import { weekOf, weekBefore } from '../scripts/games/weekly.js';
import { itemById, isEarned } from '../scripts/rewards/shop.js';

// The admin panel's overviews (pages/admin.html), served from utils/moderation.js (?action=admin, admins only).
// They only read what the site already keeps; nothing here changes anything.
//   GET &view=stats: accounts, sign-ups a day for the last STATS_DAYS days and a week (Monday to Sunday, like the
//     weekly boards) for the last STATS_WEEKS weeks, and how many people did each thing today (Eastern) and in the
//     last 7 days. Live counts of who's on the site come from the lobby, which the page asks itself.
//   GET &view=health: whether the databases answer, which settings are there (never their values), whether the
//     room server answers, whether the event can be read, and how hard TrustyGPT's rate limit is being leaned on.
//   GET &view=shop: what the Item Shop sells most and how many clicks it's taken, and what the weekly boards paid.

const STATS_DAYS = 30;
const STATS_WEEKS = 12;
// Only the day each player last did something is kept, so "in the last 7 days" is everyone whose last day is one of
// them. Golden Trusties and the Item Shop keep their counts for that last day only (a later day with none replaces
// it), so those two weekly counts are at least what they say (the page marks them).
const WEEK_AT_LEAST = ['golden', 'shoppers'];
const TIMEZONE = 'America/New_York'; // the site's days are Eastern, like dayOf()
const ROOMS_TIMEOUT_MS = 3000;
const GEMINI = { limit: 40, windowMs: 10 * 60 * 1000 }; // the same as api/gemini.js's RATE_LIMIT and RATE_WINDOW_MS
const PAYOUTS_SHOWN = 16;
const TOP_ITEMS = 25;

/* ---------- Sign-ups and activity ---------- */

export async function siteStats(res) {
    const today = dayOf();
    let from = today; // the first of the last 7 days, today included
    for (let i = 1; i < 7; i += 1) from = dayBefore(from);
    const weeks = [weekOf()];
    while (weeks.length < STATS_WEEKS) weeks.push(weekBefore(weeks[weeks.length - 1]));
    // A day early, so the oldest week's Monday (Eastern) is covered whatever the clocks did.
    const since = Math.min(Date.now() - (STATS_DAYS + 1) * 864e5, Date.parse(`${weeks[weeks.length - 1]}T00:00:00Z`) - 864e5);
    const lastWeek = new Date(Date.now() - 7 * 864e5);
    const [{ db: usersDb }, db] = await Promise.all([connectToUsersDatabase(), connectToDatabase()]);
    const users = usersDb.collection('users');
    const clicks = db.collection('click_game');
    const scores = db.collection('daily_scores');
    // Each counter is the day it was last used, as 'YYYY-MM-DD', so a later string is a later day.
    const counts = (when) => {
        const on = (field) => ({ [field]: when });
        const count = (field) => clicks.countDocuments(on(field));
        return [
            count('clicker.day'),
            count('daily.day'),
            count('mediaDaily.day'),
            clicks.countDocuments({ $or: ['flappy', 'trustis', 'snake', 'run'].map((game) => on(`gameDaily.${game}.day`)) }),
            clicks.countDocuments({ ...on('golden.day'), 'golden.n': { $gt: 0 } }),
            count('quests.day'), // set when a quest is claimed (utils/quests.js)
            count('bank.day'), // set by the day's first bet or payout (utils/bank.js)
            clicks.countDocuments({ ...on('shop.day'), 'shop.today': { $gt: 0 } }),
        ];
    };
    const ACTIVE_KEYS = ['clickers', 'bonus', 'watchers', 'gamers', 'golden', 'quests', 'bettors', 'shoppers'];

    const [total, byDay, players, todays, lastSeven, senders, weekSenders, posts, weekPosts] = await Promise.all([
        users.estimatedDocumentCount(),
        users.aggregate([
            { $match: { _id: { $gte: ObjectId.createFromTime(Math.floor(since / 1000)) } } },
            { $group: {
                _id: { $dateToString: { format: '%Y-%m-%d', date: { $ifNull: ['$createdAt', { $toDate: '$_id' }] }, timezone: TIMEZONE } },
                n: { $sum: 1 },
            } },
        ]).toArray(),
        clicks.estimatedDocumentCount(),
        Promise.all(counts(today)),
        Promise.all(counts({ $gte: from })),
        clicks.countDocuments({ 'transfer.day': today, 'transfer.sent': { $gt: 0 } }),
        // HayPay writes every payment down, so the week's senders are counted from those.
        db.collection('transfers').aggregate([
            { $match: { at: { $gte: lastWeek }, status: 'done' } },
            { $group: { _id: '$from' } },
            { $count: 'n' },
        ]).toArray(),
        scores.countDocuments({ savedAt: { $gte: new Date(Date.now() - 864e5) }, removed: { $ne: true } }),
        scores.countDocuments({ savedAt: { $gte: lastWeek }, removed: { $ne: true } }),
    ]);

    // Every day of the last STATS_DAYS, newest first, with the days nobody signed up on as 0.
    const signups = new Map(byDay.map((d) => [d._id, d.n]));
    const days = [];
    for (let i = 0; i < STATS_DAYS; i += 1) {
        const day = dayOf(Date.now() - i * 864e5);
        if (!days.some((d) => d.day === day)) days.push({ day, n: signups.get(day) || 0 });
    }
    const sum = (n) => days.slice(0, n).reduce((all, d) => all + d.n, 0);
    // The same sign-ups by week (a day's week from noon UTC, which is that day in Eastern too).
    const byWeek = new Map(weeks.map((week) => [week, 0]));
    for (const [day, n] of signups) {
        const week = weekOf(Date.parse(`${day}T12:00:00Z`));
        if (byWeek.has(week)) byWeek.set(week, byWeek.get(week) + n);
    }
    const active = (list, extra) => ({ ...Object.fromEntries(ACTIVE_KEYS.map((key, i) => [key, list[i]])), ...extra });

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
        today,
        accounts: { total, players, today: sum(1), week: sum(7), month: sum(STATS_DAYS) },
        days,
        weeks: weeks.map((week) => ({ week, n: byWeek.get(week) })),
        active: active(todays, { senders, posts }),
        week: {
            from,
            active: active(lastSeven, { senders: weekSenders[0]?.n || 0, posts: weekPosts }),
            atLeast: WEEK_AT_LEAST,
        },
    });
}

/* ---------- Health check ---------- */

// Runs one check, timing it; a check that throws is a failed check, never a failed request.
async function check(key, label, fn) {
    const started = Date.now();
    try {
        const { ok = true, detail = '' } = (await fn()) || {};
        return { key, label, ok, detail, ms: Date.now() - started };
    } catch (error) {
        return { key, label, ok: false, detail: String(error && error.message || error).slice(0, 200), ms: Date.now() - started };
    }
}

const SETTINGS = [
    ['MONGODB_URI', 'game database address'],
    ['USERS_MONGODB_URI', 'accounts database address'],
    ['JWT_SECRET', 'logins'],
    ['GEMINI_API_KEY', 'TrustyGPT'],
    ['RESEND_API_KEY', 'emails'],
    ['FEVER_ROOMS_URL', 'online rooms'],
    ['FEVER_SECRET', 'online rooms and the click bank'],
];

export async function siteHealth(res) {
    const checks = await Promise.all([
        check('db', 'Game database', async () => {
            await (await connectToDatabase()).command({ ping: 1 });
            return { detail: 'Answers' };
        }),
        check('users', 'Accounts database', async () => {
            const { db } = await connectToUsersDatabase();
            await db.command({ ping: 1 });
            return { detail: 'Answers' };
        }),
        check('settings', 'Settings', async () => {
            const missing = SETTINGS.filter(([name]) => !process.env[name]);
            return missing.length
                ? { ok: false, detail: `Missing: ${missing.map(([name, what]) => `${name} (${what})`).join(', ')}` }
                : { detail: 'All set' };
        }),
        check('rooms', 'Room server (Cloudflare)', async () => {
            const url = process.env.FEVER_ROOMS_URL;
            if (!url || !process.env.FEVER_SECRET) return { ok: false, detail: 'Not set up, so online play is hidden' };
            // The Worker answers its root address over plain HTTPS (realtime/worker.js).
            const res = await fetch(url.replace(/^ws(s?):/, 'http$1:').replace(/\/+$/, '') + '/', { signal: AbortSignal.timeout(ROOMS_TIMEOUT_MS) });
            return res.ok ? { detail: 'Answers' } : { ok: false, detail: `Answered ${res.status}` };
        }),
        check('event', 'Events and boosts', async () => {
            const event = await currentEvent();
            if (!event || event.to < dayOf()) return { detail: 'Read fine; nothing on or coming up' };
            return { detail: `Read fine; “${event.name}” ${event.from <= dayOf() ? 'is on' : 'is coming up'}` };
        }),
        check('gemini', 'TrustyGPT use', async () => {
            const db = await connectToDatabase();
            // countHit() keys are `<key>:<window ms>:<window number>` (utils/rate-limit.js).
            const window = Math.floor(Date.now() / GEMINI.windowMs);
            const docs = await db.collection('rate_limits')
                .find({ _id: { $regex: `^gemini:.*:${GEMINI.windowMs}:${window}$` } }, { projection: { n: 1 } })
                .toArray();
            const messages = docs.reduce((all, d) => all + (Number(d.n) || 0), 0);
            const capped = docs.filter((d) => d.n > GEMINI.limit).length;
            return {
                ok: capped === 0,
                detail: `${messages} message${messages === 1 ? '' : 's'} from ${docs.length} visitor${docs.length === 1 ? '' : 's'} in the last 10 minutes`
                    + (capped ? `; ${capped} hit the limit of ${GEMINI.limit}` : ''),
            };
        }),
    ]);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ at: new Date(), checks });
}

/* ---------- Shop and weekly prizes ---------- */

export async function shopOverview(res) {
    const today = dayOf();
    const db = await connectToDatabase();
    const clicks = db.collection('click_game');
    const [items, [spent = {}], payouts] = await Promise.all([
        clicks.aggregate([
            { $match: { 'shop.owned.0': { $exists: true } } },
            { $unwind: '$shop.owned' },
            { $group: { _id: '$shop.owned', n: { $sum: 1 } } },
            { $sort: { n: -1, _id: 1 } },
        ]).toArray(),
        clicks.aggregate([
            { $match: { 'shop.spent': { $gt: 0 } } },
            { $group: {
                _id: null,
                total: { $sum: '$shop.spent' },
                buyers: { $sum: 1 },
                today: { $sum: { $cond: [{ $eq: ['$shop.day', today] }, { $ifNull: ['$shop.today', 0] }, 0] } },
            } },
        ]).toArray(),
        db.collection('weekly_payouts').find({}).sort({ savedAt: -1 }).limit(PAYOUTS_SHOWN).toArray(),
    ]);

    const known = items.map((i) => ({ item: itemById(i._id), n: i.n })).filter((i) => i.item);
    const shown = (list) => list.slice(0, TOP_ITEMS).map(({ item, n }) => ({ id: item.id, name: item.name, kind: item.kind, price: item.price, n }));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
        spent: { total: spent.total || 0, buyers: spent.buyers || 0, today: spent.today || 0 },
        bought: shown(known.filter(({ item }) => !isEarned(item) && item.price > 0)),
        earned: shown(known.filter(({ item }) => isEarned(item))),
        payouts: payouts.map((p) => ({
            game: p.game,
            week: p.week,
            players: p.players,
            done: Boolean(p.done),
            winners: (p.winners || []).map(({ name, place, prize }) => ({ name, place, prize })),
        })),
    });
}
