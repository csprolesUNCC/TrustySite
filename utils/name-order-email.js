import { notebookEmail, paragraphs, button, stickyNote, smallPrint, smallLink, escapeHtml } from './email.js';

// The emails for a username change the admins asked for (utils/name-orders.js, issue #168), on a page of Trusty's
// notebook like every email the site sends (utils/email.js). Its own module so the tests can look at them without a
// database or Resend. Both go out whether or not the account unsubscribed from the admins' emails: like password
// resets, they're about the account itself.

const when = (date) => `${new Date(date).toLocaleString('en-US', {
    timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit',
})} Eastern`;

const footerFor = (origin) => smallPrint(`Sent by ${smallLink(`${origin}/`, 'Trusty da Horse')} about your account. Questions? Email support@trustydahorse.com.`);

/**
 * The admins need the player to pick a new username by `due`.
 * @param {{ origin: string, name: string, reason: string, due: Date }} args
 */
export function askEmail({ origin, name, reason, due }) {
    const subject = 'Please change your username - Trusty da Horse';
    const link = `${origin}/pages/profile.html`;
    const html = notebookEmail({
        origin,
        title: 'Please change your username',
        preheader: `Pick a new one by ${when(due)}.`,
        body: paragraphs(`Hi ${name}, the Trusty team needs you to change your username on Trusty da Horse.`)
            + stickyNote(`Why: ${escapeHtml(reason)}`)
            + paragraphs(`Pick a new one by ${when(due)}: log in and use the box at the top of any page, or Change username on your profile. If you haven’t by then, we’ll change it for you.`)
            + button(link, 'Pick a new username')
            + paragraphs('Your clicks, scores, items and everything else stay with your account whatever it’s called.'),
        footer: footerFor(origin),
    });
    const text = `Please change your username\n\nHi ${name}, the Trusty team needs you to change your username on Trusty da Horse.\n\nWhy: ${reason}\n\nPick a new one by ${when(due)}: log in and use the box at the top of any page, or Change username on your profile (${link}). If you haven't by then, we'll change it for you.\n\nYour clicks, scores, items and everything else stay with your account whatever it's called.\n\n— Trusty da Horse\n${origin}/`;
    return { subject, html, text };
}

/**
 * The username was changed, by the player (`how: 'player'`) or by the admins (`'deadline'`, `'now'`).
 * @param {{ origin: string, from: string, to: string, reason: string, how: 'player' | 'deadline' | 'now' }} args
 */
export function changedEmail({ origin, from, to, reason, how }) {
    const byYou = how === 'player';
    const subject = byYou ? 'Thanks for changing your username - Trusty da Horse' : 'Your username was changed - Trusty da Horse';
    const lead = byYou
        ? `Thanks for picking a new username. You were ${from}, and now you’re:`
        : `The Trusty team changed your username on Trusty da Horse. You were ${from}, and now you’re:`;
    const after = byYou
        ? 'Log in with your email or your new username. Your clicks, scores, items and everything else came with you.'
        : 'Log in with your email or your new username. Your clicks, scores, items and everything else came with you. If you’d like a different name, you can pick one of your own from Change username on your profile.';
    const html = notebookEmail({
        origin,
        title: byYou ? 'Your new username' : 'Your username was changed',
        preheader: `You’re ${to} now.`,
        body: paragraphs(lead)
            + stickyNote(escapeHtml(to))
            + paragraphs(`Why it had to change: ${reason}`)
            + paragraphs(after)
            + button(`${origin}/pages/profile.html`, 'See your profile'),
        footer: footerFor(origin),
    });
    const text = `${byYou ? 'Your new username' : 'Your username was changed'}\n\n${lead.replace(/’/g, "'")} ${to}\n\nWhy it had to change: ${reason}\n\n${after.replace(/’/g, "'")}\n\n— Trusty da Horse\n${origin}/`;
    return { subject, html, text };
}
