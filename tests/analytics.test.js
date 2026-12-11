// The admins' web analytics (scripts/core/analytics.js): which pages are counted, where visitors came from, what
// browser they used, and the panel's ranges and filters.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    RANGES, DEFAULT_RANGE, DIMENSION_KEYS, NONE,
    cleanPath, cleanRef, cleanCountry, isBot, deviceOf, browserOf, osOf, cleanQuery, bucketsFor, change, bounceRate,
} from '../scripts/core/analytics.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const PIXEL = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const WINDOWS_EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0';
const MAC_FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.1; rv:121.0) Gecko/20100101 Firefox/121.0';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

test('only the addresses of pages are counted, without their query or hash', () => {
    assert.equal(cleanPath('/'), '/');
    assert.equal(cleanPath('/index.html'), '/');
    assert.equal(cleanPath('/pages/games/trustle.html'), '/pages/games/trustle.html');
    assert.equal(cleanPath('/pages/profile.html?u=carson'), '/pages/profile.html');
    assert.equal(cleanPath('/pages/games/casino.html#table=KXQT'), '/pages/games/casino.html');
    for (const bad of [null, 5, { $ne: null }, '', 'pages/x.html', '/scripts/core/site.js', '/<script>.html', `/${'a'.repeat(200)}.html`]) {
        assert.equal(cleanPath(bad), null, String(bad));
    }
});

test('a referrer is the other site, never the site itself', () => {
    assert.equal(cleanRef('https://www.google.com/search?q=trusty', '', 'trustydahorse.com'), 'google.com');
    assert.equal(cleanRef('https://trustydahorse.com/pages/games.html', '', 'trustydahorse.com'), null);
    assert.equal(cleanRef('http://localhost:8787/', '', 'localhost:8787'), null);
    assert.equal(cleanRef('', '', 'trustydahorse.com'), null);
    assert.equal(cleanRef('not a url', '', 'trustydahorse.com'), null);
    assert.equal(cleanRef({ $gt: '' }, '', 'trustydahorse.com'), null);
    // A link's utm_source beats the referrer.
    assert.equal(cleanRef('https://www.google.com/', 'Newsletter', 'trustydahorse.com'), 'newsletter');
    assert.equal(cleanRef('', 'no spaces please', 'trustydahorse.com'), null);
});

test('countries are two capital letters', () => {
    assert.equal(cleanCountry('US'), 'US');
    assert.equal(cleanCountry('us'), null);
    assert.equal(cleanCountry('XX'), null);
    assert.equal(cleanCountry(undefined), null);
});

test('browsers, systems and devices are read from the user agent', () => {
    assert.deepEqual([deviceOf(IPHONE), browserOf(IPHONE), osOf(IPHONE)], ['Mobile', 'Safari', 'iOS']);
    assert.deepEqual([deviceOf(PIXEL), browserOf(PIXEL), osOf(PIXEL)], ['Mobile', 'Chrome', 'Android']);
    assert.deepEqual([deviceOf(WINDOWS_EDGE), browserOf(WINDOWS_EDGE), osOf(WINDOWS_EDGE)], ['Desktop', 'Edge', 'Windows']);
    assert.deepEqual([deviceOf(MAC_FIREFOX), browserOf(MAC_FIREFOX), osOf(MAC_FIREFOX)], ['Desktop', 'Firefox', 'macOS']);
    assert.deepEqual([deviceOf(IPAD), osOf(IPAD)], ['Tablet', 'iOS']);
    for (const ua of [IPHONE, PIXEL, WINDOWS_EDGE, MAC_FIREFOX, IPAD]) assert.equal(isBot(ua), false, ua);
    for (const ua of ['', undefined, 'Googlebot/2.1 (+http://www.google.com/bot.html)', 'Mozilla/5.0 HeadlessChrome/120.0', 'curl/8.4.0', 'facebookexternalhit/1.1']) {
        assert.equal(isBot(ua), true, String(ua));
    }
});

test('the panel only takes known ranges and plain string filters', () => {
    assert.deepEqual(cleanQuery({}), { range: DEFAULT_RANGE, filters: {} });
    assert.deepEqual(cleanQuery({ range: '30d', path: '/', os: 'iOS', extra: 'x' }), { range: '30d', filters: { path: '/', os: 'iOS' } });
    assert.deepEqual(cleanQuery({ range: 'forever', ref: { $ne: null }, country: NONE }), { range: DEFAULT_RANGE, filters: { country: NONE } });
    assert.ok(DIMENSION_KEYS.includes('path') && DIMENSION_KEYS.includes('ref'));
});

test('every range is drawn in whole hours or days, oldest first', () => {
    const now = Date.parse('2026-12-11T20:30:00Z');
    const hours = bucketsFor('24h', now);
    assert.equal(hours.length, 25);
    assert.equal(hours[hours.length - 1], '2026-12-11T15');
    assert.deepEqual(bucketsFor('7d', now), ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']);
    for (const range of Object.keys(RANGES)) {
        const keys = bucketsFor(range, now);
        assert.deepEqual([...keys].sort(), keys, range);
        assert.equal(new Set(keys).size, keys.length, range);
    }
    // Across the clock change in November, every day is still there once.
    const fall = bucketsFor('7d', Date.parse('2026-11-05T12:00:00Z'));
    assert.deepEqual(fall, ['2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05']);
});

test('changes and bounce rates are whole percents', () => {
    assert.equal(change(150, 100), 50);
    assert.equal(change(50, 100), -50);
    assert.equal(change(10, 0), null);
    assert.equal(bounceRate(1, 3), 33);
    assert.equal(bounceRate(0, 0), 0);
});
