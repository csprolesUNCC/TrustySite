import { Resend } from 'resend';

// Sending email through Resend (RESEND_API_KEY), shared by password resets (api/auth/request-reset.js) and
// the admin panel's emails to everyone (utils/admin-email.js).

let client = null;
// Made on first use: Resend's constructor throws without a key, and this module is loaded by functions
// (api/leaderboard.js) that answer plenty of requests that never send an email.
export function resend() {
    client ??= new Resend(process.env.RESEND_API_KEY);
    return client;
}

// Links in an email point back at the site the request came to (the live site, a preview deployment or
// `vercel dev`), but only if that's one of ours: anything else gets the live site.
export function siteOrigin(req) {
    const host = String(req.headers.host || '');
    if (/^localhost(:\d+)?$/.test(host)) return `http://${host}`;
    if (/^([a-z0-9-]+\.)*(trustydahorse\.com|vercel\.app)$/i.test(host)) return `https://${host}`;
    return 'https://trustydahorse.com';
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => ESCAPES[c]);
