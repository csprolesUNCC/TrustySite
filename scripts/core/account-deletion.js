// Deleting accounts from the admin panel (pages/admin.html's Account deletions panel): the rules shared by the
// panel, the API (utils/account-deletion.js) and the pretend API (tools/dev-server.mjs). Pure, no DOM.
//
// One admin asks to delete an account; it's only deleted once every admin (ADMINS in utils/auth.js, so all
// three of them) has said yes. A deleted account can't log in and its game data is moved out of the site's collections into
// an archive, so nothing on the site shows it, but for DELETION.restoreDays any admin can restore it as it was.
// After that it's deleted for good.

export const DELETION = {
    restoreDays: 30,
    reasonMax: 300,
    // How many pending requests and recently deleted accounts the panel lists.
    shown: 100,
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** @returns {Date} When an account deleted at `at` can no longer be restored. */
export function restoreUntil(at) {
    return new Date(new Date(at).getTime() + DELETION.restoreDays * DAY_MS);
}

/** @returns {number} Whole days (rounded up) left to restore it, 0 once it's too late. */
export function daysLeft(until, now = Date.now()) {
    const ms = new Date(until).getTime() - new Date(now).getTime();
    return Number.isFinite(ms) && ms > 0 ? Math.ceil(ms / DAY_MS) : 0;
}

/** The reason an admin gave, as plain text on one line, or '' if it isn't a string. */
export function cleanReason(value) {
    if (typeof value !== 'string') return '';
    return value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, DELETION.reasonMax);
}

/**
 * @param {string[]} approvals - The admins who said yes (by account id on the site; the pretend API uses names).
 * @param {string[]} admins - Every admin, the same way.
 * @returns {string[]} The admins still to say yes (lowercase), so [] means it can be deleted.
 */
export function waitingFor(approvals, admins) {
    const said = new Set((approvals || []).map((name) => String(name).toLowerCase()));
    return admins.map((name) => name.toLowerCase()).filter((name) => !said.has(name));
}
