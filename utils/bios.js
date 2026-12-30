import { connectToDatabase } from './db.js';
import connectToUsersDatabase from './connect.js';
import { badWordsIn } from './bad-words.js';
import { logAdmin } from './admin-log.js';

// Taking down players' bios (issue #165), served from ?action=admin on api/leaderboard.js (utils/moderation.js,
// which has already checked the asker is an admin):
//   GET &view=bios: every bio that isn't empty, newest first, with any word from utils/bad-words.js in it.
//   POST { kind: 'bio', do: 'remove', userId | username, bio }: empties that player's bio (the admin panel's Bios
//     panel sends the account id, a profile's Delete bio button its name). `bio` is the text the admin was looking
//     at: if the player has written a new one since, nothing changes (409), so a removal never hits a bio nobody saw.
// Bios live in `profiles` (utils/profile.js). A removed one is set to '' with `bioRemovedBy`/`bioRemovedAt`, and the
// player can write a new one; every removal goes in the audit log with what it said.

const MAX_BIOS = 1000;
const CASE_INSENSITIVE = { locale: 'en', strength: 2 };

export async function listBios(res) {
    const db = await connectToDatabase();
    const profiles = db.collection('profiles');
    const filled = { bio: { $type: 'string', $ne: '' } };
    const [list, total] = await Promise.all([
        profiles.find(filled, { projection: { userId: 1, username: 1, bio: 1, updatedAt: 1 } })
            .sort({ updatedAt: -1, _id: -1 }).limit(MAX_BIOS).toArray(),
        profiles.countDocuments(filled),
    ]);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
        total,
        bios: list.map((p) => ({
            userId: String(p.userId),
            name: typeof p.username === 'string' ? p.username : '',
            bio: p.bio,
            at: p.updatedAt || p._id.getTimestamp(),
            flags: badWordsIn(p.bio),
        })),
    });
}

async function userIdFor(body) {
    if (typeof body.userId === 'string' && body.userId && body.userId.length <= 100) return body.userId;
    if (typeof body.username !== 'string' || !body.username.trim() || body.username.length > 100) return null;
    const { db } = await connectToUsersDatabase();
    const account = await db.collection('users').findOne(
        { username: body.username.trim(), deletedAt: { $exists: false } },
        { collation: CASE_INSENSITIVE, projection: { _id: 1 } }
    );
    return account ? String(account._id) : null;
}

export async function moderateBio(req, res, admin) {
    const body = req.body || {};
    if (body.do !== 'remove' || typeof body.bio !== 'string' || !body.bio) return res.status(400).json({ error: 'Invalid request' });
    const userId = await userIdFor(body);
    if (!userId) return res.status(404).json({ error: 'No one by that name' });

    const db = await connectToDatabase();
    const result = await db.collection('profiles').findOneAndUpdate(
        { userId, bio: body.bio },
        { $set: { bio: '', bioRemovedBy: admin.username, bioRemovedAt: new Date() } },
        { projection: { username: 1 } }
    );
    const removed = result && 'value' in result ? result.value : result;
    if (!removed) return res.status(409).json({ error: 'That bio was changed or taken down since the page loaded.' });
    console.log(`Admin ${admin.username}: removed the bio of ${userId}`);
    await logAdmin(admin, 'bio.remove', `${removed.username || userId}’s bio: “${body.bio}”`);
    return res.status(200).json({ ok: true });
}
