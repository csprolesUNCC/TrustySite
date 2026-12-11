import crypto from 'node:crypto';
import { connectToDatabase } from './db.js';
import { authenticateUser } from './auth.js';
import { clientIp } from './rate-limit.js';
import { dayOf } from '../scripts/rewards/milestones.js';
import {
    RANGES, DIMENSION_KEYS, TOP, NONE, TIMEZONE, KEEP_DAYS,
    cleanPath, cleanRef, cleanCountry, isBot, deviceOf, browserOf, osOf, cleanQuery, bucketsFor, bounceRate,
} from '../scripts/core/analytics.js';

// Web analytics (rules in scripts/core/analytics.js), counted like Vercel Web Analytics: no cookies, and a visitor is
// a hash of the day, their IP address and browser, so it changes every midnight and no IP address is kept.
//   POST ?action=view on api/leaderboard.js { path, ref, utm }: site.js sends one for every page load. Always 204,
//     whatever happened, so a page never waits on it or shows an error for it.
//   GET &view=analytics on ?action=admin (admins only, utils/moderation.js) &range=24h|7d|30d|90d plus any of
//     &path= &ref= &country= &device= &browser= &os= (NONE for "no referrer" or "no country"): visitors, page views
//     and bounce rate with the previous period's, the chart's buckets and the top of each list.
// Page views are kept in `analytics_views` ({ at, v, path, ref, country, device, browser, os, member }) and a TTL
// index in utils/db.js deletes each one KEEP_DAYS after it was counted.

const COLLECTION = 'analytics_views';

function visitorOf(req, day) {
    const salt = process.env.JWT_SECRET || 'trusty';
    return crypto.createHash('sha256')
        .update(`${day}|${clientIp(req)}|${req.headers['user-agent'] || ''}|${salt}`)
        .digest('hex')
        .slice(0, 16);
}

export async function recordView(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ message: 'Method Not Allowed' });
    try {
        const ua = String(req.headers['user-agent'] || '');
        // sendBeacon and fetch both send JSON here; a text/plain body arrives as a string.
        let body = req.body;
        if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
        const path = cleanPath(body && body.path);
        if (!path || isBot(ua)) return res.status(204).end();
        const now = new Date();
        await (await connectToDatabase()).collection(COLLECTION).insertOne({
            at: now,
            v: visitorOf(req, dayOf(now.getTime())),
            path,
            ref: cleanRef(body.ref, body.utm, req.headers.host),
            country: cleanCountry(req.headers['x-vercel-ip-country']),
            device: deviceOf(ua),
            browser: browserOf(ua),
            os: osOf(ua),
            member: Boolean(authenticateUser(req)),
        });
    } catch (error) {
        console.error('Counting a page view failed:', error);
    }
    return res.status(204).end();
}

// Each visitor's views first, then the visitors and views of each key.
const byVisitor = (field) => [
    { $group: { _id: { k: field, v: '$v' }, n: { $sum: 1 } } },
    { $group: { _id: '$_id.k', visitors: { $sum: 1 }, views: { $sum: '$n' } } },
];
const TOTALS = [
    { $group: { _id: '$v', n: { $sum: 1 } } },
    { $group: { _id: null, visitors: { $sum: 1 }, views: { $sum: '$n' }, bounces: { $sum: { $cond: [{ $eq: ['$n', 1] }, 1, 0] } } } },
];
const totalsOf = ([t] = []) => ({
    visitors: t ? t.visitors : 0,
    views: t ? t.views : 0,
    bounce: t ? bounceRate(t.bounces, t.visitors) : 0,
});

export async function analyticsOverview(req, res) {
    const { range, filters } = cleanQuery(req.query);
    const { ms, bucket } = RANGES[range];
    const now = Date.now();
    const from = new Date(now - ms);
    const before = new Date(now - 2 * ms);
    // Only checked strings reach the query, so a filter can never be an operator.
    const match = {};
    for (const [key, value] of Object.entries(filters)) match[key] = value === NONE ? null : value;

    const bucketExpr = { $dateToString: { format: bucket === 'hour' ? '%Y-%m-%dT%H' : '%Y-%m-%d', date: '$at', timezone: TIMEZONE } };
    const col = (await connectToDatabase()).collection(COLLECTION);
    const [[current = {}], previous, first] = await Promise.all([
        col.aggregate([
            { $match: { at: { $gte: from }, ...match } },
            { $facet: {
                totals: TOTALS,
                series: byVisitor(bucketExpr),
                members: byVisitor('$member'),
                ...Object.fromEntries(DIMENSION_KEYS.map((key) => [key, [
                    ...byVisitor(`$${key}`),
                    { $sort: { visitors: -1, views: -1, _id: 1 } },
                    { $limit: TOP },
                ]])),
            } },
        ]).toArray(),
        col.aggregate([{ $match: { at: { $gte: before, $lt: from }, ...match } }, ...TOTALS]).toArray(),
        col.find({}, { projection: { at: 1 } }).sort({ at: 1 }).limit(1).toArray(),
    ]);

    const series = new Map((current.series || []).map((s) => [s._id, s]));
    const members = Object.fromEntries((current.members || []).map((m) => [m._id ? 'in' : 'out', m.visitors]));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
        range,
        bucket,
        filters,
        totals: totalsOf(current.totals),
        previous: totalsOf(previous),
        series: bucketsFor(range, now).map((t) => ({ t, visitors: series.get(t)?.visitors || 0, views: series.get(t)?.views || 0 })),
        top: Object.fromEntries(DIMENSION_KEYS.map((key) => [key,
            (current[key] || []).map((row) => ({ key: row._id ?? null, visitors: row.visitors, views: row.views }))])),
        members: { in: members.in || 0, out: members.out || 0 },
        since: first[0]?.at || null,
        keepDays: KEEP_DAYS,
    });
}
