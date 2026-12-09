import { connectToDatabase } from '../utils/db.js';
import { authenticateUser } from '../utils/auth.js';
import { CHANNELS } from '../scripts/media/tv-lineup.js';
import { WATCH_REWARD } from '../scripts/media/tv-schedule.js';
import { dayOf, dailyClaim, dailyStatus, CLICKER, pressesPaid, pressesToday } from '../scripts/rewards/milestones.js';
import { equippedOf, nameStyleOf } from '../scripts/rewards/shop.js';
import { boost } from '../utils/events.js';
import golden from '../utils/golden.js';

// At most MAX_CLICKS presses per WINDOW_MS (the header clicker enforces the same limit). The page sends its presses
// in batches (`{ presses }`, at most one request a second), so each request can carry several; the limit is a
// pace instead of a count of requests: `pressPace` on the account is when the presses paid so far would have
// finished at MAX_CLICKS a second (in ms), and a batch only counts as many presses as fit within BURST_MS of now.
// That still holds anyone to MAX_CLICKS a second over time, but lets a batch held up behind a slow request
// through. The rest of a batch that doesn't fit is dropped.
const MAX_CLICKS = 6;
const WINDOW_MS = 1000;
const PRESS_MS = WINDOW_MS / MAX_CLICKS;
// The most presses one request can carry (5 seconds' worth), and how far ahead of now the pace can get.
export const MAX_BATCH = 30;
const JITTER_MS = 250;
const BURST_MS = MAX_BATCH * PRESS_MS + JITTER_MS;

// Watching Trusty TV (POST ?action=tv) or listening to Trusty Radio (POST ?action=radio) earns WATCH_REWARD.clicks
// every WATCH_REWARD.every seconds, at most once per window for the account no matter how many tabs are open, and at
// most WATCH_REWARD.daily clicks a day (midnight Eastern) from the two together, counted in the account's
// `mediaDaily` ({ day, clicks }). The slack covers timer and network jitter.
const WATCH_SLACK_MS = 500;
const MEDIA_DAILY = 'mediaDaily';
const WATCH = {
    // Each TV reward also adds its seconds to the account's watch time for the channel that was on
    // (`tvSeconds.<channel key>`), which the profile page uses to pick a favorite channel.
    tv: { name: 'Trusty TV', last: 'lastTvReward', daily: MEDIA_DAILY, seconds: 'tvSeconds', keys: new Set(CHANNELS.map((c) => c.key)) },
    radio: { name: 'Trusty Radio', last: 'lastRadioReward', daily: MEDIA_DAILY }
};

// Pays one watch reward if the last one was long enough ago and today's are under the cap. Returns [status, body].
async function payWatch(collection, user, source, body) {
    const { clicks: CLICKS, every, daily: CAP } = WATCH_REWARD;
    // An event can multiply what's paid (utils/events.js); the day's count and its cap stay in plain clicks, so
    // reaching the cap takes as long as ever.
    const PAID = CLICKS * await boost('watch');
    const now = new Date();
    const today = dayOf(now);
    const ready = { [source.last]: { $not: { $gt: new Date(now.getTime() - every * 1000 + WATCH_SLACK_MS) } } };
    const key = source.seconds && body && source.keys.has(body.channel) ? body.channel : null;
    const inc = { clicks: PAID };
    if (key) inc[`${source.seconds}.${key}`] = every;
    const set = { username: user.username, [source.last]: now };
    const options = { returnDocument: 'after', projection: { clicks: 1, [source.daily]: 1 } };
    const paid = (result) => {
        const doc = result && 'value' in result ? result.value : result;
        return doc ? { clicks: doc.clicks, added: PAID, today: doc[source.daily].clicks, cap: CAP } : null;
    };

    // Already paid some today: only while that's under the cap.
    let answer = paid(await collection.findOneAndUpdate(
        { userId: user.userId, ...ready, [`${source.daily}.day`]: today, [`${source.daily}.clicks`]: { $lte: CAP - CLICKS } },
        { $inc: { ...inc, [`${source.daily}.clicks`]: CLICKS }, $set: set },
        options
    ));
    // The day's first: today's count starts over.
    answer ||= paid(await collection.findOneAndUpdate(
        { userId: user.userId, ...ready, [`${source.daily}.day`]: { $ne: today } },
        { $inc: inc, $set: { ...set, [source.daily]: { day: today, clicks: CLICKS } } },
        options
    ));
    if (answer) return [200, answer];

    // No match: this user has never clicked, today's cap is reached, or the last reward was too recent.
    const inserted = await collection.updateOne(
        { userId: user.userId },
        {
            $setOnInsert: {
                clicks: PAID, username: user.username, [source.last]: now,
                [source.daily]: { day: today, clicks: CLICKS },
                ...(source.seconds && { [source.seconds]: key ? { [key]: every } : {} })
            }
        },
        { upsert: true }
    );
    if (inserted.upsertedCount) {
        return [200, { clicks: PAID, added: PAID, today: CLICKS, cap: CAP }];
    }
    const doc = await collection.findOne({ userId: user.userId }, { projection: { [source.daily]: 1 } });
    const counted = doc && doc[source.daily];
    if (counted && counted.day === today && counted.clicks > CAP - CLICKS) {
        return [429, { error: `That's today's ${CAP} clicks from Trusty TV and Trusty Radio. More from midnight Eastern.`, capped: true, day: today, today: counted.clicks, cap: CAP }];
    }
    return [429, { error: `${source.name} gives ${CLICKS} clicks every ${every} seconds.` }];
}

// How many clicks the day's first `n` presses paid, as an aggregation expression (pressesPaid() in
// scripts/rewards/milestones.js).
const paidBy = (n) => ({
    $min: [CLICKER.max, { $add: [{ $min: [n, CLICKER.full] }, { $floor: { $divide: [{ $max: [0, { $subtract: [n, CLICKER.full] }] }, CLICKER.every] } }] }]
});

// A batch of `presses` presses of the header clicker, as an update pipeline so it's a single atomic update: it
// counts as many of them as the pace allows (`pressPace`, above), adds those to the day's presses in `clicker`
// ({ day, n, took }, starting over each day; `took` is how many of this batch counted) and pays a click for each
// one pressPays() says pays (scripts/rewards/milestones.js: every press up to CLICKER.full, then one in
// CLICKER.every, then none). `nowMs` is the time in ms.
export function pressUpdate(nowMs, today, username, presses = 1) {
    return [
        {
            $set: {
                _press: {
                    n0: { $cond: [{ $and: [{ $eq: ['$clicker.day', today] }, { $gt: [{ $ifNull: ['$clicker.n', 0] }, 0] }] }, '$clicker.n', 0] },
                    pace: { $max: [{ $ifNull: ['$pressPace', 0] }, nowMs] }
                }
            }
        },
        { $set: { _took: { $max: [0, { $min: [presses, { $floor: { $divide: [{ $subtract: [nowMs + BURST_MS, '$_press.pace'] }, PRESS_MS] } }] }] } } },
        {
            $set: {
                clicker: { day: today, n: { $add: ['$_press.n0', '$_took'] }, took: '$_took' },
                clicks: { $add: [{ $ifNull: ['$clicks', 0] }, { $subtract: [paidBy({ $add: ['$_press.n0', '$_took'] }), paidBy('$_press.n0')] }] },
                pressPace: { $add: ['$_press.pace', { $multiply: ['$_took', PRESS_MS] }] },
                username: { $literal: username },
                lastClicked: new Date(nowMs)
            }
        },
        // `recent` is the old limit's list of press times.
        { $unset: ['_press', '_took', 'recent'] }
    ];
}

// The first click of each day (from midnight Eastern) also pays the daily bonus, which grows with every day in a
// row (dailyClaim() in scripts/rewards/milestones.js). The account's `daily` ({ day, streak }) says which day was last
// paid, and the bonus only goes in if that's still the day this click read, so two clicks at once can't both
// collect it. Returns { clicks, daily: { streak, added } }, or null if there's nothing to pay.
async function payDaily(collection, userId, last, today) {
    const base = dailyClaim(last, today);
    if (!base) return null;
    // An event can multiply it (utils/events.js).
    const claim = { ...base, added: base.added * await boost('daily') };
    const result = await collection.findOneAndUpdate(
        { userId, 'daily.day': last && typeof last.day === 'string' ? last.day : { $exists: false } },
        {
            $inc: { clicks: claim.added },
            $set: { daily: { day: today, streak: claim.streak } },
            // The longest streak, for the Item Shop's Loyal Steed (goalsOf() in scripts/rewards/shop.js).
            $max: { 'lifetime.streak': claim.streak }
        },
        { returnDocument: 'after', projection: { clicks: 1 } }
    );
    const doc = result && 'value' in result ? result.value : result;
    return doc ? { clicks: doc.clicks, daily: claim } : null;
}

export default async (req, res) => {
    const user = authenticateUser(req);
    if (!user) {
        return res.status(401).json({ error: 'Authentication required' });
    }

    try {
        const  db  = await connectToDatabase();
        const collection = db.collection('click_game');

        // Golden Trusties (utils/golden.js): GET asks whether one is due, POST catches one.
        if (req.query.action === 'golden') {
            const [status, answer] = await golden(collection, user, req.method, req.body);
            return res.status(status).json(answer);
        }

        if (req.method === 'GET') {
            const userData = await collection.findOne({ userId: user.userId }, { projection: { clicks: 1, daily: 1, clicker: 1, 'shop.owned': 1, 'shop.equipped': 1 } });
            const shop = userData && userData.shop;
            const today = dayOf(new Date());
            const daily = dailyStatus(userData && userData.daily, today);
            // While it's waiting, the bonus shown is what today's event (if any) makes it.
            if (daily.ready) daily.next *= await boost('daily');
            return res.status(200).json({
                clicks: userData ? userData.clicks : 0,
                // Today's presses, so the header knows how tired Trusty is (CLICKER in scripts/rewards/milestones.js).
                clicker: { day: today, n: pressesToday(userData && userData.clicker, today) },
                // Whether today's bonus is still waiting for a click (the header clicker shows it).
                daily,
                // The Item Shop's theme and name style they have on (scripts/rewards/shop.js), which every page puts on.
                shop: { theme: equippedOf(shop).theme, style: nameStyleOf(shop) }
            });
        }

        if (req.method === 'POST' && Object.hasOwn(WATCH, req.query.action)) {
            const [status, answer] = await payWatch(collection, user, WATCH[req.query.action], req.body);
            return res.status(status).json(answer);
        }

        if (req.method === 'POST') {
            const now = new Date();
            const today = dayOf(now);
            // How many presses this request carries: `{ presses }` from the header clicker, 1 without one.
            const sent = req.body && req.body.presses;
            const presses = Number.isSafeInteger(sent) && sent >= 1 ? Math.min(sent, MAX_BATCH) : 1;
            const result = await collection.findOneAndUpdate(
                { userId: user.userId },
                pressUpdate(now.getTime(), today, user.username, presses),
                { returnDocument: 'after', projection: { clicks: 1, daily: 1, clicker: 1 } }
            );
            const doc = result && 'value' in result ? result.value : result;
            if (doc) {
                const took = doc.clicker.took;
                if (!took) return res.status(429).json({ error: `Slow down! Max ${MAX_CLICKS} clicks per second.`, took: 0 });
                // The clicks already counted, so a problem with the bonus doesn't fail them: the next click tries again.
                const bonus = await payDaily(collection, user.userId, doc.daily, today).catch((error) => {
                    console.error('Daily bonus error:', error);
                    return null;
                });
                // `added` is what the presses that counted paid (0 once Trusty's done for the day), `took` how many
                // counted, and `clicker` today's presses so far.
                const n = pressesToday(doc.clicker, today);
                const press = { added: pressesPaid(n) - pressesPaid(n - took), took, clicker: { day: today, n } };
                return res.status(200).json(bonus ? { ...bonus, ...press } : { clicks: doc.clicks, ...press });
            }

            // No document: this is the user's first click ever (which gets the first day's bonus too). If another
            // request made it in the meantime, this batch is dropped.
            const first = dailyClaim(null, today);
            const inserted = await collection.updateOne(
                { userId: user.userId },
                {
                    $setOnInsert: {
                        clicks: presses + first.added, username: user.username, lastClicked: now,
                        pressPace: now.getTime() + presses * PRESS_MS,
                        daily: { day: today, streak: first.streak }, clicker: { day: today, n: presses, took: presses }
                    }
                },
                { upsert: true }
            );
            if (inserted.upsertedCount) {
                return res.status(200).json({ clicks: presses + first.added, daily: first, added: presses, took: presses, clicker: { day: today, n: presses } });
            }
            return res.status(429).json({ error: `Slow down! Max ${MAX_CLICKS} clicks per second.`, took: 0 });
        }

        return res.status(405).json({ message: 'Method Not Allowed' });

    } catch (error) {
        console.error('Click API Error:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
};