// Web analytics for the admin panel (issue #146), counted the way Vercel Web Analytics counts: no cookies and nothing
// kept on the visitor's device. Every page view is one small record (utils/analytics.js), and a visitor is a hash of
// the day, their IP address and their browser that changes every midnight (Eastern), so nobody can be followed from
// one day to the next and no IP address is ever stored.
// Pure functions shared by site.js (which page to count), utils/analytics.js (cleaning what a page sends and reading
// the browser), the admin panel (the ranges and lists) and the pretend API in tools/dev-server.mjs.

export const KEEP_DAYS = 90; // page views are deleted after this (a TTL index in utils/db.js)
export const TIMEZONE = 'America/New_York'; // the site's days are Eastern, like dayOf()
export const TOP = 12; // rows in each list on the panel
export const NONE = '(none)'; // a filter for "no referrer" or "no country"

// The time ranges the panel offers. A day range goes by day; the last 24 hours go by hour.
export const RANGES = {
    '24h': { label: 'Last 24 hours', ms: 24 * 3600e3, bucket: 'hour' },
    '7d': { label: 'Last 7 days', ms: 7 * 864e5, bucket: 'day' },
    '30d': { label: 'Last 30 days', ms: 30 * 864e5, bucket: 'day' },
    '90d': { label: 'Last 90 days', ms: KEEP_DAYS * 864e5, bucket: 'day' },
};
export const DEFAULT_RANGE = '7d';

// The lists on the panel, each a field of a page view. Clicking a row filters everything by it.
export const DIMENSIONS = [
    ['path', 'Pages'],
    ['ref', 'Referrers'],
    ['country', 'Countries'],
    ['device', 'Devices'],
    ['browser', 'Browsers'],
    ['os', 'Operating systems'],
];
export const DIMENSION_KEYS = DIMENSIONS.map(([key]) => key);

const MAX_FIELD = 120;

/* ---------- What a page sends ---------- */

// The page's address without its query or hash (so every profile is one page), `/` for the home page, and null for
// anything that isn't the address of a page on the site.
export function cleanPath(raw) {
    if (typeof raw !== 'string' || raw.length > MAX_FIELD) return null;
    let path = raw.split(/[?#]/)[0];
    if (path === '/index.html') path = '/';
    if (!/^\/(?:[a-z0-9_-]+\/)*(?:[a-z0-9_.-]+\.html)?$/i.test(path)) return null;
    return path;
}

// Where the visitor came from: the other site's host name (without www.), the page's utm_source if it has one, or
// null for a visitor who typed the address, used a bookmark or came from another page of the site.
export function cleanRef(ref, utm, ownHost = '') {
    if (typeof utm === 'string' && /^[\w.-]{1,40}$/.test(utm)) return utm.toLowerCase();
    if (typeof ref !== 'string' || !ref || ref.length > 2000) return null;
    let host;
    try { host = new URL(ref).hostname.toLowerCase(); } catch { return null; }
    host = host.replace(/^www\./, '');
    const own = String(ownHost || '').toLowerCase().replace(/^www\./, '').replace(/:\d+$/, '');
    if (!host || host === own || host === 'trustydahorse.com' || host.endsWith('.vercel.app') || host === 'localhost') return null;
    return host.slice(0, MAX_FIELD);
}

// A two-letter country code (Vercel's x-vercel-ip-country header), or null.
export function cleanCountry(raw) {
    return typeof raw === 'string' && /^[A-Z]{2}$/.test(raw) && raw !== 'XX' ? raw : null;
}

/* ---------- Reading the browser ---------- */

// Crawlers, link previews and automated browsers aren't visitors.
export function isBot(ua) {
    return typeof ua !== 'string' || !ua
        || /bot|crawl|spider|slurp|preview|fetch|scrape|headless|lighthouse|pagespeed|monitor|curl|wget|python|axios|node-fetch|go-http|java\/|facebookexternalhit|embedly|quora|pinterest|vercel/i.test(ua);
}

export function deviceOf(ua) {
    const s = String(ua || '');
    if (/iPad|Tablet|PlayBook|Silk|Kindle|Android(?!.*Mobile)/i.test(s)) return 'Tablet';
    if (/Mobi|iPhone|iPod|Android|Windows Phone|Opera Mini/i.test(s)) return 'Mobile';
    return 'Desktop';
}

export function browserOf(ua) {
    const s = String(ua || '');
    if (/Edg(?:e|A|iOS)?\//.test(s)) return 'Edge';
    if (/OPR\/|Opera/.test(s)) return 'Opera';
    if (/SamsungBrowser\//.test(s)) return 'Samsung Internet';
    if (/Firefox\/|FxiOS\//.test(s)) return 'Firefox';
    if (/Chrome\/|CriOS\//.test(s)) return 'Chrome';
    if (/Safari\//.test(s) && /Version\//.test(s)) return 'Safari';
    return 'Other';
}

export function osOf(ua) {
    const s = String(ua || '');
    if (/iPhone|iPad|iPod/.test(s)) return 'iOS';
    if (/Android/.test(s)) return 'Android';
    if (/Windows/.test(s)) return 'Windows';
    if (/CrOS/.test(s)) return 'ChromeOS';
    if (/Mac OS X|Macintosh/.test(s)) return 'macOS';
    if (/Linux/.test(s)) return 'Linux';
    return 'Other';
}

/* ---------- The panel's question ---------- */

// The range and filters from the admin panel's query, checked: unknown keys and odd values are dropped.
export function cleanQuery(query = {}) {
    const range = Object.hasOwn(RANGES, query.range) ? query.range : DEFAULT_RANGE;
    const filters = {};
    for (const key of DIMENSION_KEYS) {
        const value = query[key];
        if (typeof value === 'string' && value && value.length <= MAX_FIELD) filters[key] = value;
    }
    return { range, filters };
}

// The buckets a range is drawn in, oldest first: 'YYYY-MM-DD' days or 'YYYY-MM-DDTHH' hours, Eastern.
const hourFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
export function bucketOf(ms, bucket) {
    const p = {};
    for (const { type, value } of hourFormat.formatToParts(ms)) p[type] = value;
    const day = `${p.year}-${p.month}-${p.day}`;
    return bucket === 'hour' ? `${day}T${p.hour}` : day;
}
export function bucketsFor(range, now = Date.now()) {
    const { ms, bucket } = RANGES[range] || RANGES[DEFAULT_RANGE];
    const step = bucket === 'hour' ? 3600e3 : 3600e3 * 6; // six-hour steps catch every day, even across a clock change
    const keys = [];
    for (let t = now - ms; t < now + step; t += step) {
        const key = bucketOf(Math.min(t, now), bucket);
        if (keys[keys.length - 1] !== key) keys.push(key);
    }
    return keys;
}

// The change from the previous period, as a whole percent, or null when there's nothing to compare with.
export function change(now, before) {
    if (!Number.isFinite(now) || !Number.isFinite(before) || before <= 0) return null;
    return Math.round(((now - before) / before) * 100);
}

// Visitors who only looked at one page, as a whole percent of all visitors.
export const bounceRate = (bounces, visitors) => (visitors > 0 ? Math.round((bounces / visitors) * 100) : 0);
