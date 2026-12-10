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

/* ---------- The notebook-page email ----------
   Every email the site sends is a page of Trusty's notebook, like the site (styles/stylesheet.css): ink on
   cream paper, a white sheet with the red margin line and punch holes, ruled lines, Permanent Marker
   headings, Caveat for Trusty's handwriting and a sketchy ink button. Email apps only take inline styles and
   tables, so it's built that way, and everything fancy degrades: the ruled lines and the site's fonts are in
   the <style> block (an app that drops those shows the sheet without lines, or the fallback fonts: Gmail's
   web app drops web fonts), and the shadow and rounded corners just go square where they aren't supported. */

export const EMAIL_COLORS = {
    paper: '#fbf8f0',
    card: '#ffffff',
    ink: '#1b1b1f',
    pencil: '#5a5d63',
    rule: '#c9d9ec',
    margin: '#ee9aa4',
    blue: '#1f4fbf',
    note: '#fff1a1',
};

const C = EMAIL_COLORS;
const MARKER = `'Permanent Marker','Marker Felt','Comic Sans MS',cursive`;
const HAND = `Caveat,'Segoe Print','Bradley Hand',cursive`;
const BODY = `system-ui,-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif`;
const LINE = 28; // the ruled lines' spacing, which body text sits on

// Plain text in, paragraphs out: a blank line starts a paragraph, a line break stays a line break.
export function paragraphs(text) {
    return String(text).split(/\n{2,}/).filter((p) => p.trim())
        .map((p) => `<p style="margin:0 0 ${LINE}px;font-family:${BODY};font-size:16px;line-height:${LINE}px;color:${C.ink}">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
        .join('\n');
}

// A link that looks like the site's ink .btn (a table, so it's a big tap target in every app).
export function button(href, label) {
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 ${LINE}px">
<tr><td style="background:${C.ink};border:2px solid ${C.ink};border-radius:255px 15px 225px 15px/15px 225px 15px 255px;box-shadow:3px 3px 0 rgba(27,27,31,.28)">
<a href="${escapeHtml(href)}" style="display:inline-block;padding:12px 26px;font-family:${BODY};font-size:16px;font-weight:700;line-height:20px;color:#ffffff;text-decoration:none">${escapeHtml(label)}</a>
</td></tr></table>`;
}

// A yellow sticky note, for the one thing to remember (`html` is already-safe markup).
export function stickyNote(html) {
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 ${LINE}px">
<tr><td style="background:${C.note};padding:12px 18px;border-radius:2px 2px 4px 2px;box-shadow:0 8px 14px -8px rgba(0,0,0,.35);font-family:${HAND};font-size:21px;font-weight:700;line-height:24px;color:${C.ink};transform:rotate(-1deg)">${html}</td></tr></table>`;
}

// The whole email. `body` is already-safe markup (paragraphs(), button(), stickyNote()); `footer` too.
// `preheader` is the line inbox lists show after the subject.
export function notebookEmail({ origin, title, preheader = '', body, signoff = '— Trusty da Horse', footer = '' }) {
    const hole = `<div style="width:14px;height:14px;border-radius:50%;background:${C.paper};box-shadow:inset 1px 1px 2px rgba(27,27,31,.25);margin:0 auto">&nbsp;</div>`;
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(title)}</title>
<style>
@font-face { font-family: "Permanent Marker"; font-weight: 400; src: url("${origin}/fonts/permanent-marker-latin.woff2") format("woff2"); }
@font-face { font-family: "Caveat"; font-weight: 500 700; src: url("${origin}/fonts/caveat-latin.woff2") format("woff2"); }
.ruled { background-image: repeating-linear-gradient(transparent 0, transparent ${LINE - 1}px, ${C.rule} ${LINE - 1}px, ${C.rule} ${LINE}px); background-position: 0 6px; }
a { color: ${C.blue}; }
@media (max-width: 480px) { .holes { width: 26px !important; } .sheet-pad { padding: 24px 18px 20px 16px !important; } }
</style>
</head>
<body style="margin:0;padding:0;background:${C.paper};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.paper}">${escapeHtml(preheader)}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.paper}">
<tr><td align="center" style="padding:28px 12px 32px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px">

<tr><td style="padding:0 4px 16px">
<a href="${origin}/" style="text-decoration:none;color:${C.ink}">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="padding-right:10px;vertical-align:middle"><img src="${origin}/images/icons/mobile-icon.png" width="44" height="44" alt="" style="display:block;border:2px solid ${C.ink};border-radius:50%;background:#ffffff"></td>
<td style="vertical-align:middle;font-family:${MARKER};font-size:24px;line-height:28px;color:${C.ink}">Trusty da Horse</td>
</tr></table>
</a>
</td></tr>

<tr><td style="background:${C.card};border:2px solid ${C.ink};border-radius:14px 8px 16px 10px/10px 16px 8px 14px;box-shadow:4px 4px 0 ${C.ink}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td class="holes" width="44" style="width:44px;border-right:2px solid ${C.margin};vertical-align:top;padding:36px 0">${hole}<div style="height:120px;line-height:120px">&nbsp;</div>${hole}</td>
<td class="sheet-pad ruled" style="padding:30px 32px 24px 24px;vertical-align:top">
<h1 style="margin:0 0 ${LINE}px;font-family:${MARKER};font-weight:400;font-size:28px;line-height:34px;color:${C.ink}">${escapeHtml(title)}</h1>
${body}
<p style="margin:0;font-family:${HAND};font-size:26px;font-weight:700;line-height:${LINE}px;color:${C.blue}">${escapeHtml(signoff)}</p>
</td>
</tr></table>
</td></tr>

<tr><td style="padding:20px 8px 0;font-family:${BODY};font-size:12px;line-height:18px;color:${C.pencil}">
${footer}
</td></tr>

</table>
</td></tr>
</table>
</body>
</html>`;
}

// Small print under the sheet.
export function smallPrint(html) {
    return `<p style="margin:0 0 6px;font-family:${BODY};font-size:12px;line-height:18px;color:${C.pencil}">${html}</p>`;
}
export const smallLink = (href, label) => `<a href="${escapeHtml(href)}" style="color:${C.pencil};text-decoration:underline">${escapeHtml(label)}</a>`;
