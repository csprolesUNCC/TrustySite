import { connectToDatabase } from '../utils/db.js';
import { authenticateUser } from '../utils/auth.js';
import { CHANNELS } from '../scripts/media/tv-lineup.js';
import { WATCH_REWARD } from '../scripts/media/tv-schedule.js';
import { dayOf, dailyClaim, dailyStatus, CLICKER, pressesPaid, pressesToday, PRESSES, PRESS_MS, BURST_MS, cleanPresses } from '../scripts/rewards/milestones.js';
import { equippedOf, nameStyleOf, CHRISTMAS, isChristmas } from '../scripts/rewards/shop.js';
import { isFounder } from '../utils/founders.js';
import { cleanAvatarId } from '../scripts/core/avatars.js';
import { boost } from '../utils/events.js';
import golden from '../utils/golden.js';

// The header clicker sends its presses in batches, at most PRESSES.perSecond a second on average, kept by the
// account's click clock (PRESSES in scripts/rewards/milestones.js explains it).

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
                clicks: PAID, username: user.username, [source.last]: now, recent: [],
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

// How many clicks the day's first `k` presses paid (pressesPaid() in scripts/rewards/milestones.js), as an
// aggregation expression.
const paidBy = (k) => ({
    $min: [CLICKER.max, {
        $add: [
            { $min: [k, CLICKER.full] },
            { $floor: { $divide: [{ $max: [0, { $subtract: [k, CLICKER.full] }] }, CLICKER.every] } }
        ]
    }]
});

// A batch of `count` presses of the header clicker, as an update pipeline so it's a single atomic update: it counts
// the day's presses in `clicker` ({ day, n }, starting over each day), pays what pressesPaid() says the new presses
// pay (every press up to CLICKER.full, then one in CLICKER.every, then none), and moves the click clock on by the
// batch (`clickClock`; the filter in the handler checks it has room). `recent` was the rate limit before batches.
export function pressUpdate(now, today, username, count = 1) {
    const n = '$clicker.n';
    return [
        {
            $set: {
                clicker: {
                    $cond: [
                        { $and: [{ $eq: ['$clicker.day', today] }, { $gt: [{ $ifNull: ['$clicker.n', 0] }, 0] }] },
                        { day: today, n: { $add: ['$clicker.n', count] } },
                        { day: today, n: count }
                    ]
                }
            }
        },
        {
            $set: {
                clicks: { $add: [{ $ifNull: ['$clicks', 0] }, { $subtract: [paidBy(n), paidBy({ $subtract: [n, count] })] }] },
                username: { $literal: username },
                lastClicked: now,
                clickClock: { $add: [{ $max: ['$clickClock', now] }, count * PRESS_MS] }
            }
        },
        { $unset: 'recent' }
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
            const userData = await collection.findOne({ userId: user.userId }, { projection: { clicks: 1, daily: 1, clicker: 1, 'shop.owned': 1, 'shop.equipped': 1, avatar: 1, [`lifetime.${CHRISTMAS.goal}`]: 1 } });
            const shop = userData && userData.shop;
            const today = dayOf(new Date());
            // Logged in on Christmas Eve or Day 2026: the Item Shop's Christmas items can be claimed (CHRISTMAS in
            // scripts/rewards/shop.js). Written once per account, and never fails the header.
            if (userData && isChristmas(today) && !(userData.lifetime && userData.lifetime[CHRISTMAS.goal])) {
                await collection.updateOne(
                    { userId: user.userId, [`lifetime.${CHRISTMAS.goal}`]: { $exists: false } },
                    { $set: { [`lifetime.${CHRISTMAS.goal}`]: 1 } }
                ).catch((error) => console.error('Christmas flag error:', error));
            }
            const daily = dailyStatus(userData && userData.daily, today);
            // While it's waiting, the bonus shown is what today's event (if any) makes it.
            if (daily.ready) daily.next *= await boost('daily');
            return res.status(200).json({
                clicks: userData ? userData.clicks : 0,
                // Today's presses, so the header knows how tired Trusty is (CLICKER in scripts/rewards/milestones.js).
                clicker: { day: today, n: pressesToday(userData && userData.clicker, today) },
                // Whether today's bonus is still waiting for a click (the header clicker shows it).
                daily,
                // The Item Shop's theme and name style they have on (scripts/rewards/shop.js), which every page puts on,
                // and whether they're a founding member (utils/founders.js), which puts the founder badge on their name,
                // and their profile picture (utils/avatars.js), which the header shows next to their name.
                shop: { theme: equippedOf(shop).theme, style: nameStyleOf(shop), founder: isFounder(user.userId), avatar: cleanAvatarId(userData && userData.avatar) }
            });
        }

        if (req.method === 'POST' && Object.hasOwn(WATCH, req.query.action)) {
            const [status, answer] = await payWatch(collection, user, WATCH[req.query.action], req.body);
            return res.status(status).json(answer);
        }

        if (req.method === 'POST') {
            const count = cleanPresses(req.body);
            if (count === null) return res.status(400).json({ error: 'That’s not a number of clicks.' });
            const now = new Date();
            const today = dayOf(now);
            // The batch only counts if the click clock, moved on by its presses, stays within BURST_MS of now.
            const result = await collection.findOneAndUpdate(
                { userId: user.userId, clickClock: { $not: { $gt: new Date(now.getTime() + BURST_MS - count * PRESS_MS) } } },
                pressUpdate(now, today, user.username, count),
                { returnDocument: 'after', projection: { clicks: 1, daily: 1, clicker: 1 } }
            );
            const doc = result && 'value' in result ? result.value : result;
            if (doc) {
                // The presses already counted, so a problem with the bonus doesn't fail them: the next batch tries again.
                const bonus = await payDaily(collection, user.userId, doc.daily, today).catch((error) => {
                    console.error('Daily bonus error:', error);
                    return null;
                });
                // `added` is what the batch paid (less than `count` once Trusty's tired); `clicker` is today's presses so far.
                const n = pressesToday(doc.clicker, today);
                const press = { added: pressesPaid(n) - pressesPaid(n - count), clicker: { day: today, n } };
                return res.status(200).json(bonus ? { ...bonus, ...press } : { clicks: doc.clicks, ...press });
            }

            // No match: either this is the user's first click ever (which gets the first day's bonus too),
            // or they're clicking too fast.
            const first = dailyClaim(null, today);
            const paid = pressesPaid(count);
            const inserted = await collection.updateOne(
                { userId: user.userId },
                { $setOnInsert: { clicks: paid + first.added, username: user.username, lastClicked: now, clickClock: new Date(now.getTime() + count * PRESS_MS), daily: { day: today, streak: first.streak }, clicker: { day: today, n: count } } },
                { upsert: true }
            );
            if (inserted.upsertedCount) {
                return res.status(200).json({ clicks: paid + first.added, daily: first, added: paid, clicker: { day: today, n: count } });
            }
            return res.status(429).json({ error: `Slow down! Max ${PRESSES.perSecond} clicks per second.` });
        }

        return res.status(405).json({ message: 'Method Not Allowed' });

    } catch (error) {
        console.error('Click API Error:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
};