import { notebookEmail, paragraphs, button, stickyNote, smallPrint, smallLink, escapeHtml } from './email.js';

// The password reset email (api/auth/request-reset.js), on a page of Trusty's notebook like every email the
// site sends (utils/email.js). Its own module so the tests can look at it without a database or Resend.

export function resetEmail(origin, resetLink) {
    const subject = 'Reset Your Password - Trusty da Horse';
    const html = notebookEmail({
        origin,
        title: 'Reset your password',
        preheader: 'Here’s your link to set a new password. It works for an hour.',
        body: paragraphs('Someone (hopefully you) asked to reset the password on your Trusty da Horse account. Press the button to pick a new one:')
            + button(resetLink, 'Set a new password')
            + stickyNote('This link only works for 1 hour.')
            + paragraphs('If you didn’t ask for this, you can ignore this email: your password stays the same.'),
        footer: smallPrint(`If the button doesn’t work, copy this link into your browser: <a href="${escapeHtml(resetLink)}" style="color:inherit;word-break:break-all">${escapeHtml(resetLink)}</a>`)
            + smallPrint(`Sent by ${smallLink(`${origin}/`, 'Trusty da Horse')} because a password reset was asked for on this address.`),
    });
    const text = `Reset your password\n\nSomeone (hopefully you) asked to reset the password on your Trusty da Horse account. Open this link to pick a new one:\n\n${resetLink}\n\nThis link only works for 1 hour.\n\nIf you didn't ask for this, you can ignore this email: your password stays the same.\n\n— Trusty da Horse\n${origin}/`;
    return { subject, html, text };
}
