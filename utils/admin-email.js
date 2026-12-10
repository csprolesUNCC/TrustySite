import crypto from 'node:crypto';
import { ObjectId } from 'mongodb';
import { connectToDatabase } from './db.js';
import connectToUsersDatabase from './connect.js';
import { countHit } from './rate-limit.js';
import { cleanText } from './text.js';
import { resend, siteOrigin, escapeHtml, notebookEmail, paragraphs, smallPrint, smallLink } from './email.js';
import { logAdmin } from './admin-log.js';

// Emails from the admins to every account (the admin panel's Email tab, pages/admin.html), sent through
// Resend like password resets (utils/email.js). Served from utils/moderation.js (?action=admin, admins only):
//   GET &view=email: how many accounts would get one, and the last few sent.
//   POST { kind: 'email', do: 'test', subject, message }: just to the admin asking, to see how it looks.
//   POST { kind: 'email', do: 'send', subject, message }: to every account with an email that hasn't unsubscribed.
// And from api/leaderboard.js (?action=unsubscribe&u=<user id>&s=<signature>, public): the link at the
// bottom of every one. GET is a page with a button (mail scanners open links, so a GET alone changes nothing);
// POST (that button, or a mail app's one-click unsubscribe, RFC 8058) sets `emailOptOut` on the account.
// Password reset emails still go to everyone: they're only ever sent when someone asks for one.
//
// Each send is written down in `admin_emails` (who, when, what, how many went out), and its counts are
// updated as it goes, so one cut off by the function's time limit still shows how far it got.

export const EMAIL = {
    subjectMax: 120,
    messageMax: 5000,
    batch: 100, // the most Resend takes in one batch request
    pauseMs: 600, // between batches: Resend allows about 2 requests a second
    everyMinutes: 10, // at most one email to everyone in that time, so a double click can't send two
    testsPerWindow: 10,
    recent: 10,
};

const FROM = 'Trusty da Horse <support@trustydahorse.com>';
const OBJECT_ID = /^[0-9a-f]{24}$/i;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* ---------- Unsubscribe links ---------- */

// Signed with JWT_SECRET, so a link only ever unsubscribes the account it was sent to.
function signatureFor(id) {
    return crypto.createHmac('sha256', process.env.JWT_SECRET || '').update(`unsubscribe:${id}`).digest('hex');
}

function validSignature(id, sent) {
    if (typeof id !== 'string' || !OBJECT_ID.test(id) || typeof sent !== 'string' || !/^[0-9a-f]{64}$/.test(sent)) return false;
    return crypto.timingSafeEqual(Buffer.from(signatureFor(id), 'hex'), Buffer.from(sent, 'hex'));
}

const unsubscribeLink = (origin, id) => `${origin}/api/leaderboard?action=unsubscribe&u=${id}&s=${signatureFor(id)}`;

/* ---------- The email ---------- */

function cleanEmail(body) {
    const { subject, message } = body || {};
    if (typeof subject !== 'string' || typeof message !== 'string') return null;
    const s = cleanText(subject).replace(/\s+/g, ' ');
    const m = cleanText(message);
    if (!s || !m || s.length > EMAIL.subjectMax || m.length > EMAIL.messageMax) return null;
    return { subject: s, message: m };
}

// A page of Trusty's notebook (utils/email.js): the subject as its heading, the message on the ruled lines.
function htmlFor({ subject, message }, origin, unsubscribe) {
    return notebookEmail({
        origin,
        title: subject,
        preheader: message.replace(/\s+/g, ' ').slice(0, 120),
        body: paragraphs(message),
        footer: smallPrint(`You’re getting this because you have an account on ${smallLink(`${origin}/`, 'Trusty da Horse')}.`)
            + smallPrint(`${smallLink(unsubscribe, 'Unsubscribe')} from these emails (password resets you ask for still come through).`),
    });
}

function textFor({ subject, message }, origin, unsubscribe) {
    return `${subject}\n\n${message}\n\n— Trusty da Horse\n\n---\nYou're getting this because you have an account on Trusty da Horse (${origin}/).\nUnsubscribe from these emails: ${unsubscribe}`;
}

function emailFor(content, origin, account, subjectPrefix = '') {
    const id = String(account._id);
    const unsubscribe = unsubscribeLink(origin, id);
    return {
        from: FROM,
        to: [account.email],
        subject: subjectPrefix + content.subject,
        html: htmlFor(content, origin, unsubscribe),
        text: textFor(content, origin, unsubscribe),
        headers: {
            'List-Unsubscribe': `<${unsubscribe}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
    };
}

/* ---------- Who gets it ---------- */

// Never a deleted account (utils/account-deletion.js).
const RECIPIENTS = { email: { $type: 'string', $ne: '' }, emailOptOut: { $ne: true }, deletedAt: { $exists: false } };

async function recipients() {
    const { db } = await connectToUsersDatabase();
    const accounts = await db.collection('users').find(RECIPIENTS, { projection: { email: 1 } }).toArray();
    // One email per address, even if old accounts share one.
    const seen = new Set();
    return accounts.filter((a) => {
        const key = a.email.trim().toLowerCase();
        if (!key.includes('@') || seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

async function counts() {
    const { db } = await connectToUsersDatabase();
    const users = db.collection('users');
    const [reachable, unsubscribed] = await Promise.all([
        users.countDocuments(RECIPIENTS),
        users.countDocuments({ emailOptOut: true }),
    ]);
    return { recipients: reachable, unsubscribed };
}

/* ---------- Admin API ---------- */

export async function emailOverview(res) {
    const db = await connectToDatabase();
    const [{ recipients: n, unsubscribed }, recent] = await Promise.all([
        counts(),
        db.collection('admin_emails').find({}).sort({ at: -1 }).limit(EMAIL.recent).toArray(),
    ]);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
        recipients: n,
        unsubscribed,
        recent: recent.map((e) => ({
            subject: e.subject, by: e.by, at: e.at, recipients: e.recipients, sent: e.sent, failed: e.failed, status: e.status,
        })),
    });
}

// One batch, tried again once after a pause if Resend says it's getting too many requests.
async function sendBatch(emails) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
        const { data, error } = await resend().batch.send(emails);
        if (!error) return { ok: true, ids: data };
        if (error.name === 'rate_limit_exceeded' && attempt === 0) { await sleep(1500); continue; }
        return { ok: false, error };
    }
    return { ok: false };
}

async function sendTest(content, req, res, admin) {
    if (await countHit(`admin-email-test:${admin.userId}`, EMAIL.everyMinutes * 60 * 1000) > EMAIL.testsPerWindow) {
        return res.status(429).json({ error: `That’s ${EMAIL.testsPerWindow} test emails in ${EMAIL.everyMinutes} minutes. Give it a few minutes.` });
    }
    const { db } = await connectToUsersDatabase();
    const me = await db.collection('users').findOne({ _id: new ObjectId(String(admin.userId)) }, { projection: { email: 1 } });
    if (!me || typeof me.email !== 'string' || !me.email.includes('@')) {
        return res.status(400).json({ error: 'Your account has no email address to send a test to.' });
    }
    const { error } = await resend().emails.send(emailFor(content, siteOrigin(req), me, '[Test] '));
    if (error) {
        console.error('Admin test email failed:', error);
        return res.status(502).json({ error: 'Resend didn’t take the email. Try again in a bit?' });
    }
    return res.status(200).json({ ok: true, to: me.email });
}

async function sendAll(content, req, res, admin) {
    if (await countHit('admin-email:all', EMAIL.everyMinutes * 60 * 1000) > 1) {
        return res.status(429).json({ error: `An email to everyone already went out in the last ${EMAIL.everyMinutes} minutes. Wait a bit before sending another.` });
    }
    const list = await recipients();
    if (!list.length) return res.status(400).json({ error: 'No accounts have an email address to send to.' });

    const db = await connectToDatabase();
    const log = db.collection('admin_emails');
    const { insertedId } = await log.insertOne({
        ...content, by: admin.username, at: new Date(), recipients: list.length, sent: 0, failed: 0, status: 'sending',
    });
    console.log(`Admin ${admin.username}: emailing ${list.length} accounts, "${content.subject}"`);

    const origin = siteOrigin(req);
    let sent = 0;
    let failed = 0;
    let stopped = null;
    for (let i = 0; i < list.length; i += EMAIL.batch) {
        if (i) await sleep(EMAIL.pauseMs);
        const batch = list.slice(i, i + EMAIL.batch);
        let result;
        try {
            result = await sendBatch(batch.map((account) => emailFor(content, origin, account)));
        } catch (error) {
            result = { ok: false, error };
        }
        if (result.ok) sent += batch.length;
        else {
            failed += batch.length;
            console.error('Admin email batch failed:', result.error);
            // Out of the plan's emails for the day or month (or a bad key): the rest would fail too.
            const name = result.error && result.error.name;
            if (['daily_quota_exceeded', 'monthly_quota_exceeded', 'missing_api_key', 'invalid_api_key', 'restricted_api_key'].includes(name)) {
                stopped = name;
                failed += list.length - i - batch.length;
                break;
            }
        }
        await log.updateOne({ _id: insertedId }, { $set: { sent, failed } }).catch(() => {});
    }

    const status = failed === 0 ? 'sent' : sent === 0 ? 'failed' : 'partial';
    await log.updateOne({ _id: insertedId }, { $set: { sent, failed, status, ...(stopped ? { stopped } : {}) } }).catch(() => {});
    await logAdmin(admin, 'email.send', `“${content.subject}”: ${sent} of ${list.length} sent`);
    console.log(`Admin email "${content.subject}": ${sent} sent, ${failed} failed${stopped ? ` (stopped: ${stopped})` : ''}`);
    if (!sent) return res.status(502).json({ error: 'Resend didn’t take any of the emails.', sent, failed, stopped });
    return res.status(200).json({ ok: true, recipients: list.length, sent, failed, stopped });
}

export async function adminEmail(req, res, admin) {
    const body = req.body || {};
    const content = cleanEmail(body);
    if (!content) {
        return res.status(400).json({ error: `Write a subject (up to ${EMAIL.subjectMax} characters) and a message (up to ${EMAIL.messageMax}).` });
    }
    if (body.do === 'test') return sendTest(content, req, res, admin);
    if (body.do === 'send') return sendAll(content, req, res, admin);
    return res.status(400).json({ error: 'Invalid request' });
}

/* ---------- Unsubscribing (public) ---------- */

// A small page on the site's own paper (styles/stylesheet.css, like every page): a notebook sheet with the
// heading in marker, the words and the button.
function page(res, status, title, text, form = '') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    return res.status(status).send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)} — Trusty da Horse</title>
<link rel="icon" type="image/png" sizes="96x96" href="/images/icons/icon-96x96.png">
<link rel="preload" href="/fonts/permanent-marker-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/caveat-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/styles/stylesheet.css">
<script>/* Item Shop theme, before the page draws (scripts/core/site.js) */ try { if (localStorage.getItem('isUserLoggedIn') === 'true' && localStorage.getItem('trusty:theme')) document.documentElement.dataset.siteTheme = localStorage.getItem('trusty:theme'); } catch (e) {}</script>
<style>
.unsub { flex: 1; display: flex; align-items: center; justify-content: center; padding: 40px var(--gutter); }
.unsub-box { width: min(100%, 34rem); }
.unsub-brand { display: flex; align-items: center; gap: 10px; margin: 0 0 16px; font-family: var(--font-marker); font-size: 1.5rem; color: var(--ink); text-decoration: none; }
.unsub-brand img { border: 2px solid var(--ink); border-radius: 50%; background: #fff; }
.unsub h1 { font-family: var(--font-marker); font-weight: 400; font-size: clamp(1.7rem, 5vw, 2.2rem); }
.unsub p { font-size: 1.05rem; }
.unsub form { margin: 0 0 1.25rem; }
.unsub .sign { font-family: var(--font-hand); font-weight: 700; font-size: 1.6rem; color: var(--blue); margin: 0; }
</style>
</head>
<body>
<main class="unsub">
<div class="unsub-box">
<a class="unsub-brand" href="/"><img src="/images/icons/icon-96x96.png" width="44" height="44" alt="">Trusty da Horse</a>
<div class="sheet">
<h1>${escapeHtml(title)}</h1>
<p>${escapeHtml(text)}</p>
${form}
<p><a href="/">Back to Trusty da Horse</a></p>
<p class="sign" aria-hidden="true">— Trusty</p>
</div>
</div>
</main>
</body>
</html>`);
}

export async function unsubscribe(req, res) {
    const id = req.query.u;
    const sig = req.query.s;
    if (!validSignature(id, sig)) {
        return page(res, 400, 'That link doesn’t work', 'This unsubscribe link is broken or incomplete. Try the link in the email again.');
    }
    if (req.method === 'GET') {
        const action = `/api/leaderboard?action=unsubscribe&u=${id}&s=${sig}`;
        return page(res, 200, 'Unsubscribe?', 'Stop getting emails from the Trusty da Horse admins? Password reset emails you ask for still come through.',
            `<form method="post" action="${escapeHtml(action)}"><button class="btn" type="submit">Unsubscribe</button></form>`);
    }
    if (req.method !== 'POST') return res.status(405).json({ message: 'Method Not Allowed' });
    try {
        const { db } = await connectToUsersDatabase();
        await db.collection('users').updateOne({ _id: new ObjectId(id) }, { $set: { emailOptOut: true, emailOptOutAt: new Date() } });
        return page(res, 200, 'You’re unsubscribed', 'You won’t get any more emails from the Trusty da Horse admins. Trusty will miss you (a little).');
    } catch (error) {
        console.error('Unsubscribe failed:', error);
        return page(res, 500, 'Something went wrong', 'We couldn’t unsubscribe you just now. Try the link again in a minute.');
    }
}
