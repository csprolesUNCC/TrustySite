import { ObjectId } from 'mongodb';
import { isHouse } from './house.js';
import { connectToDatabase } from './db.js';
import connectToUsersDatabase from './connect.js';
import { authenticateUser, setAuthCookie, tokenRevoked } from './auth.js';
import { usernameProblem, RENAME_DAYS } from '../scripts/core/username.js';
import { siteOrigin } from './email.js';
import { openOrderFor, nameBlocked, finishOrder } from './name-orders.js';

// Changing your username (the Change username button on your own profile, pages/profile.html), served from
// api/leaderboard.js as ?action=rename so it doesn't take up another Vercel function.
//   POST { username }: renames the logged-in account, at most once every RENAME_DAYS days. Answers
//     { username, nextRename } and sets a login cookie with the new name.
// The new name has to follow the sign-up rules (scripts/core/username.js) and can't be anyone else's, capitals
// aside, or one the admins made an account give up (utils/name-orders.js). A player the admins asked to change their
// name can do it here whenever, and that closes the order. ADMINS (utils/auth.js) go by account id, so admins can
// rename like anyone else. The account keeps its old names in `pastUsernames`.
// The game collections keep a copy of each player's name (NAME_COPIES) for the boards, so a rename copies the
// new name into them. Login tokens carry the name too: GET /api/auth/login notices a token with an old one
// (from before a rename on another device), copies the name again and swaps the token.

const RENAME_MS = RENAME_DAYS * 24 * 60 * 60 * 1000;
const CASE_INSENSITIVE = { locale: 'en', strength: 2 }; // the same collation register.js checks names with

// The collections in the game db that keep a copy of the player's name, and the field it's in.
const NAME_COPIES = [
    ['click_game', 'username'],
    ['scores', 'name'], // Flappy Trusty
    ['draw_scores', 'name'],
    ['trustis_scores', 'name'],
    ['snake_scores', 'name'],
    ['run_scores', 'name'], // Trusty Run
    ['trustle', 'username'],
    ['profiles', 'username'],
    ['avatars', 'username'], // profile pictures (utils/avatars.js)
    ['daily_scores', 'name'],
    ['weekly_scores', 'name'],
    ['feature_requests', 'name'],
    ['info_requests', 'name'], // the admins' requests for their real name (utils/info-requests.js)
    ['name_orders', 'name'], // the admins' username changes (utils/name-orders.js); `from` keeps the old name
];

/**
 * Puts the account's name into every game collection that keeps a copy of it.
 * @param {string} userId
 * @param {string} username
 */
export async function copyName(userId, username) {
    const db = await connectToDatabase();
    await Promise.all([
        ...NAME_COPIES.map(([collection, field]) =>
            db.collection(collection).updateMany({ userId: String(userId) }, { $set: { [field]: username } })),
        // HayPay payments (utils/transfer.js) keep both names, by who sent and who received.
        db.collection('transfers').updateMany({ from: String(userId) }, { $set: { fromName: username } }),
        db.collection('transfers').updateMany({ to: String(userId) }, { $set: { toName: username } }),
    ]);
}

/**
 * @param {object} account - The account from the users db, with `usernameChangedAt`.
 * @returns {Date|null} When it can change its username again, or null if it can now.
 */
export function nextRename(account) {
    const last = account && account.usernameChangedAt;
    if (!(last instanceof Date)) return null;
    const next = new Date(last.getTime() + RENAME_MS);
    return next > new Date() ? next : null;
}

/**
 * @param {object} user - The payload from authenticateUser.
 * @returns {Promise<{ username: string, revoked: boolean }>} The account's username now, which isn't the token's
 * if it was renamed since the token was made, and whether the token was made before the account's password was
 * last reset (tokenRevoked in utils/auth.js), so it no longer counts. The token's name, not revoked, when the
 * account can't be looked up.
 */
export async function currentAccount(user) {
    try {
        const { db } = await connectToUsersDatabase();
        const account = await db.collection('users').findOne(
            { _id: new ObjectId(String(user.userId)) },
            { projection: { username: 1, passwordChangedAt: 1, deletedAt: 1, renameDue: 1 } }
        );
        return {
            username: account && typeof account.username === 'string' ? account.username : user.username,
            // A deleted account (utils/account-deletion.js) is logged out everywhere, and so is one deleted for good.
            revoked: tokenRevoked(user, account) || !account || Boolean(account.deletedAt),
            // When the admins' username change runs out (utils/name-orders.js), while one is open.
            renameDue: account && account.renameDue instanceof Date ? account.renameDue : null,
        };
    } catch (error) {
        console.error('Account lookup failed:', error);
        return { username: user.username, revoked: false };
    }
}

/**
 * Renames an account and copies the new name everywhere (NAME_COPIES). Shared by a player's own rename (below) and
 * the admins' username changes (utils/name-orders.js).
 * @param {string} userId
 * @param {string} username - the new name, already trimmed
 * @param {object} [options]
 * @param {boolean} [options.limit] - refuse it within RENAME_DAYS of the last change (a player's own rename)
 * @param {boolean} [options.stamp] - start the RENAME_DAYS clock (a player's choice); an admins' change instead
 *   clears it, so the player can still pick a name of their own afterwards
 * @param {string} [options.expect] - only if the account is still called this (an admins' change, so it never
 *   lands on a name the player picked meanwhile)
 * @param {object} [options.token] - the login token asking, refused if it was revoked (tokenRevoked in utils/auth.js)
 * @param {(name: string, userId: string) => Promise<boolean>} [options.blocked] - names that can't be taken
 * @returns {Promise<{ status: number, error?: string, nextRename?: Date, username?: string, from?: string, email?: string }>}
 */
export async function renameAccount(userId, username, { limit = true, stamp = true, expect = null, token = null, blocked = null } = {}) {
    const problem = usernameProblem(username);
    if (problem) return { status: 400, error: problem };
    const { db } = await connectToUsersDatabase();
    const accounts = db.collection('users');
    const _id = new ObjectId(String(userId));
    const account = await accounts.findOne({ _id }, { projection: { username: 1, email: 1, usernameChangedAt: 1, passwordChangedAt: 1, deletedAt: 1 } });
    if (!account || account.deletedAt) return { status: token ? 401 : 404, error: token ? 'Authentication required' : 'That account is gone.' };
    if (token && tokenRevoked(token, account)) return { status: 401, error: 'Authentication required' };
    if (isHouse(account.username)) return { status: 403, error: 'Trusty keeps his name: his casino winnings go by it.' };
    if (expect !== null && account.username !== expect) return { status: 409, error: 'Their username already changed.', changed: true, username: account.username };
    if (account.username === username) return { status: 400, error: token ? 'That’s already your username.' : 'That’s already their username.' };
    const next = limit ? nextRename(account) : null;
    if (next) return { status: 429, error: `You can only change your username once every ${RENAME_DAYS} days.`, nextRename: next };

    const taken = isHouse(username) || await accounts.findOne(
        { username, _id: { $ne: _id } },
        { collation: CASE_INSENSITIVE, projection: { _id: 1 } }
    );
    if (taken) return { status: 409, error: 'That username is taken.' };
    if (blocked && await blocked(username, String(userId))) {
        return { status: 409, error: 'That username was taken away from an account by the Trusty team, so it can’t be used again.' };
    }

    // Only if it hasn't been renamed since it was read, so two renames at once can't both go through.
    const now = new Date();
    const filter = { _id, username: account.username };
    if (limit) filter.usernameChangedAt = { $not: { $gt: new Date(now.getTime() - RENAME_MS) } };
    const update = {
        $set: stamp ? { username, usernameChangedAt: now } : { username },
        $push: { pastUsernames: { username: account.username, until: now, ...(stamp ? {} : { byAdmins: true }) } },
    };
    if (!stamp) update.$unset = { usernameChangedAt: '' };
    const renamed = await accounts.updateOne(filter, update);
    if (!renamed.matchedCount) return { status: 409, error: token ? 'Your username just changed. Reload the page to see it.' : 'Their username just changed. Reload and try again.' };
    console.log(`Rename: ${account.username} is now ${username}${stamp ? '' : ' (by the admins)'}`);

    // If the copying didn't go through, the player's next page load (GET /api/auth/login) sees the old name in
    // their token and copies the new one again.
    let copied = true;
    try {
        await copyName(userId, username);
    } catch (error) {
        copied = false;
        console.error('Rename: copying the new name failed:', error);
    }
    return { status: 200, username, from: account.username, email: typeof account.email === 'string' ? account.email : '', at: now, copied };
}

export default async function rename(req, res) {
    if (req.method !== 'POST') return res.status(405).json({ message: 'Method Not Allowed' });
    const user = authenticateUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required' });
    if (isHouse(user.username)) return res.status(403).json({ error: 'Trusty keeps his name: his casino winnings go by it.' });

    const sent = req.body && req.body.username;
    const username = typeof sent === 'string' ? sent.trim() : '';
    const problem = usernameProblem(username);
    if (problem) return res.status(400).json({ error: problem });

    try {
        // The admins asked this player to change their name (utils/name-orders.js): the RENAME_DAYS limit doesn't
        // stand in the way, and the new name closes the order.
        const order = await openOrderFor(String(user.userId));
        if (order && username.toLowerCase() === String(order.from).toLowerCase()) {
            return res.status(400).json({ error: 'That’s the name the Trusty team asked you to change. Pick a different one.' });
        }
        const result = await renameAccount(user.userId, username, { limit: !order, stamp: true, token: user, blocked: nameBlocked });
        if (result.status !== 200) {
            return res.status(result.status).json({ error: result.error, ...(result.nextRename ? { nextRename: result.nextRename } : {}) });
        }
        // The new login cookie has the new name; if the copying failed, the old cookie stays so the next page load
        // copies it again.
        if (result.copied) setAuthCookie(res, { userId: user.userId, username });
        if (order) await finishOrder(order, result, 'player', siteOrigin(req));
        return res.status(200).json({ username, nextRename: new Date(result.at.getTime() + RENAME_MS) });
    } catch (error) {
        console.error('Rename API Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
}
