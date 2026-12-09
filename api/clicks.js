import { connectToDatabase } from '../utils/db.js';
import { authenticateUser } from '../utils/auth.js';
import { CHANNELS } from '../scripts/tv-lineup.js';
import { dayOf, dailyClaim, dailyStatus } from '../scripts/milestones.js';
import { PER_SECOND, CLICK_MS, BURST_MS, cleanCount } from '../scripts/clicker.js';

// The header clicker sends its clicks in batches (POST { count }), at most PER_SECOND a second on average,
// kept to by the account's click clock (scripts/clicker.js explains it).

// Watching Trusty TV (POST ?action=tv) earns TV_CLICKS clicks every TV_EVERY_MS, at most once per
// window for the account no matter how many tabs are open. The slack covers timer and network jitter.
const TV_CLICKS = 5;
const TV_EVERY_MS = 5000;
const TV_SLACK_MS = 500;
// Each reward also adds its seconds to the account's watch time for the channel that was on
// (`tvSeconds.<channel key>`), which the profile page uses to pick a favorite channel.
const TV_CHANNELS = new Set(CHANNELS.map((c) => c.key));

// The first click of each day (from midnight Eastern) also pays the daily bonus, which grows with every day in a
// row (dailyClaim() in scripts/milestones.js). The account's `daily` ({ day, streak }) says which day was last
// paid, and the bonus only goes in if that's still the day this click read, so two clicks at once can't both
// collect it. Returns { clicks, daily: { streak, added } }, or null if there's nothing to pay.
async function payDaily(collection, userId, last, today) {
    const claim = dailyClaim(last, today);
    if (!claim) return null;
    const result = await collection.findOneAndUpdate(
        { userId, 'daily.day': last && typeof last.day === 'string' ? last.day : { $exists: false } },
        {
            $inc: { clicks: claim.added },
            $set: { daily: { day: today, streak: claim.streak } }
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

        if (req.method === 'GET') {
            const userData = await collection.findOne({ userId: user.userId }, { projection: { clicks: 1, daily: 1 } });
            return res.status(200).json({
                clicks: userData ? userData.clicks : 0,
                // Whether today's bonus is still waiting for a click (the header clicker shows it).
                daily: dailyStatus(userData && userData.daily, dayOf(new Date()))
            });
        }

        if (req.method === 'POST' && req.query.action === 'tv') {
            const now = new Date();
            const cutoff = new Date(now.getTime() - TV_EVERY_MS + TV_SLACK_MS);
            const channel = req.body && TV_CHANNELS.has(req.body.channel) ? req.body.channel : null;
            const seconds = channel ? { [channel]: TV_EVERY_MS / 1000 } : {};
            const inc = { clicks: TV_CLICKS };
            if (channel) inc[`tvSeconds.${channel}`] = seconds[channel];
            const result = await collection.findOneAndUpdate(
                { userId: user.userId, lastTvReward: { $not: { $gt: cutoff } } },
                {
                    $inc: inc,
                    $set: { username: user.username, lastTvReward: now }
                },
                { returnDocument: 'after' }
            );
            const doc = result && 'value' in result ? result.value : result;
            if (doc) {
                return res.status(200).json({ clicks: doc.clicks, added: TV_CLICKS });
            }

            // No match: either this user has never clicked, or the last reward was too recent.
            const inserted = await collection.updateOne(
                { userId: user.userId },
                { $setOnInsert: { clicks: TV_CLICKS, username: user.username, lastTvReward: now, tvSeconds: seconds } },
                { upsert: true }
            );
            if (inserted.upsertedCount) {
                return res.status(200).json({ clicks: TV_CLICKS, added: TV_CLICKS });
            }
            return res.status(429).json({ error: `Trusty TV gives ${TV_CLICKS} clicks every ${TV_EVERY_MS / 1000} seconds.` });
        }

        if (req.method === 'POST') {
            const count = cleanCount(req.body);
            if (count === null) return res.status(400).json({ error: 'That’s not a number of clicks.' });
            const now = new Date();
            const today = dayOf(now);
            const cost = count * CLICK_MS;
            // The batch counts only if the click clock stays within BURST_MS of now once it's moved on by the
            // batch's clicks from whichever is later, the clock or now (clickClock() in scripts/clicker.js), all in
            // one update so two tabs can't both spend the same time. `recent` was the clock before batching.
            const result = await collection.findOneAndUpdate(
                { userId: user.userId, clickClock: { $not: { $gt: new Date(now.getTime() + BURST_MS - cost) } } },
                [
                    {
                        $set: {
                            clicks: { $add: [{ $ifNull: ['$clicks', 0] }, count] },
                            // $literal: in a pipeline a name starting with $ would be read as a field.
                            username: { $literal: user.username },
                            lastClicked: now,
                            clickClock: { $add: [{ $max: ['$clickClock', now] }, cost] }
                        }
                    },
                    { $unset: 'recent' }
                ],
                { returnDocument: 'after', projection: { clicks: 1, daily: 1 } }
            );
            const doc = result && 'value' in result ? result.value : result;
            if (doc) {
                // The clicks already counted, so a problem with the bonus doesn't fail them: the next batch tries again.
                const bonus = await payDaily(collection, user.userId, doc.daily, today).catch((error) => {
                    console.error('Daily bonus error:', error);
                    return null;
                });
                return res.status(200).json(bonus || { clicks: doc.clicks });
            }

            // No match: either this is the user's first click ever (which gets the first day's bonus too),
            // or they're clicking too fast.
            const first = dailyClaim(null, today);
            const inserted = await collection.updateOne(
                { userId: user.userId },
                { $setOnInsert: { clicks: count + first.added, username: user.username, lastClicked: now, clickClock: new Date(now.getTime() + cost), daily: { day: today, streak: first.streak } } },
                { upsert: true }
            );
            if (inserted.upsertedCount) {
                return res.status(200).json({ clicks: count + first.added, daily: first });
            }
            return res.status(429).json({ error: `Slow down! Max ${PER_SECOND} clicks per second.` });
        }

        return res.status(405).json({ message: 'Method Not Allowed' });

    } catch (error) {
        console.error('Click API Error:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
};